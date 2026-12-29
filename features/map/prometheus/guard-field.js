import {Geometry3D} from '@pixi/3d';

// Distances in bind-space units. A rigid bone preserves these distances.
// Levels start at one, with zero reserved for the original mesh.
const limits=[.023,.0145,.009,.006,.004];

// A repeated rig needs only one set of indices, regardless of the cast
// size. No pose, equipment state or focus choice is shared between actors.
export function fieldRig(parts,signal,reference){
  let worker,started=false,ready=false;
  const bodies=parts.filter(p=>p.slot==='body');
  function stop(){
    signal?.removeEventListener('abort',stop);
    worker?.terminate();
    worker=null;
  }
  function prepare(){
    if(started||signal?.aborted)return;
    started=true;
    try{
      worker=new Worker(new URL('./actor-overview-worker.js',import.meta.url),{type:'module'});
      worker.onmessageerror=worker.onerror=stop;
      signal?.addEventListener('abort',stop,{once:true});
      let cursor=0;
      // Structured clone once per surface, never transfer or mutate the
      // live buffers. Build all levels in the worker from that same copy.
      function send({geometry:g}){
        const options=reference?{step:.009}:{limits,normals:g.normals};
        worker.postMessage({positions:g.positions,indices:g.indices,
          rigidJoints:g.attributes.aJoints.buffer.data,...options});
      }
      worker.onmessage=({data})=>{
        if(!worker||signal?.aborted)return stop();
        const part=bodies[cursor++],g=part.geometry;
        const levels=reference?[data]:data;
        if(!Array.isArray(levels)||levels.length!==(reference?1:limits.length))return stop();
        part.field=levels.map(indices=>indices&&new Geometry3D({attributes:g.attributes,indices,
          bounds3D:g.bounds3D,dynamic:true,extraBits:g.extraBits}));
        if(cursor===bodies.length){
          ready=true;
          stop();
        }else if(!reference){
          try{send(bodies[cursor]);}catch{stop();}
        }
      };
      // Keep at most one copy in flight and publish the body atomically.
      // A failure on a later surface leaves the full rig in place.
      if(reference)bodies.forEach(send);
      else send(bodies[0]);
    }catch{stop();}
  }
  function destroy(){
    stop();
    for(const part of bodies)for(const geometry of part.field||[]){
      if(!geometry)continue;
      const index=geometry.indexBuffer;
      geometry.destroy(false);
      index.destroy();
    }
  }
  return {prepare,destroy,get pending(){return !!worker;},get ready(){return ready;}};
}

// Keep actors on either side of a cut stable. The selected subject, an
// incoming attack or any close-up can always use the full rig this frame.
function protectedActor({cam,principals},p){
  return !cam||!p||cam.face||(cam.near||principals)&&!p.background||
    p.id===cam.focus||p.active||p.target||p.incoming||p.cue||p.hitZone||p.cameraZone;
}

// 158 reference thresholds, kept separate for paired measurements.
export function fieldLevel(rect,position,p,previous){
  if(protectedActor(rect,p))return false;
  const {cam,h}=rect;
  const depth=cam.D+(cam.mid-position.y)*cam.s-(position.x*cam.tx+position.z*cam.tz)*cam.c-2.6;
  const radius=(cam.ortho?cam.k:cam.F/depth)*h/cam.ch;
  return radius>0&&radius<=(previous?86:74);
}

export function guardLevel(rect,nearest,p,previous){
  if(protectedActor(rect,p)||rect.backdrop?.inspect||p.brace||p.windup)return 0;
  const {cam,w,h}=rect;
  // Include off-axis perspective at the viewport corner. A visible point
  // displaced by d projects by at most d * hypot(F, halfDiagonal) / zMin.
  // Both ends stay in the same posed section box, including during a walk.
  const scale=Math.max(w/cam.cw,h/cam.ch);
  const px=scale*(cam.ortho?cam.k:Math.hypot(cam.F,cam.cw/2,cam.ch/2)/nearest);
  if(!(px>0))return 0;
  // Leave the coarse level before a move could exceed a render pixel.
  // Enter it slightly later on the way out to prevent boundary chatter.
  for(let i=0;i<limits.length;i++){
    if(px*limits[i]<=(previous===i+1 ? .96 : .88))return i+1;
  }
  return 0;
}

