import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {maxPaving,maxSoil,mediumPaving,mediumSoil,basePaving,baseSoil} from './gaia-max-material.js';
import {h,rim,sides,nearby,clamp,dice,stream,soilHeight,roadDistance,isPaved,track,footing} from './gaia-max-paving.js';

export {soilHeight,roadDistance,isPaved};
const tint=hex=>[16,8,0].map(shift=>((hex>>shift&255)/255)**2.2);
const gneiss=[0x75746e,0x62615b,0x807d72,0x6c645b,0x696963,0x757771,0x656567,0x736e65,0x81766b,0x656666].map(tint);
const gravel=[0x504539,0x6c6557,0x6d6459,0x545754,0x887567,0x564f42,0x907c61].map(tint);
const loam=tint(0x513f30),humus=tint(0x44412e);
const pick=(colors,rnd)=>colors[Math.floor(colors.length*rnd())];

function clip(poly,[a,b,d]){
 let prev=poly.at(-1),v=a*prev[0]+b*prev[2]-d;
 const out=[];
 for(const point of poly){
  const u=a*point[0]+b*point[2]-d;
  if((u>0)!==(v>0)){
   const t=v/(v-u);
   out.push(prev.map((q,i)=>q+(point[i]-q)*t));
  }
  if(u<=0)out.push(point);
  prev=point;v=u;
 }
 return out;
}

// Clip the rock facets in world space. Interpolating the occlusion as
// well as the position keeps both sides of a hex seam identical.
function batch(capacity,indexCapacity){
 let pos=new Float32Array(3*capacity),norm=new Float32Array(3*capacity);
 let tint=new Float32Array(4*capacity),indices=new Uint32Array(indexCapacity);
 let nv=0,ni=0;
 function grow(a){const b=new a.constructor(a.length*2);b.set(a);return b;}
 function vertex(x,y,z,nx,ny,nz,color,k){
  if(3*nv>=pos.length){pos=grow(pos);norm=grow(norm);tint=grow(tint);}
  const i=nv*3,j=nv*4;
  pos[i]=x;pos[i+1]=y;pos[i+2]=z;
  norm[i]=nx;norm[i+1]=ny;norm[i+2]=nz;
  tint[j]=k*color[0];tint[j+1]=k*color[1];tint[j+2]=k*color[2];tint[j+3]=1;
  return nv++;
 }
 function tri(a,b,c){
  if(ni+3>indices.length)indices=grow(indices);
  indices[ni++]=a;indices[ni++]=b;indices[ni++]=c;
 }
 function face(p,q,r,color,cuts){
  const dx=q[0]-p[0],dy=q[1]-p[1],dz=q[2]-p[2];
  const a=r[0]-p[0],b=r[1]-p[1],c=r[2]-p[2];
  const x=dy*c-dz*b,y=dz*a-dx*c,z=dx*b-dy*a;
  const length=Math.sqrt(x*x+y*y+z*z);
  if(length<1e-10)return;
  let points=[p,q,r];
  if(cuts)for(const edge of cuts){
   points=clip(points,edge);
   if(points.length<3)return;
  }
  const start=nv;
  for(const u of points)vertex(u[0],u[1],u[2],x/length,y/length,z/length,color,u[3]);
  for(let j=2;j<points.length;j++)tri(start,start+j-1,start+j);
 }
 function mount(root,label,surface,compact){
  if(!ni)return;
  // Dense patches can outgrow their estimate. Avoid retaining unused
  // capacity for both cameras or transferring it in a worker packet.
  const used=(a,n)=>compact&&n<a.length?a.slice(0,n):a.subarray(0,n);
  const geometry=new Geometry3D({dynamic:true,positions:used(pos,nv*3),normals:used(norm,nv*3),
   colors:used(tint,nv*4),indices:nv>65535?used(indices,ni):new Uint16Array(indices.subarray(0,ni)),
   interleave:false,quantizeNormals:false});
  const material=new Material3D({roughness:.89,vertexColors:true,extraBits:[surface]});
  const mesh=new Mesh3D({geometry,material,castShadow:true,receiveShadow:true});
  mesh.label=label;
  root.addChild(mesh);
 }
 return {vertex,tri,face,mount};
}

