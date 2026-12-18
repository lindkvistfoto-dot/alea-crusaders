#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D frame;
uniform vec4 fire,mode;
vec3 gather(float a,vec2 px){
  float s=exp2(a)*.56;
  vec2 b=px*s,c=vec2(-b.x,b.y);
  return .25*(textureLod(frame,uv+b,a).rgb+textureLod(frame,uv-b,a).rgb+textureLod(frame,uv+c,a).rgb+textureLod(frame,uv-c,a).rgb);
}
vec3 extract(vec3 a){
  float bright=max(a.r-.89*a.b-.048,0.)+.47*max(0.,a.g-.169);
  return vec3(.823,.194,.028)*bright+vec3(.11,.41,.13)*max(0.,a.g-.098);
}
void main(){
 vec4 surface=textureLod(frame,uv,0.);
 vec3 raw=surface.rgb;
 vec2 px=1./vec2(textureSize(frame,0));
 float level=clamp(log2(1./(810.*px.y)),-.5,1.42);
 vec3 a=gather(1.7+level,px),b=gather(3.43+level,px),c=gather(5.18+level,px);
 vec3 flare=(extract(a)*.334+extract(b)*.427+extract(c)*.62)*fire.w*(1.-mode.z);
 vec3 color=raw+flare*(1.-.84*raw);
 color=pow(color,vec3(1.14,1.065,1.01));
 color+=surface.a*.005*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5);
 float alpha=clamp(max(surface.a,max(color.r,max(color.g,color.b))),0.,1.);
 result=vec4(color,alpha);
}
