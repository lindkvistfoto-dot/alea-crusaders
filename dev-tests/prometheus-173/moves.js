import {walkingClock,planWalk,advanceWalk} from '../../features/map/prometheus/combat-pace.js';
import {combatRoute,positionWalker,routePose} from '../../features/map/prometheus/combat-route.js';
import {travelPose} from '../../features/map/prometheus/evalin-events.js';
import {flameFrame} from '../../features/map/prometheus/magic-events.js';

const width=Math.sqrt(3);
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const turn=(a,b,u)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*ease(u);

// The first point can be halfway through a leg of the automatic replay.
// Give it only its remaining distance, and never step through a frozen rig.
export function obstructed(a,b,p){
  const x=b.x-a.x,y=b.y-a.y;
  const u=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y)));
  return Math.hypot(p.x-a.x-u*x,p.y-a.y-u*y)<1;
}

export function movement(model,{id,start,cells},others=[]){
  const points=[cells[0]],times=[0];
  const clock={elapsed:0,walk:walkingClock(model==='fire'?'guard':model)};
  for(const b of cells.slice(1)){
    const a=points.at(-1),d=Math.hypot(b.x-a.x,b.y-a.y);
    if(!(d>1e-6))continue;
    if(others.some(p=>p.id!==id&&obstructed(a,b,p)))break;
    points.push(b);times.push(times.at(-1)+d*clock.walk.step/width);
  }
  if(points.length===1)return {duration:0,pose(){}};
  planWalk({clock,cells:points.map(({x,y})=>[x/width-y/3,y/1.5]),times});
  const route=combatRoute(start,points.map(({x,y})=>[x,y]),times.at(-1),times,false,clock);
  const duration=clock.walk.until,first=route.legs[0],last=route.legs.at(-1);
  const glide=model==='fire'?{clip:2,start,end:start+route.duration,times,
    angles:route.legs.map(leg=>leg.angle)}:null;
  // Evaluate the physical distance from absolute virtual time. A seek or a
  // retry must pose the feet at the same spot as a continuous 60 Hz replay.
  function pose(p,now,automatic=false){
    const t=now-start;
    if(t<0){
      if(automatic)p.angle=turn(p.angle,first.angle,1+t/320);
      return;
    }
    if(t>=duration){
      p.x=last.x+last.dx;p.y=last.y+last.dy;
      p.angle=automatic?turn(last.angle,p.angle,(t-duration)/320):last.angle;
      return;
    }
    const visualClock={elapsed:0,walk:{...clock.walk}};
    advanceWalk(visualClock,t);
    p.x=p.y=0;
    positionWalker(p,{...route,visualClock});
    if(glide){
      const at=start+visualClock.elapsed;
      const leg=travelPose(glide,at);
      p.angle=turn(last.angle,turn(p.angle,leg.angle,t/240),(duration-t)/240);
      p.data=flameFrame(at,0,glide);
      p.data.t=leg.progress*4;
      return;
    }
    const step=routePose(p,now);
    if(!step)return;
    p.angle=automatic?step.heading:turn(p.angle,step.heading,t/240);
    p.gait=step.gait;
    if(p.data)p.data.gait=p.gait;
  }
  return {duration,pose};
}
