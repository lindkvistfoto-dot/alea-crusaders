// Only local aliases and GPU descriptors. Never export labels, URLs,
// image contents, Pixi UIDs or references to a live resource.
const formats=new Set(['rgba8unorm','bgra8unorm','rgba8unorm-srgb','bgra8unorm-srgb',
  'rgba16float','rgba32float','r8unorm','r32float','depth24plus','depth24plus-stencil8','depth32float']);
// Closed vocabulary only. Never infer a category from a user-controlled label.
const categories=new WeakMap();
export function stageTexture(source,part){
  if(['mist','vignette','sky','floor','coin'].includes(part))categories.set(source,part);
  return source;
}
// Tag at load, before either a warm pass or a foreground draw can win.
// Only annotate model-owned image buffers, never tiny shared defaults,
// the material store, or a texture identified by a user-controlled name.
const rigs=new Set(['lyra','astrid','evalin','guard','grave','fire']);
export function actorTextures(node,model){
  if(!rigs.has(model))return;
  function tag(mesh){
    if(mesh.geometry)for(const texture of mesh.material?._textures??[]){
      const s=texture?.source;
      if(s?.pixelWidth>1&&s.pixelHeight>1&&!categories.has(s))categories.set(s,model);
    }
    for(const child of mesh.children??[])tag(child);
  }
  try{tag(node);}catch{/* Diagnostics cannot block an actor load. */}
}
const methods=new Set(['image','buffer','compressed','video','cube']);
const size=value=>Number.isSafeInteger(value)&&value>0&&value<=65536?value:0;
export function textureTrace(origin){
  const ids=new WeakMap(),top=[];
  let serial=0;
  function record(source,start,end,lens,warm,material,resize=false,pulse){
    if(!source||typeof source!=='object'||!Number.isFinite(start)||!Number.isFinite(end)||start<origin||end<start)return;
    if(!ids.has(source))ids.set(source,++serial);
    const ms=end-start;
    if(ms<1||top.length===8&&ms<=top[7].ms)return;
    const {pixelWidth,pixelHeight,format,uploadMethodId,sampleCount,mipLevelCount}=source;
    const kind=material?'material':methods.has(uploadMethodId)?uploadMethodId:'gpu';
    const entry={id:ids.get(source),at:start-origin,ms,lens:!!lens,warm:!!warm,kind,
      width:size(pixelWidth),height:size(pixelHeight),format:formats.has(format)?format:'–',
      samples:size(sampleCount),mips:size(mipLevelCount)};
    const part=categories.get(source);
    if(part)entry.part=part;
    if(resize===true)entry.resize=true;
    if(Number.isSafeInteger(pulse)&&pulse>0)entry.pulse=pulse;
    top.push(entry);
    top.sort((a,b)=>b.ms-a.ms);
    if(top.length>8)top.pop();
  }
  return {record,read:()=>top.map(row=>({...row}))};
}
