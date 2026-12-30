import {fieldLevel,fieldRig,guardLevel,jointBoxes,outsideSection} from './guard-field.js';
import {swordDefences,swordDefence} from './sword-defence.js';
import {Container3D,Geometry3D,Material3D,Mesh3D,Skeleton} from '@pixi/3d';
import {JOINTS,STRIDE,surfaces} from './guard-decode.js';
import {guardData} from './guard-load.js';
import {guardFinish} from './guard-max-finish.js';
import {swordForm,readyForm,swordForms} from './sword-forms.js';
import {skeletonSwordRig} from './sword-body.js';
import {failedReach} from './parry-motion.js';
import {rigid} from './pixi-motion.js';
import {hitBit,cameraHitBit,hitMask,hitPulse} from './hit-zone-pulse.js';
import {standGuard,walkGuard,settle} from './humanoid-walk.js';
import {finish} from './pixi-surfaces.js';

const ease=(t,a,b)=>{
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
};

// Move a chain in the actor's local space about a joint in the sampled pose.
// u,v are the two axes of the rotation plane. This leaves the grip and all
// of the blade/straps together and never touches a vertex buffer.
function turn(m,first,last,x,y,z,u,v,angle,pivot=first){
  if(!angle)return;
  const p=pivot*16,c=Math.cos(angle),s=Math.sin(angle);
  const a=m[p+u]*x+m[p+4+u]*y+m[p+8+u]*z+m[p+12+u];
  const b=m[p+v]*x+m[p+4+v]*y+m[p+8+v]*z+m[p+12+v];
  for(let k=first*16;k<(last+1)*16;k+=16){
    m[k+12+u]-=a;m[k+12+v]-=b;
    for(let i=k;i<k+16;i+=4){
      const r=m[i+u],q=m[i+v];
      m[i+u]=r*c-q*s;m[i+v]=r*s+q*c;
    }
    m[k+12+u]+=a;m[k+12+v]+=b;
  }
}

// Points along each sole in bind coordinates, from toe to heel.
function floor(m,k,side){
  const y=m[k+13],a=m[k+1]*side,b=m[k+5],c=m[k+9];
  return y+Math.min(.056*a+.002*b+.202*c,.106*a+.004*b-.01*c,
    .111*a+.011*b-.04*c,.113*a+.019*b-.051*c,.113*a+.029*b-.056*c);
}

// Let the knees buckle, open the arms and settle backwards. A defeated
// guard must stay down even when the map draws another frame after 3.14.
function fall(m,t){
  const drop=ease(t,1.52,2.4),open=ease(t,1.54,2.28);
  const bounce=ease(t,2.40,2.47)-ease(t,2.47,2.58);
  // Lower the sword to the right and let the shield roll outwards.
  turn(m,21,21,-.213,1.469,0,2,0,.73*open);
  m[21*16+14]+=.041*open;
  turn(m,22,25,-.213,1.469,0,1,2,.06*open);
  turn(m,23,25,-.213,1.131,0,2,0,-1.56*open);
  turn(m,13,16,.213,1.469,0,2,0,1.49*open);
  turn(m,14,16,.213,1.131,0,2,0,-1.26*open);
  turn(m,5,7,0,1.521,-.019,1,2,-.08*open);
  const buckle=ease(t,1.52,1.97)-ease(t,1.97,2.4);
  turn(m,8,11,.106,.973,.002,1,2,-.44*buckle+.415*drop);
  turn(m,9,11,.106,.509,.002,1,2,.98*buckle+.03*drop);
  turn(m,17,20,-.106,.973,.002,1,2,-.53*buckle);
  turn(m,18,20,-.106,.509,.002,1,2,1.12*buckle-.08*drop);
  for(let i=34;i<=39;i++){
    const v=-i*Math.PI/7;
    turn(m,i,i,.165*Math.cos(v),1.008,-.13*Math.sin(v),1,2,-.26*drop);
  }
  const a=Math.PI/2*drop-.04*bounce,c=Math.cos(a),s=Math.sin(a);
  for(let k=0;k<m.length;k+=4){
    const y=m[k+1],z=m[k+2];
    m[k+1]=c*y+s*z;
    m[k+2]=-s*y+c*z;
  }
  // Keep the pivoting foot on the floor until the hips land.
  const dy=.002-Math.min(floor(m,11*16,1),floor(m,20*16,-1))+.02*bounce;
  for(let k=12;k<m.length;k+=16){
    m[k+1]+=dy;
    m[k+2]+=.84*drop;
  }
}

