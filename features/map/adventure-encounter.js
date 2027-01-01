import {encounterProfile} from './olympus/roster-model.js';
import {measurementButton} from './prometheus/measurement-ui.js';
import {diceTurn} from './turn-dice.js';
import {rollSequence,paintReplay,attackReplay,castAhead} from './combat-replay.js';
import {currentHexLevel,setHexLevel} from './hex-presentation.js';
import {bystridFoundation,isGeneralprov110} from './adventure-battle-setup.js';
import {createRoomSource} from './prometheus/room-source.js';
import {placeTheme} from './prometheus/second-place.js';
import {kitsForActor} from './prometheus/events.js';
import {evalinKit} from './prometheus/evalin-events.js';
import {figureSettings} from './prometheus/settings.js';
import {presets} from './prometheus/quality.js';
import {prometheus} from './prometheus/controller.js';
import {battleOpening} from './prometheus/battle-opening.js';
import {presentRoll} from './prometheus/combat-presentation.js';
import {cameraAccess,fallenFireVisible} from './prometheus/encounter-visibility.js';
import {cinemaFeed} from './prometheus/cinema-feed.js';
import {coinArt} from './prometheus/coin.js';
import {visualHand} from '../combat/weapon-motion-dev.js';
import {createRoundTransition} from './round-transition.js';
import {createMeleeDecision} from './melee-decision.js';
import {combatRollPublisher} from './combat-roll-publisher.js';
import {combatFeedback} from './combat-feedback.js';
import {boardDelivery,artDue,refreshCoverage,playerTurnPreview} from './encounter-delivery.js';
import {gmBattle} from './gm-battle.js';
import {moveSync} from './kandra-move-sync.js';
import {roundTrial,roundBoardReads,roundRecovery} from './kandra-round.js';
import {duelTrial} from './kandra-duel.js';
import {rollBoards,rollTrial,sharedRoll} from './kandra-roll.js';
import {tempoTrial} from './kandra-tempo.js';
import {gmStepViewer,readGmStepBoard,boardChanged,revisionSelect,stepTrial,routeTrial,nearbyEdges,nearbyPreview} from './kandra-step.js';
import {installOpening} from './open-spell.js';
import {rehearsalMeter,rehearsalRoom} from './encounter-rehearsal.js';
import {frameReports,healthMonitor,mergeIndicators} from './encounter-health.js';
import {installPlayerTurns} from './adventure-player-turns.js';
import {frameTrace} from './adventure-direct.js';
import {encounterStream,liveTravel,liveDice} from './adventure-live.js';
import {syncFire} from './salamander-fire.js';
import {elementalRounds,firstTurns,expiring,playDepartures} from './elemental-rounds.js';
import {arrivalMs,trackArrivals} from './salamander-arrival.js';
import {fireGrade,firePose,encounterLights} from './salamander.js';
import {connectEncounterCamera,connectDesktopBattle} from './adventure-encounter-camera.js';
import {adventureTacticalReadability} from './adventure-tactical-readability.js';
import {figureTravel,landFigure} from './living-hex.js';
import {encounterPartyPreflight} from './adventure-encounter-party.js';
import {isGatheredBattle} from './adventure-mode-status.js';
import {initiativeEntries,arrangeInitiative,roundPresentation} from './arcane-initiative.js';
import {initiativeSidebar} from './initiative-sidebar.js';
import {earthRoutes,earthGraph} from './jordvag.js';
import {earthVisuals} from './jordvag-fx.js';
import {adventureCombatTerrain,movementSurface,readMovementSurface} from './adventure-combat-terrain.js';
// Each embedded fight has its own document. Legacy event handlers, selected
// targets and pending dice animations belong to that document for its lifetime.
const clientInfo='alea-adventure-combat';
const headers={'x-client-info':clientInfo};
const scope=v=>'campaign_id=eq.'+v.campaign+'&map_id=eq.'+v.map.id+'&session_id=eq.'+v.session;
const separateFight=row=>row?.position_scope==='battle';
export async function currentEncounter(v){
  const rows=await dbJson('combat_instances?campaign_id=eq.'+v.campaign+'&session_id=eq.'+v.session+
    '&or=(map_id.eq.'+v.map.id+',settings->>position_scope.eq.battle)&settings->>origin=eq.adventure'+
    '&status=in.(active,paused)&select=id,status,map_id,phase,round_number,opening:settings->opening_initiative,position_scope:settings->>position_scope&order=updated_at.desc&limit=1',{headers});
  return rows[0]||null;
}
async function preparedBattleRaster(map,encounter){
  const response=await fetchMapArtwork(()=>fetch(ALEA_SUPABASE_CONFIG.endpoint('/functions/v1/adventure-player-map'),{
    method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+supabaseSession.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({map_id:map.id,encounter_id:encounter}),cache:'no-store'
  }));
  // A stale Edge release would ignore encounter_id and return ordinary fog.
  if(!response.ok||response.headers.get('X-Alea-Projection-Scope')!=='prepared-battle')
    throw Error('Den skyddade stridskartan kunde inte läsas ('+response.status+').');
  return URL.createObjectURL(await response.blob());
}
export async function separateEncounterBoard(v,encounter){
  if(!separateFight(encounter))return null;
  const old=v.separateBoard;
  const encoded=encodeURIComponent(encounter.map_id);
  const fields=v.gm?'id,name,width,height,image_path,player_visible,fully_revealed':'id,name,width,height,player_visible,fully_revealed';
  const [maps,rows]=await Promise.all([
    old?.id===encounter.id&&v.gm?[old.map]:dbJson('campaign_maps?campaign_id=eq.'+v.campaign+'&id=eq.'+encoded+'&select='+fields,{headers}),
    dbJson('combatants?combat_id=eq.'+encounter.id+'&campaign_id=eq.'+v.campaign+
      '&select=source_instance_key,source_type,source_id,side'+(v.gm?'':'&visible_to_players=eq.true'),{headers})
  ]);
  const map=maps.find(m=>m.id===encounter.map_id);
  if(!map||(!v.gm&&(!map.player_visible||!map.fully_revealed)))throw Error('Stridskartan är inte tillgänglig.');
  const url=(old?.id===encounter.id&&old.map.image_url)||(v.gm?await getMapImageUrl(map):await preparedBattleRaster(map,encounter.id));
  if(!url)throw Error('Bild för stridskartan saknas.');
  return {id:encounter.id,map:{...map,image_url:url},rows:rows.map(row=>({id:row.source_instance_key,side:row.side,
    character_id:row.source_type==='character'&&row.side==='heroes'?row.source_id:null,
    npc_character_id:row.source_type==='character'&&row.side!=='heroes'?row.source_id:null}))};
}

export async function readEncounterSources(campaign,figures){
  const read=(table,ids,fields,extra='')=>ids.length?
    dbJson(table+'?campaign_id=eq.'+encodeURIComponent(campaign)+'&id=in.('+ids.map(encodeURIComponent).join(',')+
      ')&select=id,campaign_id,name,'+fields+extra,{headers}).then(rows=>new Map(rows.filter(r=>r.campaign_id===campaign).map(row=>[row.id,row]))):
    Promise.resolve(new Map());
  const ids=(...fields)=>[...new Set(figures.flatMap(row=>fields.map(field=>row[field])).filter(Boolean))];
  const attrs='image_path,combat_icon_path,attributes,weapons,shield,armor,race,gender';
  const [characters,npcs,monsters]=await Promise.all([
    read('characters',ids('character_id','npc_character_id'),'is_npc,owner_id,combat_icon_path,round_background_path,data'),
    read('campaign_npcs',ids('npc_id'),attrs+',spells','&active=eq.true'),
    read('campaign_monsters',ids('monster_id'),attrs,'&active=eq.true'),
  ]);
  return {characters,npcs,monsters};
}
export async function startPreparedEncounter(draft,available=()=>true){
  if(!adventureCanManage())throw Error('Endast SL kan starta striden.');
  const known={character:'characters',npc_character:'characters',npc:'npcs',monster:'monsters'};
  const figures=draft.figures.map(row=>({id:row.id,q:row.q,r:row.r,player_visible:row.player_visible,
    [row.kind+'_id']:row.source_id,scene_actor:row.footprint?{state:{footprint:row.footprint}}:undefined}));
  const [sources,pool]=await Promise.all([readEncounterSources(draft.campaign,figures),window.aleaRoundGallery?.getActivePool?.()||[]]);
  if(!available())return;
  for(const [index,row] of draft.figures.entries()){
    const source=sources[known[row.kind]]?.get(row.source_id);
    if(!source||(known[row.kind]==='characters'&&source.is_npc!==(row.kind==='npc_character')))
      throw Error('Figur '+(index+1)+' (hex '+row.q+', '+row.r+') saknas i kampanjens register. Kontrollera Figurer i SL Control Board.');
    figures[index].name=source.name;
  }
  const actors=encounterActors(figures,sources,pool,draft);
  const smi=Object.fromEntries(actors.filter(combatInitiativeEligible).map(actor=>[actor.id,
    Math.max(0,combatNumber(combatEffectiveAttribute(actor,'SMI'),combatNumber(actor.state?.smi,10)))]));
  return dbJson('rpc/play_prepared_adventure_encounter',{method:'POST',headers,body:JSON.stringify({
    p_campaign:draft.campaign,p_map:draft.map.id,p_session:draft.session,p_revision:draft.revision,p_scene:draft.scene||null,
    p_actors:actors,p_smi:smi
  })});
}

async function startPlaceEncounter(v,available){
  const revision=v.place.revision,rows=v.rows.filter(r=>r.place_participates!==false);
  if(!v.place.ready||!rows.length)throw Error('Öppna kartgrunden och välj deltagare före start.');
  if(!rows.some(r=>r.character_id)){
    const confirmed=await askConfirm('Starta utan rollpersoner?',
      'Ingen rollperson deltar. Vill du starta striden med enbart kartans övriga figurer?',
      'Starta utan rollpersoner');
    if(!confirmed||!available()||v.place?.revision!==revision)return;
  }
  const [sources,pool]=await Promise.all([readEncounterSources(v.campaign,rows),window.aleaRoundGallery?.getActivePool?.()||[]]);
  if(!available()||v.place?.revision!==revision)return;
  const figures=rows.map(f=>({...f,scene_actor:{state:{footprint:f.footprint,side:f.place_side}}}));
  const actors=encounterActors(figures,sources,pool,v);
  const initiative=combatBuildInitiative(actors);
  if(!initiative.order.length)throw Error('Minst en synlig deltagare krävs.');
  return dbJson('rpc/play_place_encounter',{method:'POST',headers,body:JSON.stringify({
    p_map:v.map.id,p_session:v.session,p_revision:revision,p_actors:actors,p_initiative:initiative
  })});
}

export async function startEncounter(v, available=()=>true){
  if(!v.gm)throw Error('Endast SL kan starta striden.');
  if(v.place)return startPlaceEncounter(v,available);
  let sceneId=v.rows.length?null:v.seedScene;
  let previousId;
  if(v.rows.length){
    const previous=await dbJson('combat_instances?'+scope(v)+'&settings->>origin=eq.adventure&status=eq.completed&select=id,settings&order=updated_at.desc&limit=1',{headers});
    sceneId=previous[0]?.settings?.adventure_scene||null;
    previousId=previous[0]?.id;
  }
  if(!v.rows.length&&!sceneId)throw Error('Välj en stridsscen eller placera figurer på kartan.');
  const [runtime,priorActors,pool,liveSources,scenePeople]=await Promise.all([
    sceneId?combatLoadSceneRuntimeData({id:sceneId}):null,
    sceneId&&previousId?dbJson('combatants?combat_id=eq.'+previousId+'&select=source_instance_key,state->scene_actor_id',{headers}):[],
    window.aleaRoundGallery?.getActivePool?.()||[],
    sceneId?null:readEncounterSources(v.campaign,v.rows),
    !v.rows.length&&sceneId?dbJson('characters?campaign_id=eq.'+v.campaign+'&select=id,is_npc'):[]
  ]);
  if(!available())return;
  const sources=runtime?.sources||liveSources;
  const figures=!v.rows.length?runtime.sceneCombatants.filter(row=>row.start_q!=null&&row.start_r!=null).map(row=>({
    id:crypto.randomUUID(),scene_actor:row,name:row.name,q:row.start_q,r:row.start_r,
    [row.source_type==='character' && scenePeople.find(person=>person.id===row.source_id)?.is_npc
      ?'npc_character_id':row.source_type+'_id']:row.source_id,player_visible:row.visible_to_players!==false
  })):v.rows.map(figure=>{
    const old=priorActors.find(actor=>actor.source_instance_key===figure.id);
    return {...figure,scene_actor:old&&runtime?.sceneCombatants.find(row=>row.id===old.scene_actor_id)};
  });
  if(!figures.length)throw Error('Placera stridens figurer på kartan före start.');
  // Seeding moves existing hero figures via a session/character upsert; that
  // deliberately preserves an existing hidden flag. Validate the same visibility
  // here before the seed can relocate anything.
  if(!v.rows.length&&figures.some(figure=>figure.character_id)){
    const people=figures.filter(figure=>figure.character_id).map(figure=>figure.character_id);
    const existing=await dbJson('adventure_map_figures?campaign_id=eq.'+v.campaign+'&session_id=eq.'+v.session+
      '&character_id=in.('+people.join(',')+')&select=character_id,player_visible',{headers});
    if(!available())return;
    const visibility=new Map(existing.map(row=>[row.character_id,row.player_visible]));
    for(const figure of figures)if(visibility.has(figure.character_id))figure.player_visible=visibility.get(figure.character_id);
  }
  const otherMapParty=figures.some(figure=>figure.character_id)?[]:await dbJson(
    'adventure_map_figures?campaign_id=eq.'+v.campaign+'&session_id=eq.'+v.session+
    '&map_id=neq.'+v.map.id+'&character_id=not.is.null&select=id&limit=1',{headers});
  if(!available())return;
  const check=encounterPartyPreflight(figures,{grid:v.grid,areas:campaignMapAreas,otherMapParty});
  if(check==='confirm-no-party'){
    const confirmed=await askConfirm('Starta utan rollpersoner?',
      'Ingen rollperson är utplacerad för den här striden. Spelarna får inga rollpersonsfigurer i striden.',
      'Starta utan rollpersoner');
    if(!confirmed||!available())return;
  }
  const actors=encounterActors(figures,sources,pool,v);
  const initiative=combatBuildInitiative(actors);
  if(!initiative.order.length)throw Error('Minst en synlig kombattant behövs för initiativ.');
  return dbJson('rpc/start_adventure_encounter',{method:'POST',headers,body:JSON.stringify({
    p_map:v.map.id,p_session:v.session,p_scene:sceneId,p_actors:actors,p_initiative:initiative
  })});
}

