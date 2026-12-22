import {mageFrame,flameFrame} from './magic-events.js';
import {evalinFrame} from './evalin-events.js';
import {roomContains} from './room-source.js';
import {bodyPolygon} from './scene-picking.js';
import {hexCenter} from '../adventure-hex.js';

// Resolve only models that actually have a visible counterpart on this board.
// An illustration or a label stays in place until the GPU has its model.
export function explorationPose(row,face){
  if(!row?.id||row.player_visible!==true||row.unavailable||row.place_art==='label'||
     !Number.isInteger(row.q)||!Number.isInteger(row.r)||row.footprint?.shape==='triangle3')return;
  const name=String(row.name||'').normalize('NFC').trim();
  if(row.character_id){
    if(/^Astrid Eldhjärta$/iu.test(name))return 'astrid';
    if(/^Lyra Gråväv$/iu.test(name))return 'lyra';
    if(/^Evalin Hugger(?: från Caddo)?$/iu.test(name))return 'evalin';
  }
  if(row.monster_id&&/^Skelettvakt(?:[ #–-]+\d+)?$/iu.test(name))return 'guard';
  if(face?.querySelector('[data-fire-size] > [data-summon-pose]'))return 'fire';
}

export function explorationCast(v,grid,now,room){
  const items=[];
  const rows=new Map(v.rows.map(row=>[String(row.id),row]));
  if(v.pending)rows.set(String(v.pending.id),v.pending);
  for(const token of v.pieces.children){
    const row=rows.get(token.dataset.figureId);
    const visual=token.querySelector('[data-face]');
    if(!visual)continue;
    const model=explorationPose(row,visual);
    if(!model||row.map_id!=null&&row.map_id!==v.map.id)continue;
    let [x,y]=hexCenter(grid,row.q,row.r);
    const transforms=token.transform?.baseVal;
    const matrix=transforms?.numberOfItems?transforms.getItem(0).matrix:null;
    if(matrix){x=matrix.e;y=matrix.f;}
    // Living Hex owns the whole route, including cancellation and rollback.
    if(token.getAnimations?.().length){
      const offset=new DOMMatrix(getComputedStyle(token).transform);
      x=offset.e;y=offset.f;
    }
    if(!roomContains(room,x,y))continue;
    const phase=(row.q*1.739+row.r*2.381)%6.28;
    const p={id:row.id,x,y,r:grid.size,model,visual,token,t:0,kind:'miss',
      life:{time:now/1000+phase},angle:0,scale:1};
    if(model==='astrid')p.kit='left-dual';
    if(model==='guard')p.kit='right-dual';
    if(model==='lyra')p.data=mageFrame(now,phase);
    if(model==='evalin')p.data=evalinFrame(now,phase,null,{armed:false,mirror:false});
    if(model==='fire'){
      p.data=flameFrame(now,phase);
      p.scale=Number(visual.querySelector('[data-fire-size]').dataset.fireSize)/grid.size/3.12;
    }
    items.push(p);
  }
  for(const a of items){
    let target,range=Infinity;
    for(const b of items){
      if((a.model==='guard')===(b.model==='guard'))continue;
      const d=(a.x-b.x)**2+(a.y-b.y)**2;
      if(d<range){range=d;target=b;}
    }
    if(target)a.angle=Math.atan2(target.x-a.x,target.y-a.y);
    if(a.data)a.data.angle=a.angle;
  }
  return items;
}

export function explorationArt(){
  const saved=new Map();
  function release(visual){
    const {opacity,shape}=saved.get(visual);
    visual.style.opacity=opacity;
    shape.remove();saved.delete(visual);
  }
  function show(ready,cam){
    const visible=new Set(ready.map(p=>p.visual));
    for(const visual of saved.keys())if(!visible.has(visual))release(visual);
    for(const item of ready){
      const {visual,x,y}=item;
      if(!saved.has(visual)){
        const shape=visual.ownerDocument.createElementNS(visual.namespaceURI,'polygon');
        shape.setAttribute('fill','transparent');shape.setAttribute('aria-hidden','true');
        visual.before(shape);
        saved.set(visual,{opacity:visual.style.opacity,shape});
        visual.style.opacity='0';
      }
      const {shape}=saved.get(visual);
      const points=bodyPolygon(cam,item);
      if(shape.getAttribute('points')!==points)shape.setAttribute('points',points);
      const offset='translate('+(-x)+' '+(-y)+')';
      if(shape.getAttribute('transform')!==offset)shape.setAttribute('transform',offset);
    }
  }
  return {show,clear(){for(const v of saved.keys())release(v);}};
}
