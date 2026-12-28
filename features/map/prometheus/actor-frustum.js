import {RenderPassBit} from '@pixi/3d';

// Dynamic skinned meshes have no usable Pixi bounding sphere. Only these
// grounded rest poses have a known envelope. Leave new rigs, all gestures,
// projectiles, emissive effects and transitions to their normal render path.
function resting(p){
  if(p.active||p.cue||p.moving||p.travel||p.gait||p.preview||p.held||p.lift||
    p.motion||p.airId||p.incoming||p.target||p.windup||p.brace||p.wound||
    p.hitZone||p.cameraZone||p.dx||p.dy||p.t||p.kind&&p.kind!=='miss')return false;
  const level=p.visual?.dataset?.icarus;
  if(level&&level!=='ground')return false;
  if(p.model==='astrid')return true;
  const d=p.data;
  if(!d||d.gait||d.walk||d.motion||d.preparation||d.charge||d.rim)return false;
  return p.model==='lyra'?d.clip==='idle':p.model==='evalin'&&d.clip===0;
}

// World units are hex radii. The resting envelope includes the full kit
// and hair in either hand/facing, plus room for uneven ground. Test the
// cylinder, not the projected feet. A weapon crossing an edge must stay.
// Astrid and Evalin reach about 0.65 and 0.89 horizontally at rest, with
// shield, raised sword and spear. Keep extra room above and below the rig.
// Lyra's separate studio skin retains the larger generic envelope.
const astrid={radius:1.10,centre:1.20,halfHeight:1.65};
const evalin={radius:1.25,centre:.85,halfHeight:1.30};
const lyra={radius:2.20,centre:1.50,halfHeight:2.20};
export function outsideBoard(p,rect,{x,y,z}){
  const cam=rect.cam;
  if(!cam||cam.near||cam.face||rect.principals||!resting(p))return false;
  const {s,c,tx,tz,mid,D,ortho,fov}=cam;
  // At the pole lookAt's fallback up vector can differ from map yaw.
  if(!(c>.0001&&D>0&&rect.w>0&&rect.h>0&&rect.r>0))return false;
  const {radius,centre,halfHeight}=p.model==='astrid'?astrid:p.model==='evalin'?evalin:lyra;
  const u=x*tz-z*tx,v=x*tx+z*tz,dy=mid-y-centre;
  const down=dy*c+v*s;
  const aspect=rect.w/rect.h;
  if(ortho){
    const half=rect.width/(2*rect.r);
    return half>0&&(Math.abs(u)>half+radius||Math.abs(down)>half/aspect+radius*s+halfHeight*c);
  }
  if(!(fov>0&&fov<180))return false;
  const depth=D+dy*s-v*c;
  // Don't clip through a cylinder touching or behind the eye.
  if(!(depth>radius*c+halfHeight*s))return false;
  // Side planes are +/-u - slope * depth and +/-down - slope * depth.
  // Support of a vertical cylinder along n is R*|n.xz| + H*|n.y|.
  const slope=Math.tan(fov*Math.PI/360),side=aspect*slope;
  if(Math.abs(u)>side*depth+radius*Math.hypot(1,side*c)+halfHeight*side*s)return true;
  const sign=down<0?-1:1;
  return Math.abs(down)>slope*depth+radius*Math.abs(sign*s+slope*c)+halfHeight*Math.abs(sign*c-slope*s);
}

function suppress(node,meshes){
  if(node.renderPassMask&RenderPassBit.OPAQUE){
    meshes.add(node);
    node.disablePass('opaque');
  }
  for(const child of node.children||[])suppress(child,meshes);
}

// Only touch the camera's opaque pass. Do not hide a rig, stop its clock,
// mask its shadows, or change the light/selection/secondary-camera inputs.
// Remember exactly which passes we took out, including nested attachments.
export function setOffscreen(slot,offscreen){
  if(!!slot.omitted===offscreen)return;
  if(offscreen){
    slot.omitted=new Set();
    suppress(slot.actor.node,slot.omitted);
  }else{
    for(const mesh of slot.omitted)mesh.enablePass('opaque');
    slot.omitted=undefined;
  }
}
