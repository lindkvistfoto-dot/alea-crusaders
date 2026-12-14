import {arrivalMs} from './salamander-arrival.js';

// Expert, Magi pp. 3 and 7. S is the selected spell's unmodified FV.
// Keep an already resolved duration stable across retries and sheet changes.
export function elementalRounds(action){
  const source=action?.source_data;
  const raw=action?.result?.summon_rounds??source?.spell_fv;
  const base=typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):raw;
  const rounds=action?.result?.summon_rounds==null&&Number.isSafeInteger(base)?base*(1+(source?.duration_eg??0)):base;
  if(Number.isSafeInteger(rounds)&&rounds>=1&&rounds<=9999)return {rounds};
  return {error:'Giltigt FV saknas för '+(source?.spell_name||'besvärjelsen')+'. Kontrollera besvärjelsens FV före kastet.'};
}
function ordered(rows){
  return rows.sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||''))||
    Number(a.sort_order)-Number(b.sort_order)||Number(a.state.summon_instance_index)-Number(b.state.summon_instance_index));
}
export function firstTurns(rows,round){
  return ordered(rows.filter(({status,state:s})=>status==='active'&&s?.summoning_action_id&&
    s.summon_first_round===round&&!s.summon_bond&&!s.summon_dismissed&&!s.in_reserve&&s.summon_last_round>=round));
}
export function expiring(rows,round){
  return ordered(rows.filter(({status,state:s,current_kp,visible_to_players})=>status==='active'&&current_kp>0&&
    visible_to_players===true&&s?.summoning_action_id&&s.summon_first_round&&s.summon_last_round===round&&
    !s.in_reserve&&!s.summon_dismissed));
}

// Transient camera effect only. Never write a preset or a saved map position.
export async function playDepartures(rows,root,active,ignite,wait=ms=>new Promise(r=>setTimeout(r,ms))){
  const svg=root?.querySelector('.combat-map-svg');
  if(!svg||!active())return;
  const tokens=new Map([...svg.querySelectorAll('[data-token-id]')].map(t=>[t.dataset.tokenId,t]));
  const origin=svg.getAttribute('viewBox');
  const [x,y,w,h]=String(origin).split(/\s+/).map(Number);
  if(!(w>0&&h>0))return;
  let previous=[x,y,w,h],last=origin;
  const valid=()=>svg.isConnected&&svg.getAttribute('viewBox')===last&&active();
  const move=async next=>{
    for(let i=1;i<=16;i++){
      await wait(16);
      if(!valid())return false;
      const t=(1-Math.cos(Math.PI*i/16))/2;
      last=previous.map((v,j)=>v+(next[j]-v)*t).join(' ');
      svg.setAttribute('viewBox',last);
    }
    previous=next;
    return true;
  };
  const fades=[];
  let complete=false;
  try{
    for(const row of rows){
      const token=tokens.get(row.id);
      if(!token?.isConnected||!valid())continue;
      const rect=token.getBoundingClientRect(),matrix=svg.getScreenCTM();
      if(!matrix||!rect.width||!rect.height)continue;
      const center=svg.createSVGPoint();
      center.x=rect.x+rect.width/2;center.y=rect.y+rect.height/2;
      const p=center.matrixTransform(matrix.inverse());
      if(!await move([p.x-w/4,p.y-h/4,w/2,h/2]))return;
      if(row.state.summon_element==='eld'&&ignite(row)){
        await wait(arrivalMs);
        if(!valid())return;
      }
      fades.push(token.animate([{opacity:1},{opacity:0}],{duration:200,fill:'forwards'}));
      await wait(210);
    }
    if(fades.length&&valid())complete=await move([x,y,w,h]);
  }finally{
    // Hold the final frame until the server update replaces the token.
    // If a write fails, never leave a visible participant hidden indefinitely.
    for(const fade of fades)if(complete)setTimeout(()=>fade.cancel(),3000);else fade.cancel();
    if(svg.getAttribute('viewBox')===last)svg.setAttribute('viewBox',origin);
  }
}
