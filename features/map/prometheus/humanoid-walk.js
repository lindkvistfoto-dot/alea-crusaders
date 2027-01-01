// Adapt the common cadence to the two rigs with baked inverse binds.
// All dimensions are local metres. Sample afresh on either camera's clock.
import {hinge} from './anatomy.js';
import {combatStep} from './combat-walk.js';
import {turn} from './rig-turn.js';
import {astridPelvis,astridTorso} from './astrid-torso.js';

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

// Low points of the shipped meshes in the neutral stance, heel to toe.
// Triples in mm from the ankle projection: lateral, forward, sole relief.
// Keep the boot's arch and the gaps between the guard's toes free of
// support. Probing a rectangle can lift a foot on a stone beside it.
const astrid={
  waist:[.005,1.008,-.046],neck:[.006,1.48,.054],
  sole:-.02,front:.21,heel:.061,width:.066,
  pad:[
    -2,-59,0,  28,-54,0,  -20,-51,0,  41,-45,0,  51,-33,0,
    -31,-30,0,  54,-19,0,  57,-7,0,  -34,7,0,  57,18,0,
    -34,20,0,  60,31,0,  -36,56,11,  65,69,10,  -44,81,6,
    -39,74,6,  70,93,4,  -45,97,1,  68,105,1,  -47,110,0,  70,129,0,  -47,133,0,
    66,142,0,  -46,157,0,  60,162,0,  -44,170,2,  -40,183,5,
    56,172,1,  53,182,3,  46,194,6,  37,207,8,  -19,207,9,  17,213,9,  3,214,9
  ],
  pelvis:astridPelvis,chest:astridTorso,head:[5,6,67,68,69],
  legs:[
    {hip:[.1093,.9137,-.0202],knee:[.1544,.5095,.0141],ankle:[.1856,.0744,-.0087],
      upper:[47,58],cap:[48,60],lower:[49,62],foot:[50,64]},
    {hip:[-.0966,.9137,-.0203],knee:[-.1419,.5096,.0141],ankle:[-.1729,.0745,-.0086],
      upper:[51,57],cap:[52,59],lower:[53,61],foot:[54,63],toeIn:.32}
  ]
};
const guard={
  waist:[.001,1.013,.014],neck:[.006,1.439,.063],
  sole:.002,front:.217,heel:.042,width:.061,
  pad:[
    -6,-53,17,  -19,-49,17,  -5,-42,9,  -22,-32,9,  13,-29,9,  -11,-25,4,
    26,-19,17,  -15,-13,4,  -3,-12,2,  27,-1,17,
    9,-10,4,  -24,-6,9,  -10,0,4,  5,2,4,  16,8,9,
    -10,15,9,  28,49,12,  -2,56,12,  51,58,25,  -15,59,17,  -18,75,25,
    69,94,7,  49,104,6,  73,112,5,  29,115,5,  -15,122,13,
    52,125,4,  84,126,4,  10,132,3,  -22,139,9,
    30,137,3,  64,138,3,  -10,144,1,  91,144,4,  17,149,2,
    42,154,2,  71,158,3,  -4,162,1,  -13,163,1,  -20,164,6,
    20,169,1,  13,170,1,  46,172,1,  -6,172,3,  -2,184,0,
    -10,185,0,  16,190,0,  21,196,2,  -1,206,0,  -7,207,0,  -6,214,1
  ],
  pelvis:[0,...span(26,39)],chest:[...span(1,7),...span(12,16),...span(21,25)],head:[5,6,7],
  legs:[8,17].map((j,i)=>{
    const x=i?-.106:.106;
    return {hip:[x,.973,.002],knee:[x,.509,.002],ankle:[x,.071,.002],
      upper:[j],lower:[j+1],cap:[j+2],foot:[j+3],toeIn:i?.13:-.13};
  })
};

function contact(ground,rig,[x,,z],side,w){
  const {pad,sole,front,heel,width}=rig;
  if(!ground.height)return ground.foot(x,z,sole,front,heel,width);
  // Reflect the neutral left pad into the other foot, accounting for
  // Astrid's outward stance and the yaw restored during a full stride.
  const angle=rig===guard?.13*w:side<0?.32*w-.379:0;
  const c=Math.cos(angle)*.001,s=Math.sin(angle)*.001;
  let support=-Infinity;
  for(let i=0;i<pad.length;i+=3){
    const u=x+side*(pad[i]*c-pad[i+1]*s),v=z+pad[i]*s+pad[i+1]*c;
    support=Math.max(support,ground.height(u,v)-pad[i+2]*.001);
  }
  return support-sole;
}

// Solve both feet in the same pre-mirror space. Probe the actual ankle
// track, including attack lunges, before committing either knee. The sole
// values are rest heights from the skinned boot and skeleton meshes.
function target(m,rig,i,ground,blend,cycle,stride,w){
  const leg=rig.legs[i],side=i?-1:1;
  const {hip,knee,ankle,upper,lower,foot}=leg;
  const h=at(m,upper[0],hip),k=at(m,lower[0],knee),a=at(m,foot[0],ankle);
  const step=w?combatStep(cycle+i*.5,stride):null;
  const root=w?at(m,0,hip):h.slice();
  const center=rig===astrid?-.02:.044;
  const end=w?mix(a,[side*.146,a[1]+step.lift*.092,center+step.z],w):a.slice();
  const rise=ground?blend*contact(ground,rig,end,side,w):0;
  end[1]+=rise;
  const thigh=sub(k,h),shin=sub(a,k);
  const l1=Math.hypot(...thigh),l2=Math.hypot(...shin);
  const horizontal=(end[0]-root[0])**2+(end[2]-root[2])**2;
  const limit=end[1]+Math.sqrt(Math.max(0,(l1+l2-.001)**2-horizontal))-root[1];
  return {leg,h,k,a,root,end,thigh,shin,l1,l2,limit,side,rise,roll:step?w*step.roll:0};
}

