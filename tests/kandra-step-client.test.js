import {rollBoards,sharedRoll,submitRoll,rollTrial} from '../features/map/kandra-roll.js';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {attackDraft,defenseInProgress,submitHandoff,tempoTrial} from '../features/map/kandra-tempo.js';
import {routeTrial} from '../features/map/kandra-step.js';
import {it,expect,vi} from 'vitest';
import {adjacentPlan,submitStep,stepTrial,gmStepViewer,readGmStepBoard} from '../features/map/kandra-step.js';
import {installPlayerTurns} from '../features/map/adventure-player-turns.js';
import {liveTravel} from '../features/map/adventure-live.js';
const actor={id:'a',q:3,r:4},cmd={q:4,r:4,path:[[4,4]],cost:1,overflight:false};

it('starts at cue receipt, keeps the full step duration and survives SVG replacement',()=>{
  let time=113;
  const timeline={currentTime:100};
  function token(){
    return {ownerDocument:{timeline},animate:vi.fn(()=>({timeline,finished:new Promise(()=>{}),cancel:vi.fn()}))};
  }
  const a=token(),b=token(),grid={xPitch:20,rowPitch:16};
  const travel=liveTravel({now:()=>time,motion:()=>80,alignToCue:true});
  travel.render([{id:'a',cell:[3,4],token:a}],grid);
  expect(a.animate).not.toHaveBeenCalled();
  travel.move('a',[[3,4],[4,4]]);
  time=156;
  travel.render([{id:'a',cell:[4,4],token:b}],grid);
  for(const t of [a,b]){
    const [frames,options]=t.animate.mock.calls[0];
    expect(t.animate.mock.results[0].value.startTime).toBe(113);
    expect(frames[0].easing).toBe('ease-out');
    expect(options.duration).toBe(240);
  }
  expect(b.animate.mock.calls[0][0][1].transform).toBe('translate(0px,0px)');
});

it('keeps the normal timeline outside the pilot and honours reduced motion',()=>{
  for(const reduced of [true,false]){
    const token={animate:vi.fn(()=>({finished:new Promise(()=>{})}))};
    const travel=liveTravel({now:()=>100,motion:()=>80,alignToCue:reduced,reduced:()=>reduced});
    travel.render([{id:'a',cell:[3,4],token}],{xPitch:20,rowPitch:16});
    expect(travel.move('a',[[3,4],[4,4]])).toBe(!reduced);
    if(reduced)expect(token.animate).not.toHaveBeenCalled();
    else expect(token.animate.mock.calls[0][0][0].easing).toBeUndefined();
  }
});

it('defaults to the ordinary route and needs both DEV and this exact fight',()=>{
  expect(stepTrial('f')).toBe(false);
  const config={name:'live'};
  vi.stubGlobal('window',{ALEA_SUPABASE_CONFIG:config,sessionStorage:{getItem:()=>'f'}});
  try{
    expect(stepTrial('f')).toBe(false);
    config.name='development';
    expect(stepTrial('g')).toBe(false);
    expect(stepTrial('f')).toBe(true);
  }finally{vi.unstubAllGlobals();}
});
it('sends one matching step and never retries a lost reply as a second command',async()=>{
  const rpc=vi.fn(async(_,p)=>({id:p.request_id}));
  await submitStep(rpc,'f',actor,'v',cmd);
  expect(rpc).toHaveBeenCalledWith('kandra_step',{f:'f',actor:'a',version:'v',request_id:expect.any(String),
    origin_q:3,origin_r:4,destination_q:4,destination_r:4,expected_cost:1});
  rpc.mockRejectedValueOnce(Error('timeout'));
  await expect(submitStep(rpc,'f',actor,'v',cmd)).rejects.toThrow('timeout');
  await expect(submitStep(rpc,'f',actor,'v',{...cmd,overflight:true})).rejects.toThrow();
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(actor.q).toBe(3);
});
it('animates one GM cue once, defers reload and checks again after push loss',async()=>{
  vi.useFakeTimers();
  try{
    const travel={move:vi.fn(),clear:vi.fn()},load=vi.fn();
    const viewer=gmStepViewer({travel,load,available:()=>true,changed:async()=>true});
    const event={kind:'move',revision:4,data:[[3,4],[4,4]],actor:'a'};
    viewer.cue(event);viewer.cue(event);viewer.cue({...event,revision:3});
    expect(travel.move).toHaveBeenCalledTimes(1);
    await viewer.check();
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(276);
    expect(load).toHaveBeenCalledTimes(1);
    await viewer.check();
    expect(load).toHaveBeenCalledTimes(2);
    viewer.cue({...event,revision:5});viewer.stop();
    await vi.advanceTimersByTimeAsync(300);
    expect(load).toHaveBeenCalledTimes(2);
  }finally{vi.useRealTimers();}
});

it('reuses only a one-hex preview from the current origin',()=>{
  const plan={...cmd,startQ:3,startR:4};
  expect(adjacentPlan(actor,plan)).toEqual({cost:1,path:[{q:4,r:4}]});
  for(const change of [{startQ:2},{r:5},{q:5},{overflight:true},{q:3}]){
    expect(adjacentPlan(actor,{...plan,...change})).toBeNull();
  }
});
it('refreshes on receipt without a timer, with the player locked until the board returns',async()=>{
  vi.useFakeTimers();
  const win={addEventListener:vi.fn()};
  let release,confirm,stepId;
  const pending=new Promise(resolve=>{release=resolve;});
  const reply=new Promise(resolve=>{confirm=resolve;});
  const poll=vi.fn(()=>pending);
  const globals={window:win,document:{querySelector:()=>null},activeCombat:{id:'f',round_number:1},
    combatants:[actor],combatMovementPlan:{...cmd,startQ:3,startR:4},
    combatMovementPlanningActor:()=>actor,combatFlightCapabilities:()=>({ignore_terrain:false}),
    combatChosenAction:()=>null,combatPlayerSyncBusy:false,combatPollPlayerView:poll,renderCombat:vi.fn()};
  for(const [name,value] of Object.entries(globals))vi.stubGlobal(name,value);
  const rpc=vi.fn(async(name,p)=>{
    if(name==='kandra_step'){stepId=p.request_id;return reply;}
    if(p.operation!=='state')throw Error('unexpected command');
    return {owned:['a'],active:'a',summons:[],round:1,version:'v',board:stepId?'new':'old'};
  });
  const turns=installPlayerTurns({id:'f',active:true,gm:false},rpc,{serverStep:true});
  try{
    await turns.start();
    const sent=win.commitCombatMovementPlan();
    await win.commitCombatMovementPlan();
    expect(turns.can(actor)).toBe(false);
    expect(poll).not.toHaveBeenCalled();
    confirm({id:stepId});
    await vi.advanceTimersByTimeAsync(0);
    expect(rpc.mock.calls.map(([name])=>name)).toEqual(['adventure_player_turn','kandra_step','adventure_player_turn']);
    expect(poll).toHaveBeenCalledWith(true);
    expect(turns.can(actor)).toBe(false);
    release();await sent;
    expect(turns.can(actor)).toBe(true);
    expect(globalThis.combatMovementPlan).toBeNull();
  }finally{turns.stop();vi.unstubAllGlobals();vi.useRealTimers();}
});
const fight={id:'f',campaign_id:'c',map_id:'m',session_id:'s',active_actor_id:'a',round_number:3,status:'active'};
const gm={gm:true,active:true,id:'f',scope:'campaign_id=eq.c&map_id=eq.m&session_id=eq.s'};
const board={...fight,actors:[{id:'a'},{id:'hidden'}],hexes:[],objects:[],actions:[],log:[],triggers:[{id:2}],indicators:[],effects:[],areas:[],ammo:[]};
it('keeps GM-only data in a scoped GM read and preserves the split between log, triggers and actors',async()=>{
  const read=vi.fn(async()=>[board]);
  for(const other of [{gm:false},{active:false},{id:'other'}]){
    expect(await readGmStepBoard(read,{...gm,...other},fight)).toBeNull();
  }
  expect(read).not.toHaveBeenCalled();
  const result=await readGmStepBoard(read,gm,fight);
  expect(read).toHaveBeenCalledOnce();
  const path=read.mock.calls[0][0];
  expect(path).toContain('combat_instances?id=eq.f&'+gm.scope);
  expect(path).toContain('triggers.event_type=eq.gm_hex_trigger');
  expect(path).toContain('actions.and=(or(round_number.gte.2,result->>cast_round.eq.3');
  expect(path).toContain('source_data->>casting_spell.eq.true');
  expect(result.fight).toEqual(fight);
  expect(result.actors).toHaveLength(2);
  expect(result.triggers).toEqual([{id:2}]);
  expect(result.log).toEqual([]);
});
it('requests a full reload for changes of scope, incomplete or potentially truncated results',async()=>{
  for(const change of [{map_id:'x'},{session_id:'x'},{campaign_id:'x'},{id:'x'},{status:'paused'},
    {round_number:4},{actors:[]},{log:Array(61).fill({})},{indicators:Array(500).fill({})},{actions:Array(60).fill({})},{triggers:null},{ammo:undefined},{effects:[{}]},{areas:[{}]}]){
    expect(await readGmStepBoard(async()=>[{...board,...change}],gm,fight)).toBeNull();
  }
  expect(await readGmStepBoard(async()=>[],gm,fight)).toBeNull();
});

