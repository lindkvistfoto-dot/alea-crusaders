import {throughWalls,wallPassages} from './wall-passages.js';
import {blockers,isBlocked} from './kartakademin-geometry.js';

// The prepared encounter commit validates against private.adventure_check_path,
// not just the combat_hexes table. Use its axial origin, full-hex bounds and
// conservative coverage of each raster scan line; a free centre is not enough.
function floorCoverage(mask){
 const w=Number(mask?.width),h=Number(mask?.height),runs=mask?.runs;
 if(!Array.isArray(runs)||!runs.length)return null;
 if(!Number.isSafeInteger(w)||w<=0||!Number.isSafeInteger(h)||h<=0)throw Error('Kartans fria golvyta är ogiltig.');
 const sorted=runs.map(([start,size])=>[Number(start),Number(start)+Number(size)]).sort((a,b)=>a[0]-b[0]);
 const merged=[];
 for(const [a,b] of sorted){
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<=a||b>w*h)throw Error('Kartans fria golvyta är ogiltig.');
  const last=merged.at(-1);
  if(last&&a<=last[1])last[1]=Math.max(last[1],b);
  else merged.push([a,b]);
 }
 return {w,h,covers(start,end){
  let lo=0,hi=merged.length;
  while(lo<hi){const m=(lo+hi)>>1;if(merged[m][0]<=start)lo=m+1;else hi=m;}
  return lo>0&&merged[lo-1][1]>=end;
 }};
}
function segmentHits(a,b,c,d){
 const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
 if([0,1].some(axis=>Math.max(a[axis],b[axis])<Math.min(c[axis],d[axis])||
   Math.max(c[axis],d[axis])<Math.min(a[axis],b[axis])))return false;
 return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0;
}
function objectOutline(row,ppm){
 const d=row.object_definition,scale=Number(row.scale_factor),w=Number(d?.width_m)*scale*ppm/2,h=Number(d?.depth_m)*scale*ppm/2;
 const angle=Number(row.rotation)*Math.PI/180,x=Number(row.x),y=Number(row.y);
 if(!(w>0&&h>0&&[angle,x,y].every(Number.isFinite)))return null;
 const c=Math.cos(angle),s=Math.sin(angle);
 return {movement:true,closed:true,points:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[x+u*w*c-v*h*s,y+u*w*s+v*h*c])};
}
export function adventureCombatTerrain(map,config,objects=[]){
 const width=Number(map.width),height=Number(map.height);
 const ppm=Number(config?.pixelsPerMeter??map.pixels_per_meter??height/45);
 if(!(width>0&&height>0&&ppm>0))throw Error('Kartans skala saknas.');
 const pitch=1.5*ppm,hexWidth=Math.sqrt(3)*ppm;
 const world=(q,r)=>[hexWidth*(q+r/2),pitch*r];
 const active=objects.filter(row=>row.live===Boolean(map.objects_initialized_at));
 const passages=wallPassages(active,row=>row.object_definition);
 config=throughWalls(map,config,passages,'movement');
 const shapes=[...(config?.geometry||[]).filter(shape=>shape.movement===true),
  ...active.filter(row=>row.movement_blocking===true)
   .map(row=>objectOutline(row,ppm)).filter(Boolean)];
 const edges=blockers(shapes,'movement'),floor=floorCoverage(config?.freeSight);
 function hasFloor(a,b){
  if(!floor)return true;
  const dx=width/floor.w,dy=height/floor.h;
  for(let y=Math.floor(Math.min(a[1],b[1])/dy);y<=Math.floor(Math.max(a[1],b[1])/dy);y++){
   const t0=b[1]===a[1]?0:(y*dy-a[1])/(b[1]-a[1]);
   const t1=b[1]===a[1]?1:((y+1)*dy-a[1])/(b[1]-a[1]);
   const x0=a[0]+Math.max(0,Math.min(t0,t1))*(b[0]-a[0]);
   const x1=a[0]+Math.min(1,Math.max(t0,t1))*(b[0]-a[0]);
   const first=Math.floor(Math.min(x0,x1)/dx),last=Math.floor(Math.max(x0,x1)/dx);
   if(y<0||y>=floor.h||first<0||last>=floor.w||!floor.covers(y*floor.w+first,y*floor.w+last+1))return false;
  }
  return true;
 }
 function stand(q,r){
  const point=world(q,r),[x,y]=point;
  return x-hexWidth/2>=0&&x+hexWidth/2<=width&&y-ppm>=0&&y+ppm<=height&&
   !isBlocked(shapes,point,'movement')&&hasFloor(point,point);
 }
 function step(q,r,nextQ,nextR){
  if(!stand(nextQ,nextR))return false;
  const a=world(q,r),b=world(nextQ,nextR);
  return !edges.some(([c,d])=>segmentHits(a,b,c,d))&&hasFloor(a,b);
 }
 return {stand,step,passages};
}
