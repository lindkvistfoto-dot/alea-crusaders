import {bearing,magicObserver,modelOf,present} from './magic-events.js';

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
  if(row.action_type!=='attack'||!present(a)||!present(b)||a.id===b.id)return;
  const r=row.result;
  if(typeof r.success!=='boolean'||r.outcome==='fumble')return;
  const parried=r.parry_decision==='parried'&&r.parry?.success===true;
  if(modelOf(a)==='evalin'){
    const kit=s.evalinKit?.(a);
    if(!kit?.key||kit.key!==r.weapon_key||!javelin(r.weapon_name))return;
    if(r.attack_mode==='ranged')return {actor:a,clip:42,angle:bearing(a,b)};
    // Keep the four authored Bystrid strokes available to melee rulesets.
    if(!kit.armed)return;
    const low=/ben|fot/iu.test(r.hit_location?.label);
    return {actor:a,clip:!r.success?14:parried?5:low?9:1,angle:bearing(a,b)};
  }
  if(modelOf(b)!=='evalin'||!r.success)return;
  const d=r.damage;
  if(parried||d&&d.kp_after===b.current_kp&&d.net_damage>=0)
    return {actor:b,clip:parried||!d.net_damage?'block':'hit',angle:bearing(b,a)};
}
export const evalinObserver=()=>magicObserver(reaction,true);
const ease=x=>(x=Math.max(0,Math.min(1,x)),x*x*(3-2*x));

export function evalinFrame(now,phase,cue,kit){
  const frame={clip:0,t:now/1000+phase,u:0,angle:0,armed:kit.armed,mirror:kit.mirror};
  if(!cue||now>=cue.end)return frame;
  const f=Math.max(0,(now-cue.start)/(cue.end-cue.start));
  if(cue.clip==='walk'){
    // Same equal-time segments as figureTravel. No world translation in this rig.
    const a=cue.angles,j=f*a.length,i=Math.floor(j),prev=a[Math.max(0,i-1)],delta=a[i]-prev;
    const turn=prev+Math.atan2(Math.sin(delta),Math.cos(delta))*ease((j-i)*3);
    frame.angle=turn*ease(j*4)*ease((a.length-j)*4);
    const cycles=Math.min(a.length*1.42,(cue.end-cue.start)*.0036);
    frame.walk=[cycles*f,ease(f*6)*ease((1-f)*6)];
  }else{
    frame.angle=cue.angle*ease(f*6)*ease((1-f)*6);
    frame.clip=cue.clip;
    frame.u=typeof cue.clip==='number'?2.58*f-1.21:f;
  }
  return frame;
}
