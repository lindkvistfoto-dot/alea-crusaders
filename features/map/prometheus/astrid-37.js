// Port of Bystrid 33.5 weight335 / heavyA335 to the compact 58-joint rig.
// Use this mesh's lead-foot landings in clip time, not the replay timeline.
// Column 2 carries a segment's full length. Retain the old hip shell offset.
import {turn} from './life.js';

const torso=Array.from({length:40},(_,i)=>i).filter(i=>i<18||i>=28);
const head=torso.slice(5,18);
const lift=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const band=(x,a,b,c,d)=>lift((x-a)/(b-a))*(1-lift((x-c)/(d-c)));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const add=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
const unit=v=>{const n=Math.hypot(...v)||1;return [v[0]/n,v[1]/n,v[2]/n];};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

// Shortest rotation between the old and new axes, preserving axial twist.
function align(m,d,v){
  const a=unit(m.subarray(d+8,d+11)),b=unit(v),n=cross(a,b),scale=1/(1+dot(a,b));
  for(let offset=d;offset<=d+8;offset+=4){
    const p=m.subarray(offset,offset+3),q=cross(n,p);
    m.set(add(add(p,q),cross(n,q),scale),offset);
  }
}

// Two spheres about ankle and hip intersect in a circle. Choose the point
// in the original knee plane. Never translate the planted ankle or foot.
function leg(m,foot,delta){
  const thigh=(foot+1)*16,shin=thigh+16;
  const lower=m.subarray(shin+8,shin+11),upper=m.subarray(thigh+8,thigh+11);
  const a=dot(lower,lower),b=dot(upper,upper),hip=add(add(lower,upper),delta);
  const dist=Math.hypot(...hip),axis=unit(hip);
  const plane=add(lower,axis,-dot(axis,lower)),span=dot(plane,plane);
  if(dist<1e-5||span<1e-12)return;
  const z=(a-b+dist*dist)/(2*dist);
  const radius=Math.sqrt(Math.max(0,a-z*z)/span);
  const knee=add(plane.map(v=>v*radius),axis,z);
  const shift=add(knee,lower,-1);
  align(m,shin,knee);
  align(m,thigh,add(hip,knee,-1));
  for(const node of [foot+1,foot+3])for(let i=0;i<3;i++)m[node*16+12+i]+=shift[i];
}

export function weightTransfer(m,t,impact){
  const landing=t<2?1.15:2.38,u=t-landing;
  if(u<=-.083||u>=.306)return;
  // Suppress additive movement around the recorded blade contact.
  const load=(t<2?1.15:.64)*lift((Math.abs(t-impact)-.059)/.124);
  if(!load)return;
  const sink=load*(band(u,-.031,.076,.081,.217)-.29*band(u,.106,.217,.22,.306));
  const shift=-load*band(u,-.083,.062,.105,.211);
  const nod=load*band(u,.006,.11,.14,.27);
  const delta=[.029*shift,0,-.048*sink];
  // Limit outward travel on a leg that is already straight.
  let f=1;
  for(const foot of [18,23]){
    const p=16*(foot+1)+8,a=m.subarray(p,p+3),b=m.subarray(p+16,p+19);
    const v=add(a,b),l=Math.hypot(...a)+Math.hypot(...b);
    if(dot(add(v,delta),add(v,delta))<=l*l)continue;
    const d=dot(v,delta),q=dot(delta,delta);
    if(q>0)f=Math.min(f,(Math.sqrt(d*d+q*Math.max(0,l*l-dot(v,v)))-d)/q);
  }
  for(let i=0;i<3;i++)delta[i]*=f;
  for(const foot of [18,23])leg(m,foot,delta);
  for(const node of torso)for(let i=0;i<3;i++)m[node*16+12+i]+=delta[i];
  for(const hip of [22,27])for(let i=0;i<3;i++)m[hip*16+12+i]+=delta[i];
  turn(m,torso,0,0,-.043*nod);
  turn(m,torso,0,1,.039*shift);
  turn(m,head,5,0,-.032*nod);
}
