// Adapt a sword pose to a skinned humanoid in local metres (+Y up, +Z
// forward). Each joint here carries its inverse bind. Pivots therefore
// describe the *first posed frame*, not the modelling T-pose.
import {hinge} from './anatomy.js';
import {turn} from './rig-turn.js';
import {astridPelvis,astridTorso,turnSwordTorso} from './astrid-torso.js';

const span=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const scale=(a,w)=>a.map(x=>x*w);
const len=a=>Math.hypot(...a);
const unit=a=>scale(a,1/(len(a)||1));
const axis=(a,b)=>{
  const v=cross(a,b),d=len(v);
  return scale(v,Math.atan2(d,dot(a,b))/(d||1));
};
function move(m,chain,from,to,rotation){
  const [x,y,z]=sub(to,from);
  turn(m,chain,from,rotation,1,y,z,x);
}

const astrid={
  lower:astridPelvis,upper:astridTorso,turnChest:turnSwordTorso,
  waist:[.0048,1.0079,-.0458],neck:[.006,1.48,.054],head:[5,6,67,68,69],
  legs:[
    {hip:[.10521,.85028,-.02948],knee:[.18447,.50503,.17325],ankle:[.22343,.07438,.11090],
      thigh:[47,58],cap:[48,60],shin:[49,62]},
    {hip:[-.10017,.85102,-.04346],knee:[-.23251,.47808,.05594],ankle:[-.22336,.07454,-.11098],
      thigh:[51,57],cap:[52,59],shin:[53,61]}
  ],
  front:[65],back:[66],
  shield:{arm:[...span(8,26),72],forearm:[...span(10,26),72],
    shoulder:[.17758,1.32932,.03254],elbow:[.28968,1.08129,-.02608]},
  sword:{align:[-.046,.188],upper:[28,29],lower:[30,75],hand:[...span(31,46),70],pauldron:[73,74],
    shoulder:[-.16784,1.33905,.04149],elbow:[-.4253,1.2781,.1277],wrist:[-.41419,1.4169,.35522]}
};

// Skelettvakt 04 is bound to 40 rigid joints. Its smaller shield is
// already carried high and its wrist starts with the point forward.
// Both rigs use the same cuts, contacts and recovery times.
export const skeletonSwordRig={
  lower:[0,...span(26,39)],upper:[...span(1,7),...span(12,16),...span(21,25)],
  chest:[...span(1,7),...span(12,16)],
  waist:[.00109,1.01269,.01433],neck:[.00598,1.43883,.06253],head:[5,6,7],
  legs:[
    {hip:[.10546,.89269,.03819],knee:[.21896,.5054,.26715],ankle:[.209,.071,.212],
      thigh:[8],cap:[10],shin:[9]},
    {hip:[-.10579,.89269,.02037],knee:[-.2258,.44788,.07554],ankle:[-.209,.071,-.147],
      thigh:[17],cap:[19],shin:[18]}
  ],
  front:[27,28,29,30,31,32],back:[34,35,36,37,38,39],
  shield:{arm:[13,14,15,16],forearm:[14,15,16],raised:true,
    shoulder:[.21181,1.37717,.11013],elbow:[.35553,1.12093,.27724]},
  sword:{align:[.2276,-1.0138],upper:[22],lower:[23,24],hand:[25],pauldron:[21],
    shoulder:[-.20741,1.39204,.03590],elbow:[-.36776,1.12191,.16065],wrist:[-.31741,1.14704,.43290]}
};

