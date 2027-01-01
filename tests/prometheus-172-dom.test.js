import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';

const source=file=>readFileSync(new URL('../features/'+file,import.meta.url),'utf8');
const runtime=source('combat/runtime.js'),encounter=source('map/adventure-encounter.js');
const extract=(file,a,b)=>file.slice(file.indexOf(a),file.indexOf(b,file.indexOf(a)));
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function portraits(){
  const frames=[],cache=new Map(),panel={};
  const actor={id:'a',source_type:'character'},npc={id:'b',name_snapshot:'Vakt',source_type:'monster',
    state:{portrait_image_path:'face',combat_icon_path:'icon'}};
  const slot={querySelector:()=>null,replaceChildren:vi.fn()};
  const svg={isConnected:true,querySelector:()=>({})};
  const body={gaia:{},contains:()=>true,ownerDocument:{createElement:()=>({})},querySelectorAll:()=>[],
    querySelector:key=>key==='#combatActionPanel'?panel:key==='.combat-map-svg'?svg:key.endsWith('.combat-row-portrait')?slot:null};
  const load=async path=>{cache.set(path,'blob:'+path);return cache.get(path);};
  const env={aleaPrometheus:{},ALEA_SUPABASE_CONFIG:{name:'development'},body,CSS:{escape:id=>id},
    $:()=>panel,activeCombat:{id:'fight',round_number:1,phase:'movement',status:'active'},
    centralCampaignId:'campaign',supabaseSession:{user:{id:'viewer'}},combatCanManage:()=>true,
    combatants:[actor,npc],combatActiveActor:()=>actor,combatChosenAction:()=>null,combatActions:[],
    combatSceneSelectionIsPreview:()=>false,combatDiceBusy:false,combatMovementCommitting:false,
    combatantDetailCombatantId:null,combatActionMenuId:null,combatPendingParryOpportunity:()=>false,
    combatPendingAntimagic:()=>false,getNpcPortraitUrl:load,getCombatIconUrl:load,renderCombat:vi.fn(),
    npcPortraitCachedUrl:path=>cache.get(path),combatIconCachedUrl:path=>cache.get(path),
    requestAnimationFrame:cb=>frames.push(cb)};
  const api=runInNewContext(
    extract(runtime,'const combatLocalBoards=','function combatPaintSelection')+
    extract(runtime,'function combatIndicatorActorVisible(','function combatIndicatorNumber(')+
    extract(runtime,'const combatNpcPortraitRequests=','// Read-only full portrait')+
    'combatRememberBoard(body,true);({combatNpcPortraitSrc,combatNpcIconSrc})',env);
  api.combatNpcPortraitSrc('face');api.combatNpcIconSrc('icon');
  return {env,slot,frames,cache,body,svg,npc};
}

it('patches just the roster once, using current authorised cache values for a custom map figure',async()=>{
  const {env,slot,frames,cache}=portraits();
  await settle();
  expect(frames).toHaveLength(1);
  cache.set('face','blob:renewed');
  frames[0]();
  expect(slot.replaceChildren).toHaveBeenCalledExactlyOnceWith({src:'blob:renewed',alt:'Vakt'});
  expect(env.renderCombat).not.toHaveBeenCalled();
});

it('requires a fresh authorised board for classic tokens, attacks, visibility or turn changes',async()=>{
  for(const change of [
    ({svg})=>{svg.querySelector=()=>null;},
    ({body})=>{body.querySelectorAll=()=>[{dataset:{galleryCombatantId:'b'}}];},
    ({npc})=>{npc.visible_to_players=false;},
    ({env})=>{env.activeCombat.round_number++;},
    ({body})=>{body.prometheusMask=()=>{};}
  ]){
    const state=portraits();
    await settle();change(state);state.frames[0]();
    expect(state.slot.replaceChildren).not.toHaveBeenCalled();
    expect(state.env.renderCombat).toHaveBeenCalledOnce();
  }
});

it('drops both image completions on a viewer change',async()=>{
  const {env,slot,frames}=portraits();
  await settle();env.supabaseSession.user.id='other';frames[0]();
  expect(slot.replaceChildren).not.toHaveBeenCalled();
  expect(env.renderCombat).not.toHaveBeenCalled();
});

it('coalesces shared and local art and rejects obsolete art even after the same roster returns',async()=>{
  const local=Promise.resolve(),pending=[],frames=[];
  const env={context:{id:'fight',active:true,loadFigureArt:()=>local},activeCombat:{id:'fight'},
    document:{querySelector:()=>({})},renderCombat:vi.fn(),requestAnimationFrame:f=>frames.push(f),
    rpc:()=>new Promise(resolve=>pending.push(resolve))};
  const refresh=runInNewContext(extract(encounter,'let artRoster,','window.aleaCombatPaperDollMap={')+'refreshArt',env);
  const first=[{id:'a',visible_to_players:true}],next=[{id:'b',visible_to_players:true}];
  refresh(first);pending[0]([{actor_id:'a'}]);await settle();
  expect(frames).toHaveLength(1);frames.shift()();
  refresh(next);refresh(first);refresh(next);
  pending[1]([{actor_id:'b'}]);pending[2]([{actor_id:'a'}]);await settle();
  expect(frames).toHaveLength(0);
  pending[3]([{actor_id:'b'}]);await settle();expect(frames).toHaveLength(1);
  env.context.active=false;frames[0]();
  expect(env.renderCombat).toHaveBeenCalledOnce();
});

it('sizes both dice before taking either measurement and preserves their two landing lanes',()=>{
  const events=[];
  const box={left:0,top:0,bottom:400,right:600,width:600,height:400};
  const plate=i=>({
    host:{style:{setProperty:()=>events.push('size'+i)},getBoundingClientRect:()=>box},
    node:{style:{},toggleAttribute(){},getBoundingClientRect:()=>{events.push('read'+i);return {width:50,height:20};}}
  });
  const landing=[plate(0),plate(1)];
  runInNewContext(extract(runtime,'function combatPositionDiceTag(','function combatShowDiceTag(')+'combatPositionDiceTag()',{
    $:id=>id==='combatDiceLayer'?{style:{setProperty(){}},getBoundingClientRect:()=>box}:null,
    window:{innerWidth:600,innerHeight:400},combatDiceLanding:landing
  });
  expect(events).toEqual(['size0','size1','read0','read1']);
  expect(landing.map(p=>p.node.style.left)).toEqual(['125px','425px']);
});
