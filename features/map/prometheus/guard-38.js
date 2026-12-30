// The pair is always modelled with Astrid at -Y, facing +Y. Incoming
// attacks drive the *other* skeleton, without reversing time or the camera.
import {turn} from './life.js';
import {failedReach} from './parry-motion.js';
import {IMPACT} from './coin.js';
const {sqrt,min,max,sin,cos,PI,hypot}=Math;
const clamp=t=>max(0,min(1,t));
const ease=(t,a,b)=>(t=clamp((t-a)/(b-a)),t*t*(3-2*t));
const band=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const add=(a,b,f=1)=>[a[0]+b[0]*f,a[1]+b[1]*f,a[2]+b[2]*f];
const sub=(a,b)=>add(a,b,-1);
const blend=(a,b,f)=>add(a,sub(b,a),f);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const n=hypot(...a)||1;return [a[0]/n,a[1]/n,a[2]/n];};
const col=(m,j,i)=>[m[j*16+i],m[j*16+i+1],m[j*16+i+2]];
const pos=(m,j)=>col(m,j,12),axis=(m,j)=>col(m,j,8);
const place=(m,j,p)=>m.set(p,j*16+12);
const move=(m,group,v)=>{for(const j of group)place(m,j,add(pos(m,j),v));};
const reflect=(p,sign)=>[sign*p[0],p[1],p[2]];
const span=(start,n)=>Array.from({length:n},(_,i)=>i+start);
const torso=[...span(0,18),...span(28,12)],head=span(5,13);
const upper=[40,41,42,43,44,45,49,50,51,55,56,57];

// Follow the shorter arc at the wrist, including on the way back.
// Straight vector interpolation can flip the blade near opposite poses.
function arc(a,b,f){
  a=unit(a);b=unit(b);
  const theta=Math.acos(max(-1,min(1,dot(a,b))));
  if(theta<.01)return blend(a,b,f);
  const tangent=unit(add(b,a,-dot(a,b)));
  return add(a.map(x=>x*cos(theta*f)),tangent,sin(theta*f));
}

// Transport the local basis to a new axis without spinning the grip.
function aim(m,j,v){
  const a=unit(axis(m,j)),b=unit(v),n=cross(a,b),c=dot(a,b);
  if(c<-.9999){
    const x=unit(col(m,j,0));
    for(const i of [4,8]){
      const old=col(m,j,i);
      m.set(sub(x.map(k=>k*2*dot(x,old)),old),j*16+i);
    }
    return;
  }
  for(const i of [0,4,8]){
    const p=col(m,j,i),d=cross(n,p);
    m.set(add(add(p,d),cross(n,d),1/(1+c)),j*16+i);
  }
}

// Analytic two-link IK. The pole holds the elbow/knee on its anatomical
// side. Keep the original segment lengths even at full extension.
function chain(m,j,k,base,end,pole,reverse=false){
  const a=hypot(...axis(m,j)),b=hypot(...axis(m,k));
  const z=unit(sub(end,base)),d=max(Math.abs(a-b)+.0001,min(a+b-.0001,hypot(...sub(end,base))));
  const u=(a*a-b*b+d*d)/(2*d),v=sqrt(max(0,a*a-u*u));
  const normal=unit(add(pole,z,-dot(pole,z)));
  const mid=add(add(base,z,u),normal,v),tip=add(base,z,d);
  place(m,j,reverse?mid:base);place(m,k,mid);
  aim(m,j,reverse?sub(base,mid):sub(mid,base));aim(m,k,sub(tip,mid));
  return tip;
}
function guardArm(m,shoulder,goal,weight,weapon,sign){
  const hand=shoulder+2;
  const root=pos(m,shoulder),elbow=sub(pos(m,shoulder+1),root);
  const pole=blend(elbow,[sign*.47,.28,-.45],weight);
  const tip=chain(m,shoulder,shoulder+1,root,blend(pos(m,hand),goal,weight),pole);
  place(m,hand,tip);
  if(weapon===45){
    place(m,45,tip);
  }else{
    aim(m,44,blend(axis(m,44),[sign*.56,-.83,.24],weight));
    place(m,44,blend(pos(m,44),add(tip,axis(m,44),.103),weight));
  }
  return tip;
}

