import {bindZone} from './hit-zones.js';

// Zero is deliberately unlit. Each vertex gets one immutable zone ID at
// decode time. Select in the vertex stage *before* interpolation. Matching
// an interpolated ID in the fragment would introduce false stripes on seams.
const ids={head:1,chest:2,abdomen:3,left_arm:4,right_arm:5,left_leg:6,right_leg:7};
export const hitBit={
  name:'aleaCombatZone92',
  attributes:{aColor1:'unorm8x4'},interStage:{vHit92:'f32'},
  bindings:{material:{part92:'f32',pulse92:'f32'}},
  gl:{
    vertex:{end:'vHit92=material.pulse92*(1.0-step(0.5,abs(aColor1.x*255.0-material.part92)));'},
    fragment:{material:'emissive+=vec3(1.0,0.42,0.09)*vHit92;'}
  },
  gpu:{
    vertex:{end:'output.vHit92=material.pulse92*(1.0-step(0.5,abs(input.aColor1.x*255.0-material.part92)));'},
    fragment:{material:'emissive+=vec3<f32>(1.0,0.42,0.09)*input.vHit92;'}
  }
};

// Camera 2 only. The existing per-vertex mask keeps the hot edge bonded
// to the struck limb as it recoils. No duplicate geometry or render pass.
function arcane(gpu){
  const {vertex}=gpu?hitBit.gpu:hitBit.gl;
  const f=gpu?'let':'float',rgb=gpu?'vec3<f32>':'vec3',v=gpu?'input.vHit92':'vHit92';
  return {vertex,fragment:{material:`
    ${f} edge91=1.0-clamp(abs(dot(normal,viewDir)),0.0,1.0);
    ${f} arc91=material.ember91;
    emissive+=${v}*(mix(${rgb}(1.0,0.42,0.09),${rgb}(1.17,0.055,0.012),arc91)
      +${rgb}(3.1,1.76,0.33)*edge91*edge91*edge91*arc91);
  `}};
}
export const cameraHitBit={...hitBit,name:'aleaCameraZone91',
  bindings:{material:{...hitBit.bindings.material,ember91:'f32'}},gl:arcane(false),gpu:arcane(true)};
export function vertexZone(model,joint,x,y,z,slot='body'){
  if(slot!=='body'||!Number.isInteger(joint)||joint<0)return null;
  if(model==='lyra'){
    if(joint===159)return null;
    if(joint>=6&&joint<=26)return 'head';
    if(joint<=5||z<.83&&joint>=70&&joint<120)return x>0?'left_leg':'right_leg';
    if(joint>=32&&joint<=51||joint>=120&&joint<=138)return 'right_arm';
    if(joint>=52&&joint<=70||joint>=139&&joint<=158)return 'left_arm';
    return z>1.14?'chest':'abdomen';
  }
  if(model==='evalin'){
    if(joint===60)return null;
    if(joint>=9&&joint<=11||joint>=19&&joint<=23)return 'left_arm';
    if(joint>=26&&joint<=28||joint>=36&&joint<=40)return 'right_arm';
    if(joint>=12&&joint<=18)return 'left_leg';
    if(joint>=29&&joint<=35)return 'right_leg';
    return z>.93?'head':z>.69?'chest':'abdomen';
  }
  if(model==='astrid'){
    // Astrid 86 and 86 Film. Joint 71 carries the breastplate, neck and
    // left pauldron together. The right pauldron has its own rigid tracks.
    if(joint===70||joint>75)return null;
    if(joint===71&&x>.15&&y>1.24)return 'left_arm';
    if(joint>=8&&joint<=26||joint===72)return 'left_arm';
    if(joint>=28&&joint<=46||joint>=73)return 'right_arm';
    if(joint===7||joint===27)return Math.abs(x)>.14?(x>0?'left_arm':'right_arm'):'chest';
    if(joint>=47&&joint<=50)return 'left_leg';
    if(joint>=51&&joint<=54)return 'right_leg';
    if(joint>=57&&joint<=64)return joint%2?'right_leg':'left_leg';
    // Exclude the hanging ends of the braids and loose tabard.
    if(joint>=67&&joint<=69)return y>=1.44?'head':null;
    if(joint===65||joint===66)return null;
    if(joint===5||joint===6)return 'head';
    return y>=1.13?'chest':'abdomen';
  }
  if(model==='guard'){
    // Guard 04. Hip lames 26–39 wrap around the legs in both directions.
    if(joint<=2)return 'abdomen';
    if(joint<=4)return 'chest';
    if(joint<=7)return 'head';
    if(joint<=11)return 'left_leg';
    if(joint<=16)return 'left_arm';
    if(joint<=20)return 'right_leg';
    if(joint<=25)return 'right_arm';
    if(joint<=39)return x>0?'left_leg':'right_leg';
  }
  return null;
}

export function hitMask(model,{positions,joints,weights},slot='body'){
  const mask=new Uint8Array(joints.length);
  if(slot!=='body')return mask;
  for(let i=0,k=0;k<joints.length;i+=3,k+=4){
    let d=k;
    for(let j=k+1;j<k+4;j++)if(weights[j]>weights[d])d=j;
    const key=vertexZone(model,joints[d],positions[i],positions[i+1],positions[i+2]);
    mask[k]=key?ids[key]:0;
  }
  return mask;
}

// The original materials are shared by every guard. Retain their common
// compiled programs and use private material parameters only for the target.
export function hitPulse(meshes,shared=false,camera=false){
  const parts=meshes.map(mesh=>({mesh,base:mesh.material}));
  let lit=false;
  function update(p){
    const t=p.t-p.beat;
    const review=p.shown&&p.cameraZone&&bindZone(p.model,p.data?.mirror?'mirror':p.kit,p.cameraZone);
    const key=review||p.shown&&p.target&&(p.kind==='hit'||p.kind==='down')&&t>=0&&t<.68&&
      bindZone(p.model,p.kit,p.hitZone);
    if(!key&&!lit)return;
    const gain=p.defense==='armor' ? .075 : .16;
    const pulse=review?p.cameraGlow:key ? gain*(1-t/.68)**2 : 0;
    for(const part of parts){
      if(shared&&key&&!lit){
        part.local??=part.base.clone();
        part.mesh.material=part.local;
      }
      if(shared&&!key){
        part.mesh.material=part.base;
        continue;
      }
      const data=part.mesh.material.data;
      data.part92=key?ids[key]:0;
      data.pulse92=pulse;
      if(camera)data.ember91=review&&p.ember||0;
    }
    lit=!!key;
  }
  function destroy(){
    for(const part of parts)if(part.local){
      part.mesh.material=part.base;
      part.local.destroy();
    }
  }
  return {update,destroy};
}
