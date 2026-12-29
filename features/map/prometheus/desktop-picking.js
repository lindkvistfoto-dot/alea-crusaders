import {rangeLabel} from './arcane-menu.js';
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

// The tactical overlay keeps the base hexes between turns. Pointer feedback
// uses the immediately following sibling at the same depth and transform.
export function feedbackLayer(parent){
  const next=parent.nextElementSibling;
  return next?.hasAttribute?.('data-combat-feedback')?next:parent;
}

// Paint in the original ground group so zoom, perspective and discovery
// clipping stay identical. No duplicate DOM ids, actions or pointer targets.
export function feedback(doc){
  const hint=doc.createElement('span');
  hint.style.cssText='position:fixed;z-index:10003;pointer-events:none;max-width: min(320px,80vw);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#171410f2;color:#fff0ca;border:1px solid #c5a366;border-radius:5px;padding:5px 9px;font:14px Georgia,serif;box-shadow:0 2px 8px #0008';
  const marks={};
  function mark(key,parent,points,color='#ffe1a0'){
    if(!parent||!points){marks[key]?.remove();return;}
    parent=feedbackLayer(parent);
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
  let line,timer;
  function clearLine(){clearTimeout(timer);line?.remove();}
  function measure(parent,a,b,e,label){
    clearLine();
    line=doc.createElementNS('http://www.w3.org/2000/svg','line');
    line.style.cssText='pointer-events:none;vector-effect:non-scaling-stroke;stroke-width:3;stroke:#ffda8b;stroke-dasharray:6 4';
    for(const [key,n] of Object.entries({x1:a[0],y1:a[1],x2:b[0],y2:b[1]}))line.setAttribute(key,n);
    feedbackLayer(parent).append(line);show(e,label);
    timer=setTimeout(()=>{clearLine();if(hint.textContent===label)hint.remove();},4000);
  }
  const hide=()=>{hint.remove();mark('hover');};
  return {show,hide,mark,measure,clear(){clearLine();hide();mark('selected');}};
}

export function explorationPicking(viewport,v,{grid,areas,allowed,zoom,canMove,move,center,inspect}){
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
    actions(e){
      if(!inside(e))return;
      ui.hide();pair(null);
      const point=mapPointer(e,v.layer),id=!e.altKey&&token(e)?.dataset.figureId;
      const session=v.session;
      return ()=>{
        if(!inside(e)||v.session!==session||!point||!grid())return;
        const row=id&&v.rows.find(r=>r.id===id);
        if(id&&(!row||(!v.gm&&row.player_visible===false)))return;
        const hex=visibleCell(grid(),point,v.map,v.gm,areas());
        const object=!row&&!e.altKey&&v.objects?.menuObject?.(point);
        if(!row&&!object&&!hex)return;
        const location=row||hex;
        const [x,y]=row?hexCenter(grid(),row.q,row.r):object?point:hexCenter(grid(),hex.q,hex.r);
        const title=row?.name||object?.title||('Hex '+hex.q+', '+hex.r);
        const items=object?.items?.slice()||[];
        if(row){
          const choose=()=>v.selectFigure(row.id);
          items.push({id:'select',label:'Välj',run:choose});
          if(canMove(row))items.push({id:'move',label:'Flytta',run:()=>{choose();move(row);}});
          const portrait=row.character_id&&document.querySelector('.arcane-character-rail [data-character="'+CSS.escape(row.character_id)+'"]');
          if(portrait&&!portrait.matches(':disabled')&&portrait.getClientRects().length)
            items.push({id:'inspect',label:'Rollperson',run:()=>portrait.click()});
          items.push({id:'zoom',label:'Närbild',run:()=>{choose();zoom();}});
        }else{
          if(hex)items.push({id:'pin',label:'Markera',run:()=>ui.mark('selected',v.pieces.parentNode,hex.points)});
          const room=areas().find(a=>(!a.map_id||a.map_id===v.map.id)&&
            (v.gm||a.status==='explored'&&a.player_visible!==false&&a.visible_to_players!==false)&&contains(areaPoints(a),point));
          if(room)items.push({id:'inspect',label:'Visa rum',run:()=>inspect(room)});
        }
        items.push({id:'focus',label:'Centrera',run:()=>center(x,y)});
        const from=v.rows.find(r=>r.id===v.selected);
        const distance=rangeLabel(from,location);
        if(distance&&from!==row)items.push({id:'measure',label:distance,run:()=>{
          const a=hexCenter(grid(),from.q,from.r),b=hexCenter(grid(),location.q,location.r);
          ui.measure(v.pieces.parentNode,a,b,e,distance);
        }});
        return {key:[session,id||object?.id,x,y,v.selected].join('/'),title,
          subtitle:object?.subtitle||(row?'Hex '+row.q+', '+row.r:'Karta'),items};
      };
    },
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
