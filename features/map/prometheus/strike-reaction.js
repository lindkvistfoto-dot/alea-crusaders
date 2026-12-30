import {bindZone,hitContact,skinned} from './hit-zones.js';
import {SPEED} from './life.js';

// Call only after the stage has validated this turn and its parry pair.
// Keep no row, health or roll on the render pose.
export function impactOf(row){
  const r=row?.result,d=r?.damage;
  if(row?.player_visible!==true||row.status!=='resolved'||row.action_type!=='attack'||
     r?.attack_mode!=='melee'||r.success!==true||r.hit_resolved!==true||r.awaiting_parry!==false||
     r.parry_decision==='parried'||r.parry?.success||d?.spell_damage||
     !Number.isFinite(d?.net_damage)||d.net_damage<0)return;
  return {source:row.combatant_id,power:d.net_damage?Math.min(1,.32+.21*Math.sqrt(d.net_damage)):.2,
    lethal:d.defeated===true};
}

export const age=p=>(p.t-p.beat)/SPEED;
const ramp=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const pulse=(t,peak,end)=>ramp(t/peak)*ramp((end-t)/(end-peak));
const palette=a=>a.palette??a.skeleton?.inverseBindMatrices??a.node.children[0]?.skeleton?.inverseBindMatrices;

// Inclusive bone ranges. Equipment shares the shoulder rotation. All
// pivots are in bind metres, resolved afresh against the sampled clip.
const rigs={
  astrid:{
    torso:[2,46,56,56,67,75],head:[5,6,67,67],neck:[67,0,1.47,0],waist:[71,0,1,0],
    arms:[[8,26,72,72],[28,46,70,70,75,75]],shoulders:[[8,.18,1.33,.03],[28,-.17,1.34,.04]],
    legs:[[47,48,58,58,60,60],[51,52,57,57,59,59]],hips:[[47,.12,.87,0],[51,-.12,.87,0]],
    shins:[[49,49,62,62,64,64],[53,53,61,61,63,63]],ankles:[[49,.18,.08,0],[53,-.17,.08,0]],
    blade:[70,-.42,2.24,.28],hand:1
  },
  guard:{
    torso:[1,7,12,16,21,25],head:[5,7],neck:[5,0,1.51,0],waist:[0,0,1,0],
    arms:[[13,16],[21,25]],shoulders:[[13,.21,1.47,0],[22,-.21,1.47,0]],
    legs:[[8,8],[17,17]],hips:[[8,.11,.99,0],[17,-.11,.99,0]],
    shins:[[9,9],[18,18]],ankles:[[9,.11,.06,0],[18,-.11,.06,0]],
    blade:[25,-.21,.78,.62],hand:1
  },
  lyra:{
    torso:[6,35,37,71,120,138,142,157,159,159],head:[6,26,120,120],neck:[8,0,0,1.43],waist:[28,0,0,.98],
    arms:[[52,71,123,138,159,159],[32,35,37,51,142,157]],shoulders:[[52,.16,0,1.33],[32,-.17,0,1.33]],
    legs:[[139,139],[140,140]],hips:[[139,.09,0,.82],[140,-.09,0,.82]],
    shins:[[141,141,5,5],[158,158,2,2]],ankles:[[5,.11,-.04,.14],[2,-.11,-.04,.14]],
    blade:[159,.27,-.54,2.04],hand:0
  },
  evalin:{
    torso:[1,11,19,28,36,50,60,60,62,67],head:[3,8,24,25,41,50,62,67],neck:[5,0,0,.94],waist:[0,0,0,.55],
    arms:[[9,11,19,23],[26,28,36,40,60,60]],shoulders:[[9,.14,0,.88],[26,-.14,0,.88]],
    legs:[[12,13],[29,30]],hips:[[12,.1,0,.52],[29,-.1,0,.52]],
    shins:[[14,14],[31,31]],ankles:[[14,.14,0,.07],[31,-.14,0,.07]],
    blade:[60,-.21,.09,1.24],hand:1
  }
};

function turn(m,ranges,pivot,angle,u=1,v=2){
  const c=Math.cos(angle),s=Math.sin(angle);
  const a=u===0?pivot.x:pivot.y,b=v===1?pivot.y:pivot.z;
  for(let n=0;n<ranges.length;n+=2){
    const end=Math.min(m.length,16*(ranges[n+1]+1));
    for(let i=16*ranges[n];i<end;i+=4){
      const offset=(i&15)===12;
      const x=m[i+u],y=m[i+v];
      m[i+u]=x*c-y*s+(offset?a*(1-c)+b*s:0);
      m[i+v]=x*s+y*c+(offset?b*(1-c)-a*s:0);
    }
  }
}

