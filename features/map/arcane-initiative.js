import {recordedOpening} from './adventure-opening-replay.js';

const palette={
  player:{label:'Spelare',base:'#0b3522',shine:'#69b68a',accent:'#286346'},
  foe:{label:'Fiende',base:'#641b1d',shine:'#da7166',accent:'#91332c'},
  npc:{label:'SLP',base:'#102e52',shine:'#7fadcf',accent:'#305584'}
};
const group={player:0,foe:1,npc:2};

function roleOf(row){
  if(row.side==='enemies')return 'foe';
  if(row.side==='heroes'&&row.source_type==='character'&&!row.state?.is_npc&&!row.is_npc)return 'player';
  return 'npc';
}

// Only project the rows and rolls this particular viewer received. Never infer
// missing combatants from ranks or reveal an empty slot for a hidden actor.
export function initiativeEntries(fight,actors,logs,gm,now=Date.now()){
  if(fight?.phase==='initiative'||!fight?.active_actor_id)return [];
  // Joining or reloading mid-round should never interrupt a later turn.
  if(logs.some(log=>log.event_type==='turn_end'&&Number(log.round_number)===Number(fight.round_number)&&
    (!log.combat_id||log.combat_id===fight.id)&&(gm||log.player_visible===true)))return [];
  const visible=actors.filter(a=>a.state?.in_reserve!==true&&!['dead','removed'].includes(a.status));
  const results=recordedOpening(fight,visible,logs,gm,now);
  if(!results)return [];
  return arrangeInitiative(results,visible);
}

export function arrangeInitiative(results,visible){
  const byId=new Map(visible.map(a=>[String(a.id),a]));
  // Before the dice land, keep the grid independent of the result.
  const entries=results.filter(result=>byId.has(result.combatant_id)).map((result,index)=>{
    const role=roleOf(byId.get(result.combatant_id));
    return {...result,rank:index+1,role,...palette[role]};
  });
  return entries.sort((a,b)=>group[a.role]-group[b.role]||
    a.combatant_id.localeCompare(b.combatant_id));
}

