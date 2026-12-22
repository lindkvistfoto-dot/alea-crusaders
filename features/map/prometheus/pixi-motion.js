// The local animation clock drives a real rig. It never advances combat state.
import {Container3D, FlatMaterial, Geometry3D, Material3D, Mesh3D, Skeleton} from '@pixi/3d';

const JOINTS=76, FRAMES=193, STRIDE=JOINTS*12;
const SWORD=70, BRACER=72;
const layers={
  skin:[.6,0], eyes:[.57,0], hair:[.55,.02], cloth:[.8,0], leather:[.58,.01],
  metal:[.36,.63], gold:[.32,.75], blade:[.27,.68],
  wood:[.63,0], rim:[.34,.71], boss:[.35,.61]
};
const linear=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);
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
function rigid(m,k,x,y,z){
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

function decode(bytes){
  const view=new DataView(bytes);
  const size=view.getUint32(4,true);
  if(view.getUint32(0,true)!==0x31363841||size>4096||size%4)throw Error('Astrid 86 format');
  const spec=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,8,size)));
  if(!Array.isArray(spec)||spec.length!==Object.keys(layers).length)throw Error('Astrid 86 surfaces');
  let at=8+size;
  const delta=new Int16Array(bytes,at,STRIDE*FRAMES);
  at+=delta.byteLength;
  const motion=new Float32Array(delta.length);
  for(let i=0;i<delta.length;i++){
    motion[i]=(i<STRIDE?0:motion[i-STRIDE])+delta[i]/8192;
    if(Math.abs(motion[i])>=4)throw Error('Astrid 86 motion');
  }
  const groups=new Map();
  for(const [name,n,total,len] of spec){
    if(!Object.hasOwn(layers,name)||groups.has(name)||![n,total,len].every(Number.isSafeInteger)||
       n<1||n>65535||total<3||total>600000||total%3||len<total||len>4*total){
      throw Error('Astrid 86 geometry');
    }
    const a=new Uint8Array(bytes,at,n*20),b=new Int8Array(bytes,at,n*20);
    at+=a.byteLength;
    const positions=new Float32Array(n*3),normals=new Float32Array(n*3);
    const colors=new Float32Array(n*4),joints=new Uint8Array(n*4),weights=new Float32Array(n*4);
    for(let i=0,p=0,k=0;i<n;i++,p+=3,k+=4){
      for(let d=0;d<3;d++){
        positions[p+d]=(a[i+2*d*n]+256*b[i+(2*d+1)*n])*.0001;
        normals[p+d]=b[i+(6+d)*n]/127;
        colors[k+d]=linear[a[i+(9+d)*n]];
      }
      colors[k+3]=1;
      const sum=a[i+16*n]+a[i+17*n]+a[i+18*n]+a[i+19*n];
      if(!sum)throw Error('Astrid 86 weights');
      for(let d=0;d<4;d++){
        if(a[i+(12+d)*n]>=JOINTS)throw Error('Astrid 86 binding');
        joints[k+d]=a[i+(12+d)*n];
        weights[k+d]=a[i+(16+d)*n]/sum;
      }
    }
    // Zig-zag delta: the first index refers to the previous face's start.
    const stream=new Uint8Array(bytes,at,len),indices=new Uint32Array(total);
    at+=len;
    let pos=0,base=0;
    for(let i=0;i<total;i++){
      let x=0,shift=0,byte;
      do{
        if(pos>=len||shift>14)throw Error('Astrid 86 indices');
        byte=stream[pos++];x|=(byte&127)<<shift;shift+=7;
      }while(byte&128);
      const value=(i%3?indices[i-1]:base)+((x>>>1)^-(x&1));
      if(value<0||value>=n)throw Error('Astrid 86 face');
      indices[i]=value;
      if(!(i%3))base=value;
    }
    if(pos!==len)throw Error('Astrid 86 index length');
    groups.set(name,{positions,normals,colors,joints,weights,indices});
  }
  if(at!==bytes.byteLength)throw Error('Astrid 86 payload');
  return {motion,groups};
}

// Y up, +Z forward. Anchor between the ankles. Joint matrices include both
// the body and clothing armatures and the authored rigid attachment tracks.
export function createAstrid86(bytes){
  const {motion,groups}=decode(bytes);
  const palette=new Float32Array(JOINTS*16);
  const skeleton=new Skeleton({
    parent:new Int16Array(JOINTS).fill(-1),
    joints:Int16Array.from({length:JOINTS},(_,i)=>i),inverseBindMatrices:palette
  });
  const node=new Container3D(),shield=new Container3D();
  for(const [name,attributes] of groups){
    const [roughness,metallic]=layers[name];
    const geometry=new Geometry3D({...attributes,quantizeNormals:false,interleave:false});
    const material=name==='eyes'?new FlatMaterial({vertexColors:true}):
      new Material3D({roughness,metallic,baseColor:0xffffff,vertexColors:true});
    // Mirroring for a left-handed kit reverses the winding, but the
    // authored surface normals must continue facing outwards.
    material.state.culling=false;
    const mesh=new Mesh3D({geometry,material,skeleton,castShadow:true,receiveShadow:true});
    const parent=['wood','rim','boss'].includes(name)?shield:node;
    parent.addChild(mesh);
  }
  node.addChild(shield);
  shield.visible=false;
  function pose(frame){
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
  pose(1);
  return {node,shield,pose,palette,destroy};
}
