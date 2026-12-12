// Install only in the isolated Playwright player frame. A board redraw can
// win the race with a private cue. Watch the badge, independent of transport.
export function watchTurns(){
  const samples=[];
  let last=null,pending=false;
  function visible(){
    if(document.hidden)return null;
    const badges=[...document.querySelectorAll('.combat-map-svg [data-token-id] .combat-active-turn-badge')]
      .filter(el=>getComputedStyle(el).visibility==='visible'&&el.getBoundingClientRect().width>0);
    if(badges.length!==1)return null;
    const badge=badges[0];
    return {actor:badge.closest('[data-token-id]').dataset.tokenId,
      source:badge.closest('[data-direct-turn]')?'push':'board'};
  }
  function inspect(){
    pending=false;
    const turn=visible();
    if(!turn||turn.actor===last)return;
    const received=Date.now();
    // Require the same visible actor across two frame opportunities.
    pending=true;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      pending=false;
      const current=visible();
      if(current?.actor!==turn.actor){inspect();return;}
      last=turn.actor;
      samples.push({...turn,received,frame:Date.now(),kind:'turn'});
      if(samples.length>200)samples.shift();
    }));
  }
  const observer=new MutationObserver(()=>{if(!pending)inspect();});
  observer.observe(document.querySelector('#combatPage'),{subtree:true,childList:true});
  document.addEventListener('visibilitychange',inspectVisible);
  function inspectVisible(){if(!pending)inspect();}
  window.aleaTurnProbe={samples,visible};
  inspect();
}

export async function prepareTurns(players,actor){
  await Promise.all(players.map(async frame=>{
    await frame.evaluate(watchTurns);
    const ready=await frame.waitForFunction(id=>window.aleaTurnProbe.samples.at(-1)?.actor===id,actor,{timeout:10000});
    await ready.dispose();
  }));
}

export function matchFrame({start,kind,logId,turn}){
  const samples=kind==='turn'?window.aleaTurnProbe.samples:window.aleaEncounterTiming.snapshot().samples;
  return samples.find(t=>t.kind===kind&&t.received>=start&&
    (kind!=='turn'||t.actor===turn)&&(kind!=='loss'||t.logId===logId))||false;
}
