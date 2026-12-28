import {directChannel,cueGate} from './adventure-direct.js';
import {createMapRealtime} from './realtime.js';
import {figureTravel,landFigure} from './living-hex.js';

// The public route can trail a replacement board by a delayed read.
// Only hold a previously visible origin and release immediately on a match.
const arrivalMs=900;
const same=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];

// Keep the animation on the same timeline when the authoritative board
// replaces its SVG halfway through a move. Never interpolate a missing leg.
export function liveTravel({now=()=>performance.now(),reduced=()=>false,motion,alignToCue=false,recoverArrival=false,steady=recoverArrival,onStart,onTravel,visualModel}){
  const tracks=new Map(),arrivals=new Map();
  let round;
  let anchors=new Map(),grid;
  function paint(id){
    const base=anchors.get(id),track=tracks.get(id);
    if(!base||!track||!grid)return;
    const elapsed=track.clock?.elapsed??(now()-track.start);
    if(track.token===base.token&&track.drawn===track.cells.length)return;
    const settled=same(base.cell,track.cells.at(-1));
    if(elapsed>=track.duration&&settled){drop(id);return;}
    track.animation?.cancel();
    const points=track.cells.map(([q,r])=>[grid.xPitch*(q-base.cell[0]+(r-base.cell[1])/2),grid.rowPitch*(r-base.cell[1])]);
    const frames=points.map(([x,y],i)=>({transform:'translate('+x+'px,'+y+'px)',offset:track.times[i]/track.duration}));
    track.token=base.token;track.drawn=track.cells.length;
    // The opted-in step starts on receipt of the authorised cue, including
    // when it arrives between paints. Never backdate it to the input event.
    if(track.clock){
      // Decelerate only on the last leg. Keep the route and rig on the same transform.
      frames.at(-2).easing='cubic-bezier(.33,.33,.72,1)';
    }else if(track.quickStart)frames[0].easing='ease-out';
    const animation=base.token.animate(frames,{duration:track.duration,easing:'linear',fill:settled?'none':'forwards'});
    track.animation=animation;
    // Sample the correct point even if the 3D layer reads the token's
    // transformation synchronously while binding the replacement SVG.
    // A native animation can finish while Pixi is unable to submit even
    // one frame. In a live 3D encounter scrub the same transform as the
    // board poses, including the marker inside the moving token.
    if(track.clock&&(!animation.pause||!animation.finish))track.clock=null;
    if(track.clock){
      animation.pause();
      animation.currentTime=elapsed;
    }else if(track.quickStart&&animation.timeline===base.token.ownerDocument?.timeline&&
       Number.isFinite(animation.timeline?.currentTime))animation.startTime=track.start;
    else animation.currentTime=Math.max(0,elapsed);
    // Share the original start and the segment offsets. Replacing the SVG
    // must not restart the stride or accelerate the last leg of a long path.
    if(onTravel){
      track.release?.();
      const args=[id,track.start,track.duration,points,base.token,track.times,track.quickStart];
      if(track.clock)args.push(track.clock);
      const release=onTravel(...args);
      track.release=typeof release==='function'?release:null;
      if(track.clock&&!track.release){
        track.clock=null;
        animation.play();
      }
    }
    animation.finished.then(()=>{
      if(track.animation!==animation||tracks.get(id)!==track)return;
      // With a slow read the SVG still has fill:forwards relative to the old
      // cell. Keep its 3D anchor until the confirmed cell arrives or we drop it.
      if(settled){track.release?.();track.release=null;tracks.delete(id);}
      const face=base.token.querySelector('[data-face]');
      if(face&&!reduced())landFigure(face);
    },()=>{});
  }
  function drop(id){
    const t=tracks.get(id);
    t?.animation?.cancel();t?.release?.();tracks.delete(id);
  }
  // A new turn or attack takes precedence over the visual tail. A token
  // still anchored at the origin must retain its final offset until the
  // authoritative destination arrives, just as on normal completion.
  function finish(...ids){
    for(const [id,t] of tracks){
      if(!t.clock||ids.length&&!ids.includes(id))continue;
      if(same(anchors.get(id)?.cell,t.cells.at(-1)))drop(id);
      else if(t.clock.elapsed<t.duration){
        t.clock.elapsed=t.duration;
        t.animation.finish();
      }
    }
  }
  function frame(stamp,canDraw,active){
    if(!tracks.size)return;
    let ready;
    for(const [id,t] of tracks){
      const clock=t.clock;
      if(!clock||clock.elapsed>=t.duration)continue;
      if((active!==undefined&&active!==id)||reduced()){finish(id);continue;}
      // One display clock for SVG, gait, flame and portrait. A missed
      // second of wall time must not consume four unseen hexes.
      ready??=!canDraw||canDraw();
      if(!ready||stamp<=clock.last)continue;
      clock.elapsed=Math.min(t.duration,clock.elapsed+Math.min(50,stamp-clock.last));
      clock.last=stamp;
      if(clock.elapsed===t.duration)t.animation.finish();
      else t.animation.currentTime=clock.elapsed;
    }
  }
  function start(id,cells,replay){
    const base=anchors.get(id);
    if(!base||!grid||cells.length<2||reduced())return false;
    let t=tracks.get(id);
    if(recoverArrival&&t&&!replay&&t.cells.length===cells.length&&
       t.cells.every((cell,i)=>same(cell,cells[i])))return true;
    const arrival=arrivals.get(id);
    arrival?.release?.();arrivals.delete(id);
    // A replacement SVG may beat a public move by a few frames. Only
    // reconcile a displacement we actually saw, with the exact source,
    // destination and supplied route. Never reconstruct a path on join.
    const late=!replay&&!t&&arrival&&same(arrival.from,cells[0])&&
      same(base.cell,cells.at(-1))&&now()-arrival.at<(arrival.hold?arrivalMs:125);
    if(late)replay=true;
    if(replay){
      // Only a local, committed path may start on a board that already
      // shows its destination. Incoming cues must still match the origin.
      if(!same(base.cell,cells.at(-1)))return false;
      if(t)drop(id);
      t=null;
    }else{
      if(t&&!same(t.cells.at(-1),cells[0])){drop(id);t=null;}
      if(!t&&!same(base.cell,cells[0]))return false;
    }
    if(!t||(t.clock?.elapsed??(now()-t.start))>=t.duration){
      if(t)drop(id);
      t={start:late&&!arrival.hold?arrival.at:now(),duration:0,cells:[cells[0]],times:[0],quickStart:alignToCue&&cells.length<=3};
      t.model=onTravel&&visualModel?.(id);
      if(t.model)t.clock={elapsed:0,last:t.start};
      tracks.set(id,t);
    }
    // Long walks use the same pace per hex as short walks in DEV.
    const {step}=figureTravel(steady?cells.slice(0,2):cells,motion(),t.model);
    for(const cell of cells.slice(1)){
      t.cells.push(cell);t.duration+=step;t.times.push(t.duration);
    }
    paint(id);onStart?.();return true;
  }
  return {
    render(rows,geometry,nextRound){
      grid=geometry;
      const previous=anchors;
      if(round!==nextRound){for(const a of arrivals.values())a.release?.();arrivals.clear();round=nextRound;}
      else if(recoverArrival){
        const at=now();
        for(const row of rows){
          const old=previous.get(row.id);
          const prior=arrivals.get(row.id);
          const rebind=prior?.hold&&old&&same(old.cell,row.cell)&&old.token!==row.token;
          if(row.token&&old&&(rebind||!same(old.cell,row.cell))&&!tracks.has(row.id)){
            arrivals.get(row.id)?.release?.();
            const arrival=rebind?{from:prior.from,at:prior.at}:{from:old.cell,at};
            arrivals.set(row.id,arrival);
            // Keep the old visual anchor briefly if the new board arrived
            // ahead of its route. Never infer a route from the two cells.
            if(row.token.dataset&&!reduced()&&onTravel){
              const [q,r]=arrival.from,[x,y]=row.cell;
              const delta=[grid.xPitch*(q-x+(r-y)/2),grid.rowPitch*(r-y)];
              const transform='translate('+delta[0]+'px,'+delta[1]+'px)';
              const hold=row.token.animate([{transform},{transform}],{duration:arrivalMs,fill:'both'});
              hold.currentTime=at-arrival.at;
              const detach=onTravel(row.id,arrival.at,arrivalMs,[delta,delta],row.token,[0,arrivalMs],false);
              arrival.hold=hold;
              arrival.release=()=>{hold.cancel();if(typeof detach==='function')detach();};
              hold.finished.then(()=>{
                if(arrivals.get(row.id)===arrival){arrival.release();arrivals.delete(row.id);}
              },()=>{});
            }
          }
        }
      }
      anchors=new Map(rows.filter(r=>r.token).map(r=>[r.id,r]));
      for(const id of arrivals.keys())if(!anchors.has(id)){arrivals.get(id)?.release?.();arrivals.delete(id);}
      for(const [id,t] of tracks){
        const base=anchors.get(id);
        if(!base||!t.cells.some(c=>same(c,base.cell))||reduced())drop(id);
        else paint(id);
      }
    },
    move:(id,cells)=>start(id,cells,false),
    replay:(id,cells)=>start(id,cells,true),
    frame,finish,
    clear(){for(const id of tracks.keys())drop(id);anchors.clear();for(const a of arrivals.values())a.release?.();arrivals.clear();}
  };
}

