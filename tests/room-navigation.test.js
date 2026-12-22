import {afterEach,expect,it,vi} from 'vitest';
import {roomNavigation} from '../features/map/prometheus/room-navigation.js';
import {framing,screenPoint} from '../features/map/prometheus/pixi-camera.js';

afterEach(()=>vi.unstubAllGlobals());
function fixture(camera='low',environment='development'){
  const view={x:-400,y:-200,scale:1,fitted:true};
  const bounds={left:35,top:25,width:640,height:380};
  const target={clientWidth:640,clientHeight:380,viewBox:{get baseVal(){
    return {x:(-320-view.x)/view.scale,y:(-190-view.y)/view.scale,
      width:640/view.scale,height:380/view.scale};
  }}};
  const lens=()=>framing(target,[{model:'astrid',r:40,x:380,y:180}],{shadows:'ultra'},camera,null,null,.85).cam;
  const point=(x,y)=>screenPoint(lens(),bounds,x,y);
  const projection={mode:lens().near?camera:'fight',point};
  const v={layer:{prometheusProjection:projection},objects:{active:false}};
  const viewport=new EventTarget(),pointers=new Map(),paint=vi.fn();
  const zoom=vi.fn((factor,x,y)=>{
    const next=Math.min(6,Math.max(.15,view.scale*factor));
    const dx=x-bounds.left-320,dy=y-bounds.top-190;
    view.x=dx-(dx-view.x)*next/view.scale;view.y=dy-(dy-view.y)*next/view.scale;
    view.scale=next;view.fitted=false;paint();
  });
  const drag={x:170,y:186,mx:view.x,my:view.y};
  const globals={ALEA_SUPABASE_CONFIG:{name:environment},mapView:view,mapPointers:pointers,
    mapDragStart:drag,mapDidDrag:false,mapPinchStart:null,applyMapTransform:paint,mapZoomAt:zoom};
  for(const [name,value] of Object.entries(globals))vi.stubGlobal(name,value);
  const cleanup=roomNavigation(viewport,v);
  const native=vi.fn();
  for(const type of ['pointermove','wheel','pointerup'])viewport.addEventListener(type,native);
  function emit(type,x,y,id=1,delta=-1){
    const event=Object.assign(new Event(type,{cancelable:true}),{
      clientX:x,clientY:y,pointerId:id,deltaY:delta
    });
    viewport.dispatchEvent(event);return event;
  }
  return {point,v,view,pointers,paint,zoom,native,emit,cleanup,drag,viewport};
}
function same(a,b){
  expect(a.x).toBeCloseTo(b.x,7);expect(a.y).toBeCloseTo(b.y,7);
}
it.each(['map','fight','low'])('anchors cursor zoom and pan in rotated exploration %s',mode=>{
  const {point,view,emit,pointers,drag,native}=fixture(mode);
  const anchor=point(170,186);
  expect(emit('wheel',170,186).defaultPrevented).toBe(true);
  same(anchor,point(170,186));
  pointers.set(1,{x:170,y:186});
  emit('pointermove',173,190);
  expect(globalThis.mapDidDrag).toBe(false);
  emit('pointermove',266,231);
  expect(globalThis.mapDidDrag).toBe(true);
  same(anchor,point(266,231));
  expect(drag.mx+96).toBeCloseTo(view.x,7);
  expect(drag.my+45).toBeCloseTo(view.y,7);
  expect(native).not.toHaveBeenCalled();
});
it('combines pinch travel with clamped scale and keeps native release',()=>{
  const {point,view,pointers,emit,native}=fixture();
  pointers.set(1,{x:240,y:160});pointers.set(2,{x:260,y:160});
  globalThis.mapPinchStart={distance:20,scale:1};
  const anchor=point(250,160);
  emit('pointermove',460,220,2);
  expect(view.scale).toBe(6);same(anchor,point(350,190));
  emit('pointermove',260,260,1);
  same(anchor,point(360,240));
  expect(emit('pointerup',460,220,2).defaultPrevented).toBe(false);
  expect(globalThis.mapDidDrag).toBe(true);expect(native).toHaveBeenCalledOnce();
});
it('keeps portrait and duel still without mistaking drags for taps',()=>{
  const {view,zoom,paint,pointers,emit,native}=fixture('portrait');
  pointers.set(1,{x:170,y:186});
  emit('pointermove',240,150);emit('wheel',240,150);
  expect(globalThis.mapDidDrag).toBe(true);
  expect(view.fitted).toBe(true);
  expect(paint).not.toHaveBeenCalled();expect(zoom).not.toHaveBeenCalled();
  expect(native).not.toHaveBeenCalled();
});
it('leaves 2D, editor, figure movement, controls and restored map events untouched',()=>{
  const {emit,paint,native,v,cleanup,viewport}=fixture();
  emit('pointermove',21,33,45);
  v.objects.active=true;emit('wheel',21,33);v.objects.active=false;
  v.encounter='session';emit('wheel',21,33);v.encounter=null;
  viewport.closest=()=>({});emit('wheel',21,33);delete viewport.closest;
  const lens=v.layer.prometheusProjection;
  delete v.layer.prometheusProjection;emit('wheel',21,33);
  v.layer.prometheusProjection=lens;
  cleanup();cleanup();emit('wheel',21,33);
  expect(native).toHaveBeenCalledTimes(6);expect(paint).not.toHaveBeenCalled();
});
it('never changes the LIVE viewport',()=>{
  const {native,emit}=fixture('low','production');
  emit('wheel',120,116);expect(native).toHaveBeenCalledOnce();
});
