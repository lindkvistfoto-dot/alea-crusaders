import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {maxGround,soilHeight,roadDistance,isPaved} from './gaia-max-ground.js';
import {maxRuins} from './gaia-max-ruins.js';
import {growth,openGrowth} from './gaia-max-growth.js';
import {contactShade} from './gaia-max-contact.js';
import {wreckage} from './gaia-wreckage.js';

function combine(target,child){
  for(const mesh of [...child.children])target.addChild(mesh);
  child.destroy();
  return target;
}

// Local wall coordinates keep the ivy, roots and scrub on the same side
// of the cutaway. Never put a wall or a tall bush on an open cell.
export function maxSection(cell,floor=true){
  if(cell.kind==='open')return;
  // The painted exploration map has no raised soil to support the roots.
  if(!floor)return maxRuins(cell);
  const wall=combine(maxRuins(cell),growth(cell,soilHeight,roadDistance,isPaved));
  const debris=wreckage(cell,soilHeight);
  return debris?combine(wall,debris):wall;
}

export function maxSurface(cells,sections){
  const floor=maxGround(cells);
  const verge=openGrowth(cells,soilHeight,roadDistance,isPaved);
  contactShade(floor,sections,verge);
  return combine(floor,verge);
}

// Keep the shaded vertex arrays on the same board-scoped model as the
// actors. Each camera uploads and destroys its own Pixi resources. Store
// no renderers, transforms, lights, visibility state or material instances.
export function sharedTerrain(model,key,build){
  if(!model)return build();
  const cache=model.gaia??=new WeakMap();
  const saved=cache.get(key);
  if(!saved){
    const root=build();
    cache.set(key,root.children.map(({geometry:g,label,material:m})=>({
      label,uvs:g.uvs,positions:g.positions,normals:g.normals,indices:g.indices,colors:g.attributes.aColor.buffer.data,
      roughness:m.roughness,metallic:m.metallic,extraBits:m.extraBits,culling:m.state.culling,phase:m.data.ruinPhase
    })));
    return root;
  }
  const root=new Container3D();
  for(const {label,uvs,positions,normals,indices,colors,roughness,metallic,extraBits,culling,phase} of saved){
    const geometry=new Geometry3D({uvs,positions,normals,indices,colors,interleave:false,quantizeNormals:false});
    const material=new Material3D({roughness,metallic,vertexColors:true,extraBits});
    material.state.culling=culling;
    if(phase!==undefined)material.data.ruinPhase=phase;
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:true,receiveShadow:true}));
    mesh.label=label;
  }
  return root;
}
