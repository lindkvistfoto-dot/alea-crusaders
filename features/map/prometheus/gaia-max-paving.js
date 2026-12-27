import {village,directions} from './gaia-layout.js';

export const h=Math.sqrt(3)/2;
export const rim=[[h,-.5],[h,.5],[0,1],[-h,.5],[-h,-.5],[0,-1]];
export const sides=[[1,0],[.5,h],[-.5,h],[-1,0],[-.5,-h],[.5,-h]];
export const clamp=t=>Math.max(0,Math.min(1,t));
function smooth(t){t=clamp(t);return t*t*(3-2*t);}
export function dice(x,z){
 let n=Math.imul(x,0x1f123bb5)^Math.imul(z,0x5f356495);
 n=Math.imul(n^(n>>>16),0x7feb352d);
 n=Math.imul(n^(n>>>15),0x846ca68b);
 return ((n^(n>>>16))>>>0)/4294967296;
}
export function stream(seed){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
export function roadDistance(x,z){
 return Math.abs(x-(9-5.5*smooth((z-3)/13)-.21*Math.sin(.98*z)));
}
const bins=new Map(),index=(x,z)=>Math.floor(x)*128+Math.floor(z);
function register(x,z,r,field,item){
 for(let u=Math.floor(x-r);u<=x+r;u++)for(let v=Math.floor(z-r);v<=z+r;v++){
  const key=index(u,v);
  if(!bins.has(key))bins.set(key,{banks:[],steps:[],edges:[]});
  bins.get(key)[field].push(item);
 }
}
for(const p of village.cells){
 const {x,z,q,r}=p;
 if(p.kind==='open')register(x,z,.83,'steps',p);
 else register(x,z,1.8,'banks',p);
 directions.forEach(([a,b],i)=>{
  if(village.cells.some(c=>c.q===q+a&&c.r===r+b))return;
  const [u,v]=rim[i],[m,n]=rim[(i+1)%6];
  register(x+(u+m)/2,z+(v+n)/2,.93,'edges',{x:x+u,z:z+v,dx:m-u,dz:n-v});
 });
}

// Continuous across all hex boundaries. Shoulders rise in broad irregular
// banks by the ruins, with shallow worn ruts and a firm bed at the feet.
export function soilHeight(x,z){
 const bin=bins.get(index(x,z));
 if(!bin)return -.02;
 let border=.16,foot=.66,bank=0;
 for(const e of bin.edges){
  const u=x-e.x,v=z-e.z,t=clamp(u*e.dx+v*e.dz);
  border=Math.min(border,(u-t*e.dx)**2+(v-t*e.dz)**2);
 }
 for(const p of bin.steps)foot=Math.min(foot,(x-p.x)**2+(z-p.z)**2);
 for(const p of bin.banks){
  const d=(x-p.x)**2+(z-p.z)**2;
  bank=Math.max(bank,(1-d/3.24)*(p.kind==='ruin'?1:.71));
 }
 const lane=roadDistance(x,z),rut=smooth(1-Math.abs(lane-.69)/.155);
 const curl=.5*Math.sin(3.57*x+1.84*z)+.27*Math.cos(4.78*z-1.6*x)+.23*Math.sin(8.9*x+6*z);
 const high=.124*smooth(bank)*(.87+.39*curl)+.022*Math.sin(1.7*x-.82*z)+.04*curl;
 const fine=.004*Math.sin(15*x+9*z)+.003*Math.cos(21*z-6*x)+.002*Math.sin(29*x-22*z);
 const lift=smooth((foot-.03)/.58)*(high-.025*rut);
 const relief=lift>.1?.1+.067*Math.tanh((lift-.1)/.067):
  lift<-.02?-.02+.036*Math.tanh((lift+.02)/.036):lift;
 return -.02+smooth(border/.16)*(.0043+fine*.46+relief);
}

// The courses drift and turn independently of the hex lattice. Broad
// flagstones are interspersed with narrow repairs and missing sections.
const sx=.414,sz=.283,angle=.207,C=Math.cos(angle),S=Math.sin(angle);
function site(i,j){
 const u=(i+.21*(j&1)+.58*(dice(i+192,j-26)-.5)+.19*Math.sin(i*.68+j*.52))*sx;
 const v=(j+.35*(dice(127,j)-.5)+.23*(dice(i+91,j+328)-.5))*sz;
 return [C*u-S*v+.132*Math.sin(v*1.41)+.034*Math.sin(4.7*v+u*.88),
         S*u+C*v+.106*Math.sin(u*1.08+v*.5)+.037*Math.sin(3.27*u+v)];
}
function fragment(points,x,z,a,b,d){
 let v=points.at(-1),f=(v[0]-x)*a+(v[1]-z)*b-d;
 const out=[];
 for(const point of points){
  const g=(point[0]-x)*a+(point[1]-z)*b-d;
  if((f>0)!==(g>0)){
   const t=f/(f-g);
   out.push([v[0]+t*(point[0]-v[0]),v[1]+t*(point[1]-v[1])]);
  }
  if(g<=0)out.push(point);
  f=g;v=point;
 }
 return out;
}
const pavement=new Map();
function make(i,j){
 const ring=[site(i,j),site(i+1,j),site(i+1,j+1),site(i,j+1)];
 const x=(ring[0][0]+ring[2][0])/2,z=(ring[0][1]+ring[2][1])/2;
 const lane=roadDistance(x,z);
 const fault=.45*Math.sin(1.73*x+z*.8)+.3*Math.cos(2.12*z-x)+.19*Math.sin(4.97*x+2.01*z);
 const damage=clamp(.05+.56*smooth((lane-.94)/2.37)+fault*.82);
 const rng=stream(dice(i+611,j-318)*4294967296);
 if(rng()<.04+.83*damage)return [];
 const pieces=[];
 function hew(poly){
  if(poly.length<3)return;
  let u=0,v=0;
  for(const p of poly){u+=p[0];v+=p[1];}
  u/=poly.length;v/=poly.length;
  const corners=[],f=.976-.122*damage-.036*rng();
  let radius=0;
  for(let k=0;k<poly.length;k++){
   const p=poly[k];
   for(const direction of [-1,1]){
    const q=poly[(k+direction+poly.length)%poly.length];
    const t=.079+.28*rng()**1.5;
    const inset=f*(.909+.091*rng());
    const dx=(p[0]-u+t*(q[0]-p[0]))*inset,dz=(p[1]-v+t*(q[1]-p[1]))*inset;
    corners.push([u+dx,v+dz]);
    radius=Math.max(radius,Math.sqrt(dx*dx+dz*dz));
   }
  }
  // Chips break up long dressed edges. Inset towards the centroid so
  // a weathered edge can never cross into the adjacent slab.
  const chipped=[];
  for(let k=0;k<corners.length;k++){
   const a=corners[k],b=corners[(k+1)%corners.length];
   chipped.push(a);
   const length=(a[0]-b[0])**2+(a[1]-b[1])**2;
   if(length<.012||rng()<.1)continue;
   const notch=rng()>.78&&length>.035;
   const t=.32+.36*rng();
   function point(r,k){
    chipped.push([u+(a[0]-u+r*(b[0]-a[0]))*k,v+(a[1]-v+r*(b[1]-a[1]))*k]);
   }
   if(notch)point(t-.13,.988);
   point(t,notch?.75+.15*rng():.92+.094*rng());
   if(notch)point(t+.13,.994);
  }
  pieces.push({x:u,z:v,corners:chipped,radius:radius*1.015,damage,seed:rng()*4294967296});
 }
 if(rng()<.19+.23*damage){
  const a=Math.cos(rng()*3.14),b=Math.sqrt(1-a*a);
  hew(fragment(ring,x,z,a,b,-.002));
  if(rng()>.3*damage)hew(fragment(ring,x,z,-a,-b,-.002));
 }else hew(ring);
 return pieces;
}
export function nearby(x,z,reach,visit){
 const i0=(C*x+S*z)/sx,j0=(C*z-S*x)/sz;
 const di=(reach+.61)/sx,dj=(reach+.49)/sz;
 for(let i=Math.floor(i0-di);i<=i0+di;i++)for(let j=Math.floor(j0-dj);j<=j0+dj;j++){
  const key=i*512+j;
  let blocks=pavement.get(key);
  if(!blocks){
   blocks=make(i,j);
   // Bound this world cache even when a test uses a different footprint.
   if(pavement.size>=6144)pavement.clear();
   pavement.set(key,blocks);
  }
  for(const b of blocks){
   if((x-b.x)**2+(z-b.z)**2>(b.radius+reach)**2)continue;
   if(visit(b))return true;
  }
 }
 return false;
}
export function isPaved(x,z){
 return nearby(x,z,0,({corners})=>{
  let inside=false;
  for(let i=0,n=corners.length,k=n-1;i<n;k=i++){
   const a=corners[i],b=corners[k];
   if((a[1]>z)!==(b[1]>z)&&x<a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]))inside=!inside;
  }
  return inside;
 });
}
