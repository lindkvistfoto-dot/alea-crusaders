import {afterEach,expect,it,vi} from 'vitest';
import {startClassic} from '../dev-tests/prometheus-173/baseline.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {preset} from '../dev-tests/prometheus-173/plan.js';
import {radius} from '../dev-tests/bystrid-rotation/trial.js';
import {framing} from '../features/map/prometheus/pixi-camera.js';

afterEach(()=>vi.unstubAllGlobals());

// Drive the real pixiBoard scheduler without a GPU, network or campaign.
function fixture(){
  let callback,map;
  const visuals=new Map();
  vi.stubGlobal('requestAnimationFrame',fn=>{callback=fn;return 1;});
  vi.stubGlobal('cancelAnimationFrame',()=>{callback=null;});
  vi.stubGlobal('getComputedStyle',()=>({position:'relative'}));
  vi.stubGlobal('CSS',{escape:s=>s});
  function element(tag){
    const attrs=new Map();
    const node={style:{},dataset:{},children:[],ownerDocument:document,isConnected:true,
      clientLeft:0,clientTop:0,clientWidth:432,clientHeight:432,
      getBoundingClientRect:()=>({left:0,top:0,width:432,height:432}),
      getAttribute:k=>attrs.get(k)??null,removeAttribute:k=>attrs.delete(k),hasAttribute:k=>attrs.has(k),
      setAttribute(k,v){
        attrs.set(k,String(v));
        if(k==='viewBox'){
          const [x,y,width,height]=v.split(' ').map(Number);
          this.viewBox={baseVal:{x,y,width,height}};
        }
        if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-(\w)/g,(_,s)=>s.toUpperCase())]=String(v);
      },
      remove(){
        if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);
        this.parentNode=this.parentElement=null;
      },
      append(...nodes){
        for(const n of nodes){
          n.remove();n.parentElement=n.parentNode=this;
          if(n.dataset.icarus)visuals.set(this.dataset.tokenId,n);
          this.children.push(n);
        }
      },
      replaceChildren(){this.children=[];},
      after(n){this.parentNode.append(n);},before(n){this.parentNode.append(n);},
      matches:()=>false,closest:()=>null,contains:n=>n?.dataset?.icarus==='ground',
      querySelector(selector){
        if(selector==='.combat-board .combat-map-svg')return map;
        return visuals.get(selector.match(/data-token-id="(.*?)"/)?.[1]);
      }
    };
    if(tag==='svg')map=node;
    return node;
  }
  vi.stubGlobal('document',{hidden:false,createElement:element,createElementNS:(_,tag)=>element(tag)});
  const host=element('div'),canvas=element('canvas'),world=createWorld(),fail=vi.fn();
  canvas.width=canvas.height=1014;host.append(canvas);
  const destroy=vi.fn(),board={canvas,name:'WebGPU',limit:8192,destroy};
  const ac=new AbortController(),config={profile:'film3d',size:1014};
  const {css,span,center:[x,y]}=preset(config.size);
  const viewport={clientWidth:css,clientHeight:css,viewBox:{baseVal:{x:x-span/2,y:y-span/2,width:span,height:span}}};
  const step=vi.fn(now=>{
    const {items,focus,yaw}=world.frame(now,'J');
    const rect=framing(viewport,items,{shadows:'ultra'},'map',focus,null,yaw);
    return {ready:items,rect,complete:true};
  });
  const stop=startClassic({config,world,ui:{board:host},views:{board},step,fail,signal:ac.signal});
  return {map,step,stop,ac,canvas,host,fail,destroy,visuals,tick:now=>callback?.(now)};
}

it('borrows the canvas, projects the submitted pose and retains it through a skipped pulse',async()=>{
  const {map,step,stop,canvas,host,fail,destroy,visuals,tick}=fixture();
  await Promise.resolve();
  tick(1000);
  expect(step).toHaveBeenCalledWith(1000);
  const pose=step.mock.results[0].value;
  expect(pose.ready).toHaveLength(8);
  expect(pose.ready[0].r).toBe(1);
  expect(pose.rect.cam.cw).toBe(390);
  expect([...visuals.values()].every(p=>p.dataset.prometheusPainted==='1')).toBe(true);
  const centre=map.prometheusProjection.point(216,216);
  expect(centre.x).toBeCloseTo(pose.rect.cx*radius);
  expect(centre.y).toBeCloseTo(pose.rect.cy*radius);
  const previous=map.style.transform;
  step.mockReturnValueOnce(undefined);
  tick(1020);
  expect(map.style.transform).toBe(previous);
  tick(4000);
  expect(map.style.transform).not.toBe(previous);
  expect(canvas.width).toBe(1014);
  expect(host.children).not.toContain(canvas);
  stop();stop();tick(4100);
  expect(step).toHaveBeenCalledTimes(3);
  expect(host.children).toEqual([canvas]);
  expect(destroy).not.toHaveBeenCalled();
  expect(fail).not.toHaveBeenCalled();
});

it('cancels the queued controller on an immediate abort',async()=>{
  const {step,ac,host,canvas,tick}=fixture();
  ac.abort();await Promise.resolve();tick(10);
  expect(host.children).toEqual([canvas]);
  expect(step).not.toHaveBeenCalled();
});

it('reports a synchronous draw failure once without opening a different renderer',async()=>{
  const {step,host,canvas,tick,fail}=fixture();
  const error=Error('draw');
  step.mockImplementation(()=>{throw error;});
  await Promise.resolve();tick(10);await Promise.resolve();tick(30);
  expect(fail).toHaveBeenCalledExactlyOnceWith(error);
  expect(host.children).toEqual([canvas]);
  expect(step).toHaveBeenCalledTimes(1);
});
