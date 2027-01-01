// The local animation clock drives a real rig. It never advances combat state.
import {Box, Container3D, FlatMaterial, Geometry3D, Material3D, Mesh3D, Skeleton} from '@pixi/3d';
import {hitBit,cameraHitBit,hitMask,hitPulse} from './hit-zone-pulse.js';
import {failedReach} from './parry-motion.js';
import {turn} from './rig-turn.js';
import {astridTorso as torso} from './astrid-torso.js';
import {standAstrid,walkAstrid,settle} from './humanoid-walk.js';
import {finish} from './pixi-surfaces.js';

import {applyAstridClip,clipAt} from './astrid-motion.js';
import {airFocus} from './astrid-ritual.js';
import {airState,summonAir} from './air-path.js';

import {decodeAstrid86,JOINTS,FRAMES,STRIDE,layers,markedSurface} from './astrid-86-decode.js';
import {astridData} from './astrid-86-load.js';

const SWORD=70, BRACER=72;
const smooth=u=>u*u*(3-2*u);

// Return a source frame (1-based), allowing the recovery to loop through
// frame 193 = 1. Keep the original weight shift and align the blade to the
// existing impact clock. Idle variation is confined to the neutral clip.
export function pose86(t,life){
  const idle=1+19*(1-Math.cos((life?.time??0)*1.48));
  if(t<=0||t>=3.14)return idle;
  if(t<.25)return idle+(75-idle)*smooth(t/.25);
  if(t<1.343)return 75+28*(t-.25)/1.093;
  if(t<2.88)return 103+37*(t-1.343)/1.537;
  const recovery=140+(192+idle-140)*smooth((t-2.88)/.26);
  return recovery>193?recovery-192:recovery;
}

// In-between rotations of a rigid weapon must not shorten the blade.
// Re-orthogonalize about the grip instead of the model-space origin.
export function rigid(m,k,x,y,z){
  const a=m[k], b=m[k+1], c=m[k+2], d=m[k+4], e=m[k+5], f=m[k+6];
  const u=1/Math.hypot(a,b,c);
  let i=b*f-c*e, j=c*d-a*f, l=a*e-b*d;
  const v=1/Math.hypot(i,j,l);
  i*=v;j*=v;l*=v;
  function row(r,p,q,s){
    m[k+12+r]+=(m[k+r]-p)*x+(m[k+4+r]-q)*y+(m[k+8+r]-s)*z;
    m[k+r]=p;m[k+4+r]=q;m[k+8+r]=s;
  }
  row(0,a*u,(j*c-l*b)*u,i);
  row(1,b*u,(l*a-i*c)*u,j);
  row(2,c*u,(i*b-j*a)*u,l);
}

// Joint ranges in the two 86 armatures. The shield uses the bracer's
// coordinate system. Never move a piece of equipment in isolation.
const range=(first,last)=>Array.from({length:last-first+1},(_,i)=>first+i);
const body=range(0,JOINTS-1);
const leftForearm=[...range(10,26),BRACER],leftArm=[8,9,...leftForearm];
const rightForearm=[...range(30,46),SWORD,75],rightArm=[28,29,...rightForearm];
const leftShoulder=[.1775,1.3293,.0324],leftElbow=[.2895,1.0814,-.0261];
const rightShoulder=[-.1677,1.3391,.0414],rightElbow=[-.4253,1.2781,.1277];
const waist=[.0048,1.0079,-.0458];
const phase=(t,a,b)=>smooth(Math.max(0,Math.min(1,(t-a)/(b-a))));

function fall(m,t){
  // Open the arms as the legs give way. Rotate the boots and greaves
  // with their legs, then settle the whole rig before the coin lands.
  const open=phase(t,1.34,2.38),drop=phase(t,1.44,2.54),settle=phase(t,2.1,2.58);
  turn(m,leftForearm,leftElbow,[.3935,-.7038,.2677],open);
  turn(m,leftArm,leftShoulder,[.1185,-.1192,.732],open);
  turn(m,rightForearm,rightElbow,[.3534,-1.0491,.2894],open);
  turn(m,rightArm,rightShoulder,[.2444,-.4573,.4064],open);
  turn(m,[73,74],rightShoulder,[.2444,-.4573,.4064],open*.52);
  turn(m,leftArm,leftShoulder,[0,.15,0],settle);
  turn(m,rightArm,rightShoulder,[0,-.076,0],settle);
  turn(m,[47,48,49,50,58,60,62,64],[.105,.85,-.03],[.158,.23,.05],drop);
  turn(m,[53,54,61,63],[-.232,.478,.056],[.49,0,0],open);
  turn(m,[51,52,53,54,57,59,61,63],[-.10,.85,-.043],[-.323,-.14,-.12],open);
  turn(m,[66],[0,1,-.03],[-.191,0,0],settle);
  turn(m,torso,waist,[.32,0,-.11],phase(t,1.55,2.14)-phase(t,2.14,2.53));
  turn(m,torso,waist,[-.096,0,.068],settle);
  turn(m,body,[0,0,0],[-Math.PI/2,0,0],drop,.161*Math.sin(drop*Math.PI/2),.69*drop);
}

