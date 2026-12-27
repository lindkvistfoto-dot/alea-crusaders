import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {maxPaving,maxSoil} from './gaia-max-material.js';
import {h,rim,sides,nearby,clamp,dice,stream,soilHeight,roadDistance,isPaved} from './gaia-max-paving.js';

export {soilHeight,roadDistance,isPaved};
const tint=hex=>[16,8,0].map(shift=>((hex>>shift&255)/255)**2.2);
const gneiss=[0x747470,0x535756,0x89857a,0x6c645b,0x666762,0x7d817c,0x636468,0x736e65,0x948578,0x636968].map(tint);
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
 function mount(root,label,surface){
  if(!ni)return;
  const geometry=new Geometry3D({positions:pos.subarray(0,nv*3),normals:norm.subarray(0,nv*3),
   colors:tint.subarray(0,nv*4),indices:nv>65535?indices.subarray(0,ni):new Uint16Array(indices.subarray(0,ni)),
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
function earth(cell,soil,cache){
 const n=10;
 function sample(x,z){
  const k=Math.round(x*n/h)*4096+Math.round(z*n*2);
  if(cache.has(k))return cache.get(k);
  const height=soilHeight(x,z),dx=soilHeight(x-.04,z)-soilHeight(x+.04,z),dz=soilHeight(x,z-.04)-soilHeight(x,z+.04);
  const s=1/Math.sqrt(dx*dx+.0064+dz*dz);
  const wet=clamp(.24+.32*Math.sin(x*2.43+z*2.8)+.22*Math.cos(4.5*z-.98*x)-height*3);
  const gain=(.82+.38*dice(k,137)-.44*wet)*(isPaved(x,z)?.49:1);
  const index=soil.vertex(x,height,z,dx*s,.08*s,dz*s,height>.025?humus:loam,gain);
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
function slab({x,z,radius,damage,seed,corners}){
 const rand=stream(seed),stone=pick(gneiss,rand);
 const gain=.66+.54*rand(),cx=soilHeight(x,z),lift=.016+rand()*.015-.009*damage;
 const tx=.082*(rand()-.5),tz=.094*(rand()-.5),n=corners.length;
 const centre=[x,cx+lift+.002,z,gain];
 const toe=[],shoulder=[],top=[];
 for(const [a,b] of corners){
  const u=a-x,v=b-z;
  const inset=Math.min(.27,(.006+.012*rand())/Math.max(.02,Math.sqrt(u*u+v*v)));
  const bed=soilHeight(a,b);
  const tilt=u*tx+v*tz;
  const y=cx*.19+bed*.81+lift+tilt-.001-.004*rand();
  const light=gain*(.72+.35*rand());
  toe.push([a,bed-.018,b,.077*gain]);
  shoulder.push([a-.22*u*inset,y-.008-.007*rand(),b-.22*v*inset,light*.66]);
  top.push([a-u*inset,y,b-v*inset,light]);
 }
 return {x,z,radius,emit(face,cuts){
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   face(centre,top[j],top[i],stone,cuts);
   face(shoulder[i],top[i],top[j],stone,cuts);
   face(shoulder[i],top[j],shoulder[j],stone,cuts);
   face(toe[i],shoulder[i],shoulder[j],stone,cuts);
   face(toe[i],shoulder[j],toe[j],stone,cuts);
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
function scatter(cell,face){
 const rand=stream(cell.seed^0x471a32b1);
 const broken=cell.kind!=='open';
 for(let i=0;i<(broken?29:19);i++){
  const cx=cell.x+(2*rand()-1)*h,cz=cell.z+2*rand()-1;
  const skirt=clamp((roadDistance(cx,cz)-.73)*.60);
  const n=1+Math.floor((1.1+4*skirt+2*Number(broken))*rand());
  for(let k=0;k<n;k++){
   const x=cx+.25*(rand()-.5),z=cz+.25*(rand()-.5);
   const u=Math.abs(x-cell.x),v=Math.abs(z-cell.z);
   const margin=h-Math.max(u,.5*u+h*v);
   const r=Math.min(margin*.88,.007+rand()**3*(.025+.055*skirt));
   if(r<.006||!broken&&u*u+v*v<.20||isPaved(x,z)&&rand()>.09)continue;
   const bed=soilHeight(x,z),color=pick(gravel,rand);
   const y=bed+r*(.37+.52*rand()),angle=rand()*6.283;
   const ring=[],crown=[],gain=.58+.6*rand();
   const top=[x,y,z,gain];
   for(let j=0;j<5;j++){
    const t=angle+1.256637*(j+.26*rand());
    const a=Math.cos(t)*r,b=Math.sin(t)*r*.83;
    const inset=.42+.39*rand();
    ring.push([x+a,bed-r*.18,z+b,.18*gain]);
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
export function maxGround(cells){
 const root=new Container3D(),n=cells.length;
 // Ten rings of soil triangles per hex. The estimate for paving keeps
 // two cameras from each holding a half-empty, doubled vertex buffer.
 const soil=batch(n*331,n*1800),stone=batch(n*4800,n*5000);
 const samples=new Map(),blocks=new Map();
 for(const cell of cells){
  earth(cell,soil,samples);
  nearby(cell.x,cell.z,1,block=>{
   if(!blocks.has(block))blocks.set(block,slab(block));
   lay(cell,blocks.get(block),stone.face);
  });
  scatter(cell,stone.face);
 }
 soil.mount(root,'GAIA MAX · soil',maxSoil);
 stone.mount(root,'GAIA MAX · paving',maxPaving);
 return root;
}
