// PROMETHEUS 11. All corrections are local to the pose. World rotation,
// handedness, contact timing and equipment sockets remain downstream.
import {turn} from './life.js';

const at=(m,j)=>[m[j*16+12],m[j*16+13],m[j*16+14]];
const diff=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const length=a=>Math.sqrt(dot(a,a));
const unit3=a=>{const n=length(a)||1;return [a[0]/n,a[1]/n,a[2]/n];};
const col=(m,d)=>[m[d],m[d+1],m[d+2]];
const tip=(m,j)=>add(at(m,j),col(m,j*16+8));
const place=(m,j,p)=>m.set(p,j*16+12);
const ramp=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const crown=Array.from({length:13},(_,i)=>5+i);

// Solve two fixed lengths about the pole chosen by the animator. When a
// knee approaches extension, the forward pole still fixes the bending plane.
export function hinge(root,end,pole,l1,l2){
  const axis=diff(end,root),d=length(axis);
  if(d<1e-7)return add(root,[0,0,1],l1);
  const u=unit3(axis);
  const along=(l1*l1-l2*l2+d*d)/(2*d);
  const radial=Math.sqrt(Math.max(0,l1*l1-along*along));
  const rel=diff(pole,root);
  let v=add(rel,u,-dot(u,rel));
  if(dot(v,v)<1e-10)v=cross(u,Math.abs(u[2])<.9?[0,0,1]:[0,1,0]);
  return add(add(root,u,along),unit3(v),radial);
}

// Shortest rotation between the old and new axes, carrying the original
// cross sections and their twist. No joint angle interpolation in screen space.
function segment(m,j,start,end){
  const d=j*16,axis=diff(end,start);
  const a=unit3(col(m,d+8)),b=unit3(axis),v=cross(a,b),c=dot(a,b);
  for(const off of [d,d+4]){
    const p=col(m,off),q=cross(v,p);
    if(c<-.99999){
      if(off===d+4)m.set(p.map(x=>-x),off);
    }else m.set(add(add(p,q),cross(v,q),1/(1+c)),off);
  }
  m.set(axis,d+8);place(m,j,start);
}

function leg(m,foot,delta,side){
  const shin=foot+2,thigh=foot+1;
  const ankle=at(m,foot),old=at(m,foot+3),hip=add(tip(m,thigh),delta);
  const pole=add(old,[.025*side,.087,0]);
  const knee=hinge(ankle,hip,pole,length(col(m,shin*16+8)),length(col(m,thigh*16+8)));
  segment(m,shin,ankle,knee);
  segment(m,thigh,knee,hip);
  place(m,foot+3,knee);
}

// Scapular glide changes the start of the upper arm. Re-solve backwards
// from the existing hand so neither hand nor its equipment is translated.
function arm(m,j,side,drive,reload,sway){
  const upper=j+1,fore=j+2;
  const wrist=at(m,j+3),old=at(m,j+4),start=at(m,j+5);
  let shoulder=add(start,[side*.012*sway,.055*drive-.027*reload,.017*drive-.016*reload]);
  const l1=length(col(m,upper*16+8)),l2=length(col(m,fore*16+8));
  if(length(diff(shoulder,wrist))>l1+l2-.004)shoulder=add(wrist,unit3(diff(shoulder,wrist)),l1+l2-.004);
  const pole=add(old,[side*(.018+.046*drive),-.018,-.024-.048*drive]);
  const elbow=hinge(wrist,shoulder,pole,l2,l1);
  segment(m,fore,elbow,wrist);
  segment(m,upper,elbow,shoulder);
  place(m,j+4,elbow);place(m,j+5,shoulder);
}

export function articulate(m,k,t,p){
  const load=ramp((t-.34)/.5)*(1-ramp((t-1.02)/.30));
  const step=ramp((t-.97)/.31)*(1-ramp((t-1.39)/.53));
  const recoil=ramp((t-1.31)/.3)*(1-ramp((t-1.73)/.69));
  const settle=ramp((t-1.93)/.38)*(1-ramp((t-2.37)/.54));
  const sway=p?p.weight*p.sway:0,breath=p?p.weight*p.air:0;
  // Sink onto the support leg, transfer through the step, then soften
  // the knees on the return. Both ankle tracks remain exactly as sampled.
  const shift=[.033*load-.043*step+.021*recoil+.027*sway,
    -.033*load+.056*step-.023*recoil+.014*settle,
    -.026-.020*step-.013*load-.020*recoil-.011*settle+.005*breath];
  const upper=tip(m,3);
  for(const j of [0,1,22,27])place(m,j,add(at(m,j),shift));
  segment(m,3,at(m,0),upper);
  leg(m,18,shift,1);leg(m,23,shift,-1);
  arm(m,28,1,step,load+.54*recoil,sway);
  arm(m,34,-1,.53*load+.34*recoil,step,-sway);
  // Counter the original downward head angle, including the braid roots.
  turn(m,crown,5,0,.165+.054*step-.046*recoil);
  turn(m,crown,5,2,.065*load-.066*step);
  if(k!=='down'||t<1.6){
    const upright=k==='down'?1-ramp((t-1.35)/.25):1;
    turn(m,[42],42,0,.095*upright);
  }
}
