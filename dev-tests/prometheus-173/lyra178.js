import {FlatMaterial,RenderPassBit} from '@pixi/3d';

// Lyra 139 has its own dual-quaternion palette. The ordinary rigid-joint
// optimization cannot see it. Keep the rig, palette bytes and ordering of
// the weighted products, skipping reads only when a weight is exactly zero.
const clothing=new Set(['hood','sjal','cloak','skirt','sleeves','belt','boots','lace']);
const row=(c,i)=>'samplePoseMapDirect(vec2<f32>(indices131.'+c+', '+(.125+.25*i)+'))';
const texel=(c,i)=>'textureLoad(uMaterialTexture1,vec2<i32>(lyra178Joint.'+c+','+i+'),0)';
function value(c,i,read){
  return '('+read(c,i)+'*65280.0+'+read(c,i+1)+'*255.0-vec4<f32>(32768.0))';
}
function terms(channels,read){
  return ['real131','dual131'].map((name,k)=>{
    const divisor=k?'2048.0':'32766.0';
    const sum=channels.map(c=>read(c,2*k)+'*(influence131.'+c+' / '+divisor+')').join('+');
    return 'let '+name+'='+sum+';';
  }).join('\n ');
}
// The eight MAX garments use immutable, non-interleaved weights. A
// completely unused channel can omit the read even on GPUs that flatten
// dynamic branches. An overview mesh reuses the same attribute buffer.
function weights(mesh){
  const attr=mesh.geometry?.attributes?.aWeight,data=attr?.buffer?.data;
  if(attr?.format!=='unorm8x4'||attr.offset||attr.stride!==4||
    !(data instanceof Uint8Array)||!data.length||data.length%4)return;
  const counts=[0,0,0,0],n=data.length/4;
  for(let i=0;i<data.length;i++)if(data[i])counts[i&3]++;
  return {slots:data.length,zeros:data.length-counts.reduce((a,b)=>a+b,0),
    modes:counts.map(v=>!v?'z':v===n?'a':'m').join('')};
}
function optimized(bit,hair,modes){
  const vertex=bit.gpu?.vertex,src=vertex?.beforeTransform;
  if(!src||bit.textures?.join(',')!=='poseMap,agxMap')return;
  const channels=[...(hair?'xy':'xyzw')];
  const old=terms(channels,(c,i)=>value(c,i,row));
  const indices=hair?'let indices131=vec4<f32>(4.5,6.5,0.,0.)/64.;':
    'let indices131=(input.aStudio*255.+vec4<f32>(.5))/64.;';
  if(!src.includes(old)||!src.includes(indices))return;
  // FlatMaterial has baseColor at slot 0. The untouched nearest RGBA8
  // pose texture at slot 1 packs high and low bytes on successive rows.
  // Read the same texel centres, including the sampler's edge clamp.
  const joints=hair?'vec4<i32>(4,6,0,0)':
    'min(vec4<i32>(input.aStudio*255.+vec4<f32>(.5)),vec4<i32>(63))';
  const loads=channels.map((c,i)=>{
    const vars=`
    var qr178${c}=vec4<f32>(0.);
    var qd178${c}=vec4<f32>(0.);`;
    if(modes[i]==='z')return vars;
    const fetch=`
      qr178${c}=${value(c,0,texel)};
      qd178${c}=${value(c,2,texel)};`;
    return vars+(modes[i]==='a'?fetch:`
    if(influence131.${c} != 0.0){${fetch}
    }`);
  }).join('');
  const beforeTransform=src.replace(indices,'let lyra178Joint='+joints+';')
    .replace(old,loads+'\n '+terms(channels,(c,i)=>(i?'qd178':'qr178')+c));
  const next={...vertex,beforeTransform};
  // This ribbon field is immediately overwritten by the actual rest
  // position, with no intervening users. Do not fetch it twice.
  if(hair&&next.end?.endsWith('output.vStudio=vec4<f32>(rest131,1.);'))
    next.end=next.end.replace('output.vStudio=textureLoad(uMaterialTexture0,loc+vec2<i32>(6,0),0);','');
  // A previously compiled bit can carry Pixi's cached shader identity.
  const clean=Object.fromEntries(Object.entries(bit).filter(([k])=>!k.startsWith('_')));
  return {...clean,name:bit.name+'_direct178_'+modes,gpu:{...bit.gpu,vertex:next}};
}
function validPalette(m){
  const src=m?.textures?.poseMap?.source;
  return m?.constructor===FlatMaterial&&src?.format==='rgba8unorm'&&src.pixelWidth===64&&src.pixelHeight===4&&
    src.style.minFilter==='nearest'&&src.style.magFilter==='nearest'&&
    src.style.addressModeU==='clamp-to-edge'&&src.style.addressModeV==='clamp-to-edge'&&!src.autoGenerateMipmaps;
}

