uniform sampler2D colortex;
#ifdef REVERSE
uniform sampler2D inscription;
#endif
uniform sampler2D normaltex;
uniform sampler2D ormtex;
uniform sampler2D lighttex;
uniform vec3 pigment;
uniform vec2 finish;
uniform float time;
uniform float glow;
uniform float mood;
uniform float sweep;
varying vec3 vN, vP, vL;
varying vec4 vT;
varying vec2 vUV;
float spec(vec3 rr,vec3 ll,float k){
    return pow(max(0.,dot(rr,normalize(ll))),k);
}
float exp1(float a){
    return exp(-a*a);
}
float spot(vec2 p,float s){
    return exp(-dot(p,p)/(s*s));
}
vec3 silk(vec3 x){
    vec3 highlight=max(vec3(.0),x-.72);
    return min(x,.72)+.28*(1.-exp(-highlight*3.57));
}
void main(){
    vec3 N=normalize(vN);
    vec3 V=normalize(-vP);
    vec3 c=pigment;
    float m=finish.x;
    float r=finish.y;
    float ao=1.;
    #ifdef MAP
      c=texture2D(colortex,vUV).rgb;
    #endif
    #ifdef SURFACE
      vec3 orm=texture2D(ormtex,vUV).rgb;
      m*=orm.b;
      r*=orm.g;
      ao=mix(.6,1.,orm.r);
    #endif
    #ifdef NORMAL
      vec3 T=normalize(vT.xyz);
      vec3 B=cross(N,T)*vT.w;
      vec3 nm=texture2D(normaltex,vUV).xyz*2.-1.;
      N=normalize(mat3(T,B,N)*vec3(nm.xy*NSCALE,nm.z));
    #endif

    #ifdef RIBBON
      // Texture atlas includes the gilt fittings. Split burgundy velvet,
      // couched gold threads and the metal star before computing reflection.
      float cloth=1.-smoothstep(241.,254.,abs(vL.x));
      float gilt=smoothstep(.41,.64,c.g/max(.14,c.r))*smoothstep(.21,.51,c.g);
      float clothBody=cloth*(1.-gilt);
      vec2 yarn=vUV*vec2(1024.,1536.);
      yarn.x+=5.*sin(yarn.y*.028)+.14*vL.z;
      // Suppress subpixel weave rather than sparkling at podium distance.
      vec2 band=1.-smoothstep(vec2(.26),vec2(.56),fwidth(yarn)*vec2(.26,.39));
      vec2 thread=sin(yarn*vec2(1.634,2.45))*band;
      float weave=.67*thread.x*thread.y+.33*thread.y;
      N=normalize(mix(N,normalize(N+.094*(thread.x*T+thread.y*B)),clothBody));
      vec3 pile=mix(vec3(.114,.012,.024),vec3(.68,.115,.167),smoothstep(.07,.82,c.r));
      c=mix(c,pile*(1.+.134*weave),clothBody);
      m=mix(m,.015,clothBody);
      r=mix(r,.91,clothBody);
    #endif
    #ifdef REVERSE
      vec2 at=vUV*vec2(1024.,1536.);
      vec2 dial=at-vec2(512.,928.);
      float radius=length(dial);
      float enamel=smoothstep(.035,.15,c.g-c.r);
      float garnet=smoothstep(.11,.29,c.r-c.g)*(1.-smoothstep(.11,.31,c.g));
      float gilt=smoothstep(.55,.88,c.r)*smoothstep(.28,.61,c.g);
      float raised=smoothstep(.35,.91,gilt);
      float silver=smoothstep(.62,.85,c.b);
      float recess=1.-max(max(gilt,silver),max(garnet,enamel));

      // Distinct finishes. Darken the bronze in the recesses. The cool
      // enamel ring catches a broad window, the gilded edges a narrow one.
      c=mix(c,c*vec3(.66,.65,.67),recess*.94);
      c=mix(c,vec3(.99,.756,.405)*(.58+.42*c.r),gilt);
      c=mix(c,vec3(.018,.203,.238),enamel*.73);
      c=mix(c,vec3(.365,.019,.043),garnet*.74);
      m=mix(.75,.95,raised);
      m=mix(m,.12,max(enamel,garnet));
      r=mix(.54,.278,raised);
      r=mix(r,.21,max(enamel,garnet));
      float plaqueShadow=max(abs(dial.y-108.)-46.,abs(dial.x-3.)-249.+.54*abs(dial.y-108.));
      float ring=max(272.-radius,radius-329.);
      float lip=exp1((ring+2.)/6.)*enamel;
      float shadow=smoothstep(-3.,2.,plaqueShadow)*(1.-smoothstep(2.,16.,plaqueShadow));
      ao*=1.-.6*shadow-.38*lip;
      // The cartouche sits over the circular moulding, with an uninterrupted
      // wine-red surface behind the lettering.
      float plate=1.-smoothstep(-10.,-5.,plaqueShadow);
      N=normalize(mix(N,normalize(vN),plate*garnet));
      r=mix(r,.43,plate*garnet);
      float lake=smoothstep(264.,269.,radius)*(1.-smoothstep(332.,339.,radius));
      vec2 radial=dial/max(radius,1.);
      N=normalize(N+lake*enamel*.16*radial.x*T+lake*enamel*.16*radial.y*B);
      vec2 plaque=(at-vec2(312.5,999.5))/vec2(400.,68.);
      if(all(greaterThan(plaque,vec2(.01)))&&all(lessThan(plaque,vec2(.99)))){
         vec3 ink=texture2D(inscription,plaque).rgb;
         vec2 slope=(ink.rg-vec2(.502))*2.;
         float border=length(slope);
         N=normalize(N+.71*(T*slope.x+B*slope.y));
         c=mix(c*(1.-.49*border),vec3(1.,.882,.61),ink.b);
         m=mix(m,.68,ink.b);
         r=mix(r,.29,ink.b);
      }
    #endif
    float ferr=clamp(1.-abs(dot(N,V)),0.,1.);
    float f=ferr*ferr*ferr;
    vec3 R=reflect(-V,N);
    float emb=max(-mood,0.);
    float cold=max(mood,0.);
    vec3 warm=mix(vec3(1.,.876,.704),vec3(1.,.55,.246),emb);
    warm=mix(warm,vec3(.69,.85,1.),cold);
    vec3 blue=mix(vec3(.625,.797,1.),vec3(.33,.51,.84),cold);
    blue=mix(blue,vec3(1.,.68,.37),emb*.7);
    vec3 L=normalize(vec3(-.72+sweep*.24,.79,.78));
    vec3 F=normalize(vec3(.76,-.07,.72));
    vec3 U=normalize(vec3(.25,.68,-.68));
    float ndl=max(0.,dot(N,L));
    float ndf=max(0.,dot(N,F));
    vec3 lam=vec3(.54,.51,.5)+.57*ndl*warm+.29*ndf*blue+max(.0,dot(N,U))*blue*.28;
    lam+=vec3(.33,.113,.04)*emb*max(0.,(.19-N.y))*(1.+.04*glow);
    float width=r*r;
    float sharp=1./max(.014,width);
    float sky=smoothstep(-.2,.65,R.y);
    // broad sky, reflected doorway and high strips from the sides
    vec3 env=vec3(.38,.343,.315)+sky*blue*.365;
    env+=warm*spec(R,L,4.)*.52 + blue*spec(R,F,6.)*.31;
    env+=.19*vec3(1.,.635,.315)*max(.0,-R.y);
    vec3 hot=2.1*spec(R,L,4.*sharp)*warm;
    hot+=1.36*spec(R,F,5.*sharp)*blue;
    hot+=2.74*spec(R,U,2.4*sharp)*blue;
    float lft=exp1((R.x+.65-.147*R.y-sweep*.26)/(.044+.46*width))*exp1((R.y-.26)/.85)*smoothstep(-.21,.38,R.z);
    float side=exp1((R.x-.86+.038*R.y)/(.045+.4*width))*exp1(R.y/.75);
    float top=exp1((R.y-.89+.12*R.x)/(.024+.47*width))*exp1((R.z-.07)/.56);
    hot+=warm*lft*1.78+blue*side*1.47+warm*top*1.7;
    hot+=vec3(1.,.596,.258)*spec(R,vec3(-.4,-.92,.1),26.)*(.76+emb*(1.+.049*glow));
    hot*=1.32-.97*r;
    vec3 color=pow(max(c,vec3(.001)),vec3(2.12));
    vec3 light=color*mix(lam,.23*lam+env,m);
    light+=hot*(.019+(.015*(1.-r))+.6*m*color);
    light+=f*(.051+.108*m)*(.7*env+hot);
    light*=ao;
    #ifdef REVERSE
      // A soft travelling reflection across the enamel, away from the
      // lettering. The central recess is darker than the outer chapter ring.
      float streak=exp1((R.x+.37*R.y+.28-sweep*.6)/.235);
      light+=enamel*(.13*lake+.065)*vec3(.15,.71,.84)*streak;
      light*=1.-.23*gilt*(1.-ndl);
      light+=hot*.12*gilt*color;
      vec2 ruby=(at-vec2(512.,785.))/17.;
      float cabochon=1.-smoothstep(.83,1.,length(ruby));
      light+=cabochon*vec3(.41,.013,.002)*spot(ruby+vec2(.13,-.45),.65);
      light+=cabochon*warm*.92*spot(ruby-vec2(-.29,.34)-.28*N.xy,.2);
    #endif
    #ifdef RIBBON
      // Velvet has a wide fibre sheen at grazing angles. Keep the woven
      // thread highlights warm, with much less gloss than solid metal.
      vec3 nap=vec3(.33,.062,.072)*ferr*ferr*(.51+.65*ndl+.32*ndf);
      vec3 diffuse=color*(.33+.87*ndl*warm+.29*ndf*blue);
      light=mix(light,ao*(diffuse+nap),clothBody);
      light+=cloth*gilt*vec3(.065,.04,.019)*ndl;
    #endif
    #ifdef SELVEDGE
      light=vec3(.089,.004,.008)*lam+.12*f*vec3(.8,.19,.21);
    #endif
    #ifdef FIRES
      vec3 e=texture2D(lighttex,vUV).rgb;
      float w=.93+glow*.05;
      light+=e*e*vec3(.83,.56,.26)*w;
      vec2 p=vec2(abs(vL.x),vL.y)+vec2(-110.,187.);
      float candles=spot(p,36.)+.58*spot(p+vec2(-21.,21.),19.)+.58*spot(p+vec2(21.,21.),19.);
      light+=vec3(.325,.125,.02)*candles*w;
    #endif
    #ifdef CRYSTAL
      vec2 p=vL.xy-vec2(0.,388.);
      vec2 pp=p/48.+.19*N.xy;
      float core=spot(pp+vec2(.07,-.04),.7);
      float facet=sin(14.*pp.x-6.*pp.y+time*.36)*sin(9.*pp.y+pp.x*15.);
      light+=vec3(1.,.244,.006)*core*(1.55+facet*.44+glow*.07);
      light+=.185*hot;
    #endif
    #ifdef QUARTZ
      light+=.105*hot+.035*vec3(.52,.77,.71);
    #endif
    light*=mix(1.09,.77,max(emb,cold));
    vec3 rgb=pow(max(silk(light),vec3(.000001)),vec3(.463));
    gl_FragColor=vec4(rgb,1.);
}
