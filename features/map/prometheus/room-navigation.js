import {desktopCamera} from './desktop-camera.js';
import {moveGround} from './shared-ground.js';

// The classic map owns pointer capture, zone presses, pinch limits and release.
// Only replace its screen-space delta while a projected room is on display.
// Its state is declared with top-level let in the classic script, not on window.
export function roomNavigation(viewport,v,menu,current,center){
  if(globalThis.ALEA_SUPABASE_CONFIG?.name!=='development')return ()=>{};
  const context={
    camera:()=>mapView,
    zoom:(factor,x,y)=>mapZoomAt(factor,x,y),
    pan(dx,dy){mapView.fitted=false;mapView.x+=dx;mapView.y+=dy;applyMapTransform();}
  };
  const detach=menu&&desktopCamera(viewport,{
    menu,context,reset:center,surface:()=>viewport,
    active:()=>current()&&v.ready&&!v.encounter&&!v.overview&&!v.objects?.active&&!mapPointers.size,
    focus:key=>v.focusCamera(key),actions:e=>v.picking?.actions(e),
    projection:()=>v.layer?.prometheusProjection
  });
  function projection(e){
    if(e.defaultPrevented||v.encounter||v.objects?.active||
       e.target?.closest?.('button,input,select,textarea,a,[data-secret-eye],[data-handle],[data-object-hit]'))return;
    return v.layer?.prometheusProjection;
  }
  function consume(e){
    if(e.cancelable)e.preventDefault();
    e.stopImmediatePropagation();
  }
  function wheel(e){
    const lens=projection(e);
    if(!lens||!e.deltaY)return;
    consume(e);
    const anchor={x:e.clientX,y:e.clientY};
    moveGround(context,lens,anchor,anchor,e.deltaY<0?1.12:1/1.12);
  }
  function move(e){
    const lens=projection(e);
    if(!lens||!mapPointers.has(e.pointerId))return;
    consume(e);
    const before=mapPointers.get(e.pointerId),after={x:e.clientX,y:e.clientY};
    mapPointers.set(e.pointerId,after);
    if(mapPointers.size===1&&mapDragStart){
      const dx=after.x-mapDragStart.x,dy=after.y-mapDragStart.y;
      if(Math.hypot(dx,dy)>5){
        mapDidDrag=true;
        if(lens.mode==='fight')mapView.fitted=false;
      }
      moveGround(context,lens,before,after);
      // The unprojected handler may take over mid-drag on a 2D fallback.
      mapDragStart.mx=mapView.x-dx;
      mapDragStart.my=mapView.y-dy;
    }else if(mapPointers.size===2&&mapPinchStart){
      mapDidDrag=true;
      const [a,b]=mapPointers.values(),other=a===after?b:a;
      const centre=p=>({x:(p.x+other.x)/2,y:(p.y+other.y)/2});
      const distance=Math.hypot(a.x-b.x,a.y-b.y);
      const ratio=mapPinchStart.distance>0?
        mapPinchStart.scale*distance/(mapPinchStart.distance*mapView.scale):1;
      moveGround(context,lens,centre(before),centre(after),ratio);
    }
  }
  function release(e){
    // After a two-finger gesture the last lifted finger is never a tap.
    if(projection(e)&&mapPointers.size>1&&mapPointers.has(e.pointerId))mapDidDrag=true;
  }
  const options={capture:true,passive:false};
  viewport.addEventListener('wheel',wheel,options);
  viewport.addEventListener('pointermove',move,options);
  viewport.addEventListener('pointerup',release,options);
  viewport.addEventListener('pointercancel',release,options);
  return ()=>{
    detach?.();
    viewport.removeEventListener('wheel',wheel,options);
    viewport.removeEventListener('pointermove',move,options);
    viewport.removeEventListener('pointerup',release,options);
    viewport.removeEventListener('pointercancel',release,options);
  };
}
