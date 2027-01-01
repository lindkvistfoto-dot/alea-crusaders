import {RenderPassBit} from '@pixi/3d';
import {environment} from './pixi-environment.js';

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
export function outsideBoard(p,rect,{x,y,z},sun){
  const cam=rect.cam;
  if(!cam||cam.near||cam.face||rect.principals||!resting(p))return false;
  const {s,c,tx,tz,mid,D,ortho,fov}=cam;
  // At the pole lookAt's fallback up vector can differ from map yaw.
  if(!(c>.0001&&D>0&&rect.w>0&&rect.h>0&&rect.r>0))return false;
  if(sun&&(!(s>=0&&sun[1]>0&&rect.width>0&&rect.height>0)||p.scale!=null&&p.scale!==1||
    ![x,y,z,tx,tz,mid,rect.w,rect.h,rect.r,s,c,D].every(Number.isFinite)))return false;
  const body=p.model==='astrid'?astrid:p.model==='evalin'?evalin:lyra;
  // Allow for filtered edges and receiver bias in the directional map.
  const pad=sun ? .15+Math.max(rect.width,rect.height)/(128*rect.r) : 0;
  const radius=body.radius+pad,halfHeight=body.halfHeight+pad,centre=body.centre;
  const u=x*tz-z*tx,v=x*tx+z*tz,dy=mid-y-centre;
  const down=dy*c+v*s;
  const aspect=rect.w/rect.h;
  if(!ortho&&!(fov>0&&fov<180))return false;
  const depth=D+dy*s-v*c;
  // Don't clip through a cylinder touching or behind the eye.
  if(!ortho&&!(depth>radius*c+halfHeight*s))return false;
  // Side planes are +/-u - slope * depth and +/-down - slope * depth.
  // Support of a vertical cylinder along n is R*|n.xz| + H*|n.y|.
  const slope=ortho?0:Math.tan(fov*Math.PI/360),side=aspect*slope;
  const half=ortho?rect.width/(2*rect.r):side*depth;
  if(!(half>0))return false;
  const horizontal=half+radius*Math.hypot(1,side*c)+halfHeight*side*s;
  const bottom=half/aspect+radius*Math.abs(s+slope*c)+halfHeight*Math.abs(c-slope*s);
  const top=half/aspect+radius*Math.abs(s-slope*c)+halfHeight*Math.abs(c+slope*s);
  if(!sun)return Math.abs(u)>horizontal||down>bottom||-down>top;

  // Sweep the padded cylinder along -sun, without assuming a level floor.
  // A shadow can reach a receiver (even a wall, stair or another actor)
  // only when all four side planes admit the same non-negative ray time.
  const du=sun[2]*tx-sun[0]*tz,dv=-(sun[0]*tx+sun[2]*tz);
  const dDown=sun[1]*c+dv*s,dDepth=sun[1]*s-dv*c;
  let enter=0,exit=Infinity;
  function admits(distance,speed){
    // Inside this half-space when distance + speed * time <= 0.
    if(speed===0)return distance<=0;
    if(speed<0)enter=Math.max(enter,-distance/speed);
    else exit=Math.min(exit,-distance/speed);
    return enter<=exit;
  }
  return !(admits(u-horizontal,du-side*dDepth)&&admits(-u-horizontal,-du-side*dDepth)&&
    admits(down-bottom,dDown-slope*dDepth)&&admits(-down-top,-dDown-slope*dDepth));
}

function suppress(node,meshes,bit,pass){
  if(node.renderPassMask&bit){
    meshes.add(node);
    node.disablePass(pass);
  }
  for(const child of node.children||[])suppress(child,meshes,bit,pass);
}

function restoreShadows(slot){
  if(!slot.omittedShadows)return;
  for(const mesh of slot.omittedShadows)mesh.enablePass('shadow');
  slot.omittedShadows=undefined;
}

// The pass mask controls every light. A Film spot can throw an offscreen
// actor's shadow back into the shot, independently of the directional sun.
export function setShadowVisibility(slot,p,rect,position,localShadow=false){
  if(!slot.omitted||localShadow||!outsideBoard(p,rect,position,environment(rect.timeOfDay).dir)){
    restoreShadows(slot);
  }else if(!slot.omittedShadows){
    slot.omittedShadows=new Set();
    suppress(slot.actor.node,slot.omittedShadows,RenderPassBit.SHADOW,'shadow');
  }
}

// Do not hide a rig, stop its clock, or change the light/selection/secondary-
// camera inputs. Remember only the passes we removed, even on nested parts.
export function setOffscreen(slot,offscreen){
  if(!!slot.omitted===offscreen)return;
  if(offscreen){
    slot.omitted=new Set();
    suppress(slot.actor.node,slot.omitted,RenderPassBit.OPAQUE,'opaque');
  }else{
    restoreShadows(slot);
    for(const mesh of slot.omitted)mesh.enablePass('opaque');
    slot.omitted=undefined;
  }
}
