import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {paving,soil} from './gaia-ground-material.js';

// A stone is laid once in the world. The hexagons are only a visibility
// mask. Clipping individual facets (not building a border along each hex)
// preserves relief, normals and colour when another hex comes into view.
const apothem=Math.sqrt(3)/2,bed=-.020,turn=2*Math.PI;
const rim=[[apothem,.5],[0,1],[-apothem,.5],[-apothem,-.5],[0,-1],[apothem,-.5]];
const sides=[[1,0],[.5,apothem],[-.5,apothem],[-1,0],[-.5,-apothem],[.5,-apothem]];
const tint=hex=>[16,8,0].map(shift=>((hex>>shift&255)/255)**2.2);
const slate=[0x887968,0x676463,0x8c8275,0x776a57,0x6a6660,0x5c5952,0x77746b,0x746e64].map(tint);
const flint=[0x91836d,0x827a6e,0x746c5d,0x696052,0x5e5951].map(tint);
const straw=[0x7d7e3f,0x647035,0x8d824b,0x596534,0x999052].map(tint);
const earth=tint(0x584634);

function hash(i,j){
 let n=Math.imul(i,0x1f123bb5)^Math.imul(j,0x5f356495);
 n=Math.imul(n^(n>>>16),0x7feb352d);
 n=Math.imul(n^(n>>>15),0x846ca68b);
 return (n^(n>>>16))>>>0;
}
function random(seed){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
const pick=(array,r)=>array[Math.floor(array.length*r())];
// The main street turns southwest between the two runs of ruins.
// Match the smoothstep in the material to settle the worn tracks.
function road(x,z){
 const t=Math.max(0,Math.min(1,(z-3)/13));
 return Math.abs(x-(9-5.5*t*t*(3-2*t)-.21*Math.sin(.98*z)));
}
const rut=(x,z)=>Math.max(0,1-Math.abs(road(x,z)-.69)/.12);

// Sutherland-Hodgman in X/Z. Preserve interpolated height at cut edges.
function clip(points,a,b,d){
 let v=points[points.length-1],prev=a*v[0]+b*v[2]-d;
 let out;
 for(let i=0;i<points.length;i++){
  const p=points[i],next=a*p[0]+b*p[2]-d;
  if(!out&&(next>0||prev>0))out=points.slice(0,i);
  if((prev>0)!==(next>0)){
   const t=prev/(prev-next);
   out.push([v[0]+(p[0]-v[0])*t,v[1]+(p[1]-v[1])*t,v[2]+(p[2]-v[2])*t]);
  }
  if(out&&next<=0)out.push(p);
  v=p;prev=next;
 }
 return out||points;
}

// Keep peak heap low while the two cameras are assembling their scenes.
// Estimates only affect allocations. More complex masks grow on demand.
function batch(capacity){
 let positions=new Float32Array(3*capacity),normals=new Float32Array(3*capacity);
 let colors=new Float32Array(4*capacity),indices=new Uint32Array(2*capacity);
 let vertices=0,count=0;
 function grow(data){
  const next=new data.constructor(data.length*2);
  next.set(data);
  return next;
 }
 function face(poly,color,gain,cuts,tip=1){
  const [p,q,r]=poly;
  const u=q[0]-p[0],v=q[1]-p[1],w=q[2]-p[2];
  const a=r[0]-p[0],b=r[1]-p[1],c=r[2]-p[2];
  const x=v*c-w*b,y=w*a-u*c,z=u*b-v*a;
  const n=Math.sqrt(x*x+y*y+z*z);
  if(n<1e-10)return;
  if(cuts)for(const edge of cuts){
   poly=clip(poly,...edge);
   if(poly.length<3)return;
  }
  const start=vertices;
  if(start+poly.length>positions.length/3){
   positions=grow(positions);normals=grow(normals);colors=grow(colors);
  }
  if(count+(poly.length-2)*3>indices.length)indices=grow(indices);
  for(let i=0;i<poly.length;i++){
   const point=poly[i],k=gain*(i===poly.length-1?tip:1);
   const j=vertices*3,l=vertices*4;
   positions[j]=point[0];positions[j+1]=point[1];positions[j+2]=point[2];
   normals[j]=x/n;normals[j+1]=y/n;normals[j+2]=z/n;
   colors[l]=color[0]*k;colors[l+1]=color[1]*k;colors[l+2]=color[2]*k;colors[l+3]=1;
   vertices++;
  }
  for(let i=2;i<poly.length;i++){
   indices[count++]=start;indices[count++]=start+i-1;indices[count++]=start+i;
  }
 }
 function mount(root,label,bit){
  if(!count)return;
  const geometry=new Geometry3D({positions:positions.subarray(0,vertices*3),normals:normals.subarray(0,vertices*3),
   colors:colors.subarray(0,vertices*4),indices:vertices>65535?indices.subarray(0,count):new Uint16Array(indices.subarray(0,count)),
   interleave:false,quantizeNormals:false});
  const material=new Material3D({roughness:.89,vertexColors:true,extraBits:bit?[bit]:[]});
  if(!bit)material.state.culling=false;
  const mesh=new Mesh3D({geometry,material,castShadow:false,receiveShadow:true});
  mesh.label=label;
  root.addChild(mesh);
 }
 return {face,mount};
}

// Staggered, jittered Voronoi courses. Work in brick units before turning
// and stretching the street, so no course follows a hex edge.
const width=.425,depth=.304,yaw=.133,C=Math.cos(yaw),S=Math.sin(yaw);
function site(i,j){
 const h=hash(i+719,j-123);
 return [i+(j&1)*.43+((h&65535)/65535-.5)*.57,
         j+((h>>>16)/65535-.5)*.54];
}
function block(i,j){
 const [u,v]=site(i,j),x=C*u*width-S*v*depth,z=S*u*width+C*v*depth;
 const rnd=random(hash(i-47,j+671));
 const traffic=road(x,z);
 const settlement=.37*Math.sin(x*1.94+z*.41)+.31*Math.sin(z*1.62-x*.65)+.24*Math.cos(x*3.1+z*2.7);
 const damage=Math.min(1,Math.max(0,.15+settlement+.23*Math.min(1,traffic/2)-.18*(traffic<1.38)));
 if(rnd()<damage*.86)return null;
 let ring=[[-2,0,-2],[2,0,-2],[2,0,2],[-2,0,2]];
 for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++){
  if(!a&&!b)continue;
  const [m,n]=site(i+a,j+b),dx=m-u,dz=n-v;
  ring=clip(ring,dx,dz,(dx*dx+dz*dz)*.5);
 }
 const inset=.975-rnd()*.058-damage*.16;
 const hue=pick(slate,rnd),gain=.75+.37*rnd();
 const level=-.0126-rnd()*.0022-damage*.0015;
 let radius=0;
 const outer=[],inner=[];
 function corner(p,q,k){
  const dx=(p[0]+(q[0]-p[0])*k)*width,dz=(p[2]+(q[2]-p[2])*k)*depth;
  const f=inset*(.963+.037*rnd());
  const a=f*(C*dx-S*dz),b=f*(S*dx+C*dz);
  const lip=.932-.055*rnd();
  const top=level-.00045-.0012*rnd()-.0011*rut(x+a,z+b);
  outer.push([x+a,bed-.0001,z+b]);
  inner.push([x+a*lip,top,z+b*lip]);
  radius=Math.max(radius,Math.sqrt(a*a+b*b));
 }
 for(let k=0;k<ring.length;k++){
  const p=ring[k],q=ring[(k+1)%ring.length],prev=ring[(k+ring.length-1)%ring.length];
  if(Math.abs(p[0]-q[0])+Math.abs(p[2]-q[2])<.038)continue;
  corner(p,prev,.06+.2*rnd());
  corner(p,q,.07+.22*rnd());
 }
 return {x,z,radius,outer,inner,level,hue,gain};
}

