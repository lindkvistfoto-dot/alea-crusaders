import {directChannel,cueGate} from './adventure-direct.js';
import {createMapRealtime} from './realtime.js';
import {figureTravel,landFigure} from './living-hex.js';

const same=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];

// Keep the animation on the same timeline when the authoritative board
// replaces its SVG halfway through a move. Never interpolate a missing leg.
export function liveTravel({now=()=>performance.now(),reduced=()=>false,motion,alignToCue=false}){
  const tracks=new Map();
  let anchors=new Map(),grid;
  function paint(id){
    const base=anchors.get(id),track=tracks.get(id);
    if(!base||!track||!grid)return;
    const elapsed=now()-track.start;
    if(track.token===base.token&&track.drawn===track.cells.length)return;
    track.animation?.cancel();
    const points=track.cells.map(([q,r])=>[grid.xPitch*(q-base.cell[0]+(r-base.cell[1])/2),grid.rowPitch*(r-base.cell[1])]);
    const frames=points.map(([x,y],i)=>({transform:'translate('+x+'px,'+y+'px)',offset:track.times[i]/track.duration}));
    const settled=same(base.cell,track.cells.at(-1));
    if(elapsed>=track.duration&&settled){tracks.delete(id);return;}
    track.token=base.token;track.drawn=track.cells.length;
    // The opted-in step starts on receipt of the authorised cue, including
    // when it arrives between paints. Never backdate it to the input event.
    if(track.quickStart)frames[0].easing='ease-out';
    const animation=base.token.animate(frames,{duration:track.duration,easing:'linear',fill:settled?'none':'forwards'});
    track.animation=animation;
    if(track.quickStart&&animation.timeline===base.token.ownerDocument?.timeline&&
       Number.isFinite(animation.timeline?.currentTime))animation.startTime=track.start;
    else animation.currentTime=Math.max(0,elapsed);
    animation.finished.then(()=>{
      if(track.animation!==animation||tracks.get(id)!==track)return;
      const face=base.token.querySelector('[data-face]');
      if(face&&!reduced())landFigure(face);
      if(settled)tracks.delete(id);
    },()=>{});
  }
  function drop(id){tracks.get(id)?.animation?.cancel();tracks.delete(id);}
  return {
    render(rows,geometry){
      grid=geometry;
      anchors=new Map(rows.filter(r=>r.token).map(r=>[r.id,r]));
      for(const [id,t] of tracks){
        const base=anchors.get(id);
        if(!base||!t.cells.some(c=>same(c,base.cell))||reduced())drop(id);
        else paint(id);
      }
    },
    move(id,cells){
      const base=anchors.get(id);
      if(!base||!grid||cells.length<2||reduced())return false;
      let t=tracks.get(id);
      if(t&&!same(t.cells.at(-1),cells[0])){drop(id);t=null;}
      if(!t&&!same(base.cell,cells[0]))return false;
      if(!t||now()>=t.start+t.duration){
        t?.animation?.cancel();
        t={start:now(),duration:0,cells:[cells[0]],times:[0],quickStart:alignToCue&&cells.length<=3};
        tracks.set(id,t);
      }
      const {step}=figureTravel(cells,motion());
      for(const cell of cells.slice(1)){
        t.cells.push(cell);t.duration+=step;t.times.push(t.duration);
      }
      paint(id);return true;
    },
    clear(){for(const id of tracks.keys())drop(id);anchors.clear();}
  };
}

// Private cues can paint immediately. The ordered reader reconciles missed
// events and board state and skips history when first joining a fight.
export function liveReader({read,deliver,reload,available,ready=()=>true,canRetry=()=>true,prepareMove}){
  const gate=cueGate(deliver);
  let generation=0,cursor=null,state=null,busy=false,again=false,started=false,retry,moveRevision=null;
  async function refresh(recovering=false){
    if(!started||!available())return;
    if(busy){again=true;return;}
    clearTimeout(retry);
    const current=generation;
    busy=true;
    try{
      do{
        again=false;
        const move=moveRevision;
        moveRevision=null;
        const early=move!==null&&move>cursor?prepareMove?.():null;
        const batch=await read(cursor);
        if(current!==generation||!available()||!batch)return;
        if(cursor!==null&&!ready())return;
        if(cursor!==null){
          for(const event of batch.events)gate.accept(event,'read');
          if(state!==batch.state){
            // A private cue is not proof of movement. The ordered response
            // must include the same visible movement at the exact revision.
            if(early&&batch.revision===move&&batch.events.some(e=>e.kind==='move'&&e.revision===move))reload(early);
            else reload();
          }
        }
        cursor=batch.revision;state=batch.state;gate.commit(cursor);
      }while(again);
    }catch(error){
      console.warn('Stridens direktsynk försöker igen',error);
      if(current===generation&&cursor!==null&&!recovering&&
         (error?.name==='TimeoutError'||error instanceof TypeError||error?.status===503)){
        retry=setTimeout(()=>{
          if(current===generation&&started&&available()&&ready()&&canRetry()&&!busy)void refresh(true);
        },350);
      }
    }
    finally{if(current===generation)busy=false;}
  }
  return {refresh,get reading(){return busy;},push(event){
      if(!started||!available())return;
      if(event.kind==='dice'||event.kind==='move'){
        if(gate.needsRead(event.previous)){void refresh();return;}
        if(gate.accept(event,'push')&&event.kind==='move')
          moveRevision=Math.max(moveRevision??0,event.revision);
      }else if(event.kind==='loss'||event.kind==='turn')deliver(event,'push');
      // Keep authoritative state moving even if the change subscription fails.
      if(event.kind!=='dice')void refresh();
    },start(){started=true;return refresh();},
    stop(){clearTimeout(retry);moveRevision=null;gate.reset();generation++;started=busy=again=false;cursor=state=null;}};
}

