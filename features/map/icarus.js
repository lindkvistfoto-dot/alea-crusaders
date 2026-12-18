// Keep the artwork inside the visible token. This preserves discovery clipping,
// hit order, zoom and travel. Pixi bakes the two rims once per cutout and drives
// their intensity. No per-frame texture downloads or independent map overlay.
import {createSigil,sigilFrame} from './casting-sigil.js';
import {autoDetectRenderer, Container, Rectangle, Sprite, Texture, Ticker} from 'pixi.js';

const ns='http://www.w3.org/2000/svg',cache=new Map(),ticker=new Ticker();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const tau=2*Math.PI,clamp=x=>Math.min(1,Math.max(0,x)),ease=x=>x*x*(3-2*x);
let renderer,states=new Map(),fight,expiry;
function node(tag,parent,attrs={}){
 const el=document.createElementNS(ns,tag);
 for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
 parent.append(el);
 return el;
}
async function bake(src){
 const img=new Image();
 img.crossOrigin='anonymous';img.src=src;
 await img.decode();
 const canvas=document.createElement('canvas'),h=384,w=Math.max(1,Math.round(h*img.width/img.height));
 canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');
 ctx.drawImage(img,0,0,w,h);
 ctx.globalCompositeOperation='source-in';ctx.fillStyle='white';ctx.fillRect(0,0,w,h);
 renderer??=autoDetectRenderer({preference:'webgl',backgroundAlpha:0,width:1,height:1});
 const gpu=await renderer,texture=Texture.from(canvas,true),pad=32;
 try{
  return ['air','cast','both'].map(kind=>{
   const layer=new Container();
   const cast=kind!=='air',wide=kind==='both'?7:0;
   // Dilate actual alpha in concentric rings. The outer ice-blue rim remains
   // visible when the narrower blue one is drawn over it.
   const halo=cast?[[24+wide,.017,0x127bff]]:[];
   for(const [radius,alpha,tint] of [...halo,[16+wide,.045,cast?0x229fff:0x1289ff],
     [8+wide,.13,cast?0x64d9ff:0x28caff],[3.6+wide,.76,cast?0xddfaff:0xbaf5ff]]){
    for(let i=0;i<32;i++){
     const copy=new Sprite(texture);
     copy.position.set(radius*Math.cos(tau*i/32),radius*Math.sin(tau*i/32));
     copy.tint=tint;copy.alpha=alpha;layer.addChild(copy);
    }
   }
   const frame=new Rectangle(-pad,-pad,w+2*pad,h+2*pad);
   const url=gpu.extract.canvas({target:layer,frame,clearColor:[0,0,0,0]}).toDataURL();
   layer.destroy({children:true});
   return {url,dx:pad/w,dy:pad/h};
  });
 }finally{texture.destroy(true);}
}
function outline(s){
 const img=s.art.querySelector('.combat-paper-doll-universal image:last-of-type');
 if(!img||img.closest('clipPath,defs'))return;
 const src=img.getAttribute('href')||img.getAttribute('xlink:href');
 if(!src)return;
 const x=+img.getAttribute('x'),y=+img.getAttribute('y'),w=+img.getAttribute('width'),h=+img.getAttribute('height');
 if(!w||!h)return;
 const shadow=(s.air||s.from?' drop-shadow(0 0 1.4px #72dfff)':'')+(s.cast?' drop-shadow(0 0 2px #8de7ff)':'');
 img.style.filter=shadow;s.fallback=img;
 if(!cache.has(src)){
  if(cache.size>=20)cache.delete(cache.keys().next().value);
  cache.set(src,bake(src).catch(()=>null));
 }
 cache.get(src).then(rims=>{
  if(!rims||!img.isConnected)return;
  img.style.filter='';s.fallback=null;
  for(const kind of ['cast','air']){
   if(kind==='cast'&&!s.cast)continue;
   if(kind==='air'&&!s.air&&!s.from)continue;
   const {url,dx,dy}=rims[kind==='air'?0:(s.air||s.from)?2:1];
   const edge=node('image',img.parentNode,{href:url,x:x-w*dx,y:y-h*dy,width:w*(1+2*dx),height:h*(1+2*dy),
    'pointer-events':'none','data-rim':kind,preserveAspectRatio:'none'});
   img.before(edge);s[kind+'Rim']=edge;
  }
  paint(s,performance.now());
 });
}
// Living Hex owns the shape and team colour. Modulate only the existing
// stroke. Missing, disabled and still markers never acquire extra geometry.
function castMarker(root){
 const marker=root.closest('[data-token-id]')?.querySelector('[data-living-marker]:not([data-still],[data-no-glow])');
 if(!marker)return;
 const gain=Number(marker.style.getPropertyValue('--hex-glow')||1);
 const strokes=[...marker.querySelectorAll('.combat-active-turn-outline,:scope.adventure-combat-allegiance > polygon:nth-child(even)')];
 const saved=strokes.map(el=>el.style.strokeWidth);
 return frame=>{
  const pulse=frame&&Number(root.ownerDocument.documentElement.dataset.hexLevel??2)>0?
    gain*frame.visibility*(.7*frame.pulse+.32*frame.ready):0;
  strokes.forEach((el,i)=>{
   el.style.strokeWidth=pulse?(el.classList.contains('combat-active-turn-outline')?1.4:1.65)+pulse+'px':saved[i];
  });
 };
}
function mount(s,root){
 const {x,y,size}=root.dataset;
 s.x=+x;s.y=+y;s.size=+size;
 const children=[...root.childNodes];
 const layer=()=>node('g',root,{transform:'translate('+x+' '+y+') scale('+size/50+')','pointer-events':'none','aria-hidden':'true'});
 // The ground hex remains selectable even when the figure is high above it.
 if(s.air)node('circle',root,{cx:x,cy:y,r:size*.54,fill:'transparent'});
 s.anchor=layer();
 s.anchor.innerHTML='<ellipse rx="23" ry="7" fill="#060911" opacity=".6"/>'+
  '<path stroke="#071a2a" stroke-width="2.6"/><path stroke="#bcefff" stroke-width=".95"/>'+
  '<g class="combat-flight-status" transform="scale(.84)" fill="#cdf6ff" stroke="#132c46" stroke-width="1.6" stroke-linejoin="round">'+
  '<circle r="3.6"/>'+[1,-1].map(d=>'<path transform="scale('+d+' 1)" d="M5 2 Q7 -11 31 -15 Q28 -9 19 -6 L28 -7 Q23 -1 15 -1 L21 0 Q15 6 5 4Z"/>').join('')+'</g>'+
  '<ellipse fill="none" stroke="#c3faff" stroke-width="1.4"/>';
 if(!s.air&&!s.from)s.anchor.remove();
 s.art=node('g',root);
 s.art.append(...children);
 if(s.air){
  const image=s.art.querySelector('.combat-paper-doll-universal image');
  if(image){
   s.art.querySelector(':scope > g > rect[fill="transparent"]')?.setAttribute('pointer-events','none');
   image.setAttribute('pointer-events','visiblePainted');
  }
 }
 s.fx=layer();
 s.wind=node('g',s.fx,{opacity:0,fill:'none','stroke-linecap':'round'});
 s.arcs=Array.from({length:6},(_,i)=>({
  veil:node('path',s.wind,{stroke:'#5bcdff','stroke-width':3.3,opacity:'.28'}),
  line:node('path',s.wind,{stroke:i%2?'#ffffff':'#abedff','stroke-width':1.05}),
  dust:node('circle',s.wind,{r:i%3===0 ? 1.25 : .85,fill:'#e5ffff'})
 }));
 if(s.cast){
  // Publish just the local clock across the map/renderer boundary. The SVG
  // is replaced on a redraw, while the timestamps survive a round change.
  root.dataset.sigilStart=s.started;
  if(s.ready!=null)root.dataset.sigilReady=s.ready;
  s.marker=castMarker(root);
  s.paintSigil=createSigil(s.art,s.fx,s.fx.getAttribute('transform'),node);
 }
 s.airRim=s.castRim=null;
 outline(s);
}
function paint(s,now){
 const still=reduced.matches||s.still,t=still?0:now/1000;
 // Preserve the transition across board redraws and slow first texture uploads.
 s.elapsed+=Math.min(55,Math.max(0,now-s.last));s.last=now;
 const age=s.elapsed/1000,phase=still?1:clamp((age-(s.air ? .23 : 0))/(s.air?1.02:.85));
 const lift=s.from+(Number(s.air)-s.from)*ease(phase);
 s.lift=lift;
 const drift=lift*lift*lift;
 const dx=drift*(2.3*Math.sin(t*1.72)+.8*Math.sin(t*3)),dy=-98*lift+drift*3.1*Math.sin(t*2.35);
 s.art.setAttribute('transform','translate('+dx*s.size/50+' '+dy*s.size/50+')');
 s.fx.setAttribute('transform','translate('+(s.x+dx*s.size/50)+' '+(s.y+dy*s.size/50)+') scale('+s.size/50+')');
 if(s.airRim)s.airRim.style.opacity=lift*(still ? .94 : .69+.31*Math.cos(t*2.6));
 if(s.cast){
  // A local claim can change the action before the next board refresh.
  // Never wait for this short release to finish before rolling the spell.
  if(s.pending&&s.pending.status!=='planned'){
   s.released??=now;
   if(s.pending.status==='cancelled')s.released=now-320;
  }
  const elapsed=s.released==null?0:now-s.released;
  if(elapsed>=320||(still&&s.released!=null)){
   s.cast=false;s.marker?.(null);s.paintSigil(null);s.castRim?.remove();
   if(s.fallback)s.fallback.style.filter=s.air?'drop-shadow(0 0 1.4px #72dfff)':'';
  }else{
   const frame=sigilFrame((now-s.started)/1000,s.ready==null?null:(now-s.ready)/1000,still,elapsed/1000);
   s.paintSigil(frame);
   s.marker?.(still?null:frame);
   if(s.castRim)s.castRim.style.opacity=frame.pulse;
  }
  if(!s.air&&!s.from)return s.cast&&!still;
 }
 const end=still?1:clamp((age-.72)/.66);
 if(!s.air&&s.from&&end===1){
  s.from=0;s.anchor.remove();s.airRim?.remove();
  if(!s.cast){
   s.art.querySelectorAll('image').forEach(img=>img.style.filter='');
   s.fx.remove();
   return false;
  }
 }
 s.anchor.style.opacity=s.air?1:1-end;
 for(const path of s.anchor.querySelectorAll(':scope > path'))path.setAttribute('d','M0 0L'+dx+' '+dy);
 const gust=s.anchor.lastElementChild,k=s.air?clamp(age/.66):end;
 gust.setAttribute('rx',s.air?49-32*k:13+57*k);gust.setAttribute('ry',s.air?21-14*k:6+24*k);
 gust.style.opacity=still?0:Math.sin(Math.PI*k);
 gust.setAttribute('stroke-dasharray','23 6 8 4 34 9');
 gust.setAttribute('stroke-dashoffset',-65*k);
 s.wind.style.opacity=still?0:lift;
 if(!still&&lift)for(const [i,{veil,line,dust}] of s.arcs.entries()){
  // Rising, tapered sweeps. The high wisps turn away before the face.
  const u=(t*.36+i/6)%1,angle=t*2.7+i*2.4,high=ease(clamp((u-.46)*4));
  const pts=Array.from({length:19},(_,j)=>{
   const v=j/18,a=angle+v*1.85,r=39+9*Math.sin(u*Math.PI)-9*high;
   const x=r*Math.cos(a)*(1-high)+(i%2?1:-1)*high*(21+9*Math.cos(a));
   return [x,9-108*u+9*Math.sin(a)-12*v];
  });
  const d='M'+pts.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join('L');
  const opacity=Math.sin(Math.PI*u)*(.73+.24*Math.sin(angle));
  for(const p of [veil,line]){p.setAttribute('d',d);p.style.opacity=opacity*(p===veil ? .3 : 1);}
  dust.setAttribute('cx',pts[18][0]);dust.setAttribute('cy',pts[18][1]);dust.style.opacity=opacity;
 }
 return !still&&(s.air||s.cast||end<1);
}
function tick(){
 let running=false;
 for(const s of states.values())if(s.art?.isConnected)running=paint(s,performance.now())||running;
 if(!running)ticker.stop();
}
ticker.add(tick);
reduced.addEventListener('change',()=>{tick();ticker.start();});
export function sync(body,id,effects,redraw,still=false,actions=[]){
 clearTimeout(expiry);
 const now=Date.now(),next=Math.min(...effects.filter(e=>e.status==='active').map(e=>Date.parse(e.expires_at)).filter(t=>t>now));
 if(Number.isFinite(next))expiry=setTimeout(redraw,Math.min(2147483647,next-now+15));
 const visible=new Map(),time=performance.now();
 for(const root of body.querySelectorAll('[data-icarus]')){
  const token=root.closest('[data-token-id]'),key=token.dataset.tokenId;
  const old=fight===id?states.get(key):null,air=root.dataset.icarus==='air',cast=root.dataset.preparing==='1';
  const changed=old&&old.air!==air;
  const s={air,cast,still,last:changed?time:old?.last??time,elapsed:changed?0:old?.elapsed??5000,from:changed?old.lift:old?.from??Number(air)};
  // The token is rebuilt on every board update. Keep a single timeline per
  // action so neither a pan, a new SR nor a different active actor restarts it.
  if(cast){
   s.action=root.dataset.castingId;
   const previous=old?.cast&&old.action===s.action?old:null;
   s.started=previous?.started??time;
   if(root.dataset.castingReady==='1')s.ready=previous?.ready??time;
   s.pending=actions.find(a=>a.id===s.action);
  }else if(old?.cast&&!still&&!reduced.matches){
   const receipt=actions.find(a=>a.id===old.action);
   if(receipt&&['resolving','resolved','pending'].includes(receipt.status)&&
      (old.released==null||time-old.released<320)){
    Object.assign(s,{cast:true,action:old.action,started:old.started,ready:old.ready,released:old.released??time});
   }
  }
  s.lift=Number(air);
  if(!token.classList.contains('defeated')&&(air||s.cast||(!air&&s.from&&s.elapsed<1400))){
   mount(s,root);paint(s,time);
  }
  visible.set(key,s);
 }
 states=visible;fight=id;
 // Cap quiet preparation loops, preserving the original flight cadence.
 ticker.maxFPS=[...visible.values()].some(s=>s.air||s.from)?0:30;
 tick();
 if([...states.values()].some(s=>s.art))ticker.start();
}
window.aleaIcarus={sync};
