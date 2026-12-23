import {expect,it,vi} from 'vitest';
import {desktopCamera} from '../features/map/prometheus/desktop-camera.js';
import {framing,screenPoint,project} from '../features/map/prometheus/pixi-camera.js';

function setup(parent){
  let now=0,tick,editing=false;
  const win=Object.assign(new EventTarget(),{
    performance:{now:()=>now},requestAnimationFrame:cb=>{tick=cb;return 1;},
    cancelAnimationFrame:()=>{tick=null;},closest:()=>editing
  });
  if(parent)Object.assign(win,{parent,frameElement:{}});
  const doc=Object.assign(new EventTarget(),{defaultView:win,querySelectorAll:()=>[]});
  const host=Object.assign(new EventTarget(),{
    ownerDocument:doc,isConnected:true,getClientRects:()=>[{}],contains:()=>true,
    closest:()=>false,getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),
    setPointerCapture:vi.fn(),hasPointerCapture:()=>true,releasePointerCapture:vi.fn()
  });
  const menu={canOrbit:()=>true,orbit:vi.fn(),home:vi.fn(()=>true),preset:vi.fn(()=>true)};
  const context={pan:vi.fn(),zoom:vi.fn(),camera:()=>({scale:1})};
  const dispose=desktopCamera(host,{surface:()=>host,context,menu,active:()=>true});
  function emit(type,params={}){
    const event=Object.assign(new Event(type,{cancelable:true}),{
      clientX:20,clientY:20,pointerId:1,pointerType:'mouse',...params
    });
    (type.startsWith('key')?win:host).dispatchEvent(event);
    return event.defaultPrevented;
  }
  emit('pointerover');
  return {emit,menu,context,host,dispose,edit:()=>{editing=true;},step:ms=>{now+=ms;tick?.(now);}};
}
it('reserves left and touch for the native board and cancels capture on disposal',()=>{
  const {emit,menu,host,dispose}=setup();
  expect(emit('pointerdown',{button:0})).toBe(false);
  expect(emit('pointerdown',{button:2,pointerType:'touch'})).toBe(false);
  expect(emit('pointerdown',{button:2})).toBe(true);
  emit('pointermove',{clientX:24});
  expect(menu.orbit).not.toHaveBeenCalled();
  emit('pointermove',{clientX:120,clientY:60});
  expect(menu.orbit).toHaveBeenCalledWith(35,-10);
  dispose();
  expect(host.releasePointerCapture).toHaveBeenCalledWith(1);
  expect(emit('pointerdown',{button:2})).toBe(false);
});
it('keeps the short turn separate from the held turn, ignores editing and modifiers',()=>{
  const {emit,menu,step,edit}=setup();
  emit('keydown',{code:'KeyQ'});step(40);emit('keyup',{code:'KeyQ'});
  expect(menu.orbit).toHaveBeenCalledWith(-60,0);
  emit('keydown',{code:'KeyE'});step(260);emit('keyup',{code:'KeyE'});
  expect(menu.orbit).toHaveBeenCalledTimes(2);
  expect(menu.orbit.mock.calls[1][0]).toBeCloseTo(5.5);
  expect(emit('keydown',{code:'KeyW',ctrlKey:true})).toBe(false);
  edit();
  expect(emit('keydown',{code:'KeyW'})).toBe(false);
});
it('uses the screen direction for both WASD and middle drag after a quarter turn',()=>{
  const {emit,host,context,step}=setup();
  host.prometheusProjection={mode:'fight',point:(x,y)=>({x:y,y:-x})};
  emit('keydown',{code:'KeyW'});step(50);emit('keyup',{code:'KeyW'});
  expect(context.pan).toHaveBeenCalledWith(27,0);
  emit('pointerdown',{button:1});emit('pointermove',{clientY:47});
  expect(context.pan).toHaveBeenCalledTimes(2);
  expect(context.pan).toHaveBeenLastCalledWith(27,0);
});
it.each(['map','fight','low'])('keeps ground picking aligned at custom pitch in %s',mode=>{
  const map={clientWidth:800,clientHeight:600,viewBox:{baseVal:{x:0,y:0,width:800,height:600}}};
  const {cam}=framing(map,[{r:40,id:'a',x:400,y:300}],{},mode,'a',null,2.4,{pitch:57});
  expect(cam.s).toBeCloseTo(Math.sin(57*Math.PI/180));
  const [x,y]=project(cam,1,0,-2);
  const p=screenPoint(cam,{left:0,top:0,width:800,height:600},x,y);
  expect(p.x).toBeCloseTo(440);expect(p.y).toBeCloseTo(220);
});
it('accepts keys before the first battle click and removes parent handlers on exit',()=>{
  const parent=Object.assign(new EventTarget(),{document:{querySelectorAll:()=>[]}});
  const {menu,dispose}=setup(parent);
  const north=()=>parent.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyN'}));
  menu.north=vi.fn();
  north();dispose();north();
  expect(menu.north).toHaveBeenCalledTimes(1);
});