it('uses the path that was shown, binds the receipt and never accepts a stale preview',async()=>{
  const {previewRoute,submitRoute,nearbyEdges,matchesRoute}=await import('../features/map/kandra-step.js');
  const who={...actor,movement_remaining:7},path=[{q:4,r:4},{q:5,r:4}];
  const plan={q:5,r:4,startQ:3,startR:4,cost:3,shortPath:path};
  expect(previewRoute(who,plan)).toEqual({cost:3,path});
  for(const change of [{shortPath:[path[1]]},{shortPath:[path[0],...path]},{q:6},{startQ:1},{overflight:true}]){
    expect(previewRoute(who,{...plan,...change})).toBeNull();
  }
  await expect(nearbyEdges(async()=>({actor:'a',q:2,r:4,edges:[]}),'f',who)).rejects.toThrow();
  const turn={board:'b',active:'a',busy:false,summons:[],owned:['a'],round:1,version:'v2'};
  const rpc=vi.fn(async(_,p)=>({id:p.request_id,actor:'a',repeated:false,q:5,r:4,remaining:4,revision:7,turn}));
  const command={q:5,r:4,cost:3,path:[[4,4],[5,4]]};
  const receipt=await submitRoute(rpc,'f',who,'v',command);
  expect(rpc.mock.calls[0][1]).toMatchObject({via_q:4,via_r:4,destination_q:5,destination_r:4,expected_cost:3});
  expect(matchesRoute(receipt,who,command,1)).toBe(true);
  for(const change of [{repeated:true},{actor:'x'},{q:6},{remaining:5},{revision:null},{turn:{...turn,owned:[]}},{turn:{...turn,round:2}}]){
    expect(matchesRoute({...receipt,...change},who,command,1)).toBe(false);
  }
  expect(who).toMatchObject({q:3,r:4,movement_remaining:7});
});

it('shares a nearby read once and discards stale geometry, failed reads and old owners',async()=>{
  const {nearbyPreview}=await import('../features/map/kandra-step.js');
  let t=0;
  const read=vi.fn(async a=>[a.q]);
  const preview=nearbyPreview(read,()=>t);
  preview.prepare(actor,'a');preview.prepare(actor,'a');
  expect(await preview.take(actor,'a')).toEqual([actor.q]);
  expect(read).toHaveBeenCalledTimes(1);
  preview.prepare(actor,'a');t+=4001;preview.prepare(actor,'a');
  preview.prepare(actor,'b');preview.prepare({...actor,id:'b'},'b');
  preview.prepare({...actor,id:'b',r:1},'b');preview.clear();
  read.mockRejectedValueOnce(Error('offline'));
  preview.prepare(actor,'a');await Promise.resolve();
  expect(await preview.take(actor,'a')).toEqual([actor.q]);
  expect(read).toHaveBeenCalledTimes(8);
});

it('accepts a matching receipt during an art probe, never while a board is replacing the actor',async()=>{
  for(const probe of [true,false]){
    const who={...actor,movement_remaining:8},win={addEventListener:vi.fn(),aleaRouteProbe:probe};
    const turn={active:'a',round:1,busy:false,owned:['a'],summons:[],version:'old',board:'before'};
    const fresh={...turn,version:'v2',board:'after'};
    let moved=false;
    const poll=vi.fn(async()=>{Object.assign(who,{q:4,movement_remaining:7});globalThis.combatPlayerSyncBusy=false;});
    const globals={window:win,document:{querySelector:()=>null},activeCombat:{id:'f',round_number:1},
      combatants:[who],combatMovementPlan:{...cmd,startQ:3,startR:4,shortPath:[{q:4,r:4}]},
      combatMovementPlanningActor:()=>who,combatActiveActor:()=>who,combatFlightCapabilities:()=>({ignore_terrain:false}),
      combatChosenAction:()=>null,combatPlayerSyncBusy:true,combatPollPlayerView:poll,renderCombat:vi.fn()};
    for(const [name,value] of Object.entries(globals))vi.stubGlobal(name,value);
    const rpc=vi.fn(async(name,p)=>{
      if(name!=='kandra_route')return moved?fresh:turn;
      moved=true;
      return {actor:'a',q:4,r:4,id:p.request_id,remaining:7,turn:fresh,revision:1,repeated:false};
    });
    const confirmRoute=vi.fn(()=>true);
    const turns=installPlayerTurns({id:'f',active:true,gm:false},rpc,{serverStep:true,shortRoutes:true,confirmRoute});
    try{
      await turns.start();await win.commitCombatMovementPlan();
      expect(confirmRoute).toHaveBeenCalledTimes(probe?1:0);
      expect(poll).toHaveBeenCalledTimes(probe?0:1);
      expect(who).toMatchObject({q:4,movement_remaining:7});
      expect(turns.can(who)).toBe(true);
      expect(turns.version).toBe('v2');
    }finally{turns.stop();vi.unstubAllGlobals();}
  }
});

it('checks the saved checkpoint version before opening a new player turn',async()=>{
  const win={addEventListener:vi.fn()};
  const next={owned:['a'],active:'a',summons:[],round:2,version:'initiative',board:'b'};
  const poll=vi.fn(async()=>{});
  const globals={window:win,document:{querySelector:()=>null},activeCombat:{id:'f',round_number:2},
    combatPlayerSyncBusy:false,combatPollPlayerView:poll,renderCombat:vi.fn()};
  for(const [name,value] of Object.entries(globals))vi.stubGlobal(name,value);
  let launch;
  const rpc=vi.fn().mockResolvedValueOnce({...next,active:'b',round:1,board:'a'})
    .mockReturnValueOnce(new Promise(resolve=>{launch=resolve;}));
  const turns=installPlayerTurns({id:'f',active:true,gm:false},rpc,{serverStep:true,shortRoutes:true});
  try{
    await turns.start();
    const update=turns.accept(next);
    await turns.accept(next);
    expect(turns.can(actor)).toBe(false);
    launch({...next,version:'saved',board:'c'});
    await update;
    expect(turns.can(actor)).toBe(true);
    expect(turns.version).toBe('saved');
    expect(poll).toHaveBeenCalledTimes(2);
  }finally{turns.stop();vi.unstubAllGlobals();}
});

