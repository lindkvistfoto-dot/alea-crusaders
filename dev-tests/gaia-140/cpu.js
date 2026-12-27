// DEV only. The same geometry as the village, without a renderer or a
// graphics context. Keep the immutable buffers across camera changes.
import {village} from '../../features/map/prometheus/gaia-layout.js';
import {maxSurface,maxSection} from '../../features/map/prometheus/gaia-max.js';
import {ground} from '../../features/map/prometheus/gaia-ground.js';
import {bedrock} from '../../features/map/prometheus/gaia-bedrock.js';
import {ruins} from '../../features/map/prometheus/gaia-ruins.js';
import {environment} from '../../features/map/prometheus/pixi-environment.js';

function geometry(max,terrain,objects){
  const parts=[];
  function take(root,x=0,z=0){
    for(const mesh of root.children){
      const {attributes,indices}=mesh.geometry;
      const p=attributes.aPosition.buffer.data;
      parts.push({x,z,p,indices,n:attributes.aNormal.buffer.data,c:attributes.aColor.buffer.data,
        projected:new Float32Array(p.length),lit:new Uint8ClampedArray(p.length),
        earth:mesh.label==='GAIA · earth'||mesh.label==='GAIA MAX · soil',shadow:mesh.castShadow,twoSided:mesh.material.state.culling===false});
    }
    root.destroy({children:true,geometry:true,material:true});
  }
  const sections=village.cells.filter(c=>c.kind!=='open').map(cell=>({cell,node:max?maxSection(cell,true,terrain,objects):ruins(cell)}));
  take(max?maxSurface(village.cells,sections,terrain):ground(village.cells));
  take(bedrock(village.cells));
  for(const {cell,node} of sections)take(node,cell.x,cell.z);
  return parts;
}

// Sample the centre of each pixel. Depth is reciprocal distance in
// perspective and signed camera depth in parallel projection.
function raster({projected:p,indices,lit,twoSided,earth,p:world},w,h,depth,pixels){
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1];
    const ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay,area=ux*vy-uy*vx;
    if(area>=0&&!twoSided||Math.abs(area)<1e-6)continue;
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)));
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)));
    if(x1<x0||y1<y0)continue;
    const du=vy/area,dv=-uy/area,az=p[a+2],dzb=p[b+2]-az,dzc=p[c+2]-az;
    for(let y=y0;y<=y1;y++){
      let u=(x0-ax)*du-(y-ay)*vx/area,v=(x0-ax)*dv+(y-ay)*ux/area;
      let j=y*w+x0;
      for(let x=x0;x<=x1;x++,j++,u+=du,v+=dv){
        if(u<-.000001||v<-.000001||u+v>1.000001)continue;
        const z=az+u*dzb+v*dzc;
        if(z<=depth[j])continue;
        depth[j]=z;
        if(!pixels)continue;
        const k=4*j,t=1-u-v;
        pixels[k]=lit[a]*t+lit[b]*u+lit[c]*v;
        pixels[k+1]=lit[a+1]*t+lit[b+1]*u+lit[c+1]*v;
        pixels[k+2]=lit[a+2]*t+lit[b+2]*u+lit[c+2]*v;
        if(earth){
          const X=world[a]*t+world[b]*u+world[c]*v;
          const Z=world[a+2]*t+world[b+2]*u+world[c+2]*v;
          const grit=((Math.imul(X*173|0,53491)^Math.imul(Z*173|0,31061))&255)/255-.5;
          const flake=Math.sin(X*24+Z*11)*Math.cos(Z*18-X*7);
          const moss=Math.min(1,Math.max(0,Math.sin(X*4+Z*3)+Math.cos(Z*6-X*2)+flake+grit-1.29));
          const gain=1+.22*grit+.077*flake;
          pixels[k]*=gain-.16*moss;
          pixels[k+1]*=gain+.32*moss;
          pixels[k+2]*=gain+.11*moss;
        }
        pixels[k+3]=255;
      }
    }
  }
}

