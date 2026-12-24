import {it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {adventureCombatTerrain,movementSurface,readMovementSurface} from '../features/map/adventure-combat-terrain.js';
import {isBlocked} from '../features/map/kartakademin-geometry.js';

const source=readFileSync('features/map/adventure-encounter.js','utf8');
const terrain=source.slice(source.indexOf('  window.aleaPrepareMovement=async actor=>'),
  source.indexOf('  // Identifiers in this projection'));
const map={id:'village',width:900,height:600,pixels_per_meter:20};
const wall={movement:true,closed:true,points:[[110,0],[130,0],[130,600],[110,600]]};
const config={geometry:[wall],freeSight:{width:180,height:120,runs:[[0,21600]]}};
const door={x:120,y:120,rotation:90,scale_factor:1,live:false,opening:{grade:-1},secret_door:true,
 player_visible:true,movement_blocking:false,light_blocking:false,object_definition:{width_m:1,depth_m:.12}};

function harness(gm=true,responsive=true){
 const actor={id:'hero'},context={gm,active:true,map:{...map}},data={config:structuredClone(config),objects:[]};
 const stage=vi.fn(),window={aleaJordvag:{enabled:()=>false},aleaPrometheus:{measurement:{stage}}};
 const original=vi.fn(async path=>{
  if(path.startsWith('campaign_map_objects?'))return structuredClone(data.objects);
  if(path.startsWith('campaign_map_academy?'))return [{configuration:data.config}];
  if(path.startsWith('campaign_maps?'))return [{...map,academy:[{configuration:structuredClone(data.config)}]}];
  throw Error(path);
 });
 const env={window,context,responsive,original,headers:{},performance,renderCombat:vi.fn(),console:{warn:vi.fn()},
  movementSurface,readMovementSurface,adventureCombatTerrain,supabaseSession:{user:{id:'me'}},centralCampaignId:'c',
  combatCanManage:()=>gm,separateLighting:{setPassages:vi.fn()},turns:{version:1},nearby:null,
  combatMovementPlanningActor:()=>actor,rpc:vi.fn().mockResolvedValue([[1,4,2,4]])};
 runInNewContext('let edgeRequest=0,earth;'+terrain,env);
 return {env,stage,original,data,get:()=>window.aleaAdventureCombatTerrain,plan:()=>window.aleaPrepareMovement(actor)};
}
it('revalidates each GM preview but keeps the floor, passages and SVG on identical reads',async()=>{
 const h=harness();
 await h.env.loadMovementTerrain();
 const before=h.get();
 expect(before.step(1,4,2,4)).toBe(false);
 h.data.config.lights=[{id:'torch'}];
 await h.plan();
 expect(h.get()).toBe(before);
 expect(h.original).toHaveBeenCalledTimes(4);
 expect(h.original.mock.calls[0][0]).toContain('academy:campaign_map_academy(configuration)');
 expect(h.original.mock.calls[1][0]).toContain('or=(movement_blocking.eq.true,secret_door.eq.true)');
 expect(h.env.renderCombat).not.toHaveBeenCalled();
 expect(h.env.separateLighting.setPassages).toHaveBeenCalledOnce();
 expect(h.stage).toHaveBeenCalledWith('terrain',expect.any(Number));
 h.data.objects=[door];
 await h.plan();
 expect(h.get().step(1,4,2,4)).toBe(true);
 expect(h.env.renderCombat).toHaveBeenCalledOnce();
 h.data.objects=[{...door,player_visible:false}];
 await h.plan();
 expect(h.get().step(1,4,2,4)).toBe(false);
 expect(h.env.separateLighting.setPassages).toHaveBeenLastCalledWith([]);
});

it('invalidates cached cells and directed edges on changes to dimensions, geometry, masks, layers or scale',()=>{
 const surface=movementSurface(),scene=structuredClone(map),cfg=structuredClone(config);
 const objects=[{...door,secret_door:false,movement_blocking:true,object_definition:{width_m:1,depth_m:.12}}];
 let previous;
 function check(){
  const actual=surface.resolve(scene,cfg,objects),fresh=adventureCombatTerrain(scene,cfg,objects);
  expect(actual).not.toBe(previous);
  for(const [q,r] of [[1,4],[2,4],[3,4],[1,1],[0,1]]){
   expect(actual.stand(q,r)).toBe(fresh.stand(q,r));
   expect(actual.step(q,r,q+1,r)).toBe(fresh.step(q,r,q+1,r));
  }
  previous=actual;
 }
 check();
 cfg.geometry=[];check();
 objects[0].object_definition.depth_m=5;check();
 scene.objects_initialized_at='active';check();
 cfg.freeSight.runs=[[0,1]];check();
 scene.pixels_per_meter=10;check();
 surface.clear();check();
});

it('keeps exact polygon checks at corners and inside concave outlines',()=>{
 const unit=Math.sqrt(3)*map.pixels_per_meter;
 const geometry=[{...wall,points:[[3,2],[6,2],[6,3],[4,3],[4,7],[3,7]].map(([x,y])=>[x*unit,y*30])}];
 const ground=movementSurface().resolve(map,{geometry},[]);
 for(let r=1;r<10;r++)for(let q=0;q<7;q++){
  const point=[unit*(q+r/2),30*r];
  expect(ground.stand(q,r)).toBe(!isBlocked(geometry,point,'movement'));
 }
});

it('ignores stale replies, suspensions, changed accounts and failed refreshes',async()=>{
 const h=harness(),late=Promise.withResolvers();
 h.original.mockReturnValueOnce(late.promise);
 const first=h.plan();
 h.data.objects=[door];await h.plan();
 late.resolve([{...map,academy:[{configuration:config}]}]);await first;
 expect(h.get().step(1,4,2,4)).toBe(true);
 h.original.mockRejectedValueOnce(Object.assign(Error('denied'),{status:403}));
 await h.plan();
 expect(h.get().unavailable).toBe(true);
 expect(h.get().step(1,4,2,4)).toBe(false);
 expect(h.env.console.warn).toHaveBeenCalledOnce();
 expect(h.original).toHaveBeenCalledTimes(6);
 const pending=h.plan();
 h.env.releaseTerrain();await pending;
 expect(h.get()).toBeUndefined();
 await h.plan();expect(h.get().unavailable).toBeUndefined();
 const next=h.plan();
 h.env.supabaseSession.user.id='someone else';await next;
 expect(h.get()).toBeUndefined();
});

it('keeps players on the server-filtered edge projection',async()=>{
 const h=harness(false);
 await h.env.loadMovementTerrain();await h.plan();
 expect(h.original).not.toHaveBeenCalled();
 expect(h.env.rpc).toHaveBeenCalledWith('adventure_movement_edges',{p_actor:'hero'});
 expect(h.get().step(1,4,2,4)).toBe(true);
 expect(h.get().step(2,4,3,4)).toBe(false);
});

it('supports legacy schema caches without treating invalid or missing rows as clear terrain',async()=>{
 const h=harness();
 h.original.mockRejectedValueOnce(Object.assign(Error('No relationship in schema cache'),{status:400}));
 await h.plan();
 expect(h.original).toHaveBeenCalledTimes(4);
 expect(h.get().step(1,4,2,4)).toBe(false);
 h.original.mockResolvedValueOnce([]);
 await h.plan();
 expect(h.get().unavailable).toBe(true);
 const live=harness(true,false);
 await live.plan();
 expect(live.original).toHaveBeenCalledTimes(3);
 expect(live.original.mock.calls[0][0]).not.toContain('academy:');
});
