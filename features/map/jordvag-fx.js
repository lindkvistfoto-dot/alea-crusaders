import {Mesh,MeshGeometry,Shader,Texture,Ticker,WebGLRenderer} from 'pixi.js';
import fragment from './jordvag.glsl?raw';

// Bake the current cutout once. The silhouette stays in the token's own
// coordinate system, including discovery clipping, zoom and hit testing.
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
 image.crossOrigin='anonymous';image.src=src;await image.decode();
 const gpu=new WebGLRenderer();
 await gpu.init({width:Math.max(1,Math.round(384*image.width/image.height)),height:384,backgroundAlpha:0});
 let mesh,texture,shader,geometry;
 try{
  texture=Texture.from(image,true);
  shader=Shader.from({gl:{vertex,fragment},resources:{uPose:texture.source}});
  geometry=new MeshGeometry();mesh=new Mesh({geometry,shader});
  gpu.render(mesh);
  return gpu.canvas.toDataURL();
 }finally{
  mesh?.destroy();geometry?.destroy();shader?.destroy();texture?.destroy(true);gpu.destroy();
 }
}
function add(parent,name,attrs){
 const node=document.createElementNS('http://www.w3.org/2000/svg',name);
 for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
 parent.append(node);return node;
}
const tau=2*Math.PI;
function mount(root,s,cache){
 const {x,y,size}=root.dataset;
 const art=add(root,'g',{'data-jord-art':''});
 for(const child of [...root.children])if(child!==art)art.append(child);
 const img=[...art.querySelectorAll('image')].find(i=>!i.closest('defs,clipPath,mask'));
 const src=img?.getAttribute('href')||img?.getAttribute('xlink:href');
 if(src){
  if(!cache.has(src)){
   if(cache.size>=6)cache.delete(cache.keys().next().value);
   cache.set(src,bake(src).catch(()=>null));
  }
  cache.get(src).then(url=>{
   if(!url||!img.isConnected)return;
   const ghost=img.cloneNode(false);
   ghost.removeAttribute('id');ghost.removeAttribute('xlink:href');ghost.setAttribute('href',url);
   ghost.dataset.jordPose='';ghost.style.pointerEvents='none';
   ghost.style.opacity=String(s.depth||0);
   img.after(ghost);s.ghost=ghost;s.pose=img;
  });
 }
 s.art=art;
 const fx=add(root,'g',{transform:'translate('+x+' '+y+') scale('+size/50+')','pointer-events':'none','aria-hidden':'true','data-jord-fx':''});
 const ring=add(fx,'ellipse',{cx:0,cy:9,rx:38,ry:14,fill:'#a76a4333',stroke:'#e6c19a','stroke-width':1.2,'stroke-dasharray':'42 11 22 5'});
 add(fx,'path',{d:'M-10 2H10L0 18Z M-10 8H10',stroke:'#fff3db','stroke-width':1.6,fill:'#52321f'});
 const dust=add(fx,'g',{});
 const cracks=Array.from({length:9},(_,i)=>{
  let d='M0 0';
  for(let j=1;j<=6;j++)d+=' L'+(j*10)+' '+(Math.sin(i*37+j*4)*6);
  return add(dust,'path',{d,transform:'translate(0 -20) rotate('+(i*40)+')',stroke:i%2?'#e4b580':'#ffedd4',fill:'none','stroke-width':1,'stroke-dasharray':115});
 });
 const grains=Array.from({length:35},(_,i)=>add(dust,'path',{
  d:i%4?'M0 -2L1 0L0 2L-1 0Z':'M-4 -1L0 -4L4 -2L2 2L-2 3Z',
  fill:['#936044','#ffefd5','#dbac7c','#ecd8b7'][i%4],stroke:i%4?'none':'#ebcfad','stroke-width':.55
 }));
 Object.assign(s,{fx,ring,dust,cracks,grains});
}
function paint(s,now){
 const u=Math.min(1,Math.max(0,(now-s.start)/s.duration));
 const burst=Math.sin(Math.PI*u);
 const depth=s.depth=Math.max(s.from?1-u:0,s.inside?u:0,burst);
 s.fx.style.opacity=String(.64+.36*depth);
 s.ring.setAttribute('stroke-dashoffset',-160*u);
 if(s.ghost){
  s.ghost.style.opacity=String(depth);s.pose.style.opacity=String(1-depth);
  s.art.style.filter='';s.art.style.opacity='1';
 }else{
  s.art.style.opacity=String(1-.38*depth);
  s.art.style.filter='sepia('+depth+') drop-shadow(0 0 '+(3*depth)+'px #ffdfb1)';
 }
 s.dust.style.opacity=String(burst);
 if(u===1){
  if(!s.inside&&!s.active)s.fx.remove();
  return false;
 }
 for(const p of s.cracks)p.setAttribute('stroke-dashoffset',115-115*Math.min(1,u*2));
 for(const [i,p] of s.grains.entries()){
  const t=(u+i*.618)%1,angle=i*2.4,r=16+51*t;
  const x=Math.cos(angle)*r,y=10+Math.sin(angle)*r*.4-135*t+86*t*t;
  p.setAttribute('transform','translate('+x+' '+y+') rotate('+(i*37+360*t)+') scale('+Math.sin(t*Math.PI)+')');
 }
 return true;
}

export function earthVisuals(still){
 let states=new Map(),seen=new Set();
 const ticker=new Ticker(),cache=new Map();
 ticker.maxFPS=30;
 ticker.add(()=>{
  let running=false;
  for(const s of states.values())if(s.fx?.isConnected)running=paint(s,performance.now())||running;
  if(!running)ticker.stop();
 });
 return {
  sync(body,rows,enabled){
   const next=new Map(),now=performance.now();
   for(const row of rows){
    const active=enabled(row),prev=states.get(row.id),{inside=false,cue}=row.state?.jordvag||{};
    const changed=prev?cue&&prev.cue!==cue:active&&seen.has(row.id);
    const start=still()||document.hidden?-Infinity:changed?now:prev?.start??-Infinity;
    const s={active,inside,cue,start,duration:950,from:changed?prev?.inside:prev?.from};
    if(!active&&!inside&&now-start>=s.duration)continue;
    const root=body.querySelector('[data-token-id="'+CSS.escape(row.id)+'"] [data-icarus]');
    if(!root)continue;
    mount(root,s,cache);next.set(row.id,s);
    if(paint(s,now))ticker.start();
   }
   states=next;seen=new Set(rows.map(row=>row.id));
  },
  clear(){states.clear();seen.clear();ticker.stop();cache.clear();}
 };
}
