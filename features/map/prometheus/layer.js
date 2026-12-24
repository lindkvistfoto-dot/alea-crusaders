import {SPEED} from './life.js';
import {impactPaths,pulse,waveEnd} from '../hex-presentation.js';
import {geometry} from './grave-space.js';
import {coinPose,ART_WIDTH,OFFSET_X,OFFSET_Y,IMPACT,END} from './coin.js';
const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
const clamp=x=>Math.max(0,Math.min(x,1));
const ease=x=>clamp(x)**2*(3-2*clamp(x));

export function tokens(root,a,b,map=root?.querySelector('.combat-board .combat-map-svg')){
  if(!map)return;
  const from=token(map,a.id),to=token(map,b.id);
  if(!from||!to||from.closest('[data-prometheus-moving]')||to.closest('[data-prometheus-moving]'))return;
  const x=+from.dataset.x,y=+from.dataset.y,u=+to.dataset.x,v=+to.dataset.y,r=+to.dataset.size;
  const frame=geometry(a,b);
  if(!(r>0&&Math.abs(u-x-frame.x*r)<.01&&Math.abs(v-y-frame.y*r)<.01))return;
  return {...frame,map,from,to,u,v,r,x,y,fromActor:a,toActor:b};
}

// The tactical SVG can contain thousands of hexes in front of the actors.
// Recheck the exact selector on the known node instead of searching the grid
// on every pose. Never cache absence, membership or permission to draw.
const tokenNodes=new WeakMap();
export function groundVisual(map,id,planning=false,allowDefeated=false){
  let nodes=tokenNodes.get(map);
  if(!nodes)tokenNodes.set(map,nodes=new Map());
  const key=String(id);
  let entry=nodes.get(key);
  if(!entry||entry.planning!==planning||entry.allowDefeated!==allowDefeated){
    const selector='.combat-token-group[data-token-id="'+CSS.escape(key)+'"]'+
      (planning?'':':not(.movement-planning)')+(allowDefeated?'':':not(.defeated)')+
      ' [data-icarus="ground"][data-preparing="0"]';
    entry={selector,planning,allowDefeated};
    nodes.set(key,entry);
  }
  const {node,selector}=entry;
  if(node?.isConnected&&map.contains?.(node)&&node.matches?.(selector))return node;
  return entry.node=map.querySelector(selector);
}
function token(map,id){
  return groundVisual(map,id,false,true);
}

// Enlarge only the artwork. Keep the existing hit circle in the same place.
// An absolute size avoids compounding the scale on repeated redraws.
const original=new WeakMap();
export function fitSeal(root,id,bones,artUrl){
  const map=root?.querySelector('.combat-board .combat-map-svg');
  const group=map&&token(map,id);
  let art=group?.querySelector('image.combat-defeated-art'),saved;
  // The ordinary hero token can use an SVG skull instead of the enemy
  // image. Borrow the already resolved board art for the active seal.
  if(!art&&artUrl&&group?.querySelector('.combat-token-skull')){
    art=svg('image');art.setAttribute('href',artUrl);
    art.setAttribute('class','combat-defeated-art');
    saved=[...group.children].map(node=>[node,node.style.opacity]);
    for(const [node] of saved)node.style.opacity='0';
    group.append(art);
  }
  if(!art)return;
  if(bones&&!group.contains(bones)){
    const size=+group.dataset.size*2.5;
    const frame=svg('foreignObject');
    frame.setAttribute('x',+group.dataset.x-size/2);frame.setAttribute('y',+group.dataset.y-size/2);
    frame.setAttribute('width',size);frame.setAttribute('height',size);
    frame.setAttribute('aria-hidden','true');
    frame.style.pointerEvents='none';
    frame.dataset.prometheusBones='1';
    frame.append(bones);
    art.before(frame);
  }
  if(original.has(art))return original.get(art);
  const coords=['x','y','width','height'].map(key=>[key,art.getAttribute(key)]);
  const pointer=art.style.pointerEvents;
  const release=()=>{
    group.querySelector('[data-prometheus-bones]')?.remove();
    for(const [key,value] of coords){
      if(value===null)art.removeAttribute(key);
      else art.setAttribute(key,value);
    }
    art.style.pointerEvents=pointer;
    delete art.dataset.sealed;
    if(saved){
      for(const [node,opacity] of saved)node.style.opacity=opacity;
      art.remove();
    }
    original.delete(art);
  };
  original.set(art,release);
  const w=+group.dataset.size*ART_WIDTH;
  art.setAttribute('x',+group.dataset.x+w*(OFFSET_X-.5));
  art.setAttribute('y',+group.dataset.y+w*(OFFSET_Y-.5));
  art.setAttribute('width',w);art.setAttribute('height',w);
  art.style.pointerEvents='none';
  art.dataset.sealed='1';
  return release;
}

function hex(x,y,r){
  let path='';
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    path+=(i?'L':'M')+(x+r*Math.sin(a))+' '+(y-r*Math.cos(a));
  }
  return path+'Z';
}

let nextId=0;