function poseGuard(m,motion,{t=0,kind='miss',kit='right-dual',life,incoming,lowCut,defense,attemptedParry,parryItem,windup,brace:ready,gait,ground,motion:form,motionTime,bound},camera2){
  // A real combat cue always takes priority over a rehearsal clip.
  const defence=form&&swordDefences.find(c=>c.id===form);
  const sample=form&&!incoming&&!t&&!windup&&!ready&&!gait?.weight&&kind==='miss'&&
    Number.isFinite(motionTime)&&motionTime>=0&&(form===readyForm.id||swordForms.some(f=>f.id===form)||!!defence);
  if(camera2&&windup){incoming=true;t=windup;}
  const down=!incoming&&kind==='down';
  const parry=!incoming&&kind==='parry';
  const same=kit.includes('-same-');
  const blade=parry&&(defense==='weapon'||kit.endsWith('weapon'));
  const impact=down||parry||incoming?1.30:1.343;
  const brace=parry?ease(t,.57,impact)-ease(t,impact,2.26):0;
  const idle=sample?0:9*(1-Math.cos((life?.time??0)*1.59))*(1-brace);
  let frame=idle,weight=1;
  // Source frames 0..20 breathe, 20..34 block, 35..39 recoil and
  // 46..90 counterattack. Align only the chosen clip to the combat clock.
  if(t>0&&(t<3.14||down)){
    if(incoming){
      weight=ease(t,0,.42)-ease(t,2.76,3.14);
      frame=t<impact?46+21.5*Math.max(0,t-.42)/(impact-.42):
        67.5+22.5*Math.min(1,(t-impact)/(2.76-impact));
    }else if(parry&&!blade){
      frame=20+14*ease(t,.55,impact)+5*ease(t,impact,impact+.22);
      weight=ease(t,.21,.56)-ease(t,impact+.22,2.83);
    }else if(kind!=='miss'){
      // Take the blow directly. Playing frames 20..34 here would put the
      // shield in front of a hit that the combat engine already resolved.
      frame=39;
      weight=ease(t,impact,impact+.22)-(down?0:ease(t,impact+.22,2.83));
      if(defense==='armor')weight*=.6;
    }
  }
  const i=Math.min(89,Math.floor(frame)),d=frame-i;
  const j=Math.floor(idle),blend=idle-j;
  // The original 40 matrices already include inverse bind and are local
  // to the actor (+Y up, +Z forwards). Pixi wants column-major 4x4.
  for(let k=0,l=i*STRIDE,b=j*STRIDE;k<m.length;k+=16){
    for(let r=0;r<12;r++,l++,b++){
      let value=motion[l]+(motion[l+STRIDE]-motion[l])*d;
      if(weight!==1){
        const rest=motion[b]+(motion[b+STRIDE]-motion[b])*blend;
        value=rest+(value-rest)*weight;
      }
      m[k+(r%4)*4+(r>>2)]=value;
    }
    m[k+15]=1;
  }
  rigid(m,25*16,-.213,.853,0);
  rigid(m,14*16,.213,1.131,0);
  if(sample&&defence)swordDefence(m,defence,motionTime,skeletonSwordRig);
  else if(sample)swordForm(m,form,motionTime,skeletonSwordRig,bound);
  if(incoming&&lowCut){
    const lower=ease(t,.83,impact)-ease(t,impact+.08,2.1);
    turn(m,22,25,-.213,1.469,0,1,2,lowCut*lower);
  }
  // Match Astrid's blade at 1.30 on both sides of the contact line.
  // Reaching across the body also requires moving the other hand clear.
  if(blade){
    turn(m,22,25,-.213,1.469,0,2,0,(same?.6184:.2623)*brace);
    turn(m,22,25,-.213,1.469,0,1,2,(same?-.0534:-.1759)*brace);
    turn(m,13,16,.213,1.469,0,2,0,.41*brace);
  }else if(parry){
    turn(m,14,16,.213,1.131,0,2,0,(same?-.6048:.4242)*brace);
    turn(m,13,16,.213,1.469,0,2,0,(same?-.0528:-1.1511)*brace);
    turn(m,13,16,.213,1.469,0,1,2,(same?.163:.2142)*brace);
    turn(m,22,25,-.213,1.469,0,2,0,-.32*brace);
  }
  if(attemptedParry&&!incoming&&(down||kind==='hit')){
    // Start from the ordinary damage pose, not the successful block clip.
    // Rotate the forearm, then shoulder. Bracers, grip and weapon travel
    // together, leaving the body exposed on the actual contact frame.
    const lift=failedReach(t,impact);
    if(parryItem==='weapon'){
      turn(m,23,25,-.213,1.131,0,1,2,-.34*lift);
      turn(m,22,25,-.213,1.469,0,2,0,(same?.48:.29)*lift);
      turn(m,13,16,.213,1.469,0,2,0,.24*lift);
    }else if(parryItem==='shield'){
      turn(m,14,16,.213,1.131,0,2,0,-.35*lift);
      turn(m,13,16,.213,1.469,0,1,2,-.48*lift);
      turn(m,13,16,.213,1.469,0,2,0,-.34*lift);
    }
  }
  if(!incoming&&kind==='miss'){
    const evade=ease(t,.75,impact)-ease(t,impact,2.13);
    turn(m,1,7,0,1.093,-.013,0,1,-.23*evade);
    turn(m,12,16,0,1.093,-.013,0,1,-.23*evade,1);
    turn(m,21,25,0,1.093,-.013,0,1,-.23*evade,1);
  }
  if(camera2&&ready){
    // Keep the skull on the attacker and the blade clear of the line
    // of contact. The actual choice of shield or sword comes later.
    turn(m,23,25,-.213,1.131,0,1,2,-.53*ready);
    turn(m,13,16,.213,1.469,0,1,2,-.25*ready);
    turn(m,5,7,0,1.521,-.019,1,2,.13*ready);
  }
  if(down&&t>1.52)fall(m,t);
  if(!sample&&ground?.pitch)settle(m,ground.pitch);
  // Hero hand comes first. The default opponent uses the other hand.
  const mirrored=kit.startsWith('left-')===same;
  if(gait?.weight&&!t&&!incoming&&!windup&&!ready&&!down)walkGuard(m,gait,mirrored,ground);
  else if(ground)standGuard(m,ground,down?1-ease(t,1.30,1.52):1);
  if(sample&&ground?.pitch)settle(m,ground.pitch);
  if(mirrored){
    for(let k=0;k<m.length;k+=4)m[k]=-m[k];
  }
}

