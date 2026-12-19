import {castingRim} from './casting-rim.js';
import {bitmapRenderer} from './gpu-timer.js';
import {program,surface} from './magic-data.js';

const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 albedo;
layout(location=3) in vec4 joints;
layout(location=4) in vec4 weights;
uniform highp sampler2D bones;
uniform vec2 facing;
uniform vec2 projection;
out vec3 N,C,P,rest;
vec4 row(int a){
 vec4 r=vec4(0);
 for(int i=0;i<4;i++)r+=weights[i]*texelFetch(bones,ivec2(a,int(joints[i])),0);
 return r/max(.001,dot(weights,vec4(1)));
}
void main(){
 mat4x3 m=transpose(mat3x4(row(0),row(1),row(2)));
 vec3 p=m*vec4(position/12000.,1.);
 vec3 n=m*vec4(normal,0.);
 mat2 rot=mat2(facing.x,facing.y,-facing.y,facing.x);
 p.x*=projection.y;n.x*=projection.y;
 p.xy=rot*p.xy;n.xy=rot*n.xy;
 P=p;N=normalize(n);C=albedo;rest=position/12000.;
 gl_Position=vec4(p.x,p.y*.984808+p.z*.173648,-.28*(p.z*.984808-p.y*.173648),1.);
 gl_Position.xy*=projection.x;
}`;
const fragment=`#version 300 es
precision highp float;
in vec3 N,C,P,rest;
uniform vec4 spark;
uniform vec3 tint;
uniform vec2 focus;
out vec4 result;
void main(){
 vec3 n=normalize(N);
 float l=max(0.,dot(n,normalize(vec3(-.57,-.62,.8))));
 float rim=pow(1.-abs(n.z),2.)*max(0.,dot(n,vec3(.5,.8,.2)));
 float f=length(P-spark.xyz);
 vec3 col=C*(.63+.94*l)+rim*vec3(.38,.57,.79)+vec3(.012,.026,.052)*max(0.,n.z);
 col+=spark.w*tint*.038/(.035+f*f);
 if(focus.x>0.){
  // Stable cloth grain in bind space. Let the hood shade the face as the
  // caster looks up, keeping both the amber palm and cold backlight legible.
  float weave=sin(345.*rest.x+140.*rest.y+17.*sin(rest.z*12.))*sin(267.*rest.z+52.*rest.y);
  float fabric=1.-smoothstep(.31,.53,C.r);
  vec3 base=C*(.4+.88*l)*(.97+.09*weave*fabric);
  float edge=pow(1.-min(1.,abs(n.z)),3.);
  vec3 back=vec3(.21,.45,.72)*(.17*edge+.41*rim+.095*max(0.,n.y));
  vec3 warm=spark.w*tint*.027/(.04+f*f)*(.45+.55*max(0.,dot(n,(spark.xyz-P)/max(f,.001))));
  vec3 lit=base+back*(.65+.65*focus.y)+warm;
  col=mix(col,lit/(1.+.38*max(lit-.48,vec3(0.))),focus.x);
 }
 result=vec4(col,1.);
}`;
const glowVertex=`#version 300 es
uniform vec4 spark;
uniform float span;
out vec2 uv;
void main(){
 uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 gl_Position=vec4((vec2(spark.x,spark.y*.984808+spark.z*.173648)+uv*span)*.64516,0,1);
}`;
const halo=`#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 tint;
uniform float strength;
out vec4 result;
void main(){
 float r=length(uv);
 float a=strength*(exp(-r*r*6.)*.56+exp(-r*r*105.))*(1.-smoothstep(.76,1.,r));
 result=vec4(a*(tint+vec3(exp(-r*r*118.))),min(1.,a));
}`;
const light={fire:[1,.34,.06],air:[.68,.87,1],water:[.08,.54,1],earth:[.8,.72,.24]};
export function skinRenderer(rig,span){
  const {gl:g,canvas}=surface(),body=program(g,vertex,fragment),glow=rig.info.palmOrigin&&program(g,glowVertex,halo);
  let outline;
  const loc=(p,k)=>g.getUniformLocation(p,k);
  const vao=g.createVertexArray();g.bindVertexArray(vao);
  rig.attributes.forEach((v,i)=>{
    g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,v,g.STATIC_DRAW);
    g.vertexAttribPointer(i,i<3?3:4,[g.SHORT,g.BYTE,g.UNSIGNED_BYTE,g.UNSIGNED_BYTE,g.UNSIGNED_BYTE][i],i===2||i===4,0,0);
    g.enableVertexAttribArray(i);
  });
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());
  g.bufferData(g.ELEMENT_ARRAY_BUFFER,rig.faces,g.STATIC_DRAW);
  g.bindTexture(g.TEXTURE_2D,g.createTexture());
  g.texStorage2D(g.TEXTURE_2D,1,g.RGBA32F,3,rig.info.n);
  for(const p of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,p,g.NEAREST);
  return bitmapRenderer(g,canvas,(frame,marker)=>{
    const {width,angle,clip,t,charge=0,rim=0,mirror=false}=frame;
    if(canvas.width!==width)canvas.width=canvas.height=width;
    const m=rig.sample(clip,t,frame),c=Math.cos(angle),s=Math.sin(angle),a=rig.info.palmOrigin;
    const hand=k=>{
      if(!a)return 0;
      const i=12*rig.info.palm+4*k;
      return m[i]*a[0]+m[i+1]*a[1]+m[i+2]*a[2]+m[i+3];
    };
    const x=hand(0),y=hand(1),spark=[c*x-s*y,s*x+c*y,hand(2),charge],color=light[clip]||light.air;
    // Project the same joint as the glow into the displayed bitmap.
    if(a&&marker)marker.palm=[.5+spark[0]/span,.5-(spark[1]*.984808+spark[2]*.173648)/span];
    g.viewport(0,0,width,width);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
    g.useProgram(body);g.bindVertexArray(vao);g.enable(g.DEPTH_TEST);
    g.uniform2f(loc(body,'focus'),Math.min(1,(frame.gaze||0)*2.5),rim);
    g.uniform2f(loc(body,'facing'),c,s);
    g.uniform2f(loc(body,'projection'),2/span,mirror?-1:1);
    g.uniform4fv(loc(body,'spark'),spark);g.uniform3fv(loc(body,'tint'),color);
    g.texSubImage2D(g.TEXTURE_2D,0,0,0,3,rig.info.n,g.RGBA,g.FLOAT,m);
    g.drawElements(g.TRIANGLES,rig.indexCount?.(frame)??rig.faces.length,g.UNSIGNED_SHORT,0);
    if(glow&&rim>0){
      outline??=castingRim(g);
      outline(width,rim);
    }
    if(glow&&charge>0){
      g.disable(g.DEPTH_TEST);g.useProgram(glow);g.enable(g.BLEND);
      g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
      g.uniform4fv(loc(glow,'spark'),spark);g.uniform3fv(loc(glow,'tint'),color);
      g.uniform1f(loc(glow,'span'),.29+.17*charge);g.uniform1f(loc(glow,'strength'),charge);
      g.drawArrays(g.TRIANGLES,0,3);g.disable(g.BLEND);
    }
    if(g.isContextLost())throw Error('Lost skinning context');
  });
}