function encounterActors(figures,sources,pool,scope){
  return figures.map((figure,index)=>{
    const type=figure.monster_id?'monster':figure.npc_id?'npc':'character';
    const source=figure.monster_id||figure.npc_id||figure.character_id||figure.npc_character_id;
    const identity={source_type:type,source_id:source,state:figure.scene_actor?.state||{}};
    const stats=encounterProfile(scope,figure,combatSourceStats(identity,sources));
    const art=stats.round_background_path||!pool?.length?null:pool[Math.floor(Math.random()*pool.length)];
    const sourceState=identity.state;
    return {...identity,id:crypto.randomUUID(),figure_id:figure.id,scene_actor_id:figure.scene_actor?.id,name_snapshot:stats.name_snapshot||figure.name,
      q:figure.q,r:figure.r,status:'active',visible_to_players:figure.player_visible,
      side:sourceState.side||(figure.monster_id?'enemies':figure.character_id?'heroes':'neutral'),sort_order:index,
      current_kp:stats.current_kp,max_kp:stats.max_kp,current_psy:stats.current_psy,max_psy:stats.max_psy,
      movement_max:stats.movement_max,movement_remaining:stats.movement_max,
      flying:stats.flying,controller_user_id:stats.controller_user_id,
      state:{...sourceState,smi:stats.smi,sty:stats.sty,attributes:stats.attributes,attack_profile:stats.attack_profile,
        scene_actor_id:figure.scene_actor?.id,scene_combatant_id:figure.scene_actor?.id,scene_start_q:figure.q,scene_start_r:figure.r,
        race_name:stats.race_name,gender:stats.gender,portrait_image_path:stats.portrait_image_path,combat_icon_path:stats.combat_icon_path,
        round_background_source:stats.round_background_path?'character':'library',round_background_focus:stats.round_background_focus,
        round_background_path:stats.round_background_path||art?.image_path||'assets/combat/round-hero-battle-pilot.avif',
        round_background_id:art?.id||null,footprint:{shape:combatFootprintShape({name:figure.name,state:sourceState}),facing:combatFootprintFacing({state:sourceState})}}};
  });
}

let mounted;
// In the host only, scope optional reads to a verified, visible DEV encounter.
// Report, pause, failure and account changes immediately restore normal polling.
if(window.parent===window&&window.ALEA_SUPABASE_CONFIG?.name==='development'){
  window.aleaCombatForeground=()=>{
    const entry=mounted;
    return !!(entry?.backgroundOwner&&entry.backgroundOwner===supabaseSession?.user?.id&&
      entry.view.campaign===centralCampaignId&&entry.view.session===entry.session&&
      entry.view.ready&&entry.view.encounter===entry.id&&!entry.paused&&!entry.report&&!entry.finishing&&
      entry.frame.isConnected&&!entry.frame.hidden&&!entry.frame.inert&&
      document.getElementById('mapPage')?.classList.contains('hidden')===false);
  };
}
const work=document.querySelector('#mapPage .mapworkarea');
const viewport=document.getElementById('mapViewport');
const figureToolbar=window.ALEA_SUPABASE_CONFIG?.name==='development'&&
  window.parent===window&&document.querySelector('#mapPage .adventure-camera-tools');
// A paused encounter retains its iframe for the current turn and camera.
// The figure menu also exists during exploration, when there is no visible duel.
let exploration;
function presentedEngine(){
  if(exploration)return exploration;
  const entry=mounted;
  if(!entry||entry.paused||entry.report||entry.frame.hidden||entry.frame.inert||
     !entry.view.ready||entry.view.session!==entry.session||entry.view.encounter!==entry.id)return;
  return entry.frame.contentWindow?.aleaPrometheus;
}
export const figureMenu=figureToolbar?figureSettings(figureToolbar,mode=>{
  exploration?.configure();
  const frame=mounted?.frame.contentWindow;
  if(frame?.aleaPrometheus)frame.aleaPrometheus.configure(mode);
  else if(frame)setHexLevel(frame.document.documentElement,currentHexLevel(document.documentElement));
},presentedEngine):null;
const feedback=document.createElement('div');
feedback.className='adventure-transition';
feedback.setAttribute('role','status');
viewport.after(feedback);
let feedbackTimer,feedbackLabel;
export function transitionMessage(message,retry){
  if(message && !retry && message===feedbackLabel)return;
  feedbackLabel=message;
  clearTimeout(feedbackTimer);
  feedback.replaceChildren();
  if(!message)return;
  const show=()=>{
    feedback.textContent=message;
    if(retry){
      const button=document.createElement('button');
      button.type='button';button.className='btn';button.textContent='Försök igen';
      button.onclick=retry;feedback.append(' ',button);
    }
  };
  if(retry)show();else feedbackTimer=setTimeout(show,160);
}
function conceal(entry){
  figureMenu?.endMeasurement();
  figureMenu?.undock();
  figureMenu?.present?.(null);
  entry.clearGround?.();
  if(!entry.view.separateBoard)window.aleaKartakademin?.setFire?.(entry.view.map.id,true,null);
  entry.frame.hidden=true;entry.frame.inert=true;
  entry.view.olympusSync?.();
  work.classList.remove('encounter-active','encounter-on-separate-map','encounter-report');
  work.style.removeProperty('--encounter-height');
}
function dispose(){
  if(!mounted)return;
  clearTimeout(mounted.timeout);
  if(mounted.confirming)closeAppConfirm(false);
  conceal(mounted);mounted.frame.remove();mounted=null;figureMenu?.fallback(null);
  figureMenu?.resetRotation?.();
  transitionMessage();
}
function reveal(entry){
  if(mounted!==entry||entry.paused||entry.report||!entry.view.ready||
     entry.view.encounter!==entry.id||entry.view.session!==entry.session)return;
  if(!entry.view.separateBoard)window.aleaKartakademin?.setFire?.(entry.view.map.id,true,entry.fire||[]);
  entry.frame.hidden=false;entry.frame.inert=false;
  work.classList.add('encounter-active');
  work.classList.toggle('encounter-on-separate-map',Boolean(entry.view.separateBoard));
  if(entry.view.separateBoard&&figureMenu&&entry.frame.contentWindow?.aleaPrometheus){
    figureMenu.dock(entry.frame.contentDocument.getElementById('combatBody'));
  }
  if(figureMenu&&entry.frame.contentWindow?.aleaPrometheus)
    figureMenu.present?.(()=>entry.frame.contentWindow?.combatMapResetView?.());
  entry.layout?.();
  entry.view.olympusSync?.();
  // The initial board read ran while the iframe was inert. Bind its current
  // tokens now without confirming or replaying an attack a second time.
  presentedEngine()?.redraw?.();
  transitionMessage();
  entry.presentOpening?.();
}
function loadPanels(entry,operation){
  const revision=++entry.revision;
  const current=()=>mounted===entry&&entry.revision===revision;
  entry.failed=false;
  function failed(){
    if(!current())return;
    ++entry.revision;
    clearTimeout(entry.timeout);
    entry.failed=true;
    entry.suspend?.();
    conceal(entry);
    transitionMessage('Stridspanelerna kunde inte laddas.',()=>{
      if(mounted!==entry||!entry.failed)return;
      dispose();displayEncounter(entry.view);
    });
  }
  clearTimeout(entry.timeout);
  entry.timeout=setTimeout(failed,45000);
  const pending=operation?Promise.resolve().then(()=>current()&&operation()):entry.started;
  pending.then(async()=>{
    if(!current())return;
    if(!entry.view.separateBoard)await document.getElementById('mapImage').decode();
    if(!current())return;
    clearTimeout(entry.timeout);
    reveal(entry);
  }).catch(failed);
}
export function displayEncounter(view){
  exploration=view?.encounter?undefined:view?.roomDisplay;
  if(view?.encounter)view.roomDisplay?.stop();
  if(mounted?.view===view && view?.gm && mounted.session===view.session &&
    (mounted.report || (view.ready && mounted.finishing)))return;
  const id=view?.encounter||view?.pausedEncounter;
  if(mounted && (mounted.view!==view || mounted.id!==id || !view?.ready || mounted.session!==view.session))dispose();
  if(!view?.ready || !id)return;
  if(!view.encounter){
    if(mounted && !mounted.paused){
      mounted.paused=true;++mounted.revision;
      clearTimeout(mounted.timeout);mounted.suspend?.();conceal(mounted);transitionMessage();
    }
    return;
  }
  if(mounted){
    if(!view.gm && mounted.areas!==campaignMapAreas){
      mounted.areas=campaignMapAreas;mounted.mask?.();
    }
    if(mounted.paused){
      mounted.paused=false;
      transitionMessage('Återupptar striden …');
      if(mounted.resume)loadPanels(mounted,mounted.resume);
      else {dispose();displayEncounter(view);}
    }
    return;
  }
  mountEncounter(view,id);
}
function mountEncounter(view,id,paused=false){
  const frame=document.createElement('iframe');
  frame.className='adventure-encounter-frame';frame.hidden=true;frame.inert=true;
  frame.title='Strid på '+(view.separateBoard?.map.name||view.map.name);
  const entry=mounted={view,id,frame,session:view.session,revision:0,paused,finishingPaused:paused};
  let ready,fail;
  entry.started=new Promise((resolve,reject)=>{ready=resolve;fail=reject;});
  entry.ready=ready;entry.fail=fail;
  if(!paused){
    transitionMessage(view.transitionLabel||'Laddar striden …');
    loadPanels(entry);
  }
  frame.addEventListener('error',fail,{once:true});
  frame.src='?view=adventure-encounter';work.append(frame);
  return entry;
}
export async function finishPausedEncounter(view){
  const id=view?.pausedEncounter;
  if(!view?.gm||!id)throw Error('Den pausade striden saknas.');
  const entry=mounted?.view===view&&mounted.id===id?mounted:mountEncounter(view,id,true);
  if(entry.finishPending)return;
  entry.finishingPaused=true;entry.finishPending=true;
  let timeout;
  try{
    await Promise.race([entry.started,new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(Error('Striden kunde inte läsas i tid.')),45000);
    })]);
    if(mounted!==entry || view.pausedEncounter!==id)return;
    const finish=entry.frame.contentWindow?.aleaReturnToExploration;
    if(!finish)throw Error('Striden kunde inte öppnas för avslut.');
    await finish();
  }finally{
    clearTimeout(timeout);
    entry.finishingPaused=false;entry.finishPending=false;
    if(mounted===entry&&entry.paused&&!entry.report)dispose();
  }
}
window.addEventListener?.('alea-map-doors-changed',event=>{
  if(!mounted||mounted.paused)return;
  const map=mounted.view.separateBoard?.map||mounted.view.map;
  if(map?.id===event.detail)void mounted.frame.contentWindow?.aleaOpenSpell?.refreshDoors();
});
export function syncEncounterCamera(){mounted?.applyCamera?.();}
export function olympusBattle(view){
  if(!view?.gm||mounted?.view!==view)return null;
  return mounted.olympusBattle?.()??null;
}
// The child can only attach to the frame created for this map and session.
window.aleaAdventureEncounterContext=child=>{
  if(!mounted || mounted.frame.contentWindow!==child)return null;
  const entry=mounted,{view,id,frame}=entry;
  const battleRows=()=>view.separateBoard?.rows||view.rows;
  const battleMap=()=>view.separateBoard?.map||view.map;
  return {id,viewport,observeEncounter:view.observeEncounter,reportOpening:view.reportOpening,
    menuObject(point){
      if(mounted===entry&&!view.separateBoard&&!entry.paused&&view.encounter===id)
        return view.objects?.menuObject(point);
    },
    get separateBattle(){return Boolean(view.separateBoard);},
    get gaia(){return bystridFoundation(battleMap(),view.campaign,window.ALEA_SUPABASE_CONFIG?.url);},
    get cameraMaxDefault(){return isGeneralprov110(view.campaign,battleMap()?.id);},
    get mapEnvironment(){return view.separateBoard?undefined:view.config?.environment;},
    acquireRoom:view.separateBoard?undefined:view.roomDisplay?.acquire,
    sharedRoom:(sections,grid)=>!view.separateBoard&&view.roomDisplay?.room(sections,grid),
    fire(lights){
      if(mounted!==entry||view.separateBoard)return;
      entry.fire=lights;
      if(!frame.hidden)window.aleaKartakademin?.setFire?.(view.map.id,true,lights);
    },
    get presented(){return !frame.hidden&&!frame.inert;},
    async confirm(...args){
      const available=()=>mounted===entry &&
        (view.encounter===id || (view.gm&&entry.finishingPaused&&view.pausedEncounter===id));
      if(!available())return false;
      entry.confirming=true;
      try{return await askConfirm(...args) && available();}
      finally{entry.confirming=false;}
    },
    finishReason(body,suggested){
      return combatAskFinishReason(body,suggested,(...args)=>this.confirm(...args));
    },
    enemyOutcome(){
      return combatAskEnemyOutcome((...args)=>this.confirm(...args));
    },
    get active(){return mounted===entry && !entry.failed && view.session===entry.session && view.encounter===id;},
    get finishingPaused(){return entry.finishingPaused&&view.gm&&view.pausedEncounter===id;},
    loadFigureArt(){
      // The parent owns the renderer. A separate battle can have no exploration tokens.
      return view.artReady ??= window.aleaCombatPaperDollMap.loadMapTokens();
    },
    bootstrap:userId=>adventureEncounterBootstrap({...view,rows:battleRows()},userId),
    pickRoom(x,y){
      const point=new DOMPoint(x,y);
      const shapes=[...document.querySelectorAll('#mapOverlay .map-zone')];
      const room=shapes.reverse().find(shape=>shape.isPointInFill(point));
      if(room)void openMapLocationInfoByArea(room.dataset.areaId);
    },
    playerAreas:()=>campaignMapAreas.filter(area=>area.status==='explored'),get grid(){return view.grid;},camera:view.separateBoard?null:adventureCameraFrame,
    center:()=>resetMapView(),pan(dx,dy){mapView.fitted=false;mapView.x+=dx;mapView.y+=dy;applyMapTransform();},
    zoom(factor,x,y){const rect=frame.getBoundingClientRect();mapZoomAt(factor,x+rect.left,y+rect.top);},
    select(id){if(view.rows.some(row=>row.id===id))view.selectFigure(id);},
    isPlayerFigure(instanceId,characterId){
      return Boolean(characterId && battleRows().some(row=>row.id===instanceId&&row.character_id===characterId));
    },
    height(height){if(mounted===entry && !frame.hidden)work.style.setProperty('--encounter-height',height+'px');},
    attach(api){Object.assign(entry,api);},ready:entry.ready,fail:entry.fail,
    olympusActive(user){
      return this.active&&this.presented&&frame.isConnected&&view.ready&&view.gm&&
        !entry.paused&&!entry.report&&!entry.finishing&&view.campaign===centralCampaignId&&
        user===supabaseSession?.user?.id&&adventureCanManage();
    },
    olympusSync(){if(mounted===entry)view.olympusSync?.();},
    livingHex:window.ALEA_SUPABASE_CONFIG?.name==='development',
    get hexLevel(){return currentHexLevel(document.documentElement);},
    get actorHexes(){return view.hex?.prefs?.actors;},
    get figureMode(){return figureMenu?.mode;},
    get figureCamera(){return figureMenu?.camera;},
    get desktopMenu(){return figureMenu;},
    get figurePitch(){return figureMenu?.pitch;},
    get figureYaw(){return figureMenu?.yaw;},
    get filmScale(){return figureMenu?.filmScale;},
    get timeOfDay(){
      return typeof campaignDayState!=='undefined'&&campaignDayState?.campaign_id===view.campaign?
        campaignDayState?.time_of_day:undefined;
    },
    hexQuality(level){if(mounted===entry)setHexLevel(document.documentElement,level);},
    figureFallback(reason){if(mounted===entry)figureMenu?.fallback(reason);},
    get glow(){return view.hex?.prefs?.glow;},
    get motion(){return view.hex?.prefs?.motion;},drawFigure(combatant,width){
    const row=battleRows().find(row=>row.id===combatant.source_instance_key);
    if(!row)return '';
    return window.aleaCombatPaperDollMap.renderAdventureToken({...combatant,
      side:row.side||(row.character_id?'heroes':row.monster_id?'enemies':'neutral'),
      race:row.race||combatant.state?.race_name,gender:row.gender||combatant.state?.gender},width);
  },get map(){return battleMap();},gm:view.gm,scope:scope({...view,map:battleMap()}),visibleFigures:()=>battleRows().map(f=>f.id),
    finishing(value){if(mounted===entry)entry.finishing=value;},
    holdReport(){
      if(mounted!==entry || !view.ready || !view.gm)return false;
      figureMenu?.endMeasurement();
      figureMenu?.undock();
      figureMenu?.present?.(null);
      entry.clearGround?.();
      entry.report=true;
      view.olympusSync?.();
      entry.frame.hidden=false;entry.frame.inert=false;
      entry.frame.title='Sammanfattning av avslutad strid';
      work.classList.add('encounter-active','encounter-on-separate-map','encounter-report');
      transitionMessage();
      entry.layout?.();
      work.scrollIntoView({block:'start'});
      return true;
    },
    closeReport(){
      if(mounted!==entry || !entry.report)return;
      dispose();
      void window.aleaAdventureFigures.refresh();
    },
    refresh:()=>window.aleaAdventureFigures.refresh()};
};