it('finishes a GM render before the next decision and skips a competing background read',async()=>{
  let done,deciding=false;
  const load=vi.fn(()=>new Promise(resolve=>{done=resolve;}));
  const viewer=gmStepViewer({available:()=>true,changed:async()=>true,deciding:()=>deciding,load});
  const first=viewer.check();
  await Promise.resolve();
  deciding=true;
  const choose=vi.fn();
  const next=viewer.waitForRender().then(choose);
  await viewer.check();
  expect(choose).not.toHaveBeenCalled();
  done();
  await Promise.all([first,next]);
  expect(choose).toHaveBeenCalledOnce();
  await viewer.check();
  expect(load).toHaveBeenCalledOnce();
  deciding=false;
  const racing=viewer.check();
  deciding=true;
  await racing;
  expect(load).toHaveBeenCalledOnce();
});

it('requires all three per-fight opt-ins in a DEV build',()=>{
  const flags=new Map(),config={name:'development'};
  vi.stubGlobal('window',{ALEA_SUPABASE_CONFIG:config,sessionStorage:{getItem:key=>flags.get(key)}});
  const enabled=()=>tempoTrial('f',routeTrial('f'));
  try{
    for(const key of ['tempo','route','step']){
      expect(enabled()).toBe(false);
      flags.set('alea:kandra-'+key,'f');
    }
    expect(enabled()).toBe(true);
    flags.set('alea:kandra-tempo','other');
    expect(enabled()).toBe(false);
    flags.set('alea:kandra-tempo','f');config.name='production';
    expect(enabled()).toBe(false);
  }finally{vi.unstubAllGlobals();}
});

it('keeps the target picker local, invalidates stale drafts and sends only one decision',()=>{
  const who={...actor,source_type:'character'},send=vi.fn(()=>true);
  let version='v1';
  const api=attackDraft({version:()=>version,allowed:()=>true,send});
  const weapons=[{}];
  const globals={activeCombat:{id:'f',round_number:1,active_actor_id:'a',status:'active'},
    combatChosenAction:()=>api.get(who),combatShieldReactionUsed:()=>false,combatCanUseActionMenu:()=>true,
    combatPendingParryOpportunity:()=>false,combatPendingAntimagic:()=>false,combatWeaponSwitchIsOpen:()=>false,
    COMBAT_PRIMARY_ACTIONS:[{key:'attack',mode:'auto'}],combatAttackWeaponOptions:()=>weapons,
    combatWeaponCategory:()=>'melee',combatPrimarySource:()=>({weapon_key:'k',privateStat:21}),
    combatMovementPlan:null,combatSelectedTargetId:null,combatCloseRowActionMenu:vi.fn(),renderCombat:vi.fn(),
    combatCurrentAttackTargets:()=>new Map([['b',{mode:'melee'}]])};
  for(const [key,value] of Object.entries(globals))vi.stubGlobal(key,value);
  try{
    expect(api.open(who)).toBe(true);
    expect(api.get(who)).toMatchObject({status:'planned',action_type:'attack'});
    expect(api.confirm(who,null)).toBe(false);
    expect(api.get(who)).toBeNull();
    api.open(who);version='v2';
    expect(api.confirm(who,'b')).toBe(false);
    api.open(who);
    expect(api.confirm(who,'invisible')).toBe(false);
    expect(send).not.toHaveBeenCalled();
    api.open(who);
    expect(api.confirm(who,'b')).toBe(true);
    expect(api.confirm(who,'b')).toBe(false);
    expect(send.mock.calls).toEqual([['a',{kind:'attack',draft:true,key:'k',target:'b'}]]);
    weapons.push({});
    expect(api.open(who)).toBe(false);
  }finally{vi.unstubAllGlobals();}
});

it('keeps the actor locked through defence even if the drawer disappeared',()=>{
  const attack={round_number:1,action_type:'attack',status:'resolved',result:{awaiting_parry:true}};
  const parry={round_number:1,action_type:'parry',status:'resolving'};
  expect(defenseInProgress([attack],1)).toBe(true);
  expect(defenseInProgress([attack,parry],2)).toBe(false);
  attack.result.hit_resolved=true;
  expect(defenseInProgress([attack,parry],1)).toBe(true);
  parry.status='resolved';
  expect(defenseInProgress([attack,parry],1)).toBe(false);
});

it('only falls back on a matching explicit refusal and never replays an ambiguous turn',async()=>{
  const call=reply=>submitHandoff(async(name,{request_id})=>{
    expect(name).toBe('kandra_end_turn');
    return {id:request_id,...reply};
  },'f','a','v');
  expect(await call({fallback:true})).toBeNull();
  expect(await call({repeated:true})).toEqual({repeated:true});
  for(const reply of [{},{id:'other',fallback:true},{repeated:false},{fallback:true,turn:{}},
    {repeated:false,turn:{version:'v2',board:'b',active:'a',owned:[],summons:[],busy:false}}]){
    await expect(call(reply)).rejects.toThrow();
  }
  const turn={active:'b',version:'v2',board:'b',owned:['a'],summons:[],busy:false};
  expect(await call({repeated:false,turn})).toMatchObject({turn});
});

it('reloads a handed-off turn immediately even with a movement check scheduled',async()=>{
  vi.useFakeTimers();
  try{
    const load=vi.fn(async()=>{}),changed=vi.fn(async()=>true);
    const viewer=gmStepViewer({available:()=>true,travel:{move:vi.fn(),clear:vi.fn()},load,changed});
    viewer.cue({kind:'move',actor:'a',revision:2});
    viewer.handoff();
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(load).toHaveBeenCalledTimes(1);
    expect(changed).not.toHaveBeenCalled();
    viewer.stop();
  }finally{vi.useRealTimers();}
});

it('accepts a pending initiative only after the explicit GM transition and for exactly the next round',async()=>{
  const pending={...board,round_number:4,phase:'initiative',initiative:{status:'pending'},
    active_actor_id:null,active_responder_id:null};
  const read=vi.fn(async()=>[pending]);
  expect(await readGmStepBoard(read,gm,fight)).toBeNull();
  expect((await readGmStepBoard(read,gm,fight,'initiative')).fight.round_number).toBe(4);
  expect(read.mock.calls[1][0]).toContain('actions.and=(or(round_number.gte.3,result->>cast_round.eq.4');
  for(const change of [{initiative:{status:'resolved'}},{active_actor_id:'a'},{active_responder_id:'a'},
    {round_number:3},{round_number:5},{effects:[{}]},{actors:[]},{session_id:'other'},{phase:'movement'}]){
    expect(await readGmStepBoard(async()=>[{...pending,...change}],gm,fight,'initiative')).toBeNull();
  }
});

it('bounds the post-finish read to one completed fight and keeps live subscriptions unchanged',async()=>{
  const read=vi.fn(async()=>[{...board,status:'completed'}]);
  expect(await readGmStepBoard(read,gm,fight)).toBeNull();
  expect(await readGmStepBoard(read,{...gm,gm:false},fight,'completed')).toBeNull();
  expect((await readGmStepBoard(read,gm,fight,'completed')).fight.status).toBe('completed');
  expect(await readGmStepBoard(async()=>[board],gm,fight,'completed')).toBeNull();
  expect(await readGmStepBoard(async()=>[{...board,status:'completed',log:Array(61).fill({})}],gm,fight,'completed')).toBeNull();
});