export async function guardFactory(signal,profile={},scene,sharedModel){
  signal?.throwIfAborted();
  scene?.throwIfAborted();
  const enhanced=profile.fps!==30;
  const offload=profile.reference159||profile.reference158?undefined:scene;
  const max=enhanced&&profile.guardMax===true;
  const {motion,parts,triangles}=await guardData(signal,enhanced,offload,sharedModel,max);
  signal?.throwIfAborted();
  scene?.throwIfAborted();
  const mark=enhanced&&!!profile.shadows;
  const materials=surfaces.map(surface=>{
    const {roughness,metallic}=surface;
    const options={roughness,metallic,vertexColors:true,doubleSided:true};
    if(enhanced)options.extraBits=[finish('bones',surface,!!profile.shadows)];
    if(max)options.extraBits.push(guardFinish[surface.name]);
    if(mark)options.extraBits.push(profile.camera2?cameraHitBit:hitBit);
    const material=new Material3D(options);
    material.state.culling=false;
    return material;
  });
  const reference=profile.reference159===true;
  const adaptive=!profile.reference158&&(profile.shadows||profile.camera2&&!reference);
  const shared=parts.map(({surface,slot,data})=>({
    geometry:new Geometry3D({...data,colors1:mark?hitMask('guard',data,slot):undefined,interleave:false,quantizeNormals:false}),
    material:materials[surface],slot,boxes:adaptive?jointBoxes(data):null
  }));
  const field=adaptive?fieldRig(shared,signal,reference):null;
  const live=new Set();
  let disposed=false;
  function create(){
    if(disposed)throw Error('PROMETHEUS guard disposed');
    const node=new Container3D(),m=new Float32Array(JOINTS*16);
    const skeleton=new Skeleton({
      parent:new Int16Array(JOINTS).fill(-1),
      joints:Int16Array.from({length:JOINTS},(_,i)=>i),inverseBindMatrices:m
    });
    const meshes=shared.map(({geometry,material,slot})=>{
      const mesh=new Mesh3D({geometry,material,skeleton,castShadow:true,receiveShadow:true});
      mesh.label=slot;
      return node.addChild(mesh);
    });
    const pulse=mark?hitPulse(meshes.filter(mesh=>mesh.label==='body'),true,profile.camera2):null;
    function pose(params){
      const kit=params.kit||'right-dual';
      poseGuard(m,motion,params,profile.camera2);
      skeleton.dirty=true;
      for(const mesh of meshes){
        mesh.visible=mesh.label==='body'||kit.endsWith('dual')||kit.endsWith(mesh.label);
      }
    }
    let level=0,applied=0;
    const clipped=new Set(),bound={nearest:Infinity};
    function detail(rect,p){
      if(!field)return;
      bound.nearest=Infinity;
      for(let i=0;i<meshes.length;i++){
        const part=shared[i],mesh=meshes[i];
        const body=!reference&&mesh.label==='body';
        const skip=mesh.visible&&outsideSection(part.boxes,m,node,rect,body?bound:null);
        if(skip===clipped.has(mesh))continue;
        if(skip){mesh.disablePass('opaque');clipped.add(mesh);}
        else{mesh.enablePass('opaque');clipped.delete(mesh);}
      }
      level=reference?Number(fieldLevel(rect,node.position,p,level)):guardLevel(rect,bound.nearest,p,level);
      if(level&&!field.ready){
        field.prepare();
        if(!reference)return;
      }
      if(!reference&&applied===level)return;
      applied=level;
      for(let i=0;i<meshes.length;i++){
        const part=shared[i],mesh=meshes[i];
        const geometry=level&&part.field?.[level-1]||part.geometry;
        if(mesh.geometry!==geometry)mesh.geometry=geometry;
      }
    }
    function destroy(){
      if(!live.delete(destroy))return;
      pulse?.destroy();
      node.destroy({children:true});
      skeleton.destroy();
    }
    live.add(destroy);
    pose({});
    return {node,pose,destroy,pulse,skeleton,triangles,detail,clipped,
      get pending158(){return !!field?.pending;},get visibleTriangles(){
      return meshes.reduce((sum,mesh)=>sum+(mesh.visible?mesh.geometry.indices.length/3:0),0);
    }};
  }
  function destroy(){
    if(disposed)return;
    for(const release of live)release();
    field?.destroy();
    for(const {geometry} of shared)geometry.destroy(true);
    for(const material of materials)material.destroy();
    disposed=true;
  }
  return {create,destroy};
}