// The 04 decoder guarantees one joint per vertex with weight 1. Enclose
// each rigid submesh in its own bind-space box once, including all gear.
export function jointBoxes({positions,joints}){
  const boxes=[];
  for(let i=0,j=0;i<positions.length;i+=3,j+=4){
    const joint=joints[j];
    const b=boxes[joint]??={k:16*joint,x:Infinity,y:Infinity,z:Infinity,X:-Infinity,Y:-Infinity,Z:-Infinity};
    const x=positions[i],y=positions[i+1],z=positions[i+2];
    b.x=Math.min(b.x,x);b.X=Math.max(b.X,x);
    b.y=Math.min(b.y,y);b.Y=Math.max(b.Y,y);
    b.z=Math.min(b.z,z);b.Z=Math.max(b.Z,z);
  }
  return boxes.filter(Boolean).map(({k,x,y,z,X,Y,Z})=>({k,x:(x+X)/2,y:(y+Y)/2,z:(z+Z)/2,
    a:(X-x)/2,b:(Y-y)/2,d:(Z-z)/2}));
}

// Bound the entire posed section before rejecting it. A triangle can span
// multiple joints, so independent disjoint tests per bone would be unsafe.
// This is an opaque pass decision only. Never remove an off-camera shadow.
export function outsideSection(boxes,m,node,rect,bound){
  const cam=rect.cam;
  if(!cam||!(cam.c>.0001&&rect.w>0&&rect.h>0&&rect.r>0&&cam.D>0))return false;
  const {tx,tz,c,s,D,mid,ortho}=cam;
  const {x,y,z}=node.position;
  let left=Infinity,top=Infinity,back=Infinity,right=-Infinity,bottom=-Infinity,front=-Infinity;
  for(const {k,x:X,y:Y,z:Z,a,b,d} of boxes){
    const u=m[k]*X+m[k+4]*Y+m[k+8]*Z+m[k+12];
    const v=m[k+1]*X+m[k+5]*Y+m[k+9]*Z+m[k+13];
    const w=m[k+2]*X+m[k+6]*Y+m[k+10]*Z+m[k+14];
    const du=a*Math.abs(m[k])+b*Math.abs(m[k+4])+d*Math.abs(m[k+8]);
    const dv=a*Math.abs(m[k+1])+b*Math.abs(m[k+5])+d*Math.abs(m[k+9]);
    const dw=a*Math.abs(m[k+2])+b*Math.abs(m[k+6])+d*Math.abs(m[k+10]);
    left=Math.min(left,u-du);right=Math.max(right,u+du);
    top=Math.min(top,v-dv);bottom=Math.max(bottom,v+dv);
    back=Math.min(back,w-dw);front=Math.max(front,w+dw);
  }
  // Rotation-invariant support in XZ, including mirrored hands and slopes.
  const radius=Math.hypot(Math.max(-left,right),Math.max(-back,front))+.025;
  const half=(bottom-top)/2+.025,dy=mid-y-(top+bottom)/2;
  const u=x*tz-z*tx,v=x*tx+z*tz,down=dy*c+v*s;
  const depth=D+dy*s-v*c,aspect=rect.w/rect.h;
  if(bound&&!ortho)bound.nearest=Math.min(bound.nearest,depth-radius*c-half*Math.abs(s));
  if(!ortho&&!(depth>radius*c+half*s&&cam.fov>0&&cam.fov<180))return false;
  const slope=ortho?0:Math.tan(cam.fov*Math.PI/360);
  const height=ortho?rect.width/(rect.r*aspect*2):slope*depth;
  if(!(height>0))return false;
  const side=slope*aspect;
  return Math.abs(u)>height*aspect+radius*Math.hypot(1,side*c)+half*side*s||
    down>height+radius*Math.abs(s+slope*c)+half*Math.abs(c-slope*s)||
    -down>height+radius*Math.abs(s-slope*c)+half*Math.abs(c+slope*s);
}
