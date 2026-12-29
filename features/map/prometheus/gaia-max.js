import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {maxGround,soilHeight,roadDistance,isPaved,floorPatch} from './gaia-max-ground.js';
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
export function maxSection(cell,floor=true,terrain='max',objects='max'){
  if(cell.kind==='open')return;
  // The painted exploration map has no raised soil to support the roots.
  if(!floor)return maxRuins(cell,objects);
  const wall=combine(maxRuins(cell,objects),growth(cell,soilHeight,roadDistance,isPaved,terrain));
  const debris=wreckage(cell,soilHeight,objects);
  return debris?combine(wall,debris):wall;
}

export function maxSurface(cells,sections,terrain='max',reference158=false){
  const floor=maxGround(cells,terrain,terrain!=='base'&&!reference158);
  // The village is 15 radii across. Keep the low tier together, but let
  // a close-up skip entire patches of dense grass, including their shadows.
  // Each plant has a per-cell seed, so partitioning does not move a blade.
  const patches=new Map(),verge=new Container3D();
  for(const cell of cells)if(cell.kind==='open'){
    const key=terrain==='base'?0:floorPatch(cell);
    if(!patches.has(key))patches.set(key,[]);
    patches.get(key).push(cell);
  }
  for(const patch of patches.values()){
    combine(verge,openGrowth(patch,soilHeight,roadDistance,isPaved,terrain,patches.size));
  }
  contactShade(floor,sections,verge);
  return combine(floor,verge);
}

// Build every village mesh with dedicated buffers (dynamic: true),
// including bedrock and the cached lens below. Otherwise Pixi pools both
// villages by attribute layout, and either renderer using even one wall
// uploads the whole combined atlas. Vertex data stays immutable.
// Keep the shaded vertex arrays on the same board-scoped model as the
// actors. Each camera uploads and destroys its own Pixi resources. Store
// no renderers, transforms, lights, visibility state or material instances.
export function sharedTerrain(model,key,build,variant='max'){
  if(!model)return build();
  const cache=model.gaia??=new WeakMap();
  const saved=cache.get(key);
  // The secondary lens can use a different preset. Do not retain nine
  // full village meshes after a user tries every combination.
  if(saved?.variant!==variant){
    const root=build();
    const meshes=root.children.map(({geometry:g,label,material:m})=>({
      label,uvs:g.uvs,positions:g.positions,normals:g.normals,indices:g.indices,colors:g.attributes.aColor.buffer.data,
      roughness:m.roughness,metallic:m.metallic,extraBits:m.extraBits,culling:m.state.culling,phase:m.data.ruinPhase
    }));
    cache.set(key,{variant,meshes});
    return root;
  }
  const root=new Container3D();
  for(const {label,uvs,positions,normals,indices,colors,roughness,metallic,extraBits,culling,phase} of saved.meshes){
    const geometry=new Geometry3D({dynamic:true,uvs,positions,normals,indices,colors,interleave:false,quantizeNormals:false});
    const material=new Material3D({roughness,metallic,vertexColors:true,extraBits});
    material.state.culling=culling;
    if(phase!==undefined)material.data.ruinPhase=phase;
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:true,receiveShadow:true}));
    mesh.label=label;
  }
  return root;
}