it('stages both checkpoints for the first owner without exposing a half-written round',()=>{
  const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  const current={...fight,round_number:4,settings:{position_scope:'battle',other:true},phase:'initiative',
    initiative:{status:'pending'},active_actor_id:null,active_responder_id:null};
  const globals={window:{aleaTempoFrame:true},combatCanManage:()=>true,activeCombat:current,combatLogRows:[{id:7}],
    combatants:[{id:'a',visible_to_players:true,name_snapshot:'A',state:{initiative_rank:1}}]};
  runInNewContext(main.slice(main.indexOf('const COMBAT_UNDO_CURRENT_KEY='),main.indexOf('async function combatUndoPersistSettings')),globals);
  const previous={combat_id:'f',round_number:3,actor_id:'b',turn_start:true};
  const initiative={order:['a'],results:[{rank:1}],status:'resolved'};
  const stage=()=>globals.window.aleaStageRoundUndo(previous,initiative);
  const finish=stage();
  expect(finish([{id:12}],[{id:8}])).toMatchObject({
    other:true,turn_undo_last:previous,turn_undo_current:{round_number:4,actor_id:'a',active_actor_id:'a',
      phase:'movement',initiative,area_event_max_id:8,log_max_id:12}});
  expect(globals.activeCombat.active_actor_id).toBeNull();
  expect(finish([{id:11}],[]).turn_undo_current.area_event_max_id).toBe(0);
  expect(()=>finish([],[])).toThrow();
  globals.window.aleaTempoFrame=false;
  expect(stage()).toBeNull();
  globals.window.aleaTempoFrame=true;
  current.settings.place_revision=1;
  expect(stage()).toBeNull();
  globals.activeCombat={...current};
  expect(()=>finish([{id:12}],[])).toThrow();
});

const cue={trialRoll:'id1',stage:'result',kind:'melee',faces:[[20,2]],checkFace:8,outcome:'special'};
it('requires a separate decision opt-in and accepts a matching server receipt without sending dice',async()=>{
  vi.stubGlobal('window',{sessionStorage:{getItem:k=>k==='alea:kandra-roll'?'fight':null}});
  try{
    expect(rollTrial('fight',false)).toBe(false);
    expect(rollTrial('other',true)).toBe(false);
    expect(rollTrial('fight',true)).toBe(true);
    const turn={board:'b',version:'fresh',owned:['player'],summons:[],busy:false};
    const rpc=vi.fn(async(_,{request_id})=>({id:request_id,actor:'player',target:'npc',repeated:false,cue,turn}));
    const choice={kind:'attack',draft:true,key:'test',fv:99,roll:1,damage:16};
    const send=()=>submitRoll(rpc,'fight','player','npc','old',choice);
    expect((await send()).turn).toEqual(turn);
    expect(rpc.mock.calls[0]).toEqual(['kandra_decide',{actor:'player',opponent:'npc',choice:'attack',
      f:'fight',item:'test',reaction:null,version:'old',request_id:expect.any(String)}]);
    rpc.mockResolvedValueOnce({id:'stale',turn});
    await expect(send()).rejects.toThrow('Slagkvittot');
    expect(rpc).toHaveBeenCalledTimes(2);
    await expect(submitRoll(rpc,'fight','player','npc','old',{kind:'parry',key:'test'})).rejects.toThrow();
    expect(rpc).toHaveBeenCalledTimes(2);
  }finally{vi.unstubAllGlobals();}
});
it('shows one real attack with confirmation despite HTTP, push and replay and never exposes a hidden actor',()=>{
  vi.useFakeTimers();
  try{
    const rows=new Map([['a',{}],['b',{}]]),show=vi.fn(()=>true);
    const presentation=sharedRoll({show,roster:()=>rows,reduced:()=>false});
    const event={actor:'a',target:'b',data:cue};
    expect(presentation.play({...event,target:'hidden'})).toBe(false);
    expect(presentation.play(event)).toBe(true);
    expect(presentation.play(event)).toBe(false);
    expect(show.mock.calls[0][0].data.stage).toBe('rolling');
    vi.advanceTimersByTime(280);
    expect(show.mock.calls.map(([r])=>r.data.stage)).toEqual(['rolling','result','result','outcome']);
    expect(show.mock.calls[2][0].data.faces).toEqual([[20,8]]);
    expect(presentation.play(event)).toBe(false);
    presentation.play({...event,data:{...cue,trialRoll:'next'}});
    rows.delete('a');
    vi.advanceTimersByTime(300);
    expect(show).toHaveBeenCalledTimes(5);
  }finally{vi.useRealTimers();}
});
it('presents a failed defence with the attacker as the source of damage and honours reduced motion',()=>{
  const show=vi.fn(()=>true);
  const p=sharedRoll({show,reduced:()=>true,roster:()=>new Map([['a',{}],['b',{}]])});
  const data={...cue,kind:'parry',outcome:'fail',checkFace:null,faces:[[20,19]],bodyFace:7,bodyKey:'left_arm',damageFace:3};
  expect(p.play({actor:'a',target:'b',data:{...data,damageFace:5}})).toBe(false);
  expect(p.play({actor:'a',target:'b',data})).toBe(true);
  expect(show.mock.calls.at(-1)[0]).toMatchObject({actor:'b',target:'a',data:{kind:'damage',faces:[[4,3]]}});
});

it('uses only one scoped decision snapshot and fetches again on a newer signal, new figures or busy reader',async()=>{
  const boards=rollBoards();
  const view={id:'f',key:'one',revision:4,figures:['b','c']};
  const turn={active:'a',round:2,version:'v',owned:['a'],summons:[],busy:false,board:'state'};
  const snapshot={fight:{id:'f',active_actor_id:'a',round_number:2,status:'active'},actions:[{id:cue.trialRoll}]};
  const rpc=vi.fn(async(_,{request_id})=>({id:request_id,actor:'a',target:'b',repeated:false,
    turn,cue,snapshot,stateRevision:5}));
  const reply=await submitRoll(rpc,'f','a','b','old',{kind:'attack',draft:true,key:'test'},view);
  expect(rpc.mock.calls[0]).toEqual(['kandra_decide_board',expect.objectContaining({figures:['b','c']})]);
  expect(boards.apply(reply,view,view,boards.consume)).toBe(snapshot);
  expect(boards.covers({state:5,turns:turn})).toBe(true);
  expect(boards.covers({state:6,turns:turn})).toBe(false);
  expect(boards.covers({state:5,turns:{version:'v2'}})).toBe(false);
  expect(boards.consume()).toBeUndefined();
  for(const diff of [{busy:true},{key:'new'},{revision:6},{id:'other'}]){
    expect(boards.apply(reply,view,{...view,...diff},boards.consume)).toBeUndefined();
  }
  boards.apply(reply,view,view,()=>null);
  expect(boards.consume()).toBeUndefined();
  boards.clear();
});

it('keeps the normal 60-line log window through an entire encounter, without truncating older damage',async()=>{
  const log=Array.from({length:60},(_,i)=>({id:119-i}));
  const indicators=[{id:2,phase:'damage'},...Array.from({length:498},(_,i)=>({id:i+3,event_type:'turn_end'}))];
  for(const boundary of [null,'initiative','completed']){
    const row={...board,indicators,log};
    if(boundary==='completed')row.status='completed';
    if(boundary==='initiative')Object.assign(row,{round_number:4,active_actor_id:null,active_responder_id:null,
      initiative:{status:'pending'},phase:'initiative'});
    const result=await readGmStepBoard(async path=>{
      expect(path).toContain('log.order=created_at.desc,id.desc&log.limit=60');
      expect(path).toContain('indicators.id=gt.0&indicators.order=id.asc&indicators.limit=500');
      return [row];
    },gm,fight,boundary);
    expect(result.log).toEqual(log);
    expect(result.indicators).toEqual(indicators);
  }
});

