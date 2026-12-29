import {battlePicking} from './prometheus/battle-picking.js';
import {desktopCamera} from './prometheus/desktop-camera.js';
import {sharedGround,moveGround} from './prometheus/shared-ground.js';
import {adventureTacticalReadability} from './adventure-tactical-readability.js';
import {connectOlympusBattle} from './olympus/battle.js';

// The adventure page owns the painted surface, projection and camera. The
// embedded document draws interactive tactical SVG in the same coordinates.
export function connectEncounterCamera(context) {
  const root=document.documentElement;
  root.classList.add('adventure-tactical-overlay');
  window.aleaAdventureTacticalReadability=adventureTacticalReadability(context);
  const viewport=context.viewport;
  const cameraDock=viewport.parentElement?.querySelector('.adventure-camera-dock');
  const shell=document.getElementById('combatBody');
  const projection=()=>shell.querySelector('.combat-map-svg')?.prometheusProjection;
  if(context.livingHex){
    shell.prometheusGround=sharedGround(viewport,false,context.gaia);
    const clearGround=()=>shell.prometheusGround(null);
    context.attach?.({clearGround});
    window.addEventListener('pagehide',clearGround);
  }
  const geometry=combatRuntimeGeometry;
  window.combatRuntimeGeometry=()=>{
    const base=geometry(),grid=context.grid;
    return base && grid ? {...base,size:grid.size,xPitch:grid.width,rowPitch:grid.pitch,
      rows:base.height/grid.pitch,offsetX:0,offsetY:0} : base;
  };
  window.combatMapViewBox=()=>{
    const {x,y,width,height,scale}=context.camera();
    return {x:-x/scale,y:-y/scale,width:width/scale,height:height/scale};
  };
  window.combatMapEnsureView=()=>{};
  window.combatMapResetView=context.center;
  const originalMove=combatMapPointerMove,originalEnd=combatMapPointerEnd;
  const pointers=new Map();
  let dragged=false;
  function midpoint(){
    const [a,b]=pointers.values();
    return b ? {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)} : a;
  }
  window.combatMapWheel=event=>{
    event.preventDefault();
    const p={x:event.clientX,y:event.clientY},factor=event.deltaY<0?1.12:1/1.12;
    if(!moveGround(context,projection(),p,p,factor))context.zoom(factor,p.x,p.y);
  };
  window.combatMapPointerDown=event=>{
    if(event.button!==0 || combatMovementDrag)return;
    combatMapLastPointerType=event.pointerType;
    if(!pointers.size)dragged=false;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY});
    const id=(event.prometheusBody||event.target).closest('[data-token-id]')?.dataset.tokenId;
    if(id&&!event.altKey)context.select(combatants.find(actor=>actor.id===id)?.source_instance_key);
  };
  window.combatMapPointerMove=event=>{
    if(combatMovementDrag)return originalMove(event);
    const pointer=pointers.get(event.pointerId);
    if(!pointer)return;
    const before=midpoint();
    if(!dragged && pointers.size===1 && Math.hypot(event.clientX-pointer.startX,event.clientY-pointer.startY)<=5)return;
    dragged=true;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,{...pointer,x:event.clientX,y:event.clientY});
    const after=midpoint();
    const factor=before.d&&after.d?after.d/before.d:1;
    if(!moveGround(context,projection(),before,after,factor)){
      if(factor!==1)context.zoom(factor,before.x,before.y);
      context.pan(after.x-before.x,after.y-before.y);
    }
    combatMapSuppressClickUntil=Date.now()+350;
  };
  window.combatMapPointerEnd=event=>{
    pointers.delete(event.pointerId);
    if(combatMovementDrag)originalEnd(event);
  };
  window.addEventListener('blur',()=>pointers.clear());
  shell.addEventListener('click',event=>{
    if(dragged && Date.now()<combatMapSuppressClickUntil && event.target.closest('.combat-map-svg')){
      event.preventDefault();event.stopImmediatePropagation();
    }
  },true);
  shell.addEventListener('click',event=>{
    const svg=event.target.closest('.combat-map-svg');
    if(!svg||event.target.closest('[onclick]:not(svg)')||Date.now()<combatMapSuppressClickUntil)return;
    const point=combatSvgPoint(event,svg);
    if(point)context.pickRoom(point.x,point.y);
  });
  function layout(){
    if(root.classList.contains('adventure-encounter-report')){
      context.height(Math.ceil(shell.getBoundingClientRect().height)+24);
      return;
    }
    const work=viewport.closest('.mapworkarea');
    const style=getComputedStyle(work);
    root.toggleAttribute('data-stacked',style.gridTemplateColumns.split(' ').length===1);
    root.style.setProperty('--encounter-tracks',style.gridTemplateColumns);
    root.style.setProperty('--encounter-gap',style.columnGap);
    root.style.setProperty('--encounter-map-height',viewport.offsetHeight+'px');
    root.style.setProperty('--encounter-camera-space',(cameraDock?.offsetHeight||0)+'px');
    window.combatMapApplyView();
    context.height(Math.ceil(shell.getBoundingClientRect().height));
  }
  if(!context.gm){
    // The parent raster is already server-redacted. Clip tactical terrain,
    // movement and hit targets to the same explored rooms before painting.
    const ns='http://www.w3.org/2000/svg';
    function maskTactics(){
      const svg=shell.querySelector('.combat-map-svg');
      if(!svg)return;
      let clip=svg.querySelector('#encounter-discovery');
      if(!clip){
        const group=document.createElementNS(ns,'g');
        group.setAttribute('clip-path','url(#encounter-discovery)');
        for(const el of [...svg.children])if(el.tagName!=='defs')group.append(el);
        clip=document.createElementNS(ns,'clipPath');clip.id='encounter-discovery';
        const defs=document.createElementNS(ns,'defs');defs.append(clip);svg.append(defs,group);
      }
      clip.dataset.revision=String(Number(clip.dataset.revision||0)+1);
      clip.replaceChildren();
      for(const area of context.playerAreas()){
        const d=area.shape_data;
        const shape=document.createElementNS(ns,area.shape_type==='rect'?'rect':'polygon');
        if(area.shape_type==='rect'){
          for(const key of ['x','y','width','height'])shape.setAttribute(key,d[key]);
        }else shape.setAttribute('points',(d.points||[]).map(p=>p.join(',')).join(' '));
        clip.append(shape);
      }
    }
    // A replacement SVG may display the previous GPU frame immediately.
    // Install its own player mask before the compositor sees the canvas.
    shell.prometheusMask=svg=>{
      if(!svg.querySelector('#encounter-discovery'))maskTactics();
    };
    new MutationObserver(()=>{
      const svg=shell.querySelector('.combat-map-svg');
      if(svg)shell.prometheusMask(svg);
    }).observe(shell,{childList:true});
    window.aleaUpdateTacticalDiscovery=maskTactics;
  }
  const resize=new ResizeObserver(layout);
  resize.observe(viewport);resize.observe(shell);
  if(cameraDock)resize.observe(cameraDock);
  window.addEventListener('pagehide',()=>resize.disconnect(),{once:true});
  return layout;
}

