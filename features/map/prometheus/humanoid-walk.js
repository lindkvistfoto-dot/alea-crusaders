// Adapt the common cadence to the two rigs with baked inverse binds.
// All dimensions are local metres. Sample afresh on either camera's clock.
import {hinge} from './anatomy.js';
import {combatStep} from './combat-walk.js';
import {turn} from './rig-turn.js';

const span=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mix=(a,b,w)=>a.map((v,i)=>v+(b[i]-v)*w);
function at(m,j,[x,y,z]){
  const i=j*16;
  return [0,1,2].map(r=>m[i+r]*x+m[i+r+4]*y+m[i+r+8]*z+m[i+r+12]);
}

// Move the joint to its new pivot and align a limb without scaling or
// twisting it. The kneecap follows the bisector of the thigh and shin.
function rotation(a,b){
  const axis=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const n=Math.hypot(...axis);
  const k=n?Math.atan2(n,a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/n:0;
  return axis.map(x=>x*k);
}
function align(m,chain,from,to,axis){
  turn(m,chain,from,axis,1,to[1]-from[1],to[2]-from[2],to[0]-from[0]);
}

const shieldArm=[...span(8,26),72],shieldForearm=[...span(10,26),72];
const swordArm=[...span(28,46),70,73,74,75],swordForearm=[...span(30,46),70,75];

const astrid={
  waist:[.005,1.008,-.046],neck:[.006,1.48,.054],
  pelvis:[0,1,55,56,65,66],chest:[...span(2,46),...span(67,75)],head:[5,6,67,68,69],
  legs:[
    {hip:[.1093,.9137,-.0202],knee:[.1544,.5095,.0141],ankle:[.1856,.0744,-.0087],
      upper:[47,58],cap:[48,60],lower:[49,62],foot:[50,64]},
    {hip:[-.0966,.9137,-.0203],knee:[-.1419,.5096,.0141],ankle:[-.1729,.0745,-.0086],
      upper:[51,57],cap:[52,59],lower:[53,61],foot:[54,63],toeIn:.32}
  ]
};
const guard={
  waist:[.001,1.013,.014],neck:[.006,1.439,.063],
  pelvis:[0,...span(26,39)],chest:[...span(1,7),...span(12,16),...span(21,25)],head:[5,6,7],
  legs:[8,17].map((j,i)=>{
    const x=i?-.106:.106;
    return {hip:[x,.973,.002],knee:[x,.509,.002],ankle:[x,.071,.002],
      upper:[j],lower:[j+1],cap:[j+2],foot:[j+3],toeIn:i?.13:-.13};
  })
};

function plant(m,leg,side,phase,stride,w,center,contact){
  const {hip,knee,ankle,upper,lower,cap,foot}=leg;
  const h=at(m,upper[0],hip),k=at(m,lower[0],knee),a=at(m,foot[0],ankle);
  const step=contact??combatStep(phase,stride);
  const root=at(m,0,hip); // follows the rotated pelvis
  const end=mix(a,[side*.146,a[1]+(step.rise??step.lift*.092),center+step.z],w);
  const pole=mix(k,[(root[0]+end[0])*.5+side*.044,(root[1]+end[1])*.5,(root[2]+end[2])*.5+.22],w);
  const thigh=sub(k,h),shin=sub(a,k);
  const joint=hinge(root,end,pole,Math.hypot(...thigh),Math.hypot(...shin));
  const top=rotation(thigh,sub(joint,root)),bottom=rotation(shin,sub(end,joint));
  align(m,upper,h,root,top);
  align(m,lower,k,joint,bottom);
  align(m,cap,k,joint,mix(top,bottom,.5));
  align(m,foot,a,end,[w*step.roll,(leg.toeIn||0)*w,0]);
}

function walk(m,rig,{phase,weight:w,stride,look=0,contacts},mirrored){
  // The mesh may be reflected for a left-handed kit. The leading foot
  // and the opponent's world direction must stay on the intended side.
  const cycle=phase-Math.floor(phase)+(mirrored?.5:0),angle=cycle*2*Math.PI;
  const lead=Math.cos(angle),load=Math.sin(angle-.13),dip=Math.cos(2*angle-.22);
  const aim=mirrored?-look:look;
  const dz=.015,dy=-.019-.018*dip,dx=.052*load;
  const {head,neck,waist,chest,pelvis,legs}=rig;
  if(rig===astrid){
    // Present the shield, tuck in the sword elbow, keep the point up.
    turn(m,shieldForearm,[.29,1.081,-.026],[-.56,.203,-1.423],w);
    turn(m,shieldArm,[.178,1.329,.032],[-.834+.055*lead,-.36,.473],w);
    turn(m,swordForearm,[-.425,1.278,.128],[.15,-.08,-.37],w);
    turn(m,swordArm,[-.168,1.339,.041],[.16-.07*lead,.13,.42],w);
    turn(m,[65],[0,.84,.12],[-.26,0,.09*load],w);
    turn(m,[66],[0,.84,-.16],[.14,0,.06*load],w);
  }else{
    turn(m,[23,24,25],[-.368,1.122,.161],[-.54-.055*lead,0,0],w);
    turn(m,[13,14,15,16],[.212,1.378,.112],[-.24+.05*lead,.025,0],w);
    // The hanging plates ride over the advancing thigh.
    turn(m,[27,28,29],[.1,.88,.18],[-.19-.17*lead,0,0],w);
    turn(m,[30,31,32],[-.1,.88,.18],[-.19+.17*lead,0,0],w);
  }
  // Opposing shoulder/hip yaw, with the head counter-rotated to hold
  // attention on the threat. Keep the vertical movement under 4 cm.
  turn(m,head,neck,[-.075,aim*.78-.089*lead,.021*load],w,.006*dip*w);
  turn(m,chest,waist,[.104,.089*lead+aim*.22,-.035*load],w,dy*w,dz*w,dx*w);
  turn(m,pelvis,waist,[0,-.106*lead,.028*load],w,dy*w,dz*w,dx*w);
  const center=rig===astrid?-.02:.044;
  plant(m,legs[0],1,cycle,stride,w,center,contacts?.[0]);
  plant(m,legs[1],-1,cycle+.5,stride,w,center,contacts?.[1]);
}

export const walkAstrid=(m,gait,mirrored)=>walk(m,astrid,gait,mirrored);
export const walkGuard=(m,gait,mirrored)=>walk(m,guard,gait,mirrored);