function heroArm(m,left,goal,normal,w){
  if(w<=0)return;
  const prop=left?34:28,elbow=prop+1,palm=prop+3;
  const root=pos(m,prop+5),pole=blend(sub(pos(m,elbow),root),[left?-.33:.33,-.57,-.45],w);
  const tip=chain(m,elbow,elbow+1,root,blend(pos(m,palm),goal,w),pole,true);
  place(m,prop+4,pos(m,elbow));
  place(m,palm,tip);
  aim(m,palm,arc(axis(m,palm),normal,w));
  m.set(m.subarray(palm*16,palm*16+16),prop*16);
  if(left)place(m,prop,add(tip,axis(m,prop),.09));
}

// Solve the shin up from the boot. The two knee shells and the leather
// tasset use their own pivots; the ankle stays on the planted foot.
function legs(m,drop){
  for(const foot of [18,23]){
    const sign=foot===18?1:-1;
    const hip=pos(m,foot+4);
    const ankle=blend(pos(m,foot),[sign*.267,-.35+sign*.085,.113],drop);
    place(m,foot,ankle);
    turn(m,[foot],foot,0,1.23*drop);
    const j=foot+1,k=foot+2;
    const end=chain(m,k,j,ankle,add(hip,[0,0,-.074]),[sign*.37,1,1.65*drop]);
    // The thigh in this mesh runs from knee to hip. Its origin lies at
    // the end of the shin, as does the small knee plate.
    place(m,foot+3,pos(m,j));
    aim(m,foot+4,blend(axis(m,foot+4),sub(end,pos(m,j)),drop));
  }
}

