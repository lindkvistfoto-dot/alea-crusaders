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
    const y=(item.lift||0)+t*size*height;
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
  let original=[],bearing;
  function clear(){
    for(const shape of shapes.values())shape.remove();
    shapes.clear();
    order(original.filter(t=>t.isConnected));
    original=[];bearing=null;
  }
  function show(cam,items,entries,changed){
    if(!entries.length||cam.unit||cam.face)return clear();
    const actors=new Map(items.map(item=>[item.visual,item]));
    if(!original.length)original=entries.map(e=>e.token);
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
        shape.setAttribute('fill','transparent');
        shape.setAttribute('aria-hidden','true');
        shape.setAttribute('data-prometheus-body','');
        visual.before(shape);shapes.set(token,shape);
        entry.children=token.childElementCount;
      }
      const key=[item.x,item.y,item.dx,item.dy,item.lift,item.model,item.scale,item.moving,item.target,item.kind].join('|');
      if(!changed&&shape.poseKey===key)continue;
      shape.poseKey=key;
      shape.setAttribute('points',bodyPolygon(cam,item));
    }
  }
  return {clear,show};
}
