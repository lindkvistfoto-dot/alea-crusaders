import {explorationPicking} from './prometheus/desktop-picking.js';
import {roomDisplay} from './prometheus/room-display.js';
import {throughWalls} from './wall-passages.js';
import './icarus.js';
import {bystridFoundation,withSceneFootprints,battleDraftRows,toBattleDraft,battleStartBlock,createBattleMapPicker,canResetBystridTest,freshTestEnemies} from './adventure-battle-setup.js';
import {createCampaignFigureSources} from './campaign-figure-sources.js';
import {figureMenu,currentEncounter,startEncounter,startPreparedEncounter,separateEncounterBoard,displayEncounter,finishPausedEncounter,syncEncounterCamera,transitionMessage} from './adventure-encounter.js';
import {readPanelTurn,renderAdventurePanels} from './adventure-panels.js';
import {campaignEncounterQuery,desktopMapModes,isGatheredBattle} from './adventure-mode-status.js';
import {createObjectEditor} from './object-library.js';
import {bindOlympus} from './olympus/map.js';
import {olympusBattle} from './adventure-encounter.js';
import './adventure-figures.css';
import './terrain-shimmer.css';
import {adventureOverviewMarker} from './adventure-overview-marker.js';
import {defaults,hexPanel,landFigure,livingHexLayer} from './living-hex.js';
import { adventureCell, adventureGrid, hexCenter, nearestHex, adventureRoute } from './adventure-hex.js';
import { mapPointer, mapScreenScale } from './polygon-edit-geometry.js';

import {syncFire} from './salamander-fire.js';
import {fireGrade,firePose,fireLight} from './salamander.js';
const table = 'adventure_map_figures';
// The exploration table contains only public piece fields. Older installations
// lack the optional footprint columns while the DEV deployment rolls out.
const columns = '*';
const sourceFields = ['character_id','npc_character_id','npc_id','monster_id'];
const ns = 'http://www.w3.org/2000/svg';
const board = document.getElementById('adventureSlBoard');
const modeSwitch=document.getElementById('adventureModeSwitch');
const status = document.getElementById('adventureFigureStatus');
const viewport = document.getElementById('mapViewport');
const page = document.getElementById('mapPage');
// One mode selector and one camera toolbar for desktop, phone and the tactical overlay.
const cameraDock=document.createElement('div');
cameraDock.className='adventure-camera-dock';
cameraDock.append(page.querySelector('.adventure-camera-tools'));
viewport.after(cameraDock);
page.querySelector('.mappage').prepend(modeSwitch);
const desktopModes=matchMedia('(min-width:1024px)');
for(const button of modeSwitch.querySelectorAll('button')){
  const label=document.createElement('span'), info=document.createElement('span'), state=document.createElement('span');
  label.dataset.modeLabel='';label.textContent=button.textContent;
  info.dataset.modeMap='';info.id='adventure-map-name-'+button.dataset.mode;info.hidden=true;
  state.dataset.modeStatus='';state.id='adventure-map-status-'+button.dataset.mode;state.hidden=true;
  button.replaceChildren(label,info,state);
}
new ResizeObserver(()=>{
  if(!modeSwitch.hidden&&desktopModes.matches)
    document.documentElement.style.setProperty('--adventure-mode-stack-height',modeSwitch.offsetHeight+'px');
}).observe(modeSwitch);
const art = () => window.aleaCombatPaperDollMap;
const controls=document.getElementById('adventureControls');
let boardOpen=false;
let view, drag, press, ghost, swallowClick = false;

function svg(tag, attrs = {}) {
  const el = document.createElementNS(ns, tag);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  return el;
}
function notice(message = '') { status.textContent = message; }
function scope(v) {
  return 'campaign_id=eq.'+v.campaign+'&session_id=eq.'+v.session+'&map_id=eq.'+v.map.id;
}
function sourceField(row) { return sourceFields.find(field => row[field]); }
function actor(row, prefix = 'map') {
  const field = sourceField(row);
  return { id: prefix+'-'+(row.character_id || row.id || row[field]), source_id:row[field], name_snapshot:row.name,
    source_type: field === 'monster_id' ? 'monster' : field === 'npc_id' ? 'npc' : 'character',
    side:field === 'monster_id' ? 'enemies' : field === 'character_id' ? 'heroes' : 'neutral',
    race:row.race, gender:row.gender };
}
function sources(category,campaign=view?.campaign) {
  return view?.campaign===campaign && view.sourceRoster ? view.sourceRoster[category]||[] : [];
}
const readFigureSources=createCampaignFigureSources({rest:(path)=>dbJson(path)});
function canReadSources(campaign){
  return Boolean(campaign&&centralCampaignId===campaign&&adventureCanManage()&&!page.classList.contains('hidden'));
}
const draftRpc=(name,body)=>dbJson('rpc/'+name,{method:'POST',body:JSON.stringify(body)});
const separateMaps=new Set();
const mapKey=(campaign,map)=>campaign+':'+map;
const battleSetup=createBattleMapPicker({onOpen:async(id,campaign)=>{
  if(!canReadSources(campaign)||!campaignMaps.some(map=>map.id===id&&map.campaign_id===campaign&&map.image_path))return;
  separateMaps.add(mapKey(campaign,id));
  boardOpen=true;
  await selectAdventureMap(id);
}});
const readDraft=v=>draftRpc('read_adventure_battle_preparation_for_map',
  {p_campaign:v.campaign,p_session:v.session,p_map:v.map.id});