function plant(m,{leg,h,k,a,root,end,thigh,shin,l1,l2,side,rise,roll},w,dy){
  const {upper,lower,cap,foot}=leg;
  root[1]+=dy;
  const hint=[k[0],k[1]+(rise+dy)*.5,k[2]];
  const pole=mix(hint,[(root[0]+end[0])*.5+side*.044,(root[1]+end[1])*.5,(root[2]+end[2])*.5+.22],w);
  const joint=hinge(root,end,pole,l1,l2);
  const top=rotation(thigh,sub(joint,root)),bottom=rotation(shin,sub(end,joint));
  align(m,upper,h,root,top);
  align(m,lower,k,joint,bottom);
  align(m,cap,k,joint,mix(top,bottom,.5));
  align(m,foot,a,end,[roll,(leg.toeIn||0)*w,0]);
}

function support(m,rig,ground,blend,cycle=0,stride=0,w=0){
  if(!w&&(!ground||!blend))return;
  const left=target(m,rig,0,ground,blend,cycle,stride,w);
  const right=target(m,rig,1,ground,blend,cycle,stride,w);
  // The supporting leg may have to reach into a rut. Keep both chains
  // connected by lowering the pelvis and its entire load only as needed.
  const dy=ground?Math.min(0,left.limit,right.limit):0;
  if(dy){
    for(const j of rig.pelvis)m[j*16+13]+=dy;
    for(const j of rig.chest)m[j*16+13]+=dy;
  }
  plant(m,left,w,dy);
  plant(m,right,w,dy);
}

function walk(m,rig,{phase,weight:w,stride,look=0,carry=w},mirrored,ground){
  // The mesh may be reflected for a left-handed kit. The leading foot
  // and the opponent's world direction must stay on the intended side.
  const cycle=phase-Math.floor(phase)+(mirrored?.5:0),angle=cycle*2*Math.PI;
  const lead=Math.cos(angle),load=Math.sin(angle-.13),dip=Math.cos(2*angle-.22);
  const aim=mirrored?-look:look;
  const dz=.015,dy=-.019-.018*dip,dx=.052*load;
  const {head,neck,waist,chest,pelvis}=rig;
  if(rig===astrid){
    // Present the shield, tuck in the sword elbow, keep the point up.
    turn(m,shieldForearm,[.29,1.081,-.026],[-.56,.203,-1.423],carry);
    turn(m,shieldArm,[.178,1.329,.032],[-.834+.055*lead,-.36,.473],carry);
    turn(m,swordForearm,[-.425,1.278,.128],[.15,-.08,-.37],carry);
    turn(m,swordArm,[-.168,1.339,.041],[.16-.07*lead,.13,.42],carry);
    turn(m,[65],[0,.84,.12],[-.26,0,.09*load],w);
    turn(m,[66],[0,.84,-.16],[.14,0,.06*load],w);
  }else{
    turn(m,[23,24,25],[-.368,1.122,.161],[-.54-.055*lead,0,0],carry);
    turn(m,[13,14,15,16],[.212,1.378,.112],[-.24+.05*lead,.025,0],carry);
    // The hanging plates ride over the advancing thigh.
    turn(m,[27,28,29],[.1,.88,.18],[-.19-.17*lead,0,0],w);
    turn(m,[30,31,32],[-.1,.88,.18],[-.19+.17*lead,0,0],w);
  }
  // Opposing shoulder/hip yaw, with the head counter-rotated to hold
  // attention on the threat. Keep the vertical movement under 4 cm.
  turn(m,head,neck,[-.075,aim*.78-.089*lead,.021*load],w,.006*dip*w);
  turn(m,chest,waist,[.104,.089*lead+aim*.22,-.035*load],w,dy*w,dz*w,dx*w);
  turn(m,pelvis,waist,[0,-.106*lead,.028*load],w,dy*w,dz*w,dx*w);
  support(m,rig,ground,1,cycle,stride,w);
}

export const walkAstrid=(m,gait,mirrored,ground)=>walk(m,astrid,gait,mirrored,ground);
export const walkGuard=(m,gait,mirrored,ground)=>walk(m,guard,gait,mirrored,ground);
export const standAstrid=(m,ground,blend)=>support(m,astrid,ground,blend);
export const standGuard=(m,ground,blend)=>support(m,guard,ground,blend);

// Tilt the completed fall in actor space, before the node's world yaw.
// Equipment, hair, hit anchors and body use the same rigid transform.
export function settle(m,angle){
  const c=Math.cos(angle),s=Math.sin(angle);
  for(let i=0;i<m.length;i+=4){
    const y=m[i+1],z=m[i+2];
    m[i+1]=c*y-s*z;
    m[i+2]=s*y+c*z;
  }
}
