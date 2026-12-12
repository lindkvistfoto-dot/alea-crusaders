precision highp float;
varying vec2 vUV;
uniform vec4 uFx; // seconds, opacity, radius, length of trail
uniform vec4 uBox;
uniform vec4 uHead; // anchor and unit direction
uniform vec2 uKind; // 0 stream, 1 rising, 2 impact / age
float hash(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
 v+=dot(v,v.yzx+33.33);
 return fract((v.x+v.y)*v.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float turbulent(vec2 p){
 mat2 m=mat2(1.75,1.02,-1.02,1.75);
 float a=.54*noise(p);
 p=m*p+vec2(-3.3,1.2);a+=.26*noise(p);
 p=m*p-1.6;a+=.135*noise(p);
 return a+.065*noise(m*p);
}
void main(){
 vec2 pos=vUV*uBox.zw-uHead.xy;
 float t=uFx.x, r=max(.001,uFx.z), trail=uFx.w;
 vec2 dir=uHead.zw;
 vec2 p=vec2(dot(pos,dir),dot(pos,vec2(-dir.y,dir.x)))/r;
 float v=uKind.y,mode=uKind.x;
 float g=0.,body=0.,heat=0.,core=0.;
 if(mode<1.5){
   float d=max(0.,-p.x);
   float u=d/max(.01,trail);
   if(p.x>1.8||u>1.05||abs(p.y)>3.25)discard;
   float f=smoothstep(.0,1.7,d);
   vec2 st=vec2(p.x*.62+t*6.,p.y*.96-t*.52);
   float a=turbulent(st*.76+vec2(3.2,t*1.1));
   float wave=.16*sin(d*2.7+t*11.3)+.15*sin(d*1.57+t*5.);
   float curl=(a-.5)*1.48+wave;
   float shift=mode<.5?u*u*.86:.0;
   float y=p.y+curl*(.26+f*.79)+shift;
   float b=turbulent(st*2.26+vec2(a*2.,curl));
   float c=turbulent(st*4.86+vec2(-b*1.84,1.4*a));
   float h=.25*a+.50*b+.25*c;
   float narrow=mix(1.,.04,pow(min(1.,u),1.01));
   float edge=length(vec2(max(0.,p.x),y));
   float flame=narrow-edge+(h-.51)*(1.02+f*2.32);
   float fade=1.-smoothstep(.48,1.,u);
   float veins=1.-abs(2.*noise(st*2.15+vec2(curl,1.5*a))-1.);
   float hot=exp(-dot(p*vec2(.73,1.1),p*vec2(.73,1.1))*1.8);
   body=smoothstep(-.25,.25,flame)*fade;
   heat=(flame*.68+.22*veins+.33*hot)*fade;
   core=hot*.86;
   g=exp(-2.2*edge*edge)*.45*fade*(.68+.56*b);
 }else{
   vec2 q=pos/r;
   float ang=atan(q.y,q.x);
   float d=length(q);
   vec2 st=vec2(q.x*2.6,q.y*1.8+v*3.4);
   float a=turbulent(st+vec2(4.,2.*v));
   float b=turbulent(st*2.46+vec2(1.9*a,a*2.));
   float c=turbulent(st*4.48+vec2(-b,a*2.));
   float cloud=(a*.30+b*.48+c*.22-.5);
   float ray=noise(vec2(ang*7.+14.,4.));
   float radial=d+.19*sin(ang*7.+d*3.)*(.25+v)+.3*(ray-.5);
   float shell=(.17+.77*(1.-exp(-v*10.)));
   float ring=abs(radial-shell)-cloud*.95;
   float plume=1.-length(vec2(q.x*1.16,(q.y+v*.9)*.95)) +cloud*1.86;
   float shape=max(.28-ring-v*.45,plume-.2-v*.98);
   body=smoothstep(-.15,.12,shape);
   heat=(shape+.14+cloud*.48+.28*(1.-v))*(1.-v*.57);
   core=exp(-d*d*3.)*(1.-smoothstep(.0,.28,v));
   g=exp(-2.5*d*d)*.65;
 }
 vec3 ember=vec3(.98,.085,.008);
 vec3 colour=mix(ember,vec3(1.,.56,.026),smoothstep(.02,.53,heat));
 colour=mix(colour,vec3(1.,.95,.49),smoothstep(.47,.86,heat));
 colour=mix(colour,vec3(1.,1.,.94),smoothstep(.88,1.28,heat+core*.48));
 float alpha=max(max(body,g),core)*uFx.y;
 gl_FragColor=vec4(colour*alpha,alpha);
}
