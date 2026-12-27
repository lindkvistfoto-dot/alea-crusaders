import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {it,expect,vi} from 'vitest';
import {encounterProfile,preparation,setProfile} from '../features/map/olympus/roster-model.js';
import {withSceneFootprints,battleDraftRows,toBattleDraft} from '../features/map/adventure-battle-setup.js';

const read=path=>readFileSync(new URL('../features/'+path,import.meta.url),'utf8');
const geometry=read('combat/footprint.js');
const shape={shape:'triangle3',facing:1};
const monster={id:'figure',kind:'monster',source_id:'source',q:9,r:2,player_visible:false};
const slot={source_type:'monster',source_id:'source',footprint:{...shape,extra:'ignored'}};
const scene={id:'chapel',slots:[slot]};
const draft={map:{id:'map'},figures:[monster],revision:1};
const roster={monster:[{monster_id:'source',name:'Test'}]};

it('recovers only the map scene shape after moving, revealing, saving and reloading',()=>{
  const mapped=withSceneFootprints(draft,[scene]);
  const [row]=battleDraftRows(mapped,roster);
  expect(row.footprint).toEqual(shape);
  expect(row.player_visible).toBe(false);
  const figures=toBattleDraft([{...row,q:7,r:6,player_visible:true}]);
  expect(figures).toEqual([{...monster,q:7,r:6,player_visible:true}]);
  expect(withSceneFootprints({figures},[scene]).figures[0].footprint).toEqual(shape);
  expect(monster.footprint).toBeUndefined();
});

it('does not guess between scenes, duplicate slots, or actors from a different catalog',()=>{
  const other={id:'village',slots:[{...slot,source_type:'character'}]};
  for(const scenes of [[],[scene,other],[other],[{slots:[slot,slot]}]])
    expect(withSceneFootprints(draft,scenes).figures[0].footprint).toBeUndefined();
  expect(withSceneFootprints(draft,[scene,other],scene.id).figures[0].footprint).toEqual(shape);
});

function preparePlay(){
  const src=read('map/adventure-encounter.js');
  const start=src.slice(src.indexOf('export async function startPreparedEncounter('),src.indexOf('export async function startEncounter(')).replace('export ','');
  const actors=src.slice(src.indexOf('function encounterActors('),src.indexOf('let mounted;'));
  const ctx={encounterProfile,window:{},headers:{},crypto:{randomUUID:()=>'actor'},adventureCanManage:()=>true,
    readEncounterSources:async()=>({monsters:new Map([['source',{name:'Test'}]])}),
    combatSourceStats:()=>({}),combatInitiativeEligible:()=>false,dbJson:(_,options)=>JSON.parse(options.body)};
  runInNewContext(geometry+'\n'+start+'\n'+actors,ctx);
  return ctx;
}

it('passes one hidden actor with three distinct occupied cells through the real Play payload',async()=>{
  const ctx=preparePlay();
  const payload=await ctx.startPreparedEncounter(withSceneFootprints(draft,[scene]),()=>true);
  expect(payload.p_actors).toHaveLength(1);
  const [actor]=payload.p_actors;
  expect(actor.visible_to_players).toBe(false);
  expect(actor.state.footprint).toEqual(shape);
  expect(Array.from(ctx.combatFootprintCells(actor),ctx.combatFootprintKey)).toEqual(['9,2','9,3','8,3']);
  const plain=await ctx.startPreparedEncounter(draft,()=>true);
  expect(plain.p_actors[0].state.footprint.shape).toBe('single');
});

it('rejects travel when a secondary cell crosses a wall even though the anchor can pass',()=>{
  const src=read('combat/runtime.js');
  const move=src.slice(src.indexOf('function combatReachableHexes('),src.indexOf('function combatEnteredHexKeys('));
  const actor={q:9,r:2,state:{footprint:shape}};
  const ctx={window:{aleaAdventureCombatTerrain:{step:(q,r)=>q!==8||r!==3}},
    combatRuntimeHexCells:()=>['9,2','9,3','9,4','8,4'].map(key=>({key})),
    combatCannotMove:()=>false,activeCombat:{phase:'movement'},combatMovementAllowance:()=>1,
    combatFlightCapabilities:()=>({ignore_terrain:false}),combatFootprintCanStand:()=>true,
    combatMentalMovementAllowed:()=>true,combatHexNeighbors:(q,r)=>[[q,r+1]]};
  runInNewContext(geometry+'\n'+move,ctx);
  expect(ctx.combatReachableHexes(actor).has('9,3')).toBe(false);
  ctx.window.aleaAdventureCombatTerrain.step=()=>true;
  expect(ctx.combatReachableHexes(actor).has('9,3')).toBe(true);
});

it('keeps the hidden footprint and applies a prepared profile only to the matching game session',async()=>{
  vi.stubGlobal('supabaseSession',{user:{id:'sl'}});
  try{
    const ctx=preparePlay();
    const game={...withSceneFootprints(draft,[scene]),campaign:'campaign',session:'session'};
    setProfile(preparation(game),{id:'figure',monster_id:'source'},{
      name_snapshot:'Kapten',current_kp:9,max_kp:14,state:{smi:13,attack_profile:{weapons:[{name:'Spjut'}]}}
    });
    const [actor]=(await ctx.startPreparedEncounter(game)).p_actors;
    expect(actor.name_snapshot).toBe('Kapten');
    expect(actor.current_kp).toBe(9);
    expect(actor.state.attack_profile.weapons[0].name).toBe('Spjut');
    expect(actor.visible_to_players).toBe(false);
    expect(actor.state.footprint).toEqual(shape);
    const other=await ctx.startPreparedEncounter({...game,session:'another'});
    expect(other.p_actors[0].name_snapshot).toBe('Test');
  }finally{vi.unstubAllGlobals();}
});
