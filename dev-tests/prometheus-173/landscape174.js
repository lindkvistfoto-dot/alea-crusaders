import {RenderPassBit} from '@pixi/3d';
import {environment} from '../../features/map/prometheus/pixi-environment.js';

// Only the public GAIA village is part of these lab trials. The footing
// sampler, room, actor graph, projection and interactive SVG are untouched.
const groups={groundOff:'ground',plantsOff:'plants',objectsOff:'objects',gaiaOff:'all'};
function layer(label){
  if(!/^(GAIA (MAX )?· |gaia\/)/.test(label))return;
  if(/(bedrock|earth|soil|paving)$/.test(label))return 'ground';
  if(/(ivy|grass|undergrowth)$/.test(label))return 'plants';
  return 'objects';
}

function collect(group){
  const meshes=[];
  // The K1 village is translation-only. Sum cell and floor origins in
  // map metres, excluding the moving camera offset on terrainGroup.
  function visit(node,x,y,z){
    x+=node.position.x;y+=node.position.y;z+=node.position.z;
    if(!node.geometry){
      for(const child of node.children)visit(child,x,y,z);
      return;
    }
    const kind=layer(node.label);
    if(kind)meshes.push({node,kind,x,y,z,visible:node.visible,cast:node.castShadow,
      opaque:node.renderPassMask&RenderPassBit.OPAQUE});
  }
  for(const node of group.children)visit(node,0,0,0);
  return meshes;
}

// Project along the actual sun onto y=0. The fixed 15 m village and its
// outer rim fit within [-4,20). Keep the highest intersection on each ray.
const size=1024,scale=size/24;
function stamp(depth,{node,x,y,z},dx,dz){
  const {indices,positions:p}=node.geometry;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const h=y+p[a+1],du=p[b+1]-p[a+1],dv=p[c+1]-p[a+1];
    const ax=(x+p[a]-h*dx+4)*scale,az=(z+p[a+2]-h*dz+4)*scale;
    const ux=(p[b]-p[a]-du*dx)*scale,uz=(p[b+2]-p[a+2]-du*dz)*scale;
    const vx=(p[c]-p[a]-dv*dx)*scale,vz=(p[c+2]-p[a+2]-dv*dz)*scale;
    const det=ux*vz-vx*uz;
    if(Math.abs(det)<.00001)continue;
    const left=Math.max(0,Math.ceil(ax+Math.min(0,ux,vx)));
    const right=Math.min(size-1,Math.floor(ax+Math.max(0,ux,vx)));
    const top=Math.max(0,Math.ceil(az+Math.min(0,uz,vz)));
    const bottom=Math.min(size-1,Math.floor(az+Math.max(0,uz,vz)));
    for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
      const u=((col-ax)*vz-(row-az)*vx)/det,v=((row-az)*ux-(col-ax)*uz)/det;
      if(u<0||v<0||u+v>1)continue;
      const k=row*size+col;
      depth[k]=Math.max(depth[k],h+u*du+v*dv);
    }
  }
}

function shade(depth,part,dx,dz){
  const {node,x,y,z}=part;
  const {positions:p,attributes}=node.geometry;
  const buffer=attributes.aColor.buffer;
  // A sibling renderer or the model cache may own the very same array.
  // Copy on the first occluded vertex. Never modify shared colours in place.
  const original=buffer.data;
  let colors,shaded=0;
  for(let i=0,j=0;i<p.length;i+=3,j+=4){
    const h=y+p[i+1];
    const u=Math.round((x+p[i]-h*dx+4)*scale),v=Math.round((z+p[i+2]-h*dz+4)*scale);
    if(u<1||v<1||u>=size-1||v>=size-1)continue;
    let hits=0;
    for(let r=v-1;r<=v+1;r++)for(let c=u-1;c<=u+1;c++){
      if(depth[r*size+c]>h+.045)hits++;
    }
    if(!hits)continue;
    colors??=original.slice();
    const gain=1-.45*hits/9;
    colors[j]*=gain;colors[j+1]*=gain;colors[j+2]*=gain;
    shaded++;
  }
  if(colors){
    part.tint={buffer,original,colors};
    buffer.data=colors;
  }
  return shaded;
}

function bake(fixed,[sx,sy,sz]){
  const start=performance.now(),dx=sx/sy,dz=sz/sy;
  const depth=new Float32Array(size*size).fill(-Infinity);
  // villageVisibility may already have culled a cast on the first frame.
  // Every GAIA MAX mesh in this fixed set normally casts, except bedrock.
  const casters=fixed.filter(m=>m.cast||m.node.label.startsWith('GAIA MAX · '));
  for(const m of casters)stamp(depth,m,dx,dz);
  let shadedVertices=0,colorBytes=0;
  for(const m of fixed)if(m.node.receiveShadow){
    shadedVertices+=shade(depth,m,dx,dz);
    colorBytes+=m.tint?.colors.byteLength??0;
  }
  return {size,staticCasters:casters.length,shadedVertices,colorBytes,bakeMs:performance.now()-start};
}

export function landscape174(variant){
  const baked=variant==='bakedSun',target=groups[variant];
  let previous,origin=[],direction,changed=[],closed=false;
  let report={variant,visualCandidate:baked,applied:false};
  function reset(){
    for(const {node,visible,cast,opaque,tint} of changed){
      if(node.destroyed)continue;
      if(node.castShadow!==cast)node.castShadow=cast;
      if(!baked){
        if(opaque)node.enablePass('opaque');
        node.visible=visible;
      }
      if(tint&&tint.buffer.data===tint.colors)tint.buffer.data=tint.original;
    }
    changed=[];origin=[];previous=direction=undefined;
  }
  function beforeRender(view,group,ready,rect){
    if(closed||!baked&&!target)return;
    const sun=baked&&environment(rect.timeOfDay).dir;
    if(group!==previous||sun!==direction||group&&(
      origin.length!==group.children.length||origin.some((node,i)=>node!==group.children[i]))){
      reset();
      previous=group;direction=sun;
      origin=group?.children.slice()??[];
      const meshes=group?collect(group):[];
      const layers={ground:0,plants:0,objects:0};
      const triangles={ground:0,plants:0,objects:0};
      for(const m of meshes){
        layers[m.kind]++;
        triangles[m.kind]+=m.node.geometry.indices.length/3;
      }
      report={variant,visualCandidate:baked,applied:false,layers,triangles};
      if(baked&&meshes.length){
        // Exclude the wind shader. Its blades and all actors still cast
        // and receive real-time shadows. This visual candidate also tints
        // fill and fire, and actors lack the static scenery's shadows.
        changed=meshes.filter(({node})=>!/(grass|undergrowth)$/.test(node.label));
        const details=bake(changed,sun);
        report={...report,...details,applied:details.shadedVertices>0};
      }else if(target){
        changed=meshes.filter(m=>target==='all'||target===m.kind);
        report={...report,hidden:changed.length,applied:!!changed.length};
      }
    }
    // The visibility and LOD passes can reopen a mesh on a camera change.
    // Suppress whole leaf nodes in C, including the sun and spot passes.
    if(!report.applied)return;
    for(const {node} of changed){
      if(node.castShadow)node.castShadow=false;
      if(!baked){
        if(node.renderPassMask&RenderPassBit.OPAQUE)node.disablePass('opaque');
        if(node.visible)node.visible=false;
      }
    }
  }
  return {beforeRender,stats:()=>report,destroy(){reset();closed=true;}};
}