function project(part,cam,w,h){
  const {p,projected}=part;
  const {D,mid,s,c,tx,tz,ortho,k,F,cw,ch}=cam;
  const dx=part.x-cam.cx/cam.r,dz=part.z-cam.cy/cam.r;
  const sx=w/cw,sy=h/ch;
  for(let i=0;i<p.length;i+=3){
    const x=p[i]+dx,z=p[i+2]+dz,y=p[i+1]-mid,v=x*tx+z*tz;
    const d=y*s+v*c,scale=ortho?k:F/Math.max(.01,D-d);
    projected[i]=(w-1)*.5+(x*tz-z*tx)*scale*sx;
    projected[i+1]=(h-1)*.5+(v*s-y*c)*scale*sy;
    projected[i+2]=ortho?d:scale;
  }
}

// A fixed light-space height map also serves every orbit and zoom.
const size=384,step=22;
function bake(parts,phase,lamps){
  const [dx,dy,dz]=phase.dir,length=Math.hypot(dx,dy,dz);
  const sx=dx/dy,sz=dz/dy;
  const shade=new Float32Array(size*size);
  for(const mesh of parts){
    if(!mesh.shadow)continue;
    const {p,projected:q}=mesh;
    for(let i=0;i<p.length;i+=3){
      q[i]=(p[i]+mesh.x-p[i+1]*sx+1)*step;
      q[i+1]=(p[i+2]+mesh.z-p[i+1]*sz+1)*step;
      q[i+2]=p[i+1];
    }
    raster(mesh,size,size,shade,null);
  }
  const sun=[16,8,0].map(shift=>((phase.sun>>shift)&255)/255);
  const [r,g,b]=phase.rgb;
  for(const mesh of parts){
    const {p,n,c,lit}=mesh;
    for(let i=0,j=0;i<p.length;i+=3,j+=4){
      const x=p[i]+mesh.x,y=p[i+1],z=p[i+2]+mesh.z;
      const nx=n[i],ny=n[i+1],nz=n[i+2];
      const k=Math.round((x-y*sx+1)*step)+size*Math.round((z-y*sz+1)*step);
      const above=y+.064;
      const shadow=(shade[k]>above)+(shade[k-1]>above)+(shade[k+1]>above)+
        (shade[k-size]>above)+(shade[k+size]>above);
      const ambient=(.41+.24*ny)*phase.fill*1.35;
      const key=Math.max(0,nx*dx+ny*dy+nz*dz)*phase.strength*.235/length*(1-.171*shadow);
      let fire=0;
      for(let l=0;l<lamps.length;l++){
        const lamp=lamps[l],a=lamp.x-x,h=lamp.h-y,d=lamp.y-z;
        const dd=a*a+h*h+d*d+.21,falloff=1-dd/(lamp.range*lamp.range);
        if(falloff>0)fire+=lamp.power*falloff*falloff*(.12+Math.max(0,a*nx+h*ny+d*nz)/Math.sqrt(dd))/dd;
      }
      const grain=.954+.093*((Math.imul((x*5977)|0,314159)^Math.imul((z*3931)|0,5311))&255)/255;
      const gain=268*grain;
      lit[i]=gain*Math.sqrt(c[j]*((ambient*.91+key*sun[0])*r*r+fire*1.46));
      lit[i+1]=gain*Math.sqrt(c[j+1]*((ambient+key*sun[1])*g*g+fire*.39));
      lit[i+2]=gain*Math.sqrt(c[j+2]*((ambient*1.18+key*sun[2])*b*b+fire*.085));
    }
  }
}

export function softwareVillage(max=false,{terrainTier,objectTier}={}){
  const parts=geometry(max,terrainTier,objectTier);
  let image,depth,lastPhase,lastLamps;
  function draw(ctx,rect){
    const {width:w,height:h}=ctx.canvas;
    if(!parts.length||!w||!h)return;
    const phase=environment(rect.timeOfDay),lamps=rect.room.lamps;
    if(phase!==lastPhase||lamps.length!==lastLamps){
      bake(parts,phase,lamps);
      lastPhase=phase;lastLamps=lamps.length;
    }
    if(!image||w!==image.width||h!==image.height){
      image=ctx.createImageData(w,h);
      depth=new Float32Array(w*h);
    }else image.data.fill(0);
    depth.fill(-Infinity);
    for(const part of parts){
      project(part,rect.cam,w,h);
      raster(part,w,h,depth,image.data);
    }
    ctx.putImageData(image,0,0);
  }
  return {draw,destroy(){parts.length=0;image=depth=null;}};
}
