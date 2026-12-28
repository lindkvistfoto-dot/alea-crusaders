import * as T from 'three';

export const BASE = 90 * .3048;
export const SIDE = BASE / Math.SQRT2;
export const RUBBER = 60.5 * .3048;
export const MOUND = .254;
const TAU = 2 * Math.PI;
const arc = (a, r) => [Math.sin(a) * r, -Math.cos(a) * r];
const fence = a => 98 + 23.92 * Math.cos(2 * a);

function surface(renderer) {
  const c = document.createElement('canvas');
  const scale = Math.min(16, renderer.capabilities.maxTextureSize / 256);
  c.width = 256 * scale;
  c.height = 192 * scale;
  const g = c.getContext('2d');
  g.setTransform(scale, 0, 0, scale, c.width / 2, 154 * scale);
  let seed = 19;
  const rnd = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  function paint(color) { g.fillStyle = color; g.fill(); }
  function disk(x,z,r,color) {
    g.beginPath(); g.arc(x,z,r,0,TAU); paint(color);
  }
  function path(vertices) {
    g.beginPath();
    for (const [x,z] of vertices) g.lineTo(x,z);
  }
  function line(points, color, width) {
    path(points); g.strokeStyle = color; g.lineWidth = width; g.stroke();
  }
  const clay = '#b36d46';
  g.fillStyle = '#446e35'; g.fillRect(-128,-154,256,192);
  // Alternating mower passes. Keep the centre line visible in the long lens.
  for (const rotation of [Math.PI / 4, -Math.PI / 4]) {
    g.save(); g.rotate(rotation);
    g.fillStyle = 'rgba(171,218,101,.115)';
    for (let x = -180; x < 180; x += 11) {
      g.fillRect(x,-180,5.5,360);
      g.fillStyle = 'rgba(217,222,141,.068)';
      g.fillRect(x,-180,.13,360);
      g.fillStyle = 'rgba(171,218,101,.115)';
    }
    g.restore();
  }
  const warning = [];
  for (let i=0; i<=180; i++) {
    const a = i * Math.PI / 360 - Math.PI / 4;
    warning.push(arc(a,fence(a)-1.5));
  }
  line(warning, '#ac6846', 6.1);
  line([warning[0],[-68,-45],[-10,12.9],[10,12.9],[68,-45],warning.at(-1)], '#a66643',3.5);
  const a = SIDE;
  // Raked infield with an arc around the pitching rubber and grass cutout.
  const x = RUBBER / 2 + Math.sqrt((29.1**2 - RUBBER**2 / 2) / 2);
  const t = Math.atan2(x, x - RUBBER);
  const clayEdge = [[-a,-a],[-x,-x]];
  for(let i=0;i<=120;i++){
    const [dx,dz] = arc(t*(i/60-1),29.1);
    clayEdge.push([dx,dz-RUBBER]);
  }
  clayEdge.push([a,-a],[a-2,-a-1.6],[0,-a*2+3],[-a+2,-a-1.6]);
  paintPath(clayEdge,clay);
  function paintPath(points, color){path(points);paint(color);}
  for(const sign of [-1,1]){
    const end=[sign*a,-a];
    line([[0,0],end],clay,1.55);
    line([end,[0,-2*a]],clay,4.35);
    disk(...end,3.8,clay);
    disk(sign*11,2,1.53,clay);
    line([[0,0],end],'rgba(240,181,125,.22)',.84);
    line([end,[0,-2*a]],'rgba(240,181,125,.20)',1.55);
  }
  disk(0,-2*a,3.5,clay);
  disk(0,-RUBBER,2.94,clay);
  disk(0,-.1,3.96,clay);
  for (let i=0;i<14500;i++){
    let [x,z] = i%2?[rnd()*88-44,rnd()*43-45]:[rnd()*80-40,rnd()*70-92];
    disk(x,z,rnd()*.85, i%3?'rgba(248,216,122,.022)':'rgba(34,54,30,.035)');
  }
  for(const [x,z] of [[a,-a],[-a,-a],[0,-2*a],[0,0]]){
    const haze=g.createRadialGradient(x,z,.1,x,z,2.3);
    haze.addColorStop(0,'rgba(122,50,24,.4)'); haze.addColorStop(1,'rgba(139,53,32,0)');
    disk(x,z,2.3,haze);
    for(let i=0;i<130;i++){
      const dx=x+(rnd()-.5)*2.1,dz=z+(rnd()-.5)*2.5;
      line([[dx,dz],[dx+rnd()*.25,dz-rnd()*.22]],i%2?'#96523545':'#f3bf8540',rnd()*.11);
    }
  }
  for(const s of [-1,1]){
    line([[s*.216,-.216],[s*69.30,-69.30]], '#fff8dd',.116);
    g.save();
    g.translate(s*14,-10.8);g.rotate(-s*Math.PI/4);
    line([[0,1.5],[0,-1.5],[s*.9,-1.5]], '#f9f6dd',.09);
    g.restore();
    g.strokeStyle='#fffae5';g.lineWidth=.066;
    g.strokeRect(s*.368,-1.13,s*1.22,1.83);
  }
  line([[-.55,.70],[-.55,2.33],[.55,2.33],[.55,.70]],'#fff9e6',.062);
  line([[10.35,-9.04],[20.03,-18.72]],'#f6f5dd',.085);
  // Texture the entire material once, with deterministic fine grass/gravel.
  const pixels = g.getImageData(0,0,c.width,c.height);
  const p = pixels.data;
  for(let i=0;i<p.length;i+=4){
    const d = (rnd()+rnd()-1)*31;
    p[i]+=d; p[i+1]+=d; p[i+2]+=d*.73;
  }
  g.putImageData(pixels,0,0);
  const tex = new T.CanvasTexture(c);
  tex.encoding = T.sRGBEncoding;
  tex.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function buildField(scene, renderer) {
  const material = new T.MeshLambertMaterial({map:surface(renderer)});
  const grain=document.createElement('canvas');
  grain.width=grain.height=512;
  const g=grain.getContext('2d');
  const noise=g.createImageData(512,512);
  let seed=5;
  for(let i=0;i<noise.data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const value=134+Math.floor(seed*112/4294967296);
    noise.data.set([value,value,value,255],i);
  }
  g.putImageData(noise,0,0);
  const detail=new T.CanvasTexture(grain);
  detail.wrapS=detail.wrapT=T.RepeatWrapping;
  detail.anisotropy=4;
  material.onBeforeCompile=shader=>{
    shader.uniforms.grains={value:detail};
    shader.fragmentShader='uniform sampler2D grains;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      diffuseColor.rgb *= texture2D(grains,vUv * vec2(43.,32.)).r*1.3;
    `);
  };
  const turf = new T.Mesh(new T.PlaneGeometry(256,192),material);
  turf.rotation.x=-Math.PI/2;
  turf.position.z=-58;
  turf.receiveShadow=true;
  scene.add(turf);
  const rubber = new T.MeshStandardMaterial({ color:0xfff9ea, roughness:.91 });
  function base(x,y,z,w,h,d,angle=0) {
    const m = new T.Mesh(new T.BoxGeometry(w,h,d),rubber);
    m.rotation.y=angle;
    m.position.set(x,y,z);
    m.receiveShadow=m.castShadow=true;
    scene.add(m);
  }
  for(const s of [-1,1]) base(s*(SIDE-.32),.046,-SIDE,.4572,.092,.4572,Math.PI/4);
  base(0,.046,-2*SIDE,.4572,.092,.4572,Math.PI/4);
  const home = new T.Shape();
  home.moveTo(0,0);
  for(const [x,z] of [[-.216,.216],[-.216,.432],[.216,.432],[.216,.216]]) home.lineTo(x,z);
  const plate = new T.Mesh(new T.ShapeGeometry(home),rubber);
  plate.rotation.x=-Math.PI/2;
  plate.position.y=.006;
  plate.receiveShadow=true;
  scene.add(plate);
  const hill = new T.CylinderGeometry(.76,2.75,MOUND+.004,72);
  // Project the same clay into the mound so it meets the infield seamlessly.
  const {uv,position}=hill.attributes;
  for(let i=0;i<uv.count;i++){
    uv.setXY(i,.5+position.getX(i)/256,1-(154-RUBBER+.24+position.getZ(i))/192);
  }
  const mound = new T.Mesh(hill,material);
  mound.position.set(0,MOUND/2-.002,-RUBBER+.24);
  mound.receiveShadow=true;
  scene.add(mound);
  base(0,MOUND+.009,-RUBBER-.076,.61,.018,.1524);
}

export function sunlight(scene) {
  const sky = new T.Mesh(new T.SphereGeometry(425,48,26),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 d;
    void main() { d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 d;
    float hash(vec2 p){return fract(sin(dot(mod(p,1000.),vec2(12.9898,78.233)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
    }
    void main() {
      vec3 v=normalize(d);
      float h=max(.0,v.y);
      vec3 col=mix(vec3(.99,.88,.68),vec3(.39,.69,.88),smoothstep(.0,.32,h));
      col=mix(col,vec3(.085,.29,.57),smoothstep(.19,.89,h));
      vec2 q=v.xz*1.55/max(.09,h);
      float n=.54*noise(q)+.26*noise(q*2.7)+.13*noise(q*6.6)+.07*noise(q*14.);
      col=mix(col,vec3(1.,.98,.93),.86*smoothstep(.48,.78,n)*smoothstep(.0,.14,h));
      col+=vec3(.35,.25,.13)*pow(max(0.,dot(v,normalize(vec3(-.72,.44,-.4)))),12.);
      gl_FragColor=vec4(col,1.);
    }`
  }));
  sky.renderOrder=-5;
  scene.add(sky);
  scene.fog = new T.FogExp2(0xe4eada, .0029);
  scene.add(new T.HemisphereLight(0xfff9ed,0xccbea1,.79));
  const sun = new T.DirectionalLight(0xffebc6,1.14);
  sun.position.set(-65,69,-50);
  sun.target.position.set(0,0,-20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera, {left:-32,right:32,top:32,bottom:-32,near:36,far:160});
  sun.shadow.normalBias=.018;
  sun.shadow.bias=-.00014;
  scene.add(sun,sun.target);
  return sky;
}