function defend(m,t,kind,defense,attempt){
  // The opposing sword arrives at 1.30. Raise the appropriate arm into
  // its path, absorb contact through the waist, then return to guard.
  const brace=phase(t,.38,1.22)-phase(t,1.39,2.34);
  const recoil=phase(t,1.28,1.49)-phase(t,1.51,2.42);
  const item=kind==='parry'?defense:(kind==='hit'||kind==='down')&&attempt;
  if(kind==='parry'||item){
    // A failed guard never reaches the interception point. The attacking
    // sword keeps its normal trajectory while the defending arm yields.
    const lift=kind==='parry'?brace:.74*failedReach(t,1.30);
    if(item==='shield'){
      turn(m,leftForearm,leftElbow,[-.0612,.2659,-1.3583],lift);
      turn(m,leftArm,leftShoulder,[-1.1482,-.4661,-.223],lift);
    }else{
      turn(m,rightForearm,rightElbow,[.2476,-.8176,-1.4246],lift);
      turn(m,rightArm,rightShoulder,[.1012,.3769,.5686],lift);
      turn(m,[73,74],rightShoulder,[.1012,.3769,.5686],lift*.52);
    }
  }
  if(kind==='parry'){
    turn(m,torso,waist,[-.13,-.08,.04],recoil);
  }else if(kind==='miss'){
    turn(m,torso,waist,[-.19,.25,.23],brace);
  }else if(kind==='down'||kind==='hit'){
    turn(m,torso,waist,[-.27,-.23,-.14],recoil*(defense==='armor'?.54:1));
    if(kind==='down')fall(m,t);
  }
}

// Y up, +Z forward. Anchor between the ankles. Joint matrices include both
// the body and clothing armatures and the authored rigid attachment tracks.
export function createAstrid86(bytes,profile={}){
  return astridRig(decodeAstrid86(bytes,!!profile.shadows),profile);
}

export async function loadAstrid86(profile,signal,sharedModel,scene){
  const rig=await astridData(!!profile.shadows,signal,sharedModel,scene);
  signal?.throwIfAborted();
  scene?.throwIfAborted();
  return astridRig(rig,profile);
}

