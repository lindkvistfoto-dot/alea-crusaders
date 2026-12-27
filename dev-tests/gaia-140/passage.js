import {village} from '../../features/map/prometheus/gaia-layout.js';
import {combatRoute,routePose,strides} from '../../features/map/prometheus/combat-route.js';
import {mageFrame} from '../../features/map/prometheus/magic-events.js';
import {evalinFrame} from '../../features/map/prometheus/evalin-events.js';

// Synthetic traversals of the released floor plan. One adult and one
// shorter stride should both plant at a natural cadence on the same road.
const paths={backe:[[-2,6],[-1,6]],sanka:[[-1,7],[0,7]],sten:[[1,7],[1,8]]};
export function passage(model,path){
  const [a,b]=paths[path].map(([q,r])=>village.cells.find(p=>p.q===q&&p.r===r&&p.kind==='open'));
  const dx=b.x-a.x,dz=b.z-a.z,heading=Math.atan2(dx,dz);
  const duration=1000*Math.hypot(dx,dz)/(2*strides[model]*1.17);
  const routes=[[a,b],[b,a]].map(pair=>combatRoute(0,pair.map(p=>[p.x,p.z]),duration));
  const turn=480,leg=duration+turn;
  // Sample from the absolute playhead. Comparing poses or scrubbing back
  // to a planted foot must not depend on the previously rendered frame.
  function sample(ms){
    const time=ms%(leg*2),returning=time>=leg,local=time%leg;
    const turnAt=Math.max(0,(local-duration)/turn);
    const step=routePose({model,r:1,travel:routes[Number(returning)]},local);
    const angle=step?.heading??heading+Math.PI*(Number(returning)+turnAt**2*(3-2*turnAt));
    const progress=Math.min(1,local/duration),u=returning?1-progress:progress;
    const gait=step?.gait;
    const actor={model,id:model,x:a.x+dx*u,y:a.z+dz*u,r:1,t:0,angle,gait,
      kind:'miss',beat:1.343,kit:'right-same-dual',life:{time:ms/1000}};
    if(model==='lyra')actor.data={...mageFrame(ms,0),angle,gait,mirror:false};
    if(model==='evalin')actor.data={...evalinFrame(ms,0,null,{armed:true,mirror:false}),angle,gait};
    return {actor,u};
  }
  return {sample,duration,cx:(a.x+b.x)*.5,cy:(a.z+b.z)*.5,
    yaw:heading-Math.PI/2+.13,mid:model==='evalin'?.71:1.04};
}