// Reference the already loaded SVG image in front of the figures during
// the descent. The map's own token is stationary and remains selectable.
export function descent(map,to,u,v,r,victim,effects){
  const shadow=svg('circle'),disc=svg('g'),wave=svg('g');
  const level=effects?.level||(()=>0);
  // Paint inside the original token's discovery clip, behind the coin.
  // Never look up other actors or terrain to decide where the ripple goes.
  const cells=globalThis.combatFootprintCells?.(victim)||[{q:0,r:0}];
  const rings=impactPaths(cells,u,v,r,level(),hex).map((d,i)=>{
    const path=svg('path');
    path.dataset.ring=i;path.setAttribute('d',d);
    path.setAttribute('stroke-width',[2.4,1.75,1.15][i]);
    path.setAttribute('vector-effect','non-scaling-stroke');
    wave.append(path);return path;
  });
  wave.dataset.hexImpact='';wave.setAttribute('fill','none');
  wave.setAttribute('stroke','#d89b53');wave.setAttribute('stroke-linejoin','round');
  const art=to.querySelector('image.combat-defeated-art');
  const arcane=art?.hasAttribute?.('data-arcane-coin');
  const previous=art?.getAttribute('id');
  if(art){
    const ref=svg('use');
    if(!previous)art.id='prometheus-coin-'+(++nextId);
    ref.setAttribute('href','#'+art.id);disc.append(ref);
  }else{
    // Existing vector fallback, without a second asset request.
    for(const child of to.children)disc.append(child.cloneNode(true));
  }
  for(const node of [shadow,wave,disc]){
    node.style.pointerEvents='none';node.style.opacity='0';
    node.setAttribute('aria-hidden','true');
  }
  shadow.setAttribute('cx',u);shadow.setAttribute('cy',v);
  shadow.setAttribute('fill','#080504');
  disc.dataset.prometheusCoin='1';
  to.parentNode.insertBefore(wave,to);
  // Keep the falling copy inside the same discovery mask as the token.
  // Its own transform uses map coordinates, not the marker projection.
  const clip=to.closest?.('g[clip-path="url(#encounter-discovery)"]');
  (clip||map).append(shadow,disc);
  let flyingPose;
  function position(t){
    const p=coinPose(t,arcane===true);
    flyingPose=t<IMPACT?p:null;
    to.style.opacity=t>=IMPACT?'1':'0';
    if(!p)return;
    const flying=t<IMPACT;
    disc.style.opacity=flying?String(p.alpha):'0';
    shadow.style.opacity=flying?String(p.shadow*.68):'0';
    if(flying){
      shadow.setAttribute('r',r*p.spread);
      disc.setAttribute('transform','translate('+u+' '+(v-r*p.height)+') rotate('+
        (p.angle*180/Math.PI)+') scale('+p.scale+' '+(p.scale*p.tilt)+') translate('+(-u)+' '+(-v)+')');
    }
    const elapsed=(t-IMPACT)*1000/SPEED;
    wave.style.opacity=elapsed>=0&&elapsed<waveEnd?'1':'0';
    if(elapsed>=0&&elapsed<waveEnd)rings.forEach((path,i)=>{
      path.style.opacity=String(i>level()?0:pulse(i,elapsed,effects?.glow));
    });
  }
  function remove(){
    disc.remove();wave.remove();shadow.remove();
    if(art&&!previous)art.removeAttribute('id');
  }
  return {position,remove,disc,shadow,get flying(){return flyingPose;}};
}

// Hide only the artwork. Both original hit areas, the camera, indicators and
// the active-turn halo remain owned by the map. Rebind after an SVG redraw.
export function layer({map,from,to,x,y,u,v,r,fromActor,toActor,span=5},canvas,kind,keep=false,incoming=false,effects){
  const fo=svg('foreignObject');
  const saved=[from.style.opacity,to.style.opacity];
  fo.dataset.prometheus=kind;
  fo.setAttribute('aria-hidden','true');
  fo.setAttribute('x',(x+u-span*r)/2);fo.setAttribute('y',(y+v-span*r)/2);
  fo.setAttribute('width',span*r);fo.setAttribute('height',span*r);
  fo.style.pointerEvents='none';
  canvas.style.cssText='width:100%;height:100%;display:block;pointer-events:none';
  fo.append(canvas);
  // The host map already owns the exact turn/team polygons. Highlight
  // those nodes instead of adding a second red/green mesh above them.
  const markers=kind==='idle'?[]:[...new Set([from.parentNode,to.parentNode])];
  for(const node of markers)node.setAttribute('data-hex-contact','');
  map.append(fo);
  const target=incoming?from:to,attacker=incoming?to:from;
  const drop=kind==='down'?descent(map,target,incoming?x:u,incoming?y:v,r,incoming?fromActor:toActor,effects):null;
  fo.style.opacity='0';
  const remove=()=>{
    fo.remove();drop?.remove();
    for(const node of markers)node.removeAttribute('data-hex-contact');
    from.style.opacity=saved[0];to.style.opacity=saved[1];
  };
  function position(t){
    const end=drop?END:3.14;
    const final=keep||kind==='idle'?0:ease((t-end+.19)/.19);
    attacker.style.opacity=String(final);
    fo.style.opacity=String(1-final);
    if(drop)drop.position(t);
    else target.style.opacity=String(final);
  }
  return {position,remove,map,from,to};
}
