import {attackTarget,bearing,magicObserver,modelOf,present} from './magic-events.js';

export const evalinSpan=4.2;
const javelin=name=>/^kastspjut$/iu.test(String(name).trim());

// The ordinary combat resolver owns ammo, dropped and broken weapon checks.
// An unknown loadout keeps the existing map artwork.
export function evalinKit(profile,available,keyOf){
  const eq=profile?.currentEquipment;
  if(!eq||!Array.isArray(available))return;
  const {leftHand:left,rightHand:right}=eq;
  if(left&&right)return;
  if(!left&&!right)return {key:'',armed:false,mirror:false};
  const item=left||right;
  if(item.kind!=='weapon'||!item.itemId||item.hands>1)return;
  const key=String(item.itemId);
  if(!profile.weapons?.some(w=>keyOf(w)===key&&javelin(w.name)))return;
  return {key,mirror:!!left,armed:available.some(w=>keyOf(w)===key)};
}

function reaction(row,a,b,s){
  if(row.action_type!=='attack'||!present(a)||!attackTarget(b,row.result)||a.id===b.id)return;
  const r=row.result;
  if(typeof r.success!=='boolean'||r.outcome==='fumble')return;
  const parried=r.parry_decision==='parried'&&r.parry?.success===true;
  if(modelOf(a)==='evalin'){
    const kit=s.evalinKit?.(a);
    if(!kit?.key||kit.key!==r.weapon_key||!javelin(r.weapon_name))return;
    if(r.attack_mode==='ranged')return {actor:a,clip:42,angle:bearing(a,b,r)};
    // Keep the four authored Bystrid strokes available to melee rulesets.
    if(!kit.armed)return;
    const low=/ben|fot/iu.test(r.hit_location?.label);
    return {actor:a,clip:!r.success?14:parried?5:low?9:1,angle:bearing(a,b,r)};
  }
  if(modelOf(b)!=='evalin'||!r.success)return;
  const d=r.damage;
  if(parried||d&&d.kp_after===b.current_kp&&d.net_damage>=0)
    return {actor:b,clip:parried||!d.net_damage?'block':'hit',angle:bearing(b,a)};
}
export const evalinObserver=()=>magicObserver(reaction,true);
const ease=x=>(x=Math.max(0,Math.min(1,x)),x*x*(3-2*x));

// Web Animations ease-out is cubic-bezier(0,0,.58,1). Only the first
// segment of a quick route uses this timing, even if a later cue extends it.
function easeOut(x){
  let a=0,b=1;
  for(let n=0;n<12;n++){
    const u=(a+b)*.5;
    if(u*u*(1.74-.74*u)<x)a=u;else b=u;
  }
  return ease((a+b)*.5);
}
export function travelPose(cue,now){
  const {start,end,times,angles,quick}=cue,dt=Math.max(0,Math.min(end-start,now-start));
  const n=angles.length;
  let i=0,f;
  if(times?.length===n+1){
    while(i+1<n&&dt>=times[i+1])i++;
    f=(dt-times[i])/(times[i+1]-times[i]);
  }else{
    const j=n*dt/(end-start);
    i=Math.min(n-1,Math.floor(j));f=j-i;
  }
  if(!i&&quick)f=easeOut(f);
  const prev=angles[Math.max(0,i-1)],delta=angles[i]-prev;
  const turn=prev+Math.atan2(Math.sin(delta),Math.cos(delta))*ease(f*3);
  const j=i+f;
  return {angle:turn*ease(j*4)*ease((n-j)*4),progress:j/n};
}
export function evalinFrame(now,phase,cue,kit){
  const frame={clip:0,t:now/1000+phase,u:0,angle:0,armed:kit.armed,mirror:kit.mirror};
  if(!cue||now>=cue.end)return frame;
  const f=Math.max(0,(now-cue.start)/(cue.end-cue.start));
  if(cue.clip==='walk'){
    const {angle,progress}=travelPose(cue,now);
    frame.angle=angle;
    const cycles=Math.min(cue.angles.length*1.42,(cue.end-cue.start)*.0036);
    frame.walk=[cycles*progress,ease(f*6)*ease((1-f)*6)];
  }else{
    frame.angle=cue.angle*ease(f*6)*ease((1-f)*6);
    frame.clip=cue.clip;
    frame.u=typeof cue.clip==='number'?2.58*f-1.21:f;
  }
  return frame;
}
