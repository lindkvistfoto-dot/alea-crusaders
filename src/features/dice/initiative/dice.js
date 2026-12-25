// The tray's original D10 and numeral atlas, loaded once per encounter.
// One transparent layer for all dice keeps WebGL off the Canvas2D readback path.
import * as T from 'three';
import motion from './motion.json' with {type:'json'};

const V=T.Vector3, Q=T.Quaternion;
const up=new V(0,0,1);
const point=(mesh,i)=>new V(mesh.positions[3*i],mesh.positions[3*i+2],mesh.positions[3*i+1]);

// The same handedness change as scripts/render-dice-picker.py.
export function trayModel(data,type='d10'){
  const body=data.meshes.find(m=>m.name===type);
  const collider=data.meshes.find(m=>m.name===type+'_collider');
  const geometry=new T.BufferGeometry();
  for(const [name,array,k] of [['position',body.positions,10],['normal',body.normals,1]]){
    const xyz=[];
    for(let i=0;i<array.length;i+=3)xyz.push(array[i]*k,array[i+2]*k,array[i+1]*k);
    geometry.setAttribute(name,new T.Float32BufferAttribute(xyz,3));
  }
  geometry.setAttribute('uv',new T.Float32BufferAttribute(body.uvs,2));
  const indices=[];
  for(let i=0;i<body.indices.length;i+=3){
    const [a,b,c]=body.indices.slice(i,i+3);
    const origin=point(body,a);
    const normal=point(body,b).sub(origin).cross(point(body,c).sub(origin));
    const outward=new V().fromBufferAttribute(geometry.attributes.normal,a);
    indices.push(...(normal.dot(outward)>0?[a,b,c]:[a,c,b]));
  }
  geometry.setIndex(indices);

  // For each recorded value, orient its actual face toward the camera.
  const faces=new Map();
  for(const [index,value] of Object.entries(data.colliderFaceMap[type])){
    if(faces.has(value))continue;
    const points=collider.indices.slice(3*index,3*index+3).map(i=>point(collider,i));
    const [a,b,c]=points;
    const z=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if(z.dot(a)<0)z.negate();
    const y=points.sort((p,q)=>Math.abs(q.z)-Math.abs(p.z))[0].clone().projectOnPlane(z).normalize();
    const basis=new T.Matrix4().makeBasis(new V().crossVectors(y,z),y,z);
    faces.set(value,new Q().setFromRotationMatrix(basis).invert());
  }
  return {geometry,faces};
}

function sample(frame){return new Q().fromArray(frame,3).normalize();}
export function orientation(face,index,seconds){
  const frames=motion[index%motion.length];
  const n=Math.max(0,Math.min(1,seconds/.78))*(frames.length-1);
  const a=frames[Math.floor(n)],b=frames[Math.ceil(n)],u=n%1;
  const angle=[-.115,.10,-.06,.08,-.14,.085][index%6];
  const rotation=sample(a).slerp(sample(b),u)
    .multiply(new Q().setFromAxisAngle(up,angle)).multiply(face);
  if(seconds<0)rotation.premultiply(new Q().setFromEuler(
    new T.Euler(seconds*1.52,seconds*(index%2?.84:-1.32),seconds*(.82+.24*(index%6)))));
  const at=i=>a[i]+(b[i]-a[i])*u;
  return {rotation,x:at(0),y:at(1),height:Math.max(0,at(2)-32)};
}

// The tray atlas prints neighbouring faces at different angles. Turn each
// resolved face upright about the viewing axis, never onto another value.
const lettering={
  d6:[-135,45,-135,135,-135,-135],
  d8:[135,135,135,135,135,135,135,135],
  d20:[-120,0,0,0,0,0,0,-120,-120,0,120,0,120,0,-120,0,-120,120,-120,120]
};
export function replayRotation(type,value,face,index,seconds,pose=orientation(face,index,seconds)){
  const q=pose.rotation;
  // A tetrahedron reads at the apex opposite the supporting face.
  if(type==='d4')return q.premultiply(new Q().setFromAxisAngle(new V(1,0,0),Math.PI+.58)).premultiply(new Q().setFromAxisAngle(up,Math.PI));
  const degrees=lettering[type]?.[value-1]||0;
  if(degrees)q.premultiply(new Q().setFromAxisAngle(up,degrees*Math.PI/180));
  return q;
}

