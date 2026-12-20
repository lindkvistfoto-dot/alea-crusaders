// Runtime format shared by the model baker, loader and WebGL binding.
// A rig adapter resolves joint IDs. This profile uses the existing 05 pose,
// not the joint order of a Blender armature or of another motion clip.
export const astrid77=Object.freeze({
  revision:77, format:0x324b5350, stride:32, joints:40,
  source:new URL('./astrid-77-detail.bin',import.meta.url),
  surfaces:Object.freeze(['base','hair','skin','eye','metal','leather','cloth','fur'])
});

export function decodeDetail(bytes,profile=astrid77){
  const h=new DataView(bytes);
  const nv=h.getUint32(8,true),ni=h.getUint32(12,true);
  const start=16+nv*profile.stride;
  if(h.getUint32(0,true)!==profile.format||h.getUint32(4,true)!==profile.revision||
    !nv||!ni||ni%3||nv>1000000||ni>6000000||start+ni*4!==bytes.byteLength)
    throw Error('Invalid PSK2');
  const vertices=new Uint8Array(bytes,16,start-16);
  const faces=new Uint32Array(bytes,start,ni);
  for(let i=0;i<vertices.length;i+=profile.stride){
    if(vertices[i+12]>=profile.joints||vertices[i+13]>=profile.joints||
       vertices[i+22]>=profile.surfaces.length)throw Error('Invalid binding');
  }
  for(const index of faces)if(index>=nv)throw Error('Invalid face');
  return {vertices,faces};
}

// Separate index ranges for hand-held gear and guard loadouts. Shared
// vertices and the index buffer stay on the GPU between animation samples.
export function duelParts({mesh,parts,faces}){
  const groups={hero:[],guard:[],shield:[],weapon:[]};
  const data=new Float32Array(parts.length*11);
  for(let i=0;i<parts.length;i++){
    const j=i*11,k=i*10;
    for(let o=0;o<10;o++)data[j+o]=mesh[k+o];
    data[j+10]=parts[i];
  }
  for(let i=0;i<faces.length;i+=3){
    const j=parts[faces[i]];
    const key=j===44?'shield':j===45?'weapon':j>=40&&j<58?'guard':
      j===28||j===31||j===34||j===37?'hero':null;
    if(key)groups[key].push(faces[i],faces[i+1],faces[i+2]);
  }
  const indices=new Uint16Array(faces.length),ranges={};
  let pos=0;
  for(const [name,list] of Object.entries(groups)){
    ranges[name]={offset:pos*2,count:list.length};
    indices.set(list,pos);pos+=list.length;
  }
  return {data,indices:indices.subarray(0,pos),ranges};
}

export function visibleParts({pass,armed,dual}){
  const parts=[];
  if(pass!=='guard')parts.push('hero');
  if(pass!=='hero'){
    parts.push('guard');
    if(!armed)parts.push('shield');
    if(armed||dual)parts.push('weapon');
  }
  return parts;
}