function lay({x,z,radius,outer,inner,level,hue,gain},cell,face){
 const cuts=[];
 for(const [a,b] of sides){
  const signed=a*(x-cell.x)+b*(z-cell.z)-apothem;
  if(signed>=radius)return;
  if(signed>-radius)cuts.push([a,b,a*cell.x+b*cell.z+apothem]);
 }
 const centre=[x,level-.001*rut(x,z),z];
 for(let i=0;i<outer.length;i++){
  const j=(i+1)%outer.length;
  face([centre,inner[j],inner[i]],hue,gain,cuts);
  face([outer[i],inner[i],inner[j]],hue,gain*.83,cuts);
  face([outer[i],inner[j],outer[j]],hue,gain*.77,cuts);
 }
 return true;
}

// Let plants grow in the joints and in bare soil, not through the stone.
function covers({x,z,radius,inner},px,pz){
 if((px-x)**2+(pz-z)**2>radius*radius)return false;
 let hit=false;
 for(let i=0,j=inner.length-1;i<inner.length;j=i++){
  const a=inner[i],b=inner[j];
  if((a[2]>pz)!==(b[2]>pz)&&px<a[0]+(b[0]-a[0])*(pz-a[2])/(b[2]-a[2]))hit=!hit;
 }
 return hit;
}