export function react(p,actor){
  const rig=rigs[p.model],t=age(p);
  if(!rig||!p.impact||!p.target||p.background||!(t>0&&t<.56)||p.data?.preparation)return;
  const zone=bindZone(p.model,p.data?.mirror?'mirror':p.kit,p.hitZone);
  if(!zone)return;
  const m=palette(actor),side=zone.startsWith('right')?1:0;
  const k=p.impact.power,force=k*pulse(t,.083,.46),lag=k*pulse(t-.046,.103,.514);
  const waist=skinned(m,rig.waist);
  if(zone==='head'){
    turn(m,rig.head,skinned(m,rig.neck),-.29*force+.099*lag);
  }else if(zone.endsWith('_arm')){
    turn(m,rig.arms[side],skinned(m,rig.shoulders[side]),.31*force-.12*lag);
  }else if(zone.endsWith('_leg')){
    const hip=skinned(m,rig.hips[side]);
    // Opposed rotations meet at the knee and leave the planted foot alone.
    const ankle=skinned(m,rig.ankles[side]);
    turn(m,rig.legs[side],hip,.065*force);
    turn(m,rig.shins[side],ankle,-.065*force);
    turn(m,rig.torso,waist,-Math.sign(hip.x-waist.x)*.14*force,0,1);
  }else{
    turn(m,rig.torso,waist,(zone==='abdomen'?.22:-.17)*force);
  }
  // Delayed secondary motion on already displaced joints.
  const neck=skinned(m,rig.neck);
  turn(m,rig.head,neck,-.067*lag);
  if(p.model==='guard')turn(m,[7,7],skinned(m,[6,0,1.69,0]),-.21*lag*Math.sin(79*t));
  if(p.model==='evalin'){
    turn(m,[41,46],skinned(m,[5,0,0,1.16]),.19*lag*Math.sin(32*t));
    turn(m,[6,6],skinned(m,[5,0,0,1.04]),.11*lag);
    turn(m,rig.arms[1],skinned(m,rig.shoulders[1]),-.11*lag);
  }
  if(p.model==='lyra'){
    turn(m,[73,119],waist,.051*lag);
    turn(m,rig.arms[0],skinned(m,rig.shoulders[0]),-.098*lag);
    actor.syncImpact?.(p.data?.mirror,lag);
  }
}

// Only bend the final arc. Leave range, root motion and contact time
// under the authored clip's control, even on unreachable targets.
export function aim(a,b,source,target){
  const rig=rigs[a.model],t=age(b);
  if(!rig||!(t>-.24&&t<.19)||a.data?.preparation||source.spearVisible===false||source.staffVisible===false)return;
  const hit=hitContact({...b,t:b.beat},target);
  if(!hit?.zone)return;
  const m=palette(source),pivot=skinned(m,rig.shoulders[rig.hand]),tip=skinned(m,rig.blade);
  const {position,scale}=source.node,dx=hit.x-position.x,dz=hit.z-position.z;
  const c=Math.cos(a.angle),s=Math.sin(a.angle);
  const x=(dx*c-dz*s)/scale.x-pivot.x,y=hit.y-position.y-pivot.y,z=dx*s+dz*c-pivot.z;
  const u=tip.x-pivot.x,v=tip.y-pivot.y,w=tip.z-pivot.z;
  const amount=ramp(1+t/.24)*ramp(1-t/(b.model==='fire'?.085:.19));
  if(!amount)return;
  const limit=(r,max)=>amount*Math.max(-max,Math.min(max,Math.atan2(Math.sin(r),Math.cos(r))));
  const yaw=limit(Math.atan2(w,u)-Math.atan2(z,x),.33);
  const pitch=limit(Math.atan2(y,z)-Math.atan2(v,w*Math.cos(yaw)-u*Math.sin(yaw)),.56);
  turn(m,rig.arms[rig.hand],pivot,-yaw,0,2);
  turn(m,rig.arms[rig.hand],pivot,-pitch);
  source.syncImpact?.(a.data?.mirror);
}
