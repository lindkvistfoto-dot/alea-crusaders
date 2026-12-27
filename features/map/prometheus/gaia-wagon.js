import {tau,tint,chamfer,nail,iron,rim,oxide,soot,add,cross} from './gaia-joinery.js';

const oak=[0x73533e,0x84694a,0x684937,0x624231,0x805b40,0x665040].map(tint);
const exposed=tint(0xbe9060),red=tint(0x703f2b),bore=tint(0x171311);

// A field repair opposite the break. Wind hemp over the tyre and back
// through the wheel, then let its cut fibres droop down the outside.
function binding(wood,wheel,along,full){
  const hemp=tint(0xa18659),flax=tint(0x827454),axis=3.36;
  const side=add(wheel(-Math.sin(axis),Math.cos(axis),0),wheel(0,0,0),-1);
  const signed=x=>Math.sign(x)*Math.abs(x)**.48;
  function strand(curve,steps,radius){
    wood.sweep(steps,full?7:4,(t,j,s,k)=>{
      const p=curve(t),d=add(curve(t+.0001),curve(t-.0001),-1);
      const n=cross(d,side),v=n.map(x=>x/Math.hypot(...n));
      const a=s*tau,r=radius*(.92+.094*Math.cos(3*a+1.67*k));
      return [...add(add(p,side,r*Math.cos(a)),v,r*Math.sin(a)),.79+.18*Math.cos(3*a+k),t*.36,s*.037];
    },(i,j)=>(i+j)%3?hemp:flax);
  }
  strand(t=>{
    const theta=tau*(5*t+.23);
    return along(axis+.119*(t-.5),.558+.072*signed(Math.cos(theta)),.067*signed(Math.sin(theta)));
  },full?150:50,.007);
  if(!full)return;
  for(let i=0;i<3;i++){
    strand(t=>along(axis+.059+t*(.24+i*.044),.578+.046*t+.012*Math.sin(13*t+i),.067+t*(.08+.012*i)),22,.0033);
  }
}