// A separate scene owns its viewBox. A shared room instead uses the parent
// map transform, including the frame offset and the adventure zoom bounds.
export function connectDesktopBattle(context){
  const host=document.getElementById('combatBody');
  const surface=()=>host.querySelector('.combat-map-svg');
  connectOlympusBattle(context,host,surface,id=>focus('KeyC',id,false));
  function focus(key,inspect,zoom=true){
    const map=surface(),box=map.viewBox.baseVal;
    const target=inspect??(key==='Space'?activeCombat?.active_actor_id:combatSelectedTargetId);
    const points=[];
    for(const node of map.querySelectorAll('.combat-token-group[data-token-id]')){
      const actor=combatants.find(a=>a.id===node.dataset.tokenId);
      if(!combatIndicatorActorVisible(actor,context.gm))continue;
      if(key==='KeyG'?actor.side!=='heroes':actor.id!==target)continue;
      const data=node.querySelector('[data-icarus]')?.dataset;
      if(data&&Number.isFinite(+data.x + +data.y))points.push([+data.x,+data.y]);
    }
    if(!points.length)return;
    const mid=i=>{
      const values=points.map(p=>p[i]);
      return (Math.min(...values)+Math.max(...values))/2;
    };
    if(inspect&&zoom){
      if(context.camera){
        const {width,height,scale}=context.camera();
        const pitch=combatRuntimeGeometry()?.xPitch;
        const bounds=context.viewport.getBoundingClientRect(),frame=window.frameElement.getBoundingClientRect();
        if(pitch>0)context.zoom(Math.max(1,Math.min(width,height)/(4*pitch*scale)),
          bounds.left-frame.left+width/2,bounds.top-frame.top+height/2);
      }else combatMapZoomAt(null,null,Math.max(3,combatMapView.zoom));
    }
    center(mid(0),mid(1));
  }
  function center(x,y){
    const box=surface().viewBox.baseVal;
    const dx=box.x+box.width/2-x,dy=box.y+box.height/2-y;
    if(context.camera){
      const {scale}=context.camera();
      context.pan(dx*scale,dy*scale);
      if(surface()?.prometheusProjection)surface().prometheusGlide=true;
    }else{
      combatMapPreset=null;
      combatMapView.x-=dx;combatMapView.y-=dy;
      combatMapApplyView(true);
    }
  }
  function separate(map,a,b,factor){
    if(map.prometheusProjection||factor!==1){
      combatMapZoomAt(b.x,b.y,combatMapView.zoom*factor,a.x,a.y);
    }else{
      const box=map.viewBox.baseVal;
      const scale=Math.min(map.clientWidth/box.width,map.clientHeight/box.height);
      if(!scale)return;
      combatMapPreset=null;
      combatMapView.x-=(b.x-a.x)/scale;combatMapView.y-=(b.y-a.y)/scale;
      combatMapApplyView();
    }
  }
  const actions=battlePicking(host,context,surface,id=>focus('KeyC',id),focus,center);
  const detach=desktopCamera(host,{
    surface,context,actions,menu:context.desktopMenu,focus,reset:()=>combatMapResetView(),
    active:()=>context.active&&!combatMovementDrag&&!window.frameElement?.inert&&
      !document.documentElement.classList.contains('adventure-encounter-report'),
    move:context.camera?null:separate
  });
  window.addEventListener('pagehide',detach,{once:true});
}
