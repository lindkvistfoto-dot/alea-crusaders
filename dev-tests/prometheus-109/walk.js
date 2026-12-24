import {mageFrame} from '../../features/map/prometheus/magic-events.js';
import {evalinFrame} from '../../features/map/prometheus/evalin-events.js';
import {strides} from '../../features/map/prometheus/combat-route.js';

// One cycle = two steps. Only the slider and the repeating floor wrap.
// The rig sees continuous phase so attention can vary across several steps.
export function advance(phase,ms,steps,slow){
  return phase+ms*steps/120000*(slow?.25:1);
}

export function walker(model,hand,phase){
  const pose={model,id:model,x:0,y:0,r:1,angle:0,t:0,kind:'miss',beat:1.343,
    kit:hand+'-same-dual',life:{time:phase},
    gait:{phase,weight:1,stride:strides[model],look:.12*Math.sin(phase*Math.PI/2)}};
  if(model==='lyra')pose.data={...mageFrame(phase*1000,0),gait:pose.gait};
  if(model==='evalin')pose.data={...evalinFrame(phase*1000,0,null,{armed:true,mirror:hand==='left'}),gait:pose.gait};
  return pose;
}

// The same perspective basis drives the moving ground and the 3D camera.
// Give the blade enough space when the stage is taller than it is wide.
export function framing(cw,ch,angle,tilt,ratio,model){
  const yaw=angle*Math.PI/180,pitch=tilt*Math.PI/180;
  const mid={astrid:1.04,lyra:1.07,guard:.94,evalin:.62}[model]??1;
  const span=model==='evalin'?Math.max(1.75+1.3*Math.sin(pitch),3*ch/cw):
    Math.max(2*mid+.58,2.7*ch/cw);
  const D=6;
  const scale=Math.min(ratio,1440/Math.max(cw,ch));
  return {w:Math.round(cw*scale),h:Math.round(ch*scale),cx:0,cy:0,r:1,
    width:span*cw/ch,height:span,
    cam:{mode:'fight',cw,ch,D,mid,F:D*ch/span,fov:360/Math.PI*Math.atan(span/(2*D)),
      tx:Math.sin(yaw),tz:Math.cos(yaw),s:Math.sin(pitch),c:Math.cos(pitch),k:100,px:420,py:420}};
}
