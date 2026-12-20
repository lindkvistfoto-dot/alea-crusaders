import {program,unpack} from './magic-data.js';

// PSK1: two joint-local positions (joint Z includes length), two indices,
// second weight, sRGB + metal, signed normal. No per-frame vertex uploads.
export function decodeSkin(bytes,revision,joints){
  const view=new DataView(bytes);
  const count=view.getUint32(8,true),length=view.getUint32(12,true);
  if(view.getUint32(0,true)!==0x314b5350||view.getUint32(4,true)!==revision||
    !count||count>65535||!length||length%3||16+22*count+2*length!==bytes.byteLength)
    throw Error('Invalid PSK1');
  const vertices=new Uint8Array(bytes,16,count*22),faces=new Uint16Array(bytes,16+count*22);
  for(let i=12;i<vertices.length;i+=22)
    if(vertices[i]>=joints||vertices[i+1]>=joints)throw Error('Invalid joint');
  if(faces.some(i=>i>=count))throw Error('Invalid face');
  return {vertices,faces};
}

const vertex=`#version 300 es
layout(location=0) in vec3 a;
layout(location=1) in vec3 b;
layout(location=2) in vec3 link;
layout(location=3) in vec4 color;
layout(location=4) in vec3 normal;
uniform mat4 bones[40];
uniform vec4 camera;
out vec4 material;
out vec3 N;
out float height;
void main(){
  mat4 A=bones[int(link.x)], B=bones[int(link.y)];
  float w=link.z/255.;
  vec3 p=mix(A*vec4(a/8192.,1.),B*vec4(b/8192.,1.),w).xyz;
  mat2 r=mat2(camera.xy,vec2(-camera.y,camera.x));
  p.xy=r*(p.xy*vec2(camera.z,1.));
  height=p.z;
  gl_Position=vec4((p.xy+vec2(0.,p.z*.17632698))*vec2(2.,-2.)/camera.w,-p.z*.25,1.);
  material=color;
  // Fine, model-space highlights for the baked blond strand clusters.
  if(color.a>0. && color.a<.1 && color.r>.6){
    float strand=sin((a.x+.16*a.y)*.038+sin(.007*a.y)*2.);
    material.rgb*=.85+.17*strand;
  }
  N=mix(mat3(A)*normal,mat3(B)*normal,w);
  N.xy=r*(N.xy*vec2(camera.z,1.));
}`;
const fragment=`#version 300 es
precision highp float;
in vec4 material;
in vec3 N;
in float height;
out vec4 pixel;
void main(){
  vec3 n=normalize(N+vec3(0.,0.,.0001));
  if(n.z<0.)n=-n;
  float key=max(0.,dot(n,vec3(-.496,.471,.73)));
  float edge=pow(max(0.,dot(n,vec3(.83,.42,.35))),4.);
  float shine=pow(max(0.,dot(n,vec3(-.274,.167,.947))),26.);
  vec3 rgb=material.rgb*(.37+key*vec3(.82,.76,.69))+
    shine*(.13+.48*material.a)+edge*vec3(.12,.17,.24);
  // One byte of linear elevation for the shared CPU weapon/foe depth test.
  pixel=vec4(rgb,clamp((height+1.)/4.,1./255.,1.));
}`;

export function gpuSkin(gl,skins,size){
  const shader=program(gl,vertex,fragment);
  gl.useProgram(shader);
  const bones=gl.getUniformLocation(shader,'bones[0]'),camera=gl.getUniformLocation(shader,'camera');
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  const layers=skins.map(({vertices,faces})=>{
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,faces,gl.STATIC_DRAW);
    function attrib(id,len,type,norm,offset){
      gl.enableVertexAttribArray(id);
      gl.vertexAttribPointer(id,len,type,norm,22,offset);
    }
    attrib(0,3,gl.SHORT,false,0);
    attrib(1,3,gl.SHORT,false,6);
    attrib(2,3,gl.UNSIGNED_BYTE,false,12);
    attrib(3,4,gl.UNSIGNED_BYTE,true,15);
    attrib(4,3,gl.BYTE,true,19);
    return {vao,count:faces.length};
  });
  const image=new Uint8Array(size*size*4);
  return (pose,level,n,c,s,side,span)=>{
    const layer=layers[level];
    gl.viewport(0,0,n,n);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(bones,false,pose,0,40*16);
    gl.uniform4f(camera,c,s,side,span);
    gl.bindVertexArray(layer.vao);
    gl.drawElements(gl.TRIANGLES,layer.count,gl.UNSIGNED_SHORT,0);
    gl.readPixels(0,0,n,n,gl.RGBA,gl.UNSIGNED_BYTE,image);
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Skin unavailable');
    return image;
  };
}

export async function astridSkin(size,signal){
  const canvas=new OffscreenCanvas(size,size);
  const gl=canvas.getContext('webgl2',{alpha:true,depth:true,antialias:false,premultipliedAlpha:false,failIfMajorPerformanceCaveat:true});
  if(!gl)throw Error('WebGL2 unavailable');
  const urls=[new URL('./astrid-77-0.bin',import.meta.url),new URL('./astrid-77-1.bin',import.meta.url)];
  if(size===560)urls.push(new URL('./astrid-77-2.bin',import.meta.url));
  try{
    const skins=await Promise.all(urls.map(async url=>decodeSkin(await unpack(url,signal),77,40)));
    signal?.throwIfAborted();
    if(gl.drawingBufferWidth<size||gl.drawingBufferHeight<size)throw Error('Small GPU buffer');
    return gpuSkin(gl,skins,size);
  }catch(error){
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw error;
  }
}
