import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {encounterPartyPreflight} from '../features/map/adventure-encounter-party.js';

const grid={width:10,pitch:9};
const rect=(status='explored')=>({status,shape_type:'rect',shape_data:{x:1,y:1,width:20,height:30}});
const monster={id:'foe-instance',monster_id:'foe',name:'Fiende',q:2,r:1,player_visible:false};
const hero={id:'hero-instance',character_id:'hero',name:'Rollperson',q:1,r:1,player_visible:true};

describe('tactical discovery and roster preflight',()=>{
  it('distinguishes NPC characters and monsters from the player party',()=>{
    expect(encounterPartyPreflight([monster,{npc_character_id:'npc'}],{grid,areas:[]})).toBe('confirm-no-party');
  });
  it('accepts a visible hero in an explored region and does not reveal hidden enemies',()=>{
    expect(encounterPartyPreflight([monster,hero],{grid,areas:[rect()]})).toBe('ready');
  });
  it('requires an explored, valid shape matching the same coordinate geometry as the encounter map',()=>{
    expect(()=>encounterPartyPreflight([hero],{grid,areas:[rect('unexplored')]})).toThrow(/spelarvyn visar inget/i);
    expect(()=>encounterPartyPreflight([{...hero,q:6}],{grid,areas:[rect()]})).toThrow(/utanför utforskad/);
    const polygon={status:'explored',shape_type:'polygon',shape_data:{points:[[0,0],[15,9],[0,20]]}};
    expect(encounterPartyPreflight([hero],{grid,areas:[polygon]})).toBe('ready');
  });
  it('does not silently unhide a deliberately hidden player character',()=>{
    expect(()=>encounterPartyPreflight([{...hero,player_visible:false}],{grid,areas:[rect()]})).toThrow(/dolda/);
  });
});

describe('actual adventure-start entry point, synthetic state',()=>{
  const map={id:'bystrid'}, state=rows=>({map,rows,session:'session',campaign:'campaign',gm:true,grid});
  let start,db,confirm,partyElsewhere;
  beforeEach(async()=>{
    vi.stubGlobal('document',{querySelector:()=>null,getElementById:()=>({after:()=>{}}),createElement:()=>({setAttribute:()=>{}})});
    vi.stubGlobal('window',{});
    vi.stubGlobal('campaignMapAreas',[rect()]);
    vi.stubGlobal('campaignNpcs',[]);vi.stubGlobal('campaignMonsters',[]);
    vi.stubGlobal('combatSourceStats',()=>({movement_max:6}));
    vi.stubGlobal('combatBuildInitiative',actors=>({order:actors.map(a=>a.id)}));
    vi.stubGlobal('combatFootprintShape',()=>null);vi.stubGlobal('combatFootprintFacing',()=>null);
    partyElsewhere=[];
    db=vi.fn(async path=>path.startsWith('adventure_map_figures?')?partyElsewhere:path.startsWith('rpc/')?'fight':[]);
    confirm=vi.fn(async()=>false);
    vi.stubGlobal('dbJson',db);vi.stubGlobal('askConfirm',confirm);
    start=(await import('../features/map/adventure-encounter.js')).startEncounter;
  });
  afterEach(()=>{vi.unstubAllGlobals();});
  const writes=()=>db.mock.calls.filter(([p])=>p.startsWith('rpc/'));
  it('explains why an enemy-only map with party on another map cannot start, without mutations',async()=>{
    partyElsewhere=[{id:'placed-hero-elsewhere'}];
    await expect(start(state([monster]))).rejects.toThrow(/Rollpersonerna är kvar på en annan karta/);
    expect(confirm).not.toHaveBeenCalled();expect(writes()).toHaveLength(0);
  });
  it('requires and honors explicit confirmation before an intentionally party-less start',async()=>{
    expect(await start(state([monster]))).toBeUndefined();expect(writes()).toHaveLength(0);
    confirm.mockResolvedValueOnce(true);
    expect(await start(state([monster]))).toBe('fight');expect(writes()).toHaveLength(1);
  });
  it('starts on the same map with explicitly placed hero identity and preserves hidden foes',async()=>{
    expect(await start(state([hero,monster]))).toBe('fight');
    const [[path,request]]=writes(),body=JSON.parse(request.body);
    expect(path).toBe('rpc/start_adventure_encounter');
    expect(body).toMatchObject({p_map:map.id,p_session:'session',p_actors:[
      {source_id:'hero',figure_id:'hero-instance',visible_to_players:true,q:1,r:1},
      {source_id:'foe',figure_id:'foe-instance',visible_to_players:false,q:2,r:1}
    ]});
  });
  it('uses the existing hidden flag before explicit scene placement can transfer the hero',async()=>{
    vi.stubGlobal('combatLoadSceneRuntimeData',async()=>({sources:{},
      sceneCombatants:[{id:'scene-hero',source_type:'character',source_id:'hero',start_q:1,start_r:1,
        visible_to_players:true,state:{}}]}));
    partyElsewhere=[{character_id:'hero',player_visible:false}];
    const seeded={...state([]),seedScene:'saved-scene'};
    await expect(start(seeded)).rejects.toThrow(/dolda/);
    expect(writes()).toHaveLength(0);
    partyElsewhere=[{character_id:'hero',player_visible:true}];
    expect(await start(seeded)).toBe('fight');
    expect(JSON.parse(writes()[0][1].body).p_scene).toBe('saved-scene');
  });
  it('stops if scope changes during reads rather than writing to the previous map',async()=>{
    expect(await start(state([hero]),()=>false)).toBeUndefined();expect(writes()).toHaveLength(0);
  });
});