const tally=()=>({frames:0,meshes:0,triangles:0,peakTriangles:0,colour:false,shadow:false,unsupported:0});
export function lyra178({hair=false,clothes=false}={}){
  const changed=new Map(),actors=new WeakMap(),compiled=new WeakMap();
  let active,checks,pending,closed=false;
  function reset(){
    active={hair:tally(),clothes:tally()};
    checks=[];pending=null;
  }
  reset();
  // Actor materials, unlike the decoded mesh arrays, are private to the
  // camera. Replace an immutable bit once per rig rather than invalidating
  // its shaders every frame. Uniform updates and original textures stay live.
  function prepare(actor){
    const records=[];
    for(const mesh of actor.node.children){
      if(!mesh.label?.startsWith('131/'))continue;
      const id=mesh.label.slice(4),strand=id==='hair';
      if(!(strand?hair:clothes&&clothing.has(id)))continue;
      const mat=mesh.material,key=strand?'hair':'clothes';
      if(!changed.has(mat)&&validPalette(mat)){
        const original=mat.extraBits,bit=original[0];
        const name='Lyra131_'+id+'_full_true_129Fire_'+(strand?'128C':'shape');
        // A shared material requires the general path for all users.
        const profile=!strand&&actor.node.children.filter(m=>m.material===mat).length===1?weights(mesh):null;
        const replacement=bit?.name===name&&optimized(bit,strand,profile?.modes??(strand?'mm':'mmmm'));
        if(replacement){
          const bits=[replacement,...original.slice(1)];
          changed.set(mat,{original,bits,profile});
          mat.extraBits=bits;
          mat._invalidateDescriptor();
        }
      }
      records.push({mesh,key,mat});
    }
    actors.set(actor,records);
    return records;
  }
  function inspectActor(actor,p){
    if(closed||p?.model!=='lyra'||p.background||!actor.node.visible)return;
    pending=actors.get(actor)??prepare(actor);
  }
  function beforeRender(){
    if(!pending||closed)return;
    const counts={hair:0,clothes:0};
    for(const {mesh,key,mat} of pending){
      if(!mesh.visible||!(mesh.renderPassMask&RenderPassBit.OPAQUE))continue;
      const t=active[key];
      if(mesh.material!==mat||changed.get(mat)?.bits!==mat.extraBits){
        t.unsupported++;
        continue;
      }
      const g=mesh.geometry;
      counts[key]+=(g.indexCount||g.indices.length)/3;
      t.meshes++;
      if(!t.colour||key==='clothes'&&!t.shadow)checks.push({mesh,t});
    }
    pending=null;
    for(const key of ['hair','clothes'])if(counts[key]){
      const t=active[key];
      t.frames++;
      t.triangles+=counts[key];
      t.peakTriangles=Math.max(t.peakTriangles,counts[key]);
    }
  }
  function verified(mesh,pass){
    const cache=mesh._passCache?.[pass],shader=cache?.mergedShader??cache?.shader;
    if(!shader)return false;
    if(!compiled.has(shader))compiled.set(shader,!!shader.gpuProgram?.vertex?.source.includes('let lyra178Joint='));
    return compiled.get(shader);
  }
  function afterRender(){
    for(const {mesh,t} of checks){
      t.colour||=verified(mesh,RenderPassBit.OPAQUE);
      t.shadow||=verified(mesh,RenderPassBit.SHADOW);
    }
    checks.length=0;
  }
  function stats(){
    const a=active.hair,b=active.clothes;
    const h=hair&&a.frames>0&&!a.unsupported&&a.colour;
    const c=clothes&&b.frames>0&&!b.unsupported&&b.colour&&b.shadow;
    let weightSlots=0,zeroSlots=0;
    for(const {profile} of changed.values())if(profile){
      weightSlots+=profile.slots;zeroSlots+=profile.zeros;
    }
    return {applied:(hair||clothes)&&(!hair||h)&&(!clothes||c),
      hair:{...a,applied:h},clothes:{...b,applied:c,weightSlots,zeroSlots}};
  }
  function destroy(){
    closed=true;pending=null;checks.length=0;
    for(const [mat,{original,bits}] of changed)if(!mat.destroyed&&mat.extraBits===bits){
      mat.extraBits=original;
      mat._invalidateDescriptor();
    }
    changed.clear();
  }
  return {inspectActor,beforeRender,afterRender,reset,stats,destroy};
}
