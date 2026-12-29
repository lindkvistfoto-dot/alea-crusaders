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
  const planes=[];
  function plane(x,y,z,offset){
    // Positive distance is beyond this side. A shadow cannot enter the
    // image if -sun carries its entire padded box still farther outside.
    const dot=x*sun[0]+y*sun[1]+z*sun[2];
    // Measure the greatest inward motion per metre of vertical drop.
    // The old comparison keeps every inward caster. Retain the same
    // unbounded reach when a second, local shadow light is possible.
    const bounded=directional&&(dot<=0||(!profile?.reference158&&sun[1]>0));
    const norm=Math.hypot(x,y,z);
    planes.push({x,y,z,offset,dot,limit:offset+.055*norm,pad:bounded?margin*norm:Infinity,
      reach:bounded&&dot>0?dot/sun[1]:0});
  }
  function side(across,down,depth,limit){
    const along=down*s+depth*c;
    plane(across*tz+along*tx,depth*s-down*c,-across*tx+along*tz,limit-down*mid*c);
  }
  side(1,0,slope*w/h,half);side(-1,0,slope*w/h,half);
  side(0,1,slope,half*h/w);side(0,-1,slope,half*h/w);
  // An oblique patch can straddle two sides but miss their corner. A
  // positive combination still contains the entire frustum. Test just
  // planes aligned with the patch axes and tangent to the sun rays.
  if(!profile?.reference158)for(let i=0;i<2;i++)for(let j=2;j<4;j++){
    const a=planes[i],b=planes[j];
    function corner(u,v){
      if(u*v>=-1e-8)return;
      const m=Math.abs(v),n=Math.abs(u);
      plane(m*a.x+n*b.x,m*a.y+n*b.y,m*a.z+n*b.z,m*a.offset+n*b.offset);
    }
    corner(a.x,b.x);corner(a.z,b.z);
    if(directional)corner(a.dot,b.dot);
  }
  return planes;
}

// Wall and alternate detail meshes share one local hex origin. Open grass
// is already in world coordinates. Record only passes we switch off, so
// restoring a chunk never enables a pass its material didn't supply.
export function villageMeshes(node,base,profile){
  const chunks=[];
  function collect(child){
    if(child.geometry){
      if(!base||child.label==='GAIA MAX · undergrowth'||
         !profile?.reference158&&(child.label==='GAIA MAX · paving'||child.label==='GAIA MAX · soil')){
        chunks.push({mesh:child,removed:0});
      }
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
        if(!(d>0))continue;
        skip=OPAQUE;
        // Sweep the padded box down to the shadow volume's lower bound
        // (y=-1 in fitShadows, below the bedrock at -.71). No receiver
        // above that plane can see a shadow that still misses the view.
        if(d>p.pad+p.reach*Math.max(0,scale*max.y+1)){skip|=SHADOW;break;}
      }
    }
    skip&=removed|mesh.renderPassMask;
    if(skip===removed)continue;
    if((skip^removed)&OPAQUE)skip&OPAQUE?mesh.disablePass('opaque'):mesh.enablePass('opaque');
    if((skip^removed)&SHADOW)skip&SHADOW?mesh.disablePass('shadow'):mesh.enablePass('shadow');
    chunk.removed=skip;
  }
}
