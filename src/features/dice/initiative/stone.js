import {Quaternion,Vector3,glbToGltf,getBuffer,getBufferAsFloat32} from '@pixi/3d';

// Only this packed, untextured, identity-transform die is loaded here.
// The three primitive groups interlock in one local coordinate system.
export function readStone(data){
  const {json,buffers}=glbToGltf(data);
  return json.meshes.flatMap(mesh=>mesh.primitives.map(({attributes,indices,material})=>({
    name:json.materials[material].name,
    geometry:{
      positions:getBufferAsFloat32(json,buffers,attributes.POSITION),
      normals:getBufferAsFloat32(json,buffers,attributes.NORMAL),
      indices:getBuffer(json,buffers,indices)
    }
  })));
}

const front=new Vector3(0,0,1);
export function facePose({normal,up}){
  const q=new Quaternion().setFromUnitVectors(new Vector3(...normal).normalize(),front);
  const tilt=new Vector3(...up).applyQuaternion(q);
  const align=new Quaternion().setFromAxisAngle(front,Math.atan2(tilt.x,tilt.y)-.125);
  return q.premultiply(align).premultiply(new Quaternion().setFromEuler({x:-.229,y:.045,z:0})).normalize();
}