it('accepts a round only for the same visible actors, source version, initiative values and active turn',async()=>{
  const {roundTrial,roundResult,nextRound}=await import('../features/map/kandra-round.js');
  const g={id:'g',source_type:'monster',state:{smi:5},status:'active',visible_to_players:true};
  const p={id:'a',source_type:'character',state:{smi:18},status:'active',visible_to_players:true};
  const live={...fight,active_actor_id:'g',phase:'movement'};
  const change={fight:'f',previous:'g',active:'a',round:4,before:'v1',version:'v2',board:'fresh',dice:[
    {combatant_id:'a',smi:18,die:1,total:19,rank:1},{combatant_id:'g',smi:5,die:10,total:15,rank:2}]};
  const result=(mod={},actors=[g,p],v='v1')=>roundResult({...change,...mod},live,actors,v);
  expect(result().order).toEqual(['a','g']);
  for(const mod of [{active:'g'},{previous:'a'},{round:3},{version:'v1'},{fight:'other'},{before:'wrong'},
    {dice:[change.dice[0],change.dice[0]]},{dice:[{...change.dice[0],die:11,total:29},change.dice[1]]},
    {dice:[{...change.dice[0],total:42},change.dice[1]]}])expect(result(mod)).toBeUndefined();
  expect(result({},[p,{...g,visible_to_players:false}])).toBeUndefined();
  expect(result({},[p,g],'v2')).toBeUndefined();
  const turn={active:'a',round:4,version:'v2',board:'fresh',busy:false};
  const rpc=vi.fn(async(_,{request_id})=>({id:request_id,change,turn,repeated:false}));
  expect(await nextRound(rpc,'f','g','v1')).toEqual(change);
  expect(rpc.mock.calls[0][1]).toEqual({f:'f',actor:'g',version:'v1',request_id:expect.any(String)});
  rpc.mockImplementationOnce(async(_,{request_id})=>({id:request_id,fallback:true}));
  expect(await nextRound(rpc,'f','g','v1')).toBeNull();
  rpc.mockImplementationOnce(async(_,{request_id})=>({id:request_id,repeated:true}));
  await expect(nextRound(rpc,'f','g','v1')).rejects.toThrow();
  expect(rpc).toHaveBeenCalledTimes(3);
  vi.stubGlobal('window',{sessionStorage:{getItem:k=>k==='alea:kandra-round'?'f':null}});
  try{
    expect(roundTrial('f',true)).toBe(true);
    expect(roundTrial('other',true)).toBe(false);
    expect(roundTrial('f',false)).toBe(false);
  }finally{vi.unstubAllGlobals();}
});
it('requires a committed checkpoint on the first authorised GM reload of a new round',async()=>{
  const written={...board,round_number:4,phase:'movement',initiative:{status:'resolved',order:['a']},
    settings:{turn_undo_current:{actor_id:'a',round_number:4}}};
  const read=async()=>[written];
  expect(await readGmStepBoard(read,gm,fight)).toBeNull();
  expect((await readGmStepBoard(read,gm,fight,'resolved')).fight.round_number).toBe(4);
  written.settings.turn_undo_current.round_number=3;
  expect(await readGmStepBoard(read,gm,fight,'resolved')).toBeNull();
});

it('measures the slower view and the first usable control without accepting partial or mismatched rolls',async()=>{
  const {roundTiming}=await import('../scripts/kandra/round-timing.mjs');
  const g={gm:true,fight:'f',round:8,click:1000,first:1299,dice:[['a',1],['b',10]]};
  const p={...g,gm:false,click:null,first:1220,ready:1300};
  expect(roundTiming(p,g)).toEqual({round:9,gmMs:299,playerMs:220,readyMs:300,skewMs:79,pass:true});
  expect(roundTiming({...p,ready:1300.1},g).pass).toBe(false);
  expect(roundTiming(p,{...g,first:1301}).pass).toBe(false);
  for(const mod of [{invalid:true},{round:9},{fight:'other'},{first:999},{ready:null},{dice:[['b',10],['a',1]]}]){
    expect(()=>roundTiming({...p,...mod},g)).toThrow();
  }
});

it('applies a confirmed failed guard once and only against the matching visible, owned attack',async()=>{
  const {projectDecision}=await import('../features/map/kandra-duel.js');
  const hero={...actor,status:'active',visible_to_players:true,source_type:'character'};
  const guard={id:'g',q:4,r:4,current_kp:3,status:'active',visible_to_players:true,source_type:'monster'};
  const attack={id:'attack-1',round_number:3,status:'resolved',action_type:'attack',combatant_id:'a',
    target_combatant_id:'g',result:{awaiting_parry:true,hit_resolved:false}};
  const opt={fight:{...fight,phase:'movement'},actors:[hero,guard],actions:[attack],gm:false,version:'v1',owned:['a']};
  const event={fight:'f',round:3,active:'a',actor:'g',target:'a',reaction:'attack-1',sequence:1,before:'v1',
    version:'v2',board:'state',source:{},lossId:8,next:'resume',q:4,r:4,x:3,y:4,
    cue:{trialRoll:'parry-1',kind:'parry',faces:[[20,19]],stage:'result',outcome:'fail',bodyFace:9,damageFace:4},
    result:{roll:19,outcome:'fail',success:false,reaction_to_action_id:'attack-1'}};
  const result=projectDecision(event,opt);
  expect(result).toMatchObject({unit:guard,loss:3,hp:0});
  expect(result.actions[1].result).toMatchObject({hit_resolved:true,awaiting_parry:false,parry_decision:'failed'});
  expect(guard.current_kp).toBe(3);
  expect(attack.result.hit_resolved).toBe(false);
  for(const mod of [{version:'v2'},{owned:[]},{actions:result.actions},{actors:[hero,{...guard,visible_to_players:false}]}])
    expect(projectDecision(event,{...opt,...mod})).toBeUndefined();
  for(const mod of [{x:5},{lossId:null},{reaction:'another'},{round:4},{cue:{...event.cue,damageFace:5}}])
    expect(projectDecision({...event,...mod},opt)).toBeUndefined();
});

it('allows the initial trial read but stops turn polling after the board closes',async()=>{
  vi.stubGlobal('window',{addEventListener:vi.fn()});
  vi.stubGlobal('document',{querySelector:()=>null});
  vi.stubGlobal('activeCombat',null);
  const rpc=vi.fn(async()=>({owned:['a'],active:'a',summons:[],round:1,version:'v',board:'state'}));
  const turns=installPlayerTurns({id:'f',active:true,gm:false},rpc,{duel:true});
  try{
    await turns.start();
    expect(rpc).toHaveBeenCalledOnce();
    vi.stubGlobal('activeCombat',{...fight,status:'active'});
    await turns.refresh();
    expect(rpc).toHaveBeenCalledTimes(2);
    vi.stubGlobal('activeCombat',{...fight,status:'completed'});
    await turns.refresh();
    vi.stubGlobal('activeCombat',null);
    await turns.refresh();
    expect(rpc).toHaveBeenCalledTimes(2);
  }finally{turns.stop();vi.unstubAllGlobals();}
});

const turnPair=()=>{
  const prior={active:'a',round:9,version:'a'.repeat(32),board:'b'.repeat(32),busy:false};
  const guard={id:'g',source_type:'monster',state:{smi:5},status:'active',visible_to_players:true,side:'enemies',current_kp:10};
  const hero={id:'a',source_type:'character',state:{smi:18},status:'active',visible_to_players:true,side:'heroes',current_kp:14};
  const live={id:'f',status:'active',phase:'movement',active_actor_id:'a',round_number:9,
    initiative:{status:'resolved',order:['a','g']},
    settings:{turn_undo_current:{actor_id:'a'},turn_undo_last:{actor_id:'g'},position_scope:'battle'}};
  const change={fight:'f',before:prior.version,previous:'a',active:'g',round:9,dice:null,version:'c'.repeat(32),board:'d'.repeat(32)};
  return {prior,guard,hero,live,change};
};

