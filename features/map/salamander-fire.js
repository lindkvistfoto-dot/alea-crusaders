// The same Pixi atlas drives every visible instance of the Standard pose.
// Keep it under the token's SVG so travel, occlusion and hit testing stay local.
import {Mesh, MeshGeometry, Shader, Texture, Ticker, WebGLRenderer} from 'pixi.js';
import fragment from './salamander-flame.glsl?raw';

import {ignite} from './salamander-ritual.js';
import {mapLayerVisibility} from './map-layer-visibility.js';

const columns=8, rows=6, frames=columns*rows;
const vertex=`
attribute vec2 aPosition;
attribute vec2 aUV;
varying vec2 vUV;
void main(){
    vUV=aUV;
    gl_Position=vec4(aPosition.x*2.-1.,1.-aPosition.y*2.,0.,1.);
}`;

async function bake(src){
  const image=new Image();
  image.crossOrigin='anonymous';
  image.src=src;
  await image.decode();
  const gpu=new WebGLRenderer();
  await gpu.init({width:columns*200,height:rows*320,backgroundAlpha:0});
  let texture,shader,geometry,mesh;
  try{
    texture=Texture.from(image,true);
    shader=Shader.from({gl:{vertex,fragment},resources:{
      uPose:texture.source,atlas:{uTiles:{value:[columns,rows],type:'vec2<f32>'}}
    }});
    geometry=new MeshGeometry();
    mesh=new Mesh({geometry,shader});
    gpu.render(mesh);
    // One asynchronous readback. No WebGL context, map repaint or network
    // request per animation frame, even for four simultaneous summons.
    const blob=await new Promise(resolve=>gpu.canvas.toBlob(resolve));
    if(!blob)throw Error('Flamtexturen kunde inte skapas.');
    return URL.createObjectURL(blob);
  }finally{
    mesh?.destroy();
    geometry?.destroy();
    shader?.destroy();
    texture?.destroy(true);
    // Passing true also releases global resources in use by Kartakademin.
    gpu.destroy();
  }
}

function createLayer(pose,url,opacity){
  const size=Number(pose.parentNode.dataset.fireSize);
  const layer=document.createElementNS(pose.namespaceURI,'svg');
  const sheet=document.createElementNS(pose.namespaceURI,'image');
  // Match the square pose inside renderEncounterSummon's .84 × 1.06 box.
  // Give the nested SVG a native viewport in token units, even without CSS.
  const width=size*.84;
  for(const [name,value] of Object.entries({
    x:-width/2,y:-size*.985-width*.51,width,height:width*1.6,
    preserveAspectRatio:'none',overflow:'hidden',opacity,'pointer-events':'none','aria-hidden':'true','data-living-fire':''
  }))layer.setAttribute(name,value);
  sheet.setAttribute('width',columns);
  sheet.setAttribute('height',rows);
  sheet.setAttribute('preserveAspectRatio','none');
  sheet.setAttribute('href',url);
  layer.append(sheet);
  pose.after(layer);
  return layer;
}

// There is one projected Standard pose and one board per document. A battle
// runs in its own iframe. Only retain the current pose's texture sheet.
let atlas, reduced, visibility, presentation, active=[];
// The shared scene hides the face with inline opacity. Only the worker
// fallback sets data-magic-active. Neither needs another SVG animation.
const covered=s=>presentation?.hidden||s.face?.style?.opacity==='0'||s.face?.dataset?.magicActive==='fire';
const ticker=new Ticker();
ticker.maxFPS=24;
function paint(){
  const now=performance.now(),time=now/2000;
  let running=false;
  for(let i=active.length-1;i>=0;i--){
    const s=active[i];
    if(!s.pose.isConnected){active.splice(i,1);continue;}
    // Keep the 2D layer ready for immediate fallback, skip hidden frames.
    if(covered(s))continue;
    if(s.ritual&&!s.ritual.draw(now,s.layer))s.ritual=null;
    if(s.ritual)running=true;
    if(!s.layer)continue;
    running=true;
    const frame=Math.floor((time*s.speed+s.phase)*frames)%frames;
    if(s.frame===frame)continue;
    s.frame=frame;
    s.layer.setAttribute('viewBox',frame%columns+' '+Math.floor(frame/columns)+' 1 1');
  }
  if(!running)ticker.stop();
}
ticker.add(paint);

