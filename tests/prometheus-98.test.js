import {expect,it,vi} from 'vitest';
import {rangeLabel,ringLayout} from '../features/map/prometheus/arcane-menu.js';
import {objectAt} from '../features/map/prometheus/arcane-objects.js';
import {turnChoices} from '../features/map/prometheus/arcane-battle.js';
import {desktopCamera} from '../features/map/prometheus/desktop-camera.js';

it.each([[0,0],[1279,719],[640,360]])('keeps eight options in view at %i,%i',(x,y)=>{
  const {size,left,top,slots}=ringLayout(8,x,y,1280,720);
  expect(left).toBeGreaterThanOrEqual(8);
  expect(top).toBeGreaterThanOrEqual(8);
  expect(left+size).toBeLessThanOrEqual(1272);
  expect(top+size).toBeLessThanOrEqual(712);
  expect(new Set(slots.map(String)).size).toBe(8);
  expect(ringLayout(8,x,y,280,600)).toBeNull();
});
it('measures axial distance without claiming a route cost',()=>{
  expect(rangeLabel({q:-3,r:5},{q:1,r:2})).toBe('4 hex');
  expect(rangeLabel(null,{q:1,r:2})).toBe('');
});

function toolHost(blocked=''){
  const click=vi.fn();
  const host={querySelector:s=>({
    matches:()=>blocked==='disabled',closest:()=>blocked==='inert',
    getClientRects:()=>blocked==='hidden'?[]:[{}],querySelector:()=>null,click:()=>click(s)
  })};
  return {host,click};
}
it.each(['disabled','inert','hidden'])('does not expose %s tools',blocked=>{
  const {host}=toolHost(blocked);
  expect(turnChoices(host,{own:true})).toEqual([]);
});
it('only starts available actions, never submits a plan through a second click',()=>{
  const {host,click}=toolHost();
  const choices=opts=>turnChoices(host,opts).map(i=>i.id);
  expect(choices({own:false})).toEqual([]);
  expect(choices({own:true})).toEqual(['move','attack','magic','other']);
  expect(choices({own:true,planned:true})).toEqual(['move']);
  expect(choices({own:true,planning:true})).toEqual(['cancel']);
  expect(click).not.toHaveBeenCalled();
  turnChoices(host,{own:true})[1].run();
  expect(click).toHaveBeenCalledExactlyOnceWith('.combat-turn-actions .combat-row-attack');
});

const area={map_id:'room',status:'explored',shape_type:'rect',shape_data:{x:0,y:0,width:400,height:400}};
function hit(row,manager=true,areas=[area],point=[150,150]){
  return objectAt(point,{manager,mapId:'room',areas,size:()=>({width:100,depth:8}),
    definition:()=>({name:'Port',object_type:'door',door_style:'iron-double'}),
    rows:[{id:'gate',player_visible:true,x:150,y:150,rotation:0,door_swing:90,...row}]});
}
it('detects an open pair at both leaves but never in the gap',()=>{
  const row={opened:true};
  expect(hit(row)).toBeUndefined();
  for(const x of [100,200])expect(hit(row,true,[],[x,175]).change).toBe('closed');
});
it('keeps position locks separate from locked and sealed doors',()=>{
  expect(hit({locked:true}).change).toBe(-1);
  expect(hit({opening:{grade:0}}).change).toBeUndefined();
  expect(hit({opening:{grade:3}}).change).toBeUndefined();
  expect(hit({},false).change).toBeUndefined();
});
it('does not identify secret doors or reveal off-map or masked objects',()=>{
  expect(hit({secret_door:true},false)).toBeUndefined();
  expect(hit({player_visible:false},false)).toBeUndefined();
  expect(hit({},false,[{...area,map_id:'other'}])).toBeUndefined();
  expect(hit({},false,[area,{...area,status:'unknown'}])).toBeUndefined();
  expect(hit({},false,[])).toBeUndefined();
});

it('separates short right clicks from camera drags in 2D and 3D without swallowing touch',()=>{
  const win=Object.assign(new EventTarget(),{cancelAnimationFrame:vi.fn()});
  const doc=Object.assign(new EventTarget(),{defaultView:win,querySelectorAll:()=>[]});
  const host=Object.assign(new EventTarget(),{ownerDocument:doc,isConnected:true,
    getClientRects:()=>[{}],closest:()=>false,contains:()=>true,hasPointerCapture:()=>false,setPointerCapture:vi.fn()});
  const actions=vi.fn(),menu={canOrbit:()=>false,orbit:vi.fn()};
  const detach=desktopCamera(host,{active:()=>true,menu,surface:()=>host,actions});
  function emit(type,x=40,pointerType='mouse'){
    host.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{
      clientX:x,clientY:45,pointerId:1,button:2,buttons:2,pointerType
    }));
  }
  emit('pointerdown');emit('pointerup',43);
  expect(actions).toHaveBeenCalledOnce();
  menu.canOrbit=()=>true;
  emit('pointerdown');emit('pointermove',70);emit('pointerup',70);
  expect(menu.orbit).toHaveBeenCalledOnce();
  emit('pointerdown');emit('pointercancel');emit('pointerup');
  emit('pointerdown',40,'touch');emit('pointerup',40,'touch');
  expect(actions).toHaveBeenCalledOnce();
  detach();
});
