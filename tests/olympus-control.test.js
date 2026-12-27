import {afterEach,expect,it,vi} from 'vitest';
import {advance,dayCommand,managedCampaigns} from '../features/map/olympus/control-actions.js';
import {intrinsicPoint,location} from '../features/map/olympus/control-map.js';
import {createPlacement} from '../features/map/olympus/placement.js';
import {nearestHex} from '../features/map/adventure-hex.js';

afterEach(()=>vi.unstubAllGlobals());

it('projects CSS coordinates onto the original hexes after zoom and pan',()=>{
  const rect={left:-100,top:40,width:1000,height:500},grid={width:40,pitch:36};
  const cell={q:3,r:2};
  const point=intrinsicPoint(rect,2000,1000,{clientX:-20,clientY:76});
  expect(point).toEqual(location(grid,cell));
  expect(nearestHex(grid,point)).toEqual(cell);
  expect(location({...grid,offsetX:50,offsetY:28},cell)).toEqual([210,100]);
  expect(intrinsicPoint(rect,2000,1000,{clientX:901,clientY:100})).toBeNull();
  expect(intrinsicPoint({...rect,width:0},20,10,{})).toBeNull();
});

function placementFixture(){
  let revision=1;
  const viewport=new EventTarget(),release=vi.fn(t=>t.committing()),begin=vi.fn(()=>true),move=vi.fn();
  const placement=createPlacement({viewport,resolve:()=>({revision}),begin,release,move,clear:vi.fn(),changed:vi.fn()});
  return {placement,begin,release,move,stale(){revision++;}};
}
it('accepts a click once and rejects a stale or invalid point',()=>{
  const {placement,move,release,stale}=placementFixture();
  placement.arm({instance:'1'});
  placement.placeAt(Infinity,5);
  expect(move).not.toHaveBeenCalled();
  stale();placement.placeAt(42,65);
  expect(placement.current).toBeNull();
  placement.arm({instance:'2'});placement.placeAt(42,65);placement.placeAt(88,19);
  expect(move.mock.calls[0][1].olympusMap).toEqual([42,65]);
  expect(release).toHaveBeenCalledTimes(1);
  placement.destroy();
});
it('requires the one-use nonce for native drops in either window',()=>{
  const {placement,begin,release}=placementFixture();
  const data=new Map(),event={type:'drop',preventDefault:vi.fn(),stopPropagation:vi.fn(),
    dataTransfer:{types:['application/x-alea-olympus'],setData:(k,v)=>data.set(k,v),getData:k=>data.get(k)},
    currentTarget:new EventTarget()};
  placement.arm({instance:'1'},event);
  placement.placeAt(10,20);
  data.clear();placement.placeAt(10,20,event);
  expect(begin).not.toHaveBeenCalled();
  placement.arm({instance:'2'},event);
  placement.placeAt(10,20,event);placement.placeAt(10,20,event);
  expect(begin.mock.calls[0][1].olympusMap).toEqual([10,20]);
  expect(release).toHaveBeenCalledTimes(1);
  placement.destroy();
});

it('keeps new day separate from rest and rejects invalid durations',()=>{
  expect(dayCommand('c','day','Regn')).toEqual(['advance_campaign_day',{p_campaign_id:'c',p_weather:'Regn',p_rest_hours:0}]);
  expect(dayCommand('c','rest',8)).toEqual(['apply_campaign_rest',{p_campaign_id:'c',p_rest_hours:8}]);
  for(const hours of [-1,0,2.1,25,NaN])expect(()=>dayCommand('c','rest',hours)).toThrow();
});
it('does not send stale commands or refresh the wrong campaign after a rest',async()=>{
  let live=false;
  const db=vi.fn(async()=>{live=false;}),reload=vi.fn();
  vi.stubGlobal('centralCampaignId','a');vi.stubGlobal('dbJson',db);
  vi.stubGlobal('campaignDayManager',()=>true);vi.stubGlobal('loadCampaignDayState',reload);
  await advance({campaign:'a'},'rest',6,()=>live);
  live=true;await advance({campaign:'b'},'rest',6,()=>live);
  expect(db).not.toHaveBeenCalled();
  await advance({campaign:'a'},'rest',6,()=>live);
  expect(db).toHaveBeenCalledTimes(1);
  expect(reload).not.toHaveBeenCalled();
});
it('limits GM choices to campaigns they manage, leaving the admin list to the existing loader',async()=>{
  vi.stubGlobal('supabaseSession',{user:{id:'u'}});
  vi.stubGlobal('activeUser',()=>({admin:false}));
  vi.stubGlobal('dbJson',vi.fn(async url=>url.startsWith('campaign_members?user_id=eq.u&role=eq.gm')?
    [{campaign_id:'c1'}]:[{id:'c2'},{id:'c1'}]));
  expect(await managedCampaigns()).toEqual([{id:'c1'}]);
  vi.stubGlobal('activeUser',()=>({admin:true}));
  vi.stubGlobal('readPlayableAdminCampaigns',async()=>[{id:'admin'}]);
  expect(await managedCampaigns()).toEqual([{id:'admin'}]);
});

it('does not retarget a move while the map is still finding its route',()=>{
  const move=vi.fn(),release=vi.fn();
  const placement=createPlacement({viewport:new EventTarget(),resolve:()=>({revision:1}),
    begin:()=>true,move,release,clear:vi.fn(),changed:vi.fn()});
  placement.arm({instance:'1'});
  placement.placeAt(51,76);
  placement.placeAt(22,39);
  expect(move).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  placement.destroy();
});