// Only an ordered read can cover a later row notification. A reconnect,
// an incomplete hint or a safety tick always requests an unconditional read.
function mergeHint(pending,hint){
  if(pending===true||!Number.isSafeInteger(hint?.revision)||hint.revision<0||
     !Number.isSafeInteger(hint?.state)||hint.state<0)return true;
  return pending?{revision:Math.max(pending.revision,hint.revision),state:Math.max(pending.state,hint.state)}:hint;
}

// Private cues can paint immediately. The ordered reader reconciles missed
// events and board state and skips history when first joining a fight.
export function liveReader({read,deliver,reload,available,wake,ready=()=>true,responsive=false,canRetry=()=>true}){
  const gate=cueGate(deliver),markers=new Set();
  let latestTurn=-Infinity;
  let generation=0,cursor=null,state=null,busy=false,again=false,started=false,retry;
  const covered=hint=>hint!==true&&Number.isSafeInteger(cursor)&&Number.isSafeInteger(state)&&
    cursor>=hint.revision&&state>=hint.state;
  async function refresh(hint,recovering=false){
    if(!started||!available())return;
    const request=mergeHint(false,hint);
    if(covered(request))return;
    if(busy){again=mergeHint(again,request);return;}
    clearTimeout(retry);
    const current=generation;
    busy=true;
    try{
      do{
        again=false;
        const batch=await read(cursor);
        if(current!==generation||!available()||!batch)return;
        if(cursor!==null&&!ready())return;
        if(responsive&&cursor!==null&&(!Number.isSafeInteger(batch.revision)||batch.revision<cursor))return;
        if(cursor!==null){
          const events=responsive&&batch.events.length>1
            ?[...batch.events].sort((a,b)=>a.revision-b.revision):batch.events;
          for(const event of events)gate.accept(event,'read');
          if(state!==batch.state)reload(batch);
        }
        cursor=batch.revision;state=batch.state;gate.commit(cursor);
      }while(again&&!covered(again));
    }catch(error){
      console.warn('Stridens direktsynk försöker igen',error);
      // One early catch-up per failed read cycle. Keep the durable cursor
      // and the usual safety tick. Never replay a command or retry denial.
      if(responsive&&current===generation&&cursor!==null&&!recovering&&
        (error?.name==='TimeoutError'||error instanceof TypeError||error?.status===503)){
        retry=setTimeout(()=>{
          if(current===generation&&started&&available()&&ready()&&canRetry()&&!busy)void refresh(null,true);
        },350);
      }
    }
    finally{if(current===generation)busy=false;}
  }
  return {refresh,
    get reading(){return busy;},
    boardAhead(signal){
      return Number.isSafeInteger(cursor)&&Number.isSafeInteger(state)&&
        Number.isSafeInteger(signal?.revision)&&signal.revision>cursor&&
        Number.isSafeInteger(signal.state)&&signal.state>state;
    },
    // The trial covers the next cue. DEV also verifies every intervening revision.
    // Keep the durable cursor and the independent safety deadline intact.
    alreadyShown(signal){
      return Number.isSafeInteger(cursor)&&Number.isSafeInteger(state)&&signal?.state===state&&
        (responsive?gate.contiguous(signal.revision):signal.revision===cursor+1&&!gate.needsRead(signal.revision));
    },
    // A newer event with an unchanged board can be a missed dice push.
    // Ask the ordered reader immediately. Never play from a revision alone.
    missingCue(signal){
      return Number.isSafeInteger(state)&&signal?.state===state&&
        Number.isSafeInteger(signal.revision)&&gate.needsRead(signal.revision);
    },
    push(event){
      if(!started||!available())return;
      if(event.kind==='dice'||event.kind==='move'){
        if(gate.needsRead(event.previous)){void refresh();return;}
        gate.accept(event,'push');
      }else if(event.kind==='loss'||event.kind==='turn'){
        if(event.cueId&&markers.has(event.cueId))return;
        if(event.kind==='turn'&&event.sentAt<latestTurn)return;
        if(deliver(event,'push')!==false){
          if(event.kind==='turn'&&Number.isFinite(event.sentAt))latestTurn=event.sentAt;
          if(event.cueId)markers.add(event.cueId);
          if(markers.size>200)markers.delete(markers.values().next().value);
        }
      }
      // Keep authoritative state moving even if the change subscription fails.
      if(event.kind!=='dice'){
        if(responsive&&wake)wake(null,true);
        else void (wake||refresh)();
      }
    },start(){started=true;return refresh();},
    stop(){clearTimeout(retry);retry=null;gate.reset();markers.clear();latestTurn=-Infinity;generation++;started=busy=again=false;cursor=state=null;}};
}

