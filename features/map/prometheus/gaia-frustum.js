import {RenderPassBit} from '@pixi/3d';
import {environment} from './pixi-environment.js';

// GAIA's dedicated buffers use dynamic:true. Pixi writes radius -1 for
// these meshes, bypassing its usual sphere cull. Their vertices are fixed
// apart from grass sway, so we can test their boxes and cast shadows.
export function villagePlanes({cam,w,h,r,width,height,timeOfDay,principals},profile){
  const {s,c,tx,tz,mid,D,ortho,fov}=cam;
  if(!(w>0&&h>0&&width>0&&height>0&&r>0&&D>0&&c>.0001&&s>=0&&
       (ortho||fov>0&&fov<180)))return;
  const slope=ortho?0:Math.tan(fov*Math.PI/360);
  const half=ortho?width/(2*r):slope*(D+mid*s)*w/h;
  // Film can add a spot shadow when a spell is active on the board.
  const directional=principals||profile?.shadows==='high'||profile?.board151&&!profile.camera2;
  const sun=environment(timeOfDay).dir;
  const margin=.15+Math.max(width,height)/(128*r);
  function plane(across,down,depth,limit){
    const along=down*s+depth*c;
    const x=across*tz+along*tx,z=-across*tx+along*tz,y=depth*s-down*c;
    // Positive distance is beyond this side. A shadow cannot enter the
    // image if -sun carries its entire padded box still farther outside.
    const away=directional&&x*sun[0]+y*sun[1]+z*sun[2]<=0;
    const norm=Math.hypot(x,y,z);
    return {x,y,z,limit:limit-down*mid*c+.055*norm,pad:away?margin*norm:Infinity};
  }
  return [plane(1,0,slope*w/h,half),plane(-1,0,slope*w/h,half),
    plane(0,1,slope,half*h/w),plane(0,-1,slope,half*h/w)];
}

// Wall and alternate detail meshes share one local hex origin. Open grass
// is already in world coordinates. Record only passes we switch off, so
// restoring a chunk never enables a pass its material didn't supply.
export function villageMeshes(node,base){
  const chunks=[];
  function collect(child){
    if(child.geometry){
      if(!base||child.label==='GAIA MAX · undergrowth')chunks.push({mesh:child,removed:0});
    }else for(const item of child.children)collect(item);
  }
  collect(node);
  return chunks;
}

const {OPAQUE,SHADOW}=RenderPassBit;
export function villageVisibility(chunks,planes,x,z,scale){
  for(const chunk of chunks){
    const {mesh,removed}=chunk;
    let skip=0;
    if(planes){
      const {min,max}=mesh.geometry.bounds3D;
      for(const p of planes){
        // Use the innermost corner. The extra 0.055 covers wind motion.
        const d=p.x*(x+(p.x>0?min.x:max.x))+p.z*(z+(p.z>0?min.z:max.z))+
          p.y*scale*(p.y>0?min.y:max.y)-p.limit;
        if(d>0)skip=OPAQUE;
        if(d>p.pad){skip|=SHADOW;break;}
      }
    }
    skip&=removed|mesh.renderPassMask;
    if(skip===removed)continue;
    if((skip^removed)&OPAQUE)skip&OPAQUE?mesh.disablePass('opaque'):mesh.enablePass('opaque');
    if((skip^removed)&SHADOW)skip&SHADOW?mesh.disablePass('shadow'):mesh.enablePass('shadow');
    chunk.removed=skip;
  }
}
