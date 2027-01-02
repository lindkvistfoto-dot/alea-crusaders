import {obstructed} from './moves.js';
import {closedEdge,directions,village} from '../../features/map/prometheus/gaia-layout.js';
import {bodyDistance,projectBody,volumes} from '../../features/map/prometheus/figure-volumes.js';
import {unproject} from '../../features/map/prometheus/pixi-camera.js';

// Public Bystrid set only, in hex radii. Its sealed edge joins two otherwise
// walkable cells, so checking only the destination terrain is insufficient.
const floor=village.cells.filter(cell=>cell.kind==='open');
const at=(q,r)=>floor.find(cell=>cell.q===q&&cell.r===r);
const sealed=closedEdge.map(([q,r])=>at(q,r));
const neighbours=new Map(floor.map(cell=>[cell,directions
  .map(([q,r])=>at(cell.q+q,cell.r+r))
  .filter(next=>next&&!(sealed.includes(cell)&&sealed.includes(next)))]));
const limit=6;
const inside=(x,y)=>Math.abs(x)<=Math.sqrt(3)/2&&Math.abs(y)+Math.abs(x)/Math.sqrt(3)<=1;
const cellAt=(x,y)=>floor.find(cell=>inside(x-cell.x,y-cell.z));

function route(items,id,end){
  const actor=items.find(p=>p.id===id);
  if(!actor||!end)return;
  const start=cellAt(actor.x,actor.y);
  if(!start||start===end)return;
  const others=items.filter(p=>p.id!==id);
  const seen=new Set(others.map(p=>cellAt(p.x,p.y)));
  const queue=[];
  function append(cell,path){
    if(seen.has(cell))return;
    const dest={x:cell.x,y:cell.z};
    if(path.length&&others.some(p=>obstructed(path.at(-1),dest,p)))return;
    seen.add(cell);
    queue.push({cell,path:[...path,dest]});
  }
  // An automatic walk can be paused between two open centres. Let the
  // player finish that leg in either direction without jumping sideways.
  const gap=Math.hypot(start.x-actor.x,start.z-actor.y);
  if(gap<1e-6)append(start,[]);
  else{
    const origin=[{x:actor.x,y:actor.y}];
    append(start,origin);
    for(const next of neighbours.get(start)){
      const d=Math.hypot(next.x-actor.x,next.z-actor.y);
      if(Math.abs(d+gap-Math.sqrt(3))<1e-5)append(next,origin);
    }
  }
  for(const {cell,path} of queue){
    if(cell===end)return path;
    if(path.length<=limit)for(const next of neighbours.get(cell))append(next,path);
  }
}

// Supply the production boardInlays with a detached SVG footprint. The
// renderer fits the hexes to GAIA and depth-tests them against the boots.
// Coordinates are offsets from the moving rig, never screen-space strokes.
function marker(tone,plan){
  const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  const token=make('g'),ring=make('g'),visual=make('g');
  token.setAttribute('class','combat-token-group');
  visual.dataset.x=visual.dataset.y='0';
  visual.dataset.icarus='ground';
  ring.dataset.livingMarker=tone;
  ring.dataset.still='';
  token.append(ring,visual);
  const points=plan?.length?plan:[{x:0,y:0}];
  for(const p of points){
    const hex=make('polygon'),x=p.x-points[0].x,y=p.y-points[0].y;
    hex.setAttribute('points',Array.from({length:6},(_,i)=>
      [x+.95*Math.sin(i*Math.PI/3),y+.95*Math.cos(i*Math.PI/3)].join(',')).join(' '));
    ring.append(hex);
  }
  return visual;
}

const visible=p=>p.shown&&!p.preview&&!p.fallingCompanion&&!(p.target&&p.kind==='down');