// Shared rig, contact clock, defences and hit zones for Film and MAX.
// MAX adds the authored morphs before skinning. Geometry is selected once
// when loading, never by viewing distance or by the size of the viewport.
export function astridRig({motion,groups,boxes},profile,expression){
  const targets=[];
  const palette=new Float32Array(JOINTS*16);
  const skeleton=new Skeleton({
    parent:new Int16Array(JOINTS).fill(-1),
    joints:Int16Array.from({length:JOINTS},(_,i)=>i),inverseBindMatrices:palette
  });
  const node=new Container3D(),shield=new Container3D();
  const marked=[];
  for(const [name,attributes,details] of groups){
    const [roughness,metallic]=details?[details.roughness,details.metallic]:layers[name];
    const glass=name==='cornea';
    const mark=profile.shadows&&markedSurface(name);
    const colors1=mark?(attributes.colors1??hitMask('astrid',attributes)):undefined;
    const box=boxes?.get(name);
    let bounds3D=attributes.bounds3D;
    if(box){
      bounds3D=new Box();
      bounds3D.min.set(...box.min);
      bounds3D.max.set(...box.max);
    }
    const geometry=new Geometry3D({...attributes,colors1,bounds3D,quantizeNormals:false,interleave:false,
      ...(details?{dynamic:true}:{})});
    const surface=profile.shadows||profile.fps===60;
    const extraBits=surface&&!glass&&name!=='mouth'?[finish('astrid',{name:name==='wood'?'oak':name,metallic},!!profile.shadows)]:[];
    if(mark)extraBits.push(profile.camera2?cameraHitBit:hitBit);
    const material=name==='eyes'&&!surface?new FlatMaterial({vertexColors:true}):
      new Material3D({roughness:name==='eyes'?.28:roughness,metallic,baseColor:0xffffff,vertexColors:true,extraBits,
        ...(glass?{alphaMode:'blend',alpha:.075}:{})});
    // Mirroring for a left-handed kit reverses the winding, but the
    // authored surface normals must continue facing outwards.
    material.state.culling=false;
    const mesh=new Mesh3D({geometry,material,skeleton,castShadow:!glass,receiveShadow:true});
    if(details?.keys.length)targets.push({mesh,keys:details.keys});
    const parent=['wood','rim','boss'].includes(name)?shield:node;
    parent.addChild(mesh);
    if(mark)marked.push(mesh);
  }
  node.addChild(shield);
  shield.visible=false;
  function pose(frame,life,incoming=false,clip,motionTime){
    if(expression){
      const values=expression(frame,life,incoming,clip,motionTime);
      for(const {mesh,keys} of targets)for(let i=0;i<keys.length;i++)mesh.weights[i]=values[keys[i]];
    }
    const f=Math.min(FRAMES-1,Math.max(0,frame-1));
    const a=Math.min(FRAMES-2,Math.floor(f)),d=f-a;
    for(let k=a*STRIDE,j=0;j<palette.length;k+=12,j+=16){
      for(let i=0;i<12;i++){
        const s=motion[k+i];
        palette[j+(i%4)*4+(i>>2)]=s+(motion[k+i+STRIDE]-s)*d;
      }
      palette[j+15]=1;
    }
    rigid(palette,SWORD*16,-.38076,1.45005,.43003);
    rigid(palette,BRACER*16,.34445,.96050,.04499);
    rigid(palette,75*16,-.41775,1.35770,.26125);
    skeleton.dirty=true;
  }
  function destroy(){
    node.destroy({children:true,geometry:true,material:true});
    skeleton.destroy();
  }
  let air,stowed=false;
  function react({t=0,life,kind,defense,attemptedParry,parryItem,incoming,windup,brace,kit,gait,ground,motion,motionTime,source_type,bound}){
    const clip=motion&&!incoming&&!t&&!brace&&!windup&&!gait?.weight&&clipAt(motion,motionTime,source_type);
    if(stowed){shield.visible=true;stowed=false;}
    if(clip){
      pose(1,life,false,clip,motionTime);
      applyAstridClip(palette,clip,motionTime,bound);
      if(ground)standAstrid(palette,ground,1);
      if(ground?.pitch)settle(palette,ground.pitch);
      if(clip.id==='air-path'){
        // The sword, hilt and jewels share rigid joint 70 but use four
        // different meshes, some shared with the armour. Stow only this
        // attachment inside the torso. Preserve nonzero normal lengths.
        const k=SWORD*16;
        palette.set([.00001,0,0,0,0,.00001,0,0,0,0,.00001,0,0,1.08,0,1],k);
        stowed=shield.visible;
        shield.visible=false;
        air??=summonAir(node,profile);
        air(airState(motionTime,airFocus(motionTime,palette)));
      }else air?.(null);
      return;
    }
    air?.(null);
    // Sample afresh. A skipped draw, camera change or replay cannot change
    // the pose that belongs to a particular instant.
    const frame=pose86(incoming?0:profile.camera2&&windup?windup:t,life);
    // Let idle motion fade out as the shoulders meet the ground.
    pose(incoming&&kind==='down'?frame+(1-frame)*phase(t,1.38,2.4):frame,life,incoming);
    if(gait?.weight&&!t&&!incoming&&!windup&&!brace){
      walkAstrid(palette,gait,kit?.startsWith('left-'),ground);
    }else if(ground){
      standAstrid(palette,ground,incoming&&kind==='down'?1-phase(t,1.30,1.44):1);
    }
    if(profile.camera2&&brace){
      // Present both options while awaiting the choice of parry.
      turn(palette,rightForearm,rightElbow,[.11,-.15,-.22],brace);
      turn(palette,leftArm,leftShoulder,[-.68,-.18,.03],brace);
      turn(palette,torso,waist,[.06,-.12,-.04],brace);
    }
    if(incoming&&t>0)defend(palette,t,kind,defense,attemptedParry&&parryItem);
    if(ground?.pitch)settle(palette,ground.pitch);
  }
  pose(1);
  const pulse=marked.length?hitPulse(marked,false,profile.camera2):null;
  return {node,shield,pose,react,palette,destroy,pulse};
}