it('allows the same actor only on a fresh one-die round bound to the exact visible hero and saved receipt',async()=>{
  const {roundResult}=await import('../features/map/kandra-round.js');
  const {prior,guard,hero,live,change}=turnPair();
  const dead={...guard,status:'dead',current_kp:0};
  const receipt={...change,active:'a',round:10,dice:[{combatant_id:'a',smi:18,die:4,total:22,rank:1}]};
  const result=(mod={},rows=[hero,dead])=>roundResult({...receipt,...mod},live,rows,prior.version);
  expect(result().order).toEqual(['a']);
  expect(result({},[hero,dead,{...guard,id:'hidden',visible_to_players:false}])).toEqual(result());
  for(const rows of [[hero],[hero,guard],[hero,dead,guard],[{...hero,current_kp:0},dead],[hero,{...dead,visible_to_players:false}]])
    expect(result({},rows)).toBeUndefined();
  for(const mod of [{active:'g'},{round:9},{round:11},{before:'wrong'},{board:'invalid'},{version:prior.version},
    {dice:[]},{dice:[{...receipt.dice[0],combatant_id:'g'}]},{dice:[{...receipt.dice[0],die:2}]}])
    expect(result(mod)).toBeUndefined();
  const turn={active:'a',round:10,owned:['a'],busy:false,version:receipt.version,board:receipt.board,summons:[]};
  const call=extra=>submitHandoff(async(_,{request_id})=>({id:request_id,repeated:false,turn,change:receipt,...extra}),'f','a',prior.version);
  expect((await call({})).change).toEqual(receipt);
  for(const delta of [{owned:[]},{summons:['c']},{round:9},{board:'different'},{busy:true},{active:'g'}])
    await expect(call({turn:{...turn,...delta}})).rejects.toThrow();
  await expect(call({turn:undefined,fallback:true,repeated:undefined})).rejects.toThrow();
});

it('times a single visible hero from the player click, requiring both identical faces and a usable next action',async()=>{
  const {roundTiming}=await import('../scripts/kandra/round-timing.mjs');
  const g={gm:true,solo:true,actor:'a',fight:'f',round:8,click:null,first:1220,dice:[['a',1]]};
  const p={...g,gm:false,click:1000,first:1200,ready:1250};
  expect(roundTiming(p,g)).toEqual({round:9,gmMs:220,playerMs:200,readyMs:250,skewMs:20,pass:true});
  expect(roundTiming({...p,ready:1300.01},g).pass).toBe(false);
  for(const mod of [{solo:false},{actor:'other'},{click:null},{ready:null},{first:999},{dice:[['a',2]]}])
    expect(()=>roundTiming({...p,...mod},g)).toThrow();
  expect(()=>roundTiming({...p,actor:'g'},{...g,actor:'g'})).toThrow();
});

it('uses exactly one response to the pending click, handling HTTP first, private first or a stopped viewer',async()=>{
  const {roundReceipts}=await import('../features/map/kandra-round.js');
  const {prior,guard,hero,live,change}=turnPair();
  const actors=[hero,{...guard,status:'dead',current_kp:0}];
  const receipt={...change,request:'one',active:'a',round:10,dice:[{combatant_id:'a',smi:18,die:4,total:22,rank:1}]};
  const args={actor:'a',version:prior.version,request_id:'one',f:'f'};
  const turn={...prior,owned:['a'],summons:[]};
  const inbox=roundReceipts();
  let finish,fail;
  const rpc=vi.fn(()=>new Promise((resolve,reject)=>{finish=resolve;fail=reject;}));
  const pushed=inbox.first(rpc,args,turn);
  for(const delta of [{request:'old'},{fight:'other'},{before:'wrong'},{board:prior.board},{dice:[]},{round:11}])
    inbox.receive({...receipt,...delta},live,actors);
  inbox.receive(receipt,live,actors);
  expect(await pushed).toEqual({id:'one',repeated:false,change:receipt,
    turn:{...turn,round:10,version:receipt.version,board:receipt.board}});
  fail(Error('HTTP timeout'));
  const other=inbox.first(rpc,{...args,request_id:'two'},turn);
  inbox.receive(receipt,live,actors);
  finish({id:'two',fallback:true});
  expect(await other).toEqual({id:'two',fallback:true});
  const stopped=inbox.first(rpc,args,turn);
  inbox.clear();inbox.receive(receipt,live,actors);finish('http');
  expect(await stopped).toBe('http');
  expect(rpc).toHaveBeenCalledTimes(3);
});

it('binds a guard handoff to a privately confirmed source version and two visible live actors',async()=>{
  const {guardHandoff}=await import('../features/map/kandra-round.js');
  const {prior,guard,hero,live,change}=turnPair();
  const valid=(c={},f={},rows=[hero,guard])=>guardHandoff({...change,...c},prior,{...live,...f},rows);
  expect(valid()).toBe(true);
  expect(valid({},{},[guard,hero,{...guard,id:'hidden',visible_to_players:false}])).toBe(true);
  expect(guardHandoff(change,null,live,[hero,guard])).toBe(false);
  expect(guardHandoff({kind:'turn',actor:'g',data:9},prior,live,[hero,guard])).toBe(false);
  for(const delta of [{fight:'other'},{previous:'other'},{active:'a'},{round:8},{round:10},{dice:[]},
    {before:'9'.repeat(32)},{version:prior.version},{version:'invalid'},{board:prior.board},{board:null}]){
    expect(valid(delta)).toBe(false);
  }
  for(const delta of [{phase:'initiative'},{active_actor_id:'g'},{active_responder_id:'a'},{status:'paused'},
    {initiative:{order:['g','a'],status:'resolved'}},{initiative:{order:['a','g','c'],status:'resolved'}}]){
    expect(valid({},delta)).toBe(false);
  }
  for(const delta of [{current_kp:0},{visible_to_players:false},{status:'removed'},{state:{smi:5,in_reserve:true}},
    {side:'neutral'},{source_type:'character'},{state:{smi:6}},{flying:true}]){
    expect(valid({},{},[hero,{...guard,...delta}])).toBe(false);
  }
  expect(valid({},{},[hero,guard,{...guard,id:'extra'}])).toBe(false);
});

it('shows only the checked end action before the GM board finishes, without borrowing undo or replaying a duplicate',async()=>{
  const {prior,guard,hero,live,change}=turnPair();
  const action={disabled:false},end={dataset:{}},syncGuard=vi.fn();
  const left={querySelectorAll:()=>[action],querySelector:()=>end};
  const fake={window:{addEventListener:vi.fn()},document:{hidden:false,querySelector:s=>s.includes('combat-left-column')?left:null},
    activeCombat:live,combatants:[hero,guard],combatActions:[],combatMovementPlan:null,combatMovementCommitting:false,
    combatDiceBusy:false,combatRoundClosePrompt:false,combatDefenseChoiceBusy:false,combatWeaponSwitchIsOpen:()=>false,
    combatPendingAntimagic:()=>null,combatPendingParryOpportunity:()=>null,combatSelectedTargetId:'g',
    combatCloseRowActionMenu:vi.fn(),combatActionMenuId:null,combatTurnPanelHtml:()=>'',combatAttackPanelHtml:()=>''};
  for(const [key,value] of Object.entries(fake))vi.stubGlobal(key,value);
  const rpc=vi.fn(async()=>prior),context={id:'f',gm:true,active:true,presented:true};
  const turns=installPlayerTurns(context,rpc,{duel:true,serverStep:true,shortRoutes:true,tempo:true,rounds:true,syncGuard});
  try{
    await turns.start();
    await turns.receiveRound({...change,before:'0'.repeat(32)});
    expect(activeCombat).toBe(live);
    await turns.receiveRound(change);
    expect(turns.awaitingTurnBoard()).toBe(true);
    expect(activeCombat.active_actor_id).toBe('g');
    expect(activeCombat.settings).toEqual({position_scope:'battle'});
    expect(live.settings.turn_undo_current.actor_id).toBe('a');
    expect(action.disabled).toBe(true);
    expect(end.dataset.gmReceipt).toBe('');
    await turns.receiveRound({...change});
    expect(syncGuard).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledOnce();
    vi.stubGlobal('activeCombat',{...activeCombat});
    expect(turns.awaitingTurnBoard()).toBe(false);
    turns.stop();
    expect(turns.awaitingTurnBoard()).toBe(false);
  }finally{turns.stop();vi.unstubAllGlobals();}
});

