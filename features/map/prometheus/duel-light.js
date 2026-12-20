// Orthographic map projection. Both actor sets share one clip space and one
// depth test, including the shield boss, held blades and the opposing hand.
// The light pass projects along the key to a small comparison texture.
export const rigVertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 a;
layout(location=1) in vec3 b;
layout(location=2) in vec3 links;
layout(location=3) in vec4 base;
layout(location=4) in vec3 normal;
layout(location=5) in vec2 surface;
layout(location=6) in vec3 rest;
layout(location=7) in float ao;
layout(location=8) in float part;
uniform mat4 bones[58];
uniform vec4 view;
uniform float span;
uniform bool rigid,shadow;
out vec3 N,P,U;
out vec4 material;
out vec2 response;
flat out int kind;
void main(){
  int joint=rigid?int(part):int(links.x);
  mat4 A=bones[joint];
  mat4 B=bones[rigid?joint:int(links.y)];
  float w=rigid?0.:links.z/255.;
  vec3 p=rigid?(A*vec4(a,1.)).xyz:
     mix(A*vec4(a/8192.,1.),B*vec4(b/8192.,1.),w).xyz;
  float side=joint<40?view.z:view.w;
  mat2 rotation=mat2(view.xy,vec2(-view.y,view.x));
  p.xy=rotation*(p.xy*vec2(side,1.));
  P=p;
  vec2 xy=shadow?p.xy+p.z*vec2(.55,-.49):p.xy+vec2(0.,p.z*.17632698);
  gl_Position=vec4(xy*2./(shadow?7.:span),-p.z*.32,1.);
  mat4 M=w<.5?A:B;
  vec3 z=M[2].xyz;
  vec3 n=mat3(M[0].xyz,M[1].xyz,z/max(length(z),.0001))*normal;
  n.xy=rotation*(n.xy*vec2(side,1.));
  N=n;
  // Rigid props carry their own per-vertex palette (RGB 0..255).
  material=rigid?vec4(base.rgb/255.,clamp(base.a,0.,1.)):base;
  kind=rigid?(joint==34||joint==44?8:0):int(surface.x);
  response=rigid?vec2(mix(.7,.3,material.a),1.):vec2(surface.y/255.,ao);
  U=rigid?a:rest/8192.;
}`;

export const depthOnly=`#version 300 es
precision highp float;
void main(){}`;

export const materialFragment=`#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 N,P,U;
in vec4 material;
in vec2 response;
flat in int kind;
uniform sampler2DShadow relief;
uniform vec3 impact;
out vec4 pixel;
const vec3 V=vec3(0.,-.173648,.984808);
const vec3 L=vec3(-.4428,.3945,.805);
float visibility(vec3 p){
  vec2 uv=.5+(p.xy+p.z*vec2(.55,-.49))/7.;
  float d=.5-.16*p.z-.006;
  vec2 h=.55/vec2(textureSize(relief,0));
  return .25*(texture(relief,vec3(uv+h,d))+texture(relief,vec3(uv-h,d))+
    texture(relief,vec3(uv+vec2(h.x,-h.y),d))+texture(relief,vec3(uv+vec2(-h.x,h.y),d)));
}
// Analytic sky, warm ground and a broad strip light. The reflection turns
// with the armour even though the backdrop is an illustrated map.
vec3 studio(vec3 r,float rough){
  vec3 sky=mix(vec3(.20,.133,.085),vec3(.48,.64,.92),smoothstep(-.6,.72,r.z));
  float strip=max(0.,dot(r,normalize(vec3(.81,.51,.28))));
  return sky+vec3(1.7,1.48,1.12)*pow(strip,mix(42.,4.,rough));
}
void main(){
  vec3 n=normalize(N+vec3(0.,0.,.0001));
  if(dot(n,V)<0.)n=-n;
  float rough=clamp(response.x,.21,.97);
  float metal=clamp(material.a,0.,1.);
  float occlusion=clamp(response.y,.18,1.)*mix(.65,1.,smoothstep(.0,.32,P.z));
  vec3 base=pow(max(material.rgb,vec3(.001)),vec3(2.2));
  // Band-limit small striations in the bind pose so cloth/wood do not
  // swim in screen space, nor alias when the cheaper tiers are selected.
  vec3 freq=fwidth(U);
  float fine=1.-smoothstep(.002,.011,max(freq.x,freq.z));
  if(kind==8&&metal<.42){
    float grain=sin(U.x*194.+.75*sin(U.y*24.)+.7*sin(U.x*104.));
    base*=1.+grain*.18*fine;
  }
  if(kind==6||kind==5)base*=1.+.105*fine*sin(460.*U.x)*sin(439.*U.z);
  vec3 h=normalize(L+V);
  float nl=clamp(dot(n,L),0.,1.),nv=clamp(dot(n,V),.01,1.);
  float nh=clamp(dot(n,h),0.,1.);
  vec3 f0=mix(vec3(.04),base,metal);
  vec3 F=f0+(1.-f0)*pow(1.-dot(V,h),5.);
  float a2=rough*rough*rough*rough;
  float q=nh*nh*(a2-1.)+1.;
  float D=a2/(3.141593*q*q);
  float k=(rough+1.)*(rough+1.)*.125;
  float G=nv/(nv*(1.-k)+k)*nl/(nl*(1.-k)+k);
  vec3 spec=min(vec3(3.),F*D*G/max(.02,4.*nl*nv));
  float vis=mix(.42,1.,visibility(P));
  vec3 light=vec3(1.22,1.045,.89)*vis;
  float key=kind==2?.85*nl+.15:nl;
  vec3 c=base*(1.-metal*.65)*(vec3(.31,.36,.44)*(.79+.21*n.z)+light*key);
  vec3 reflection=studio(reflect(-V,n),rough);
  c+=reflection*f0*(1.-.52*rough)+light*spec*nl*1.1;
  float edge=pow(1.-nv,2.4)*max(0.,dot(n,vec3(.86,.43,.28)));
  c+=edge*vec3(.26,.39,.61)*(.54+metal);
  if(kind==1)c+=vec3(.22,.15,.075)*pow(nh,13.)*vis;
  if(kind==3)c+=vec3(.8,.87,1.)*pow(nh,85.);
  c*=occlusion;
  float glow=impact.z*max(0.,1.-3.*dot(P.xy-impact.xy,P.xy-impact.xy));
  c+=vec3(1.,.61,.24)*glow*(.36+metal*.56);
  // Gentle highlight roll-off, no washout of the indigo or etched brass.
  vec3 hot=max(vec3(0.),c-.67);
  c=min(c,vec3(.67))+hot/(1.+hot/.33);
  pixel=vec4(pow(max(c,vec3(0.)),vec3(1./2.2)),1.);
}`;

export const planeVertex=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
  gl_Position=vec4(uv*2.-1.,.998,1.);
}`;

export const planeFragment=`#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow relief;
uniform vec4 feet[7];
uniform float span;
in vec2 uv;
out vec4 pixel;
void main(){
  vec2 pos=(uv-.5)*span;
  float trans=1.;
  for(int i=0;i<7;i++){
    vec2 delta=pos-feet[i].xy;
    float f=max(0.,1.-dot(delta,delta)*feet[i].z);
    trans*=1.-feet[i].w*f*f;
  }
  vec2 point=.5+pos/7.;
  float shadow=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    shadow+=1.-texture(relief,vec3(point+vec2(i,j)*.004,.496));
  }
  float fade=1.-smoothstep(.42,.50,max(abs(uv.x-.5),abs(uv.y-.5)));
  float alpha=fade*(1.-trans*(1.-shadow*.034));
  pixel=vec4(vec3(.026,.019,.036)*alpha,alpha);
}`;
