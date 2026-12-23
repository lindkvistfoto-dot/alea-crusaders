import {hexCenter,nearestHex} from '../adventure-hex.js';
import {areaPoints,mapPointer} from '../polygon-edit-geometry.js';
import {contains} from '../kartakademin-geometry.js';

export function doublePick(){
  let last;
  return (id,e)=>{
    const hit=id&&last?.id===id&&e.timeStamp>=last.time&&e.timeStamp-last.time<=420&&
      Math.hypot(e.clientX-last.x,e.clientY-last.y)<=6;
    last=id&&!hit?{id,time:e.timeStamp,x:e.clientX,y:e.clientY}:null;
    return Boolean(hit);
  };
}

export function visibleCell(grid,point,map,gm,areas){
  if(!grid||!point||!Number.isFinite(point[0]+point[1]))return;
  const {q,r}=nearestHex(grid,point);
  const [x,y]=hexCenter(grid,q,r);
  if(x-grid.width/2<0||y-grid.size<0||x+grid.width/2>map.width||y+grid.size>map.height)return;
  if(!gm&&!map.fully_revealed&&!areas.some(a=>{
    if(a.status!=='explored'||a.player_visible===false||a.visible_to_players===false||(a.map_id&&a.map_id!==map.id))return false;
    const ring=areaPoints(a);
    return contains(ring,point)&&contains(ring,[x,y]);
  }))return;
  const points=Array.from({length:6},(_,i)=>{
    const angle=Math.PI*(i/3-.5);
    return [x+grid.size*.97*Math.cos(angle),y+grid.size*.97*Math.sin(angle)].join(',');
  }).join(' ');
  return {q,r,points};
}

// Paint in the original ground group so zoom, perspective and discovery
// clipping stay identical. No duplicate DOM ids, actions or pointer targets.
export function feedback(doc){
  const hint=doc.createElement('span');
  hint.style.cssText='position:fixed;z-index:10003;pointer-events:none;max-width: min(320px,80vw);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#171410f2;color:#fff0ca;border:1px solid #c5a366;border-radius:5px;padding:5px 9px;font:14px Georgia,serif;box-shadow:0 2px 8px #0008';
  const marks={};
  function mark(key,parent,points,color='#ffe1a0'){
    if(!parent||!points){marks[key]?.remove();return;}
    const node=marks[key]??=doc.createElementNS('http://www.w3.org/2000/svg','polygon');
    node.setAttribute('aria-hidden','true');
    node.style.cssText='pointer-events:none;vector-effect:non-scaling-stroke;stroke-width:2;fill-opacity:.16;stroke:'+color+';fill:'+color;
    if(node.getAttribute('points')!==points)node.setAttribute('points',points);
    if(node.parentNode!==parent)parent.append(node);
  }
  function show(e,text){
    if(!text){hint.remove();return;}
    if(hint.textContent!==text)hint.textContent=text;
    if(!hint.isConnected)doc.body.append(hint);
    const {innerWidth:w,innerHeight:h}=doc.defaultView;
    hint.style.left=Math.max(2,Math.min(w-hint.offsetWidth-5,e.clientX+15))+'px';
    hint.style.top=(e.clientY+50>h?e.clientY-39:e.clientY+16)+'px';
  }
  const hide=()=>{hint.remove();mark('hover');};
  return {show,hide,mark,clear(){hide();mark('selected');}};
}

export function explorationPicking(viewport,v,{grid,areas,allowed,zoom}){
  const ui=feedback(document),pair=doublePick(),ctrl=new AbortController();
  const options={signal:ctrl.signal,capture:true};
  const cell=e=>!v.overview&&visibleCell(grid(),mapPointer(e,v.layer),v.map,v.gm,areas());
  const inside=e=>allowed()&&viewport.contains(e.target)&&
    !e.target.closest('button,input,select,a,[data-secret-eye],[data-handle],[data-object-hit]');
  const token=e=>e.target.closest('[data-figure-id]');
  function pick(e){
    const c=cell(e);
    ui.mark('selected',v.pieces.parentNode,c?.points);
    if(c)ui.show(e,'Hex '+c.q+', '+c.r);
  }
  viewport.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||e.buttons||!inside(e))return ui.hide();
    const piece=!e.altKey&&token(e);
    if(piece){
      ui.mark('hover');
      ui.show(e,piece.querySelector('title')?.textContent);
      return;
    }
    const c=cell(e);
    ui.mark('hover',v.pieces.parentNode,c?.points,'#80dcf5');
    ui.show(e,c?'Hex '+c.q+', '+c.r:'');
  },options);
  viewport.addEventListener('pointerleave',ui.hide,options);
  viewport.addEventListener('click',e=>{
    if(!inside(e)||e.button!==0||e.pointerType!=='mouse'||token(e)||e.altKey||mapDidDrag)return;
    pick(e);
  },options);
  window.addEventListener('blur',ui.hide,options);
  return {
    down(e){
      if(e.pointerType!=='mouse'||!inside(e))return false;
      ui.hide();
      if(e.altKey){
        pair(null,e);pick(e);return true;
      }
      const id=token(e)?.dataset.figureId;
      if(id)ui.mark('selected');
      if(!pair(id,e)||v.selected!==id)return false;
      zoom();return true;
    },
    clear:ui.clear,
    destroy(){ctrl.abort();ui.clear();}
  };
}