function scatter(cell,blocks,pebbles,blades){
 const rnd=random((cell.seed|0)^hash(cell.q,cell.r));
 const rubble=cell.kind==='rubble'||cell.kind==='ruin',overgrown=cell.kind==='difficult';
 const count=rubble?30:overgrown?21:10;
 for(let t=0;t<count;t++){
  const x=cell.x+(rnd()*2-1)*apothem,z=cell.z+rnd()*2-1;
  const margin=apothem-Math.max(Math.abs(x-cell.x),Math.abs(x-cell.x)*.5+Math.abs(z-cell.z)*apothem);
  if(margin<.02)continue;
  const radius=Math.min(.91*margin,(.012+rnd()**2*.031)*(rubble?1.62:1));
  const top=[x,bed+.005+radius*(.37+rnd()*.28),z];
  const tint=pick(flint,rnd),corners=[];
  for(let k=0;k<6;k++){
   const phi=(k+.24*rnd())*turn/6;
   corners.push([x+radius*Math.cos(phi),bed-.001,z+radius*Math.sin(phi)*.81]);
  }
  for(let k=0;k<6;k++)pebbles([top,corners[(k+1)%6],corners[k]],tint,.65+.34*rnd());
  if(margin<.105||rut(x,z)>.1||rnd()>(overgrown?.96:rubble?.64:road(x,z)>1.4?.69:.20))continue;
  if(blocks.some(p=>covers(p,x,z)))continue;
  const base=pick(straw,rnd),size=(.036+.064*rnd())*(overgrown?1.7:1);
  for(let j=0;j<10;j++){
   const angle=rnd()*turn,dx=Math.cos(angle),dz=Math.sin(angle);
   const reach=.01+rnd()*.022,rx=x+reach*dx,rz=z+reach*dz;
   const h=size*(.35+.65*rnd()),w=.002+rnd()*.004;
   const bend=.008+.047*rnd(),k=.36+.23*rnd();
   const left=[rx+w*dz,bed,rz-w*dx],right=[rx-w*dz,bed,rz+w*dx];
   const mid=[rx+dx*bend*.26,bed+h*.67,rz+dz*bend*.26];
   const tip=[rx+dx*bend,bed+h,rz+dz*bend];
   const a=[mid[0]+w*dz*.53,mid[1],mid[2]-w*dx*.53];
   const b=[mid[0]-w*dz*.53,mid[1],mid[2]+w*dx*.53];
   blades([left,right,b,a],base,k,null,1.3);
   blades([a,b,tip],base,k*1.38,null,1.75);
  }
 }
}

export function ground(cells){
 const root=new Container3D(),n=cells.length;
 const mud=batch(6*n),stone=batch(2240*n),grass=batch(210*n);
 const cache=new Map();
 for(const cell of cells){
  const {x,z}=cell;
  const blocks=[];
  const surface=rim.map(([a,b])=>[x+a,bed,z+b]);
  mud.face(surface.reverse(),earth,1);
  const u=(C*x+S*z)/width,v=(-S*x+C*z)/depth;
  for(let i=Math.floor(u)-4;i<=Math.ceil(u)+4;i++){
   for(let j=Math.floor(v)-5;j<=Math.ceil(v)+5;j++){
    const key=i+','+j;
    if(!cache.has(key))cache.set(key,block(i,j));
    const patch=cache.get(key);
    if(patch&&lay(patch,cell,stone.face))blocks.push(patch);
   }
  }
  scatter(cell,blocks,stone.face,grass.face);
 }
 mud.mount(root,'GAIA · earth',soil);
 stone.mount(root,'GAIA · paving',paving);
 grass.mount(root,'GAIA · grass');
 return root;
}