export function encounterStream({id,read,deliver,reload,available,token,url,key,user,status,ready,turn,decision,round,fastSignals=false,earlyMove,responsive=false}){
  // The push, log trigger and row signal often describe one transaction.
  // Never delay painting. Collapse only the subsequent authoritative reads.
  let pending,deadline,timer,close,running=false,hint=false;
  // A signal read also serves as the safety read. Never postpone the next
  // check by more than five seconds, even after errors or a hidden tab.
  function schedule(){
    clearTimeout(timer);
    if(running)timer=setTimeout(()=>{schedule();wake();},5000);
  }
  function flush(){
    pending=null;
    const request=hint;hint=false;
    void reader.refresh(request);
  }
  let ahead=null;
  function wake(signal,privateChange=false){
    if((fastSignals||responsive)&&signal&&reader.alreadyShown(signal))return;
    const board=responsive&&reader.boardAhead(signal);
    if(board)ahead=Math.max(ahead??0,signal.state);
    const urgent=responsive&&(board||privateChange);
    const quick=urgent?32:48;
    hint=mergeHint(hint,signal);
    if(signal&&reader.missingCue(signal)){
      clearTimeout(pending);
      flush();
    }else if(pending){
      // A Kandra move can arrive inside the 220 ms safety/rejoin window.
      // Keep the unconditional read, but never make it wait longer.
      if((urgent||fastSignals&&earlyMove?.())&&deadline>performance.now()+quick){
        clearTimeout(pending);
        deadline=performance.now()+quick;
        pending=setTimeout(flush,quick);
      }
    }else{
      // When a board change arrives first, a player may have missed the
      // private cue. Only wait a few frames for sibling row notifications.
      // A confirmed Kandra push can fetch its board in that same window.
      const delay=urgent?quick:fastSignals&&(reader.boardAhead(signal)||earlyMove?.())?48:220;
      deadline=performance.now()+delay;
      pending=setTimeout(flush,delay);
    }
  }
  const reader=liveReader({read:cursor=>{
    schedule();
    const state=ahead;
    ahead=null;
    return responsive?read(cursor,state):read(cursor);
  },deliver,reload,available,ready,wake,responsive,canRetry:()=>owner&&owner===user?.()&&token()});
  const socket=createMapRealtime({
    getCampaign:()=>id,getToken:token,isAuthenticated:()=>Boolean(token()),
    supabaseUrl:url,publishableKey:key,signalTable:'adventure_live_signals',scopeColumn:'encounter_id',
    onRefresh:wake,onRevision:round||fastSignals||responsive?wake:undefined
  });
  // HTTP often returns before the private inbox and row subscription.
  // Bridge only an observed outage, without restarting either socket or
  // replaying an action. Keep the ordinary cursor and frame deduplication.
  let offline=false,owner,bridge,session=0,subscribed=false;
  function cancelBridge(){
    session++;
    clearTimeout(bridge);
  }
  function channelStatus(value){
    subscribed=value==='SUBSCRIBED';
    if(subscribed)cancelBridge();
    status?.(value);
  }
  return {
    offline(){
      if(!running||!(fastSignals||responsive))return;
      cancelBridge();offline=true;subscribed=false;
    },
    online(){
      if(!running||!offline)return;
      offline=false;
      const serial=session,until=Date.now()+5000;
      let budget=12;
      async function check(){
        if(serial!==session||!running||subscribed||socket.connected()||!available()||
           !owner||owner!==user?.()||!token()||Date.now()>=until)return;
        if(!reader.reading&&!pending)await reader.refresh();
        if(serial===session&&--budget>0)bridge=setTimeout(check,180);
      }
      bridge=setTimeout(check,350);
    },
    async start(){
      cancelBridge();offline=false;subscribed=false;owner=user?.();
      running=true;schedule();
      close?.();
      if(owner&&token())try{
        close=directChannel({url,key,token,user,id,status:channelStatus,turn,decision,round,receive:reader.push,reconcile:reader.refresh});
      }catch{status?.('FALLBACK');}
      socket.start();
      await reader.start();
    },
    refresh:reader.refresh,
    stop(){cancelBridge();running=false;clearTimeout(pending);pending=null;hint=false;ahead=null;clearTimeout(timer);close?.();close=null;socket.stop();reader.stop();}
  };
}