// Six triangular fans share their boundaries, even across neighbouring
// cells. The normals sample the same continuous field used by the roots.
function earth(cell,soil,cache,n){
 function sample(x,z){
  const k=Math.round(x*n/h)*4096+Math.round(z*n*2);
  if(cache.has(k))return cache.get(k);
  const height=soilHeight(x,z),dx=soilHeight(x-.031,z)-soilHeight(x+.031,z),dz=soilHeight(x,z-.031)-soilHeight(x,z+.031);
  const s=1/Math.sqrt(dx*dx+.062**2+dz*dz);
  const wet=clamp(.24+.32*Math.sin(x*2.43+z*2.8)+.22*Math.cos(4.5*z-.98*x)-height*3);
  const gain=(.83+.41*dice(k,137)-.42*wet)*(isPaved(x,z)?.57:1);
  const index=soil.vertex(x,height,z,dx*s,.062*s,dz*s,height>.025?humus:loam,gain);
  cache.set(k,index);
  return index;
 }
 for(let side=0;side<6;side++){
  const [a,b]=rim[side],[c,d]=rim[(side+1)%6];
  let prev;
  for(let j=0;j<=n;j++){
   const row=[];
   for(let i=0;i+j<=n;i++){
    const x=cell.x+(a*i+c*j)/n,z=cell.z+(b*i+d*j)/n;
    row.push(sample(x,z));
    if(j){
     soil.tri(prev[i],row[i],prev[i+1]);
     if(i)soil.tri(prev[i],row[i-1],row[i]);
    }
   }
   prev=row;
  }
 }
}

// A chipped crown, slanted bevel and nearly vertical heel for each
// fragment. Split stones sink independently along their broken edges.
function slab({x,z,radius,damage,seed,corners},tier){
 const rand=stream(seed),stone=pick(gneiss,rand);
 const gain=.73+.34*rand(),lift=.019+rand()*.021-.028*damage;
 // Fit each rigid fragment to its own bed. Respect the wheel tracks
 // across the face but let the high edge sink into the adjacent bank.
 const left=soilHeight(x-.2,z),right=soilHeight(x+.2,z);
 const back=soilHeight(x,z-.2),front=soilHeight(x,z+.2);
 const cx=.56*soilHeight(x,z)+.11*(left+right+back+front);
 const dx=(right-left)/.4+.12*(rand()-.5),dz=(front-back)/.4+.12*(rand()-.5);
 const n=corners.length;
 const surface=(a,b)=>{
  const bed=soilHeight(a,b),support=footing(a,b),wear=track(a,b,roadDistance(a,b));
  const grade=cx+(a-x)*dx+(b-z)*dz-bed;
  const slant=lift+.055*Math.tanh(grade*17)-.011*wear;
  const offset=(1-support)*Math.min(.025,slant)+support*slant;
  return bed+offset;
 };
 const centre=[x,surface(x,z)+.002,z,gain];
 const toe=[],shoulder=[],top=[],core=[];
 for(const [a,b] of corners){
  const u=a-x,v=b-z;
  const inset=Math.min(.27,(.006+.012*rand())/Math.max(.02,Math.sqrt(u*u+v*v)));
  const y=surface(a,b)-.001-.004*rand();
  const light=gain*(.72+.35*rand());
  toe.push([a,Math.min(y-.023,soilHeight(a,b)-.051),b,.077*gain]);
  // Keep the same outline, top and colour on every tier. Advance the
  // stream even for the two rings that the coarser meshes omit.
  const bevel=y-.008-.007*rand();
  if(tier!=='base')shoulder.push([a-.22*u*inset,bevel,b-.22*v*inset,light*.66]);
  // On the lightest mesh approximate the missing shoulder with one
  // slightly wider crown instead of opening a new gap between flags.
  const width=tier==='base'?inset*.32:inset;
  top.push([a-u*width,y,b-v*width,light]);
  if(tier!=='max'){rand();continue;}
  const px=x+u*.53,pz=z+v*.53;
  const mid=.47*centre[1]+.53*y;
  core.push([px,.66*mid+.34*surface(px,pz)+.002*rand(),pz,.55*light+.45*gain]);
 }
 return {x,z,radius,emit(face,cuts){
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   if(core.length){
    face(centre,core[j],core[i],stone,cuts);
    face(core[i],core[j],top[j],stone,cuts);
    face(core[i],top[j],top[i],stone,cuts);
   }else face(centre,top[j],top[i],stone,cuts);
   if(shoulder.length){
    face(shoulder[i],top[i],top[j],stone,cuts);
    face(shoulder[i],top[j],shoulder[j],stone,cuts);
   }
   const rim=shoulder.length?shoulder:top;
   face(toe[i],rim[i],rim[j],stone,cuts);
   face(toe[i],rim[j],toe[j],stone,cuts);
  }
 }};
}
function lay(cell,rock,face){
 const cuts=[];
 for(const [a,b] of sides){
  const d=a*(rock.x-cell.x)+b*(rock.z-cell.z)-h;
  if(d>=rock.radius)return;
  if(d> -rock.radius)cuts.push([a,b,a*cell.x+b*cell.z+h]);
 }
 rock.emit(face,cuts);
}

