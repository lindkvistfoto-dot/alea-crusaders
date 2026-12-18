import {program} from './magic-data.js';

const vertex=`#version 300 es
out vec2 uv;
void main(){
 vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 uv=p*.5+.5;
 gl_Position=vec4(p,0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D skin;
uniform float strength,level;
out vec4 result;
void main(){
 // The mask is the posed body before the palm flare. Keep the opaque
 // interior intact. Mip levels measure the silhouette at three radii.
 vec4 body=textureLod(skin,uv,0.);
 float nearEdge=textureLod(skin,uv,level).a;
 float midEdge=textureLod(skin,uv,level+1.35).a;
 float haze=textureLod(skin,uv,level+2.55).a;
 float line=smoothstep(.03,.34,nearEdge);
 float glow=smoothstep(.015,.42,midEdge);
 float mist=smoothstep(.01,.48,haze);
 vec3 light=vec3(.055,.32,.78)*mist*.65+vec3(.12,.59,.98)*glow*.84+vec3(.75,.98,1.)*line;
 float opacity=min(1.,.32*mist+.6*glow+.84*line);
 result=body+(1.-body.a)*vec4(min(light,vec3(opacity)),opacity)*strength;
}`;

// One reusable texture on unit 1. Unit 0 retains the joint palette.
// No pixel readback, DOM filters or extra worker messages.
export function castingRim(g){
  const effect=program(g,vertex,fragment),mask=g.createTexture();
  const loc=key=>g.getUniformLocation(effect,key);
  const skin=loc('skin'),level=loc('level'),gain=loc('strength');
  let size=0;
  return (width,strength)=>{
    g.disable(g.DEPTH_TEST);g.useProgram(effect);
    g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,mask);
    if(width!==size){
      for(const axis of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,axis,g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
      g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,width,width,0,g.RGBA,g.UNSIGNED_BYTE,null);
      size=width;
    }
    g.copyTexSubImage2D(g.TEXTURE_2D,0,0,0,0,0,width,width);
    g.generateMipmap(g.TEXTURE_2D);
    g.activeTexture(g.TEXTURE0);
    g.uniform1i(skin,1);g.uniform1f(level,Math.log2(width*.009));g.uniform1f(gain,strength);
    g.drawArrays(g.TRIANGLES,0,3);
  };
}