// Render only transmitted faces. No dice engine or game action runs here.
export function liveDice(layer,reduced,presented,replay){
  let card,timer,last,release;
  const recent=[];
  const clear=()=>{clearTimeout(timer);release?.();release=null;card?.remove();card=last=null;presented?.(null);};
  function show(event,actors,present){
    const actor=actors.get(event.actor),target=actors.get(event.target);
    if(!actor||(event.target&&!target))return false;
    const d=event.data;
    const presentation=present({kind:d.kind,roller:actor,target,confirmation:d.confirmation},false);
    if(!presentation?.label||presentation.hidden)return false;
    if(!['rolling','result','outcome'].includes(d.stage))return false;
    if(d.stage==='result'&&(!Array.isArray(d.faces)||!d.faces.length||d.faces.length>40||
       d.faces.some(f=>!Array.isArray(f)||![3,4,6,8,10,20,100].includes(f[0])||
         !Number.isInteger(f[1])||f[1]<1||f[1]>f[0])))return false;
    const outcome={success:'Lyckat',fail:'Misslyckat',perfect:'Perfekt',special:'Särskilt',fumble:'Fummel',
      head:'Huvud',chest:'Bröstkorg',abdomen:'Mage',left_arm:'Vänster arm',right_arm:'Höger arm',
      left_leg:'Vänster ben',right_leg:'Höger ben'}[d.outcome];
    if(d.stage==='outcome'){
      if(last?.actor===event.actor&&(last.target??null)===(event.target??null)&&last.data.kind===d.kind&&
         !!last.data.confirmation===!!d.confirmation&&outcome){
        card.firstElementChild.setAttribute('data-outcome',d.outcome);
        card.lastElementChild.textContent=outcome;
        clearTimeout(timer);timer=setTimeout(clear,3000);return true;
      }
      return false;
    }
    if(last?.data.stage==='result'){
      recent.push({actor:last.actor,target:last.target,text:card.firstElementChild.textContent+' · '+
        (last.data.faces.length>6?'Summa '+last.data.faces.reduce((sum,f)=>sum+f[1],0):
        last.data.faces.map(([s,v])=>'T'+s+' = '+v).join(', '))+' '+card.lastElementChild.textContent,until:performance.now()+3500});
      if(recent.length>2)recent.shift();
    }
    clearTimeout(timer);release?.();release=null;card?.remove();last=event;
    card=document.createElement('div');card.setAttribute('role','status');
    card.style.cssText='position:absolute;left:50%;bottom:9%;transform:translateX(-50%);max-width:90%;width:max-content;padding:10px 18px;text-align:center;color:#fff0cd;background:#17130ff5;border:1px solid #ba9653;border-radius:8px;box-shadow:0 4px 20px #000b;font:600 15px/1.45 system-ui';
    const title=document.createElement('div'),dice=document.createElement('div'),result=document.createElement('div');
    title.className='combat-roll-plaque plate-'+presentation.tone;
    title.textContent=presentation.label+' · '+presentation.name+(target?' → '+target.name_snapshot:'');
    dice.style.cssText='display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:6px 0';
    const rolling=d.stage==='rolling';
    const compact=replay&&!rolling&&d.faces.length>6;
    if(compact){
      // A large pool must still show every face without covering the map.
      const runs=[];
      for(const [sides,value] of d.faces){
        if(runs.at(-1)?.sides!==sides)runs.push({sides,values:[]});
        runs.at(-1).values.push(value);
      }
      dice.style.display='block';dice.style.fontSize='13px';
      dice.textContent=runs.map(r=>'T'+r.sides+' · '+r.values.join(', ')).join('  /  ');
    }
    for(const [sides,value] of compact?[]:rolling?[[0,0]]:d.faces){
      const die=document.createElement('span');
      die.style.cssText='display:grid;place-items:center;min-width:42px;padding:4px;border:1px solid #ddbd77;border-radius:8px;font-size:23px;background:'+presentation.themeColor;
      if(presentation.tone==='neutral')die.style.color='#211a11';
      if(replay&&!rolling){
        die.style.fontSize='19px';
        die.style.display='flex';die.style.gap='6px';die.style.justifyContent='center';
        die.style.alignItems='baseline';die.style.padding='1px 5px';
      }
      die.textContent=rolling?'◆':String(value);
      if(!rolling){
        const type=document.createElement('small');type.style.fontSize='10px';type.textContent='T'+sides;die.append(type);
      }
      dice.append(die);
      if(!reduced())die.animate(rolling?[{transform:'rotate(0)'},{transform:'rotate(360deg)'}]:
        [{transform:'scale(.7) rotate(-18deg)'},{transform:'scale(1)'}],
        {duration:rolling?900:230,iterations:rolling?Infinity:1});
    }
    const sum=document.createElement('div');
    sum.textContent=rolling?'Tärningarna rullar…':d.faces.length>1?'Summa '+d.faces.reduce((n,f)=>n+f[1],0):'';
    if(replay){
      if(!rolling&&presentation.groups?.some(group=>group.kind==='bonus')){
        let offset=0;
        sum.textContent=presentation.groups.map(group=>{
          const values=d.faces.slice(offset,offset+group.qty).map(f=>f[1]);
          offset+=group.qty;
          return (group.kind==='bonus'?'Skadebonus':'Skada')+' '+values.join(' + ');
        }).join(' · ');
      }
      card.style.bottom='clamp(8px,6%,42px)';
      card.style.maxHeight='90%';card.style.boxSizing='border-box';
      card.style.padding='7px 12px';card.style.zIndex='5';
      if(rolling&&['attack','shield','parry','magic','antimagic','resist','durability'].includes(d.kind)&&!reduced())dice.style.display='none';
    }
    card.append(title,dice,sum);
    for(const entry of recent)if(entry.until>performance.now()&&actors.has(entry.actor)&&(!entry.target||actors.has(entry.target))){
      const line=document.createElement('small');line.style.display='block';line.textContent=entry.text;
      card.append(line);setTimeout(()=>line.remove(),entry.until-performance.now());
    }
    if(d.stage==='result'&&outcome){result.textContent=outcome;title.setAttribute('data-outcome',d.outcome);}
    if(d.stage==='result'&&event.localDetail)result.textContent=event.localDetail;
    card.append(result);layer.append(card);
    timer=setTimeout(clear,rolling?12000:3000);
    if(replay)try{release=replay(card,event,presentation,reduced);}catch{ /* Keep the readout. */ }
    presented?.(event,card);
    return true;
  }
  return {show,clear(){recent.length=0;clear();},restrict(actors){
    if([...recent,last].some(e=>e&&(!actors.has(e.actor)||(e.target&&!actors.has(e.target))))){recent.length=0;clear();}
  }};
}
