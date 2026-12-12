precision highp float;
varying vec2 vUV;
uniform sampler2D uPose;
float hash(vec2 p) {
 vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main(){
 vec2 uv=vUV;
 vec4 hero=texture2D(uPose,uv);
 if(hero.a<.004)discard;
 vec2 p=uv*vec2(11.,16.);
 float stone=noise(p)*.49+noise(p*2.35)*.27+noise(p*5.1)*.16+noise(p*11.)*.08;
 vec3 albedo=hero.rgb/max(.0001,hero.a);
 float shade=dot(albedo,vec3(.25,.65,.1));
 float filament=1.-smoothstep(.006,.078,abs(stone-.51));
 vec3 ghost=mix(vec3(.12,.056,.028),vec3(.94,.705,.474),clamp(.05+shade*1.18+stone*.30,0.,1.));
 ghost+=vec3(.55,.449,.324)*filament*(.65+.35*sin(uv.y*8.));
 vec2 dt=vec2(.0085,.0063);
 float rim=1.-min(min(texture2D(uPose,uv+vec2(dt.x,0.)).a,texture2D(uPose,uv-vec2(dt.x,0.)).a),
          min(texture2D(uPose,uv+vec2(0.,dt.y)).a,texture2D(uPose,uv-vec2(0.,dt.y)).a));
 ghost+=vec3(1.,.879,.682)*rim;
 float a=hero.a*(.64+.32*rim);
 gl_FragColor=vec4(clamp(ghost,0.,1.)*a,a);
}