it('compares the revision of the applied GM snapshot, including action-only writes',async()=>{
  const {revisionSelect,boardChanged}=await import('../features/map/kandra-step.js');
  const fresh={updated_at:'2026-12-12T10:00:00Z',signal:{state_revision:63}};
  const read=vi.fn(async()=>[{...board,...fresh}]);
  const result=await readGmStepBoard(read,gm,fight,null,true);
  expect(read).toHaveBeenCalledOnce();
  expect(read.mock.calls[0][0]).toContain(','+revisionSelect);
  expect(result.revision).toBe(63);
  expect(result.fight).not.toHaveProperty('signal');
  expect(boardChanged(result.fight,result.revision,fresh)).toBe(false);
  for(const delta of [{signal:null},{signal:{state_revision:64}},{updated_at:'later'}]){
    expect(boardChanged(result.fight,result.revision,{...fresh,...delta})).toBe(true);
  }
  expect(boardChanged(result.fight,undefined,fresh)).toBe(true);
  expect(boardChanged(result.fight,result.revision,undefined)).toBe(true);
});

it('chains confirmed solo rounds while the GM board is in flight, with no stale command or undo button',async()=>{
  const {prior,guard,hero,live,change}=turnPair();
  const buttons=[{disabled:false},{disabled:false}];
  const left={querySelectorAll:()=>buttons};
  const syncRound=vi.fn(),revealInitiative=vi.fn();
  const fake={window:{addEventListener:vi.fn()},document:{hidden:false,querySelector:s=>s.includes('combat-left-column')?left:null},
    activeCombat:live,combatants:[hero,{...guard,status:'dead',current_kp:0}],combatActions:[],combatIndicatorSnapshot:null,
    combatMovementPlan:null,combatMovementCommitting:false,combatPendingAntimagic:()=>null,combatSelectedTargetId:'g',
    combatCloseRowActionMenu:vi.fn(),combatActionMenuId:null,combatTurnPanelHtml:()=>'',combatAttackPanelHtml:()=>''};
  for(const [key,value] of Object.entries(fake))vi.stubGlobal(key,value);
  const rpc=vi.fn(async()=>prior),context={id:'f',gm:true,active:true,presented:true};
  const turns=installPlayerTurns(context,rpc,{duel:true,serverStep:true,shortRoutes:true,tempo:true,rounds:true,syncRound,revealInitiative});
  const first={...change,previous:'a',active:'a',round:10,dice:[{combatant_id:'a',rank:1,smi:18,die:2,total:20}]};
  try{
    await turns.start();
    await turns.receiveRound({...first,before:'0'.repeat(32)});
    expect(revealInitiative).not.toHaveBeenCalled();
    expect(activeCombat).toBe(live);
    await turns.receiveRound(first);
    expect(turns.awaitingTurnBoard()).toBe(true);
    expect(activeCombat.settings).toEqual({position_scope:'battle'});
    expect(buttons.every(b=>b.disabled)).toBe(true);
    await turns.receiveRound({...first,round:11,before:first.version,version:'e'.repeat(32),board:'f'.repeat(32)});
    await turns.receiveRound(first);
    expect(revealInitiative.mock.calls.map(args=>args[0])).toEqual([10,11]);
    expect(activeCombat.round_number).toBe(11);
    expect(syncRound).toHaveBeenLastCalledWith(11);
    expect(rpc).toHaveBeenCalledOnce();
    vi.stubGlobal('activeCombat',{...activeCombat});
    expect(turns.awaitingTurnBoard()).toBe(false);
    await turns.recoverRound();
    expect(rpc).toHaveBeenCalledOnce();
    // One missing push must not force a full reload for every future round.
    vi.stubGlobal('activeCombat',{...activeCombat,round_number:12});
    const restored={...prior,round:12,version:'1'.repeat(32)};
    rpc.mockResolvedValueOnce(restored);
    await turns.recoverRound();
    expect(rpc).toHaveBeenCalledTimes(2);
    await turns.receiveRound({...first,round:13,before:restored.version});
    expect(revealInitiative.mock.calls.map(args=>args[0])).toEqual([10,11,13]);
    // An obsolete state read may finish after a private receipt.
    vi.stubGlobal('activeCombat',{...activeCombat,round_number:14});
    let finish;
    rpc.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const pending=turns.recoverRound();
    rpc.mockResolvedValueOnce({...restored,round:14});
    await turns.recoverRound();
    finish({...restored,round:14,version:'2'.repeat(32)});
    await pending;
    await turns.receiveRound({...first,round:15,before:restored.version});
    expect(revealInitiative.mock.calls.at(-1)[0]).toBe(15);
  }finally{turns.stop();vi.unstubAllGlobals();}
});

it('drops a delayed board or failed read overtaken by a committed turn, while preserving access loss',async()=>{
  const {roundBoardReads}=await import('../features/map/kandra-round.js');
  let revision=1,finish,reject;
  const reader=roundBoardReads(()=>revision);
  const old=reader.read(()=>new Promise(resolve=>{finish=resolve;}));
  expect(reader.waiting()).toBe(true);
  revision++;
  finish({fight:{active_actor_id:'previous'}});
  await expect(old).rejects.toMatchObject({name:'AbortError'});
  expect(reader.waiting()).toBe(false);
  const current={fight:{active_actor_id:'guard'}};
  expect(await reader.read(async()=>current)).toBe(current);
  for(const status of [401,403,503]){
    const pending=reader.read(()=>new Promise((_,no)=>{reject=no;}));
    revision++;
    reject({status});
    await expect(pending).rejects.toMatchObject(status===503?{name:'AbortError'}:{status});
  }
  expect(await reader.read(async()=>{revision++;return null;})).toBeNull();
  await expect(reader.read(async()=>{throw {status:503};})).rejects.toMatchObject({status:503});
});

it('rejects mixed or missing handoff observations and checks the unrounded deadline',async()=>{
  const {readHandoff}=await import('../scripts/kandra/round-timing.mjs');
  const player={gm:false,fight:'f',round:7,previous:'a',click:1100};
  const guard={...player,gm:true,click:null,ready:1400,receipt:true};
  const pair=delta=>readHandoff({evaluate:()=>player},{evaluate:()=>({...guard,...delta})});
  expect(await pair({})).toEqual({round:7,ms:300,receipt:true,pass:true});
  expect((await pair({ready:1400.01})).pass).toBe(false);
  for(const delta of [{gm:false},{round:8},{previous:'b'},{fight:'other'},{invalid:true},{ready:null},{ready:1000}]){
    await expect(pair(delta)).rejects.toThrow();
  }
});

it('binds a two-die GM echo to the request, exact order and prior turn, and sends only once',async()=>{
  const {roundReceipts,nextRound}=await import('../features/map/kandra-round.js');
  const {hero,guard,live,change}=turnPair();
  const fight={...live,active_actor_id:'g'};
  const inbox=roundReceipts(true);
  let fail,finish,args;
  const rpc=vi.fn((_,a)=>new Promise((resolve,reject)=>{args=a;finish=resolve;fail=reject;}));
  const send=()=>nextRound((_,a)=>inbox.first(rpc,a),'f','g',change.before);
  const pending=send();
  const receipt={...change,previous:'g',active:'a',round:10,request:args.request_id,
    dice:[{combatant_id:'a',smi:18,die:3,total:21,rank:1},{combatant_id:'g',smi:5,die:8,total:13,rank:2}]};
  const rows=[hero,guard];
  for(const delta of [{request:'old'},{fight:'other'},{before:'wrong'},{board:'invalid'},{version:'v2'},
    {active:'g'},{dice:[receipt.dice[0]]},{round:11}])inbox.receive({...receipt,...delta},fight,rows);
  inbox.receive(receipt,fight,[hero,{...guard,visible_to_players:false}]);
  inbox.receive(receipt,{...fight,initiative:{status:'resolved',order:['g','a']}},rows);
  finish({id:args.request_id,fallback:true});
  expect(await pending).toBeNull();
  const other=send();
  inbox.receive(receipt,fight,rows);
  const matching={...receipt,request:args.request_id};
  inbox.receive(matching,fight,rows);
  expect(await other).toEqual(matching);
  fail(Error('HTTP timeout'));
  expect(rpc).toHaveBeenCalledTimes(2);
});

