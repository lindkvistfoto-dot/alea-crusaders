import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';
import {cameraAccess} from '../features/map/prometheus/encounter-visibility.js';

const source=file=>readFileSync(new URL('../features/'+file,import.meta.url),'utf8');
const encounter=source('map/adventure-encounter.js'),viewer=source('combat/art-viewer.js');
const combat=source('combat/runtime.js');
const quality=encounter.slice(encounter.indexOf('window.aleaPrometheus.cameraQuality={'),
  encounter.indexOf('let playing,lastRound;'));
const images=combat.slice(combat.indexOf('const combatNpcPortraitRequests='),combat.indexOf('function combatMiniatureVisual('));

function scene(gm=true){
  const env={window:{aleaPrometheus:{},ALEA_SUPABASE_CONFIG:{name:'development'}},
    context:{gm,id:'fight',active:true,presented:true,separateBattle:true,figureMode:'film',
      map:{id:'map',player_visible:true,fully_revealed:true}},cameraAccess,
    presets:{film:{pixi:{}}},cameraBlocked:false,desktop:{matches:true},reduced:()=>false,document:{},
    activeCombat:{id:'fight',map_id:'map',active_actor_id:'a',status:'active',campaign_id:'c',round_number:1},
    combatants:['a','b'].map(id=>({id,status:'active',visible_to_players:true,q:0,r:0})),
    architecture:()=>env.room,room:{},centralCampaignId:'c',combatSelectedTargetId:'b',combatMovementPlan:null,
    supabaseSession:{user:{id:'user'}},combatCanManage:()=>gm};
  runInNewContext(quality,env);
  return env;
}

it('invalidates camera retention for viewer, turn, room, visibility and disabled or moving boards',()=>{
  const env=scene(),camera=env.window.aleaPrometheus.cameraQuality;
  const valid=camera.guard();
  env.combatants=env.combatants.map(c=>({...c}));
  expect(valid()).toBe(true);
  for(const [object,key,value] of [
    [env.supabaseSession.user,'id','other'],[env.context,'gm',false],[env,'centralCampaignId','other'],
    [env.activeCombat,'id','next'],[env.activeCombat,'active_actor_id','b'],[env.activeCombat,'round_number',2],
    [env.activeCombat,'active_responder_id','other'],[env.context,'presented',false],[env.document,'hidden',true],
    [env,'cameraBlocked',true],[env,'room',{}],[env.context.map,'id','other'],[env.desktop,'matches',false],
    [env.combatants[1],'visible_to_players',false],[env.combatants[1],'q',3],[env,'combatSelectedTargetId','a'],
    [env,'combatMovementPlan',{}],[env.activeCombat,'status','paused']
  ]){
    const was=object[key];object[key]=value;
    expect(valid(),key).toBe(false);object[key]=was;
  }
  const player=scene(false),policy=player.window.aleaPrometheus.cameraQuality;
  expect(policy.guard()()).toBe(true);
  player.context.map.fully_revealed=false;
  expect(policy.guard()).toBeUndefined();
  player.context.separateBattle=false;
  expect(policy.guard()).toBeUndefined();
});

function node(){
  return {dataset:{},children:[],closest:()=>null,setAttribute(){},querySelector(){},
    append(item){this.children.push(item)},prepend(item){this.children.unshift(item)},
    get firstElementChild(){return this.children[0]},isEqualNode:()=>true};
}
it('restores the camera feed and gallery choice on equivalent redraws, drops both with a revoked picture',()=>{
  const env=scene(),head=node(),picture=node();
  env.document.createElement=node;
  runInNewContext(viewer,env);
  const api=env.window.aleaCombatArtViewer;
  const original=node();original.dataset.battleId='fight';
  original.querySelector=selector=>selector.endsWith('-head')?head:picture;
  let section=original;
  const body={querySelector:s=>s==='#combatArtViewer'?section:null};
  api.prepare(body);
  const feed=picture.firstElementChild,canvas=node();
  feed.append(canvas);
  function paint(){
    const restore=api.retain(body);
    section={dataset:{battleId:'fight'},closest:()=>null,replaceWith:old=>section=old};
    restore();
  }
  paint();expect(section).toBe(original);expect(feed.children).toContain(canvas);
  section.selectView('gallery');paint();expect(section.dataset.view).toBe('gallery');
  env.room={};paint();expect(section).not.toBe(original);
});

function cache(){
  const env=scene(),frames=[];
  Object.assign(env,{combatBoardViewer:()=>env.supabaseSession.user.id,requestAnimationFrame:f=>frames.push(f),
    combatIconCachedUrl:()=>'',npcPortraitCachedUrl:()=>'',getCombatIconUrl:vi.fn(async()=> 'icon'),
    getNpcPortraitUrl:vi.fn(async()=> 'portrait'),renderCombat:vi.fn()});
  const api=runInNewContext(images+';({combatNpcPortraitSrc,combatNpcIconSrc,combatLoadActorImageSources,combatActorImageRecord})',env);
  return {env,api,frames};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

it('coalesces independent portrait and icon completions into one repaint of the authorised shell',async()=>{
  const {env,api,frames}=cache();
  for(let i=0;i<16;i++){
    api.combatNpcPortraitSrc('actor'+i%8);
    api.combatNpcIconSrc('icon'+i%8);
  }
  await settle();
  expect(env.getNpcPortraitUrl).toHaveBeenCalledTimes(8);
  expect(env.getCombatIconUrl).toHaveBeenCalledTimes(8);
  expect(frames).toHaveLength(1);
  frames.shift()();expect(env.renderCombat).toHaveBeenCalledOnce();
});
it('ignores a previous battle and rechecks the viewer after scheduling a repaint',async()=>{
  const {env,api,frames}=cache();
  api.combatNpcPortraitSrc('actor');await Promise.resolve();env.activeCombat.id='other';
  await settle();expect(frames).toHaveLength(0);
  api.combatNpcPortraitSrc('actor');await settle();expect(frames).toHaveLength(1);
  env.supabaseSession.user.id='someone';
  frames.shift()();expect(env.renderCombat).not.toHaveBeenCalled();
});
it('discards late NPC records on a campaign switch',async()=>{
  const {env,api}=cache();
  const npc={source_type:'npc',source_id:'n'};
  env.combatants=[npc];
  env.dbJson=async()=>[{id:'n',image_path:'old'}];
  const pending=api.combatLoadActorImageSources();
  env.centralCampaignId='another';
  await pending;
  env.centralCampaignId='c';
  expect(api.combatActorImageRecord(npc).portraitPath).toBe('');
  await api.combatLoadActorImageSources();
  expect(api.combatActorImageRecord(npc).portraitPath).toBe('old');
  env.supabaseSession.user.id='another';
  expect(api.combatActorImageRecord(npc).portraitPath).toBe('');
});
