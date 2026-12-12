// Observe one GM end-turn click on two visible Playwright frames on one host.
// No input, game writes, credentials or estimates based on server time.
export async function armRound(frame){
  return frame.evaluate(()=>{
    const fight=activeCombat?.id,round=activeCombat?.round_number;
    const visible=()=>!document.hidden&&activeCombat?.id===fight&&activeCombat.status==='active';
    if(window.ALEA_SUPABASE_CONFIG?.name!=='development'||!fight||!visible()||
       ['step','round'].some(k=>sessionStorage.getItem('alea:kandra-'+k)!==fight)||
       combatActiveActor()?.source_type!=='monster'||typeof combatPresentRecordedInitiative!=='function')
      throw Error('Öppna samma provstrid i båda vyerna på vaktens tur.');
    window.kandraRoundProbe?.stop();
    const now=()=>performance.timeOrigin+performance.now(),gm=combatCanManage();
    const result={fight,round,gm,click:null,first:null,ready:null,dice:null,invalid:false};
    const original=window.combatPresentRecordedInitiative;
    const start=now();
    let task;
    const click=e=>{
      if(!gm||!e.isTrusted||!e.target.closest('.combat-row-end'))return;
      if(result.click!==null)result.invalid=true;
      result.click=now();
    };
    function observe(entries,results){
      const stage=original.apply(this,arguments);
      if(stage){
        if(result.dice)result.invalid=true;
        result.dice=results.map(r=>[r.combatant_id,r.die]);
      }
      return stage;
    }
    function stop(){
      if(window.combatPresentRecordedInitiative===observe)window.combatPresentRecordedInitiative=original;
      document.removeEventListener('click',click,true);
      cancelAnimationFrame(task);
    }
    function tick(){
      const time=now();
      if(!visible()||time-start>15000||activeCombat.round_number>round+1){result.invalid=true;stop();return;}
      if(result.dice&&document.querySelector('#combatInitiativeLegend.show')?.offsetWidth)result.first??=time;
      if(!gm&&activeCombat.round_number===round+1&&window.aleaPlayerTurns?.can(combatActiveActor())){
        const button=document.querySelector('.combat-row-attack:not(:disabled)');
        if(button?.offsetWidth&&!button.closest('[inert]'))result.ready??=time;
      }
      if(result.first&&(gm||result.ready))stop();
      else task=requestAnimationFrame(tick);
    }
    window.kandraRoundProbe={result,stop};
    document.addEventListener('click',click,true);
    window.combatPresentRecordedInitiative=observe;
    task=requestAnimationFrame(tick);
    return round;
  });
}

export function roundTiming(p,g){
  if(g?.gm!==true||p?.gm!==false||p.invalid||g.invalid||!p.fight||p.fight!==g.fight||
     !Number.isSafeInteger(g.round)||p.round!==g.round||!Number.isFinite(g.click)||
     ![g.first,p.first,p.ready].every(t=>Number.isFinite(t)&&t>=g.click)||
     g.dice?.length!==2||JSON.stringify(g.dice)!==JSON.stringify(p.dice))
    throw Error('Ofullständig eller motstridig rondmätning.');
  const gmMs=g.first-g.click,playerMs=p.first-g.click,readyMs=p.ready-g.click;
  return {round:g.round+1,gmMs,playerMs,readyMs,skewMs:Math.abs(gmMs-playerMs),
    pass:Math.max(gmMs,playerMs,readyMs)<=300};
}

export async function readRound(player,gm){
  const pair=await Promise.all([player,gm].map(f=>f.evaluate(()=>{
    const probe=window.kandraRoundProbe;
    probe?.stop();return probe?.result;
  })));
  return roundTiming(...pair);
}