export function encounterStream({id,read,deliver,reload,available,token,url,key,user,status,ready,turn,prepareMove}){
  let owner,bridge,session=0,running=false,offline=false,subscribed=false;
  const current=()=>running&&owner&&owner===user?.()&&token();
  const reader=liveReader({read,deliver,reload,available,ready,prepareMove,canRetry:current});
  function cancelBridge(){session++;clearTimeout(bridge);}
  function channelStatus(value){
    subscribed=value==='SUBSCRIBED';
    if(subscribed)cancelBridge();
    status?.(value);
  }
  const socket=createMapRealtime({
    getCampaign:()=>id,getToken:token,isAuthenticated:()=>Boolean(token()),
    supabaseUrl:url,publishableKey:key,signalTable:'adventure_live_signals',scopeColumn:'encounter_id',
    onRefresh:reader.refresh
  });
  let timer,close;
  return {
    offline(){
      if(!running)return;
      cancelBridge();offline=true;subscribed=false;
    },
    online(){
      if(!running||!offline)return;
      offline=false;
      const serial=session,until=Date.now()+5000;
      let budget=12;
      async function check(){
        if(serial!==session||!current()||subscribed||socket.connected()||!available()||Date.now()>=until)return;
        if(!reader.reading)await reader.refresh();
        if(serial===session&&--budget>0)bridge=setTimeout(check,180);
      }
      bridge=setTimeout(check,350);
    },
    async start(){
      cancelBridge();offline=false;subscribed=false;owner=user?.();running=true;
      clearInterval(timer);
      timer=setInterval(reader.refresh,5000);
      close?.();
      if(user?.()&&token())try{
        close=directChannel({url,key,token,user,id,status:channelStatus,turn,receive:reader.push,reconcile:reader.refresh});
      }catch{status?.('FALLBACK');}
      socket.start();
      await reader.start();
    },
    refresh:reader.refresh,
    stop(){cancelBridge();running=false;clearInterval(timer);close?.();close=null;socket.stop();reader.stop();}
  };
}

// Render only transmitted faces. No dice engine or game action runs here.
export function liveDice(layer,reduced){
  let card,timer,last;
  const recent=[];
  const clear=()=>{clearTimeout(timer);card?.remove();card=last=null;};
  function show(event,actors,present){
    const actor=actors.get(event.actor),target=actors.get(event.target);
    if(!actor||(event.target&&!target))return false;
    const d=event.data;
    const presentation=present({kind:d.kind,roller:actor,target,confirmation:d.confirmation},false);
    if(!presentation?.label||presentation.hidden)return false;
    const outcome={success:'Lyckat',fail:'Misslyckat',perfect:'Perfekt',special:'Särskilt',fumble:'Fummel',
      head:'Huvud',chest:'Bröstkorg',abdomen:'Mage',left_arm:'Vänster arm',right_arm:'Höger arm',
      left_leg:'Vänster ben',right_leg:'Höger ben'}[d.outcome];
    if(d.stage==='outcome'){
      if(last?.actor===event.actor&&last?.data.kind===d.kind&&outcome){
        card.lastElementChild.textContent=outcome;
        clearTimeout(timer);timer=setTimeout(clear,3000);return true;
      }
      return false;
    }
    if(last?.data.stage==='result'){
      recent.push({actor:last.actor,target:last.target,text:card.firstElementChild.textContent+' · '+
        last.data.faces.map(([s,v])=>'T'+s+' = '+v).join(', ')+' '+card.lastElementChild.textContent,until:performance.now()+3500});
      if(recent.length>2)recent.shift();
    }
    clear();last=event;
    card=document.createElement('div');card.setAttribute('role','status');
    card.style.cssText='position:absolute;left:50%;bottom:9%;transform:translateX(-50%);max-width:90%;width:max-content;padding:10px 18px;text-align:center;color:#fff0cd;background:#17130ff5;border:1px solid #ba9653;border-radius:8px;box-shadow:0 4px 20px #000b;font:600 15px/1.45 system-ui';
    const title=document.createElement('div'),dice=document.createElement('div'),result=document.createElement('div');
    title.className='combat-roll-plaque '+presentation.tone;
    title.textContent=presentation.label+' · '+presentation.name+(target?' → '+target.name_snapshot:'');
    dice.style.cssText='display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:6px 0';
    const rolling=d.stage==='rolling';
    for(const [sides,value] of rolling?[[0,0]]:d.faces){
      const die=document.createElement('span');
      die.style.cssText='display:grid;place-items:center;min-width:42px;padding:4px;border:1px solid #ddbd77;border-radius:8px;font-size:23px;background:'+presentation.themeColor;
      if(presentation.tone==='neutral')die.style.color='#211a11';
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
    card.append(title,dice,sum);
    for(const entry of recent)if(entry.until>performance.now()&&actors.has(entry.actor)&&(!entry.target||actors.has(entry.target))){
      const line=document.createElement('small');line.style.display='block';line.textContent=entry.text;
      card.append(line);setTimeout(()=>line.remove(),entry.until-performance.now());
    }
    if(d.stage==='result'&&outcome)result.textContent=outcome;
    card.append(result);layer.append(card);
    timer=setTimeout(clear,rolling?12000:3000);return true;
  }
  return {show,clear(){recent.length=0;clear();},restrict(actors){
    if([...recent,last].some(e=>e&&(!actors.has(e.actor)||(e.target&&!actors.has(e.target))))){recent.length=0;clear();}
  }};
}
