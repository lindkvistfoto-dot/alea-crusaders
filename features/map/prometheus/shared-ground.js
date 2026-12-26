import {foundation} from './gaia.js';

// The parent already paints the authorised map, door, lighting and discovery
// layers in viewport coordinates. Project that surface once as a unit. Never
// clone a map, issue reads, change the campaign camera or transform the HUD.
export function sharedGround(viewport,interactive=false,gaia){
  const doc=viewport.ownerDocument;
  let plane,observer,base;
  function collect(){
    if(!plane)return;
    for(const node of [...viewport.children]){
      if(node!==plane&&!node.hasAttribute('data-room-overlay')&&node.id!=='mapPlaceholder')plane.append(node);
    }
  }
  const sync=()=>doc.defaultView?.aleaKartakademin?.syncCamera?.();
  const apply=(matrix,values,cam)=>{
    if(!matrix){
      if(!plane)return;
      observer.disconnect();
      base?.remove();base=null;
      plane.replaceWith(...plane.childNodes);
      plane=observer=null;
      delete viewport.prometheusGroundMatrix;
      sync();
      return;
    }
    if(!plane){
      plane=doc.createElement('div');
      plane.className='prometheus-ground';
      plane.style.cssText='position:absolute;inset:0;transform-origin:0 0;pointer-events:none';
      if(interactive)plane.style.pointerEvents='';
      viewport.prepend(plane);collect();
      if(gaia)base=foundation(viewport,plane,gaia);
      observer=new MutationObserver(collect);
      observer.observe(viewport,{childList:true});
    }
    base?.place(cam);
    plane.style.transform=matrix;
    viewport.prometheusGroundMatrix=values;
    sync();
  };
  apply.gaia=!!gaia;
  return apply;
}

// A shared map's native pan is in CSS pixels. Solve both ends of a
// pinch in ground coordinates, also when the parent clamps the zoom.
export function moveGround(context,projection,from,to=from,factor=1){
  if(!projection)return false;
  if(projection.mode!=='fight')return true;
  const before=projection.point(from.x,from.y);
  if(!Number.isFinite(before.x+before.y))return true;
  if(factor!==1&&Number.isFinite(factor)&&factor>0)context.zoom(factor,from.x,from.y);
  // projection.point reads the updated viewBox and current zoom.
  const after=projection.point(to.x,to.y);
  const {scale}=context.camera();
  const dx=(after.x-before.x)*scale,dy=(after.y-before.y)*scale;
  if(Number.isFinite(dx+dy)&&(dx||dy))context.pan(dx,dy);
  return true;
}
