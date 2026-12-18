#version 300 es
precision highp float;
in vec3 N,C,P;
in vec4 model,st;
in vec2 uv;
out vec4 result;
uniform sampler2D noiseMap;
uniform vec4 camera,focus,fire,act,mode;
uniform float life;
vec3 side(){return vec3(-cos(camera.x),sin(camera.x),0.);}
vec3 dir(){return vec3(sin(camera.x)*cos(camera.y),cos(camera.x)*cos(camera.y),sin(camera.y));}
vec4 fb(vec2 uv){return texture(noiseMap,uv)-.5;}
float sat(float v){return clamp(v,0.,1.);}
float sq(float a){return a*a;}
vec3 blackbody(float x){
 vec3 a=vec3(.021,.004,.009);
 a+=vec3(.481,.031,.009)*smoothstep(.0,.43,x);
 a+=vec3(.451,.123,.007)*smoothstep(.31,.67,x);
 a+=vec3(.061,.43,.052)*smoothstep(.56,.91,x);
 a+=vec3(.0,.361,.61)*smoothstep(.84,1.29,x);
 return a;
}
// Local flame sheet. Material travels upward through the yoke with no angular centres.
// The two heat fields have different rise rates. The lateral displacement stays bounded.
float risingHeat(vec3 p,float t){
 float z=p.z-1.42;
 // The slight lean varies smoothly across the torso, including the centre line.
 float x=p.x+.176*p.y-.066*z+.043*p.x*sin(12.3*z-1.11*t);
 vec2 broad=vec2(1.71*x-.085*z+.13, .86*z-.226*t);
 vec4 draft=fb(broad+vec2(.029*t,.25));
 vec4 drift=fb(vec2(1.32*x+.357*p.y,.755*z-.359*t)+vec2(.79,.34));
 float warp=.026*draft.g+.021*drift.b+.008*draft.r;
 vec2 path=vec2(x+warp+.058*z,z+.011*draft.b);
 vec2 a=path*vec2(3.89,1.18)+vec2(.31,-.409*t);
 vec2 b=path*vec2(6.11,1.795)+vec2(.197,-.84*t);
 vec4 longFlame=fb(a+.043*vec2(drift.g,draft.g));
 vec4 tips=fb(b+.081*vec2(longFlame.r,draft.r)+.042*drift.gb);
 vec4 fine=fb(vec2(8.91*path.x+.87*p.y,2.77*z-1.322*t)+.079*tips.gr+.11*longFlame.gr);
 float heat=.76*longFlame.r+.298*tips.g+.132*fine.r+.163*draft.b+.12*drift.r;
 float edge=1.-smoothstep(.0,.049,abs(heat-.075));
 float thread=1.-smoothstep(.0,.035,abs(tips.r+.395*longFlame.g+.178*fine.g-.17));
 float spark=1.-smoothstep(.0,.03,abs(fine.g+.107));
 float tongues=smoothstep(.03,.31,heat)*smoothstep(-.046,.34,drift.b+.57*tips.r+.22*fine.g);
 float seam=1.-smoothstep(.0,.051,abs(longFlame.g+.225*tips.g-.14*drift.b+.012));
 return .052+.837*heat+.379*edge+.202*thread+.13*spark+.077*fine.r+.132*tongues+.154*seam;
}
void main(){
 vec3 V=dir(),R=side(),U=cross(V,R);

 vec3 n=normalize(N);if(dot(n,V)<0.)n=-n;
 float rim=1.-sat(dot(V,n));
 float nd=dot(n,normalize(vec3(.54,.91,.98)));
 float ao=sat((C.x+C.y+C.z)*.421);
 if(mode.z>.5){
   vec3 col=C*(.52+.55*sat(nd)+.26*sat(dot(n,R)))+vec3(.164,.209,.242)*rim*rim;
   result=vec4(col,1.);return;
 }
 vec3 p=model.xyz;int tag=int(model.w+.5);
 bool strand=tag==5||tag==6;
 float t=fire.x,z=p.z;
 float face=tag==1?smoothstep(1.574,1.697,z)*(1.-smoothstep(.081,.109,abs(p.x))):0.;
 float palm=tag==1?1.-smoothstep(.956,1.13,z):0.;
 float under=(tag==0||tag==7)?1.-smoothstep(1.026,1.467,z):0.;
 float chest=(tag==0||tag==7)?smoothstep(1.185,1.335,z)*(1.-smoothstep(1.555,1.648,z)):0.;
 // Flow along a twisted, tapered body. Use the actual rest shape instead of screen UV.
 vec2 xy=p.xy;
 float tw=under*(z*3.23-.48*sin(1.37*t)+.43*sin(z*9.-t*1.76))+.096*sin(13.*z-1.6*t)*(1.-face);
 vec2 u=mat2(cos(tw),sin(tw),-sin(tw),cos(tw))*xy;
 vec2 q=vec2(u.x+.417*u.y+.022*sin(20.*z-1.64*t)*(1.-face),z+.29*u.y)*vec2(2.81,1.19);
 q.y-=t*(tag==1&&z>1.61?.058:.33);
 if(strand){
   q=vec2(.119*st.y+st.w+.18*st.z+.083*st.x,.48*st.x-.267*t);
 }
 vec2 b=vec2(p.y*2.7-.85*p.x,z*.86+.69*p.x)-vec2(.019*t,t*.208);
 vec2 noise=fb(q*.51+vec2(.036*t,.052*t)).gr;
 vec4 cur=fb(q+.121*noise+.046*fb(b*.81).gr);
 vec4 whirl=fb(b+cur.gr*.086+.035*noise);
 vec4 vein=fb(q*2.7+.23*cur.gr+.085*noise+vec2(.076*t,.042*t));
 float fine=fb(q*5.82+.13*cur.gr-.14*whirl.gr).r;
 float wave=cur.r+.29*whirl.r+.23*vein.r+.088*fine;
 float line=1.-smoothstep(.004,.054,abs(wave+.042));
 float fibre=1.-smoothstep(0.,.037,abs(cur.g+.26*vein.r-.105));
 float fineLine=1.-smoothstep(.0,.043,abs(vein.g+.28*cur.g));
 float edge=sq(rim)*.58;
 float flow=wave*.933+line*.394+fibre*.20+fineLine*.125+.19*vein.g+.085*fine;
 if(chest>0.)flow=mix(flow,risingHeat(p,t),.91*chest);
 float hot=.146+.186*nd+.046*n.z+edge*1.16+flow+.052*under;
 if(tag==7)hot+=mix(.09+st.y*.086+.074*sin(st.x*30.+t*3.+st.w),.052+st.y*.048,chest);
 hot+=chest*(.051*nd+.048*n.z-.048);
 if(strand||tag==4){
   float filament=sin(st.z*14.+st.x*15.+.71*cur.g-t*1.3);
   hot=.349+edge*.83+.098*nd+flow*.87+.143*filament+.108*st.z+.147*st.x;
   if(tag==4)hot=.35+flow+edge;
   if(tag==6)hot+=.17;
 }
 if(tag==1){
   float facial=.094+.235*sat(nd)+.307*pow(rim,2.)+.089*n.z+(.27*flow+.019*fine);
   facial+=.212*smoothstep(.041,.084,abs(p.x))+.137*smoothstep(1.773,1.842,z);
   float eye=length(vec2((abs(p.x)-.034)*.74,z-1.7605));
   if(p.y>.05)facial+=.25*exp(-sq(eye/.016))+.154*line*smoothstep(.032,.068,abs(p.x));
   hot=mix(hot+.138*palm,facial,face);
   if(p.y>.057&&abs(p.x)<.065&&z>1.78&&C.r<.445)hot*=.58;
 }
 hot=(hot+.044*act.w+.07*(act.z+act.x)*palm)*(.366+.68*ao);
 hot*=.82+.18*fire.y;
 hot+=.039*face+(.05*under+.04*palm);
 hot+=.18*sq(rim)*(1.-face);
 hot-=max(0.,V.z-.66)*.6*under;
 hot+=.19*(fire.y-1.);
 hot+=.108*(1.-smoothstep(.0,.79,z))*under;
 if(tag==3)hot=.03;
 vec3 col=blackbody(hot);
 // Preserve planes of the animated face in the dark core of the flame.
 col+=vec3(.318,.11,.029)*pow(sat(dot(normalize(V+normalize(vec3(.54,.91,.98))),n)),24.)*ao;
 col+=vec3(.08,.013,.012)*sat(nd)*face;
 col+=vec3(.13,.041,.016)*pow(rim,3.);
 col*=1.-.24*max(0.,V.z-.36)*(1.-face);
 if(tag==2)col=vec3(1.,.954,.703)+.06*cur.r;
 if(life<.86){
   float test=life*3.11-p.z+.278*wave-.22+.144*cur.g;
   if(test<0.)discard;
   col=mix(vec3(1.,.71,.161),col,smoothstep(.03,.24,test));
 }
 result=vec4(col,1.);
}
