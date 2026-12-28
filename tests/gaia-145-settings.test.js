import {afterEach,expect,it,vi} from 'vitest';
import {presets} from '../features/map/prometheus/quality.js';
import {sceneryProfile} from '../features/map/prometheus/scenery-quality.js';
import {figureSettings} from '../features/map/prometheus/settings.js';

afterEach(()=>vi.unstubAllGlobals());

it.each([
  ['base3d','base'],['high3d','3d'],['real3d','3d'],['film3d','3d'],['max3d','max']
])('uses %s as the default for each independent scenery choice', (mode,tier)=>{
  const base=presets[mode].pixi,original={...base};
  for(const terrain of ['auto','base','3d','max']){
    for(const objects of ['auto','base','3d','max']){
      const terrainTier=terrain==='auto'?tier:terrain;
      const objectTier=objects==='auto'?tier:objects;
      expect(sceneryProfile(base,{terrain,objects})).toEqual({
        ...original,terrainTier,objectTier,terrainMax:terrainTier==='max'
      });
    }
  }
  expect(base).toEqual(original);
});

it('applies explicit tiers to both views, with auto following each lens independently',()=>{
  const board=presets.max3d.pixi;
  const lens={...presets.real3d.pixi,camera2:true,limit:768};
  const choices={terrain:'base',objects:'auto'};
  expect(sceneryProfile(board,choices)).toMatchObject({terrainTier:'base',objectTier:'max',astridMax:true});
  expect(sceneryProfile(lens,choices)).toMatchObject({terrainTier:'base',objectTier:'3d',camera2:true,limit:768});
  expect(sceneryProfile(undefined,choices)).toBeUndefined();
});

const figureKey='alea.dev.prometheus.quality.v1',detailKey='alea.dev.prometheus.scenery.v1';
function toolbar(storage,getEngine){
  const nodes=[];
  function element(){
    const node={style:{},children:[],append(...children){this.children.push(...children);},
      add(child){this.children.push(child);},remove(){},after(){},
      setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this[k]=fn;}};
    nodes.push(node);return node;
  }
  vi.stubGlobal('document',{createElement:element});
  vi.stubGlobal('Option',class {constructor(title,value){this.title=title;this.value=value;}});
  vi.stubGlobal('window',{localStorage:storage});
  const apply=vi.fn(),menu=figureSettings(element(),apply,getEngine);
  const control=id=>nodes.find(node=>node.id===id);
  function choose(id,value){
    const select=control(id);
    select.value=value;
    select.change();
  }
  return {menu,apply,choose,control,detail:nodes.find(n=>n.className==='prometheus-scenery')};
}

it('restores device preferences without changing the saved actor profile or viewpoint',()=>{
  const values=new Map([[figureKey,'max3d']]);
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const {menu,apply,choose,detail}=toolbar(storage);
  expect(menu.scenery).toEqual({terrain:'3d',objects:'3d'});
  expect(detail.hidden).toBe(false);
  menu.present(()=>{});
  menu.restoreCamera({camera:'low',yaw:Math.PI/2,pitch:42});
  const initial=menu.scenery;
  choose('prometheusTerrain','max');
  choose('prometheusObjects','base');
  expect(apply.mock.calls).toEqual([['max3d'],['max3d']]);
  expect(menu.scenery).not.toBe(initial);
  expect(menu.scenery).toEqual({terrain:'max',objects:'base'});
  expect(values.get(figureKey)).toBe('max3d');
  expect(menu.camera).toBe('low');
  expect(menu.yaw).toBeCloseTo(Math.PI/2);
  expect(menu.pitch).toBe(42);
  const second=toolbar(storage);
  expect(second.control('prometheusTerrain').value).toBe('max');
  expect(second.control('prometheusObjects').value).toBe('base');
  second.choose('prometheusQuality','flat');
  expect(second.detail.hidden).toBe(true);
  second.choose('prometheusQuality','film3d');
  expect(second.detail.hidden).toBe(false);
  second.menu.fallback('pixi');
  expect(second.detail.hidden).toBe(true);
  second.menu.fallback(null);
  expect(second.detail.hidden).toBe(false);
  expect(second.menu.scenery).toEqual(menu.scenery);
});

it('validates each saved choice and keeps live overrides with inaccessible storage',()=>{
  const saved=JSON.stringify({terrain:'toString',objects:'3d'});
  const bad=toolbar({getItem:k=>k===detailKey?saved:null});
  expect(bad.menu.scenery).toEqual({terrain:'3d',objects:'3d'});
  const blocked=()=>{throw Error('Storage disabled');};
  const session=toolbar({getItem:blocked,setItem:blocked});
  expect(session.menu.scenery).toEqual({terrain:'3d',objects:'3d'});
  session.choose('prometheusObjects','max');
  expect(session.menu.scenery).toEqual({terrain:'3d',objects:'max'});
  expect(session.apply).toHaveBeenCalledWith('film3d');
});

it('redraws a running scene only when an override actually changes',()=>{
  const redraw=vi.fn();
  const {choose,apply}=toolbar(null,()=>({redraw}));
  choose('prometheusTerrain','base');
  choose('prometheusTerrain','base');
  choose('prometheusObjects','max');
  expect(redraw).toHaveBeenCalledTimes(2);
  expect(apply).not.toHaveBeenCalled();
});

it('keeps fresh maps at 3D through figure changes, retaining old explicit follow settings',()=>{
  const values=new Map();
  const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  const {menu,choose}=toolbar(storage);
  for(const mode of ['base3d','max3d','real3d']){
    choose('prometheusQuality',mode);
    expect(sceneryProfile(presets[mode].pixi,menu.scenery)).toMatchObject({terrainTier:'3d',objectTier:'3d'});
  }
  choose('prometheusTerrain','auto');
  choose('prometheusObjects','base');
  expect(toolbar(storage).menu.scenery).toEqual({terrain:'auto',objects:'base'});
});

it('samples all drag deltas immediately and updates controls once per queued battle frame',()=>{
  const storage={getItem:k=>k===figureKey?'max3d':null};
  const engine={cameraChanged:vi.fn(()=>true),redraw:vi.fn()};
  const {menu,control}=toolbar(storage,()=>engine);
  window.requestAnimationFrame=vi.fn();
  menu.present(()=>{});
  menu.restoreCamera({camera:'fight',yaw:0,pitch:20});
  engine.redraw.mockClear();
  const reset=control('prometheusRotation').children[1];
  for(let i=0;i<4;i++)menu.orbit(15,1);
  expect(menu.yaw).toBeCloseTo(Math.PI/3);
  expect(menu.pitch).toBe(24);
  expect(engine.redraw).not.toHaveBeenCalled();
  expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
  window.requestAnimationFrame.mock.calls[0][0]();
  expect(reset.textContent).toBe('60°');
  engine.cameraChanged.mockReturnValue(false);
  menu.north();
  expect(engine.redraw).toHaveBeenCalledTimes(1);
  expect(reset.textContent).toBe('0°');
});
