// Nominal steps per hex and steps per minute on level ground. The radius
// of the axial grid is one scene metre. Leave flight, effects, exploration
// and unclocked Web Animations on their own timelines.
const paces={astrid:[3,160],guard:[3,150],lyra:[4,168],evalin:[5,192]};
const ramp=260;
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);

export function walkingClock(model,motion=80){
  if(!Object.hasOwn(paces,model))return;
  const [steps,rate]=paces[model];
  const step=steps*60000/rate*Math.max(.8,.5+motion/160);
  return {step,stride:Math.sqrt(3)/steps,legs:[],index:0,time:0,weight:0,carry:0,finish:0};
}

// Never cut across a blocked corner. Only change speed at the actual
// waypoint. A reversal comes to rest before taking the next step.
function exitSpeed(a,b,c){
  if(!c)return 0;
  const x=b[0]-a[0],y=b[1]-a[1],u=c[0]-b[0],v=c[1]-b[1];
  const dot=(x+y*.5)*(u+v*.5)+.75*y*v;
  return dot>.75 ? 1 : dot>0 ? .64 : dot>-.75 ? .22 : 0;
}

// The SVG is paused, with LINEAR keyframes. Its currentTime measures
// distance along the route, not wall time. Integrate the speed envelope
// once here and use the exact same scalar for marker, feet and both views.
export function planWalk({clock,cells,times}){
  const w=clock.walk,legs=w.legs;
  const first=Math.max(0,legs.length-1);
  let speed=first?legs[first-1].exit:0,time=first?legs[first-1].until:0;
  if(legs.length&&w.until-w.time<380){
    // If the player continues during the return to guard, first restore
    // the stance from the pose actually on screen. Do not jump to full.
    w.recover={time:w.time,weight:w.weight,carry:w.carry,finish:w.finish,last:first};
  }
  for(let i=first;i<cells.length-1;i++){
    let exit=exitSpeed(cells[i],cells[i+1],cells[i+2]);
    const start=times[i],end=times[i+1],old=legs[i];
    if(old&&w.time>old.brake){
      // The former final leg is already braking. Keep the current position
      // and velocity. Bound the exit speed by the distance still available.
      const left=end-clock.elapsed;
      const current=Math.max(0,(old.until-w.time)/ramp);
      exit=Math.min(exit,Math.sqrt(current*current+2*left/ramp));
      const span=2*left/(current+exit);
      time=w.time+span;
      legs[i]={start:clock.elapsed,end,at:w.time,until:time,entry:current,exit,join:true};
    }else{
      const up=(1-speed)*ramp,down=(1-exit)*ramp;
      const extra=(up*(1-speed)+down*(1-exit))*.5;
      const until=time+end-start+extra;
      legs[i]={start,end,at:time,until,entry:speed,exit,up,brake:until-down};
      time=until;
    }
    speed=exit;
  }
  w.until=time;
}

export function advanceWalk(clock,dt){
  const w=clock.walk;
  w.time=Math.min(w.until,w.time+dt);
  const remaining=w.until-w.time;
  const recover=w.recover;
  function blend(span,key){
    const from=recover&&recover[key]<1?
      recover[key]+(1-recover[key])*smooth((w.time-recover.time)/span):1;
    return Math.min(from,smooth(w.time/span),smooth(remaining/span));
  }
  w.weight=blend(180,'weight');
  w.carry=blend(380,'carry');
  if(recover&&w.time-recover.time>=380)w.recover=null;
  w.finish=Math.max(1-smooth(remaining/380),recover?recover.finish*(1-smooth((w.time-recover.time)/380)):0);
  while(w.index+1<w.legs.length&&w.time>=w.legs[w.index].until)w.index++;
  const leg=w.legs[w.index],t=w.time-leg.at,left=leg.until-w.time;
  let position;
  if(remaining<=0)position=leg.end;
  else if(leg.join)position=leg.start+t*(leg.entry+.5*(leg.exit-leg.entry)*t/(leg.until-leg.at));
  else if(t<leg.up)position=leg.start+t*(leg.entry+t/(2*ramp));
  else if(w.time>leg.brake)position=leg.end-left*(leg.exit+left/(2*ramp));
  else position=leg.start+t-leg.up*(1-leg.entry)*.5;
  clock.elapsed=Math.min(leg.end,Math.max(clock.elapsed,position));
}