it('wakes the GM reader once for a missed change, skipping duplicate, covered and suspended revisions',async()=>{
  const {roundRecovery}=await import('../features/map/kandra-round.js');
  vi.useFakeTimers();
  try{
    let live={rev:12};
    const check=vi.fn();
    const recovery=roundRecovery({board:()=>live,revision:b=>b.rev,check});
    for(const n of [null,12,11,13,14,14])recovery.signal(n);
    live={rev:14};
    await vi.advanceTimersByTimeAsync(80);
    expect(check).not.toHaveBeenCalled();
    for(const n of [14,15,16,15])recovery.signal(n);
    await vi.advanceTimersByTimeAsync(80);
    expect(check).toHaveBeenCalledOnce();
    recovery.signal(17);live=null;
    await vi.advanceTimersByTimeAsync(80);
    live={rev:17};
    recovery.signal(18);recovery.stop();
    await vi.advanceTimersByTimeAsync(80);
    expect(check).toHaveBeenCalledOnce();
    recovery.signal(18);
    await vi.advanceTimersByTimeAsync(80);
    expect(check).toHaveBeenCalledTimes(2);
    recovery.stop();
  }finally{vi.useRealTimers();}
});

it.each(['private','board','parallel'])('keeps the parry version if the %s beats the older attack response',async source=>{
  const win={addEventListener:vi.fn()};
  const hero={...actor,source_type:'character'};
  const before={active:'a',round:1,busy:false,owned:['a'],summons:[],version:'old',board:'before'};
  const attack={...before,version:'v2',board:'attack'},guard={...before,version:'v3',board:'parry'};
  const actions=[],readRoll=vi.fn(),reload=vi.fn();
  const fake={window:win,document:{querySelector:()=>null},activeCombat:{id:'f',round_number:1,active_actor_id:'a',status:'active'},
    combatants:[hero,{id:'g'}],combatActions:actions,combatChosenAction:()=>null,combatShieldReactionUsed:()=>false,
    combatCanUseActionMenu:()=>true,combatPendingParryOpportunity:()=>false,combatPendingAntimagic:()=>false,
    combatWeaponSwitchIsOpen:()=>false,COMBAT_PRIMARY_ACTIONS:[{key:'attack',mode:'auto'}],combatAttackWeaponOptions:()=>[{}],
    combatWeaponCategory:()=>'melee',combatPrimarySource:()=>({weapon_key:'k'}),combatMovementPlan:null,
    combatSelectedTargetId:null,combatCloseRowActionMenu:vi.fn(),renderCombat:vi.fn(),combatPlayerSyncBusy:false,
    combatCurrentAttackTargets:()=>new Map([['g',{mode:'melee'}]]),combatPollPlayerView:vi.fn(async()=>{
      if(source==='parallel')actions.push({id:'guard',status:'resolved',action_type:'parry',result:{reaction_to_action_id:cue.trialRoll}});
    })};
  for(const [key,value] of Object.entries(fake))vi.stubGlobal(key,value);
  let release;
  const rpc=vi.fn(async(name,p)=>{
    if(name==='adventure_player_turn')return release?guard:before;
    return new Promise(resolve=>{release=()=>resolve({id:p.request_id,actor:'a',target:'g',repeated:false,cue,turn:attack});});
  });
  const turns=installPlayerTurns({id:'f',active:true,presented:true,gm:false},rpc,{serverStep:true,shortRoutes:true,
    tempo:true,serverRolls:true,duel:true,rounds:true,showRoll:vi.fn(),rollView:()=>({figures:[]}),readRoll,reload});
  try{
    await turns.start();
    win.combatAttackButton(null,'a');
    const pending=win.rollCombatAttack('a','g');
    if(source!=='board')expect(turns.decision({next:'resume',fight:'f',round:1,actor:'g',target:'a',
      reaction:cue.trialRoll,...(source==='parallel'?{cue:{trialRoll:'guard'},before:'v2',version:'v3',board:'parry'}:{version:'never-trusted'})})).toBe(true);
    else actions.push({id:cue.trialRoll,result:{parry_decision:'failed'}});
    expect(turns.can(hero)).toBe(false);
    expect(turns.deferBoard()).toBe(true);
    expect(turns.deferBoard()).toBe(true);
    release();
    await pending;
    expect(turns.version).toBe('v3');
    expect(turns.can(hero)).toBe(true);
    expect(readRoll).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
    expect(turns.deferBoard()).toBe(false);
    expect(rpc.mock.calls.map(c=>c[0])).toEqual(['adventure_player_turn','kandra_decide_board','adventure_player_turn']);
  }finally{turns.stop();vi.unstubAllGlobals();}
});

it('refreshes two stationary tokens and their cards together and leaves changed geometry for the full map',async()=>{
  const {repaintDuel}=await import('../features/map/kandra-duel.js');
  const {hero,guard,live}=turnPair();
  const a={...hero,q:0,r:0},g={...guard,q:1,r:0};
  const token=x=>({outerHTML:'unchanged',classList:{contains:()=>false},
    querySelector:()=>({dataset:{icarus:'ground',x:String(x),y:'0',size:'6'}})});
  const first=token(0),last=token(10),list={innerHTML:'old order'};
  const map={querySelector:s=>s.includes('"a"')?first:last,querySelectorAll:()=>[first,last]};
  const shell={querySelector:s=>s.includes('participant')?list:map};
  const snap={id:'f',round:9,gm:false,floats:new Map([['g',[3]]])};
  const rendered=vi.fn(),participantList=vi.fn(()=>'<div>Föregående runda</div>');
  const fake={window:{aleaLiveBoardRendered:rendered},CSS:{escape:x=>x},document:{querySelector:()=>shell},
    activeCombat:live,combatants:[a,g,{id:'hidden',visible_to_players:false}],combatIndicatorSnapshot:snap,
    combatantDetailCombatantId:null,combatMovementPlan:null,combatGmPlacementId:null,combatAreaPlacementActive:false,
    combatHexTriggerPlacement:false,combatActiveEffects:[],combatAreaEffects:[],combatActionMenuId:null,combatSelectedTargetId:null,
    combatRuntimeGeometry:()=>({size:6,xPitch:10,rowPitch:9,offsetX:0,offsetY:0}),
    combatCanManage:()=>false,combatIndicatorActorVisible:c=>c.visible_to_players,
    combatCurrentAttackTargets:()=>new Map(),combatFootprintCells:c=>[c],
    combatMapTokenHtml:({c})=>'token '+c.id,combatParticipantListHtml:participantList};
  for(const [key,value] of Object.entries(fake))vi.stubGlobal(key,value);
  try{
    g.q=2;
    expect(repaintDuel()).toBe(false);
    expect(first.outerHTML).toBe('unchanged');
    expect(list.innerHTML).toBe('old order');
    g.q=1;
    g.status='dead';
    expect(repaintDuel()).toBe(false);
    expect(snap.floats.size).toBe(1);
    g.status='active';
    expect(repaintDuel()).toBe(true);
    expect([first.outerHTML,last.outerHTML,list.innerHTML]).toEqual(['token a','token g','<div>Föregående runda</div>']);
    expect(participantList).toHaveBeenCalledExactlyOnceWith(false);
    expect(snap.floats.size).toBe(0);
    expect(rendered).toHaveBeenCalledOnce();
  }finally{vi.unstubAllGlobals();}
});

it('attempts only a verified next-round read on a backup signal and serializes ordinary checks behind it',async()=>{
  let finish;
  const changed=vi.fn(async()=>false),load=vi.fn(()=>new Promise(r=>{finish=r;}));
  const viewer=gmStepViewer({available:()=>true,load,changed});
  const pending=viewer.recoverRound();
  await viewer.recoverRound();
  await viewer.check();
  expect(load.mock.calls).toEqual([['resolved']]);
  expect(changed).not.toHaveBeenCalled();
  finish();
  await pending;
  await viewer.check();
  expect(changed).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledOnce();
});
