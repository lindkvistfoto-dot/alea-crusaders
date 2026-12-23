import {afterEach,expect,it,vi} from 'vitest';
import {createCameraSlots,separateCamera} from '../features/map/olympus/camera.js';
import {figureSettings} from '../features/map/prometheus/settings.js';

afterEach(()=>vi.unstubAllGlobals());

function setup(){
  const data=new Map(),storage={
    getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)
  };
  const current={user:'sl',campaign:'kandra',map:'hallen',separate:false};
  const menu={camera:'fight',yaw:1.75,pitch:52.25,restoreCamera:vi.fn()};
  const view={x:-200,y:-330,scale:2.5,fitted:true,selected:'not camera data'};
  const read=vi.fn(()=>view),apply=vi.fn();
  const options={scope:()=>current,menu,read,apply,storage};
  return {data,current,view,options,slots:createCameraSlots(options)};
}

it('keeps four independent names across reloads, edits and removal',()=>{
  const {slots,options,view,data}=setup();
  const other=createCameraSlots(options);
  expect(slots.save(1,'  Porten  ')).toBe(true);
  expect(other.save(4)).toBe(true);
  expect(other.save(2,'Altaret')).toBe(true);
  view.x=5;
  expect(slots.save(1)).toBe(true);
  expect(other.list()).toEqual(['Porten','Altaret',null,'Vy 4']);
  expect(other.restore(1)).toBe(true);
  expect(options.apply).toHaveBeenCalledWith({x:5,y:-330,scale:2.5,fitted:false});
  expect(options.menu.restoreCamera).toHaveBeenCalledWith({camera:'fight',yaw:1.75,pitch:52.25});
  expect([...data.values()].join('')).not.toContain('selected');
  expect(other.remove(2)).toBe(true);
  expect(slots.restore(2)).toBe(false);
  expect(slots.list()).toEqual(['Porten',null,null,'Vy 4']);
  for(const n of [0,5,1.5,'1'])expect(slots.save(n)).toBe(false);
});

it('rechecks user, campaign, map and view type on every action',()=>{
  const {slots,options,current}=setup();
  slots.save(2,'Hallen');
  for(const key of ['user','campaign','map','separate']){
    const original=current[key];
    current[key]=key==='separate'?true:'other';
    expect(slots.list()[1]).toBeNull();
    expect(slots.restore(2)).toBe(false);
    current[key]=original;
  }
  current.separate=true;
  expect(slots.save(2)).toBe(false);
  options.read.mockReturnValue({x:62,y:73,zoom:4});
  expect(slots.save(2,'Arena')).toBe(true);
  expect(slots.restore(2)).toBe(true);
  expect(options.apply).toHaveBeenCalledWith({x:62,y:73,zoom:4});
  current.separate=false;
  expect(slots.list()[1]).toBe('Hallen');
  current.user=null;
  expect(slots.save(1)).toBe(false);
  expect(slots.remove(2)).toBe(false);
  expect(createCameraSlots({...options,scope:()=>null}).restore(2)).toBe(false);
});

it('rejects invalid views, blocked storage and a detached frame without switching angles',()=>{
  const {slots,options,data}=setup();
  slots.save(1);
  const [[key,json]]=data;
  const record=JSON.parse(json);
  for(const patch of [{yaw:null},{yaw:-1},{pitch:95},{camera:'constructor'},{view:{x:1,y:2,scale:0}}]){
    data.set(key,JSON.stringify({...record,...patch}));
    expect(slots.restore(1)).toBe(false);
  }
  data.set(key,'{');
  expect(slots.restore(1)).toBe(false);
  expect(options.apply).not.toHaveBeenCalled();
  data.set(key,json);
  options.apply.mockReturnValue(false);
  expect(slots.restore(1)).toBe(false);
  expect(options.menu.restoreCamera).not.toHaveBeenCalled();
  const denied=()=>{throw Error('disabled');};
  const unavailable=createCameraSlots({...options,storage:{getItem:denied,setItem:denied,removeItem:denied}});
  expect(unavailable.list()).toEqual([null,null,null,null]);
  expect(unavailable.save(1)).toBe(false);
  expect(unavailable.remove(1)).toBe(false);
});

it('applies separate board coordinates only when the scene owns an idle viewport',()=>{
  const apply=vi.fn(),pointers=new Map();
  vi.stubGlobal('document',{querySelector:()=>({})});
  vi.stubGlobal('combatMovementDrag',null);
  vi.stubGlobal('combatMapPointers',pointers);
  vi.stubGlobal('combatMapViewGeometry',()=>({width:600,height:400}));
  vi.stubGlobal('combatMapEnsureView',vi.fn());
  vi.stubGlobal('combatMapView',{x:5,y:1,zoom:2});
  vi.stubGlobal('combatMapPreset','medium');
  vi.stubGlobal('combatMapApplyView',apply);
  const frame=separateCamera(),saved=frame.read();
  combatMapView.x=130;
  pointers.set(1,{});
  expect(frame.read()).toBeNull();
  expect(frame.apply(saved)).toBe(false);
  pointers.clear();
  expect(frame.apply({...saved,zoom:9})).toBe(false);
  expect(frame.apply(saved)).toBe(true);
  expect(combatMapView).toEqual({x:5,y:1,zoom:2});
  expect(combatMapPreset).toBeNull();
  expect(apply).toHaveBeenCalledTimes(1);
});

it('recalls a free 3D angle and a preset without changing figure quality or the default camera',()=>{
  const element=()=>({style:{},add(){},append(){},setAttribute(){},addEventListener(){}});
  vi.stubGlobal('document',{createElement:element});
  vi.stubGlobal('Option',class {});
  const setItem=vi.fn(),redraw=vi.fn(),quality=vi.fn();
  vi.stubGlobal('window',{localStorage:{getItem:()=>null,setItem}});
  const menu=figureSettings(element(),quality,()=>({redraw}));
  menu.present(()=>{});
  menu.restoreCamera({camera:'low',yaw:Math.PI/2,pitch:42.5});
  expect(menu.camera).toBe('low');
  expect(menu.pitch).toBe(42.5);
  expect(menu.yaw).toBeCloseTo(Math.PI/2);
  menu.restoreCamera({camera:'map',yaw:0});
  expect(menu.pitch).toBeUndefined();
  expect(menu.yaw).toBe(0);
  expect(quality).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
  expect(redraw).toHaveBeenCalledTimes(2);
});
