// Use the matched Ammo.js glue and WASM already shipped in the locked three
// dependency. DiceBox's standalone wasm has a different, private binding ABI.
import script from '../../../../node_modules/three/examples/js/libs/ammo.wasm.js?url';
import wasm from '../../../../node_modules/three/examples/js/libs/ammo.wasm.wasm?url';
import {Vector3} from '@pixi/3d';

// Intersect triples of face planes to recover the convex die, ignoring
// engravings and bevels. Normalize to the same bounding circle as the mesh.
export function hull(faces){
  const normals=faces.map(f=>new Vector3(...f.normal));
  const points=[];
  for(const [i,a] of normals.entries())for(let j=i+1;j<normals.length;j++)
    for(let k=j+1;k<normals.length;k++){
      const b=normals[j],c=normals[k],p=b.clone().cross(c),det=a.dot(p);
      if(Math.abs(det)<1e-5)continue;
      p.add(c.clone().cross(a)).add(a.clone().cross(b)).multiplyScalar(1/det);
      if(normals.some(n=>n.dot(p)>1.0001)||points.some(v=>Math.hypot(v.x-p.x,v.y-p.y,v.z-p.z)<.0001))continue;
      points.push(p);
    }
  const scale=.97/Math.max(...points.map(p=>Math.hypot(p.x,p.y,p.z)));
  return points.map(p=>[p.x*scale,p.y*scale,p.z*scale]);
}

export function trayPhysics(){
  let worker,job,serial=0;
  const shapes=new Map();
  function cancel(){
    if(job){clearTimeout(job.timeout);job.resolve(null);job=null}
  }
  function dispose(){
    cancel();
    worker?.terminate();
    worker=null;
  }
  function prepare(){
    if(worker)return;
    try{
      worker=new Worker(new URL('./tray.worker.js',import.meta.url));
      worker.onerror=dispose;
      worker.onmessage=({data})=>{
        if(data.error){console.warn('Ammo',data.error);dispose();return}
        if(job&&data.id===job.id){
          clearTimeout(job.timeout);
          job.resolve(data.tracks);
          job=null;
        }
      };
      worker.postMessage({script:new URL(script,document.baseURI).href,wasm:new URL(wasm,document.baseURI).href});
    }catch(error){console.warn(error);dispose()}
  }
  function run(specs,places){
    prepare();
    if(!worker)return null;
    const bodies=specs.map(({faces,sides},i)=>{
      if(!shapes.has(sides))shapes.set(sides,hull(faces));
      const {x,y,r}=places[i];
      return {x,y,radius:r,sides,points:shapes.get(sides)};
    });
    return new Promise(resolve=>{
      job={resolve,id:++serial,timeout:setTimeout(dispose,950)};
      worker.postMessage({bodies,id:job.id});
    });
  }
  return {run,prepare,cancel,dispose};
}

// A percentile pair stays readable as one result. Preserve natural landings
// unless they would hide a neighbour or cross the lip of the bowl.
export function landing(specs,places,tracks){
  const parked=[];
  for(let i=0;i<places.length;){
    const count=specs[i].sides===100?2:1;
    const r=places[i].r,span=count===2?1.06*r:0;
    const j=tracks.length-(places.length-i)*7;
    let x=tracks[j],y=tracks[j+1];
    if(count===2){x=(x+tracks[j+7])/2;y=(y+tracks[j+8])/2}
    let found=false;
    for(let n=0;n<200;n++){
      const a=n*2.39996,dist=.32*r*Math.sqrt(n);
      const cx=x+Math.cos(a)*dist,cy=y+Math.sin(a)*dist;
      const pair=Array.from({length:count},(_,k)=>({x:cx+span*(2*k-1),y:cy,r}));
      if(pair.some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))+r>.99||parked.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<2.06*r)))continue;
      parked.push(...pair);
      found=true;
      break;
    }
    if(!found)return places;
    i+=count;
  }
  return parked;
}
