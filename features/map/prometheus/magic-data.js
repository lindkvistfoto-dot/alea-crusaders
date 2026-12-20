// Static, versioned rig files. Never consult campaign storage for motion.
export async function unpack(url,signal){
  const res=await fetch(url,{signal});
  if(!res.ok||!res.body)throw Error('PROMETHEUS model');
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export function binary(bytes,magic){
  let at=0;
  function take(Type,n){
    const from=at;at+=n*Type.BYTES_PER_ELEMENT;
    if(!Number.isSafeInteger(n)||n<0||at>bytes.byteLength)throw Error('Invalid mesh');
    return from%Type.BYTES_PER_ELEMENT?new Type(bytes.slice(from,at)):new Type(bytes,from,n);
  }
  const [signature,length]=take(Uint32Array,2);
  if(signature!==magic)throw Error('Wrong rig');
  return {info:JSON.parse(new TextDecoder().decode(take(Uint8Array,length))),take};
}
export function surface(){
  const canvas=new OffscreenCanvas(1,1);
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:true,powerPreference:'low-power'});
  if(!gl)throw Error('No worker WebGL');
  return {gl,canvas};
}
export function program(gl,vertex,fragment){
  const p=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const sh=gl.createShader(type);
    gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p,sh);gl.deleteShader(sh);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  return p;
}
