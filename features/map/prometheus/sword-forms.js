import {applySwordPose} from './sword-body.js';

// Actor-space choreography. Positive X is the shield side; lateral labels
// name the source of a cut for the right-handed reference stance. The
// renderer mirrors the complete rig (including its weapon) for lefties.
const diagonal=Math.SQRT1_2;
const cut=(id,label,x,y,duration,impact)=>({id,label,duration,impact,kind:'cut',x,y});
const thrust=(id,label,y,duration,impact)=>({id,label,duration,impact,kind:'thrust',y});
export const swordForms=Object.freeze([
  cut('cut-down','Lodrätt överhugg',0,-1,2.38,1.08),
  cut('cut-down-left','Snedhugg från höger',diagonal,-diagonal,2.24,1.02),
  cut('cut-down-right','Snedhugg från vänster',-diagonal,-diagonal,2.31,1.06),
  cut('cut-left','Svep från höger',1,0,2.12,.96),
  cut('cut-right','Svep från vänster',-1,0,2.19,1.01),
  cut('cut-up-left','Stigande hugg från höger',diagonal,diagonal,2.25,1.02),
  cut('cut-up-right','Stigande hugg från vänster',-diagonal,diagonal,2.32,1.07),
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

// Two cubic Hermite segments. Match the angular speed (rad/s) on both
// sides of impact. Only the backswing and the finish come to rest.
function stroke(s,start,hit,finish,speed,before,after){
  const u=Math.min(1,Math.abs(s)/(s<0?before:after));
  return mix(hit,s<0?start:finish,u*u*(3-2*u))+s*speed*(1-u)**2;
}

function cutPose({x,y,impact,duration},t){
  const s=t-impact;
  const inside=x<0,direction=inside?-1:1;
  const low=Math.max(0,y),high=Math.max(0,-y),across=Math.abs(x);
  const wind=ease(t,0,impact-.46),recover=ease(t,impact+.31,duration);
  const w=wind-recover;

  // Wind up on the back foot. Uncoil from the hips before the arm goes.
  // From the shield side the elbow stays in front of the chest longer.
  const body=ease(t,0,impact-.47)-ease(t,impact+.23,duration-.09);
  const drive=ease(s,-.51,inside?.31:.18);
  const turn=direction*(2*drive-1);
  const release=ease(t,.03,impact-.32)-ease(t,impact+.41,duration);
  const elbow=inside?stroke(s,-.43,-.39,1.39,4.12,.47,.32)
    :stroke(s,-2.14+.15*high,-.14,.93,4.85,.47,.32);
  const hand=inside?stroke(s,-1.60,.21,1.52-.47*high,4.8,.435,.30)
    :stroke(s,-.79-.14*high,.50,1.52-.47*high,5.25,.435,.30);
  const speed=inside?7.90:8.44+(1-across)*.8;
  const point=stroke(s,inside?-2.55:-2.63,inside?-.27:-.28,1.36-.86*high,
    speed,.415+.04*low**3,.30-.145*high);

  // Cock the fist above the elbow for sweeps and over the shoulder for
  // overhead cuts. Soften these offsets on diagonals. A rising cut circles
  // outside the knee, then the edge rolls into line behind the elbow.
  const chamber=1-ease(s,-.43,-.14);
  const raised=high**3*chamber,side=across**4*chamber;
  const plane=Math.atan2(x,-y);
  const roll=plane+direction*(.12*high-1.14*low**3-.41*across**3)*(1-ease(s,-.33,-.011));
  const armPlane=plane+direction*(.58*high-1.14*low**3-.21*across)*(1-ease(s,-.39,-.02));
  function arm(angle,dx,dy){
    return [Math.sin(armPlane)*Math.sin(angle)+dx,-Math.cos(armPlane)*Math.sin(angle)+dy,Math.cos(angle)];
  }
  const height=-.22+.12*high+.22*low-(inside?.18:0)-.36*side-.58*low**3*chamber;
  const crouch=-.055-.029*low+.069*raised+drive*(.045+.059*low-.05*high);
  return {
    upper:vector(guardArm,arm(elbow,-.16+.13*across,height),w),
    forearm:vector(guardFore,arm(hand,.075+.61*raised,.15-.12*high+.76*side+.38*raised),w),
    pitch:mix(guardPitch,Math.PI/2+point,w),roll:mix(guardRoll,roll,w),
    twist:(.42+.92*turn)*body,cover:release*(.78+.22*turn),lift:-.095*body,
    shift:[.119*turn*body,-.047+crouch*body,.042+(-.112+.216*drive)*body],
    lean:(-.148+.302*drive+low*(.29-.43*drive))*body,bank:(-.164*turn+.062*x)*body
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

// A defender intercepts the edge before a free cut reaches the body.
// The paired rehearsal alone checks the swing. First follow the resistance
// under pressure, then let the blade spring free and draw back to guard.
export function contactTime(form,defence){
  // Intercept the low, rising cut on the sword side at arm's reach.
  // The shield and the other parries retain their original timing.
  const early=defence==='parry'&&form.id==='cut-up-right' ? .05 : 0;
  return form.impact-.048-.027*Math.abs(form.y)-early;
}
export {pose as guardPose,ease,mix,vector};

function boundCut(form,t,defence){
  const at=contactTime(form,defence),s=t-at;
  if(s<=0)return cutPose(form,t);
  const u=Math.min(1,s/.004);
  const give=.002*u*(2-u)+.006*ease(s,0,.055)-.076*ease(s,.055,.285);
  const action=cutPose(form,at+give);
  const release=ease(t,at+.18,form.duration-.08);
  const arm=ease(t,at+.135,form.duration-.135);
  return {
    upper:vector(action.upper,guardArm,arm),forearm:vector(action.forearm,guardFore,arm),
    pitch:mix(action.pitch,guardPitch,release),roll:mix(action.roll,guardRoll,release),
    shift:vector(action.shift,[0,-.047,.042],release),
    twist:action.twist*(1-release),lean:action.lean*(1-release),bank:action.bank*(1-release),
    cover:action.cover*(1-release),lift:action.lift*(1-release)
  };
}

// Pure sampling keeps successive playthroughs and manual seeks identical.
// The caller supplies the original skin palette freshly posed at frame one.
export function swordForm(m,id,seconds,rig,bound=false){
  if(id===readyForm.id){
    swordGuard(m,ease(seconds,0,readyForm.peak),Math.max(0,seconds-readyForm.peak),rig);
    return true;
  }
  const form=swordForms.find(f=>f.id===id);
  if(!form)return false;
  const t=Math.max(0,Math.min(form.duration,seconds));
  const action=form.kind==='thrust'?thrustPose(form,t):bound?boundCut(form,t,bound):cutPose(form,t);
  applySwordPose(m,pose(1,0,action),rig);
  return true;
}
