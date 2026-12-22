import {Application} from 'pixi.js';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {expect,it,vi} from 'vitest';
import {roomStage,autoRoom} from '../features/map/prometheus/room-stage.js';
import {createRoomSource} from '../features/map/prometheus/room-source.js';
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
  const room=createRoomSource()({gm:true,map:{id:"m",width:300,height:300}});
  const items=explorationCast(v,{width:52,size:30,pitch:45},1234,room);
  expect(items.map(i=>i.model)).toEqual(['astrid','lyra','evalin','guard']);
  expect(items[0]).toMatchObject({x:104,y:90,r:30,angle:Math.PI/2});
  expect(items[3].angle).toBeCloseTo(-Math.PI/2);
  expect(items[1].data.clip).toBe('idle');
  expect(items[2].data.armed).toBe(false);
});

it('drops projected hit targets in revoked rooms, hidden islands and on other maps',()=>{
  const map={id:'a',width:400,height:300,player_visible:true};
  const area={shape_type:'rect',shape_data:{x:0,y:0,width:400,height:300},status:'explored'};
  const hidden={...area,status:'unknown',shape_data:{x:100,y:80,width:10,height:20}};
  const source={map,areas:[area,hidden]},read=createRoomSource();
  const row={id:'1',character_id:'1',name:'Astrid Eldhjärta',q:1,r:2,player_visible:true,map_id:'a'};
  const matrix={e:104,f:90};
  const actor={dataset:{figureId:'1'},querySelector:()=>({}),transform:{baseVal:{numberOfItems:1,getItem:()=>({matrix})}}};
  const cast=()=>explorationCast({map,rows:[row],pieces:{children:[actor]}},{width:52,size:30,pitch:45},0,read(source));
  expect(cast()).toHaveLength(0);
  matrix.e=121;
  expect(cast()).toHaveLength(1);
  row.map_id='b';
  expect(cast()).toHaveLength(0);
  row.map_id='a';
  area.status='unknown';
  expect(cast()).toHaveLength(0);
  area.status='explored';map.player_visible=false;
  expect(cast()).toHaveLength(0);
});

it('only defers the initial software scene and respects an explicit 3D choice',()=>{
  expect(autoRoom({software:true},{explicit:false})).toBe(false);
  expect(autoRoom({software:true},{explicit:true})).toBe(true);
  expect(autoRoom({software:false},{explicit:false})).toBe(true);
  expect(autoRoom({software:false},{explicit:true})).toBe(true);
});

it('releases the scene without purging the active lighting renderer on setup failure',async()=>{
  const init=vi.spyOn(Application.prototype,'init').mockImplementationOnce(async function(){
    this.renderer={};
    throw Error('device lost');
  });
  const destroy=vi.spyOn(Application.prototype,'destroy').mockImplementationOnce(()=>{});
  try{
    await expect(createScene(options('webgl'))).rejects.toThrow('device lost');
    expect(destroy).toHaveBeenCalledWith({removeView:true,releaseGlobalResources:false},{children:true});
  }finally{init.mockRestore();destroy.mockRestore();}
});