function attach(canvas,second,onSelect,onPlan){
  const events=new AbortController(),shape=volumes();
  const previous=canvas.style.pointerEvents;
  canvas.style.pointerEvents='auto';
  let cam,scene,ready,board,press;
  const blocked=e=>!cam||canvas.isConnected===false||e.defaultPrevented||e.button!==0||
    e.altKey||e.ctrlKey||e.metaKey||e.shiftKey;
  function pick(e,touch){
    const box=canvas.getBoundingClientRect();
    const x=(e.clientX-box.left)*cam.cw/box.width,y=(e.clientY-box.top)*cam.ch/box.height;
    if(!(x>=0&&x<=cam.cw&&y>=0&&y<=cam.ch))return;
    const margin=(touch?10:2)*cam.cw/box.width;
    let best=Infinity,hit;
    for(const p of ready){
      if(!visible(p))continue;
      const actor=scene.figureActor(p.id);
      const distance=bodyDistance(projectBody(shape,cam,p,actor),x,y,margin);
      if(distance<best){best=distance;hit=p;}
    }
    if(hit)return hit.id;
    if(second||cam.face)return;
    const [u,v]=unproject(cam,x,y);
    const gx=cam.cx+u,gy=cam.cy+v;
    return ready.find(p=>visible(p)&&inside(gx-p.x,gy-p.y))?.id??cellAt(gx,gy);
  }
  const on=(type,fn)=>canvas.addEventListener(type,fn,{signal:events.signal});
  on('pointerdown',e=>{
    press=null;
    if(e.isPrimary===false||blocked(e))return;
    const touch=e.pointerType==='touch',target=pick(e,touch);
    if(target)press={target,touch,x:e.clientX,y:e.clientY,id:e.pointerId,focus:board?.focus};
  });
  const drift=(e,p)=>Math.hypot(e.clientX-p.x,e.clientY-p.y)>8;
  on('pointermove',e=>{if(press&&drift(e,press))press=null;});
  on('pointercancel',()=>{press=null;});
  on('pointerleave',()=>{press=null;});
  function release(e){
    const down=press;press=null;
    if(!down||blocked(e)||e.pointerId!=null&&down.id!==e.pointerId||drift(e,down))return;
    // Keep a tapped runner through a stride. A removed actor, a camera
    // cut to another subject or a cancelled drag cannot select a new body.
    if(typeof down.target==='string'){
      const hit=ready.find(p=>visible(p)&&p.id===down.target);
      if(hit&&(hit.moving||hit.travel||pick(e,down.touch)===hit.id))onSelect(hit.id);
      return;
    }
    if(second||!board||down.focus!==board.focus||!ready.some(p=>visible(p)&&p.id===board.focus)||
       down.target!==pick(e,down.touch))return;
    const path=route(board.items,board.focus,down.target);
    if(path)onPlan(path);
  }
  on('pointerup',release);
  on('click',release);
  return {canvas,
    show(renderer,rect,items){
      cam=renderer.figureCamera??rect.cam;
      scene=renderer;ready=items;board=second?null:rect.board;
    },
    clear(){
      events.abort();
      canvas.style.pointerEvents=previous;
      press=null;
    }
  };
}

export function createSelection({onSelect,onPlan}){
  const layers=new Map(),markers=new Map();
  let svg,closed=false;
  function prepare(rect,items,focus,plan){
    if(closed)return;
    svg??=document.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const p of items){
      const tone=p.id===focus?'turn':p.id==='fire'?'sapphire':p.model==='guard'?'ruby':'emerald';
      const steps=p.id===focus&&plan?.length>1&&
        Math.hypot(p.x-plan[0].x,p.y-plan[0].y)<.001?plan:null;
      let entry=markers.get(p.id);
      if(!entry||entry.tone!==tone||entry.steps!==steps){
        const visual=marker(tone,steps);
        const token=visual.parentNode;
        token.dataset.tokenId=p.id;
        if(entry)entry.visual.parentNode.replaceWith(token);
        else svg.append(token);
        markers.set(p.id,entry={visual,tone,steps});
      }
      p.visual=entry.visual;
    }
    rect.board={svg,focus,items,visible,markers:new Set(),now:performance.now()};
  }
  function bind(canvas,scene,rect,ready,second=false){
    if(closed)return;
    let layer=layers.get(second);
    if(layer?.canvas!==canvas){
      layer?.clear();
      layers.set(second,layer=attach(canvas,second,onSelect,onPlan));
    }
    layer.show(scene,rect,ready);
  }
  function destroy(){
    closed=true;
    for(const layer of layers.values())layer.clear();
    layers.clear();markers.clear();svg=null;
  }
  return {prepare,bind,destroy};
}