export async function makeDice(){
  const url=file=>new URL('alea-dicebox-assets-v1.1.4/assets/dice-box/themes/default/'+file,document.baseURI);
  const image=async file=>{
    const img=new Image();
    img.src=url(file);
    await img.decode();
    return img;
  };
  const [data,atlas,normal,specular]=await Promise.all([
    fetch(url('default.json')).then(r=>r.json()),image('diffuse-light.png'),image('normal.png'),image('specular.jpg')
  ]);
  const models=new Map();
  function model(type){
    if(!models.has(type))models.set(type,trayModel(data,type));
    return models.get(type);
  }
  const {geometry,faces}=model('d10');
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
  renderer.outputEncoding=T.sRGBEncoding;
  renderer.setClearColor(0,0);
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-540,540,540,-540,1,1600);
  camera.position.z=800;
  scene.add(new T.AmbientLight(0xfff8ef,.195));
  function lamp(color,strength,x,y,z){
    const light=new T.DirectionalLight(color,strength);
    light.position.set(x,y,z);
    scene.add(light);
  }
  lamp(0xfff8ec,1.18,-5,2.2,6.6);
  lamp(0xf1edff,.155,5,1.2,3);
  lamp(0xffd791,.39,1,6,-3);

  const texture=img=>{const tex=new T.Texture(img);tex.needsUpdate=true;return tex;};
  const normalMap=texture(normal), specularMap=texture(specular);
  const palette=new Map();
  function material(color){
    if(!palette.has(color)){
      const skin=document.createElement('canvas');
      skin.width=skin.height=512;
      const ctx=skin.getContext('2d');
      ctx.drawImage(atlas,0,0,512,512);
      ctx.globalCompositeOperation='source-in';ctx.fillStyle='#ffefcc';ctx.fillRect(0,0,512,512);
      ctx.globalCompositeOperation='destination-over';ctx.fillStyle=color;ctx.fillRect(0,0,512,512);
      const map=texture(skin);
      map.encoding=T.sRGBEncoding;
      palette.set(color,new T.MeshPhongMaterial({map,normalMap,specularMap,
        normalScale:new T.Vector2(.29,.29),specular:0x171610,shininess:40,transparent:true}));
    }
    return palette.get(color);
  }
  const dice=[];
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-hidden','true');
  canvas.className='arcane-initiative-dice';
  return {
    canvas,
    attach(host,entries,side,height=side){
      const half=540*side/height;
      camera.left=-half;camera.right=half;camera.updateProjectionMatrix();
      if(canvas.width!==side||canvas.height!==height)renderer.setSize(side,height,false);
      for(const mesh of dice)mesh.visible=false;
      entries.forEach((entry,i)=>{
        if(!dice[i]){
          const mesh=new T.Mesh(geometry,material(entry.base));
          // Reuse the textures but animate opacity independently for each actor.
          mesh.material=mesh.material.clone();
          dice.push(mesh);
          scene.add(mesh);
        }
        const mesh=dice[i];
        mesh.geometry=model(entry.type||'d10').geometry;
        mesh.material.map=material(entry.base).map;
        mesh.material.opacity=0;
        mesh.visible=true;
      });
      host.append(canvas);
    },
    pose(i,die,t,x,y,size,opacity){
      const mesh=dice[i];
      const {rotation,x:dx,y:dy,height}=orientation(faces.get(die),i,t);
      const k=Math.min(1,Math.max(0,t/.13));
      x+=(dx*(.12+.78*k)-height*.11)*size/67;
      y+=(-dy*(.11+.69*k)-height*.18)*size/67;
      mesh.quaternion.copy(rotation);
      mesh.position.set(x-540,540-y,0);
      mesh.scale.setScalar(size*1.08*(1+height/820));
      mesh.material.opacity=opacity;
      return {x,y};
    },
    // A public replay never calls DiceBox.roll. The requested face is the
    // authoritative result. While waiting, show only a spinning, unsettled die.
    replay(entries,time,rolling){
      const n=entries.length;
      entries.forEach(({type,value},i)=>{
        const mesh=dice[i];
        const face=model(type).faces.get(value);
        if(!face)throw Error('Missing replay face');
        const t=Math.min(1,time/245);
        const seconds=rolling?-time/170:t*.78;
        const pose=orientation(face,i,seconds);
        const rotation=replayRotation(type,value,face,i,seconds,pose);
        const jump=rolling?0:Math.min(1,pose.height/90)*(1-t);
        mesh.quaternion.copy(rotation);
        mesh.position.set((i-(n-1)/2)*1080+(rolling?0:170*(1-t)**2),jump*125,0);
        mesh.scale.setScalar(356*(1+jump*.09));
        mesh.material.opacity=rolling ? .92 : 1;
      });
      renderer.render(scene,camera);
    },
    render(){renderer.render(scene,camera);},
    lost(){return renderer.getContext().isContextLost();},
    dispose(){
      for(const mesh of dice)mesh.material.dispose();
      for(const mat of palette.values()){mat.map.dispose();mat.dispose();}
      normalMap.dispose();specularMap.dispose();
      for(const m of models.values())m.geometry.dispose();
      renderer.dispose();
      renderer.forceContextLoss();canvas.remove();
    }
  };
}