// Solve both knees against planted boots. Actor-space ground correction
// can then seat the same feet on uneven paving. No smoothing state survives
// a seek. A high requested hip is limited by the shorter remaining reach.
export function swordStance(m,amount,shift,rig=astrid){
  if(!amount)return;
  const delta=scale(shift,amount);
  for(const {hip,knee,ankle} of rig.legs){
    const l=len(sub(hip,knee))+len(sub(ankle,knee))-.001;
    const [x,y,z]=sub(add(hip,delta),ankle);
    delta[1]+=Math.min(0,Math.sqrt(Math.max(0,l*l-x*x-z*z))-y);
  }
  for(const chain of [rig.lower,rig.upper])for(const j of chain){
    for(let i=0;i<3;i++)m[16*j+12+i]+=delta[i];
  }
  for(const {hip,knee,ankle,thigh,cap,shin} of rig.legs){
    const a=sub(knee,hip),b=sub(ankle,knee);
    const root=add(hip,delta),joint=hinge(root,ankle,add(knee,scale(delta,.5)),len(a),len(b));
    const top=axis(a,sub(joint,root)),bottom=axis(b,sub(ankle,joint));
    move(m,thigh,hip,root,top);
    move(m,cap,knee,joint,scale(add(top,bottom),.5));
    move(m,shin,knee,joint,bottom);
  }
  const pitch=delta[1]*1.7-delta[2]*.75;
  turn(m,rig.front,add([0,.84,.12],delta),[pitch,0,delta[0]*.5],1);
  turn(m,rig.back,add([0,.84,-.16],delta),[-pitch*.48,0,delta[0]*.25],1);
}

function rotate(p,axisAngle){
  const n=len(axisAngle);
  if(!n)return p;
  const u=scale(axisAngle,1/n);
  return add(add(scale(p,Math.cos(n)),scale(cross(u,p),Math.sin(n))),scale(u,dot(u,p)*(1-Math.cos(n))));
}

// The sword arm is driven in the target frame, independently of torso
// counter-rotation. The bind wrist and all fingers travel with the hilt.
// The weapon's original blade axis is slightly pitched in frame one.
export function applySwordPose(m,pose,rig=astrid){
  const {sword:s,shield:l,waist,head,neck}=rig;
  const {upper,forearm,pitch,roll,chest,shift,cover,shield,look}=pose;
  const pauldron=add(waist,rotate(sub(s.shoulder,waist),chest));
  const arm=sub(s.elbow,s.shoulder),fore=sub(s.wrist,s.elbow);
  const blend=(start,finish)=>unit(add(scale(unit(start),1-pose.weight),scale(unit(finish),pose.weight)));
  const a=blend(arm,upper);
  let b=blend(fore,forearm);
  // If a reversing wrist would overfold, lead the recovery with the
  // elbow. Share the rotation while leaving the authored blade axis alone.
  const neutral=rotate(rotate([.066,.35,.934],[pitch,0,0]),[0,0,roll]);
  const bend=axis(b,neutral),angle=len(bend);
  if(angle>.76)b=rotate(b,scale(bend,(1-.76/angle)*pose.weight));
  const elbow=add(pauldron,scale(a,len(arm))),wrist=add(elbow,scale(b,len(fore)));
  // Wrist and point have separate timing. Carry part of the grip rotation
  // on the forearm, so wrist flexion never twists a bare hand in isolation.
  const swing=axis(arm,a);
  move(m,s.upper,s.shoulder,pauldron,swing);
  move(m,s.pauldron,s.shoulder,pauldron,scale(swing,.52));
  move(m,s.lower,s.elbow,elbow,axis(fore,b));
  turn(m,s.lower,elbow,b,roll*.59);
  move(m,s.hand,s.wrist,wrist,[0,0,s.align[0]*pose.weight]);
  turn(m,s.hand,wrist,[pitch+s.align[1]*pose.weight,0,0],1);
  turn(m,s.hand,wrist,[0,0,roll],1);
  const w=pose.weight;
  const lower=l.raised?[-.21*w,.06*w,-.07*w]:cover;
  const upperShield=l.raised?[-.16*w,-.24*w+pose.open*.66,.075*w]:shield;
  const block=pose.block;
  const brace=(start,target)=>add(start,scale(sub(target,start),block.amount));
  turn(m,l.forearm,l.elbow,block?brace(lower,block.forearm):lower,1);
  turn(m,l.arm,l.shoulder,block?brace(upperShield,block.upper):upperShield,1);
  turn(m,head,neck,look,1);
  if(rig.turnChest)rig.turnChest(m,waist,chest);
  else turn(m,rig.chest,waist,chest,1);
  swordStance(m,1,shift,rig);
}
