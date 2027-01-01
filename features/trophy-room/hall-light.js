import * as T from 'three';
import { paint, randomSource } from './hall-materials.js';

export function halo() {
  return paint(128,128,c=>{
    const radial=c.createRadialGradient(64,64,0,64,64,64);
    for(const [offset,a] of [[0,1],[.09,.79],[.23,.38],[.47,.15],[.81,.035],[1,0]]) {
      radial.addColorStop(offset,'rgba(255,255,255,'+a+')');
    }
    c.fillStyle=radial;
    c.fillRect(0,0,128,128);
  });
}

function plume() {
  // Turbulent tongues at three scales. The field moves upward inside the bowl
  // silhouette and falls off at the sides so adjacent sheets can overlap.
  return new T.ShaderMaterial({
    uniforms:{time:{value:0}},transparent:true,side:T.DoubleSide,
    depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 vUv; uniform float time;
      float hash(vec2 p) {return fract(sin(dot(p,vec2(12.37,41.59)))*9321.23);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
          mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float y=vUv.y;
        vec2 p=vec2(7.*vUv.x,4.*y-time*2.9);
        float x=vUv.x-.5+.13*y*sin(9.*y-time*4.);
        float n=noise(p)*.71+noise(p*2.3)*.35+noise(p*5.)*.18;
        float f=clamp(1.38*(1.-y)-3.5*abs(x)+n*1.35-1.,0.,1.);
        gl_FragColor=vec4(1.,.085+f*.49,f*f*.23,f*.88*(1.-smoothstep(.72,1.,y)));
      }`,
  });
}

export function makeFirelight(scene,fires,flames) {
  const rand=randomSource(471);
  const texture=halo();
  const group=new T.Group();
  scene.add(group);
  const hemi=new T.HemisphereLight(0x79aaf7,0xa06346,.29);
  const sun=new T.DirectionalLight(0xffce97,.56);
  sun.position.set(-4,7,5);
  const rim=new T.DirectionalLight(0x70bfff,1.07);
  rim.position.set(1,5,-6);
  group.add(hemi,sun,rim);
  function glow(x,y,z,color,w,h,opacity) {
    const spark = new T.Sprite(new T.SpriteMaterial({
      map:texture,color,transparent:true,blending:T.AdditiveBlending,
      opacity,depthWrite:false,toneMapped:false,
    }));
    spark.position.set(x,y,z);spark.scale.set(w,h,1);spark.renderOrder=3;
    group.add(spark);
    return spark;
  }
  const fire=plume();
  const bowls=fires.map(([x,y,z,r],i)=>{
    const flame = new T.Group();
    for(let n=0;n<3;n++) {
      const strip = new T.Mesh(new T.PlaneGeometry(2.56*r,2.88*r),fire);
      strip.rotation.y=n*Math.PI/3+.18;
      strip.position.y=r*1.39;
      flame.add(strip);
    }
    group.add(flame);flame.position.set(x,y,z);
    const bloom=glow(x,y+.22,z+.08,0xff4a02,2.7,3.5,.67);
    glow(x,y+.1,z+.13,0xff7108,1.38,1.18,.48);
    const light=new T.PointLight(0xff4706,3.8,6,1.75);
    light.position.set(x,y+.44,z);
    group.add(light);
    return {light,bloom,flame,i};
  });
  const candles=new T.BufferGeometry();
  candles.setAttribute('position',new T.Float32BufferAttribute(flames.flat(),3));
  group.add(new T.Points(candles,new T.PointsMaterial({
    size:.65,map:texture,color:0xff9f40,opacity:.67,transparent:true,
    depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
  })));

  const mist=paint(256,256,(c,w,h)=>{
    for(let i=0;i<w;i++){
      const shade=c.createLinearGradient(0,0,0,h);
      const a=(.6*rand()+.4)*Math.sin(i/w*Math.PI)**3;
      shade.addColorStop(0,'rgba(223,247,255,0)');
      shade.addColorStop(.15,'rgba(223,247,255,'+a+')');
      shade.addColorStop(.93,'rgba(159,216,255,0)');
      c.fillStyle=shade;c.fillRect(i,0,1,h);
    }
  });
  for(const s of [-1,0,1]) {
    const x=s*5.09, z=s===0?-5.73:-3.86;
    const h=s===0?7.04:6.64;
    glow(x,h,z,0x419bf8,8,7,.30);
    const shaft=new T.PlaneGeometry(1,1);
    const pos=shaft.attributes.position;
    for(let i=0;i<4;i++){
      const high=pos.getY(i)>.0;
      pos.setXYZ(i, x+pos.getX(i)*(high?2.4:5.7)+(high?.25:-2.7),high?h+1.3:-.7,z+(high?0:4.7));
    }
    const beam=new T.Mesh(shaft,new T.MeshBasicMaterial({map:mist,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.24,side:T.DoubleSide}));
    beam.renderOrder=1;group.add(beam);
  }

  const dustCount=680;
  const particles=new T.BufferGeometry();
  const points=new Float32Array(dustCount*3);
  const colors=[];
  for(let i=0;i<dustCount;i++) {
    const gold = i<180||rand()>.6;
    colors.push(...(gold?[1.7,.81,.19]:[.67,.9,1.45]));
  }
  particles.setAttribute('position',new T.BufferAttribute(points,3));
  particles.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const dust=new T.Points(particles,new T.PointsMaterial({
    vertexColors:true,size:.068,transparent:true,map:texture,opacity:.86,
    depthWrite:false,blending:T.AdditiveBlending,
  }));
  dust.frustumCulled=false;
  group.add(dust);
  const origins=Array.from({length:dustCount},(_,i)=>
    i<180 ? fires[i%4] : [(rand()-.5)*15,0,rand()*10-5.8]);
  const phases=origins.map(()=>rand());
  return {
    quality(mode){
      dust.visible=mode!=='basic';
      particles.setDrawRange(0,mode==='max'?dustCount:340);
    },
    update(t){
      fire.uniforms.time.value=t;
      for(const {light,bloom,flame,i} of bowls) {
        const d=Math.sin(t*7+i)*.09+Math.sin(t*14.1+i)*.05+Math.cos(t*2.7+i)*.15;
        flame.scale.y=.94+d;
        bloom.material.opacity=.41+d*.32;
        light.intensity=2.1+d;
      }
      if(!dust.visible)return;
      for(let i=0;i<dustCount;i++){
        const [x,y,z]=origins[i], ember=i<180;
        const age=(phases[i]+t*(ember?.33:.021))%1;
        points[i*3]=x+Math.sin(i+t*(ember?2:.53))*(ember?.25:.52);
        points[i*3+1]=y+age*(ember?1.8:7.5);
        points[i*3+2]=z+Math.cos(i+t*.24)*.29;
      }
      particles.attributes.position.needsUpdate=true;
    },
    dispose(){texture.dispose();mist.dispose()},
  };
}
