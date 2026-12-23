import {afterEach,expect,it,vi} from 'vitest';
import {roomDisplay} from '../features/map/prometheus/room-display.js';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

it('keeps the exploration device through a background pause but releases it on session change',async()=>{
  vi.useFakeTimers();
  const doc=Object.assign(new EventTarget(),{hidden:false,
    createElement:()=>({style:{},setAttribute(){},remove(){}})});
  const callbacks=new Map();
  let count=0;
  vi.stubGlobal('document',doc);
  vi.stubGlobal('window',{});
  vi.stubGlobal('matchMedia',()=>new EventTarget());
  vi.stubGlobal('requestAnimationFrame',fn=>{callbacks.set(++count,fn);return count;});
  vi.stubGlobal('cancelAnimationFrame',id=>callbacks.delete(id));
  function step(){
    expect(callbacks.size).toBe(1);
    const [id,fn]=callbacks.entries().next().value;
    callbacks.delete(id);fn(performance.now());
  }
  function hide(hidden){
    doc.hidden=hidden;
    doc.dispatchEvent(new Event('visibilitychange'));
  }
  const v={map:{id:'map',width:440,height:360},gm:true,ready:true,session:'one',
    layer:{isConnected:true,clientWidth:440,clientHeight:360,viewBox:{baseVal:{x:0,y:0,width:440,height:360}}},
    rows:[{id:'a',character_id:'hero',q:1,r:1,player_visible:true,name:'Astrid Eldhjärta'}],
    pieces:{children:[{dataset:{figureId:'a'},querySelector:()=>({})}]}};
  const scene={name:'WebGPU',destroy:vi.fn(),draw:vi.fn(()=>null)};
  const stage={acquire:vi.fn(async()=>scene),dispose:vi.fn()};
  const menu={mode:'max3d',camera:'map',fallback:vi.fn()};
  const display=roomDisplay(v,{menu,viewport:{ownerDocument:doc},current:()=>true,
    grid:()=>({pitch:38,width:42,size:24}),areas:()=>[],day:()=>0,stage});
  display.measurement.start();
  display.sync();step();await vi.advanceTimersByTimeAsync(0);step();
  expect(scene.draw).toHaveBeenCalledOnce();
  hide(true);display.sync();
  await vi.advanceTimersByTimeAsync(20000);
  expect(callbacks.size).toBe(0);
  expect(scene.destroy).not.toHaveBeenCalled();
  hide(false);display.sync();step();
  expect(scene.draw).toHaveBeenCalledTimes(2);
  expect(stage.acquire).toHaveBeenCalledOnce();
  expect(display.measurement.stop().events).toMatchObject({suspend:1,start:1,stop:0,retry:0,fallback:0});
  hide(true);v.session='two';display.sync();
  expect(scene.destroy).toHaveBeenCalledOnce();
  display.destroy();hide(false);
  expect(callbacks.size).toBe(0);
});