function saveDraft(v,rows){
  return draftRpc('save_adventure_battle_preparation_for_map',{
    p_campaign:v.campaign,p_session:v.session,p_map:v.map.id,
    p_expected_revision:v.draft?.revision||0,p_figures:toBattleDraft(rows)
  }).then(saved=>{
    if(saved?.map_id!==v.map.id||!saved.revision)throw Error('Uppställningen kunde inte bekräftas.');
    return saved.figures;
  });
}
function applyDraftRows(v){
  if(v.draftMode)v.rows=battleDraftRows(v.draft,v.sourceRoster);
}
const hiddenDraftEnemy=row=>row.player_visible===false&&Boolean(row.monster_id)&&!row.unavailable;
function draftPlacement(v,row,q,r){
  const occupied=new Set(v.rows.filter(other=>other.id!==row.id)
    .flatMap(other=>combatFootprintCells(other).map(combatFootprintKey)));
  const cells=[];
  for(const hex of combatFootprintCells(row,q,r)){
    const point=hexCenter(v.grid,hex.q,hex.r);
    const cell=adventureCell(v.map,v.grid,point,[],row.id);
    if(!cell||occupied.has(combatFootprintKey(hex))||v.objects.blocks(point))return null;
    cells.push(cell);
  }
  return cells;
}
function startBlock(v){
  if(v.place&&!v.place.ready)return 'Öppna kartgrunden innan striden startar.';
  if(v.place&&!v.rows.some(r=>r.place_participates!==false&&r.player_visible))return 'Minst en synlig deltagare krävs.';
  const blocked=battleStartBlock({current:v.map.id===campaignActiveMapId,separate:v.draftMode,rows:v.rows,
    rosterLoaded:!!v.sourceRoster,draftError:v.draftError,revealed:v.map.fully_revealed});
  if(blocked||!v.draftMode||!v.grid)return blocked;
  for(const row of v.rows){
    if(combatFootprintCells(row).length>1&&!draftPlacement(v,row,row.q,row.r))
      return row.name+' behöver plats för hela sin hexform. Flytta figuren före Play.';
  }
  return '';
}
function tokenArt(row, width, prefix) {
  const companion=view?.companions?.find(c=>c.id===row.id&&c.here);
  if(companion){
    const pose=firePose(art()?.renderEncounterSummon,companion.pose,width,fireGrade(companion.template,companion.grade));
    if(pose)return pose;
    // Use the published spell emblem until this NPC has a standard figure.
    const spell=(typeof ruleSpells==='undefined'?[]:ruleSpells||[]).find(s=>
      combatElementalSummonDefinition(s.name)?.key===companion.template);
    const icon=combatSpellArtPath(spell?.icon_path);
    if(icon.startsWith('hermes/spell/'))return '<image href="'+escAttr(SUPABASE_URL+'/storage/v1/object/public/alea-hermes-public/'+icon)+
      '" x="'+(-width*.45)+'" y="'+(-width*.45)+'" width="'+(width*.9)+'" height="'+(width*.9)+'"/>';
  }
  try {return art()?.renderAdventureToken?.(actor(row,prefix),width) || '';}
  catch {return '';}
}
// Player rows already passed the server's discovery check. A read-only
// scale may draw them when lighting fails; it cannot authorize movement.
const figureGrid=v=>v.grid || (!v.gm ? v.projectedFigureGrid : null);
function updateOverviewMarker(v, scale=v.cameraScale) {
  v.cameraScale=scale;
  const previous=v.overview;
  const grid=figureGrid(v);
  v.overview=adventureOverviewMarker(grid?.width,scale,previous,Boolean(v.encounter||v.hex.round),grid?v.map.width/grid.size:0);
  if(v.overview && scale!==v.overviewScale){
    v.overviewScale=scale;
    v.layer.style.setProperty('--overview-marker-scale',String(1/scale));
  }
  v.layer.toggleAttribute('data-overview',v.overview);
  return Boolean(previous)!==v.overview;
}
function overviewPortrait(row) {
  if (typeof combatRowPortraitUrl!=='function') return '';
  return combatRowPortraitUrl(actor(row,'hero'),{allowCombatIcon:false}) || '';
}
function overviewMarker(row,photo){
  const group=svg('g',{class:'adventure-overview-marker'});
  group.append(svg('circle',{r:22,class:'adventure-overview-hit'}),
    svg('circle',{r:18,class:'adventure-overview-fill'}));
  const initials=svg('text',{class:'adventure-overview-initials','text-anchor':'middle',y:4});
  initials.textContent=String(row.name||'?').trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toLocaleUpperCase('sv-SE') || '?';
  group.append(initials);
  if(photo){
    const image=svg('image',{class:'adventure-overview-portrait',x:-16,y:-16,width:32,height:32,preserveAspectRatio:'xMidYMid slice'});
    image.addEventListener('load',()=>initials.setAttribute('visibility','hidden'),{once:true});
    image.setAttribute('href',photo);
    group.append(image);
  }
  group.append(svg('circle',{r:17,class:'adventure-overview-ring'}));
  if(!row.player_visible)group.append(svg('circle',{cx:13,cy:13,r:4,class:'figure-secret'}));
  return group;
}
function renderPieces(v, landingId) {
  updateOverviewMarker(v);
  const pieces = v.pending ? [...v.rows.filter(r=>r.id!==v.pending.id), v.pending] : v.rows;
  const rows=pieces.map(row=>v.draftMode||row.footprint?{...row,cells:combatFootprintCells(row)}:row);
  v.hexLayer.actors(rows,v.selected,v.hex.dispositions);
  const grid=figureGrid(v);
  if (!grid) { v.roomDisplay?.stop();syncFire(null,[]);window.aleaKartakademin?.setFire?.(v.map.id,false,[]);v.pieces.replaceChildren();return; }
  const fire=[];
  const remaining=new Map([...v.pieces.children].map(el=>[el.dataset.pieceKey,el]));
  let previous=null;
  // Depth order and stable DOM identity survive the server acknowledgement,
  // including the first hero upsert where the server allocates its row ID.
  for (const row of rows.slice().sort((a,b)=>a.r-b.r || a.q-b.q)) {
    const cells=row.cells||[row];
    const q=cells.reduce((sum,c)=>sum+c.q,0)/cells.length;
    const r=cells.reduce((sum,c)=>sum+c.r,0)/cells.length;
    const companion=v.companions?.find(c=>c.id===row.id&&c.here);
    const grade=fireGrade(companion?.template,companion?.grade);
    const [x,y]=hexCenter(grid,q,r), w=grid.width*(!grade&&row.footprint?.shape==='triangle3'?Math.sqrt(3):1);
    if(grade&&companion.pose&&(v.gm||row.player_visible!==false))fire.push(fireLight(row.id,[x,y],grid.width,grade));
    const key=row.character_id||row.id;
    const overview=Boolean(row.character_id && v.overview);
    const drawing=overview||row.place_art==='label'?'':tokenArt(row,w,row.character_id?'hero':'map');
    const piece=remaining.get(key)||svg('g',{'data-piece-key':key});
    remaining.delete(key);
    piece.dataset.figureId=row.id;
    piece.toggleAttribute('data-selected',v.selected===row.id);
    piece.setAttribute('transform','translate('+x+' '+y+')');
    const portrait=overview?overviewPortrait(row):'';
    const signature=[row.name,row.player_visible,w,drawing,overview,portrait].join('|');
    if(piece.artSignature!==signature){
      piece.artSignature=signature;
      const title=svg('title'); title.textContent=row.name+(row.player_visible?'':' · dold för spelarna');
      if(overview)piece.replaceChildren(title,overviewMarker(row,portrait));
      else {
        const face=svg('g',{'data-face':''});
        if(drawing)face.innerHTML=drawing;
        else { const label=svg('text',{'text-anchor':'middle',fill:'ivory','font-size':w*.2}); label.textContent=row.name; face.append(label); }
        piece.replaceChildren(title,svg('rect',{x:-.47*w,y:-.85*w,width:.94*w,height:w,fill:'transparent'}),face);
      }
      piece.toggleAttribute('data-concealed',!row.player_visible);
      if (!row.player_visible && !overview) piece.append(svg('circle',{class:'figure-secret',cx:w*.37,cy:w*.17,r:w*.065}));
    }
    const next=previous?previous.nextElementSibling:v.pieces.firstElementChild;
    if(piece!==next)v.pieces.insertBefore(piece,next);
    previous=piece;
    if(row.id===landingId && !overview)landFigure(piece.querySelector('[data-face]'));
  }
  window.aleaKartakademin?.setFire?.(v.map.id,false,fire);
  for(const el of remaining.values())el.remove();
  syncFire(v.pieces,v.encounter?[]:fire,v.hex.prefs.motion);
  v.roomDisplay?.sync();
}
function toolPanel(v) {
  if (v.session===undefined) return '<p>Läser spelmötet…</p>';
  if (!v.session) return '<p>Starta eller återuppta ett spelmöte för att placera figurer.</p><button class="btn" type="button" data-action="session">Öppna Spelmöte</button>';
  const choices=sources(v.category,v.campaign);
  if (!choices.some(r=>r[sourceField(r)]===v.choice)) v.choice=choices[0]?.[sourceField(choices[0])];
  const select=(value,label,selected)=>'<option value="'+escAttr(value)+'"'+(selected?' selected':'')+'>'+escAttr(label)+'</option>';
  const allowance=row=>{
    const b=v.hex.budgets[row.id];
    if(!v.hex.round||!b)return '';
    const remaining=Math.max(0,b.max-b.spent);
    const keeps=combatDestinationKeepsAction({movement_max:b.max,movement_remaining:remaining},0);
    return ' · Förflyttning '+remaining+' / '+b.max+(keeps?' · Handling kvar':' · Hel förflyttning');
  };
  const disposition=row=>{
    if(v.draftMode||row.character_id)return '';
    const tone=v.hex.dispositions?.[row.id]||(row.monster_id?'ruby':'amber');
    return '<label>Tillhörighet (SL)<select data-disposition="'+escAttr(row.id)+'">'+
      [['sapphire','Allierad'],['amber','Neutral'],['ruby','Fientlig'],['unknown','Okänd']].map(([value,label])=>select(value,label,value===tone)).join('')+'</select></label>';
  };
  const list=v.rows.map(r=>'<div class="slcb-visibility-row" data-instance="'+escAttr(r.id)+'"><span><b>'+escAttr(r.name)+(r.unavailable?' · saknas i kampanjens register':'')+'</b><small>Hex '+r.q+', '+r.r+allowance(r)+' · '+(r.player_visible?'Synlig':'Dold')+'</small></span>'+disposition(r)+'<div>'+
    '<button type="button" class="btn" data-action="move"'+(r.unavailable?' disabled':'')+'>Flytta</button> <button type="button" class="btn" data-action="visibility"'+(r.unavailable?' disabled':'')+'>'+(r.player_visible?'Dölj':'Visa')+'</button> <button type="button" class="btn" data-action="remove">Ta bort från kartan</button></div></div>').join('');
  const catalog=v.sourceRoster?'':v.sourceError?'Figurregistret kunde inte läsas. Öppna kartan på nytt.':'Läser den här kampanjens figurer…';
  return (catalog?'<p role="status">'+catalog+'</p>':'')+'<div class="figure-picker"><label>Typ<select data-field="category">'+[['character','Rollpersoner'],['npc','SLP'],['monster','Fiender i kampanjen']].map(([key,label])=>select(key,label,v.category===key)).join('')+'</select></label>'+
    '<label>Figur<select data-field="choice">'+choices.map(r=>select(r[sourceField(r)],r.name,r[sourceField(r)]===v.choice)).join('')+'</select></label>'+
    (v.category==='character'?'':'<label><input type="checkbox" data-field="hidden"'+(v.hidden?' checked':'')+'> Dold för spelarna</label>')+
    '<button type="button" class="btn" data-action="place"'+(!choices.length||!v.ready||!v.grid||v.draftError||v.busy?' disabled':'')+'>Placera på kartan</button></div>'+
    (list?'<h4>På kartan</h4><div class="slcb-visibility-list">'+list+'</div>':'');
}
function renderModes(v) {
  const desktop=desktopModes.matches;
  const mobileControls=Boolean(v?.gm && v.session && ((v.hexLoaded && v.grid) || v.encounter));
  modeSwitch.hidden=desktop ? page.classList.contains('hidden') || !centralCampaignId : !mobileControls;
  const local=v?.encounter || v?.pausedEncounter || v?.hex.round
    ? {map_id:v.separateBoard?.map.id||v.map.id,status:v.pausedEncounter?'paused':'active',
      ...(v.gathered?{phase:'initiative',round_number:1,opening:true}:{})} : null;
  const modes=desktop ? desktopMapModes({maps:campaignMaps.filter(m=>v?.gm || m.player_visible),campaign:centralCampaignId,
    explorationId:campaignActiveMapId,session:v?.session,rows:v?.modeEncounters,local}) : null;
  const battleHere=Boolean(v?.encounter || v?.hex.round);
  for(const button of modeSwitch.querySelectorAll('button[data-mode]')){
    const battle=button.dataset.mode==='battle',selected=battle===battleHere;
    const target=battle ? modes?.battleMap : campaignActiveMapId;
    const alreadyMounted=battle && target===v?.separateBoard?.map.id;
    const other=desktop && target && !alreadyMounted && target!==v?.map.id &&
      campaignMaps.some(m=>m.id===target && (m.player_visible || v?.gm));
    button.querySelector('[data-mode-label]').textContent=battle ? (!desktop&&v?.pausedEncounter?'Återuppta strid':'Strid') : 'Utforskning';
    const map=button.querySelector('[data-mode-map]'), badge=button.querySelector('[data-mode-status]');
    button.setAttribute('aria-label',battle ? (v?.pausedEncounter&&!other&&v.gm?'Återuppta strid':'Strid') : 'Utforskning');
    if(desktop)button.setAttribute('aria-describedby',map.id+' '+badge.id);
    else button.removeAttribute('aria-describedby');
    map.hidden=!desktop;map.textContent=desktop?(battle?modes.battle:modes.explore):'';
    const state=battle ? (desktop?modes?.battleState:v?.gathered?'gathered':'') : '';
    badge.hidden=!state;badge.textContent=state==='active'?'Pågår':state==='paused'?'Pausad':state==='gathered'?'Inväntar Play':'';
    button.dataset.battleState=state||'';
    button.dataset.targetMap=other?target:'';
    button.setAttribute('aria-pressed',String(selected&&!other));
    button.disabled=Boolean(v?.busy || (!other && (!mobileControls || selected || !v?.ready)));
  }
}
function refreshModeEncounters(v) {
  if(!desktopModes.matches||!v?.session||v.modeReading)return;
  const session=v.session,campaign=v.campaign;
  const job=dbJson(campaignEncounterQuery(campaign,session),{headers:{'x-client-info':'alea-adventure-combat'}});
  v.modeReading=job;
  void job.then(rows=>{
    if(view===v && v.session===session && v.modeReading===job){v.modeEncounters=rows;renderModes(v);}
  }).catch(()=>{
    if(view===v && v.session===session && v.modeReading===job){v.modeEncounters=null;renderModes(v);}
  }).finally(()=>{if(v.modeReading===job)v.modeReading=null;});
}
desktopModes.addEventListener('change',()=>{renderModes(view);refreshModeEncounters(view);});
function companions(v,op,params={}){
  return draftRpc('adventure_companions',{board:v.map.id,sess:v.session,op,params});
}
function companionPanel(v){
  if(!v?.session||v.encounter||v.pausedEncounter||v.draftMode)return '';
  const rows=(v.companions||[]).filter(c=>v.gm||c.here);
  if(!rows.length)return '';
  return '<section class="slcb-module"><h3>Framkallade SLP</h3>'+rows.map(c=>
    '<div class="slcb-visibility-row"><span><b>'+escAttr(c.name)+'</b> · '+escAttr(c.caster||'SL')+
    ' · '+(c.remaining==null?'SL avgör tiden':Number(c.remaining)+' SR kvar')+(c.here?'':' · utanför kartan')+'</span>'+
    (v.gm||c.owned?'<button type="button" class="btn" data-companion="'+c.id+'">'+
      (v.placingCompanion===c.id?'Avbryt':v.gm?'Placera här':'Flytta en hex')+'</button>':'')+
    (v.gm?'<button type="button" class="btn" data-dismiss-companion="'+c.id+'">Skicka bort</button>':'')+'</div>').join('')+
    (v.gm?'<p>Vid fri utforskning anger du hur många SR som gått för alla framkallade varelser utanför strid.</p>'+
      '<label>Förfluten tid i SR <input data-elapsed type="number" min="1" max="9999" value="1"></label>'+
      '<button class="btn" type="button" data-advance-companions>Räkna av tid</button>':'')+'</section>';
}
async function companionChange(v,run){
  if(v.busy)return;
  v.busy=true;
  try{await run();notice();}
  catch(error){notice(error.message||'Kunde inte uppdatera varelsen.');}
  finally{v.busy=false;v.placingCompanion=null;if(view===v)await readRows(v);}
}
function renderBoard(v) {
  displayEncounter(v);
  v?.roomDisplay?.sync();
  renderAdventurePanels(v);
  renderModes(v);
  v?.olympus?.update();
  const owner=canManageCampaignMaps();
  const context=adventurePlayerPreview?'Spelarvy':v?.map.name||'Karta';
  const scenes=v?.gm&&!v.rows.length?(v.scenes||[]):[];
  const selectScene=scenes.length?'<label>Startpositioner<select data-field="seedScene"><option value="">Välj stridsscen</option>'+
    scenes.map(scene=>'<option value="'+escAttr(scene.id)+'" '+(v.seedScene===scene.id?'selected':'')+'>'+escAttr(scene.name)+'</option>').join('')+
    '</select></label>'+(v.draftMode?'<button type="button" class="btn" data-action="load-positions" '+(!v.seedScene||v.busy?'disabled':'')+'>Läs in startpositioner</button>':''):'';
  const blocked=v?.gm?startBlock(v):'';
  const hiddenEnemyCount=v?.gm?v.rows.filter(hiddenDraftEnemy).length:0;
  const hiddenNotice=hiddenEnemyCount
    ?'<p role="status">Dolda fiender slår inte initiativ. Visa dem före Play om de ska agera i första rundan.</p>'+
      (v.draftMode?'<button class="btn" type="button" data-action="reveal-draft-enemies" '+(v.busy?'disabled':'')+'>Visa dolda fiender ('+hiddenEnemyCount+')</button>':'')
    :'';
  const resetTestButton=canResetBystridTest(v,window.ALEA_SUPABASE_CONFIG?.url)?
    '<button class="btn" type="button" data-action="reset-bystrid-test">Återställ teststrid</button>':'';
  const fightButton=v?.gm && v.ready && v.session && !v.encounter && !v.pausedEncounter && v.grid ?
    selectScene+hiddenNotice+(blocked?'<p role="status">'+escAttr(blocked)+'</p>':'')+
    '<button class="btn primary" type="button" data-action="start-encounter" '+(v.busy||blocked?'disabled':'')+'>▶ Play · Starta strid</button>'+resetTestButton:'';
  const finishButton=v?.gm&&v.pausedEncounter?'<button class="btn" type="button" data-action="finish-paused-encounter" '+(v.busy?'disabled':'')+'>Avsluta pausad strid</button>':'';
  const setupButton=adventureCanManage()&&!v?.place?'<button class="btn" type="button" data-action="prepare-battle-map">Öppna stridskarta</button>':'';
  const content='<div data-map-controls></div>'+(v?.place&&v.gm?window.aleaPlaces.controls(v):'')+fightButton+finishButton+setupButton+companionPanel(v)+(v?.gm?'<section class="slcb-module"><button class="btn" type="button" data-objects-toggle aria-expanded="'+Boolean(v.objects?.active)+'">'+(v.objects?.active?'Avsluta objektredigering':'Objekt')+'</button><div data-object-panel></div></section><section class="slcb-module"><h3>Figurer</h3>'+toolPanel(v)+'</section>'+(v.session&&v.hexLoaded?hexPanel(v.hex):''):'');
  const html=owner?slControlBoardHtml({open:boardOpen,panelId:'adventureFigurePanel',toggle:'aleaAdventureFigures.toggle()',context,panel:boardOpen?content:''}):'<div data-map-controls></div>'+companionPanel(v);
  if(board.htmlSignature!==html){
    const hexExpanded=board.querySelector('.hex-settings details')?.open;
    if(board.contains(controls))board.after(controls);
    board.innerHTML=html;board.htmlSignature=html;
    if(hexExpanded)board.querySelector('.hex-settings details')?.setAttribute('open','');
    board.querySelector('[data-map-controls]')?.append(controls);
  }
  const objectHost=board.querySelector('[data-object-panel]');
  if(objectHost&&v?.objects){
    objectHost.hidden=!v.objects.active;
    if(!objectHost.contains(v.objects.panel))objectHost.append(v.objects.panel);
  }
  controls.hidden=owner&&!boardOpen;
  const preview=document.getElementById('adventurePreview');
  preview.classList.toggle('hidden',!owner);
  preview.textContent=adventurePlayerPreview?'Återgå till SL-vy':'Visa spelarvy';
  preview.setAttribute('aria-pressed',String(adventurePlayerPreview));
  const picker=document.getElementById('adventureZoomPreset');
  const diorama=picker.querySelector('option[value="gaia"]');
  if(v?.gaia&&!v.separateBoard){
    if(!diorama)picker.add(new Option('Diorama · 35°','gaia'));
  }else diorama?.remove();
  for(const option of picker.options){
    const missing=option.value==='room'&&!mapSelectedAreaId?'Välj ett rum':option.value==='group'&&!v?.rows.some(r=>r.character_id)?'Placera en rollperson':option.value==='person'&&!v?.rows.some(r=>r.id===v.selected)?'Välj en figur':'';
    option.disabled=!!option.value&&(!v||!!missing);
    option.label=option.textContent+(missing?' · '+missing:'');
  }
}
function toggle() {boardOpen=!boardOpen;if(!boardOpen)view?.objects?.closeLibrary();renderBoard(view);}
function selectPiece(v,id){v.selected=id;renderPieces(v);renderBoard(v);}
function zoomTo(mode){
 const v=view;if(!v||!mode)return;
 if(mode==='all'){resetMapView();return;}
 if(mode==='gaia'&&v.gaia&&!v.separateBoard){
   const {width,height}=v.gaia;
   const scale=.75*Math.min(viewport.clientWidth,viewport.clientHeight)/Math.hypot(width,height);
   if(!(scale>0&&Number.isFinite(scale)))return;
   figureMenu.restoreCamera({camera:'low',yaw:Math.PI/5,pitch:35});
   Object.assign(mapView,{fitted:false,scale,x:-width*scale/2,y:-height*scale/2});
   applyMapTransform();
   return;
 }
 const grid=figureGrid(v)||adventureGrid(v.map,null);
 const selected=v.rows.find(r=>r.id===v.selected),room=campaignMapAreas.find(a=>a.id===mapSelectedAreaId);
 const d=room?.shape_data;
 const roomPoints=room?.shape_type==='rect'?[[d.x,d.y],[d.x+d.width,d.y+d.height]]:d?.points||[];
 const group=v.rows.filter(r=>r.character_id).map(r=>hexCenter(grid,r.q,r.r));
 let points=mode==='room'?roomPoints:mode==='group'?group:selected?[hexCenter(grid,selected.q,selected.r)]:[];
 if(mode==='battle'&&!points.length)points=group.length?group:roomPoints;
 if(mode==='battle'&&!points.length)points=[[-mapView.x/mapView.scale,-mapView.y/mapView.scale]];
 if(!points.length)return;
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 const pad=mode==='room'?grid.width*.35:grid.width;
 const span=mode==='battle'?grid.width*9:mode==='person'?grid.width*4:0;
 const width=span||Math.max(grid.width*2,x1-x0+2*pad),height=span||Math.max(grid.pitch*2,y1-y0+2*pad);
 const scale=Math.min(6,viewport.clientWidth/width,viewport.clientHeight/height);
 mapView.fitted=false;mapView.scale=scale;mapView.x=-(x0+x1)*scale/2;mapView.y=-(y0+y1)*scale/2;applyMapTransform();
}
document.getElementById('adventureZoomPreset').addEventListener('change',e=>{zoomTo(e.target.value);e.target.value='';});
function close(resetSetup=true) {
  syncFire(null,[]);
  if(view?.passages?.length)window.aleaKartakademin?.setPassages?.(view.map.id,[]);
  if(view)window.aleaKartakademin?.setFire?.(view.map.id,false,[]);
  if(resetSetup){battleSetup.close();separateMaps.clear();}
  cancel();
  clearInterval(view?.encounterTimer);
  releaseSeparateBoard(view);
  view?.olympus?.destroy();
  view?.picking?.destroy();
  view?.roomDisplay?.destroy();
  view?.hexLayer.destroy();view?.objects?.destroy();
  view?.layer.remove(); view=null;
  transitionMessage();renderBoard(null); notice();
}
function sync(map) {
  battleSetup.closeIfOutOfScope(adventureCanManage()?centralCampaignId:null);
  if (!map?.image_url || !centralCampaignId || page.classList.contains('hidden')) { if(view)close(false);else renderBoard(null); return; }
  const gm=adventureCanManage(), campaign=centralCampaignId;
  if (view?.map.id===map.id && view.gm===gm && view.campaign===campaign) { view.map=map;renderBoard(view);return; }
  // Keep the windows only on a direct switch between maps owned by the
  // same GM in this campaign. The previous map is scrubbed synchronously.
  const reuse=gm&&view?.campaign===campaign&&view.olympus?.handoff(supabaseSession?.user?.id);
  close(false);
  const layer=svg('svg',{class:'adventure-figure-layer',width:'100%',height:'100%'});
  const bounds=svg('svg',{width:map.width,height:map.height,overflow:'hidden'});
  const lights=svg('g'),pieces=svg('g');
  const hexLayer=livingHexLayer(lights,map,gm);
  bounds.append(lights,pieces); layer.append(bounds); viewport.append(layer);
  view={map,campaign,gm,layer,pieces,lights,hexLayer,hex:{prefs:{...defaults},round:0,epoch:0,budgets:{}},session:undefined,rows:[],open:false,ready:false,version:0,category:'character',hidden:true,prepared:new Set()};
  const v=view;
  v.selectFigure=id=>selectPiece(v,id);
  v.focusCamera=key=>{
    if(key==='KeyG')return zoomTo('group');
    const row=v.rows.find(r=>r.id===v.selected);
    const grid=figureGrid(v);
    if(!row||!grid)return;
    const [x,y]=hexCenter(grid,row.q,row.r);
    mapView.fitted=false;mapView.x=-x*mapView.scale;mapView.y=-y*mapView.scale;
    applyMapTransform();
  };
  if(figureMenu){
    v.picking=explorationPicking(viewport,v,{
      grid:()=>figureGrid(v),areas:()=>campaignMapAreas,
      allowed:()=>view===v&&v.ready&&!v.encounter&&!v.objects?.active&&!drag&&!press&&
        !v.placingCompanion&&!window.aleaDetailMaps?.picking()&&!page.classList.contains('hidden'),
      canMove:row=>ready(v)&&v.hexLoaded&&!v.pausedEncounter&&!row.unavailable,
      move:row=>arm(row),zoom:()=>zoomTo('person'),
      center:(x,y)=>{
        mapView.fitted=false;mapView.x=-x*mapView.scale;mapView.y=-y*mapView.scale;applyMapTransform();
      },
      inspect:area=>openMapLocationInfoByArea(area.id)
    });
    const user=supabaseSession?.user?.id;
    if(gm&&user){
      v.olympus=bindOlympus({v,user,reuse,anchor:modeSwitch,viewport,menu:figureMenu,sourceField,
        battle:()=>olympusBattle(v),portrait:overviewPortrait,
        mutateFigure:(id,action)=>changeFigure(v,id,action),
        command:cmd=>olympusCommand(v,cmd),startReason:()=>startBlock(v),
        ready:()=>ready(v),idle:()=>!press&&!drag,
        authorized:()=>view===v&&v.gm&&user===supabaseSession?.user?.id&&
          v.map.id===activeCampaignMap?.id&&canReadSources(v.campaign),
        begin(ticket,point){
          if(!ticket.valid()||!begin(v,ticket.source.row,point?'native':'armed',point,null))return false;
          drag.ticket=ticket;
          ghost.style.opacity='.76';
          const token=drag;
          // Start with the fallback immediately, even when the art is cold.
          if(!token.row.id)void prepare(v,[token.row]).then(()=>{
            if(drag!==token||!ticket.valid())return;
            const drawing=tokenArt(token.row,100,'lift');
            if(drawing)ghost.innerHTML=drawing;
          }).catch(()=>{});
          if(!point)viewport.scrollIntoView({block:'nearest',behavior:'instant'});
          return true;
        },
        move(ticket,point){
          if(drag?.ticket!==ticket)return;
          drag.point=point;updatePointer();
        },
        release(ticket){
          if(drag?.ticket!==ticket||!ticket.valid())return ticket.cancel();
          if(drag.search){drag.released=true;return;}
          void persist();
        },
        clear(ticket){if(drag?.ticket===ticket)cancel();}
      });
    }
    v.gaia=bystridFoundation(v.map,v.campaign,window.ALEA_SUPABASE_CONFIG?.url);
    v.roomDisplay=roomDisplay(v,{menu:figureMenu,viewport,grid:()=>figureGrid(v),
      current:()=>view===v&&v.gm===adventureCanManage()&&v.campaign===centralCampaignId&&!page.classList.contains('hidden'),
      areas:()=>campaignMapAreas,center:()=>resetMapView(),
      day:()=>typeof campaignDayState!=='undefined'&&campaignDayState?.campaign_id===v.campaign?
        campaignDayState.time_of_day:undefined});
  }
  v.reportOpening=(id,gathered)=>{
    if(view!==v||v.encounter!==id||v.gathered===gathered)return;
    v.gathered=gathered;renderModes(v);
  };
  if(!gm){
    v.observeEncounter=row=>observePlayerEncounter(v,row);
    v.encounterTimer=setInterval(()=>void followPlayerEncounter(v),5000);
  }
  v.objects=createObjectEditor({map,parent:bounds,before:lights,live:true,manager:gm,areas:()=>campaignMapAreas,
    onPassages:passages=>{
      if(view!==v)return;
      v.passages=passages;
      if(v.grid)setGeometry(v.map,v.config,true);
      window.aleaKartakademin?.setPassages?.(v.map.id,passages);
    },
    getScale:()=>Number(v.config?.pixelsPerMeter)||Number(v.map.pixels_per_meter)||0,onEnter:cancel,
    onPick:()=>viewport.scrollIntoView({block:'nearest'})});
  syncCamera();renderBoard(view);
  if(gm)void readFigureSources(campaign).then(roster=>{
    if(view!==v||!canReadSources(campaign))return;
    v.sourceRoster=roster;applyDraftRows(v);renderPieces(v);renderBoard(v);
    return prepare(v,[...v.rows,...roster.character]);
  }).catch(()=>{
    if(view!==v||!canReadSources(campaign))return;
    v.sourceError=true;renderBoard(v);
  });
  void refresh();
}
function syncCamera() {
  if (!view) return;
  const {width,height,x,y,scale} = adventureCameraFrame();
  if (!width || !height) return;
  view.layer.setAttribute('viewBox', [-x/scale,-y/scale,width/scale,height/scale].join(' '));
  if(updateOverviewMarker(view,scale))renderPieces(view);
  view.objects?.syncEyes();
  view.roomDisplay?.sync();
  syncEncounterCamera();
  updatePointer();
}
function setGeometry(map,config,force=false) {
  if (view?.map.id!==map.id) return;
  if (!force && view.grid && view.config===config && view.scale===map.pixels_per_meter) return;
  view.config=config; view.scale=map.pixels_per_meter; view.grid=adventureGrid(map,throughWalls(map,config,view.passages,'movement'));
  view.hexLayer.update(view);view.objects.updateScale();renderPieces(view);renderBoard(view);updatePointer();
}
function geometryError(map) {
  if(view?.map.id!==map.id)return;
  cancel();view.grid=null;view.hexLayer.update(view);renderPieces(view);renderBoard(view);
  if(view.gm)notice('Kartans placeringsyta kunde inte läsas.');
}
async function prepare(v,rows) {
  if (!rows.length)return;
  // Figure art is optional; a failed fetch is not a map/roster failure.
  const renderer=art();
  if(!renderer?.loadMapTokens)return;
  try {await (v.artReady ??= renderer.loadMapTokens());}
  catch {v.artReady=null;return;}
  if(view!==v)return;
  const fresh=rows.filter(row=>{
    const key=sourceField(row)+':'+row[sourceField(row)];
    if(v.prepared.has(key))return false;
    v.prepared.add(key);return true;
  });
  if(fresh.length){
    const activeSources=fresh.map(row=>row.npc_id?campaignNpcs.find(n=>n.id===row.npc_id):
      row.monster_id?campaignMonsters.find(m=>m.id===row.monster_id):null).filter(Boolean);
    if(activeSources.length){try {await preloadNpcPortraits(activeSources);}catch{/* Draw the basic marker. */}}
    if(view!==v)return;
    await Promise.all(fresh.map(async row=>{
      try {await renderer.prepareAdventureToken(actor(row));}
      catch {const field=sourceField(row);v.prepared.delete(field+':'+row[field]);}
    }));
  }
  if(view===v && fresh.length)renderPieces(v);
}
// Signals reconcile map discovery too. Follow the shared encounter independently
// when a missed signal or a slow raster refresh would leave the player in the old mode.
function observePlayerEncounter(v,row){
  if(view!==v || !v.ready || !v.session)return;
  v.lastEncounterRead=performance.now();
  if((row?.id??null)!==(v.encounter||v.pausedEncounter||null) ||
    (row?.status==='paused')!==Boolean(v.pausedEncounter))return readRows(v,row?.id&&!row.map_id?undefined:row);
}
async function followPlayerEncounter(v){
  if(view!==v || !v.ready || !v.session || v.checkingEncounter || document.hidden ||
    performance.now()-(v.lastEncounterRead??0)<8000)return;
  const session=v.session,version=v.version;
  v.checkingEncounter=true;
  try{
    refreshModeEncounters(v);
    const row=await currentEncounter(v);
    if(view!==v || v.session!==session || v.version!==version)return;
    await observePlayerEncounter(v,row);
  }catch{/* Normal map reconciliation and the next status read can recover. */}
  finally{v.checkingEncounter=false;}
}
function releaseSeparateBoard(v){
  if(v?.separateBoard&&!v.gm)URL.revokeObjectURL(v.separateBoard.map.image_url);
  if(v)v.separateBoard=null;
}
async function readRows(v,knownEncounter) {
  const version=++v.version;
  if(!v.session)return;
  refreshModeEncounters(v);
  try {
    const [companionsHere,hex,encounter,exploration,draftResult]=await Promise.all([
      companions(v,'list').catch(()=>[]),hexRead(v),knownEncounter===undefined?currentEncounter(v):knownEncounter,v.gm?dbJson(table+'?'+scope(v)+'&select='+columns+'&order=r,q'):dbJson('rpc/read_adventure_player_figures',{method:'POST',body:JSON.stringify({p_map_id:v.map.id,p_session_id:v.session})}),v.gm?readDraft(v).then(draft=>({draft})).catch(error=>({error})):null]);
    if(view!==v||v.version!==version)return;
    v.companions=Array.isArray(companionsHere)?companionsHere:[];
    const info=draftResult?.draft?.map_id===v.map.id?draftResult.draft:null;
    v.place=info?.placeMode?info:null;
    if(v.place){v.scenes=null;v.seedScene=null;}
    v.draft=v.place?null:info;
    const picked=separateMaps.has(mapKey(v.campaign,v.map.id));
    v.draftMode=v.gm&&!v.place&&Boolean(v.draft||(!exploration.length&&picked));
    v.draftError=Boolean(v.gm&&draftResult?.error);
    if(v.gm&&!v.place&&!draftResult?.error&&(v.draftMode||!exploration.length)&&!v.scenes){
      const scenes=await dbJson('campaign_combat_scenes?campaign_id=eq.'+v.campaign+'&map_id=eq.'+v.map.id+
        '&select=id,name,slots:campaign_combat_scene_combatants(source_type,source_id,footprint:state->footprint)&order=name');
      if(view!==v||v.version!==version)return;
      v.scenes=scenes;
    }
    if(v.draftMode)v.draft=withSceneFootprints(v.draft,v.scenes,v.seedScene);
    const rows=v.draftMode?battleDraftRows(v.draft,v.sourceRoster):exploration;
    const separate=await separateEncounterBoard(v,encounter);
    if(view!==v||v.version!==version){
      if(separate&&!v.gm&&separate.map.image_url!==v.separateBoard?.map.image_url)URL.revokeObjectURL(separate.map.image_url);
      return;
    }
    if(v.separateBoard?.id!==separate?.id)releaseSeparateBoard(v);
    v.separateBoard=separate;
    // Older map visits may already have a scoped encounter and saved tactical
    // round. Keep their pause/resume path. New map fights enter via the Board.
    const turn=!v.draftMode&&!encounter && rows.length ? await readPanelTurn(v,rows).catch(()=>({unavailable:true})) : null;
    if(view!==v||v.version!==version)return;
    if(v.ready && (v.encounter||v.pausedEncounter||encounter) &&
      (v.encounter!==encounter?.id || encounter?.status==='paused'))mapView.fitted=false;
    v.lastEncounterRead=performance.now();
    v.panelTurn=turn;
    if(!encounter && (v.encounter||v.pausedEncounter))window.aleaGroupEndings?.refresh();
    v.pausedEncounter=encounter?.status==='paused'?encounter.id:null;
    v.encounter=v.pausedEncounter?null:encounter?.id;
    if(v.encounter)v.picking?.clear();
    v.gathered=isGatheredBattle(encounter);
    const previous=v.rows;
    v.rows=rows;setHex(v,hex);v.ready=true;
    v.layer.toggleAttribute('data-gm',v.gm);
    renderPieces(v);renderBoard(v);
    if(!v.gm)for(const row of rows){
      const before=previous.find(r=>r.id===row.id),trail=hex?.trails?.[row.id];
      if(before&&trail?.length>1&&before.q===trail[0][0]&&before.r===trail[0][1]&&(before.q!==row.q||before.r!==row.r))
        animateMove(v,before,trail.slice(1).map(([q,r])=>({q,r})));
    }
    await prepare(v,v.gm?[...rows,...sources('character')]:rows);
  } catch(error) {
    if(view!==v||v.version!==version)return;
    cancel();releaseSeparateBoard(v);v.ready=false;v.rows=[];v.layer.removeAttribute('data-gm');renderPieces(v);renderBoard(v);
    notice('Figurerna kunde inte läsas. '+error.message);
  }
}
function sessionChanged(campaign,id) {
  const v=view;
  if (!v||v.campaign!==campaign||v.session===id)return;
  v.picking?.clear();cancel();notice();releaseSeparateBoard(v);v.hexLoaded=false;v.place=null;v.draft=null;v.draftMode=false;v.draftError=false;v.session=id;v.modeReading=null;v.modeEncounters=null;v.encounter=null;v.pausedEncounter=null;v.gathered=false;setHex(v,null);v.pending=null;v.busy=false;v.ready=false;v.rows=[];v.layer.removeAttribute('data-gm');
  renderPieces(v);renderBoard(v);v.reading=readRows(v);
}
async function refresh() {
  const v=view;if(!v)return;
  const previous=v.session;
  try {
    const session=await window.aleaReadAdventureSession();
    if(view!==v)return;
    sessionChanged(v.campaign,session?.status==='active'?session.id:null);
    if(previous===v.session && !v.busy) await readRows(v);
    else await v.reading;
  } catch(error) {
    if(view===v){sessionChanged(v.campaign,null);notice('Spelmötet kunde inte läsas. '+error.message);}
  }
}
function stopPress() {
  clearTimeout(press?.timer);
  if(press?.loading)notice();
  press=null;
}
function cancel() {
  const ticket=drag?.ticket;
  stopPress();drag?.v.hexLayer.clear();ghost?.remove();ghost=null;drag=null;
  ticket?.cancel();
  if(status.querySelector('[data-cancel]'))notice();
}
function hexRead(v){
  return dbJson('rpc/read_adventure_hex',{method:'POST',body:JSON.stringify({p_map:v.map.id,p_session:v.session,p_manager:v.gm})});
}
function setHex(v,state){
  v.hexLoaded=Boolean(state&&Number.isInteger(state.epoch));
  const size=state?.gridPixelsPerMeter;
  v.projectedFigureGrid=!v.gm && Number.isFinite(size) && size>0
    ? adventureGrid(v.map,{pixelsPerMeter:size}) : null;
  v.hex={round:0,epoch:0,budgets:{},...state,prefs:{...defaults,...state?.prefs}};
  v.hexLayer.update(v);
}
function hexCommand(v,action,values={}){
  return dbJson('rpc/command_adventure_hex',{method:'POST',body:JSON.stringify({p_map:v.map.id,p_session:v.session,p_epoch:v.hex.epoch,p_action:action,p_values:values})});
}
async function command(v,action,values){
  if(!ready(v)||!v.hexLoaded)return;
  const session=v.session;
  cancel();v.busy=true;renderBoard(v);
  try{
    const state=await hexCommand(v,action,values);
    if(view!==v||v.session!==session)return;
    if(action==='end'){
      boardOpen=false;renderBoard(v);viewport.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    setHex(v,state);
  }
  catch(e){if(view===v)notice(e.message);}
  finally{if(view===v&&v.session===session){v.busy=false;await readRows(v);}}
}
function animateMove(v,row,path){
  if(!v.grid)return; // The movement animation needs the real geometry.
  v.hexLayer.travel(row,path,v.pieces.querySelector('[data-figure-id="'+CSS.escape(row.id)+'"]'));
}
function ready(v) {return v && v.gm && (!v.place||v.place.ready) && v.ready && v.grid && v.session && !v.busy && !v.draftError && canReadSources(v.campaign);}
function existing(v,row) {return row.id ? row : row.character_id ? v.rows.find(r=>r.character_id===row.character_id) : null;}
function begin(v,row,mode,point,pointerId) {
  if(v.objects?.active){v.objects.editing(false);renderBoard(v);}
  if(!ready(v)||!row||row.unavailable||!v.hexLoaded||v.encounter||v.pausedEncounter)return false;
  cancel();
  const placed=existing(v,row);
  if(v.draftMode&&!placed){
    const draft=withSceneFootprints({figures:toBattleDraft([row])},v.scenes,v.seedScene);
    row={...row,footprint:draft.figures[0].footprint};
  }
  const drawing=tokenArt(placed||row,100,'lift');
  drag={v,row:placed||row,mode,point,pointerId,cell:null};
  ghost=svg('svg',{class:'adventure-figure-ghost',viewBox:'-100 -145 200 200','aria-hidden':'true'});
  if(drawing)ghost.innerHTML=drawing;
  else {
    const label=svg('text',{'text-anchor':'middle',y:-42,fill:'ivory','font-size':16});
    label.textContent=row.name;
    ghost.append(svg('circle',{cy:-49,r:29,fill:'#16120e',stroke:'#c7a466','stroke-width':3}),label);
  }
  ghost.style.display='none';document.body.append(ghost);
  if(mode==='armed') {
    notice(row.name+' · Tryck på en ledig hex.');
    const button=document.createElement('button');button.type='button';button.className='smallbtn';button.dataset.cancel='';button.textContent='Avbryt';button.onclick=cancel;status.append(button);
  }
  updatePointer();return true;
}
function updatePointer() {
  if(!drag?.point||!ghost)return;
  const {v,point,row}=drag;
  if(!ready(v)||(drag.ticket&&!drag.ticket.valid())){cancel();return;}
  const over=!point.olympusMap&&viewport.contains(document.elementFromPoint(point.clientX,point.clientY));
  const at=point.olympusMap||(over?mapPointer(point,v.layer):null);
  const width=over?v.grid.width*mapScreenScale(v.layer).scaleX:54;
  ghost.style.display=over||drag.mode==='held'?'block':'none';
  ghost.style.width=width*2+'px';ghost.style.height=width*2+'px';
  ghost.style.transform='translate3d('+(point.clientX-width)+'px,'+(point.clientY-width*1.45-4)+'px,0)';
  const axial=nearestHex(v.grid,at),key=axial?axial.q+','+axial.r:null;
  if(key===drag.targetKey)return;
  drag.targetKey=key;drag.cell=null;drag.route=null;drag.search=null;
  v.hexLayer.clear();if(!axial)return;
  const token=drag,cell=adventureCell(v.map,v.grid,at,v.rows,row.id);
  const [x,y]=hexCenter(v.grid,axial.q,axial.r);
  token.rejected={x,y};
  const invalid=()=>v.hexLayer.route([{...axial,x,y}],false);
  if(!cell||v.objects.blocks([cell.x,cell.y])){invalid();return;}
  if(v.draftMode){
    const cells=draftPlacement(v,row,cell.q,cell.r);
    if(!cells){invalid();return;}
    drag.cell=cell;drag.route=[cell];v.hexLayer.route(cells);return;
  }
  if(!row.id){drag.cell=cell;drag.route=[cell];v.hexLayer.route([cell]);return;}
  const budget=v.hex.budgets[row.id];
  const limit=v.hex.round?Math.max(0,(budget?.max??0)-(budget?.spent??0)):Infinity;
  const occupied=new Set(v.rows.filter(other=>other.id!==row.id)
    .flatMap(other=>(other.footprint?combatFootprintCells(other):[other]).map(c=>c.q+','+c.r)));
  const offsets=row.footprint?combatFootprintCells(row,0,0):undefined;
  const search=adventureRoute(v.map,v.grid,row,cell,occupied,v.objects.blocks,limit,combatHexNeighbors,combatAxialDistance,offsets);
  function advance(){
    if(drag!==token||token.targetKey!==key)return;
    const end=performance.now()+5;
    do{
      const next=search.next();
      if(next.done){
        token.search=null;
        if(next.value?.length){token.cell=cell;token.route=next.value;v.hexLayer.route(next.value,true,v.hex.round?budget:null);}
        else invalid();
        if(token.released)persist();
        return;
      }
    }while(performance.now()<end);
    token.search=requestAnimationFrame(advance);
  }
  advance();
}
async function change(v,request,optimistic,journey) {
  if(!ready(v))return;
  const session=v.session;
  v.busy=true;v.version++;renderBoard(v);
  if(optimistic){v.pending=optimistic;renderPieces(v,journey?null:optimistic.id);if(journey)animateMove(v,journey.row,journey.path);}
  try {
    const result=await request();
    if(!result?.length)throw Error('Figurens läge har ändrats.');
    if(view===v&&v.session===session){
      // Keep the landed piece in place while the authoritative list reloads.
      if(optimistic){
        const saved={...optimistic,id:result[0].id};
        v.rows=[...v.rows.filter(r=>r.id!==saved.id && !(saved.character_id && r.character_id===saved.character_id)),saved];
      }
      notice();
      return true;
    }
  } catch(error) {
    if(journey)v.hexLayer.stop(journey.row.id);
    if(view===v&&v.session===session)notice(/duplicate key/.test(error.message)?'Hexagonen är upptagen.':'Kunde inte spara. '+error.message);
  } finally {
    if(view===v&&v.session===session){v.pending=null;v.busy=false;renderPieces(v);await readRows(v);}
  }
}
async function persist() {
  const {v,row,cell,route,ticket}=drag;
  if(ticket&&!ticket.valid()){cancel();return;}
  if(ticket){drag.ticket=null;ticket.committing();}
  const reserve=ticket?.spec.reserve;
  const saved=await savePlacement(v,row,cell,route,reserve);
  ticket?.complete(saved);
  if(saved&&reserve&&view===v)reserve.accept?.(reserve.placedId);
}
function savePlacement(v,row,cell,route,reserve) {
  if(!cell)v.hexLayer.reject(drag.rejected);
  cancel();if(!cell||!ready(v)||v.objects.blocks([cell.x,cell.y]))return;
  const position={q:cell.q,r:cell.r},headers={Prefer:'return=representation'};
  const record={player_visible:true,...row,...position,id:row.id||crypto.randomUUID()};
  if(reserve)reserve.placedId=record.id;
  if(v.draftMode){
    const rows=[...v.rows.filter(r=>r.id!==record.id),record];
    return change(v,()=>saveDraft(v,rows));
  } else if(row.id){
    const request_id=crypto.randomUUID();
    return change(v,()=>hexCommand(v,'move',{id:row.id,from:[row.q,row.r],path:route.map(c=>[c.q,c.r]),request_id}),record,{row,path:route});
  } else {
    const body={...row,...position,campaign_id:v.campaign,session_id:v.session,map_id:v.map.id};
    // Omit id and visibility on hero upsert. A second GM dragging the
    // same hero preserves its existing identity and visibility.
    if(row.character_id){delete body.player_visible;headers.Prefer+=',resolution=merge-duplicates';}
    else body.id=record.id;
    const url=table+'?select=id'+(row.character_id?'&on_conflict=session_id,character_id':'');
    return change(v,()=>dbJson(url,{method:'POST',headers,body:JSON.stringify(body)}),record);
  }
}
async function arm(row) {
  const v=view;if(!ready(v)||!row)return;
  const session=v.session;
  try {await prepare(v,[row]);} catch {if(view===v)notice('Figurbilden kunde inte laddas.');return;}
  if(view!==v||v.session!==session||!begin(v,row,'armed',null,null))return;
  boardOpen=false;renderBoard(v);
  viewport.scrollIntoView({block:'nearest',behavior:'instant'});
}
async function switchEncounter(v,label,write,retry){
  if(view!==v||v.busy)return;
  const session=v.session;
  v.busy=true;v.transitionLabel=label;transitionMessage(label);renderBoard(v);
  try{
    await write();
    if(view!==v||v.session!==session)return;
    await readRows(v);
    if(!v.ready)throw Error('Kartans läge kunde inte läsas.');
    if(!v.encounter)transitionMessage();
  }catch(error){
    if(view===v&&v.session===session){
      transitionMessage('Kunde inte växla kartläge. '+error.message,async()=>{
        transitionMessage();await refresh();
        if(view===v&&v.session===session)retry();
      });
    }
  }finally{
    if(view===v&&v.session===session){v.busy=false;v.transitionLabel=null;renderBoard(v);}
  }
}
function startMapEncounter(v){
  if(!v.ready||v.encounter||v.pausedEncounter||startBlock(v))return;
  const session=v.session;
  const available=()=>view===v&&v.session===session&&v.gm&&adventureCanManage()&&v.map.id===campaignActiveMapId;
  return switchEncounter(v,'Startar striden …',()=>v.draftMode?
    startPreparedEncounter({campaign:v.campaign,session,map:v.map,revision:v.draft.revision,figures:v.draft.figures,
      scene:v.seedScene},available):startEncounter(v,available),()=>startMapEncounter(v));
}
function changeEncounterPause(v,id,paused){
  if(!v.gm||(paused?v.encounter:v.pausedEncounter)!==id)return;
  return switchEncounter(v,paused?'Pausar striden …':'Återupptar striden …',
    ()=>dbJson('rpc/set_adventure_encounter_paused',{method:'POST',body:JSON.stringify({p_encounter:id,p_paused:paused})}),
    ()=>changeEncounterPause(v,id,paused));
}
function chooseExploration(v){
  if(page.querySelector('[data-encounter-choice]'))return;
  const id=v.encounter;
  const dialog=document.createElement('dialog');
  dialog.dataset.encounterChoice='';
  dialog.setAttribute('aria-labelledby','encounterChoiceTitle');
  dialog.innerHTML='<form method="dialog"><h2 id="encounterChoiceTitle">Vad vill du göra med den pågående striden?</h2>'+
    '<button class="btn primary" value="pause" autofocus>Pausa och utforska</button> '+
    '<button class="btn" value="stay">Stanna kvar i strid</button> '+
    '<button class="btn" value="finish">Avsluta strid</button></form>';
  page.append(dialog);
  dialog.addEventListener('close',()=>{
    dialog.remove();
    if(view!==v || v.encounter!==id)return;
    if(dialog.returnValue==='pause')void changeEncounterPause(v,id,true);
    if(dialog.returnValue==='finish')page.querySelector('.adventure-encounter-frame')?.contentWindow?.aleaReturnToExploration?.();
  },{once:true});
  dialog.showModal();
}
modeSwitch.addEventListener('click',event=>{
  const button=event.target.closest('button');
  const mode=button?.dataset.mode;
  if(!mode || button.disabled)return;
  if(desktopModes.matches && button.dataset.targetMap){
    const map=campaignMaps.find(m=>m.id===button.dataset.targetMap);
    if(map && (adventureCanManage()||map.player_visible))void selectAdventureMap(map.id,{free:mode==='battle'});
    return;
  }
  if(!ready(view))return;
  if(view.encounter){
    if(mode==='exploration')chooseExploration(view);
    return;
  }
  if(view.pausedEncounter){
    if(mode==='battle')void changeEncounterPause(view,view.pausedEncounter,false);
    return;
  }
  if(!view.hexLoaded)return;
  if(mode==='battle' && !view.hex.round){
    if(view.map.id===campaignActiveMapId&&!view.draftMode&&view.panelTurn?.participants?.length)void command(view,'begin',{});
    else{
      boardOpen=true;renderBoard(view);
      const control=board.querySelector('[data-field=seedScene], [data-action=start-encounter]');
      control?.scrollIntoView({block:'center'});control?.focus({preventScroll:true});
    }
  }
  if(mode==='exploration' && view.hex.round)void command(view,'pause',{});
});
board.addEventListener('change',e=>{
  const v=view,field=e.target.dataset.field,key=e.target.dataset.hexSetting;
  if(v?.gm&&e.target.dataset.disposition){void command(v,'disposition',{id:e.target.dataset.disposition,tone:e.target.value});return;}
  if(v?.gm&&key){const el=e.target;void command(v,'setting',{key,value:el.type==='checkbox'?el.checked:el.type==='range'?el.valueAsNumber:el.value});return;}
  if(!v?.gm||!field)return;
  v[field]=field==='hidden'?e.target.checked:e.target.value;
  renderBoard(v);
});
board.addEventListener('click',async e=>{
  if(e.target.closest('[data-objects-toggle]')&&view?.gm){
    view.objects.editing(!view.objects.active);renderBoard(view);return;
  }
  const action=e.target.closest('[data-action]')?.dataset.action,v=view;
  const mode=e.target.closest('[data-hex-command]')?.dataset.hexCommand;
  const button=e.target.closest('button');
  if(button?.dataset.companion&&v?.ready){
    v.placingCompanion=v.placingCompanion===button.dataset.companion?null:button.dataset.companion;
    notice(v.placingCompanion?(v.gm?'Välj en ledig hex.':'Välj en synlig grannhex.'):'');
    renderBoard(v);
    if(v.placingCompanion)viewport.scrollIntoView({block:'nearest'});
    return;
  }
  if(button?.dataset.pm&&v?.gm&&v.place&&!v.busy){
    v.busy=true;button.disabled=true;
    try{await window.aleaPlaces.travel(v,button);notice();}
    catch(error){notice(error.message);}
    finally{button.disabled=false;v.busy=false;if(view===v)await readRows(v);}
    return;
  }
  if(v?.gm&&button?.hasAttribute('data-advance-companions')){
    const rounds=Number(board.querySelector('[data-elapsed]').value);
    if(!Number.isInteger(rounds)||rounds<1||rounds>9999){notice('Ange 1–9999 SR.');return;}
    if(await askConfirm('Låt '+rounds+' SR gå?','Varelser vars tid tar slut försvinner från kartan.','Räkna av tid')&&view===v)
      await companionChange(v,()=>companions(v,'advance',{rounds}));
    return;
  }
  if(v?.gm&&button?.dataset.dismissCompanion){
    const id=button.dataset.dismissCompanion;
    if(await askConfirm('Skicka bort varelsen?','Figuren försvinner och framkallningen avslutas.','Skicka bort')&&view===v)
      await companionChange(v,()=>companions(v,'dismiss',{id}));
    return;
  }
  if(mode&&v?.gm){void command(v,mode,{});return;}
  if(action==='prepare-battle-map'&&adventureCanManage()){
    battleSetup.open(campaignMaps.filter(map=>map.id!==v?.map.id&&map.image_path&&map.width>0&&map.height>0),centralCampaignId);
    return;
  }
  if(!action||!v?.gm)return;
  if(action==='session'){window.openGameSessionPanel();return;}
  if(!ready(v))return;
  if(action==='finish-paused-encounter'){
    const id=v.pausedEncounter;if(!id)return;
    try{await finishPausedEncounter(v);}catch(error){notice(error.message);}
    return;
  }
  if(action==='start-encounter'){
    await startMapEncounter(v);
    return;
  }
  if(v.encounter||v.pausedEncounter)return;
  if(action==='reset-bystrid-test'){
    if(!canResetBystridTest(v,window.ALEA_SUPABASE_CONFIG?.url))return;
    const session=v.session,revision=v.draft.revision;
    const confirmed=await askConfirm('Återställ teststriden?',
      'Fienderna blir nya figurer på samma starthexar. Rollpersonernas värden och tidigare strider ändras inte.',
      'Återställ teststrid');
    if(!confirmed||view!==v||v.session!==session||v.draft?.revision!==revision||
      !ready(v)||!canResetBystridTest(v,window.ALEA_SUPABASE_CONFIG?.url))return;
    await change(v,async()=>{
      const saved=await saveDraft(v,freshTestEnemies(v.rows));
      if(view===v&&v.session===session)transitionMessage();
      return saved;
    });
    return;
  }
  if(action==='reveal-draft-enemies'&&v.draftMode&&v.rows.some(hiddenDraftEnemy)){
    await change(v,()=>saveDraft(v,v.rows.map(row=>hiddenDraftEnemy(row)?{...row,player_visible:true}:row)));
    return;
  }
  if(action==='load-positions'&&v.draftMode&&!v.rows.length&&v.scenes?.some(row=>row.id===v.seedScene)){
    const scene=v.seedScene;
    await change(v,async()=>{
      const rows=await dbJson('campaign_combat_scene_combatants?campaign_id=eq.'+v.campaign+'&scene_id=eq.'+scene+
        '&select=source_type,source_id,start_q,start_r,visible_to_players&order=sort_order.asc');
      if(view!==v||!canReadSources(v.campaign))throw Error('Kartan är inte längre vald.');
      const catalog=Object.values(v.sourceRoster||{}).flat();
      const figures=rows.map(row=>{
        const field=row.source_type+'_id';
        const source=catalog.find(candidate=>candidate[field]===row.source_id||
          (row.source_type==='character'&&candidate.npc_character_id===row.source_id));
        if(!source||!Number.isInteger(row.start_q)||!Number.isInteger(row.start_r))
          throw Error('En startposition eller figur i scenen saknas. Placera figurerna på kartan i stället.');
        return {...source,id:crypto.randomUUID(),q:row.start_q,r:row.start_r,player_visible:row.visible_to_players!==false};
      });
      if(!figures.length)throw Error('Scenen har inga sparade startpositioner.');
      return saveDraft(v,figures);
    });
    return;
  }
  if(action==='place'){
    const row=sources(v.category).find(r=>r[sourceField(r)]===v.choice);
    if(row)void arm({...row,player_visible:v.category==='character'||!v.hidden});
    return;
  }
  const row=v.rows.find(r=>r.id===e.target.closest('[data-instance]')?.dataset.instance);
  if(!row)return;
  if(action==='move'){selectPiece(v,row.id);void arm(row);return;}
  void changeFigure(v,row.id,action);
});
function changeFigure(v,id,action){
  if(view!==v||!ready(v)||v.encounter||v.pausedEncounter||!['remove','visibility'].includes(action))return;
  const row=v.rows.find(r=>r.id===id);
  if(!row||row.unavailable&&action!=='remove')return;
  if(action==='remove'&&v.companions?.some(c=>c.id===row.id)){
    notice('Använd Skicka bort under Framkallade SLP för att avsluta besvärjelsen.');return;
  }
  if(v.draftMode){
    const rows=action==='remove'?v.rows.filter(r=>r.id!==row.id):v.rows.map(r=>r.id===row.id?{...r,player_visible:!r.player_visible}:r);
    return change(v,()=>saveDraft(v,rows).then(result=>result.length?result:[{id:row.id}]));
  }
  const url=table+'?'+scope(v)+'&id=eq.'+row.id+'&select=id',headers={Prefer:'return=representation'};
  return change(v,()=>dbJson(url,action==='remove'?{method:'DELETE',headers}:{method:'PATCH',headers,body:JSON.stringify({player_visible:!row.player_visible})}));
}
async function olympusCommand(v,cmd){
  if(view!==v||!v.gm||!adventureCanManage()||!canReadSources(v.campaign)||v.busy)return;
  if(cmd==='session')return window.openGameSessionPanel();
  if(!ready(v))throw Error('Kartan eller spelmötet är inte redo.');
  if(cmd==='start'&&!v.encounter&&!v.pausedEncounter){
    const reason=startBlock(v);
    if(reason)throw Error(reason);
    return startMapEncounter(v);
  }
  if(cmd==='pause'&&v.encounter)return changeEncounterPause(v,v.encounter,true);
  if(cmd==='resume'&&v.pausedEncounter)return changeEncounterPause(v,v.pausedEncounter,false);
  if(cmd==='finish'){
    if(v.pausedEncounter)return finishPausedEncounter(v);
    const frame=page.querySelector('.adventure-encounter-frame')?.contentWindow;
    if(v.encounter&&frame?.aleaReturnToExploration)return frame.aleaReturnToExploration();
  }
  throw Error('Stridsläget har ändrats. Kontrollera kartfönstret.');
}
async function lift(p) {
  if(press!==p||p.loading)return;
  const field=sourceField(p.row);
  if(!p.v.prepared.has(field+':'+p.row[field])||!tokenArt(p.row,100,'lift')){
    p.loading=true;
    notice('Laddar '+p.row.name+'…');
    try {await prepare(p.v,[p.row]);}
    catch {if(press===p)notice('Figurbilden kunde inte laddas.');return;}
    if(press!==p)return;
    notice();
  }
  const ok=begin(p.v,p.row,'held',p.point,p.id);
  if(ok){swallowClick=true;document.documentElement.setPointerCapture?.(p.id);}
}
function pointerFigure(v,target,point) {
  const exact=v.layer.prometheusProjection&&document.elementFromPoint(point.clientX,point.clientY);
  const token=(exact||target).closest('[data-figure-id]');
  if(!token || !v.layer.contains(token) || !token.querySelector('.adventure-overview-marker'))return token;
  // Overlapping portrait circles share their same world positions. Choose
  // the closest center instead of always selecting the last-painted token.
  let nearest=token,best=Infinity;
  for(const hit of v.pieces.querySelectorAll('.adventure-overview-hit')){
    const box=hit.getBoundingClientRect();
    const distance=Math.hypot(point.clientX-box.left-box.width/2,point.clientY-box.top-box.height/2);
    if(distance<=22 && distance<best){nearest=hit.closest('[data-figure-id]');best=distance;}
  }
  return nearest;
}
document.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  if(!e.isPrimary){if(drag||press){cancel();swallowClick=true;e.preventDefault();e.stopPropagation();}return;}
  swallowClick=false;
  if(e.target.closest('[data-secret-eye]'))return;
  const v=view;
  if(!v?.ready || (v.objects?.active&&viewport.contains(e.target)))return;
  const point={clientX:e.clientX,clientY:e.clientY};
  if(v.picking?.down(e)){
    swallowClick=true;e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(v.placingCompanion&&viewport.contains(e.target)&&!v.encounter&&!v.pausedEncounter&&!v.draftMode){
    const grid=figureGrid(v),id=v.placingCompanion;
    const cell=grid&&nearestHex(grid,mapPointer(point,v.layer));
    const row=v.rows.find(r=>r.id===id);
    if(!cell||(!v.gm&&!row))return;
    e.preventDefault();e.stopPropagation();swallowClick=true;
    const {q,r}=cell;
    void companionChange(v,()=>v.gm?companions(v,'place',{id,q,r}):
      hexCommand(v,'move',{id,from:[row.q,row.r],path:[[q,r]]}));
    return;
  }
  if(!v.gm){
    const piece=pointerFigure(v,e.target,point);
    if(piece&&v.layer.contains(piece)){e.preventDefault();e.stopPropagation();swallowClick=true;selectPiece(v,piece.dataset.figureId);}
    return;
  }
  if(!ready(v)||window.aleaDetailMaps?.picking())return;
  if(drag?.mode==='armed'&&viewport.contains(e.target)){
    e.stopPropagation();e.preventDefault();drag.point=point;drag.pointerId=e.pointerId;drag.start=point;
    document.documentElement.setPointerCapture?.(e.pointerId);updatePointer();
    drag.pressedKey=drag.targetKey;
    return;
  }
  const portrait=e.target.closest('.arcane-character-rail [data-character]');
  let token=pointerFigure(v,e.target,point);
  if(!token&&e.pointerType==='touch'&&viewport.contains(e.target)){
    let nearest=22;
    for(const piece of v.pieces.children){
      const r=piece.getBoundingClientRect(),distance=Math.hypot(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2));
      if(distance<nearest){token=piece;nearest=distance;}
    }
  }
  const row=portrait?sources('character').find(r=>r.character_id===portrait.dataset.character):
    token&&v.layer.contains(token)?v.rows.find(r=>r.id===token.dataset.figureId):null;
  if(!row)return;
  cancel();e.stopPropagation(); // Ordinary short portrait clicks still open the character sheet.
  if(token){e.preventDefault();swallowClick=true;closeMapStatusMenu();selectPiece(v,row.id);}
  const p=press={v,row,token,id:e.pointerId,point,start:point};
  p.timer=setTimeout(()=>lift(p),170);
},true);
document.addEventListener('dragstart',e=>{
  if((press||drag)&&!e.target.closest?.('.ol-work [draggable=true]'))e.preventDefault();
},true);
document.addEventListener('pointermove',e=>{
  const point={clientX:e.clientX,clientY:e.clientY};
  if(press?.id===e.pointerId){
    press.point=point;
    if(Math.hypot(point.clientX-press.start.clientX,point.clientY-press.start.clientY)>4)lift(press);
  }
  if(!drag||drag.released||(drag.pointerId!=null&&drag.pointerId!==e.pointerId))return;
  if(drag.start&&Math.hypot(point.clientX-drag.start.clientX,point.clientY-drag.start.clientY)>10){cancel();return;}
  drag.point=point;updatePointer();
},true);
document.addEventListener('pointerup',e=>{
  if(press?.id===e.pointerId){
    if(press.token){e.stopPropagation();e.preventDefault();swallowClick=true;notice(press.row.name+' vald');}
    stopPress();
  }
  if(!drag||e.pointerId!==drag.pointerId)return;
  e.stopPropagation();e.preventDefault();swallowClick=true;
  drag.point={clientX:e.clientX,clientY:e.clientY};updatePointer();
  if(!drag)return;
  if(drag.mode==='armed'&&(!drag.pressedKey||drag.targetKey!==drag.pressedKey)){cancel();return;}
  if(drag.search){drag.released=true;drag.pointerId=null;return;}
  persist();
},true);
document.addEventListener('click',e=>{if(swallowClick){swallowClick=false;e.preventDefault();e.stopImmediatePropagation();}},true);
document.addEventListener('pointercancel',cancel,true);
document.addEventListener('lostpointercapture',e=>{if(drag?.pointerId===e.pointerId && e.target===document.documentElement)cancel();},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){view?.picking?.clear();view?.olympus?.placement.stop();cancel();}
});
window.addEventListener('blur',()=>{
  // The GM can switch windows between choosing a figure and clicking a hex.
  if(drag?.ticket&&drag.pointerId==null)return;
  cancel();
});
window.addEventListener('scroll',updatePointer,true);
window.addEventListener('resize',updatePointer);
new MutationObserver(()=>{if(page.classList.contains('hidden')){adventureRequestedMap=null;close();}}).observe(page,{attributes:true,attributeFilter:['class']});
function mountRoomObjects(panel,area){
  if(!view?.gm||!adventureCanManage()||view.map.id!==activeCampaignMap?.id)return;
  const host=document.createElement('section');host.className='map-location-section living-room-objects';
  panel.append(host);view.objects.room(host,area);view.olympusSync?.();
}
function entranceHex(event){
 const v=view;
 if(!v?.gm||!v.grid||v.map.id!==activeCampaignMap?.id||!v.objects)return null;
 const cell=adventureCell(v.map,v.grid,mapPointer(event,v.layer),v.rows,null);
 return cell&&!v.objects.blocks([cell.x,cell.y])?cell:null;
}
window.aleaAdventureFigures=Object.freeze({entranceHex,sync,syncCamera,refresh,sessionChanged,setGeometry,geometryError,close,toggle,mountRoomObjects});
if(typeof activeCampaignMap!=='undefined' && !page.classList.contains('hidden'))renderMapPanel();

const header=document.querySelector('.alea-app-header');
if(header)new ResizeObserver(()=>page.style.setProperty('--adventure-header',header.offsetHeight+'px')).observe(header);

new ResizeObserver(()=>{if(view && !view.encounter && !view.pausedEncounter && mapView.fitted && viewport.clientWidth && viewport.clientHeight)resetMapView();else syncCamera();}).observe(viewport);

document.getElementById('sharedMapList').addEventListener('click',event=>{
  const id=event.target.closest('[data-shared-map]')?.dataset.sharedMap;
  if(id&&campaignMaps.some(m=>m.id===id&&m.player_visible))void selectAdventureMap(id);
});
