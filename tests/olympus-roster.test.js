import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {addReserve,encounterProfile,placeReserve,preparation,profileOf,removeReserve,setProfile} from '../features/map/olympus/roster-model.js';
import {connectOlympusBattle} from '../features/map/olympus/battle.js';

vi.mock('../features/map/olympus/camera.js',()=>({separateCamera:vi.fn()}));
vi.mock('../features/map/olympus/selection.js',()=>({createSelection:()=>({ids:()=>[],destroy(){}})}));
beforeEach(()=>vi.stubGlobal('supabaseSession',{user:{id:'SL'}}));
afterEach(()=>vi.unstubAllGlobals());

const view=()=>({campaign:'campaign',session:crypto.randomUUID(),map:{id:'dungeon'}});
const figure=()=>({id:'guard',name:'Vakt',monster_id:'guard-type',player_visible:true,q:3,r:7});
const override=()=>({name_snapshot:'Kapten',max_kp:23,current_kp:12,max_psy:9,current_psy:8,movement_max:13,
  state:{sty:15,smi:16,sto:13,attributes:{STY:15,SMI:16,STO:13},attack_profile:{weapons:[{name:'Yxa',fv:14}],shields:[{name:'Rundsköld'}]}}});

it('limits overrides to a validated source, placed instance, user, session, campaign and map',()=>{
  const v=view(),row=figure(),base={flying:true,current_kp:20},plan=preparation(v),patch=override();
  setProfile(plan,row,{...patch,source_id:'injected',side:'heroes',controller_user_id:'other'});
  patch.state.attack_profile.weapons[0].fv=99;
  expect(encounterProfile(v,row,base)).toMatchObject({name_snapshot:'Kapten',current_kp:12,flying:true,smi:16,
    attack_profile:{weapons:[{name:'Yxa',fv:14}],shields:[{name:'Rundsköld'}]}});
  expect(encounterProfile(v,row,base)).not.toHaveProperty('controller_user_id');
  expect(encounterProfile(v,row,base)).not.toHaveProperty('side');
  expect(encounterProfile(v,{...row,monster_id:'other'},base)).toBe(base);
  expect(encounterProfile(v,{...row,id:'another-guard'},base)).toBe(base);
  for(const other of [{campaign:'other'},{session:'new'},{map:{id:'inn'}}]){
    expect(encounterProfile({...v,...other},row,base)).toBe(base);
  }
  expect(base).toEqual({flying:true,current_kp:20});
  supabaseSession.user.id='other';
  expect(encounterProfile(v,row,base)).toBe(base);
});

it.each(['character_id','npc_character_id'])('never overrides sheet-backed %s or its live vitals',field=>{
  const v=view(),row={id:'a',[field]:'sheet'},base={current_kp:4};
  setProfile(preparation(v),row,override());
  expect(encounterProfile(v,row,base)).toBe(base);
});

it('clones privately into reserves and binds edited gear only on successful placement, once',()=>{
  const v=view(),plan=preparation(v),row=figure();
  setProfile(plan,row,override());
  const copy=addReserve(plan,row);
  expect(copy).toMatchObject({reserve:true,player_visible:false,monster_id:'guard-type'});
  expect(copy.id).not.toBe(row.id);
  expect(copy).not.toHaveProperty('q');
  const changed=override();changed.state.attack_profile.weapons[0].fv=19;
  setProfile(plan,copy,changed);
  expect(placeReserve(plan,copy,null)).toBe(false);
  expect(plan.reserves).toContain(copy);
  expect(placeReserve(plan,copy,'new-id')).toBe(true);
  expect(placeReserve(plan,copy,'another')).toBe(false);
  expect(profileOf(plan,copy)).toBeUndefined();
  expect(plan.reserves).toEqual([]);
  expect(encounterProfile(v,{...row,id:'new-id'},{}).attack_profile.weapons[0].fv).toBe(19);
  expect(encounterProfile(v,row,{}).attack_profile.weapons[0].fv).toBe(14);
  const discarded=addReserve(plan,row);
  expect(removeReserve(plan,discarded)).toBe(true);
  expect(placeReserve(plan,discarded,'stale')).toBe(false);
});

it('exposes only the live SL combat view and never clicks a card during target selection',async()=>{
  vi.stubGlobal('window',Object.assign(new EventTarget(),{ALEA_SUPABASE_CONFIG:{name:'development'}}));
  vi.stubGlobal('MutationObserver',class {observe(){}});
  vi.stubGlobal('centralCampaignId','campaign');
  vi.stubGlobal('activeCombat',{id:'fight',campaign_id:'campaign',status:'active'});
  vi.stubGlobal('combatMovementDrag',null);
  vi.stubGlobal('combatants',[{id:'slot',source_type:'monster',q:6,r:2,current_kp:12,max_kp:23,
    name_snapshot:'Kapten',visible_to_players:false,state:{secret:'trap'}}]);
  vi.stubGlobal('combatRuntimeGeometry',()=>({xPitch:46,rowPitch:39,offsetX:4,offsetY:5,width:1600,height:1000}));
  vi.stubGlobal('combatIndicatorActorVisible',()=>true);
  vi.stubGlobal('combatCanManage',()=>true);
  vi.stubGlobal('combatNpcEditAllowed',()=>true);
  vi.stubGlobal('combatRowIsSelectingTarget',vi.fn(()=>true));
  vi.stubGlobal('combatantRowClick',vi.fn());
  vi.stubGlobal('combatToggleCombatantVisibility',vi.fn());
  const host={id:'fight',gm:true,olympusActive:()=>true,attach(api){Object.assign(this,api);}};
  connectOlympusBattle(host,{},()=>({}),()=>{});
  const battle=host.olympusBattle();
  expect(battle.grid).toMatchObject({width:46,pitch:39,offsetX:4,offsetY:5});
  expect(battle.rows[0]).toMatchObject({name:'Kapten',current_kp:12,player_visible:false,q:6,r:2});
  expect(battle.rows[0]).not.toHaveProperty('state');
  expect(battle.edit('slot')).toBe(false);
  expect(combatantRowClick).not.toHaveBeenCalled();
  combatRowIsSelectingTarget.mockReturnValue(false);
  expect(battle.edit('slot')).toBe(true);
  expect(combatantRowClick).toHaveBeenCalledWith(null,'slot');
  await battle.visibility('slot');
  expect(combatToggleCombatantVisibility).toHaveBeenCalledExactlyOnceWith('slot');
  activeCombat.id='unrelated';
  expect(battle.edit('slot')).toBe(false);
  expect(await battle.visibility('slot')).toBe(false);
});