// The abandoned near wheel is propped against the fallen roof. Each of the
// five remaining felloes carries a pair of mortises. One length of tyre
// has sprung away, revealing short oak splinters in the missing sixth.
export function wagon(wood,metal,floor,rand,tier='max'){
  const full=tier==='max',simple=tier==='base';
  // Keep the five arcs, split spokes and missing section in every model.
  const arcSteps=full?21:simple?4:9,spokeSides=full?14:simple?5:8;
  const hubSides=full?40:simple?10:20;
  const yaw=.46,lean=.35,c=Math.cos(yaw),s=Math.sin(yaw),C=Math.cos(lean),S=Math.sin(lean);
  const x=.096,z=.202;
  const h=Math.max(.145,floor(x+.61*s*S,z+.61*c*S))+.59*C;
  function wheel(u,v,w){
    const d=w*C-v*S;
    return [x+c*u+s*d,h+C*v+S*w,z-s*u+c*d];
  }
  const along=(a,r,w)=>wheel(r*Math.cos(a),r*Math.sin(a),w);
  function felloe(a,b,index,tyre=false){
    const body=tyre?metal:wood;
    const chips=chamfer.map(()=>rand()-.5);
    const start=index===1,end=index===5;
    const radius=tyre?.612:.552;
    const fractured=j=>j%3===0?exposed:oak[index];
    body.sweep(tyre&&full?26:arcSteps,8,(t,j,f)=>{
      const [u,v]=chamfer[j];
      const tip=(end?t**9:start?(1-t)**9:0);
      const bend=tyre&&end?t**5:0;
      const a0=a+(b-a)*t+(tyre?0:tip*chips[j]*.125);
      const r=radius+u*(tyre?.0096:.052)+.0032*Math.sin(13*a0)+bend*.122;
      const depth=-v*(tyre?.052:.059)+.0023*Math.sin(a0*6.6)+bend*.074;
      const gain=(.85+.29*rand())*(1-.46*(Math.sin(a0)<-.74))*(tyre||t>.045&&t<.96?1:.61);
      return [...along(a0,r,depth),gain,radius*a0+index*.17,f*(tyre?.24:.42)];
    },(i,j)=>tyre?(j===2?rim:iron):j===0&&rand()<.13?red:oak[index],
    !tyre||start||end,tyre?oxide:(_,j)=>fractured(j));
  }
  const gap=.235;
  for(let i=1;i<=5;i++){
    const a=gap+tau*i/6,b=gap+tau*(i+1)/6;
    felloe(a+.004,b-.004,i);
    felloe(a-(i===1?.036:0),b+(i===5?.137:0),i,true);
    if(full)for(const angle of [a+.104,b-.11]){
      for(const side of [-1,1])nail(metal,along(angle,.555,.057*side),along(angle,.555,.069*side),.012);
    }
    const a0=(a+b)*.5;
    if(!simple)nail(metal,along(a0,.617,0),along(a0,.63,0),.014);
  }
  // Spokes transition from a broad tenon to a shaved oval and flare
  // into the outer rim. The two sheared ones end at different lengths.
  for(let i=0;i<12;i++){
    const a=i*tau/12-.024+rand()*.026;
    const split=i===1||i===2,end=split?(i===1?.274:.381):.52;
    const cuts=Array.from({length:spokeSides},()=>rand()-.49);
    const shape=simple?[[.102,.034],[.21,.026],[end,.028]]:
      [[.102,.034],[.15,.036],[.176,.031],[.21,.026],[end-.036,.022],[end,.028]];
    wood.sweep(shape.length-1,spokeSides,(t,j,f,k)=>{
      const [r,d]=shape[k],angle=tau*f;
      const dr=split&&k===shape.length-1?cuts[j]*.137:0;
      const thick=split&&k===shape.length-1?.013:d;
      const u=Math.cos(angle)*thick,v=Math.sin(angle)*thick*.88;
      return [...wheel((r+dr)*Math.cos(a)-u*Math.sin(a),(r+dr)*Math.sin(a)+u*Math.cos(a),v-.024*t),
        (.84+.29*rand())*(k===0||k===shape.length-1?.63:1),r+dr+i*.255,.158*f];
    },(k,j)=>k===2&&j%3===0?red:oak[(i+3)%6],true,(_,j)=>j%3?exposed:oak[i%6]);
  }

  // Turned hub with a real through-hole, iron boxing and raised flanges.
  function turn(batch,profile,colour){
    batch.sweep(profile.length-1,hubSides,(t,j,f,k)=>{
      const [w,r,gain=1]=profile[k];
      return [...along(f*tau,r,w),gain*(.88+.23*rand()),w+.4,f*.73];
    },colour,false);
  }
  turn(wood,[[-.183,.044,.36],[-.183,.085],[-.165,.103],[-.125,.107],[-.10,.122],[-.061,.132],
    [.033,.134],[.069,.138],[.085,.129],[.102,.118],[.149,.113],[.175,.105],[.179,.092],[.179,.044,.58],[-.183,.044,.29]],
  (k,j)=>k===14?bore:k===8||k===7?red:oak[Math.floor(j/5)%6]);
  for(const [w,r] of [[-.141,.111],[-.066,.136],[.053,.143],[.125,.12]]){
    turn(metal,[[w-.014,r-.012],[w-.014,r],[w-.011,r+.004],[w+.011,r+.004],[w+.014,r],[w+.014,r-.011]],
      (k,j)=>j%9===1?oxide:k===2||k===4?rim:iron);
  }
  turn(metal,[[-.185,.044],[.168,.044],[.173,.071],[.185,.072],[.19,.062],[.19,.039],[.174,.035],[-.185,.035]],
    k=>k===7?soot:iron);
  if(full)for(let i=0;i<6;i++)nail(metal,along(i*tau/6,.081,.176),along(i*tau/6,.081,.19),.008);
  if(!simple)binding(wood,wheel,along,full);
}
