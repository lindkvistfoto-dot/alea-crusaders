import {applySwordPose} from './sword-body.js';

// Actor-space choreography. Positive X is the shield side; lateral labels
// name the source of a cut for the right-handed reference stance. The
// renderer mirrors the complete rig (including its weapon) for lefties.
const diagonal=Math.SQRT1_2;
const cut=(id,label,x,y,duration,impact,lead=0)=>({id,label,duration,impact,kind:'cut',x,y,lead});
const thrust=(id,label,y,duration,impact)=>({id,label,duration,impact,kind:'thrust',y});
export const swordForms=Object.freeze([
  cut('cut-down','Lodrätt överhugg',0,-1,2.38,1.08),
  cut('cut-down-left','Snedhugg från höger',diagonal,-diagonal,2.24,1.02,.03),
  cut('cut-down-right','Snedhugg från vänster',-diagonal,-diagonal,2.31,1.06,-.005),
  cut('cut-left','Svep från höger',1,0,2.12,.96,.01),
  cut('cut-right','Svep från vänster',-1,0,2.19,1.01,-.016),
  cut('cut-up-left','Stigande hugg från höger',diagonal,diagonal,2.25,1.02),
  cut('cut-up-right','Stigande hugg från vänster',-diagonal,diagonal,2.32,1.07,-.052),
  cut('cut-up','Lodrätt underhugg',0,1,2.27,1.03),
  thrust('thrust-high','Högt stick',1,1.96,.89),
  thrust('thrust-mid','Rakt stick',0,1.79,.78),
  thrust('thrust-low','Lågt stick',-1,2.03,.91)
].map(Object.freeze));

const ease=(t,a,b)=>{
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
};
const mix=(a,b,w)=>a+(b-a)*w;
const vector=(a,b,w)=>a.map((v,i)=>mix(v,b[i],w));
const still=[0,0,0];
const guardArm=[-.44,-.7,.58],guardFore=[-.048,.4,.90];
const guardPitch=.56,guardRoll=-.12;

function pose(weight,time,action){
  const breath=Math.sin(time*Math.PI/1.8);
  const {upper=guardArm,forearm=guardFore,pitch=guardPitch,roll=guardRoll,twist=0,
    cover=0,lift=0,shift=[0,-.047,.042],lean=0,bank=0}=action||{};
  const yaw=-.245+twist;
  return {weight,open:cover*weight,
    upper,forearm,
    pitch:(pitch+.019*breath)*weight,roll:(roll+.021*breath)*weight,
    shift:vector(still,[shift[0],shift[1]+.004*breath,shift[2]],weight),
    chest:vector(still,[.17+lean+.009*breath,yaw,-.035+bank],weight),
    look:vector(still,[-.115-lean*.74,-yaw*.89,.027-bank*.77],weight),
    cover:vector(still,[-.54+cover*.19,.21,-1.43+cover*.61],weight),
    shield:vector(still,[-.98+cover*.41-lift,-.32+cover*.26,.39+cover*.13],weight)
  };
}

export const readyForm=Object.freeze({id:'guard',label:'Stridsposition',duration:4.65,peak:1.05});
export function swordGuard(m,amount=1,seconds=0,rig){
  if(amount>0)applySwordPose(m,pose(amount,seconds),rig);
}

// The body leads, then elbow, then point. Smooth through contact rather
// than treating it as a key where the sword would slow down or stop.
function cutPose({x,y,impact,duration,lead},t){
  const s=t-impact+lead;
  const wind=ease(t,0,impact-.29),recover=ease(t,impact+.27,duration);
  const w=wind-recover;
  const arc=(a,b,delay)=>mix(a,b,ease(s,-.30+delay,.24+delay));
  const inside=x<0,low=Math.max(0,y),high=Math.max(0,-y);
  function direction(angle,dx,dy){
    return [x*Math.sin(angle)+dx,y*Math.sin(angle)+dy,Math.cos(angle)];
  }
  const u=arc(inside?-.88:-1.22,inside?1.23:.98,-.02);
  const f=arc(-.48+low*.43,1.3-high*.16,.008);
  const a=direction(u,-.19+.23*Math.abs(x),-.27+.15*high);
  const b=direction(f,.075,.07-.16*high);
  const beta=arc(-1.74+.59*low,.91-.39*high,.02);
  const turn=x===0?.75:x;
  const drive=ease(s,-.34,.22),load=ease(t,0,impact-.36);
  const body=load-ease(t,impact+.19,duration-.07);
  const transfer=turn*(2*drive-1);
  const release=ease(t,.04,impact-.12)-ease(t,impact+.34,duration);
  const roll=Math.atan2(x,-y);
  return {
    upper:vector(guardArm,a,w),forearm:vector(guardFore,b,w),
    pitch:mix(guardPitch,Math.PI/2+beta,w),
    roll:mix(guardRoll,roll,w),twist:(.46+.64*transfer)*body,
    cover:release*(.71+.27*transfer),lift:-.065*body,
    shift:[.094*transfer*body,-.047+body*(-.028-low*.019+drive*.019),
      .042+(-.084*load+.158*drive)*body],
    lean:(-.066+.17*drive)*body,bank:(-.085*transfer+.055*x)*body
  };
}

function thrustPose({y,duration,impact},t){
  const chamber=ease(t,0,impact-.28)-ease(t,impact+.22,duration);
  const reach=ease(t,impact-.31,impact+.055)-ease(t,impact+.12,duration-.3);
  const body=ease(t,impact-.39,impact+.03)-ease(t,impact+.19,duration-.17);
  const extension=vector([-.47,-.64+.31*y,-.29],[-.16+.2*y,-.23+.40*y,1],reach);
  const point=vector([.26,-.04+.04*y,.96],[.27,-.28+.03*y,1],reach);
  return {
    upper:vector(guardArm,extension,chamber),forearm:vector(guardFore,point,chamber),
    pitch:mix(guardPitch,Math.PI/2-.29-.16*y-.1*(1-reach),chamber),
    roll:mix(guardRoll,.36+.17*y,chamber),
    twist:-.16*chamber+1.02*body,cover:.37*chamber+.48*body,lift:.065*chamber,
    shift:[-.064*chamber+.113*body,-.047-.024*chamber-(.016-.028*y)*body,
      .042-.068*chamber+.172*body],
    lean:-.038*chamber+(.17-.081*y)*body,bank:.065*chamber-.15*body
  };
}

// Pure sampling keeps successive playthroughs and manual seeks identical.
// The caller supplies the original skin palette freshly posed at frame one.
export function swordForm(m,id,seconds,rig){
  if(id===readyForm.id){
    swordGuard(m,ease(seconds,0,readyForm.peak),Math.max(0,seconds-readyForm.peak),rig);
    return true;
  }
  const form=swordForms.find(f=>f.id===id);
  if(!form)return false;
  const t=Math.max(0,Math.min(form.duration,seconds));
  applySwordPose(m,pose(1,0,form.kind==='cut'?cutPose(form,t):thrustPose(form,t)),rig);
  return true;
}