let attachedEncounter;
export async function enterEmbeddedEncounter(){
  if(window.parent===window)return;
  const context=window.parent.aleaAdventureEncounterContext?.(window);
  if(!context||attachedEncounter===context.id)return;
  attachedEncounter=context.id;
  const art=window.aleaCombatPaperDollMap;
  let committedRoute,summonPoses=new Map(),summonPoseRequest;
  let separateLighting,fire=[];
  const separateRoom=createRoomSource();
  function architecture(){
    if(!context.active)return;
    const sections=typeof combatAreaEffects==='undefined'?[]:combatAreaEffects.filter(row=>
      row.parameters?.shape==='stenvagg'&&combatAreaActive(row));
    const grid=sections.length?combatRuntimeGeometry():undefined;
    if(!context.separateBattle)return context.sharedRoom?.(sections,grid);
    return separateRoom({map:context.map,gaia:context.gaia,gm:context.gm,separate:true,sections,grid,
      config:separateLighting?.roomConfig?.(),lamps:separateLighting?.roomLights?.(),openings:window.aleaOpenSpell?.roomOpenings?.()});
  }
  let arrivals=trackArrivals();
  window.aleaEncounterFire=body=>{
    const visible=context.active?fire:[];
    const cues=arrivals(combatants,visible,performance.now(),
      context.active&&activeCombat?.status==='active'&&context.motion!==0&&!document.hidden);
    syncFire(body,visible,context.motion,cues);
    for(const [id,cue] of cues)window.aleaPrometheus?.flame(id,6,cue.start,arrivalMs);
  };
  window.aleaEncounterLights=(rows,width)=>{
    if(!context.active)return;
    const lights=encounterLights(rows,width,summonPoses,context.gm,activeCombat?.round_number);
    fire=lights;
    if(context.separateBattle){
      if(!separateLighting){
        separateLighting=window.aleaKartakademin?.battleLighting(context.map,context.gm);
        separateLighting?.setPassages(window.aleaAdventureCombatTerrain?.passages||[]);
      }
      separateLighting?.(lights);
    }else context.fire?.(lights);
  };
  let artRoster,sharedArt=new Map(),retryArtAt=0,localArt,artFrame,artRevision=0;
  function repaintArt(){
    if(artFrame!=null||!context.active)return;
    artFrame=requestAnimationFrame(()=>{
      artFrame=undefined;
      if(context.active&&activeCombat?.id===context.id&&document.querySelector('.combat-map-svg'))renderCombat();
    });
  }
  function refreshArt(rows){
    if(!context.loadFigureArt)return;
    const ids=rows.filter(a=>a.visible_to_players&&!a.state?.in_reserve&&a.status!=='removed')
      .map(a=>a.id).sort().join(',');
    if(ids===artRoster||Date.now()<retryArtAt)return;
    const revision=++artRevision,cleared=sharedArt.size>0;
    artRoster=ids;
    sharedArt.clear();
    // The parent normally returns the same settled promise for every
    // roster. A summon must not repaint the previous board just for that.
    const next=context.loadFigureArt();
    if(localArt!==next){
      localArt=next;
      void next.then(()=>{if(localArt===next)repaintArt();}).catch(()=>{});
    }
    void rpc('read_adventure_figure_art',{p_encounter:context.id}).then(result=>{
      if(revision!==artRevision)return;
      sharedArt=new Map(result.map(row=>[row.actor_id,row]));
      if(cleared||sharedArt.size)repaintArt();
    }).catch(()=>{if(revision===artRevision){artRoster=undefined;retryArtAt=Date.now()+15000;}});
  }
  window.aleaCombatPaperDollMap={...art,render(classic,actor,cell,grid){
    if(actor.status==='dead')return classic;
    if(sharedArt.has(actor.id))actor={...actor,encounterArt:sharedArt.get(actor.id)};
    const w=grid.xPitch*(actor.state?.footprint?.shape==='triangle3'?Math.sqrt(3):1);
    let figure;
    try {
      const pose=summonPoses.get(String(actor.id));
      figure=(pose && firePose(art?.renderEncounterSummon,pose,
        actor.state?.summon_template_key==='eldsalamander_frammanad'?grid.xPitch:w,
        fireGrade(actor.state?.summon_template_key,actor.state?.effect_grade))) ||
        (context.drawFigure?context.drawFigure(actor,w):art?.renderAdventureToken?.(actor,w));
      if(!pose&&actor.source_type==='npc'&&String(actor.source_instance_key||'').startsWith('summon:')&&
        (!figure||figure.includes('adventure-initials')))return classic;
    }
    catch {return classic;}
    if(!figure)return classic;
    return '<g transform="translate('+cell.x+' '+cell.y+')"><rect x="'+(-.47*w)+'" y="'+(-.85*w)+'" width="'+(.94*w)+'" height="'+w+'" fill="transparent"/><g data-face="">'+figure+'</g></g>';
  }};
  window.combatAnimateCommittedMovement=()=>{
    const move=combatMovementAnimation;
    if(!move)return;
    const grid=combatRuntimeGeometry();
    const token=document.querySelector('[data-token-id="'+CSS.escape(move.combatantId)+'"]');
    if(!grid||!token)return;
    combatMovementAnimation=null;
    const route=committedRoute?.id===move.combatantId?committedRoute.path:[];
    committedRoute=null;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const end=route.findIndex(c=>c.q===move.toQ && c.r===move.toR);
    const cells=[{q:move.fromQ,r:move.fromR},...(end<0?[{q:move.toQ,r:move.toR}]:route.slice(0,end+1))];
    if(responsive&&context.gm){
      if(context.active&&context.presented&&activeCombat?.id===context.id&&combatCanManage()&&!document.hidden)
        travel.replay(move.combatantId,cells.map(c=>[c.q,c.r]));
      return;
    }
    const points=cells.map(c=>[grid.xPitch*(c.q-move.toQ+(c.r-move.toR)/2),grid.rowPitch*(c.r-move.toR)]);
    const {keyframes,duration}=figureTravel(points,context.motion);
    const release=window.aleaPrometheus?.travel(move.combatantId,performance.now(),duration,points,token);
    token.animate(keyframes,{duration,easing:'linear'}).finished.then(()=>{
      release?.();landFigure(token.querySelector('[data-face]'));
    },()=>release?.());
  };
  const original=dbJson;
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sidebar=initiativeSidebar();
  const holdSidebar=window.ALEA_SUPABASE_CONFIG?.name==='development';
  const refreshSidebar=round=>requestAnimationFrame(()=>{
    if(holdSidebar&&context.active&&context.presented&&activeCombat?.id===context.id&&
       Number(activeCombat.round_number)===round)combatRefreshInitiativeSidebar();
  });
  const opening=battleOpening(()=>context.active&&context.presented&&!document.hidden&&
    !combatMovementPlan&&window.aleaPrometheus?.cameraQuality?.enabled);
  const initiativeView=roundPresentation(reduced,refreshSidebar,opening);
  const serverStep=stepTrial(context.id);
  const shortRoutes=routeTrial(context.id);
  if(shortRoutes)window.aleaRouteFrame=true;
  const tempo=tempoTrial(context.id,shortRoutes);
  const serverRolls=rollTrial(context.id,tempo);
  const duel=duelTrial(context.id,serverRolls);
  const rounds=roundTrial(context.id,duel);
  const fastSignals=window.ALEA_SUPABASE_CONFIG?.name==='development'&&
    (context.testFastSignals===true||window.aleaKandraActive?.()===true);
  // The combined RPC is restricted to the isolated trial. Ordinary DEV
  // encounters can overlap the existing viewer-filtered reads instead.
  const responsive=window.ALEA_SUPABASE_CONFIG?.name==='development'&&!fastSignals&&!serverStep;
  const cinema=responsive?cinemaFeed():null;
  const rehearsal=responsive?rehearsalMeter():null;
  const room116=rehearsal&&context.gm?rehearsalRoom():null;
  const travel=liveTravel({reduced,motion:()=>context.motion,alignToCue:serverStep,steady:responsive,
    recoverArrival:responsive&&!context.gm,onStart:rehearsal?.move,
    visualModel:id=>window.aleaPrometheus?.travelModel?.(id),
    onTravel:responsive?(...args)=>window.aleaPrometheus?.travel(...args):null});
  if(context.livingHex)setHexLevel(document.documentElement,context.hexLevel);
  if(responsive){
    document.addEventListener?.('visibilitychange',()=>{if(document.hidden)travel.finish();});
    let cameraBlocked=false;
    window.aleaPrometheus=prometheus({rehearsal,
      mode:context.figureMode,onHexQuality:level=>{
        setHexLevel(document.documentElement,level);context.hexQuality?.(level);
      },onFallback:reason=>{
        travel.finish();
        cameraBlocked=!!reason;
        if(cameraBlocked)opening.finish();
        document.getElementById('combatArtViewer')?.refreshCameraQuality?.();
        context.figureFallback?.(reason);
      },
      // A GM refresh is always scoped to this frame's one encounter,
      // including legacy requests with no explicit combat ID.
      canRefresh:s=>context.gm&&context.active&&context.presented&&!combatMovementPlan&&combatCanManage()&&
        context.id===s.fight.id&&centralCampaignId===s.fight.campaign_id&&
        s.viewer===supabaseSession?.user?.id+'/true'&&context.motion!==0&&!reduced()&&
        window.ALEA_SUPABASE_CONFIG?.name==='development'&&
        (!activeCombat||activeCombat.id===context.id&&activeCombat.status==='active'&&
          activeCombat.campaign_id===centralCampaignId&&(combatants===s.actors||combatants.length===0)),
      view(){
        const user=supabaseSession?.user?.id;
        if(!context.active||!user||activeCombat?.id!==context.id||activeCombat.status!=='active'||
           activeCombat.campaign_id!==centralCampaignId||window.ALEA_SUPABASE_CONFIG?.name!=='development')return null;
        const presented=context.presented&&!document.hidden&&context.motion!==0&&!reduced();
        return {room:architecture,roomRadius:combatRuntimeGeometry()?.size,acquireRoom:context.acquireRoom,
          scenery:context.desktopMenu?.scenery,
          opening:opening.active?opening:null,
          travelFrame(now,ready,fps){travel.frame(now,ready,this.fight.active_actor_id,fps);},
          finishTravel:travel.finish,
          camera:context.figureCamera,yaw:context.figureYaw,pitch:context.figurePitch,filmScale:context.filmScale,timeOfDay:context.timeOfDay,focus:combatSelectedTargetId,fight:activeCombat,actors:combatants,actions:combatActions,viewer:user+'/'+Boolean(context.gm),
          get cinema(){
            return cinema.read(this,context.gm?window.aleaCombatFeedback?.current?.camera:window.aleaPlayerTurns?.camera);
          },
          get cameraTheme(){
            const environment=context.separateBattle?separateLighting?.roomConfig?.()?.environment:context.mapEnvironment;
            return placeTheme(context.map,environment,context.gm,context.separateBattle);
          },
          figureInput(){
            if(!context.active||!context.presented||document.hidden||activeCombat?.id!==context.id||
               activeCombat?.status!=='active'||combatMovementPlan||combatMovementDrag||combatMovementCommitting||
               combatHexTriggerPlacement||combatAreaPlacementActive||combatGmPlacementId||
               globalThis.aleaCombatFeedback?.locked||globalThis.aleaPlayerTurns?.deciding||
               combatBattlefieldBrushKey||combatBattlefieldObjectPlacementKey)return false;
            const action=combatChosenAction(combatActiveActor());
            return !(action?.status==='planned'&&action.source_data?.magic_binding?.kind==='area');
          },
          // A separate canvas cannot inherit the tactical SVG's discovery clip.
          cameraVisible(p){
            return cameraAccess(context,activeCombat,combatants,p);
          },
          evalinKit:c=>evalinKit(combatAttackProfile(c),combatAvailableWeapons(c),combatWeaponKey),
          visibleFire:id=>fire.some(light=>light.id==='summon:'+id),
          visibleFallenFire:id=>context.active&&activeCombat?.id===context.id&&fallenFireVisible(activeCombat,combatants,id),
          defeatedArt:typeof combatDefeatedArtUrl==='string'?combatDefeatedArtUrl:null,
          defeatedImage:typeof combatDefeatedImage!=='undefined'?combatDefeatedImage:null,
          glow:context.glow,root:document.getElementById('combatBody'),motion:context.motion!==0&&!reduced(),
          enabled:presented&&!combatMovementPlan,planning:presented&&!!combatMovementPlan,
          suspended:context.presented&&document.hidden};
      },
      kitsFor:actor=>kitsForActor(actor,combatAttackProfile,combatFootprintCells,visualHand,combatWeaponKey)
    });
    // The encounter iframe can still be hidden during the first board read.
    // Its host knows the layout even then, including with reduced motion.
    const desktop=window.parent.matchMedia?.('(min-width:800px)')||matchMedia('(min-width:800px)');
    Object.defineProperty(window.aleaPrometheus,'coinArt',{get:()=>desktop.matches?coinArt:null});
    // Per encounter and viewer. Keep manual comparisons through UI redraws.
    window.aleaPrometheus.cameraQuality={
      max:context.cameraMaxDefault===true,
      // Compare only local, viewer-authorised scene state. Never give the
      // gallery access to the room, roster, session or discovery geometry.
      guard(){
        const scope=()=>{
          const viewer=supabaseSession?.user?.id,fight=activeCombat,map=context.map;
          if(!viewer||!this.enabled||!context.active||!context.presented||document.hidden||
             window.ALEA_SUPABASE_CONFIG?.name!=='development'||!map?.id||!centralCampaignId||
             fight?.status!=='active'||fight.id!==context.id||fight.campaign_id!==centralCampaignId||
             fight.map_id!==map.id||!fight.active_actor_id||!!context.gm!==!!combatCanManage()||
             combatMovementPlan||!desktop.matches)return;
          // Discovery-clipped boards must obtain a fresh camera picture.
          if(!context.gm&&(!context.separateBattle||!cameraAccess(context,fight,combatants,{id:fight.active_actor_id})))return;
          const room=architecture();
          if(!room)return;
          const state=[viewer,!!context.gm,centralCampaignId,fight.id,map.id,context.separateBattle,room,
            context.figureMode,context.timeOfDay,fight.round_number,fight.active_actor_id,
            fight.active_responder_id,combatSelectedTargetId,map.player_visible,map.fully_revealed];
          for(const row of combatants)state.push(row.id,row.source_type,row.source_id,row.name_snapshot,
            row.visible_to_players,row.status,row.state?.in_reserve,row.q,row.r,row.state?.summon_dismissed,
            row.state?.portrait_image_path,row.state?.combat_icon_path);
          return state;
        };
        const before=scope();
        if(before)return ()=>{
          const after=scope();
          return after?.length===before.length&&after.every((value,i)=>value===before[i]);
        };
      },
      get enabled(){return !cameraBlocked&&!!presets[context.figureMode]?.pixi&&context.motion!==0&&!reduced();}
    };
    let playing,lastRound;
    window.aleaElementals={
      firstTurns,
      duration(action){
        if(!combatElementalSummonDefinition(action?.source_data?.spell_name))return null;
        return elementalRounds(action);
      },
      depart(round){
        if(lastRound===round)return playing;
        const active=()=>context.active&&context.presented&&activeCombat?.id===context.id&&
          activeCombat.status==='active'&&activeCombat.round_number===round&&!document.hidden&&
          context.motion!==0&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
        if(!active())return;
        const rows=expiring(combatants,round);
        if(!rows.length)return;
        lastRound=round;
        const root=document.getElementById('combatBody');
        // The next snapshot can replace the SVG before the zoom has
        // finished. Ignite every visible departing spirit on this frame.
        const starts=new Map(),start=performance.now();
        for(const row of rows){
          if(row.state.summon_element!=='eld'||!fire.some(light=>light.id==='summon:'+row.id))continue;
          starts.set(row.id,{start,q:row.q,r:row.r});
          window.aleaPrometheus?.flame(row.id,7,start,arrivalMs);
        }
        if(starts.size)syncFire(root,fire,context.motion,starts);
        playing=playDepartures(rows,root,active,row=>starts.has(row.id)).catch(error=>console.warn('Kunde inte visa elementarens avslut',error));
        return playing;
      }
    };
  }
  const feedback=responsive&&context.gm?combatFeedback(()=>{
    if(!context.active||!context.presented||document.hidden||activeCombat?.id!==context.id||
       activeCombat.campaign_id!==centralCampaignId||!combatCanManage())return null;
    return {fight:activeCombat,owner:supabaseSession?.user?.id,actions:combatActions,
      panel:document.getElementById('combatActionPanel')};
  },{independentDice:true,afterAttack:(...args)=>battle?.afterAttack(...args),
    timing:(kind,ms)=>monitor.timing(kind,ms)}):null;
  if(feedback)window.aleaCombatFeedback=feedback;
  if(duel)window.aleaDuelFrame=true;
  if(tempo)window.aleaTempoFrame=true;
  let confirmedRevision=0,lastMotion=0;
  // The host already owns the campaign map and gathering subscriptions.
  if(serverStep)window.aleaStepFrame=true;
  // A passage never sends a shared track. Only the player who submitted
  // this path can replay it, once, after the server confirms the endpoint.
  let pendingEarth=null;
  function rememberEarth(actor,path){
    const proposal={id:actor.id,cue:actor.state?.jordvag?.cue,round:activeCombat.round_number,
      cells:[[actor.q,actor.r],...path]};
    pendingEarth=proposal;
    return ()=>{if(pendingEarth===proposal)pendingEarth=null;};
  }
  // Both DEV roles replay resolved combat faces. The fallback DiceBox
  // initializes itself on demand, never on every resize or board redraw.
  if(responsive)window.aleaRecordedDiceViewer=true;
  let stopAttacks,director,endPlayerMeter;
  if(responsive&&!context.gm&&window.aleaPrometheus){
    const controls=document.createElement('div');
    controls.style.cssText='position:fixed;right:12px;bottom:48px;z-index:1190';
    document.getElementById('combatPage').append(controls);
    endPlayerMeter=measurementButton(controls,()=>window.aleaPrometheus);
    const notice=document.createElement('small');
    notice.style.cssText='display:block;color:#ffedc5;background:#18150f;padding:2px 6px';
    notice.textContent='DEV · Mätvärden till SL';
    notice.title='Bildflyt, avbrott, svarstider och antal visade händelser delas automatiskt under striden.';
    controls.append(notice);
  }
  if(responsive&&!reduced())void import('../../src/features/dice/initiative/scene.js')
    .then(scene=>scene.prepareReplay()).catch(()=>{});
  const display=liveDice(document.getElementById('combatDiceLayer'),reduced,
    cinema?(event,card)=>{
      if(event)opening.interrupt();
      if(event?.data.stage==='result'&&Number.isFinite(event.queuedAt))
        window.aleaPrometheus?.measurement?.stage?.('diceDisplay',event.queuedAt);
      event?.onPresent?.(card,event.queuedPresentation);
      if(event&&!event.local&&event.data.stage==='result'){
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          if(card?.isConnected&&card.getClientRects().length&&context.presented&&!document.hidden)rehearsal.roll();
        }));
      }
      if(event?.local)return;
      cinema.shared(event,activeCombat,combatActions);
      if(event)presentRoll(window.aleaPrometheus,event.data.kind,event.data.stage,card);
    }:null,responsive?paintReplay:null);
  let roster=new Map(),stream,refreshTimer,readyForLive=false;
  const dice=responsive&&!context.gm?rollSequence(display,()=>roster,
    ()=>context.active&&context.presented&&readyForLive&&!document.hidden,
    ()=>performance.now(),event=>reduced()?0:640):display;
  const rollRoster=()=>context.gm?new Map(combatants.filter(a=>a.visible_to_players&&!a.state?.in_reserve&&
    a.status!=='removed').map(a=>[a.id,a])):roster;
  const presentation=serverRolls?sharedRoll({reduced,roster:rollRoster,show(event,rows){
    combatPositionDiceLayer();
    return dice.show(event,rows,combatDicePresentation);
  }}):null;
  const syncDiceTurn=responsive&&diceTurn(()=>{
    if(director)director.clear();else dice.clear();
    presentation?.cancel();
  });
  function showRoll(event){
    if(!presentation||event.fight!==context.id||!context.active||!context.presented||!readyForLive||
       activeCombat?.id!==context.id||activeCombat.status!=='active'||document.hidden)return false;
    return presentation.play(event);
  }
  // The host can hide its iframe without hiding the browser document.
  const rehearsalVisible=()=>rehearsal?.visible(Boolean(context.active&&context.presented&&!document.hidden));
  let viewWatch,taskWatch;
  if(rehearsal){
    if(window.frameElement)viewWatch=new MutationObserver(rehearsalVisible);
    if(PerformanceObserver.supportedEntryTypes?.includes('longtask')){
      taskWatch=new PerformanceObserver(list=>{
        for(const entry of list.getEntries())rehearsal.task(entry.startTime,entry.duration);
      });
      rehearsal.observing();
    }
  }
  const reports=frameReports(),monitor=healthMonitor(Date.now,responsive&&context.gm);
  let healthTimer,retryTimer,retries=0,refreshBoard=()=>{},generation=0,legacyUntil=0,lastCheck=0;
  // Count actual REST requests made by this frame, including retries.
  const resources=new PerformanceObserver(list=>{
    for(const entry of list.getEntries())if(entry.name.startsWith(SUPABASE_URL+'/rest/v1/')){reports.request();rehearsal?.request();}
  });
  resources.observe({type:'resource',buffered:true});
  const rpc=(name,body)=>{
    const start=rehearsal&&performance.now();
    const result=original('rpc/'+name,{method:'POST',headers,body:JSON.stringify(body),
      ...(name.startsWith('encounter_')||name.startsWith('kandra_')||name==='share_adventure_roll'||name==='dev_share_adventure_rolls'?{signal:AbortSignal.timeout(6000)}:{})});
    if(rehearsal)result.then(()=>rehearsal.rpc(performance.now()-start,false),
      ()=>rehearsal.rpc(performance.now()-start,true));
    return result;
  };
  window.aleaOpenSpell=installOpening(context,rpc,async()=>{
    nearby?.clear();
    const actor=context.active&&activeCombat?.id===context.id&&combatMovementPlanningActor();
    await Promise.all([
      actor&&window.aleaPrepareMovement(actor),
      (!actor||window.aleaJordvag.enabled(actor))&&loadMovementTerrain(),
      !context.gm&&separateLighting?.reload()
    ]);
  });
  function publishHealth(clear=false){
    if(!context.gm)return;
    const stage=window.aleaPrometheus?.measurement?.stage,start=stage&&performance.now();
    const detail=clear?null:{...monitor.snapshot(),campaign:centralCampaignId,user:supabaseSession?.user?.id};
    if(room116&&detail&&activeCombat?.id===context.id)
      detail.rehearsal=room116.read(context.id,activeCombat.round_number,detail.user,rehearsal.snapshot());
    window.aleaEncounterHealth=detail;
    window.parent.dispatchEvent(new window.parent.CustomEvent('alea-encounter-health',{detail}));
    if(stage)stage('health',start);
  }
  function stopHealth(){
    try{window.aleaPrometheus?.stop();}
    catch(error){console.warn('Kunde inte stänga 3D-scenen',error);}
    feedback?.stop();
    clearTimeout(decisionTimer);decisionTimer=null;recovery?.stop();viewer?.stop();nearby?.clear();edgeRequest++;
    window.aleaTempoIdentities?.clear();presentation?.cancel();receipts?.clear();
    generation++;reports.board(false);clearInterval(healthTimer);clearTimeout(retryTimer);reports.fail();
    if(rehearsal)document.removeEventListener('visibilitychange',rehearsalVisible);
    taskWatch?.disconnect();viewWatch?.disconnect();rehearsal?.visible(false);room116?.clear();
    monitor.clear();publishHealth(true);
  }
  window.addEventListener('pagehide',stopHealth);
  const canReadStep=()=>readyForLive&&context.active&&context.presented&&!document.hidden&&
    activeCombat?.id===context.id&&!combatMovementCommitting&&!combatDiceBusy&&!combatMovementPlan;
  // Associate a revision only with the very snapshot it was read with.
  // Never advance the watermark for a discarded or superseded board.
  const revisions=new WeakMap();
  async function readRouteBoard(current,boundary=null){
    if(boundary&&!tempo)return null;
    try{
      // Pose lookups are unnecessary for a complete board without summons.
      // If a summon entered since the last frame, resolve it before applying.
      const defer=(duel||battle)&&!combatants.some(a=>a.state?.summoning_action_id||a.source_instance_key?.startsWith('summon:'));
      const [board,initialPoses]=await Promise.all([
        readGmStepBoard(path=>original(path,{headers,signal:AbortSignal.timeout(6000)}),context,current,boundary,serverRolls),
        defer?null:readSummonPoses()
      ]);
      const poses=initialPoses??(board?.actors.some(a=>a.state?.summoning_action_id||a.source_instance_key?.startsWith('summon:'))
        ?await readSummonPoses():new Map());
      if(board&&context.active&&context.presented&&current===activeCombat){
        if(serverRolls)revisions.set(board.fight,board.revision);
        summonPoses=poses;refreshArt(board.actors);return board;
      }
    }catch{ /* full authorised reload for unsupported relations */ }
    return null;
  }
  if(shortRoutes&&context.gm)window.aleaReadRouteBoard=readRouteBoard;
  const battle=gmBattle({environment:window.ALEA_SUPABASE_CONFIG?.name,context,trial:serverStep,travel,
    current:()=>activeCombat,owner:()=>readyForLive&&combatCanManage()&&supabaseSession?.user?.id,
    simple:()=>!combatActiveEffects.length&&!combatAreaEffects.length&&!combatActiveActor()?.state?.jordvag?.inside,
    read:readRouteBoard,
    load:(id,options)=>loadActiveCombat(id,options)});
  if((tempo||battle)&&context.gm)window.aleaTempoIdentities=new Map();
  if(battle)window.aleaGmBattle=battle;
  if(battle||responsive&&context.gm){
    window.aleaLiveBoardRendered=rows=>{
      travel.render(rows.map(r=>({id:r.id,cell:[r.q,r.r],
        token:document.querySelector('[data-token-id="'+CSS.escape(r.id)+'"]')})),combatRuntimeGeometry());
      // Special moves and shared boards may have no early GM cue. Set the
      // origin on the replacement SVG before Pixi can draw the destination.
      // Already playing moves have consumed the animation in the commit.
      if(responsive&&combatMovementAnimation){
        try{window.combatAnimateCommittedMovement();}
        catch(error){travel.clear();console.warn('Kunde inte visa den bekräftade förflyttningen',error);}
      }
    };
  }
  function showTurnMarker(token,x,y,g,until){
      const svg=token.ownerSVGElement;
      const prior=svg.querySelector('[data-direct-turn]');
      prior?.remove();
      // Moving back to the underlying turn restores its hidden badge.
      if(token.querySelector('.combat-active-turn-badge'))return Boolean(prior);
      const marker=document.createElementNS(svg.namespaceURI,'g');
      marker.dataset.directTurn='';marker.setAttribute('pointer-events','none');
      marker.setAttribute('transform','translate('+x+' '+(y-g.size*.76)+') scale('+g.size/42+')');
      marker.innerHTML='<g class="combat-active-turn-badge"><rect x="-18" y="-10" width="36" height="18" rx="6"/><text x="0" y="0" text-anchor="middle">TUR</text></g>';
      token.append(marker);
      // DEV players replace the overlay with a confirmed board.
      // Removing it on a timer would expose the previous actor underneath.
      if(until!=null)setTimeout(()=>marker.remove(),Math.max(0,until-performance.now()));
      return true;
  }
  function showGmHandoff(e){
    // Reuse the authorised marker, never enable controls on a broadcast.
    if(!tempo||!context.gm||e.kind!=='turn'||e.fight!==context.id||!canReadStep()||
       e.data!==activeCombat.round_number||turns.deciding||e.actor===activeCombat.active_actor_id)return;
    const a=combatants.find(row=>row.id===e.actor&&row.visible_to_players&&!row.state?.in_reserve);
    const token=a&&document.querySelector('[data-token-id="'+CSS.escape(a.id)+'"]');
    const g=token&&combatRuntimeGeometry();
    if(g)showTurnMarker(token,g.xPitch*(a.q+a.r/2)+g.offsetX,g.rowPitch*a.r+g.offsetY,g,performance.now()+1500);
    // The marker and the private receipt usually arrive in the same frame.
    // Keep an independent read if the receipt was lost.
    if(rounds)recoverGmBoard(32);
    else viewer?.handoff();
  }
  let decisionGeneration=0,decisionTimer,confirmedRound=0;
  function recoverGmBoard(delay){
    clearTimeout(decisionTimer);
    decisionTimer=setTimeout(()=>{decisionTimer=null;if(canReadStep())viewer?.handoff();},delay);
  }
  function afterGuard(){
    decisionGeneration++;
    recoverGmBoard(650);
  }
  function receiveDecision(change){
    if(!duel||!canReadStep())return;
    if(!turns.decision(change)){
      if(context.gm)viewer?.handoff();
      else refreshBoard();
      return;
    }
    if(context.gm){
      // A pending defence already has its exact action and version.
      // Keep the regular reconciliation, but avoid starting a second
      // read under the GM's parry button.
      if(change.next==='defend'){
        decisionGeneration++;
        recoverGmBoard(1800);
      }else afterGuard();
    }
  }
  const receipts=serverRolls&&!context.gm?rollBoards():null;
  let rollView,readRoll;
  const viewer=serverStep&&context.gm?gmStepViewer({
    travel,geometry:()=>combatRuntimeGeometry(),
    available:canReadStep,deciding:()=>shortRoutes&&turns.deciding,
    async changed(){
      const current=activeCombat;
      const fields='updated_at'+(rounds?',round_number':'')+(serverRolls?','+revisionSelect:'');
      const [fight]=await original('combat_instances?id=eq.'+context.id+'&select='+fields,{headers});
      if(activeCombat!==current)return false;
      if(rounds&&fight?.round_number===current.round_number+1)confirmedRound=fight.round_number;
      return serverRolls?boardChanged(current,revisions.get(current),fight):fight&&fight.updated_at!==current?.updated_at;
    },
    async load(recoveryBoundary){
      const current=activeCombat,serial=decisionGeneration;
      const boundary=recoveryBoundary??(rounds&&confirmedRound===current.round_number+1?'resolved':null);
      const gmStepBoard=await readRouteBoard(current,boundary);
      // A revision is only a hint. An unrelated edit must not cause a
      // second broad read. The usual periodic check still reconciles it.
      if(recoveryBoundary&&!gmStepBoard)return;
      if(serial===decisionGeneration&&canReadStep()&&current===activeCombat&&(!shortRoutes||!turns.deciding)){
        await loadActiveCombat(context.id,{preserveSelectedTarget:true,gmStepBoard});
        if(rounds&&current.round_number!==activeCombat?.round_number)void turns.recoverRound();
      }
    }
  }):null;
  // Same-actor rounds have no ordinary change-of-actor marker. Arm the
  // backup only once the GM sees a lone hero and a defeated enemy.
  const soloBoard=()=>activeCombat?.id===context.id&&activeCombat.status==='active'&&
    combatants.some(a=>a.visible_to_players&&a.side==='enemies'&&a.status==='dead')&&
    combatants.filter(a=>a.visible_to_players&&!a.state?.in_reserve&&a.status==='active').length===1&&
    combatActiveActor()?.source_type==='character';
  const recovery=rounds&&viewer?roundRecovery({
    board:()=>canReadStep()&&soloBoard()&&!turns.awaitingTurnBoard()&&!turns.deciding?activeCombat:null,
    revision:fight=>revisions.get(fight),check:viewer.recoverRound
  }):null;
  if(viewer)window.aleaLiveBoardRendered=rows=>{
    viewer.render(rows);
    if(recovery&&soloBoard())turns.watchState();
  };
  const nearby=shortRoutes&&!context.gm?nearbyPreview(actor=>nearbyEdges(rpc,context.id,actor)):null;
  function warmNearby(){
    if(!nearby||!canReadStep()||activeCombat.phase!=='movement')return;
    const actor=combatActiveActor();
    if(turns.can(actor)&&actor.movement_remaining>0)nearby.prepare(actor,turns.version);
  }
  if(nearby){
    const approach=e=>{if(e.target.closest?.('.combat-row-move'))warmNearby();};
    document.addEventListener('pointerover',approach);
    document.addEventListener('focusin',approach);
  }
  const playerReads=rounds&&!context.gm?roundBoardReads(()=>turns.revision):null;
  const turns=installPlayerTurns(context,rpc,{
    serverTurns:responsive,
    async syncCommitted(){
      if(!canReadStep()||!context.gm||combatRoundClosePrompt||combatDefenseChoiceBusy||
         combatWeaponSwitchIsOpen()||feedback?.locked||!combatCanManage())return false;
      const fight=await loadActiveCombat(context.id,{preserveSelectedTarget:true});
      return canReadStep()&&fight?.id===context.id;
    },
    quickFeedback:responsive,waitingForBoard:playerReads?.waiting,stateSignal:recovery?.signal,
    // In the round trial a stationary turn need not compute movement
    // edges. Hover/focus still prefetches, and a direct tap reads on demand.
    warm:nearby&&!rounds?()=>requestAnimationFrame(warmNearby):null,
    syncRound(round){
      clearTimeout(decisionTimer);decisionTimer=null;
      decisionGeneration++;
      confirmedRound=round;
      viewer?.handoff();
    },
    syncGuard(){
      clearTimeout(decisionTimer);decisionTimer=null;
      initiativeView.stop();
      viewer?.handoff();
    },
    rounds,round:rounds?change=>turns.receiveRound(change):null,
    revealInitiative(round,results){
      if(round<=presentedRound||!context.active||!context.presented||document.hidden)return;
      // The private receipt has already been checked by roundResult. Replay
      // its faces immediately, even when the GM's board is still in flight.
      const entries=arrangeInitiative(results,combatants.filter(a=>a.visible_to_players===true));
      const fight={round_number:round,active_actor_id:results[0]?.combatant_id};
      if(entries.length!==results.length||!initiativeView.play(fight,entries))return;
      presentedRound=round;
      try{sessionStorage.setItem(openingKey+':'+round,'1');}catch{}
    },
    duel,afterGuard,decision:duel?receiveDecision:null,
    rollView:()=>rollView?.(),readRoll:(reply,view)=>readRoll(reply,view),
    serverStep,shortRoutes,tempo,serverRolls,showRoll,
    // A scheduled GM read already covers the just-received decision.
    checkStep:()=>{if(!duel||!decisionTimer)return viewer?.check();},waitForRender:shortRoutes?viewer?.waitForRender:null,
    confirmRoute(result,actor,command){
      if(!shortRoutes||context.gm||!context.presented||!readyForLive||document.hidden||
         result.revision<lastMotion||result.revision<=confirmedRevision)return false;
      // Either transport can arrive first. Both describe the same committed path.
      if(result.revision>lastMotion)travel.move(actor.id,[[actor.q,actor.r],...command.path]);
      confirmedRevision=result.revision;
      return true;
    },
    receive:e=>{
      monitor.cue(e);viewer?.cue(e);showGmHandoff(e);
      if(e.kind==='dice'&&e.data?.trialRoll&&showRoll(e)){
        if(duel)recoverGmBoard(130);
        else viewer?.handoff();
      }
    },receipt:p=>{
      monitor.receipt(p);
      if(p?.fight===context.id&&context.active)room116?.receive(p.user,p.rehearsal);
    },status:monitor.status,healthy:()=>reports.healthy,reload:()=>refreshBoard(),
    url:SUPABASE_URL,key:SUPABASE_KEY,token:()=>supabaseSession?.access_token||'',user:()=>supabaseSession?.user?.id
  });
  if(context.gm){
    // Preserve roll order without delaying the authoritative game action.
    if(responsive){
      window.aleaBatchCombatAudio=()=>context.active;
      window.aleaRoundTransition=createRoundTransition(context,rpc);
      window.aleaMeleeDecision=createMeleeDecision(context,rpc,()=>activeCombat,()=>supabaseSession?.user?.id);
      window.aleaCombatErf=async(id,group,key,reason,{amount})=>{
        try{
          return await rpc('dev_combat_erf',{p_character_id:id,p_item_group:group,p_item_key:key,
            p_amount:amount??1,p_reason:reason});
        }catch(error){
          if(error.status!==404||!/^Could not find the function public\.dev_combat_erf\(/.test(error.message))throw error;
          window.aleaCombatErf=null;
          return awardCharacterErfItem(id,group,key,reason,{amount});
        }
      };
    }
    const publish=combatRollPublisher(context,body=>rpc('share_adventure_roll',body),responsive,
      responsive?(queue,rpcTime)=>{
        monitor.timing('queue',queue);
        monitor.timing('roll',rpcTime);
      }:null,responsive?async rows=>{
        try{await rpc('dev_share_adventure_rolls',{p_encounter:context.id,p_rolls:rows});}
        catch(error){
          if(error.status!==404||!String(error.message).includes('dev_share_adventure_rolls'))throw error;
          for(const row of rows)if(context.active)await rpc('share_adventure_roll',row);
        }
      }:null);
    if(responsive){
      director=castAhead(publish,{
        show(event,rows,style){
          initiativeView.stop();
          combatShowDiceHost();
          combatPositionDiceLayer();
          document.getElementById('combatDiceReadout')?.classList.remove('show');
          return display.show(event,rows,style);
        },
        clear:display.clear
      },()=>context.active&&context.presented&&!document.hidden&&(!activeCombat||activeCombat.id===context.id),
        reduced,event=>cinema.shared(event,activeCombat,combatActions),
        (key,start)=>window.aleaPrometheus?.measurement?.stage?.(key,start));
      window.aleaAheadRoll=director;
      document.addEventListener('visibilitychange',()=>{if(document.hidden)director.clear();});
      window.addEventListener('pagehide',director.clear);
    }
    window.aleaShareCombatRoll=(description,stage,...args)=>{
      const result=publish(description,stage,...args);
      if(stage==='outcome')director?.outcome(args[2],args[1]);
      return result;
    };
  }else{
    // A background reload temporarily clears activeCombat and map metadata.
    // Position incoming cues against the SVG that is still on screen.
    let displayGrid,displayRound,lastReload=-Infinity;
    const attacks=attackReplay({
      start(actor,target,mode){
        if(mode==='melee')return combatStartMeleeFx(actor,target);
        if(!window.aleaPrometheus?.handles(actor,target,null,combatChosenAction(actor),'ranged'))
          window.aleaAnimations?.play('ranged.attack',{target});
      },
      reduced
    });
    stopAttacks=attacks.clear;
    const preview=playerTurnPreview(fastSignals||responsive,epoch=>{
      if(generation===epoch&&readyForLive&&context.active&&!document.hidden&&!combatPlayerSyncBusy)refreshBoard();
    });
    const readBoard=params=>preview.read(()=>rpc('encounter_board',params));
    const losses=new Map(),trace=frameTrace(e=>{if(readyForLive&&context.active&&context.presented)reports.frame(e);},reports.serverTime);
    let boardRead=0,tags={},indicators=[],lastFigures='',lastArtCheck=0;
    const scope=new URLSearchParams(context.scope);
    const field=k=>scope.get(k)?.replace(/^eq\./,'');
    const figures=()=>context.visibleFigures().filter(x=>!String(x).startsWith('summon:'));
    const fallback=e=>[404,405].includes(e.status)||/Could not find the function/.test(e.message);
    const coverage=responsive?refreshCoverage():null;
    window.aleaEncounterRendered=ok=>{
      reports.board(ok);
      // A projection started before the cue cannot cover its confirmation.
      if(ok&&responsive&&preview.current)refreshBoard();
      else if(ok&&coverage?.rendered(activeCombat)&&refreshTimer){
        clearTimeout(refreshTimer);refreshTimer=null;
      }
    };
    window.aleaEncounterHealthy=()=>reports.healthy&&Date.now()-lastCheck<30000;
    window.aleaRetryEncounter=()=>{
      reports.board(false);reports.fail();clearTimeout(retryTimer);
      retryTimer=setTimeout(()=>{if(readyForLive&&context.active)refreshBoard();},Math.min(8000,500*2**Math.min(4,retries++)));
    };
    let observedRevision,moveRevision,signalCount=0;
    const boardParams=keys=>({f:context.id,campaign:field('campaign_id'),game:field('session_id'),
      board_map:field('map_id'),figures:keys,known:tags});
    const delivery=responsive?boardDelivery(()=>{
      const user=supabaseSession?.user?.id;
      if(!user||!readyForLive||!context.active||!context.presented||document.hidden||
         activeCombat?.id!==context.id||activeCombat.status!=='active'||combatPlayerSyncBusy||
         turns.deciding||Date.now()<legacyUntil||performance.now()-lastReload<400)return null;
      const keys=figures();
      return {key:JSON.stringify([user,generation,boardRead,context.scope,keys]),params:boardParams(keys)};
    },readBoard):null;
    const movement=fastSignals&&!serverStep?moveSync(rpc,()=>{
      if(context.testMoveSync===false||!readyForLive||!context.active||!context.presented||document.hidden||preview.current||
         combatPlayerSyncBusy||turns.deciding||activeCombat?.id!==context.id||!supabaseSession?.user?.id)return null;
      const keys=figures();
      if(!keys.length||keys.length>64)return null;
      return {key:JSON.stringify([supabaseSession.user.id,generation,boardRead,signalCount,keys]),
        params:{campaign:field('campaign_id'),game:field('session_id'),board_map:field('map_id'),figures:keys,known:tags}};
    }):null;
    if(receipts){
      rollView=()=>{
        const keys=figures();
        return {id:context.id,figures:keys,key:JSON.stringify([generation,boardRead,keys]),
          revision:observedRevision,busy:combatPlayerSyncBusy};
      };
      readRoll=(reply,view)=>receipts.apply(reply,view,rollView(),()=>combatPollPlayerView(true));
    }
    window.aleaReadEncounterBoard=async id=>{
      if(id!==context.id||Date.now()<legacyUntil||!context.active)return null;
      const epoch=generation,serial=++boardRead,keys=figures(),oldRows=indicators;
      const owner=supabaseSession?.user?.id,ticket=coverage?.begin();
      let board;
      try{
        const read=()=>delivery?.take()??readBoard(boardParams(keys));
        board=movement?.take(id)??receipts?.consume()??await (playerReads?playerReads.read(read):read());
      }catch(e){
        if(playerReads&&e.name==='AbortError')refreshBoard();
        if(!fallback(e))throw e;
        legacyUntil=Date.now()+60000;return null;
      }
      if(serial!==boardRead||owner!==supabaseSession?.user?.id)throw new DOMException('Nyare läsning pågår','AbortError');
      if(!board?.fight){
        reports.fail();
        if(board===null){
          void context.observeEncounter?.(null);
          throw Object.assign(Error('Striden är inte längre tillgänglig.'),{status:403});
        }
        return null;
      }
      if(epoch!==generation||!context.active||JSON.stringify(keys)!==JSON.stringify(figures())){
        throw new DOMException('Stridsvyn ändrades','TimeoutError');
      }
      indicators=mergeIndicators(oldRows,board);tags=board.tags;
      summonPoses=new Map(board.poses.map(p=>[p.combatant_id,p.image_path]));
      refreshArt(board.actors);lastFigures=JSON.stringify(keys);lastCheck=Date.now();
      if(responsive||!lastArtCheck)lastArtCheck=lastCheck;
      retries=0;clearTimeout(retryTimer);
      coverage?.loaded(board.fight,ticket);
      return {...board,indicators};
    };
    async function readSync(after,ahead){
      const epoch=generation,owner=supabaseSession?.user?.id;
      if(Date.now()>=legacyUntil){
        const sent=reports.prepare();
        // Reuse only an already scheduled receipt. No new traffic when idle.
        if(sent.report&&rehearsal)sent.report.rehearsal=rehearsal.packet();
        try{
          const beforeReceipt=confirmedRevision,priorTurn=turns.revision;
          const args={f:context.id,after_revision:after,report:sent.report};
          const canOverlap=after!=null&&!refreshTimer;
          delivery?.begin(canOverlap&&ahead>observedRevision?ahead:null,
            canOverlap&&moveRevision>after?moveRevision:null);
          moveRevision=null;
          const batch=await (movement?movement.read(args):rpc('encounter_sync',args));
          if(epoch!==generation||!context.active||owner!==supabaseSession?.user?.id)return null;
          if(batch?.turns){
            observedRevision=batch.state;
            sent.finish(batch);
            if(readyForLive){
              if(!shortRoutes||beforeReceipt===confirmedRevision&&batch.revision>=confirmedRevision&&(!duel||priorTurn===turns.revision))
                void turns.accept(batch.turns);
              if(lastFigures!==JSON.stringify(figures()))refreshBoard();
              // Periodically check art and encounter closure even without signals.
              if(artDue(lastArtCheck,Date.now())){
                lastArtCheck=Date.now();
                // The filtered board already contains images, log and KP.
                // Do not queue a chain of legacy probes ahead of a decision.
                if(duel||fastSignals)refreshBoard();
                else{lastCheck=0;void combatPollPlayerView().finally(()=>{lastCheck=Date.now();});}
              }
            }
            return batch;
          }
          reports.fail();
          if(batch===null&&readyForLive)void combatPollPlayerView();
          legacyUntil=Date.now()+30000;
        }catch(e){
          reports.fail();
          if(!fallback(e))throw e;
          legacyUntil=Date.now()+60000;
        }
      }
      return rpc('read_adventure_live',{p_encounter:context.id,p_after:after});
    }
    window.aleaEncounterTiming=trace.api;
    const tokenFor=id=>document.querySelector('[data-token-id="'+CSS.escape(id)+'"]');
    function directMarker(event){
      const loss=event.kind==='loss',id=loss?event.target:event.actor;
      const actor=roster.get(id),token=actor&&tokenFor(id),g=displayGrid;
      if(!token||!g||!Number.isSafeInteger(event.data))return false;
      const x=g.xPitch*(actor.q+actor.r/2)+g.offsetX,y=g.rowPitch*actor.r+g.offsetY;
      if(loss){
        const snap=combatIndicatorSnapshot,key=event.logId;
        if((snap&&snap.id!==context.id)||!Number.isSafeInteger(key)||snap?.seen.has(key)||snap?.previewed.has(key)||event.data<=0)return false;
        // Reuse the board's SVG. The subsequent log read still computes the
        // authoritative total, but must not replay this particular float.
        const tmp=document.createElementNS('http://www.w3.org/2000/svg','g');
        tmp.innerHTML=combatLossMarkup({x,y},g.size,[event.data]);
        const node=tmp.querySelector('.combat-indicator-loss-anchor');
        if(!node)return false;
        const old=token.querySelector('.combat-indicator-loss-anchor');
        if(old){
          const labels=Array.from(old.children).slice(-2);
          labels.forEach((label,i)=>{label.setAttribute('y',-12*(i+1));node.append(label);});
          old.remove();
        }
        // Leave seen untouched so polling still reconciles saved damage.
        token.append(node);snap?.previewed.add(key);
        losses.set(id,{node,at:performance.now()});
        window.aleaPrometheus?.loss(event,node,label=>{
          const shown=losses.get(id);
          if(shown?.node===label.parentNode)shown.at=performance.now();
        });
        return true;
      }
      // A transient cue only. Turn ownership and controls remain authoritative.
      if(event.kind!=='turn'||event.data<displayRound)return false;
      return showTurnMarker(token,x,y,g,preview.current.until);
    }
    window.aleaLiveBoardRendered=rows=>{
      roster=new Map(rows.filter(r=>r.visible_to_players&&!r.state?.in_reserve&&r.status!=='removed').map(r=>[r.id,r]));
      dice.restrict(roster);
      if(displayRound!==Number(activeCombat?.round_number)||!context.active)attacks.clear();
      else attacks.restrict(roster);
      const tokens=[...roster.values()].map(r=>({id:r.id,cell:[r.q,r.r],
        token:document.querySelector('[data-token-id="'+CSS.escape(r.id)+'"]')}));
      displayGrid=combatRuntimeGeometry();
      displayRound=Number(activeCombat?.round_number)||1;
      if(pendingEarth){
        const {id,cue,round,cells}=pendingEarth,actor=roster.get(id);
        const next=actor?.state?.jordvag?.cue;
        const [q,r]=cells.at(-1);
        if(actor&&next&&next!==cue&&round===displayRound&&actor.q===q&&actor.r===r&&!document.hidden)travel.move(id,cells);
        if(!actor||cue!==next||round!==displayRound||actor.q!==cells[0][0]||actor.r!==cells[0][1])pendingEarth=null;
      }
      travel.render(tokens,displayGrid,displayRound);
      const turn=preview.rendered(activeCombat,displayRound,roster,generation,Date.now()<legacyUntil);
      if(turn)directMarker(turn);
      const pending=combatIndicatorSnapshot?.floatIds;
      if(pending)for(const [logId,id] of pending){
        if(!tokenFor(id)?.querySelector('.combat-indicator-loss-anchor'))continue;
        trace.record({kind:'loss',logId},'board',Date.now());
        pending.delete(logId);
      }
      // A turn update can replace the SVG while a loss is still floating.
      const now=performance.now();
      for(const id of losses.keys())if(!roster.has(id)||now-losses.get(id).at>=1150)losses.delete(id);
      for(const {id,token} of tokens){
        const fresh=token?.querySelector('.combat-indicator-loss-anchor'),old=losses.get(id);
        if(fresh)losses.set(id,{node:fresh,at:now});
        else if(token&&old){
          const copy=old.node.cloneNode(true);
          for(const label of copy.children)label.style.animationDelay='-'+(now-old.at)+'ms';
          token.append(copy);
        }
      }
    };
    stream=encounterStream({
      round:rounds?turns.receiveRound:null,
      responsive,fastSignals,earlyMove:()=>context.testMoveSync!==false&&movement?.pending(),
      decision:duel?receiveDecision:null,
      id:context.id,url:SUPABASE_URL,key:SUPABASE_KEY,token:()=>supabaseSession?.access_token||'',
      user:()=>supabaseSession?.user?.id,status:s=>{trace.status(s);reports.status(s);},turn:turns.refresh,ready:()=>readyForLive,
      available:()=>context.active&&!document.hidden,
      read:readSync,
      deliver(event,source){
        if(!readyForLive||(event.actor&&!roster.has(event.actor))||(event.target&&!roster.has(event.target)))return false;
        const at=Date.now();
        let painted=false;
        if(event.kind==='move'||event.kind==='dice')initiativeView.stop();
        if(event.kind==='move'){
          if(shortRoutes){
            if(event.revision<=confirmedRevision)return true;
            lastMotion=Math.max(lastMotion,event.revision);
          }
          painted=travel.move(event.actor,event.data);
          if(delivery&&painted&&source==='push'&&Number.isSafeInteger(event.revision))
            moveRevision=Math.max(moveRevision??0,event.revision);
        }
        if(event.kind==='turn'&&event.data>=displayRound){
          preview.show(event,generation);
        }
        if(event.kind==='loss'||event.kind==='turn')painted=directMarker(event);
        if(event.kind==='dice'&&event.data?.trialRoll&&serverRolls){
          // A receipt may already have presented this same roll.
          if(showRoll({...event,fight:context.id}))trace.record(event,source,at);
          return true;
        }
        if(event.kind==='dice'){
          presentation?.cancel();
          combatPositionDiceLayer();
          if(responsive){
            const originalEvent=event;
            let traced=false;
            event={...event,onPresent:(card,queued)=>{
              if(traced)return;
              traced=true;
              trace.record(originalEvent,source,at);
              requestAnimationFrame(()=>requestAnimationFrame(()=>{
                if(!card?.isConnected||!context.presented||document.hidden)return;
                const end=performance.now(),server=reports.serverTime(Date.now());
                const stage=window.aleaPrometheus?.measurement?.stage;
                if(Number.isFinite(server)&&Number.isFinite(originalEvent.sentAt)&&server>=originalEvent.sentAt)
                  stage?.('diceServer',end-(server-originalEvent.sentAt));
                const receive=Math.max(0,Date.now()-at);
                stage?.('diceReceive',end-receive);
                if(!queued)rehearsal.firstFrame(receive,Number.isFinite(server)&&Number.isFinite(originalEvent.sentAt)?
                  server-originalEvent.sentAt:null);
              }));
            }};
          }
          const d=event.data,actor=roster.get(event.actor),target=roster.get(event.target);
          if(['melee','ranged'].includes(d.kind)){
            // Failure in a cosmetic effect must never swallow the public die.
            if(responsive&&d.stage==='result'&&!d.confirmation)
              cinema.shared({actor:event.actor,target:event.target,data:{kind:'attack',stage:'rolling'}},activeCombat,combatActions);
            try{attacks.accept(actor,target,d,responsive);}
            catch{attacks.clear();}
            painted=dice.show({...event,data:{...d,kind:'attack'}},roster,combatDicePresentation);
          }else painted=dice.show(event,roster,combatDicePresentation);
        }
        if(movement){signalCount++;movement.observe(event,painted,source);}
        if(painted&&(!responsive||event.kind!=='dice'||event.data.stage==='outcome'))trace.record(event,source,at);
        return painted;
      },
      reload(batch){
        if(!reports.healthy)void turns.refresh();
        const render=()=>combatPollPlayerView(true);
        if(delivery?.use(batch,render)||movement?.apply(batch,render)){
          // turns.accept can schedule the same board earlier in this tick.
          clearTimeout(refreshTimer);refreshTimer=null;
          lastReload=performance.now();
          return;
        }
        if(!receipts?.covers(batch))refreshBoard();
      }
    });
    refreshBoard=()=>{
      coverage?.request();
      if(refreshTimer)return;
      const deadline=performance.now()+1500;
      refreshTimer=setTimeout(function flushBoard(){
        refreshTimer=null;
        // An attack brings its own board. Coalesce background refreshes
        // until that receipt (or its confirmed parry) has been applied.
        if(!readyForLive||!context.active||turns.deferBoard())return;
        if(responsive&&combatPlayerSyncBusy&&performance.now()<deadline){
          // Do not set the runtime's unconditional second-read flag while
          // a newer request can still cover this timer.
          refreshTimer=setTimeout(flushBoard,50);
          return;
        }
        lastReload=performance.now();
        void combatPollPlayerView(true);
      },Math.max(responsive?16:45,lastReload+400-performance.now()));
    };
    window.addEventListener('pagehide',()=>{preview.clear();delivery?.reset();clearTimeout(refreshTimer);refreshTimer=null;});
    const recover=()=>{if(readyForLive&&context.active){void stream.refresh();refreshBoard();}};
    window.addEventListener('offline',()=>stream.offline());
    window.addEventListener('online',()=>{stream.online();recover();});
    window.addEventListener('pageshow',e=>{if(e.persisted&&context.active)void resume();});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){attacks.clear();dice.clear();travel.clear();}
      else if(readyForLive){void stream.refresh();void combatPollPlayerView(true);}
    });
    window.addEventListener('pagehide',()=>{attacks.clear();stream.stop();travel.clear();dice.clear();clearTimeout(refreshTimer);});
  }
  // Ask for passable, discovered edges only while the owner plans. Fail closed
  // during the read and discard replies from a previous turn or closed map.
  let edgeRequest=0,earth=null;
  const visuals=earthVisuals(()=>context.motion===0||reduced());
  window.aleaJordvag={
    remember:rememberEarth,
    enabled:actor=>Boolean(actor?.state?.jordvag?.inside||combatJordvag(actor)),
    routes:(actor,...args)=>earthRoutes(actor,combatJordvag(actor)?earth:null,...args),
    sync:(body,rows)=>visuals.sync(body,rows,combatJordvag)
  };
  window.aleaPrepareMovement=async actor=>{
    const seq=++edgeRequest;
    earth=null;
    if(window.aleaJordvag.enabled(actor)){
      if(!combatJordvag(actor))return;
      try{
        const data=await rpc('adventure_jordvag_edges',{p_actor:actor.id});
        if(!context.active||seq!==edgeRequest)return;
        earth=earthGraph(data);
        if(combatMovementPlanningActor()?.id===actor.id)renderCombat();
      }catch(error){
        if(context.active&&seq===edgeRequest)alert('Jordväg kunde inte kontrolleras. Öppna förflyttning igen.');
      }
      return;
    }
    if(context.gm){
      const changed=await loadMovementTerrain();
      if(changed&&context.active&&seq===edgeRequest)renderCombat();
      return;
    }
    const edges=new Set();
    window.aleaAdventureCombatTerrain={stand:()=>true,step:(...edge)=>edges.has(edge.join(','))};
    try{
      const version=turns.version;
      const rows=nearby?await nearby.take(actor,version):await rpc('adventure_movement_edges',{p_actor:actor.id});
      if(nearby&&(!context.active||seq!==edgeRequest||version!==turns.version||!turns.can(actor)||
         combatActiveActor()!==actor))return;
      for(const [x,y,a,b] of rows){
        edges.add([x,y,a,b].join(','));edges.add([a,b,x,y].join(','));
      }
    }catch(error){
      edges.clear();
      if(context.active&&seq===edgeRequest)alert('Kunde inte kontrollera vägen. Öppna förflyttning igen.');
    }
    if(context.active&&seq===edgeRequest&&combatMovementPlanningActor()?.id===actor.id)renderCombat();
  };
  // Only SL needs the complete movement layer. Do not expose unfiltered
  // floor layouts or solid objects to players sitting in the encounter.
  const surface=responsive&&context.gm?movementSurface():null;
  const terrainOwner=supabaseSession?.user?.id,terrainCampaign=centralCampaignId;
  let terrainRequest=0;
  function releaseTerrain(){
    terrainRequest++;
    if(surface){
      surface.clear();
      window.aleaAdventureCombatTerrain=undefined;
    }
  }
  async function loadMovementTerrain(){
    if(!context.gm){if(surface)releaseTerrain();return false;}
    const seq=++terrainRequest;
    const id=context.map.id;
    function current(){
      if(seq!==terrainRequest)return false;
      if(!surface||context.gm&&context.active&&context.map.id===id&&terrainOwner&&
        terrainOwner===supabaseSession?.user?.id&&terrainCampaign===centralCampaignId&&combatCanManage())return true;
      releaseTerrain();
      return false;
    }
    if(!current())return false;
    const mapId=encodeURIComponent(id);
    const read=path=>{
      if(!current())throw Error('Stridskartan är inte längre aktuell.');
      return original(path,{headers});
    };
    const objectsUrl='campaign_map_objects?map_id=eq.'+mapId;
    const dimensions='x,y,rotation,scale_factor,live,movement_blocking,object_definition:arcane_object_definitions(width_m,depth_m)';
    async function obstacles(){
      try{
        return await read(objectsUrl+'&or=(movement_blocking.eq.true,secret_door.eq.true)'+
          '&select=light_blocking,secret_door,player_visible,opening,passage_depth_m,'+dimensions);
      }catch(error){
        // Keep ordinary movement available during a staggered DB rollout.
        if(error.status!==400||!/passage_depth_m|secret_door/.test(error.message))throw error;
        return read(objectsUrl+'&movement_blocking=eq.true&select='+dimensions);
      }
    }
    try{
      const [[maps,academy],objects]=await Promise.all([
        readMovementSurface(read,mapId,!!surface),
        obstacles()
      ]);
      if(!current())return false;
      if(![maps,academy,objects].every(Array.isArray)||surface&&(maps[0]?.id!==id||academy.length>1||
        academy.length===1&&!academy[0]?.configuration))throw Error('Kartans terräng kunde inte bekräftas.');
      const started=performance.now();
      const terrain=(surface?.resolve||adventureCombatTerrain)(maps[0]||context.map,academy[0]?.configuration,objects);
      window.aleaPrometheus?.measurement?.stage?.('terrain',started);
      // Planning already drew the current board synchronously. A fresh read
      // with the same terrain needs no second full SVG or lighting rebuild.
      if(terrain===window.aleaAdventureCombatTerrain)return false;
      window.aleaAdventureCombatTerrain=terrain;
      separateLighting?.setPassages(terrain.passages);
      return true;
    }catch(error){
      if(!current())return false;
      surface?.clear();
      separateLighting?.setPassages([]);
      window.aleaAdventureCombatTerrain={unavailable:true,stand:()=>true,step:()=>false};
      console.warn('Kunde inte läsa stridskartans rörelseytor.',error);
      return true;
    }
  }

  // Identifiers in this projection are authorised server-side for this
  // encounter. Keep the existing map visibility gate for every other actor.
  function readSummonPoses(){
    if(!summonPoseRequest)summonPoseRequest=Promise.resolve().then(()=>original('rpc/read_adventure_eldsalamander_poses',{
      method:'POST',headers,body:JSON.stringify({p_encounter:context.id})
    })).then(rows=>new Map((Array.isArray(rows)?rows:[]).filter(row=>
      /^[a-f0-9-]{36}$/.test(row.combatant_id||'') &&
      /^hermes\/battle-pose-cutout\/[a-f0-9-]{36}\/[a-f0-9]{64}\.webp$/.test(row.image_path||'')
    ).map(row=>[row.combatant_id,row.image_path]))).catch(()=>new Map()).finally(()=>{summonPoseRequest=null;});
    return summonPoseRequest;
  }
  window.aleaEmbeddedSummonArtChanged=async()=>{
    const next=await readSummonPoses();
    return next.size!==summonPoses.size||[...next].some(([id,path])=>summonPoses.get(id)!==path);
  };
  function visibleActorFilter(visible,summons){
    visible=visible.filter(key=>!String(key).startsWith('summon:'));
    summons=new Map([...summons,...turns.summons.map(id=>[id,true])]);
    const mapIds=visible.length?'source_instance_key.in.('+visible.join(',')+')':'';
    const summonIds=summons.size?'id.in.('+[...summons.keys()].join(',')+')':'';
    if(!summonIds)return mapIds?'&visible_to_players=eq.true&source_instance_key=in.('+visible.join(',')+')':'';
    if(!mapIds)return '&visible_to_players=eq.true&'+summonIds.replace('id.in.','id=in.');
    return '&visible_to_players=eq.true&or=('+mapIds+','+summonIds+')';
  }

  // Every reload, including implicit reloads after movement, stays pinned.
  let allowedKey,allowedIds,rosterSequence=0;
  async function visibleActorIds(){
    const filter=visibleActorFilter(context.visibleFigures(),await readSummonPoses());
    if(filter!==allowedKey){
      allowedKey=filter;
      allowedIds=filter?original('combatants?combat_id=eq.'+context.id+filter+'&select=id',{headers})
        .then(rows=>rows.map(row=>row.id).join(',')).catch(error=>{allowedKey=null;throw error;}):Promise.resolve('');
    }
    return allowedIds;
  }
  window.dbJson=async(path,options={})=>{
    if(path==='rpc/alea_move_multhex'){
      const args=JSON.parse(options.body);
      const confirmMove=battle?.prepare(args);
      let moved;
      try{moved=await original('rpc/move_adventure_combatant',{...options,headers:{...options.headers,...headers}});}
      catch(error){
        if(/Färdvägen (är blockerad|lämnar fri golvyta)/.test(error?.message||'')){
          await loadMovementTerrain();
          renderCombat();
        }
        throw error;
      }
      const steps=args.p_path;
      committedRoute={id:args.p_combatant_id,path:moved?.interrupted?steps.slice(0,steps.findIndex(h=>h.q===moved.q&&h.r===moved.r)+1):steps};
      if(!confirmMove?.(moved))void context.refresh();
      return moved;
    }
    if(path.split('?')[0]==='combat_instances'){
      if(!path.includes('?'))throw Error('En ny scen kan inte skapas inuti striden.');
      path+='&id=eq.'+context.id+'&'+context.scope;
    }
    const read=!options.method||options.method==='GET';
    const fullRoster=read&&path.startsWith('combatants?combat_id=eq.'+context.id+'&')&&path.includes('&select=*');
    // A player's pose projection is part of the visibility filter. Never
    // request a player roster first, even if the previous one had no summons.
    const rosterRead=fullRoster?++rosterSequence:0;
    let poses;
    if(fullRoster&&!context.gm){
      poses=await readSummonPoses();
      const filter=visibleActorFilter(context.visibleFigures(),poses);
      if(!filter){
        if(rosterRead===rosterSequence)summonPoses=new Map();
        return [];
      }
      path+=filter;
    }else if(!context.gm&&read&&path.startsWith('combatants?')){
      const filter=visibleActorFilter(context.visibleFigures(),new Map());
      if(!filter)return [];
      path+=filter;
    }
    if(!context.gm&&read){
      if(path.startsWith('combat_instances?') && path.includes('select=id,updated_at,status')){
        const rows=await original(path,{...options,headers:{...options.headers,...headers}});
        void context.observeEncounter?.(rows[0]||null);
        return rows;
      }
      if(path.startsWith('combat_instances?') && path.includes('select=*')){
        const safeColumns='id,name,map_id,campaign_id,session_id,status,round_number,phase,active_actor_id,active_responder_id,updated_at,rows:settings->rows,hex_scale:settings->hex_scale,opening_initiative:settings->opening_initiative,kandra_retry:settings->kandra_retry';
        const rows=await original(path.replace('select=*','select='+safeColumns),{...options,headers:{...options.headers,...headers}});
        return rows.map(row=>({...row,settings:{rows:row.rows,hex_scale:row.hex_scale,opening_initiative:row.opening_initiative,kandra_retry:row.kandra_retry}}));
      }
      if(path.includes('event_type=eq.gm_hex_trigger'))return [];
      if(path.startsWith('combat_log?') || path.startsWith('combat_actions?')){
        const ids=await visibleActorIds();
        if(!ids)return [];
        const log=path.startsWith('combat_log?');
        const actor=log?'actor_id':'combatant_id',target=log?'target_id':'target_combatant_id';
        const targets=target+'.is.null,'+target+'.in.('+ids+')';
        if(log&&path.includes('event_type.in.(turn_end,turn_undo)')){
          // Environmental damage has no source actor; its target must still
          // be a discovered figure. Other events require a known source.
          path+='&player_visible=eq.true&or=(and('+actor+'.in.('+ids+'),or('+targets+
            ')),and('+actor+'.is.null,'+target+'.in.('+ids+')))';
        }else path+='&player_visible=eq.true&'+actor+'=in.('+ids+')&or=('+targets+')';
      }
      if(path.startsWith('combat_battlefield_objects?'))path+='&visible_to_players=eq.true';
    }
    const request=()=>original(path,{...options,headers:{...options.headers,...headers}});
    if(fullRoster){
      const rows=await request();
      // GM reads already include the complete roster. Inspect this response
      // (not a cached turn) so a first summon is visible on the same refresh.
      if(context.gm&&rosterRead===rosterSequence&&context.active){
        const summoned=rows.some(a=>a.state?.summoning_action_id!=null&&
          !['dead','removed'].includes(a.status)&&a.state.in_reserve!==true);
        poses=summoned?await readSummonPoses():new Map();
      }
      if(rosterRead===rosterSequence&&context.active){
        summonPoses=poses;
        refreshArt(rows);
      }
      return rows;
    }
    try{return await request();}
    catch(error){
      // A transient transport failure on the history read otherwise clears
      // the entire board. Retry only this filtered GET, never a game action.
      if(context.gm||!read||!path.startsWith('combat_log?')||!(error instanceof TypeError))throw error;
      await new Promise(resolve=>setTimeout(resolve,150+Math.random()*150));
      if(!context.active)throw error;
      return request();
    }
  };
  if(context.confirm)window.askConfirm=context.confirm;
  if(context.enemyOutcome)window.aleaAskEncounterEnemyOutcome=()=>context.enemyOutcome();
  if(context.finishReason)window.aleaAskEncounterFinishReason=(...args)=>context.finishReason(...args);
  window.combatCanManage=()=>context.gm;
  // Scene replacement belongs to the standalone view. The embedded Control
  // Board controls this encounter only, including its normal finish dialog.
  let rollingOpening=false, openingError='', restartReady=false, restarting=false, restartError='';
  const restartScope=context.gm && typeof KANDRA_CAMPAIGN!=='undefined' &&
    centralCampaignId===KANDRA_CAMPAIGN &&
    ALEA_SUPABASE_CONFIG.url==='https://wkiuyklzzroavclnsxna.supabase.co';
  async function restartTestFight(){
    const available=()=>restartScope&&restartReady&&context.active&&!combatStopBusy&&
      activeCombat?.id===context.id&&activeCombat.status==='active'&&!pendingOpening();
    if(restarting||!available())return;
    restarting=true;restartError='';
    try{
      renderEncounterActions();
      const confirmed=await context.confirm('Starta om teststriden?',
        'Startpositioner, KP, PSY, hjältepoäng, ammunition och sparade föremålsladdningar återställs. Den gamla loggen sparas. Tryck på Play när du vill slå nytt initiativ.',
        'Starta om teststrid',true);
      if(!confirmed||!available())return;
      // Finish the local debounced item-use saves before restoring the
      // database checkpoint; otherwise they can replay old consumption.
      if(typeof centralSaveTimer!=='undefined'&&centralSaveTimer){
        clearTimeout(centralSaveTimer);
        centralSaveTimer=null;
        if(typeof syncCharacterToCentral==='function')for(const c of chars)await syncCharacterToCentral(c);
      }
      if(!available())return;
      const replacement=await dbJson('rpc/restart_kandra_encounter',{method:'POST',headers,
        body:JSON.stringify({p_encounter:context.id})});
      if(typeof replacement!=='string'||replacement===context.id)throw Error('Omstarten kunde inte bekräftas.');
      await context.refresh();
    }catch(error){
      // A retry is tied to the old attempt and returns its existing successor.
      restartError=error?.message||'Omstarten kunde inte bekräftas. Försök igen.';
      await context.refresh();
    }finally{restarting=false;renderEncounterActions();}
  }
  const pendingOpening=()=>activeCombat?.id===context.id&&
    !activeCombat.active_actor_id&&isGatheredBattle({...activeCombat,opening:activeCombat.settings?.opening_initiative});
  async function rollOpening(){
    if(!context.gm||!context.active||!pendingOpening()||rollingOpening)return;
    const actors=combatants.filter(combatInitiativeEligible);
    if(!actors.length)return;
    initiativeView.prepare(actors);
    window.aleaPrometheus?.prepare?.();
    const smi=Object.fromEntries(actors.map(actor=>[actor.id,
      Math.max(0,combatNumber(combatEffectiveAttribute(actor,'SMI'),combatNumber(actor.state?.smi,10)))]));
    rollingOpening=true;openingError='';window.renderCombatGmControls();
    try{
      const receipt=await dbJson('rpc/roll_prepared_adventure_opening_initiative',{method:'POST',headers,
        body:JSON.stringify({p_encounter:context.id,p_smi:smi})});
      if(!context.active)return;
      if(receipt?.status!=='resolved')throw Error('Initiativet kunde inte bekräftas.');
      await loadActiveCombat(context.id,{preserveSelectedTarget:true});
    }catch(error){
      if(context.active){
        // A lost response need not mean a lost roll. Read persisted state
        // before restoring the retry button; SQL returns the original receipt.
        await loadActiveCombat(context.id,{preserveSelectedTarget:true}).catch(()=>{});
        openingError='Kunde inte bekräfta initiativet. '+(error?.message||'Försök igen.');
      }
    }finally{rollingOpening=false;window.renderCombatGmControls();}
  }
  let presentedRound=0;
  const openingKey='alea-adventure-opening:'+String(context.id)+':'+(context.gm?'gm':'player');
  let skippedSidebarRound;
  const openingStorageKey=round=>round===1?openingKey:openingKey+':'+round;
  const alreadyPresented=round=>{
    if(presentedRound===round)return true;
    try{return Boolean(sessionStorage.getItem(openingStorageKey(round)));}catch{return false;}
  };
  if(holdSidebar)window.aleaInitiativeSidebar=(fight,actors)=>{
    if(fight?.id!==context.id)return null;
    const round=Number(fight.round_number);
    const hold=fight.status==='active'&&context.active&&context.presented&&
      (initiativeView.waiting(round)||fight.phase==='initiative'||
        (!document.hidden&&!combatDiceBusy&&round!==skippedSidebarRound&&!alreadyPresented(round)&&
         initiativeEntries(fight,actors,combatLogRows,context.gm).length>0));
    return sidebar(fight,actors,hold);
  };
  function presentOpening(){
    const round=Number(activeCombat?.round_number);
    initiativeView.reconcile(activeCombat,combatants,context.gm);
    if(!context.active||!context.presented||activeCombat?.id!==context.id||alreadyPresented(round))return;
    if(holdSidebar&&(round===skippedSidebarRound||document.hidden))return;
    const entries=initiativeEntries(activeCombat,combatants,combatLogRows,context.gm);
    if(!entries.length)return;
    if(responsive&&!combatDiceBusy){if(director)director.clear();else dice.clear();}
    if(!initiativeView.play(activeCombat,entries)){
      if(holdSidebar&&!combatDiceBusy){skippedSidebarRound=round;refreshSidebar(round);}
      return;
    }
    presentedRound=round;
    try{sessionStorage.setItem(openingStorageKey(round),'1')}catch(_){}
  }
  window.renderCombatGmControls=()=>{
    if(syncDiceTurn)syncDiceTurn(activeCombat);
    renderEncounterActions();
    turns.paint();
    if(!context.gm&&window.aleaElementals&&activeCombat?.phase==='movement'){
      const last=combatLogRows?.findLast(row=>['turn_end','turn_undo'].includes(row.event_type));
      if(last?.event_type==='turn_end'&&last.details?.new_round&&last.round_number===activeCombat.round_number)
        void window.aleaElementals.depart(last.round_number);
    }
    presentOpening();
    if(activeCombat?.id===context.id)context.reportOpening?.(context.id,Boolean(pendingOpening()));
    document.getElementById('preparedBattleOpening')?.remove();
    const board=document.querySelector('#combatBody .combat-board-wrap');
    document.getElementById('adventureMovementTerrainWarning')?.remove();
    if(board&&context.gm&&window.aleaAdventureCombatTerrain?.unavailable){
      const warning=document.createElement('p');
      warning.id='adventureMovementTerrainWarning';warning.setAttribute('role','status');
      warning.textContent='Kunde inte läsa blockerad terräng. Ladda om stridsvyn för att planera förflyttning.';
      board.before(warning);
    }
    if(board&&pendingOpening()){
      if(!rollingOpening)initiativeView.prepare(combatants.filter(combatInitiativeEligible));
      const panel=document.createElement('section');
      panel.id='preparedBattleOpening';panel.className='combat-gm-controls';
      panel.setAttribute('aria-label','Aktuell stridskarta');
      const status=document.createElement('p');status.setAttribute('role','status');
      status.textContent=openingError||'Kartan är aktuell och spelarna är samlade. Striden har inte börjat. Gör klart Taktik före Play.';
      panel.append(status);
      if(context.gm){
        const roll=document.createElement('button');
        roll.type='button';roll.className='btn primary';roll.disabled=rollingOpening;
        roll.textContent=rollingOpening?'Slår initiativ …':'▶ Play';
        roll.title='Starta striden och slå initiativ';
        roll.onclick=()=>void rollOpening();
        panel.append(roll);
      }
      board.before(panel);
    }
  };
  // The GM must be able to stop or retry even if the initiative animation
  // or turn panel cannot be painted. A retry only updates these buttons.
  function renderEncounterActions(){
    const host=document.getElementById('combatGmControls');
    if(!host||!context.gm)return;
    host.replaceChildren();
    if(activeCombat?.id!==context.id||!['active','paused'].includes(activeCombat.status)){
      host.classList.add('hidden');
      return;
    }
    host.classList.remove('hidden');
    const finish=document.createElement('button');
    finish.type='button';finish.className='btn combat-stop-btn';finish.textContent='Avsluta strid';
    finish.disabled=combatStopBusy||restarting;
    finish.onclick=()=>window.combatFinishAndRecover();
    host.append(finish);
    if(restartReady && !pendingOpening()){
      const restart=document.createElement('button');
      restart.type='button';restart.className='btn';restart.textContent=restarting?'Återställer …':'Starta om teststrid';
      restart.disabled=restarting||combatStopBusy;
      restart.onclick=()=>void restartTestFight();
      host.append(restart);
      if(restartError){
        const error=document.createElement('p');error.setAttribute('role','alert');error.textContent=restartError;host.append(error);
      }
    }
  }
  combatSelectedSceneId=null;
  window.loadCombatRuntimeBackground=async()=>{
    combatRuntimeMapUrl=context.camera?'':context.map.image_url;
    combatRuntimeMapMeta={width:context.map.width,height:context.map.height,name:context.map.name};
    combatRuntimeMapError='';
  };
  document.documentElement.classList.add('adventure-encounter-document');
  document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));
  const finish=combatFinishAndRecover;
  let finishing=false;
  window.combatFinishAndRecover=async()=>{
    if(finishing||restarting||!context.gm||(!context.active&&!context.finishingPaused)||activeCombat?.id!==context.id)return;
    finishing=true;
    context.finishing(true);
    try {
      await finish();
      if(activeCombat?.status==='completed' && String(activeCombat.id)===String(context.id)){
        if(duel||responsive){turns.stop();stopHealth();readyForLive=false;}
        // The parent survives disposal of this encounter frame.
        if(activeCombat.session_id && window.parent.aleaGroupEndings){
          window.parent.aleaGroupEndings.refresh();
          return;
        }
        document.getElementById('combatPage').classList.remove('hidden');
        const back=document.querySelector('[data-combat-close-report]');
        if(back){
          back.textContent='← Tillbaka till utforskning';
          back.onclick=context.closeReport;
          back.setAttribute('aria-label','Tillbaka till utforskning');
          document.documentElement.classList.add('adventure-encounter-report');
          window.aleaCloseEncounterReport=context.closeReport;
          context.holdReport();
          back.focus({preventScroll:true});
        }
      }
    } finally {
      finishing=false;
      context.finishing(false);
      await context.refresh();
    }
  };
  if(context.desktopMenu)connectDesktopBattle(context);
  const layout=context.camera?connectEncounterCamera(context):()=>{
    const page=document.getElementById('combatPage');
    if(!page.classList.contains('hidden'))context.height(Math.ceil(page.getBoundingClientRect().height));
  };
  if(!context.camera){
    document.getElementById('combatBody').gaia=context.gaia;
    window.aleaAdventureTacticalReadability=adventureTacticalReadability(context);
    const resize=new ResizeObserver(layout);
    resize.observe(document.getElementById('combatBody'));
    window.addEventListener('pagehide',()=>resize.disconnect(),{once:true});
  }
  const suspend=()=>{endPlayerMeter?.();director?.clear();stopAttacks?.();cinema?.shared(null);releaseTerrain();initiativeView.suspend();visuals.clear();pendingEarth=null;earth=null;edgeRequest++;arrivals=trackArrivals();syncFire(null,[]);stopHealth();turns.stop();readyForLive=false;stream?.stop();clearTimeout(refreshTimer);refreshTimer=null;travel.clear();dice.clear();combatStopPlayerSync();combatHideInitiativeLegend();combatClearDiceTag();combatFadeInitiativeDice();document.getElementById('combatPage').classList.add('hidden');};
  async function readRestartedResources(fight){
    if(fight.settings?.kandra_retry!==true || typeof chars==='undefined')return;
    const ids=new Set(combatants.filter(a=>a.source_type==='character').map(a=>a.source_id));
    const local=chars.filter(c=>ids.has(c._dbId));
    if(!local.length)return;
    const fields=['live','projectiles','equipment','weapons','armor','shields','artifacts'];
    const rows=await dbJson('characters?campaign_id=eq.'+encodeURIComponent(fight.campaign_id)+
      '&id=in.('+local.map(c=>encodeURIComponent(c._dbId)).join(',')+')&select=id,'+
      fields.map(f=>f+':data->'+f).join(','),{headers});
    // Restrict refresh to records already in this viewer's authorised roster.
    for(const c of local){
      const row=rows.find(item=>item.id===c._dbId);
      if(!row)continue;
      c.live=row.live||{};
      for(const field of fields.slice(1))c[field]=Array.isArray(row[field])?row[field]:[];
      centralCharacterSnapshots.set(c._dbId,characterSyncFingerprint(c));
    }
  }
  const resume=async()=>{
    initiativeView.prepare();
    if(rehearsal)document.addEventListener('visibilitychange',rehearsalVisible);
    rehearsalVisible();
    viewWatch?.observe(window.frameElement,{attributes:true,attributeFilter:['hidden','inert']});
    taskWatch?.observe({entryTypes:['longtask']});
    if(context.gm){clearInterval(healthTimer);healthTimer=setInterval(()=>publishHealth(!context.active),1000);}
    document.getElementById('combatPage').classList.remove('hidden');
    const connect=stream&&Promise.race([stream.start(),new Promise(resolve=>setTimeout(resolve,1200))]);
    if(!shortRoutes)await connect;
    await Promise.all([loadMovementTerrain(),turns.start(),window.aleaOpenSpell.refresh()]);
    const [fight]=await Promise.all([loadActiveCombat(context.id,{preserveSelectedTarget:true}),connect]);
    if(!fight || (context.finishingPaused ? fight.status!=='paused' :
      fight.status!=='active' || !document.querySelector('.combat-board .combat-map-svg')))throw Error('Stridsdata saknas.');
    await readRestartedResources(fight);
    if(context.active===false)suspend();else {combatStartPlayerSync();readyForLive=true;void stream?.refresh();if(nearby&&!rounds)requestAnimationFrame(warmNearby);}
  };
  const backgroundOwner=responsive&&window.aleaHostedCombatFrame?supabaseSession?.user?.id:null;
  context.attach?.({backgroundOwner,layout,applyCamera:window.combatMapApplyView,mask:window.aleaUpdateTacticalDiscovery,resume,suspend,presentOpening});
  try {
    await resume();
    if(context.gm)window.aleaReturnToExploration=()=>window.combatFinishAndRecover();
    if(restartScope)void dbJson('rpc/can_restart_kandra_encounter',{method:'POST',headers,
      body:JSON.stringify({p_encounter:context.id})}).then(allowed=>{
        restartReady=allowed===true;renderEncounterActions();
      }).catch(()=>{});
    context.ready?.();
  }catch(error){context.fail?.(error);}
}
window.aleaEnterEmbeddedEncounter=enterEmbeddedEncounter;