export function roundPresentation(reduced,onReveal,opening){
  let current=null;
  // Load the art in the encounter frame, outside the Play / turn action.
  const ready=import('../../src/features/dice/initiative/scene.js').catch(()=>null);
  function prepare(eligible){
    // Suspending the iframe releases its graphics context. Start warming
    // the replacement while the encounter data is still being read.
    // At the lobby, pass only the finishes in display order. No identifiers,
    // ranks or random values are needed for this detached frame.
    const roles=eligible?.length&&eligible.length<=20?
      eligible.map(roleOf).sort((a,b)=>group[a]-group[b]):null;
    void ready.then(scene=>scene?.prepare(reduced(),roles)).catch(()=>{});
  }
  prepare();

  function stop(){
    if(!current)return;
    const state=current;
    const {events,stage,frame,timer}=state;
    current=null;
    opening?.clear();
    events.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    state.dispose?.();
    stage.remove();
    reveal(state,false);
  }
  function reveal(state,announce=true){
    if(state.revealed)return;
    state.revealed=true;
    if(announce)state.summary.textContent=state.orderText;
    onReveal?.(Number(state.round));
  }
  function reconcile(fight,actors,gm){
    if(!current)return;
    const visible=new Set(actors.filter(a=>(gm||a.visible_to_players===true)&&!a.state?.in_reserve&&!['dead','removed'].includes(a.status)).map(a=>String(a.id)));
    if(fight?.status!=='active'||fight.round_number!==current.round||
        fight.active_actor_id!==current.actor||current.ids.some(id=>!visible.has(id)))stop();
  }
  function play(fight,entries){
    const layer=document.getElementById('combatDiceLayer');
    if(!entries.length||!layer||combatDiceBusy)return false;
    stop();
    combatHideInitiativeLegend();
    const stage=document.createElement('div');
    stage.id='combatRecordedInitiativeDice';
    stage.className='arcane-initiative';
    stage.setAttribute('role','status');
    stage.setAttribute('aria-live','polite');
    layer.append(stage);
    if(!combatPositionDiceLayer()){stage.remove();return false;}
    const canvas=document.createElement('canvas');
    // scene.js measures the visible square once the canvas is mounted.
    canvas.width=canvas.height=1080;
    canvas.setAttribute('aria-hidden','true');
    const round=fight.round_number;
    stage.dataset.round=String(round);
    const ordered=[...entries].sort((a,b)=>a.rank-b.rank);
    if(window.aleaDuelFrame)stage.dataset.faces=JSON.stringify(ordered.map(a=>[a.combatant_id,a.die]));
    const summary=document.createElement('span');
    summary.textContent='Slår initiativ …';
    const orderText='Stridsrunda '+round+' · '+ordered.map(a=>
      a.rank+'. '+a.name+' ('+a.label+') · SMI '+a.smi+' + T10 '+a.die+' = '+a.total).join(' · ');
    stage.append(summary);
    const events=new AbortController();
    const state=current={stage,events,round,actor:fight.active_actor_id,ids:entries.map(e=>e.combatant_id),summary,orderText};
    // Capture without consuming the event. The same click can select a target.
    for(const type of ['click','pagehide','wheel','visibilitychange']){
      window.addEventListener(type,stop,{capture:true,passive:true,signal:events.signal});
    }
    const listen={capture:true,passive:true,signal:events.signal};
    window.addEventListener('keydown',e=>{
      if(opening?.active&&e.key==='Escape')opening.finish();
      else stop();
    },listen);
    const still=reduced();
    if(Number(round)===1&&!still&&opening?.begin(()=>{
      if(current!==state||!stage.isConnected||combatDiceBusy)return stop();
      stage.style.display='';
      roll();
    },stop)){
      // Keep the reservation so redraws cannot start a second throw.
      // No overlay, lettering or dice cover the establishing shot.
      stage.style.display='none';
      window.addEventListener('pointerdown',opening.interrupt,listen);
      return true;
    }
    roll();
    return true;
    function roll(){
      state.timer=setTimeout(stop,still?2100:5000);
      ready.then(start).catch(textOnly);
    }
    function textOnly(){
      if(current!==state)return;
      state.dispose?.();
      stage.querySelectorAll('canvas').forEach(el=>el.remove());
      stage.classList.add('text-only');
      reveal(state);
    }
    function start(scene){
      if(current!==state||!stage.isConnected)return;
      if(!scene)return textOnly();
      stage.append(canvas);
      const paint=scene.createScene(canvas,round,entries,still);
      state.dispose=paint.dispose;
      const start=performance.now(),advance=scene.throwClock();
      let rolled=false,landed=false,due=0;
      function frame(at){
        if(current!==state)return;
        if(!stage.isConnected)return stop();
        const elapsed=Math.max(0,at-start)/1000;
        if(elapsed>=4.5)return stop();
        // Keep the 60 Hz phase through the opening glint and the first die.
        // One draw per pulse at most, even after a blocked frame.
        const interval=1000/60;
        if(at+.9>=due){
          due=(due&&at-due<interval?due:at)+interval;
          const t=advance(elapsed);
          if(!still&&!rolled&&t>=scene.startRoll){rolled=true;window.aleaAudio?.play('dice.roll');}
          if(!still&&!landed&&t>=scene.land){landed=true;window.aleaAudio?.play('dice.land');}
          try{if(paint(still?3.5:t))reveal(state);}
          catch(error){textOnly();console.warn('Visar sparad turordning',error);return;}
          stage.classList.add('painted');
          // The order is static after the last glint. Let CSS handle the fade.
          if(!still&&t>=3.74){
            stage.classList.add('settled');
            clearTimeout(state.timer);
            state.timer=setTimeout(stop,Math.max(0,4500-1000*t));
            return;
          }
        }
        if(!still)state.frame=requestAnimationFrame(frame);
      }
      // A receipt can arrive just before paint. Draw only the opening
      // glint in this microtask. The heavier WebGL work starts later.
      if(window.aleaDuelFrame&&!still)frame(start);
      else state.frame=requestAnimationFrame(frame);
    }
  }
  function suspend(){
    stop();
    void ready.then(scene=>scene?.releaseInitiative());
  }
  return {play,prepare,stop,suspend,reconcile,waiting:round=>Number(current?.round)===round&&!current.revealed};
}
