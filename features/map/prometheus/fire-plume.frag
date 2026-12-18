#version 300 es
precision highp float;
in vec3 local,params,meta;
out vec4 result;
uniform sampler2D noiseMap;
uniform vec4 fire,act,mode;
vec4 fb(vec2 uv){return texture(noiseMap,uv)-.5;}
float sat(float v){return clamp(v,0.,1.);}
void main(){
 float x=local.x,y=local.y,t=fire.x,seed=meta.x;
 float u=params.x;
 vec3 tint;
 if(meta.y>1.5){
   vec2 d=vec2(x,2.*y-1.);
   float hot=exp(-dot(d,d)*5.7);
   tint=(vec3(1.,.165,.019)+vec3(.03,.54,.174)*params.y)*hot;
   if(meta.y>2.5)tint=vec3(.47,.046,.006)*exp(-dot(d,d)*4.);
 }else{
   vec2 q=vec2(seed+.114*x,.31*y+seed*.15-t*meta.z);
   vec4 a=fb(q*.87+vec2(.017*t,.06*t));
   vec4 b=fb(q*2.35+.142*a.rg);
   vec4 c=fb(q*5.44+.123*a.rg+.089*b.rg);
   float swirl=x+(.71*a.r+.37*b.g+.12*c.r)*(.26+.97*y);
   float w=abs(swirl);
   float f=a.g+.461*b.r+.236*c.r+.073*b.a;
   float scatter=1.-smoothstep(.61,.995,abs(x));
   float dust=1.-smoothstep(.73,1.,y);
   float tail=smoothstep(.0,.124,y)*dust;
   float power=1.-w*(1.15+.62*y)-.94*y+.93*f;
   float glow=smoothstep(-.44,.42,power);
   float lace=1.-smoothstep(.0,.157,abs(power-.061));
   float vein=1.-smoothstep(0.,.078,abs(power-.36));
   float hot=smoothstep(.04,.87,power);
   if(meta.y>.5){
     power=1.-abs(x+.49*a.g+.15*c.g)*2.12+f*.745;
     hot=smoothstep(.38,1.12,power);
     glow=smoothstep(-.95,.36,power);
     lace=1.-smoothstep(.0,.22,abs(power-.42));
     tail=smoothstep(.0,.081,y)*(1.-smoothstep(.58,1.,y));
   }
   vec3 red=vec3(1.,.113,.009),gold=vec3(1.,.617,.095);
   tint=mix(red,gold,sat(.838*hot+.25*lace+params.y*.38));
   tint*=(.491*glow+.42*hot+.401*lace+.38*vein)*scatter*tail;
 }
 vec3 flame=tint*u*fire.y;
 result=vec4(flame,clamp(flame.r,.0,1.));
}
