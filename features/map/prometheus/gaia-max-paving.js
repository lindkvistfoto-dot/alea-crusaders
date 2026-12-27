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
// A pair of ruts, interrupted where the old paving survived. Rain has
// washed dirt into the deeper cuts along the route, not across the verge.
export function track(x,z,lane){
 const drift=.024*Math.sin(2.84*z+.35*x)+.016*Math.sin(6.41*z+x);
 const rut=smooth(1-Math.abs(lane-.69+drift)/.188);
 const wear=.32+.68*smooth(.52+.48*Math.sin(2.17*z+.71*x)+.42*Math.cos(4.1*x-1.6*z));
 return rut*wear;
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
 if(p.kind==='open')register(x,z,.78,'steps',p);
 else register(x,z,2.1,'banks',p);
 directions.forEach(([a,b],i)=>{
  if(village.cells.some(c=>c.q===q+a&&c.r===r+b))return;
  const [u,v]=rim[i],[m,n]=rim[(i+1)%6];
  register(x+(u+m)/2,z+(v+n)/2,1.19,'edges',{x:x+u,z:z+v,dx:m-u,dz:n-v});
 });
}

// The same compact support near a playable centre is applied to slabs.
// Outside this collar the ground is shaped in continuous map coordinates.
export function footing(x,z,bin=bins.get(index(x,z))){
 let foot=.6;
 if(bin)for(const p of bin.steps)foot=Math.min(foot,(x-p.x)**2+(z-p.z)**2);
 return smooth((foot-.043)/.46);
}
export function soilHeight(x,z){
 const bin=bins.get(index(x,z));
 if(!bin)return -.02;
 let border=.46,bank=0;
 for(const e of bin.edges){
  const u=x-e.x,v=z-e.z,t=clamp(u*e.dx+v*e.dz);
  border=Math.min(border,(u-t*e.dx)**2+(v-t*e.dz)**2);
 }
 for(const p of bin.banks){
  const d=(x-p.x)**2+(z-p.z)**2;
  bank=Math.max(bank,(1-d/4.41)*(p.kind==='ruin'?1:.54));
 }
 const lane=roadDistance(x,z),rut=track(x,z,lane);
 const broad=.56*Math.sin(1.33*x-.82*z)+.44*Math.cos(.82*x+1.71*z);
 const curl=.49*Math.sin(3.57*x+1.84*z+broad)+.32*Math.cos(4.78*z-1.6*x)+.19*Math.sin(8.9*x+6*z);
 const shoulder=smooth((lane-1.11+.42*curl)/.84);
 const ridge=.044*(1-smooth(lane/.62))-.055*rut;
 // Windblown soil rises over the ruined footings. Weave two shallower
 // runoff channels through the banks, away from the crown of the street.
 const ridgeLine=2.15+.38*Math.cos(1.8*z+x*.16)+.13*curl;
 const wash=smooth(1-Math.abs(lane-ridgeLine)/.38);
 const bankHeight=.206*smooth(bank)*(.93+.39*curl);
 const high=bankHeight+.054*broad+.045*curl+ridge+shoulder*(.031-.071*wash);
 const fine=.005*Math.sin(15*x+9*z)+.004*Math.cos(21*z-6*x)+.002*Math.sin(29*x-22*z);
 const lift=footing(x,z,bin)*high;
 const relief=lift>.14?.14+.106*Math.tanh((lift-.14)/.106):
  lift<-.044?-.044+.04*Math.tanh((lift+.044)/.04):lift;
 return -.02+smooth(border/.46)*(.006+fine*.44+relief);
}

// The courses drift and turn independently of the hex lattice. Broad
// flagstones are interspersed with narrow repairs and missing sections.
const sx=.51,sz=.325,angle=.355,C=Math.cos(angle),S=Math.sin(angle);
function site(i,j,row){
 // Row lengths alternate and the joints are staggered. A continuous
 // deformation lets the edges meander without breaking the courses.
 const u=(i+.42*(row&1)+.59*(dice(i+192,row-26)-.5)+.122*Math.sin(i*.68+row*.52))*sx;
 const v=(j+.52*(dice(127,j)-.5))*sz;
 return [C*u-S*v+.104*Math.sin(v*1.57)+.049*Math.sin(4.7*v+u*.88),
         S*u+C*v+.143*Math.sin(u*1.19+v*.72)+.041*Math.sin(3.27*u+v)];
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
 const ring=[site(i,j,j),site(i+1,j,j),site(i+1,j+1,j),site(i,j+1,j)];
 const x=(ring[0][0]+ring[2][0])/2,z=(ring[0][1]+ring[2][1])/2;
 const lane=roadDistance(x,z);
 const fault=.49*Math.sin(1.73*x+z*.8)+.31*Math.cos(2.12*z-x)+.20*Math.sin(4.97*x+2.01*z);
 const verge=smooth((lane-1.14+.24*Math.sin(z*1.3))/1.78);
 const trackLoss=.36*smooth(1-Math.abs(lane-.69)/.28)*smooth(.33+Math.sin(z*2.7+.3*x));
 const damage=clamp(.063+.78*verge+trackLoss+fault*.92);
 const rng=stream(dice(i+611,j-318)*4294967296);
 if(rng()<.014+.91*damage)return [];
 const pieces=[];
 function hew(poly){
  if(poly.length<3)return;
  let u=0,v=0;
  for(const p of poly){u+=p[0];v+=p[1];}
  u/=poly.length;v/=poly.length;
  const corners=[],f=.995-.084*damage-.019*rng();
  let radius=0;
  for(let k=0;k<poly.length;k++){
   const p=poly[k];
   for(const direction of [-1,1]){
    const q=poly[(k+direction+poly.length)%poly.length];
    const t=.032+(.18+.21*damage)*rng()**1.3;
    const inset=f*(.949+.051*rng());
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
   if(length<.0064||rng()<.09)continue;
   const notch=rng()>.69&&length>.024;
   const t=.32+.36*rng();
   function point(r,k){
    chipped.push([u+(a[0]-u+r*(b[0]-a[0]))*k,v+(a[1]-v+r*(b[1]-a[1]))*k]);
   }
   if(notch)point(t-.13,.988);
   point(t,notch?.7+.18*rng():.925+.08*rng());
   if(notch)point(t+.13,.994);
  }
  pieces.push({x:u,z:v,corners:chipped,radius:radius*1.015,damage,seed:rng()*4294967296});
 }
 if(rng()<.22+.33*damage){
  const a=Math.cos(rng()*3.14),b=Math.sqrt(1-a*a);
  hew(fragment(ring,x,z,a,b,-.002));
  if(rng()>.3*damage)hew(fragment(ring,x,z,-a,-b,-.002));
 }else hew(ring);
 return pieces;
}
export function nearby(x,z,reach,visit){
 const i0=(C*x+S*z)/sx,j0=(C*z-S*x)/sz;
 const di=(reach+.87)/sx,dj=(reach+.63)/sz;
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
