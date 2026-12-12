// Observe one end-turn click on two visible Playwright frames on one host.
// No input, game writes, credentials or estimates based on server time.
export async function armRound(frame,{solo=false}={}){
  return frame.evaluate(solo=>{
    const fight=activeCombat?.id,round=activeCombat?.round_number;
    const actor=combatActiveActor();
    const visible=()=>!document.hidden&&activeCombat?.id===fight&&activeCombat.status==='active';
    if(window.ALEA_SUPABASE_CONFIG?.name!=='development'||!fight||!visible()||
       ['step','round'].some(k=>sessionStorage.getItem('alea:kandra-'+k)!==fight)||
       actor?.source_type!==(solo?'character':'monster')||!window.aleaDuelFrame||
       (solo&&!combatants.some(a=>a.visible_to_players&&a.side==='enemies'&&a.status==='dead')))
      throw Error('Öppna samma provstrid och kontrollera vems tur det är.');
    window.kandraRoundProbe?.stop();
    const now=()=>performance.timeOrigin+performance.now(),gm=combatCanManage();
    const result={fight,round,gm,solo,actor:actor.id,click:null,first:null,ready:null,dice:null,invalid:false};
    const start=now();
    let task;
    const click=e=>{
      if(gm===solo||!e.isTrusted||!e.target.closest('.combat-row-end'))return;
      if(result.click!==null||activeCombat?.round_number!==round||combatActiveActor()?.id!==actor.id)result.invalid=true;
      result.click=now();
    };
    function stop(){
      document.removeEventListener('click',click,true);
      cancelAnimationFrame(task);
    }
    function tick(){
      const time=now();
      if(!visible()||time-start>15000||activeCombat.round_number>round+1){result.invalid=true;stop();return;}
      const stage=document.querySelector('#combatRecordedInitiativeDice.painted');
      if(!result.first&&stage?.offsetWidth&&Number(stage.dataset.round)===round+1){
        try{result.dice=JSON.parse(stage.dataset.faces);}
        catch{result.invalid=true;stop();return;}
        result.first=time;
      }
      if(!gm&&activeCombat.round_number===round+1&&window.aleaPlayerTurns?.can(combatActiveActor())){
        const button=document.querySelector(solo?'.combat-row-end:not(:disabled)':'.combat-row-attack:not(:disabled)');
        if(button?.offsetWidth&&!button.closest('[inert]')&&
           (!solo||combatActiveActor()?.id===actor.id&&combatCanEndTurn(combatActiveActor())))result.ready??=time;
      }
      if(result.first&&(gm||result.ready))stop();
      else task=requestAnimationFrame(tick);
    }
    window.kandraRoundProbe={result,stop};
    document.addEventListener('click',click,true);
    task=requestAnimationFrame(tick);
    return round;
  },solo);
}

export function roundTiming(p,g){
  const solo=g?.solo===true,click=solo?p?.click:g?.click;
  if(g?.gm!==true||p?.gm!==false||p.invalid||g.invalid||!p.fight||p.fight!==g.fight||
     p.solo!==g.solo||p.actor!==g.actor||!Number.isSafeInteger(g.round)||p.round!==g.round||!Number.isFinite(click)||
     ![g.first,p.first,p.ready].every(t=>Number.isFinite(t)&&t>=click)||
     !Array.isArray(g.dice)||g.dice.length!==(solo?1:2)||g.dice.some(d=>!Array.isArray(d)||!d[0]||
       !Number.isInteger(d[1])||d[1]<1||d[1]>10)||(solo?g.dice[0][0]!==g.actor:g.dice[0][0]===g.dice[1][0])||
     JSON.stringify(g.dice)!==JSON.stringify(p.dice))
    throw Error('Ofullständig eller motstridig rondmätning.');
  const gmMs=g.first-click,playerMs=p.first-click,readyMs=p.ready-click;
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

// Measure a player's trusted end click against the first usable end action
// for the GM. A badge, an inert control or a disabled button never counts.
export async function armHandoff(frame){
  return frame.evaluate(()=>{
    const fight=activeCombat?.id,round=activeCombat?.round_number,actor=combatActiveActor();
    const gm=combatCanManage();
    if(window.ALEA_SUPABASE_CONFIG?.name!=='development'||!window.aleaDuelFrame||!fight||
       sessionStorage.getItem('alea:kandra-round')!==fight||document.hidden||
       actor?.source_type!=='character'||activeCombat.status!=='active'||
       (!gm&&!window.aleaPlayerTurns?.can(actor)))throw Error('Öppna samma provstrid på spelarens tur.');
    window.kandraHandoffProbe?.stop();
    const now=()=>performance.timeOrigin+performance.now(),start=now();
    const result={fight,round,gm,previous:actor.id,click:null,ready:null,receipt:false,invalid:false};
    let task;
    const valid=()=>!document.hidden&&activeCombat?.id===fight&&activeCombat.status==='active'&&
      activeCombat.round_number===round;
    function click(event){
      if(gm||!event.isTrusted||!event.target.closest('.combat-row-end'))return;
      if(!valid()||result.click!==null||combatActiveActor()?.id!==result.previous)result.invalid=true;
      result.click=now();
    }
    function stop(){
      document.removeEventListener('click',click,true);
      cancelAnimationFrame(task);
    }
    function tick(){
      if(!valid()||now()-start>15000){result.invalid=true;stop();return;}
      const current=combatActiveActor();
      const end=document.querySelector('.combat-row-end:not(:disabled)');
      if(current?.source_type==='monster'&&combatCanEndTurn(current)&&!window.aleaPlayerTurns?.deciding&&
         end?.offsetWidth&&!end.closest('[inert]')){
        result.ready=now();
        result.receipt=end.hasAttribute('data-gm-receipt');
        stop();
      }else task=requestAnimationFrame(tick);
    }
    window.kandraHandoffProbe={result,stop};
    if(gm)task=requestAnimationFrame(tick);
    else document.addEventListener('click',click,true);
    return round;
  });
}

export async function readHandoff(player,gm){
  const [p,g]=await Promise.all([player,gm].map(f=>f.evaluate(()=>{
    const probe=window.kandraHandoffProbe;
    probe?.stop();return probe?.result;
  })));
  if(p?.gm!==false||g?.gm!==true||p.invalid||g.invalid||!p.fight||p.fight!==g.fight||
     !p.previous||p.previous!==g.previous||!Number.isSafeInteger(g.round)||p.round!==g.round||
     !Number.isFinite(p.click)||!Number.isFinite(g.ready)||g.ready<p.click)
    throw Error('Ofullständig eller motstridig turmätning.');
  const ms=g.ready-p.click;
  return {round:g.round,ms,receipt:g.receipt,pass:ms<=300};
}
