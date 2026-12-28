import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {mapLayerVisibility} from '../features/map/map-layer-visibility.js';
import {syncFire} from '../features/map/salamander-fire.js';

const ticker=vi.hoisted(()=>({start:vi.fn(),stop:vi.fn(),add:vi.fn()}));
vi.mock('pixi.js',()=>({Ticker:class {constructor(){return ticker;}}}));
vi.mock('../features/map/salamander-ritual.js',()=>({ignite:()=>({draw:()=>true,finish(){}})}));

const subscribers=new Map();
function change(node,key){
  for(const [observer,targets] of subscribers){
    if(targets.get(node)?.includes(key))observer.notify();
  }
}
beforeEach(()=>{
  vi.stubGlobal('MutationObserver',class {
    constructor(notify){this.notify=notify;this.targets=new Map();}
    observe(node,{attributeFilter}){this.targets.set(node,attributeFilter);subscribers.set(this,this.targets);}
    disconnect(){this.targets.clear();}
  });
});
afterEach(()=>{
  syncFire(null,[]);
  subscribers.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('pauses only the GAIA raster and follows the retained mount to the next SVG',()=>{
  const svg=()=>({paved:true,hasAttribute(key){return key==='data-gaia-paved'&&this.paved;}});
  const first=svg(),next=svg(),wrapper={parentElement:first};
  const host={parentElement:wrapper,matches:s=>s.includes('data-kartakademin-mount')};
  const notify=vi.fn();
  const lights=mapLayerVisibility(host,notify,true);
  const fire=mapLayerVisibility(host,notify);
  expect(lights.hidden).toBe(true);
  expect(fire.hidden).toBe(false);
  wrapper.parentElement=next;
  lights.refresh();
  first.paved=false;change(first,'data-gaia-paved');
  expect(lights.hidden).toBe(true);
  next.paved=false;change(next,'data-gaia-paved');
  expect(notify.mock.calls).toEqual([[false]]);
  lights.disconnect();
  next.paved=true;change(next,'data-gaia-paved');
  expect(notify).toHaveBeenCalledTimes(1);
  fire.disconnect();
});

it('waits for the page, iframe and exploration viewport to all be visible',()=>{
  const page={classList:{contains:()=>false}},frame={hidden:false};
  const area={separate:false,classList:{contains:k=>k==='encounter-on-separate-map'&&area.separate}};
  const host={ownerDocument:{defaultView:{frameElement:frame}},closest:key=>
    key==='#mapViewport'?{closest:()=>area}:page};
  const notify=vi.fn(),watch=mapLayerVisibility(host,notify,true);
  area.separate=true;change(area,'class');
  page.hidden=true;change(page,'hidden');
  frame.hidden=true;change(frame,'hidden');
  area.separate=false;change(area,'class');
  page.hidden=false;change(page,'hidden');
  expect(watch.hidden).toBe(true);
  frame.hidden=false;change(frame,'hidden');
  expect(notify.mock.calls).toEqual([[true],[false]]);
  watch.disconnect();
});

it('keeps the SVG fire ticker idle under a shared 3D face and resumes on worker fallback',()=>{
  vi.stubGlobal('document',{addEventListener(){}});
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){}}));
  vi.stubGlobal('Image',class {decode(){return new Promise(()=>{});}});
  const face={style:{opacity:'0'},dataset:{}};
  const token={dataset:{tokenId:'flame'}};
  const pose={isConnected:true,closest:s=>s==='[data-face]'?face:token,
    querySelector:()=>({getAttribute:()=>'pose.webp'})};
  syncFire({querySelectorAll:()=>[pose]},[{id:'summon:flame'}],80,new Map([['flame',{start:0}]]));
  expect(ticker.start).not.toHaveBeenCalled();
  face.style.opacity='';change(face,'style');
  expect(ticker.start).toHaveBeenCalledTimes(1);
  ticker.stop.mockClear();
  face.dataset.magicActive='fire';change(face,'data-magic-active');
  expect(ticker.stop).toHaveBeenCalledTimes(1);
  delete face.dataset.magicActive;change(face,'data-magic-active');
  expect(ticker.start).toHaveBeenCalledTimes(2);
  syncFire(null,[]);
  change(face,'style');
  expect(ticker.start).toHaveBeenCalledTimes(2);
});
