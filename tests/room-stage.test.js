import {expect,it,vi} from 'vitest';
import {roomStage} from '../features/map/prometheus/room-stage.js';
import {explorationPose,explorationCast} from '../features/map/prometheus/room-actors.js';
import {presets} from '../features/map/prometheus/quality.js';

const make=()=>({canvas:{remove:vi.fn()},empty:vi.fn(),draw:vi.fn(()=>['drawn']),destroy:vi.fn()});
const options=(backend='webgpu',profile=presets.film3d.pixi)=>({
  signal:new AbortController().signal,backend,profile,lost:vi.fn()
});

it.each(['webgpu','webgl'])('keeps one %s device across two changes of room owner',async backend=>{
  const renderer=make(),open=vi.fn(async()=>renderer);
  const stage=roomStage(open);
  const a=await stage.acquire(options(backend));
  a.destroy();
  const b=await stage.acquire(options());
  expect(a.draw()).toEqual([]);
  expect(b.draw()).toEqual(['drawn']);
  const c=await stage.acquire(options());
  b.destroy();
  expect(c.draw()).toEqual(['drawn']);
  expect(b.draw()).toEqual([]);
  expect(renderer.empty).toHaveBeenCalledTimes(2);
  expect(open).toHaveBeenCalledTimes(1);
  stage.dispose();stage.dispose();
  expect(renderer.destroy).toHaveBeenCalledTimes(1);
  expect(c.draw()).toEqual([]);
});

it('cancels a stale renderer after a room closes while its assets are loading',async()=>{
  let resolve;
  const renderer=make(),stage=roomStage(()=>new Promise(r=>{resolve=r;}));
  const pending=stage.acquire(options());
  await Promise.resolve();
  stage.dispose();resolve(renderer);
  await expect(pending).rejects.toMatchObject({name:'AbortError'});
  expect(renderer.destroy).toHaveBeenCalledTimes(1);
});

it('rejects stale leases, replaces the device on profile change and routes failure only to its owner',async()=>{
  const ready=[],open=vi.fn(async opt=>{const scene=make();ready.push({scene,opt});return scene;});
  const stage=roomStage(open);
  const first=options(),second=options(),third=options('webgpu',presets.high3d.pixi);
  const old=stage.acquire(first),current=stage.acquire(second);
  await expect(old).rejects.toMatchObject({name:'AbortError'});
  const live=await current;
  await stage.acquire(third);
  expect(live.draw()).toEqual([]);
  expect(ready[0].scene.destroy).toHaveBeenCalledTimes(1);
  ready[0].opt.lost();ready[1].opt.lost();
  expect(third.lost).toHaveBeenCalledTimes(1);
  expect(first.lost).not.toHaveBeenCalled();
  expect(second.lost).not.toHaveBeenCalled();
  expect(ready[1].scene.destroy).toHaveBeenCalledTimes(1);
});

it('retains the original art for hidden, unavailable, unknown and labelled pieces',()=>{
  const row={id:'a',character_id:'1',player_visible:true,name:'Astrid Eldhjärta',q:1,r:2};
  for(const delta of [{player_visible:false},{player_visible:undefined},{name:'Test'},{unavailable:true},
    {place_art:'label'},{q:NaN},{footprint:{shape:'triangle3'}}])
    expect(explorationPose({...row,...delta})).toBeUndefined();
  expect(explorationPose(row)).toBe('astrid');
  const actors=[row,{...row,id:'b',name:'Lyra Gråväv',q:2},{...row,id:'c',name:'Evalin Hugger från Caddo',q:3},
    {id:'d',monster_id:'1',name:'Skelettvakt 3',q:4,r:2,player_visible:true}];
  const v={rows:actors,pieces:{children:actors.map(a=>({dataset:{figureId:a.id},querySelector:()=>({})}))}};
  const items=explorationCast(v,{width:52,size:30,pitch:45},1234);
  expect(items.map(i=>i.model)).toEqual(['astrid','lyra','evalin','guard']);
  expect(items[0]).toMatchObject({x:104,y:90,r:30,angle:Math.PI/2});
  expect(items[3].angle).toBeCloseTo(-Math.PI/2);
  expect(items[1].data.clip).toBe('idle');
  expect(items[2].data.armed).toBe(false);
});