// Distinct wind-up and recovery for a sword with/without an off-hand shield.
// Only a resolved parry targets the disc or blade. A miss clears the body.
export function guardAttack(m,t,kind,defense,dual,side,guardSide,attempt){
  const parry=kind==='parry',disc=parry&&defense==='shield';
  const dead=kind==='down',miss=kind==='miss',armor=defense==='armor';
  const sign=dual?-1:1;
  const f=band(t,.04,.81,1.97,3.085),drive=ease(t,.77,1.30);
  const reach=band(t,.70,1.29,1.59,2.56),step=band(t,.52,1.15,1.89,2.66);
  const block=parry?band(t,.69,1.25,1.47,2.28):0;
  const dodge=miss?band(t,.84,1.31,1.53,2.46):0;
  const recoil=band(t,1.365,1.57,1.68,2.40)*(parry?.56:miss?0:armor?.41:1);
  const fall=dead?ease(t,1.52,2.68):0;
  const dt=t-IMPACT;
  const bump=dead&&dt>0?.046*sin(PI*clamp(dt/.29)):0;
  const shift=sign*guardSide*side;
  const clash=disc?[-.147,-.328,1.454]:[.028,-.237,1.485];
  const focus=parry?clash:miss?[.81*shift,-.55,1.54]:[.093*shift,-.695,1.402];
  if(t<=.04||(!dead&&t>=3.085))return reflect(focus,side);

  if(f>0){
    // Load the rear hip, then drive the ribs over the planted front boot.
    const delta=[sign*(.063*step-.037*f),.052*f-.362*step,-.052*f-.081*step];
    move(m,upper,delta);
    turn(m,upper,40,0,-.205*f+.586*reach);
    turn(m,upper,40,2,sign*(.46*f-.79*reach));
    turn(m,[42],42,0,.135*f-.236*reach);
    turn(m,[42],42,2,sign*(-.32*f+.57*reach));
    for(const j of [46,52]){
      const forward=dual?j===52:j===46;
      const lift=forward?band(t,.50,.82,.87,1.14)+band(t,1.89,2.16,2.26,2.67):0;
      const hip=add(pos(m,j),delta);
      const boot=add(pos(m,j+2),[0,forward?-.49*step:0,.085*lift]);
      const ankle=chain(m,j,j+1,hip,boot,[forward?sign*.28:-sign*.28,-1,.18]);
      place(m,j+2,ankle);
    }
    const prepare=[sign*.406,.761,1.857],target=reflect(focus,guardSide*side);
    const front=disc?add(target,unit([sign*.32,.925,.25]),.78):
      [sign*(miss?.361:.215),parry?.044:-.067,parry?1.616:1.524];
    const through=ease(t,1.425,parry?1.77:1.95);
    const follow=[sign*(miss?.626:parry?.51:.15),miss?.36:.225,parry?1.54:.966];
    const wrist=blend(blend(prepare,front,drive),follow,through);
    const start=unit([sign*.38,.48,.89]);
    const tip=guardArm(m,dual?55:49,wrist,f,45,sign);
    const blade=unit(sub(target,tip)),release=unit([sign*(miss?.93:.56),-.72,parry?.55:-.39]);
    const swing=arc(arc(start,blade,drive),release,through);
    aim(m,45,arc(axis(m,45),swing,f));
    if(dual)guardArm(m,49,[.557,.48+.17*step,1.233-.17*step],f,44,1);
  }

  const sink=block*.072+dodge*.116+recoil*.089;
  const drift=[-shift*(dodge*.161+recoil*.055),-.092*dodge-.067*recoil,-sink];
  const pelvis=blend(drift,[.032,-.22,-.79+bump],fall);
  move(m,torso,pelvis);
  move(m,[22,27],pelvis);
  if(sink||fall)legs(m,ease(fall,.19,.975));
  turn(m,torso,0,0,.11*block+.285*dodge+.37*recoil+1.50*fall);
  turn(m,torso,0,1,-shift*(.37*dodge+.112*recoil));
  turn(m,torso,0,2,shift*(.34*dodge+.09*recoil+.17*fall));
  turn(m,head,5,0,-.17*block-.226*dodge+.148*recoil-.18*fall);
  if(disc){
    const n=unit([.16,.90,.41]);
    heroArm(m,true,add(clash,n,-.202),n,block);
  }else if(parry){
    heroArm(m,true,[-.602,-.927,1.15],[-.9,.26,.33],block);
    const wrist=[.355,-.469,1.197];
    heroArm(m,false,wrist,unit(sub(clash,wrist)),block);
  }
  if(!parry){
    const tuck=band(t,.78,1.19,1.79,2.4);
    heroArm(m,false,[.621,-.952,.985],[.81,.42,.18],tuck);
    heroArm(m,true,[-.587,-1.066,.963],[-.88,.18,.34],tuck);
  }
  // Blend a partial defence over the normal tuck, so the attacker,
  // damage recoil and seal keep their original tracks.
  if(attempt){
    const lift=.75*failedReach(t,1.30);
    if(attempt==='shield')heroArm(m,true,[-.27,-.54,1.38],[.13,.91,.39],lift);
    if(attempt==='weapon')heroArm(m,false,[.42,-.57,1.22],[-.59,.43,.68],lift);
  }
  if(fall){
    heroArm(m,false,[.511,-1.055,.142+bump],[.35,.93,.01],fall);
    heroArm(m,true,[-.55,-1.136,.146+bump],[-.17,.085,.982],fall);
  }
  return reflect(focus,side);
}

// Astrid is attacking. Keep the off-hand shield visible and out of the
// blade path on a weapon parry. Work in each rig's own handed space.
export function guardParry(m,t,defense,dual,side,guardSide,failedBeat){
  const reach=failedBeat ? .72*failedReach(t,failedBeat) : band(t,.77,1.28,1.48,2.24);
  if(!reach)return;
  const focus=add(pos(m,28),axis(m,28),.79);
  const target=reflect(focus,side*guardSide);
  if(defense==='weapon'){
    const sign=dual?-1:1;
    const goal=[target[0]*.15,.42,1.05];
    const hand=guardArm(m,dual?55:49,goal,reach,45,sign);
    aim(m,45,arc(axis(m,45),sub(target,hand),reach));
    if(dual)guardArm(m,49,[.605,.638,1.097],reach,44,1);
  }else if(defense==='shield'&&(failedBeat||dual&&side===guardSide)){
    const hand=guardArm(m,49,add(target,[0,.15,-.04]),reach,44,1);
    aim(m,44,arc(axis(m,44),[.14,-.96,.28],reach));
    place(m,44,blend(pos(m,44),add(hand,axis(m,44),.103),reach));
  }
}