function stop(){
  ticker.stop();
  for(const s of active){
    s.ritual?.finish();s.ritual=null;
    s.layer?.remove();s.layer=null;
  }
}

async function play(){
  stop();
  if(!active.length||reduced.matches||document.hidden){
    for(const s of active)if(s.cue)s.cue.cancelled=true;
    return;
  }
  // A warm 3D token already has the entire pose. Wait to build the
  // fallback atlas until at least one visible token really needs it.
  if(active.every(covered))return;
  // Start the circle on placement, even on a cold WebGL/texture cache.
  for(const s of active){
    if(!s.cue||s.cue.cancelled||covered(s))continue;
    s.ritual=ignite(s.pose,s.cue.start,s.phase*100,s.opacity);
  }
  if(active.some(s=>s.ritual)){paint();ticker.start();}
  const batch=active, src=batch[0].src;
  // Give the shared renderer two submissions to take ownership before
  // allocating a separate WebGL atlas for an already covered fire spirit.
  if(batch.some(s=>s.cue)&&typeof requestAnimationFrame==='function'){
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    if(batch!==active||batch.every(covered)||document.hidden||reduced.matches)return;
  }
  if(atlas?.src!==src){
    atlas?.ready.then(url=>{if(url)URL.revokeObjectURL(url);});
    // A blocked image or unavailable WebGL leaves the static pose and light.
    atlas={src,ready:bake(src).catch(()=>null)};
  }
  const url=await atlas.ready;
  if(!url||batch!==active||reduced.matches||document.hidden)return;
  for(const s of batch){
    if(!s.pose.isConnected||s.layer?.isConnected||covered(s))continue;
    s.layer=createLayer(s.pose,url,s.opacity);
    s.frame=-1;
  }
  paint();
  if(active.some(s=>!covered(s)))ticker.start();
}

export function syncFire(root,lights,motion=80,cues){
  stop();
  visibility?.disconnect();
  presentation?.disconnect();presentation=undefined;
  active=[];
  if(!lights.length||!motion||!root)return;
  if(!reduced){
    reduced=matchMedia('(prefers-reduced-motion: reduce)');
    reduced.addEventListener('change',play);
    document.addEventListener('visibilitychange',play);
  }
  const visible=new Set(lights.map(l=>l.id));
  for(const pose of root.querySelectorAll('[data-fire-size] > [data-summon-pose]')){
    const token=pose.closest('[data-token-id],[data-figure-id]');
    const id=token?.dataset.tokenId||token?.dataset.figureId;
    if(!id||!visible.has('summon:'+id))continue;
    const src=pose.querySelector('image')?.getAttribute('href');
    if(!src||(active.length&&active[0].src!==src))continue;
    // Keep the cadence stable through redraws, independent between siblings.
    let seed=0;
    for(const ch of id)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
    const face=pose.closest('[data-face]')||pose.closest('[data-icarus]');
    active.push({pose,face,src,cue:cues?.get(id),phase:seed/4294967296,speed:(.93+.14*(seed%97)/97)*(.6+motion/200),
      opacity:Math.min(1,motion/80)});
  }
  // The worker may yield to Pixi between redraws (quality change, slow
  // device, context loss). Reuse the cue start and never restart a ritual.
  if(active.length&&typeof MutationObserver==='function'){
    function refresh(){
      if(!active.length||document.hidden||reduced.matches)return;
      if(active.every(covered))return ticker.stop();
      if(active.some(s=>!covered(s)&&!s.layer))void play();
      else {paint();ticker.start();}
    }
    presentation=mapLayerVisibility(root,refresh);
    visibility??=new MutationObserver(refresh);
    for(const {face} of active){
      if(face)visibility.observe(face,{attributes:true,attributeFilter:['data-magic-active','style']});
    }
  }
  void play();
}
