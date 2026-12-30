import {unproject} from './pixi-camera.js';

// Expand only an existing, visible token. Project a tapered body onto its
// own SVG plane so the browser still handles fog, drag, taps and tooltips.
// The movement targets above the tokens always keep first refusal.
const profiles={astrid:[1.63,.32],guard:[1.68,.29],lyra:[1.66,.33],
  evalin:[1.02,.28],grave:[2.78,.53],fire:[1.84,.39]};
export function bodyPolygon(cam,item){
  const shape=profiles[item.model];
  if(!shape||cam.unit||cam.face||item.moving||item.kind==='down'&&item.target)return '';
  const x=(item.x+(item.dx||0)-cam.cx)/cam.r,z=(item.y+(item.dy||0)-cam.cy)/cam.r;
  const u=x*cam.tz-z*cam.tx,v=x*cam.tx+z*cam.tz;
  const size=item.model==='fire'?item.scale||1:1;
  const [height,width]=shape;
  const points=[];
  for(const [t,w] of [[.06,-.6],[.7,-1],[.85,-.54],[1,-.38],[1,.38],[.85,.54],[.7,1],[.06,.6]]){
    const y=(item.lift||0)+(item.terrainY||0)+t*size*height;
    const d=cam.ortho?1:cam.D+(cam.mid-y)*cam.s-v*cam.c;
    if(d<=.12)return '';
    const scale=cam.ortho?cam.k:cam.F/d;
    const px=cam.cw/2+scale*(u+w*width*size),py=cam.ch/2+scale*((cam.mid-y)*cam.c+v*cam.s);
    const [a,b]=unproject(cam,px,py);
    if(!Number.isFinite(a+b))return '';
    points.push([cam.cx+a*cam.r,cam.cy+b*cam.r]);
  }
  return points.join(' ');
}

// Keep native event handlers attached to the same groups. Reorder only a
// contiguous run of tokens and only when its depth order actually changes.
function order(list){
  if(list.length<2)return;
  const parent=list[0].parentNode;
  if(!parent||list.some(t=>t.parentNode!==parent))return;
  const nodes=new Set(list);
  let first=list.find(t=>!nodes.has(t.previousElementSibling));
  if(!first)return;
  let next=first;
  for(let i=0;i<list.length;i++){
    if(!nodes.has(next))return;
    next=next.nextElementSibling;
  }
  for(const t of list){
    if(first===t)first=t.nextElementSibling;
    else if(parent.moveBefore)parent.moveBefore(t,first);
    else parent.insertBefore(t,first);
  }
}

export function bodyPicking(){
  const shapes=new Map();
  let original=[],bearing,disposeTouches;
  function clear(){
    for(const shape of shapes.values())shape.remove();
    shapes.clear();
    order(original.filter(t=>t.isConnected));
    original=[];bearing=null;
    disposeTouches?.();disposeTouches=null;
  }
  function show(cam,items,entries,changed){
    if(!entries.length||cam.unit||cam.face)return clear();
    const actors=new Map(items.map(item=>[item.visual,item]));
    if(!original.length){
      original=entries.map(e=>e.token);
      disposeTouches=touchTargets(original[0].ownerSVGElement);
    }
    if(!bearing||bearing.tx!==cam.tx||bearing.tz!==cam.tz){
      const depths=new Map(entries.map(({token:t,visual})=>{
        const {x,y}=visual.dataset;
        return [t,x*cam.tx+y*cam.tz];
      }));
      order([...original].sort((a,b)=>depths.get(a)-depths.get(b)));
      bearing=cam;
    }
    for(const entry of entries){
      const {token,visual}=entry,item=actors.get(visual);
      let shape=shapes.get(token);
      if(!item||token.classList.contains('defeated')||visual.getAttribute('visibility')==='hidden'){
        if(shape){shape.remove();shapes.delete(token);}
        continue;
      }
      if(!shape){
        shape=token.ownerDocument.createElementNS(token.namespaceURI,'polygon');
        // OLYMPUS selects the outline by its original fill attribute.
        // Leave that hook intact, but skip painting a transparent polygon
        // through a large perspective transform on every camera change.
        // visibleFill hits the same interior and honours hidden tokens.
        shape.setAttribute('fill','transparent');
        shape.setAttribute('style','fill:none');
        shape.setAttribute('pointer-events','visibleFill');
        shape.setAttribute('aria-hidden','true');
        shape.setAttribute('data-prometheus-body','');
        visual.before(shape);shapes.set(token,shape);
        entry.children=token.childElementCount;
      }
      const key=[item.x,item.y,item.dx,item.dy,item.lift,item.terrainY,item.model,item.scale,item.moving,item.target,item.kind].join('|');
      if(!changed&&shape.poseKey===key)continue;
      shape.poseKey=key;
      shape.setAttribute('points',bodyPolygon(cam,item));
    }
  }
  return {clear,show};
}

// On touch Chromium can snap the click to an adjacent status control even
// though the pointer coordinates hit the body. Preserve an exact body tap
// only within the same SVG, gesture and currently visible silhouette.
export function touchTargets(map){
  if(!map?.addEventListener)return;
  let tap;
  const controller=new AbortController(),options={capture:true,signal:controller.signal};
  function under(x,y){
    const body=map.ownerDocument.elementFromPoint(x,y);
    return body?.hasAttribute('data-prometheus-body')&&body.ownerSVGElement===map?body:null;
  }
  map.addEventListener('pointerdown',event=>{
    tap=null;
    if(event.prometheusBody||event.pointerType!=='touch'||!event.isPrimary||map.querySelector('.movement-planning'))return;
    const body=under(event.clientX,event.clientY);
    const token=body?.closest('.combat-token-group');
    if(!token||!event.target.closest('.combat-token-group'))return;
    event.prometheusBody=body;
    tap={token,body,id:event.pointerId,x:event.clientX,y:event.clientY};
  },options);
  map.addEventListener('pointercancel',()=>{tap=null;},options);
  map.addEventListener('pointermove',event=>{
    if(tap&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>8)tap=null;
  },options);
  map.addEventListener('click',event=>{
    const saved=tap;
    tap=null;
    if(!saved||event.pointerType!=='touch'||event.pointerId!==saved.id)return;
    const {token,body,x,y}=saved,actual=event.target.closest('.combat-token-group');
    if(!actual||actual===token&&!event.target.closest('.combat-indicator-status')||
       !token.isConnected||under(x,y)!==body||typeof token.onclick!=='function')return;
    event.preventDefault();
    event.stopImmediatePropagation();
    token.onclick(event);
  },options);
  return ()=>controller.abort();
}