// Clusters of loose scree at the edge of the street, leaving the central
// strip mostly clear and keeping every chip inside its own floor polygon.
function scatter(cell,face,minRadius){
 const rand=stream(cell.seed^0x471a32b1);
 const broken=cell.kind!=='open';
 for(let i=0;i<(broken?35:27);i++){
  const cx=cell.x+(2*rand()-1)*h,cz=cell.z+2*rand()-1;
  const skirt=clamp((roadDistance(cx,cz)-.73)*.60);
  const rut=track(cx,cz,roadDistance(cx,cz));
  const n=1+Math.floor((2.2+5*skirt+4*rut+2*Number(broken))*rand());
  for(let k=0;k<n;k++){
   const x=cx+.25*(rand()-.5),z=cz+.25*(rand()-.5);
   const u=Math.abs(x-cell.x),v=Math.abs(z-cell.z);
   const margin=h-Math.max(u,.5*u+h*v);
   const r=Math.min(margin*.88,.005+rand()**4*(.031+.068*skirt));
   if(r<.005||!broken&&u*u+v*v<.17||isPaved(x,z))continue;
   // Keep the larger stones in exactly the same place for foot contact.
   // Omitted chips use four draws for the centre and four per rim point.
   if(r<minRadius){
    for(let i=0;i<4+4*5;i++)rand();
    continue;
   }
   const bed=soilHeight(x,z),color=pick(gravel,rand);
   const y=bed+r*(.37+.52*rand()),angle=rand()*6.283;
   const ring=[],crown=[],gain=.58+.6*rand();
   const top=[x,y,z,gain];
   for(let j=0;j<5;j++){
    const t=angle+1.256637*(j+.26*rand());
    const a=Math.cos(t)*r,b=Math.sin(t)*r*.83;
    const inset=.42+.39*rand();
    ring.push([x+a,bed-r*.41-.006,z+b,.18*gain]);
    crown.push([x+a*inset,y-r*.36*rand(),z+b*inset,gain*(.64+.4*rand())]);
   }
   for(let j=0;j<5;j++){
    const m=(j+1)%5;
    face(top,crown[m],crown[j],color);
    face(ring[j],crown[j],crown[m],color);
    face(ring[j],crown[m],ring[m],color);
   }
  }
 }
}
// Short, branching roots revealed where rain has cut through an old bank.
// The limbs follow a radius outside the standing area. Endpoints dip
// beneath the dirt so the exposed parts never end at a hard clip plane.
const bark=[0x4d3021,0x684933,0x503825,0x443425].map(tint);
function roots(cell,face){
 if(cell.kind!=='open'||roadDistance(cell.x,cell.z)<1.17)return;
 const rand=stream(cell.seed^0xa97481dc);
 const start=rand()*6.283;
 for(let i=0;i<8;i++){
  const a=start+i*2.4,x=cell.x+.7*Math.cos(a),z=cell.z+.7*Math.sin(a);
  if(soilHeight(x,z)<.06||isPaved(x,z))continue;
  const span=.88+.48*rand(),phase=rand()*6.283,col=pick(bark,rand);
  function limb(origin,arc,r0,r1,thickness,steps,join){
   let last;
   const sway=rand()*6.283;
   for(let j=0;j<=steps;j++){
    const t=j/steps,angle=origin+arc*t;
    const drift=(.049*Math.sin(t*7+phase)+.027*Math.sin(t*22+sway))*Math.sin(t*Math.PI);
    const radial=Math.max(.56,Math.min(.808,r0+(r1-r0)*t+drift));
    const c=Math.cos(angle),s=Math.sin(angle);
    const u=cell.x+c*radial,v=cell.z+s*radial;
    const r=thickness*(1-.82*t)*(.95+.14*Math.cos(t*23+phase));
    const end=Math.max(0,1-(join===undefined?Math.min(j,steps-j):steps-j)*.5);
    const y=j===0&&join!==undefined?join:soilHeight(u,v)-.11*r-.063*end+.41*r*Math.sin(t*18+sway);
    const ring=[];
    for(let k=0;k<7;k++){
     const q=k*2*Math.PI/7,b=Math.cos(q)*r,h=Math.sin(q);
     ring.push([u-c*b,y+h*r,v-s*b,.48+.41*h+.14*rand()]);
    }
    if(last)for(let k=0;k<7;k++){
     const m=(k+1)%7;
     face(last[k],ring[k],ring[m],col);
     face(last[k],ring[m],last[m],col);
    }
    if(steps>14&&(j===5||j===9||j===14))limb(angle,arc*.31,radial,j===9?.79:.562,r*.62,10,y);
    last=ring;
   }
  }
  limb(a-span*.5,span,.748,.662,.024+.018*rand(),22);
  return;
 }
}
// The clipping planes, support field and stone layout do not change.
// Only subdivide the ground and build detail appropriate to this view.
const detail={
 base:{rings:8,capacity:3000,minRadius:.021,soil:baseSoil,paving:basePaving},
 '3d':{rings:12,capacity:4250,minRadius:.011,soil:mediumSoil,paving:mediumPaving},
 max:{rings:16,capacity:6400,minRadius:.005,soil:maxSoil,paving:maxPaving}
};
export const floorPatch=cell=>Math.floor(cell.x/5)+3*Math.floor(cell.z/5);
export function maxGround(cells,tier='max',tiled=false){
 const root=new Container3D();
 const level=detail[tier],{rings,capacity}=level;
 const blocks=new Map(),patches=new Map();
 // Keep complete cells together. Adjacent patches sample identical seam
 // vertices in world space. Paving, chips and roots are already clipped
 // per cell, so partitioning does not cut or move any face.
 for(const cell of cells){
  const key=tiled?floorPatch(cell):0;
  if(!patches.has(key))patches.set(key,[]);
  patches.get(key).push(cell);
 }
 for(const patch of patches.values()){
  const n=patch.length,samples=new Map();
  const soil=batch(n*(1+3*rings*(rings+1)),n*18*rings*rings);
  for(const cell of patch)earth(cell,soil,samples,rings);
  soil.mount(root,'GAIA MAX · soil',level.soil,tiled);
 }
 for(const patch of patches.values()){
  const stone=batch(patch.length*capacity,patch.length*(capacity+400));
  for(const cell of patch){
   nearby(cell.x,cell.z,1,block=>{
    if(!blocks.has(block))blocks.set(block,slab(block,tier));
    lay(cell,blocks.get(block),stone.face);
   });
   scatter(cell,stone.face,level.minRadius);
   roots(cell,stone.face);
  }
  stone.mount(root,'GAIA MAX · paving',level.paving,tiled);
 }
 return root;
}
