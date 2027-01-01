const COMBAT_PHASE_LABELS={initiative:'Initiativ',declaration:'Deklaration',movement:'Rörelse',magic:'Magi',quick:'Snabba handlingar',normal:'Normal slagväxling',new_contact:'Ny närstridskontakt',late:'Sena handlingar',effects:'Besvärjelseeffekter',round_end:'Rundslut',reaction:'Reaktion'};
function combatPhaseLabel(p){return COMBAT_PHASE_LABELS[p]||String(p||'—')}
function combatSideLabel(s){return s==='heroes'?'Hjältar':s==='enemies'?'Fiender':'Neutral'}
function combatStatusLabel(s){return s==='setup'?'Förberedelse':s==='active'?'Pågår':s==='paused'?'Pausad':s==='completed'?'Avslutad':String(s||'—')}
function combatCanManage(){return !!activeUser()?.admin||centralCampaignRole==='gm'}
let combatDiceBusy=false,combatDiceLastRoll=null,combatDiceFadeTimer=null,combatDiceTagTimer=null,combatDiceLabelShownAt=null;
let combatMobileTargetPickerOpen=false,combatMobileMagicTargetPickerOpen=false;
// The mobile DiceBox render surface must be square, even when the panel/map isn't.
function combatDiceStageSide(rect){
 return Math.floor(Math.max(0,Math.min(Number(rect?.width)||0,Number(rect?.height)||0)))
}
function combatPositionDiceLayer(){
 const recordedOpening=Boolean(document.getElementById('combatRecordedInitiativeDice'));

 const layer=$('combatDiceLayer'),board=document.querySelector('#combatPage .combat-board');
 if(!layer||!board||$('combatPage')?.classList.contains('hidden'))return false;
 let rect=board.getBoundingClientRect();
 const mobile=!!window.matchMedia?.('(max-width:760px)')?.matches;
 const round=mobile&&!recordedOpening&&document.querySelector('#combatPage .combat-shell-live .combat-turn-panel');
 const attack=round&&document.querySelector('#combatPage .combat-shell-live .combat-left-column #combatActionPanel > .combat-mini-attack');
 let overPanels=false;
 if(!recordedOpening&&mobile&&round&&attack){
  const a=round.getBoundingClientRect(),b=attack.getBoundingClientRect();
  const vh=window.innerHeight||document.documentElement.clientHeight;
  const vw=window.innerWidth||document.documentElement.clientWidth;
  // The dice float over visible Runda/Anfall, never force a trip to the map.
  if((a.bottom>60&&a.top<vh-30)||(b.bottom>60&&b.top<vh-30)){
   const top=Math.max(64,Math.min(a.top,b.top));
   const bottom=Math.min(vh-10,Math.max(a.bottom,b.bottom));
   const left=Math.max(8,Math.min(a.left,b.left));
   const right=Math.min(vw-8,Math.max(a.right,b.right));
   if(right-left>80&&bottom-top>140){
    rect={left,top,width:right-left,height:bottom-top};
    overPanels=true
   }
  }
 }
 if(rect.width<80||rect.height<80)return false;
 for(const key of ['left','top','width','height']){
  const value=rect[key]+'px';
  if(layer.style[key]!==value)layer.style[key]=value;
 }
 // Prevent distorted 3D projection on a tall mobile combat panel.
 if(mobile)layer.style.setProperty('--combat-dice-side',combatDiceStageSide(rect)+'px');
 else layer.style.removeProperty('--combat-dice-side');
 layer.classList.toggle('mobile-combat-dice',overPanels);
 layer.classList.toggle('positioned',true);
 if(combatDiceLanding)combatPositionDiceTag();
 if(!recordedOpening&&!window.aleaRecordedDiceViewer)window.alea3dCombatPrepare?.();
 return true
}
const COMBAT_ROLL_LABELS={
 erf:'ERF · T3 + 1',magic:'Besvärjelse',antimagic:'Antimagi',resist:'Motstånd',fumble:'Fummel',attack:'Attack',parry:'Parering',shield:'Sköldparering',damage:'Skada',body:'Träffområde',durability:'Sköldens tålighet'
};
function combatDicePresentation({kind,roller,target,confirmation=false,fv,groups}={},manage=false){
 const label=COMBAT_ROLL_LABELS[kind];
 if(!label||!roller)return null;
 const publicRoll=roller.visible_to_players!==false&&target?.visible_to_players!==false;
 if(!publicRoll&&!manage)return {hidden:true};
 const tone=roller.side==='enemies'?'enemy':roller.source_type==='npc'?'npc':roller.side==='heroes'&&roller.source_type==='character'?'hero':'neutral';
 const themeColor={hero:'#24543d',enemy:'#6d2723',npc:'#102e52',neutral:'#d8bd82'}[tone];
 const purpose=confirmation?'Kontrollslag':label+(Number.isFinite(fv)?' · FV '+fv:'');
 return {label:purpose,groups:kind==='damage'?groups:undefined,name:roller.name_snapshot||'Kombatant',tone,themeColor,publicRoll}
}
let combatDiceLanding=null;
function combatClearDiceTag(){
 combatDiceLanding=null;
 if(combatDiceTagTimer){clearTimeout(combatDiceTagTimer);combatDiceTagTimer=null}
 combatDiceLabelShownAt=null;
 $('combatDiceTag')?.remove();
 $('combatBonusTag')?.remove();
 $('combatDiceLayer')?.removeAttribute('data-plates')
}
function combatPositionDiceTag(){
 const layer=$('combatDiceLayer');
 if(!layer||!combatDiceLanding)return;
 const area=layer.getBoundingClientRect(),viewport=window.visualViewport;
 const vx=viewport?.offsetLeft||0,vy=viewport?.offsetTop||0;
 const view={left:Math.max(area.left,vx),top:Math.max(area.top,vy),
  right:Math.min(area.right,vx+(viewport?.width||window.innerWidth)),
  bottom:Math.min(area.bottom,vy+(viewport?.height||window.innerHeight))};
 const readout=$('combatDiceReadout');
 const avoid=readout?.classList.contains('show')?readout.getBoundingClientRect():null;
 const count=combatDiceLanding.length;
 const side=Math.max(82,Math.min(count===1?420:325,(view.right-view.left)/count-12,view.bottom-view.top-110));
 // Keep a reserved strip below each die while it is moving. Both renderers
 // still use a square CSS surface matching their own physics world.
 layer.style.setProperty('--plate-size',Math.floor(side)+'px');
 layer.style.setProperty('--plate-top',(view.top-area.top+Math.max(0,(view.bottom-view.top-side-64)/2))+'px');
 // A bonus die has its own canvas and label. Size both lanes first, then
 // measure all four boxes in one layout before placing either label.
 const labels=combatDiceLanding.map(({node,host,bounds},index)=>{
  const lane={...view};
  const width=(view.right-view.left)/count;
  lane.left+=width*index;lane.right=lane.left+width;
  host.style.setProperty('--plate-x',(lane.left-area.left+width/2)+'px');
  node.style.maxWidth=Math.max(0,width-16)+'px';
  return {node,host,bounds,lane,width};
 });
 for(const label of labels){
  label.size=label.node.getBoundingClientRect();
  label.surface=label.host.getBoundingClientRect();
 }
 for(const {node,bounds,lane,width,size,surface} of labels){
  const dice=bounds&&{left:surface.left+bounds.left*surface.width,right:surface.left+bounds.right*surface.width,
   top:surface.top+bounds.top*surface.height,bottom:surface.top+bounds.bottom*surface.height};
  const point=dice&&window.aleaCombatDiceLanding?.placeLandingLabel(dice,lane,size,avoid,true);
  const bottom=Math.min(view.bottom-8,(avoid?.top??view.bottom)-8);
  const x=point?.left??lane.left+(width-size.width)/2;
  const y=point?.top??Math.max(view.top+6,Math.min(surface.bottom+6,bottom-size.height));
  node.style.left=x-area.left+'px';node.style.top=y-area.top+'px';
  node.toggleAttribute('data-landed',!!point);
 }
}
function combatShowDiceTag(presentation,readout,{settled=true,drawable=false}={}){
 const layer=$('combatDiceLayer');
 if(!layer||!presentation?.label)return;
 if(!settled){
  const groups=presentation.groups||[{}];
  layer.dataset.plates=String(groups.length);
  combatDiceLanding=groups.map((group,i)=>{
   let host=$(i?'combatBonusHost':'combatDiceHost');
   if(!host&&i){
    host=document.createElement('div');host.id='combatBonusHost';
    host.className='combat-dice-host';layer.append(host);
   }
   host.classList.remove('initiative-fading');
   const node=document.createElement('div');
   node.id=i?'combatBonusTag':'combatDiceTag';
   node.className='combat-dice-tag plate-'+presentation.tone;
   const title=group.kind==='bonus'?'Skadebonus':presentation.label;
   node.textContent=title+(group.sides?' · '+group.qty+'T'+group.sides:'');
   node.setAttribute('aria-label',node.textContent+' · '+presentation.name);
   layer.append(node);
   return {host,node};
  });
  combatPositionDiceTag();
  return
 }
 const plates=combatDiceLanding;
 if(!plates)return;
 plates[0].roll=combatDiceLastRoll;
 requestAnimationFrame(()=>{
  if(plates!==combatDiceLanding)return;
  for(const part of plates){
   if(drawable)part.bounds=window.aleaCombatDiceLanding?.readPaintedDice(part.host.querySelector('canvas'));
   part.node.classList.add('settled');
  }
  combatPositionDiceTag()
 });
 combatDiceLabelShownAt=performance.now();
 combatDiceTagTimer=setTimeout(()=>{
  combatDiceTagTimer=null;
  readout?.classList.remove('show');
  for(const {node,host} of plates){
   node.classList.add('initiative-fading');host.classList.add('initiative-fading');
  }
  combatDiceFadeTimer=setTimeout(async()=>{
   combatDiceFadeTimer=null;
   if(plates!==combatDiceLanding)return;
   combatClearDiceTag();
   try{await window.alea3dCombatClear?.()}catch(_){}
  },900);
 },2300)
}
function combatReadableDiceDelay(last,now,reduced=false){
 return last==null?0:Math.max(0,(reduced?420:800)-(now-last))
}
function combatShowDiceHost(){
 combatClearDiceTag();
 const host=$('combatDiceHost');
 if(combatDiceFadeTimer){clearTimeout(combatDiceFadeTimer);combatDiceFadeTimer=null}
 host?.classList.remove('initiative-fading')
}
function combatClearRecordedInitiative(){
 const stage=$('combatRecordedInitiativeDice');if(!stage)return;
 window.aleaCancelRecordedInitiative?.(stage);
 stage.remove()
}
function combatFadeInitiativeDice(){
 combatClearRecordedInitiative();
 const host=$('combatDiceHost');if(!host)return;
 if(combatDiceFadeTimer){clearTimeout(combatDiceFadeTimer);combatDiceFadeTimer=null}
 host.classList.add('initiative-fading');
 combatDiceFadeTimer=setTimeout(async()=>{
  combatDiceFadeTimer=null;
  try{await window.alea3dCombatClear?.()}catch(_error){}
 },900)
}
async function combatWaitForInitiativeDiceToSettle(startedAt,used3d){
 if(!used3d)return;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 const minimum=reduced?350:2300;
 const elapsed=Math.max(0,performance.now()-startedAt);
 if(elapsed<minimum)await new Promise(resolve=>setTimeout(resolve,minimum-elapsed));
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
}
function combatSecureDie(sides){
 sides=Math.max(2,Math.floor(Number(sides)||6));
 try{
  if(globalThis.crypto?.getRandomValues){
   const box=new Uint32Array(1),limit=Math.floor(4294967296/sides)*sides;
   do{globalThis.crypto.getRandomValues(box)}while(box[0]>=limit);
   return (box[0]%sides)+1
  }
 }catch(_error){}
 return Math.floor(Math.random()*sides)+1
}
function combatDiceResultRows(result){
 return (Array.isArray(result)?result:[]).map(row=>({
  sides:Number(String(row?.sides??'').replace(/^d/i,'')),
  value:Number(row?.value)
 })).filter(row=>Number.isInteger(row.sides)&&Number.isInteger(row.value)&&row.value>=1&&row.value<=row.sides)
}
function combatResolveDiceRows(raw,specs){
 const pools=new Map();
 raw.forEach(row=>{
  if(!pools.has(row.sides))pools.set(row.sides,[]);
  pools.get(row.sides).push(row.value)
 });
 const rolls=[];
 for(const spec of specs){
  const logical=Math.floor(Number(spec.sides)||6),physical=logical===3?6:logical;
  for(let i=0;i<Math.max(1,Math.floor(Number(spec.qty)||1));i++){
   const pool=pools.get(physical)||[];
   if(!pool.length)return null;
   const rawValue=pool.shift(),value=logical===3?Math.ceil(rawValue/2):rawValue;
   rolls.push({sides:logical,value,rawValue})
  }
 }
 return rolls
}
function combatDiceExpression(rolls){
 const counts={};
 (rolls||[]).forEach(row=>counts[row.sides]=(counts[row.sides]||0)+1);
 return Object.keys(counts).map(Number).sort((a,b)=>a-b).map(sides=>counts[sides]+'T'+sides).join(' + ')
}
function combatRenderDiceReadout(label,rolls){
 const host=$('combatDiceReadout');if(!host)return;
 const total=(rolls||[]).reduce((sum,row)=>sum+Number(row.value||0),0);
 const detail=(rolls||[]).map(row=>'T'+row.sides+': '+row.value).join(' · ');
 host.innerHTML='<b>'+escAttr(label||'Slag')+'</b><span>'+escAttr(combatDiceExpression(rolls))+' · '+escAttr(detail)+'</span><strong>'+total+'</strong>';
 host.classList.add('show')
}
function combatSampleRoll(clean){
 const rolls=[];
 clean.forEach(spec=>{
  const physical=spec.sides===3?6:spec.sides;
  for(let i=0;i<spec.qty;i++){
   const rawValue=combatSecureDie(physical);
   rolls.push({sides:spec.sides,value:spec.sides===3?Math.ceil(rawValue/2):rawValue,rawValue})
  }
 })
 return rolls
}
async function combatRollDice(specs,label='Slag',description=null){
 if(combatDiceBusy)return null;
 combatHideInitiativeLegend();
 const clean=(Array.isArray(specs)?specs:[]).map(spec=>({
  qty:Math.max(1,Math.min(20,Math.floor(Number(spec?.qty)||1))),
  sides:[3,4,6,8,10,20,100].includes(Number(spec?.sides))?Number(spec.sides):6
 }));
 if(!clean.length)return null;
 combatDiceBusy=true;combatDiceLastRoll=null;
 const presentation=description?combatDicePresentation(description,combatCanManage()):null;
 const showDice=!presentation?.hidden;
 if(presentation&&showDice&&window.aleaAheadRoll){
  // No layout, renderer, timer or RPC response is part of the rules clock.
  try{
   const start=performance.now();
   const rolls=combatSampleRoll(clean);
   const result={label,rolls,total:rolls.reduce((sum,row)=>sum+row.value,0),expression:combatDiceExpression(rolls)};
   combatDiceLastRoll=result;
   try{
    window.aleaPrometheus?.measurement?.stage?.('diceSample',start);
    window.aleaAheadRoll(description,rolls,presentation);
   }catch(error){console.warn('Visningsfel efter fastställt slag.',error)}
   return result
  }finally{combatDiceBusy=false}
 }
 if(showDice){
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const wait=combatReadableDiceDelay(combatDiceLabelShownAt,performance.now(),reduced);
  if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
  combatShowDiceHost();combatPositionDiceLayer()
 }
 const outcomeHost=$('combatDiceReadout');
 outcomeHost?.classList.remove('success','fail','special','perfect','fumble','outcome-show');
 const layer=$('combatDiceLayer'),readout=$('combatDiceReadout');
 if(showDice){
  if(presentation?.publicRoll)window.aleaShareCombatRoll?.(description,'rolling');
  layer?.classList.add('rolling');
  if(readout){readout.innerHTML='<b>'+escAttr(label)+'</b><span>Tärningarna rullar…</span>';readout.classList.add('show')}
  combatShowDiceTag(presentation,readout,{settled:false});
  window.aleaAudio?.play('dice.roll');
  if(presentation?.publicRoll!==false)window.aleaSoundboard?.broadcastCue?.('dice.roll')
 }
 try{
  let rolls=null,drawable=false;
  if(showDice&&typeof window.alea3dCombatRoll==='function'){
   try{
    const physical=clean.map(spec=>({qty:spec.qty,sides:spec.sides===3?6:spec.sides,
     ...(presentation?.themeColor?{theme:'default',themeColor:presentation.themeColor}:{})}));
    const result=await window.alea3dCombatRoll(physical,presentation?.groups?.length===2);
    rolls=combatResolveDiceRows(combatDiceResultRows(result),clean);
    if(!rolls)throw new Error('DiceBox returnerade inte rätt antal giltiga tärningsresultat.');
    drawable=true
   }catch(error){
    console.warn('Stridens DiceBox-kast misslyckades, använder reservslag.',error)
   }
  }
  if(!rolls){
   rolls=combatSampleRoll(clean);
  }
  const total=rolls.reduce((sum,row)=>sum+row.value,0);
  combatDiceLastRoll={label,rolls,total,expression:combatDiceExpression(rolls)};
  if(showDice){
   if(presentation?.publicRoll)window.aleaShareCombatRoll?.(description,'result',rolls);
   if(!drawable&&combatDiceLanding)for(const {host} of combatDiceLanding)host.classList.add('initiative-fading');
   combatRenderDiceReadout(label,rolls);
   combatShowDiceTag(presentation,readout,{drawable});
   window.aleaAudio?.play('dice.land');
   if(presentation?.publicRoll!==false)window.aleaSoundboard?.broadcastCue?.('dice.land')
  }
  return combatDiceLastRoll
 }finally{
  combatDiceBusy=false;
  layer?.classList.remove('rolling')
 }
}

let combatGmPlacementId=null,combatBattlefieldBrushKey=null,combatBattlefieldObjectPlacementKey=null,combatBattlefieldObjectRotation=0,combatBattlefieldObjectVisible=true,combatBattlefieldBusy=false,combatBattlefieldObjects=[],combatBattlefieldCatalog=[],combatBattlefieldArtLoadState='idle',combatBattlefieldArtPaths=new Map();
let combatHexTriggers=[],combatHexTriggerPlacement=false,combatHexTriggerSelected=[],combatHexTriggerBusy=false,combatHexTriggerMessageDraft='';
let combatSlBoardOpen=false,combatSlBoardTab='overview';
let combatSelectedSceneId='',combatSceneBusy=false,combatStopBusy=false,combatLifecycleBusy=false,combatRuntimeMapUrl='',combatRuntimeMapMeta=null,combatRuntimeMapError='';
let combatScenePreview=null,combatScenePreviewSceneId='',combatScenePreviewLoading=false,combatScenePreviewError='',combatScenePreviewRequest=0;
let combatMovementPlan=null,combatMovementDrag=null,combatMovementAnimation=null,combatMovementSuppressClickUntil=0;
let combatMovementLastClick=null,combatMovementCommitting=false,combatMapLastPointerType='mouse';
let combatActionMenuId=null,combatActionMenuKind=null;
let combatMapView={zoom:1,x:0,y:0},combatMapPan=null,combatMapPointers=new Map(),combatMapPinch=null,combatMapSuppressClickUntil=0,combatMapViewKey='';
let combatMapPreset='large',combatMapPresetActorKey='';

function combatSceneFromId(id){
 return (campaignCombatScenes||[]).find(scene=>String(scene.id)===String(id))||null
}
function combatActiveSceneId(){
 return String(activeCombat?.settings?.scene_id||'')
}
async function loadCombatSceneChoices(force=false){
 if(!centralCampaignId)return[];
 if(typeof loadCampaignCombatScenes==='function'&&(force||!(campaignCombatScenes||[]).length))await loadCampaignCombatScenes();
 const scenes=Array.isArray(campaignCombatScenes)?campaignCombatScenes:[];
 const activeSceneId=combatActiveSceneId();
 const selectedExists=scenes.some(scene=>String(scene.id)===String(combatSelectedSceneId));
 if(!selectedExists){
  if(activeSceneId&&scenes.some(scene=>String(scene.id)===activeSceneId))combatSelectedSceneId=activeSceneId;
  else combatSelectedSceneId=scenes.length===1?String(scenes[0].id):''
 }
 renderCombatGmControls();
 return scenes
}

function combatSceneSelectionIsPreview(){
 return !!combatSceneFromId(combatSelectedSceneId)&&String(combatSelectedSceneId)!==combatActiveSceneId()
}
function combatScenePreviewGeometry(scene,preview){
 const settings=scene?.settings||{},width=Math.max(1,Number(preview?.width)||1600),height=Math.max(1,Number(preview?.height)||1000);
 const rows=Math.max(2,Number(settings.rows)||Math.round((Number(settings.map_height_m)||45)/(Number(settings.hex_m)||1.5))||30);
 const scale=Math.max(.5,Math.min(1.5,Number(settings.hex_scale)||1));
 const rowPitch=(height/rows)*scale,size=rowPitch/1.5,xPitch=Math.sqrt(3)*size;
 return {width,height,rows,size,xPitch,rowPitch,offsetX:Number(settings.offset_x)||0,offsetY:Number(settings.offset_y)||0}
}
async function loadCombatScenePreview(scene){
 if(!scene||!combatSceneSelectionIsPreview())return;
 const token=++combatScenePreviewRequest,sceneId=String(scene.id);
 combatScenePreviewSceneId=sceneId;combatScenePreviewLoading=true;combatScenePreviewError='';combatScenePreview=null;
 try{
  const sceneQuery='scene_id=eq.'+encodeURIComponent(sceneId);
  const [combatants,hexes]=await Promise.all([
   dbJson('campaign_combat_scene_combatants?'+sceneQuery+'&select=name,combatant_type,start_q,start_r,visible_to_players'),
   dbJson('campaign_combat_scene_hexes?'+sceneQuery+'&select=q,r,movement_mode,sight_mode')
  ]);
  let mapUrl='',width=Number(scene.background_width)||0,height=Number(scene.background_height)||0;
  if(scene.background_image_path){
   if(typeof getCombatSceneBackgroundUrl!=='function')throw Error('Stridsscenens bildläsare saknas.');
   mapUrl=await getCombatSceneBackgroundUrl(scene.background_image_path)
  }else if(scene.map_id){
   const local=Array.isArray(campaignMaps)?campaignMaps.find(map=>String(map.id)===String(scene.map_id)):null;
   const remote=local||((await dbJson('campaign_maps?id=eq.'+encodeURIComponent(scene.map_id)+'&select=id,name,image_path,width,height&limit=1'))||[])[0];
   if(remote?.image_path){
    if(typeof getMapImageUrl!=='function')throw Error('Kartläsaren är inte tillgänglig.');
    mapUrl=await getMapImageUrl(remote);
    width=Number(remote.width)||0;height=Number(remote.height)||0
   }
  }
  if(token!==combatScenePreviewRequest||combatSelectedSceneId!==sceneId)return;
  combatScenePreview={sceneId,url:mapUrl,width:width||1600,height:height||1000,
   combatants:Array.isArray(combatants)?combatants:[],hexes:Array.isArray(hexes)?hexes:[]};
 }catch(error){
  if(token!==combatScenePreviewRequest||combatSelectedSceneId!==sceneId)return;
  combatScenePreviewError=error?.message||String(error);
  console.error('Kunde inte förhandsvisa vald stridsscen',error)
 }finally{
  if(token===combatScenePreviewRequest&&combatSelectedSceneId===sceneId){
   combatScenePreviewLoading=false;
   renderCombat()
  }
 }
}
function combatScenePreviewMapHtml(scene,preview){
 if(!preview)return '<div class="combat-map-missing">Laddar kartbild och startpositioner…</div>';
 const g=combatScenePreviewGeometry(scene,preview);
 const byCoord=new Map(preview.hexes.map(h=>[Number(h.q)+','+Number(h.r),h]));
 const polygons=[];
 const rMin=Math.floor(-g.offsetY/g.rowPitch)-3,rMax=Math.ceil((g.height-g.offsetY)/g.rowPitch)+3;
 for(let r=rMin;r<=rMax;r++){
  const qMin=Math.floor(-g.offsetX/g.xPitch-r/2)-2,qMax=Math.ceil((g.width-g.offsetX)/g.xPitch-r/2)+2;
  for(let q=qMin;q<=qMax;q++){
   const x=g.xPitch*(q+r/2)+g.offsetX,y=g.rowPitch*r+g.offsetY;
   if(x<-g.size||x>g.width+g.size||y<-g.size||y>g.height+g.size)continue;
   const terrain=byCoord.get(q+','+r)||{},cls=['combat-hex'];
   if(terrain.movement_mode==='difficult')cls.push('difficult');
   if(terrain.movement_mode==='blocked')cls.push('move-blocked');
   if(terrain.sight_mode==='obscuring')cls.push('sight-obscuring');
   if(terrain.sight_mode==='blocked')cls.push('sight-blocked');
   polygons.push('<polygon class="'+cls.join(' ')+'" points="'+combatHexPoints(x,y,g.size*.97)+'"><title>Hex '+q+','+r+'</title></polygon>')
  }
 }
 const tokens=preview.combatants.filter(c=>c.start_q!=null&&c.start_r!=null&&c.visible_to_players!==false).map(c=>{
  const x=g.xPitch*(Number(c.start_q)+Number(c.start_r)/2)+g.offsetX,y=g.rowPitch*Number(c.start_r)+g.offsetY;
  const side=['enemy','monster'].includes(c.combatant_type)?'enemy':'hero';
  return '<g class="combat-preview-token"><circle class="combat-token '+side+'" cx="'+x+'" cy="'+y+'" r="'+g.size*.48+'"></circle>'+
   '<text class="combat-token-label" x="'+x+'" y="'+y+'">'+escAttr(combatTokenInitials(c.name||'SLP'))+'</text><title>'+escAttr(c.name||'Kombatant')+'</title></g>'
 }).join('');
 const image=preview.url?'<image class="combat-map-background" href="'+escAttr(preview.url)+'" x="0" y="0" width="'+g.width+'" height="'+g.height+'" preserveAspectRatio="none"/>':'';
 return '<svg class="combat-map-svg combat-scene-preview-svg" viewBox="0 0 '+g.width+' '+g.height+'" preserveAspectRatio="xMidYMid meet" aria-label="Förhandsvisning av vald stridsscen">'+image+polygons.join('')+tokens+'</svg>'
}
function renderCombatScenePreview(scene){
 const sub=$('combatSubtitle'),body=$('combatBody');if(!body)return;
 if(sub)sub.textContent='Förhandsvisning: '+(scene.name||'Stridsscen');
 const preview=combatScenePreview?.sceneId===String(scene.id)?combatScenePreview:null;
 const current=activeCombat?.name||'';
 const notice='Du förhandsvisar <b>'+escAttr(scene.name||'vald scen')+'</b>. '+(current
  ?'Din aktiva strid <b>'+escAttr(current)+'</b> är oförändrad.'
  :'Ingen strid har startats.');
 const back=activeCombat?.id?'<button class="btn" type="button" onclick="selectCombatScene(\''+escAttr(combatActiveSceneId())+'\')">Visa aktiv strid</button>':'';
 const placed=preview?.combatants?.filter(c=>c.start_q!=null&&c.start_r!=null).length||0;
 const reserves=(preview?.combatants?.length||0)-placed;
 const error=combatScenePreviewError&&combatScenePreviewSceneId===String(scene.id)
  ?'<div class="combat-map-missing">Kunde inte visa kartan: '+escAttr(combatScenePreviewError)+'</div>':'';
 body.innerHTML='<div class="combat-shell combat-shell-idle combat-shell-scene-preview">'+
  '<aside class="combat-panel combat-participants"><h3>Stridsscen (förhandsvisning)</h3><div class="combat-participant-list">'+
  '<div class="combat-target-note">'+notice+'</div>'+
  '<div class="combat-target-note">'+(preview?placed+' placerade · '+reserves+' reserver':'Läser stridsscen…')+'</div>'+
  '</div><div id="combatGmControls" class="combat-gm-controls hidden"></div></aside>'+
  '<div class="combat-board-wrap combat-scene-preview-wrap"><div class="combat-board-head"><b>'+escAttr(scene.name||'Stridsscen')+'</b><span>Inte aktiv</span></div>'+
  '<div class="combat-board" style="aspect-ratio:'+Math.max(1,Number(preview?.width)||Number(scene.background_width)||1600)+' / '+Math.max(1,Number(preview?.height)||Number(scene.background_height)||1000)+'">'+
  (error||combatScenePreviewMapHtml(scene,preview))+'</div>'+
  '<div class="combat-scene-preview-footer"><span>Välj <b>Förbered</b> för att aktivera scenen med dess karta och kombatanter.</span>'+back+'</div></div></div>';
 renderCombatGmControls()
}
function selectCombatScene(id){
 ++combatScenePreviewRequest;
 combatSelectedSceneId=String(id||'');
 combatScenePreview=null;combatScenePreviewSceneId='';combatScenePreviewLoading=false;combatScenePreviewError='';
 renderCombat()
}
function renderCombatGmControls(){
 const host=$('combatGmControls');if(!host)return;
 if(!combatCanManage()){host.classList.add('hidden');host.innerHTML='';return}
 host.classList.remove('hidden');
 const scenes=Array.isArray(campaignCombatScenes)?campaignCombatScenes:[];
 if(scenes.length===1&&!combatSelectedSceneId)combatSelectedSceneId=String(scenes[0].id);
 const activeSceneId=combatActiveSceneId();
 const scene=combatSceneFromId(combatSelectedSceneId);
 const previewing=combatSceneSelectionIsPreview();
 host.innerHTML='<div class="combat-gm-control-copy"><span>SL · STRIDSSCEN</span><small>'+(previewing?'Förhandsvisning: '+escAttr(scene?.name||'vald scen')+' · Förbered aktiverar scenen efter bekräftelse.':'Pågående strid återupptas automatiskt · Play startar vald scen med nytt initiativ · Reset återställer aktiv scen utan nytt initiativ')+'</small></div>'+
  '<select id="combatScenePicker" onchange="selectCombatScene(this.value)" '+(combatSceneBusy?'disabled':'')+'>'+
    (scenes.length?scenes.map(row=>'<option value="'+escAttr(row.id)+'" '+(String(row.id)===String(combatSelectedSceneId)?'selected':'')+'>'+escAttr(row.name||'Stridsscen')+'</option>').join(''):'<option value="">Ingen stridsscen</option>')+
  '</select>'+
  '<button type="button" class="btn" onclick="prepareCombatScene()" '+(combatSceneBusy||!scene?'disabled':'')+'>⚙ Förbered</button>'+
   '<button type="button" class="btn" onclick="combatShowGmToolbox()" '+(!activeCombat||previewing?'disabled':'')+'>SL Board</button>'+
   '<button id="combatPlayBtn" class="btn combat-play-btn" type="button" onclick="playCombatScene()" '+(combatSceneBusy||!scene||(activeCombat&&!combatIsResetReadyForPlay(scene))?'disabled':'')+'>▶ Play</button>'+
  '<button id="combatResetBtn" class="btn combat-reset-btn" type="button" onclick="resetCombatScene()" '+(combatSceneBusy||!activeCombat||previewing?'disabled':'')+'>↻ Reset</button>'+
  (activeCombat&&['active','paused'].includes(activeCombat.status)&&!previewing?
    '<button id="combatPauseBtn" type="button" class="btn" onclick="combatTogglePauseResume()" '+((typeof combatLifecycleBusy!=='undefined'&&combatLifecycleBusy)||combatSceneBusy||combatStopBusy?'disabled':'')+'>'+
    ((typeof combatLifecycleBusy!=='undefined'&&combatLifecycleBusy)?'Sparar…':activeCombat.status==='paused'?'▶ Återuppta':'Ⅱ Pausa')+'</button>'+
    '<button id="combatStopBtn" type="button" class="btn combat-stop-btn" title="Avsluta striden och skapa en sammanfattning" onclick="combatFinishAndRecover()" '+(combatStopBusy||combatSceneBusy?'disabled':'')+'>'+
    (combatStopBusy?'Avslutar…':'■ Avsluta strid')+'</button>':'')+
  (activeCombat?'<span class="combat-gm-active">'+(activeCombat?.settings?.reset_ready_for_play===true?'Återställd · redo för Play: ':'Sparad: ')+escAttr(activeCombat.name||combatSceneFromId(activeSceneId)?.name||'Strid')+' · runda '+(Number(activeCombat.round_number)||1)+' · '+escAttr(combatPhaseLabel(activeCombat.phase))+'</span>':'<span class="combat-gm-active idle">Ingen aktiv strid</span>')
}
async function combatTogglePauseResume(){
 if(!combatCanManage()||!activeCombat?.id||!['active','paused'].includes(activeCombat.status)||combatLifecycleBusy||combatSceneBusy||combatStopBusy)return;
 const combatId=String(activeCombat.id),previousStatus=activeCombat.status,nextStatus=previousStatus==='active'?'paused':'active';
 combatLifecycleBusy=true;renderCombatGmControls();
 try{
  const rows=await dbJson('combat_instances?id=eq.'+encodeURIComponent(combatId)+'&campaign_id=eq.'+encodeURIComponent(centralCampaignId)+'&status=eq.'+encodeURIComponent(previousStatus)+'&select=id,status',{method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({status:nextStatus,updated_at:new Date().toISOString()})});
  if(!Array.isArray(rows)||!rows.some(row=>String(row.id)===combatId))throw new Error('Striden ändrades i en annan vy. Statusen har lästs in på nytt.');
  await loadActiveCombat(combatId,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte ändra stridsläge',error);alert('Kunde inte '+(nextStatus==='paused'?'pausa':'återuppta')+' striden: '+(error?.message||error));await loadActiveCombat(combatId,{preserveSelectedTarget:true}).catch(()=>{})}
 finally{combatLifecycleBusy=false;renderCombatGmControls()}
}
function combatNumber(value,fallback=null){
 if(value==null||value==='')return fallback;
 const n=Number(value);return Number.isFinite(n)?n:fallback
}
function combatStateValue(state,...keys){
 for(const key of keys){if(state&&state[key]!=null&&state[key]!=='')return state[key]}
 return null
}
// Authoritative handed equipment for NPCs, enemies and monsters.
// Historic records with no hand choices receive a right-hand weapon default.
function combatNpcNormalizeProfile(profile){
 const raw=profile||{};
 const weapons=(Array.isArray(raw.weapons)?raw.weapons:[]).map((item,i)=>({
  ...item,equipId:item.equipId||('npc-weapon-'+i)
 }));
 const shields=(Array.isArray(raw.shields)?raw.shields:[])
  .filter(item=>item&&String(item.name||'').trim())
  .map((item,i)=>({...item,equipId:item.equipId||('npc-shield-'+i)}));
 const previous=raw.currentEquipment;
 if(previous&&(Object.hasOwn(previous,'leftHand')||Object.hasOwn(previous,'rightHand'))){
  return {...raw,weapons,shields};
 }
 const refs={leftHand:null,rightHand:null};
 const hasAssignment=weapons.some(w=>w.hand!==undefined&&w.hand!=='')||
  shields.some(s=>s.hand!==undefined&&s.hand!=='');
 const assigned=weapons.map(w=>w.hand||'none');
 let shieldHand=shields[0]?.hand||'none';
 if(!hasAssignment){
  if(weapons.length){
   assigned[0]=String(weapons[0].handling||'').toUpperCase()==='2H'?'both':'right';
   if(assigned[0]!=='both'){
    if(shields.length)shieldHand='left';
    else if(weapons.length>1)assigned[1]='left';
   }
  }else if(shields.length)shieldHand='left';
 }
 const put=(slot,kind,item,hands=1)=>{
  if(!refs[slot])refs[slot]={kind,itemId:item.equipId,hands};
 };
 weapons.forEach((item,i)=>{
  const hand=String(item.handling||'').toUpperCase()==='2H'&&assigned[i]!=='none'?'both':assigned[i];
  if(hand==='both'){
   if(!refs.leftHand&&!refs.rightHand){put('leftHand','weapon',item,2);put('rightHand','weapon',item,2)}
  }else if(hand==='right'||hand==='left')put(hand+'Hand','weapon',item,1);
 });
 if(shields[0]&&(shieldHand==='left'||shieldHand==='right'))put(shieldHand+'Hand','shield',shields[0]);
 return {...raw,weapons,shields,currentEquipment:refs};
}
function combatSourceStats(sceneCombatant,sources){
 const state=sceneCombatant?.state&&typeof sceneCombatant.state==='object'?sceneCombatant.state:{};
 const source=sceneCombatant.source_type==='character'?sources.characters.get(sceneCombatant.source_id):
  sceneCombatant.source_type==='npc'?sources.npcs.get(sceneCombatant.source_id):
  sceneCombatant.source_type==='monster'?sources.monsters.get(sceneCombatant.source_id):null;
 const data=source?.data&&typeof source.data==='object'?source.data:{};
 const attributes=source?.attributes&&typeof source.attributes==='object'?source.attributes:{};
 const live=data.live&&typeof data.live==='object'?data.live:{};
 const derived=data.derived&&typeof data.derived==='object'?data.derived:{};
 const base=data.base&&typeof data.base==='object'?data.base:{};
 const strengthRaw=base.Styrka&&typeof base.Styrka==='object'?base.Styrka.v:(base.STY??base.Styrka);
 const sizeRaw=base.Storlek&&typeof base.Storlek==='object'?base.Storlek.v:(base.STO??base.Storlek);
 const smidighetRaw=base.Smidighet&&typeof base.Smidighet==='object'?base.Smidighet.v:(base.SMI??base.Smidighet);
 let smi=combatNumber(combatStateValue(state,'smi','SMI','smidighet'),combatNumber(smidighetRaw,combatNumber(attributes.SMI,10)));
 let sty=combatNumber(combatStateValue(state,'sty','STY','styrka'),combatNumber(strengthRaw,combatNumber(attributes.STY,10)));
 let sto=combatNumber(combatStateValue(state,'sto','STO','storlek'),combatNumber(sizeRaw,combatNumber(attributes.STO,10)));
 const sourceShields=Array.isArray(data.shields)?data.shields:
  Array.isArray(source?.shield)?source.shield:(source?.shield&&typeof source.shield==='object'?[source.shield]:[]);
 const sourceArmor=Array.isArray(data.armor)?data.armor:
  Array.isArray(source?.armor)?source.armor:(source?.armor&&typeof source.armor==='object'?[source.armor]:[]);
 const attackProfile={
  weapons:Array.isArray(data.weapons)?data.weapons:(Array.isArray(source?.weapons)?source.weapons:[]),
  equipment:Array.isArray(data.equipment)?data.equipment:[],
  currentEquipment:data.currentEquipment&&typeof data.currentEquipment==='object'?data.currentEquipment:null,
  shields:sourceShields,armor:sourceArmor,projectiles:Array.isArray(data.projectiles)?data.projectiles:[],
  ...(sceneCombatant.source_type==='character'&&globalThis.aleaArmRoles?{swordSlot:globalThis.aleaArmRoles.resolve(data)}:{}),
  damage_bonus:derived.Skadebonus??derived.skadebonus??null,
  ambidextrous:attributes.ambidextrous===true||data.ambidextrous===true,
  spells:(Array.isArray(data.spells)?data.spells:(Array.isArray(source?.spells)?source.spells:[])).map(spell=>{
   const rule=(Array.isArray(ruleSpells)?ruleSpells:[]).find(row=>(spell?.rule_id&&String(row.id)===String(spell.rule_id))||(row.name||'').localeCompare(spell?.name||'','sv',{sensitivity:'base'})===0);
   return {...spell,rule_id:rule?.id||null,attack_magic:rule?.attack_magic===true,damage_text:rule?.damage_text||'',range_text:rule?.range_text||'',school_id:rule?.school_id||null}
  }),
  sty,sto,smi
 };
 // Elemental/other unusual NPCs may have published KP independent of (FYS+STO)/2.
 let maxKp=combatNumber(combatStateValue(state,'max_kp','kp_max'),combatNumber(live.KPmax,combatNumber(attributes.KP,null)));
 if(maxKp==null&&attributes.FYS!=null&&attributes.STO!=null)maxKp=Math.ceil((Number(attributes.FYS)+Number(attributes.STO))/2);
 let currentKp=combatNumber(combatStateValue(state,'current_kp','kp'),combatNumber(live.KP,maxKp));
 let maxPsy=combatNumber(combatStateValue(state,'max_psy','psy_max'),combatNumber(live.PSYmax,combatNumber(attributes.PSY,null)));
 let currentPsy=combatNumber(combatStateValue(state,'current_psy','psy'),combatNumber(live.PSY,maxPsy));
 // A saved scene can contain old HP and PSY. Sheet-backed participants
 // always preview the same values the server binds when the encounter opens.
 if(sceneCombatant.source_type==='character'){
  maxKp=combatNumber(live.KPmax,maxKp);maxPsy=combatNumber(live.PSYmax,maxPsy);
  currentKp=combatNumber(live.KP,currentKp);currentPsy=combatNumber(live.PSY,currentPsy)
 }
 let move=combatNumber(combatStateValue(state,'movement_max','movement','move'),
  combatNumber(derived['Förflyttning'],combatNumber(attributes.FORFLYTTNING,combatNumber(attributes.SMI,10))));
 const propertyNames={STY:'Styrka',FYS:'Fysik',STO:'Storlek',SMI:'Smidighet',INT:'Intelligens',PSY:'Psykisk kraft',KAR:'Karisma'};
 const identity=data.identity&&typeof data.identity==='object'?data.identity:{};
 const raceName=String(combatStateValue(state,'figure_race','race_name','race')||
  source?.race||identity.ras||'Människa').trim()||'Människa';
 const genderName=String(combatStateValue(state,'gender','sex','kon')||
  source?.gender||identity.kon||'Man').trim()||'Man';
 const snapshot={};
 for(const [abbr,name] of Object.entries(propertyNames)){
  const sourceValue=base[name]?.v??base[abbr]?.v??base[name]??base[abbr]??attributes[abbr]??state?.attributes?.[abbr];
  const value=combatNumber(sourceValue,null);
  if(value!=null)snapshot[abbr]=value
 }
 snapshot.STY=sty;snapshot.STO=sto;snapshot.SMI=smi;
 return{
  current_kp:currentKp,max_kp:maxKp,current_psy:currentPsy,max_psy:maxPsy,
  movement_max:move,movement_remaining:move,smi,sty,sto,attributes:{...snapshot,ambidextrous:attributes.ambidextrous===true},
  attack_profile:sceneCombatant.source_type==='character'||typeof combatNpcNormalizeProfile!=='function'?attackProfile:combatNpcNormalizeProfile(attackProfile),
  flying:state.flying===true,race_name:raceName,gender:genderName,
  controller_user_id:sceneCombatant.source_type==='character'?(source?.owner_id||null):null,
  portrait_image_path:['npc','monster'].includes(sceneCombatant.source_type)?(source?.image_path||null):null,
  combat_icon_path:source?.combat_icon_path||null,
  round_background_path:sceneCombatant.source_type==='character'?(source?.round_background_path||null):null,
  round_background_focus:sceneCombatant.source_type==='character'?(data.roundBackgroundFocus||null):null
 }
}
async function combatLoadSceneRuntimeData(scene){
 const sceneId=encodeURIComponent(scene.id),campaignId=encodeURIComponent(centralCampaignId);
 const [sceneCombatants,sceneHexes,characters,npcs,monsters]=await Promise.all([
  dbJson('campaign_combat_scene_combatants?scene_id=eq.'+sceneId+'&select=*&order=sort_order.asc,name.asc'),
  dbJson('campaign_combat_scene_hexes?scene_id=eq.'+sceneId+'&select=q,r,movement_mode,sight_mode,movement_cost,notes&order=r.asc,q.asc'),
  dbJson('characters?campaign_id=eq.'+campaignId+'&select=id,name,owner_id,combat_icon_path,round_background_path,data'),
  dbJson('campaign_npcs?campaign_id=eq.'+campaignId+'&select=id,name,image_path,combat_icon_path,attributes,weapons,shield,armor,spells,race,gender'),
  dbJson('campaign_monsters?campaign_id=eq.'+campaignId+'&select=id,name,image_path,combat_icon_path,attributes,weapons,shield,armor,race,gender')
 ]);
 return{
  sceneCombatants:Array.isArray(sceneCombatants)?sceneCombatants:[],
  sceneHexes:Array.isArray(sceneHexes)?sceneHexes:[],
  sources:{
   characters:new Map((characters||[]).map(row=>[row.id,row])),
   npcs:new Map((npcs||[]).map(row=>[row.id,row])),
   monsters:new Map((monsters||[]).map(row=>[row.id,row]))
  }
 }
}
/* Enrich older saved combats in memory without rewriting persisted actions. */
async function combatHydrateFigureIdentity(){
 if(!combatCanManage()||!combatants.some(c=>!c.state?.race_name))return;
 try{
  const cid=encodeURIComponent(centralCampaignId);
  // Only for the isolated GM frame. Reuse two display fields between
  // snapshots, never a source record, game stats or actor permissions.
  const cache=globalThis.aleaTempoIdentities;
  const key=c=>[cid,activeCombat.id,c.id,c.source_type,c.source_id].join('/');
  const now=Date.now();
  const missing=combatants.filter(c=>{
   if(c.state?.race_name)return false;
   const hit=cache?.get(key(c));
   if(!hit||hit.until<=now)return true;
   c.state={...(c.state||{}),...hit.fields};
   return false;
  });
  if(!missing.length)return;
  const needs=type=>!cache||missing.some(c=>c.source_type===type);
  const [players,npcs,monsters]=await Promise.all([
   needs('character')?dbJson('characters?campaign_id=eq.'+cid+'&select=id,data'):[],
   needs('npc')?dbJson('campaign_npcs?campaign_id=eq.'+cid+'&select=id,race,gender'):[],
   needs('monster')?dbJson('campaign_monsters?campaign_id=eq.'+cid+'&select=id,race,gender'):[]
  ]);
  const lookups={
   character:new Map((players||[]).map(x=>[String(x.id),x])),
   npc:new Map((npcs||[]).map(x=>[String(x.id),x])),
   monster:new Map((monsters||[]).map(x=>[String(x.id),x]))
  };
  for(const c of missing){
   if(c.state?.race_name)continue;
   const source=lookups[c.source_type]?.get(String(c.source_id));
   if(!source)continue;
   const identity=source.data?.identity||{};
   const fields={
    race_name:String(source.race||identity.ras||'Människa'),
    gender:String(source.gender||identity.kon||'Man')};
   c.state={...(c.state||{}),...fields};
   cache?.set(key(c),{until:now+60000,fields});
  }
 }catch(error){console.warn('Ras/kön kunde inte läsas från äldre strid.',error)}
}
async function combatDeleteRuntime(combatId){
 if(!combatId)return;
 await dbJson('combat_instances?id=eq.'+encodeURIComponent(combatId),{method:'DELETE',headers:{'Prefer':'return=minimal'}})
}
async function combatArchiveRuntime(combatId,previousStatus){
 if(!combatId||!['setup','active','paused'].includes(previousStatus))return;
 const now=new Date().toISOString();
 const rows=await dbJson('combat_instances?id=eq.'+encodeURIComponent(combatId)+
  '&campaign_id=eq.'+encodeURIComponent(centralCampaignId)+
  '&status=eq.'+encodeURIComponent(previousStatus)+'&select=id,status',{
   method:'PATCH',headers:{'Prefer':'return=representation'},
   body:JSON.stringify({status:'completed',completed_at:now,updated_at:now})
  });
 if(!Array.isArray(rows)||!rows.some(row=>String(row.id)===String(combatId)))
  throw new Error('Den tidigare striden ändrades i en annan vy och kunde inte arkiveras säkert.')
}
function combatRollD10(){
 try{
  if(globalThis.crypto?.getRandomValues){
   const box=new Uint32Array(1),limit=Math.floor(4294967296/10)*10;
   do{globalThis.crypto.getRandomValues(box)}while(box[0]>=limit);
   return (box[0]%10)+1
  }
 }catch(_error){}
 return Math.floor(Math.random()*10)+1
}
const COMBAT_INITIATIVE_DICE_COLOR='#ded1a6';
const COMBAT_INITIATIVE_COLORS=['#d7544d','#4f86c6','#d4a72c','#68a05d','#9a69b4','#d87b39','#49a5a0','#cc6f92','#7e6ac8','#8a7a55'];
let combatInitiativeVisuals=new Map();
// Reserve combatants have placeholder coordinates. The flag is authoritative.
function combatIsOnBattlefield(row){
 return !!row&&row.state?.in_reserve!==true&&!['dead','removed'].includes(row.status)&&
  row.q!=null&&row.r!=null&&Number.isFinite(Number(row.q))&&Number.isFinite(Number(row.r))
}
function combatInitiativeEligible(row){
 return combatIsOnBattlefield(row)&&row.visible_to_players!==false
}
// Tie the fallback palette to actor identity instead of initiative rank or input order.
function combatInitiativeNpcColor(row){
 return row.side!=='enemies'&&row.source_type==='npc'?'#102e52':null
}
function combatInitiativeColors(rows){
 const byId=new Map((rows||[]).map(row=>[String(row.combatant_id??row.id),row]));
 return new Map([...byId.keys()].sort().map((id,index)=>[
  id,combatInitiativeNpcColor(byId.get(id))||COMBAT_INITIATIVE_COLORS[index%COMBAT_INITIATIVE_COLORS.length]
 ]))
}
function combatBuildInitiative(rows,dieByCombatant=new Map(),colorByCombatant=new Map()){
 const visible=(rows||[]).filter(combatInitiativeEligible);
 const results=visible.map((row,index)=>{
  const smi=Math.max(0,combatNumber(combatEffectiveAttribute(row,'SMI'),combatNumber(row.state?.smi,10)));
  const die=combatNumber(dieByCombatant.get(String(row.id)),null)??combatRollD10();
  return{
   combatant_id:row.id,
   name:row.name_snapshot,
   smi,die,total:smi+die,
   color:combatInitiativeNpcColor(row)||colorByCombatant.get(String(row.id))||COMBAT_INITIATIVE_COLORS[index%COMBAT_INITIATIVE_COLORS.length],
   original_sort:Number(row.sort_order)||index
  }
 }).sort((a,b)=>b.total-a.total||b.smi-a.smi||a.original_sort-b.original_sort||String(a.name).localeCompare(String(b.name),'sv'));

 const rankById=new Map(results.map((result,index)=>[String(result.combatant_id),index+1]));
 const resultById=new Map(results.map(result=>[String(result.combatant_id),result]));
 rows.forEach((row,index)=>{
  const result=resultById.get(String(row.id));
  if(result){
   const rank=rankById.get(String(row.id));
   row.sort_order=rank-1;
   row.state={...(row.state||{}),initiative_roll:result.die,initiative_total:result.total,initiative_rank:rank}
  }else{
   const state={...(row.state||{})};
   delete state.initiative_rank;delete state.initiative_roll;delete state.initiative_total;
   row.state=state;
   row.sort_order=1000+(Number(row.sort_order)||index)
  }
 });
 return{
  formula:'SMI+1T10',
  status:'resolved',
  rolled_at:new Date().toISOString(),
  order:results.map(result=>result.combatant_id),
  results:results.map((result,index)=>({...result,rank:index+1}))
 }
}
function combatInitiativeEntries(rows){
 const eligible=(rows||[]).filter(combatInitiativeEligible);
 const colors=combatInitiativeColors(eligible);
 return eligible.map((row,index)=>({
  combatant_id:String(row.id),
  name:row.name_snapshot||'Kombatant',
  smi:Math.max(0,combatNumber(row.state?.smi,10)),
  color:colors.get(String(row.id)),
  groupId:index
 }))
}
function combatInitiativeDiceMap(raw,entries){
 const byGroup=new Map(),sequential=[];
 for(const item of (Array.isArray(raw)?raw:[])){
  if(Array.isArray(item?.rolls)&&item.rolls.length){
   const roll=item.rolls[0],value=Number(roll?.value??roll?.result);
   const group=Number(item.id??item.groupId??roll?.groupId);
   if(Number.isInteger(value)&&value>=1&&value<=10){
    if(Number.isFinite(group))byGroup.set(group,value);
    sequential.push(value)
   }
  }else{
   const value=Number(item?.value??item?.result),group=Number(item?.groupId);
   if(Number.isInteger(value)&&value>=1&&value<=10){
    if(Number.isFinite(group))byGroup.set(group,value);
    sequential.push(value)
   }
  }
 }
 const values=new Map();
 entries.forEach((entry,index)=>{
  const value=byGroup.get(entry.groupId)??sequential[index];
  if(Number.isInteger(value)&&value>=1&&value<=10)values.set(entry.combatant_id,value)
 });
 return values
}
let combatInitiativeTransferTimer=null,combatInitiativeTransferToken=0;
function combatCancelInitiativeTransfer(){
 combatInitiativeTransferToken++;
 if(combatInitiativeTransferTimer){clearTimeout(combatInitiativeTransferTimer);combatInitiativeTransferTimer=null}
 document.querySelectorAll('.combat-initiative-flyer').forEach(node=>node.remove())
}
function combatInitiativeTransferToOrder(initiative){
 const host=$('combatInitiativeLegend');if(!host||!initiative?.results?.length)return;
 combatCancelInitiativeTransfer();
 const token=combatInitiativeTransferToken;
 const results=[...initiative.results].sort((a,b)=>(Number(a.rank)||999)-(Number(b.rank)||999));
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 const transferOne=index=>{
  if(token!==combatInitiativeTransferToken)return;
  if(index===0)combatFadeInitiativeDice();
  if(index>=results.length){
   combatInitiativeTransferTimer=setTimeout(()=>{
    if(token!==combatInitiativeTransferToken)return;
    host.classList.remove('show','resolved','transferring');
    host.querySelectorAll('.combat-initiative-chip').forEach(chip=>chip.classList.remove('departing'))
   },reduced?80:320);
   return
  }
  const result=results[index];
  const chip=host.querySelector('.combat-initiative-chip[data-combatant-id="'+CSS.escape(String(result.combatant_id))+'"]');
  const target=document.querySelector('.combatant-card[data-combatant-id="'+CSS.escape(String(result.combatant_id))+'"] .combat-order-number');
  if(!chip||!target){
   combatInitiativeTransferTimer=setTimeout(()=>transferOne(index+1),reduced?60:220);
   return
  }
  chip.classList.add('departing');
  target.classList.add('initiative-arrival');
  setTimeout(()=>target.classList.remove('initiative-arrival'),reduced?120:720);
  if(reduced){
   chip.style.visibility='hidden';
   combatInitiativeTransferTimer=setTimeout(()=>transferOne(index+1),90);
   return
  }
  const from=chip.getBoundingClientRect(),to=target.getBoundingClientRect();
  const flyer=chip.cloneNode(true);
  flyer.classList.add('combat-initiative-flyer');
  flyer.classList.remove('departing');
  Object.assign(flyer.style,{
   position:'fixed',
   left:from.left+'px',
   top:from.top+'px',
   width:from.width+'px',
   height:from.height+'px',
   margin:'0',
   zIndex:'1800',
   pointerEvents:'none'
  });
  document.body.appendChild(flyer);
  const dx=(to.left+to.width/2)-(from.left+from.width/2);
  const dy=(to.top+to.height/2)-(from.top+from.height/2);
  const animation=flyer.animate([
   {transform:'translate(0,0) scale(1)',opacity:1,filter:'brightness(1)'},
   {transform:'translate('+(dx*.78)+'px,'+(dy*.78)+'px) scale(.72)',opacity:.86,filter:'brightness(1.15)',offset:.72},
   {transform:'translate('+dx+'px,'+dy+'px) scale(.42)',opacity:.08,filter:'brightness(1.35)'}
  ],{duration:680,easing:'cubic-bezier(.2,.75,.25,1)',fill:'forwards'});
  animation.finished.catch(()=>{}).finally(()=>flyer.remove());
  combatInitiativeTransferTimer=setTimeout(()=>transferOne(index+1),520)
 };
 host.classList.add('transferring');
 combatInitiativeTransferTimer=setTimeout(()=>transferOne(0),reduced?700:3000)
}
function combatShowInitiativeLegend(entries,initiative=null,options){
 const host=$('combatInitiativeLegend');if(!host)return;
 combatCancelInitiativeTransfer();
 const results=new Map((initiative?.results||[]).map(result=>[String(result.combatant_id),result]));
 const displayEntries=initiative?.results?.length
  ?[...entries].sort((a,b)=>(Number(results.get(a.combatant_id)?.rank)||999)-(Number(results.get(b.combatant_id)?.rank)||999))
  :entries;
 host.innerHTML='<div class="combat-initiative-title">Initiativ · SMI + T10</div><div class="combat-initiative-chips">'+displayEntries.map(entry=>{
  const result=results.get(entry.combatant_id);
  return '<div class="combat-initiative-chip" data-combatant-id="'+escAttr(entry.combatant_id)+'" style="--initiative-color:'+entry.color+'">'+
   '<i></i><b>'+escAttr(entry.name)+'</b>'+
   (result?'<span>T10 '+result.die+' + SMI '+result.smi+' = <strong>'+result.total+'</strong> · #'+result.rank+'</span>':'<span>T10 rullar… · SMI '+entry.smi+'</span>')+
  '</div>'
 }).join('')+'</div>';
 host.classList.add('show');
 host.classList.toggle('resolved',!!initiative);
 if(initiative?.results?.length)combatInitiativeTransferToOrder(initiative,options)
}
// The map already committed these faces. Never call the random roller for
// this replay. A lightweight fallback preserves the same values.
function combatPresentRecordedInitiative(entries,results){
 if(combatDiceBusy||!entries.length||entries.length!==results.length)return false;
 const layer=$('combatDiceLayer');
 if(!layer||$('combatRecordedInitiativeDice'))return false;
 const stage=document.createElement('div');
 stage.id='combatRecordedInitiativeDice';
 stage.className='combat-recorded-initiative-dice';
 stage.setAttribute('aria-hidden','true');
 layer.append(stage);
 if(!combatPositionDiceLayer()){stage.remove();return false}
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 if(!reduced){window.aleaAudio?.play('dice.roll');combatShowInitiativeLegend(entries)}
 const showResults=()=>{
  if(!stage.isConnected)return;
  combatShowInitiativeLegend(entries,{results});
  if(!reduced)window.aleaAudio?.play('dice.land');
 };
 function fallback(){
  if(!stage.isConnected)return;
  stage.dataset.renderer='fallback';
  const dice=results.map((result,index)=>{
   const die=document.createElement('span');
   die.className='svg-die d10'+(reduced?'':' rolling');
   die.dataset.face=String(result.die);
   die.style.setProperty('--initiative-die-color',entries[index]?.color||COMBAT_INITIATIVE_DICE_COLOR);
   die.style.setProperty('--sx',(index%2?-94:94)+'px');
   die.style.setProperty('--sy','-92px');
   die.style.setProperty('--r0',index%2?'290deg':'-290deg');
   die.style.setProperty('--r1',index%2?'165deg':'-165deg');
   die.style.setProperty('--r2',index%2?'-25deg':'25deg');
   die.style.setProperty('--r3','12deg');
   die.style.setProperty('--r4','-5deg');
   die.style.setProperty('--rf','0deg');
   die.innerHTML=dieSvg(10,result.die);
   return die
  });
  stage.replaceChildren(...dice);
  setTimeout(showResults,reduced?0:1280);
 }
 const play=window.aleaPlayRecordedInitiative;
 if(reduced||typeof play!=='function')fallback();
 else{
  // Give the committed turn, legend and controls a frame before starting
  // a new WebGL context. Never revive a superseded roll.
  const start=()=>{if(stage.isConnected)Promise.resolve().then(()=>play(stage,results.map(result=>result.die),entries.map(entry=>entry.color))).then(showResults).catch(fallback);};
  if(window.aleaDuelFrame)requestAnimationFrame(()=>setTimeout(start,0));
  else start();
 }
 return true
}
function combatHideInitiativeLegend(){
 combatClearRecordedInitiative();
 combatCancelInitiativeTransfer();
 const host=$('combatInitiativeLegend');if(host){host.classList.remove('show','resolved','transferring');host.querySelectorAll('.combat-initiative-chip').forEach(chip=>chip.style.visibility='')}
}
async function combatRollLegacyInitiative(entries){
 combatShowInitiativeLegend(entries);
 combatShowDiceHost();
 combatPositionDiceLayer();
 const readout=$('combatDiceReadout');if(readout)readout.classList.remove('show');
 try{await window.alea3dCombatClear?.()}catch(_){}
 let dieMap=new Map(),used3d=false;
 const initiativeRollStartedAt=performance.now();
 if(typeof window.alea3dCombatRoll==='function'){
  try{
   const notation=entries.map(entry=>({qty:1,sides:10,theme:'default',themeColor:entry.color}));
   const raw=await window.alea3dCombatRoll(notation);
   dieMap=combatInitiativeDiceMap(raw,entries);
   if(dieMap.size!==entries.length)throw new Error('Kunde inte koppla samtliga initiativtärningar till rätt kombatant.');
   used3d=true
  }catch(error){
   console.warn('Samtidigt initiativkast i DiceBox misslyckades, använder reservslag.',error);
   dieMap=new Map()
  }
 }
 if(dieMap.size!==entries.length){
  entries.forEach(entry=>dieMap.set(entry.combatant_id,combatRollD10()))
 }
 await combatWaitForInitiativeDiceToSettle(initiativeRollStartedAt,used3d);
 return dieMap
}
async function combatRollAndApplyInitiative(instanceId,{roundNumber=null,previousTurn=null}={}){
 const initiativeRound=Math.max(1,Number(roundNumber??activeCombat?.round_number)||1);
 const entries=combatInitiativeEntries(combatants);
 if(!entries.length){
  await dbJson('combat_instances?id=eq.'+encodeURIComponent(instanceId),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({initiative:{formula:'SMI+1T10',status:'resolved',rolled_at:new Date().toISOString(),order:[],results:[]},active_actor_id:null,phase:'movement'})
  });
  return
 }
 combatInitiativeVisuals=new Map(entries.map(entry=>[entry.combatant_id,entry]));
 // In the adventure frame both viewers replay the saved log. Use the
 // existing T10 generator once and never wait for the presentation to land.
 const replay=document.documentElement.classList.contains('adventure-encounter-document');
 const dieMap=replay?new Map():await combatRollLegacyInitiative(entries);
 const colors=new Map(entries.map(entry=>[entry.combatant_id,entry.color]));
 const initiative=combatBuildInitiative(combatants,dieMap,colors);
 const firstActorId=initiative.order[0]||null;

 await Promise.all(combatants.map(row=>dbJson('combatants?id=eq.'+encodeURIComponent(row.id),{
  method:'PATCH',headers:{'Prefer':'return=minimal'},
  body:JSON.stringify({sort_order:row.sort_order,state:row.state,updated_at:new Date().toISOString()})
 })));
 const logRows=initiative.results.map(result=>({
  combat_id:instanceId,campaign_id:centralCampaignId,round_number:initiativeRound,phase:'initiative',
  actor_id:result.combatant_id,target_id:null,event_type:'initiative',
  message:'#'+result.rank+' '+result.name+' · SMI '+result.smi+' + T10 '+result.die+' = '+result.total,
  details:{rank:result.rank,smi:result.smi,die:result.die,total:result.total,color:result.color,formula:'SMI+1T10'},
  player_visible:true
 }));
 const stage=previousTurn&&window.aleaTempoFrame&&window.aleaStageRoundUndo?.(previousTurn,initiative);
 if(stage){
  const [logs,areas]=await Promise.all([
   dbJson('combat_log?select=id',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(logRows)}),
   dbJson('combat_area_events?combat_id=eq.'+encodeURIComponent(instanceId)+'&select=id&order=id.desc&limit=1')
  ]);
  const settings=stage(logs,areas);
  const rows=await dbJson('combat_instances?id=eq.'+encodeURIComponent(instanceId)+
   '&status=eq.active&phase=eq.initiative&round_number=eq.'+initiativeRound+
   '&active_actor_id=is.null&active_responder_id=is.null&select=id',{
    method:'PATCH',headers:{Prefer:'return=representation'},
    body:JSON.stringify({initiative,active_actor_id:firstActorId,phase:'movement',settings,updated_at:new Date().toISOString()})
   });
  if(rows?.length!==1||rows[0].id!==instanceId)throw Error('Ronden har ändrats. Kontrollera initiativet.');
  if(!replay)combatShowInitiativeLegend(entries,initiative);
  return {checkpoint:true};
 }
 await dbJson('combat_instances?id=eq.'+encodeURIComponent(instanceId),{
  method:'PATCH',headers:{'Prefer':'return=minimal'},
  body:JSON.stringify({initiative,active_actor_id:firstActorId,phase:'movement',updated_at:new Date().toISOString()})
 });

 if(logRows.length)await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(logRows)});
 if(!replay)combatShowInitiativeLegend(entries,initiative)
}
function combatCaptureInitiativeForReset(){
 const previous=activeCombat?.initiative&&typeof activeCombat.initiative==='object'?activeCombat.initiative:{};
 const resultById=new Map((Array.isArray(previous.results)?previous.results:[]).map(result=>[String(result.combatant_id),result]));
 const entries=(combatants||[]).filter(combatInitiativeEligible).map(row=>{
  const key=String(row.source_instance_key||'');
  const rank=combatNumber(row.state?.initiative_rank,null);
  const roll=combatNumber(row.state?.initiative_roll,null);
  const total=combatNumber(row.state?.initiative_total,null);
  if(!key||rank==null)return null;
  return{
   key,rank,roll,total,
   smi:combatNumber(row.state?.smi,null),
   result:resultById.get(String(row.id))||null
  }
 }).filter(Boolean).sort((a,b)=>a.rank-b.rank);
 return{
  formula:previous.formula||'SMI+1T10',
  rolled_at:previous.rolled_at||null,
  entries
 }
}
async function combatCreateRuntimeFromScene(scene,{initiativeSnapshot=null,resetReady=false}={}){
 const runtime=await combatLoadSceneRuntimeData(scene);
 const instanceId=crypto.randomUUID();
 const roundPool=await window.aleaRoundGallery?.getActivePool?.()||[];
 const roundBackgroundId=roundPool.length?roundPool[Math.floor(Math.random()*roundPool.length)].id:null;
 const settings={
  ...(scene.settings&&typeof scene.settings==='object'?scene.settings:{}),
  scene_id:scene.id,
  source:'campaign_combat_scene',
  development_mode:'movement',
  reset_ready_for_play:resetReady===true,
  round_background_id:roundBackgroundId,
  background_image_path:scene.background_image_path||null,
  background_width:scene.background_width||null,
  background_height:scene.background_height||null
 };
 const combatantRows=runtime.sceneCombatants.map((row,index)=>{
  const stats=combatSourceStats(row,runtime.sources);
  const side=(row.state?.side&&['heroes','enemies','neutral'].includes(row.state.side))
    ?row.state.side
    :(row.combatant_type==='enemy'||row.combatant_type==='monster'?'enemies':'heroes');
  const sourceType=['character','npc','monster'].includes(row.source_type)?row.source_type:null;
  if(!sourceType||!row.source_id)return null;
  const id=crypto.randomUUID();
  const customPath=sourceType==='character'?stats.round_background_path:null;
  const randomArt=customPath?null:(roundPool.length?roundPool[Math.floor(Math.random()*roundPool.length)]:null);
  const roundArtSource=customPath?'character':'library';
  const roundArtPath=customPath||(randomArt?.image_path||'assets/combat/round-hero-battle-pilot.avif');
  return{
   id,combat_id:instanceId,campaign_id:centralCampaignId,source_type:sourceType,source_id:row.source_id,
   source_instance_key:sourceType+':'+row.source_id+':'+Math.max(1,Number(row.instance_no)||1),
   name_snapshot:row.name||'Kombatant',side,controller_user_id:stats.controller_user_id,
   q:row.start_q==null?0:Number(row.start_q),r:row.start_r==null?0:Number(row.start_r),
   flying:stats.flying,visible_to_players:row.visible_to_players!==false,
   current_kp:stats.current_kp,max_kp:stats.max_kp,current_psy:stats.current_psy,max_psy:stats.max_psy,
   movement_max:stats.movement_max,movement_remaining:stats.movement_remaining,status:row.start_q==null||row.start_r==null?'removed':'active',action_plan:[],
   state:{...(row.state||{}),race_name:stats.race_name,gender:stats.gender,round_background_source:roundArtSource,round_background_path:roundArtPath,round_background_id:randomArt?.id||null,round_background_focus:stats.round_background_focus||null,portrait_image_path:stats.portrait_image_path,combat_icon_path:stats.combat_icon_path,footprint:{shape:combatFootprintShape({name:row.name,state:row.state}),facing:combatFootprintFacing({state:row.state})},in_reserve:row.start_q==null||row.start_r==null,smi:stats.smi,sty:stats.sty,attributes:stats.attributes,attack_profile:stats.attack_profile,scene_combatant_id:row.id,scene_start_q:row.start_q,scene_start_r:row.start_r},
   sort_order:Number(row.sort_order)||index
  }
 }).filter(Boolean);

 let initiative={formula:'SMI+1T10',status:'pending',rolled_at:null,order:[],results:[]};
 let startPhase='initiative',startActorId=null;
 const preservedEntries=Array.isArray(initiativeSnapshot?.entries)?initiativeSnapshot.entries:[];
 if(preservedEntries.length){
  const rowByKey=new Map(combatantRows.map(row=>[String(row.source_instance_key||''),row]));
  const order=[],results=[];
  preservedEntries.forEach((entry,index)=>{
   const row=rowByKey.get(String(entry.key||''));if(!combatInitiativeEligible(row))return;
   const rank=Math.max(1,combatNumber(entry.rank,index+1));
   const roll=combatNumber(entry.roll,null),total=combatNumber(entry.total,null),smi=combatNumber(entry.smi,combatNumber(row.state?.smi,10));
   row.sort_order=rank-1;
   row.state={...(row.state||{}),initiative_rank:rank,initiative_roll:roll,initiative_total:total};
   order.push(row.id);
   results.push({
    ...(entry.result&&typeof entry.result==='object'?entry.result:{}),
    combatant_id:row.id,name:row.name_snapshot,smi,die:roll,total,rank
   })
  });
  const orderedIds=new Set(order.map(String));
  combatantRows.forEach((row,index)=>{if(!orderedIds.has(String(row.id)))row.sort_order=1000+index});
  initiative={
   formula:initiativeSnapshot.formula||'SMI+1T10',
   status:'resolved',
   rolled_at:initiativeSnapshot.rolled_at||new Date().toISOString(),
   order,results
  };
  startPhase='movement';
  startActorId=order[0]||null
 }

 let instanceCreated=false;
 try{
  const pendingInitiative={formula:'SMI+1T10',status:'pending',rolled_at:null,order:[],results:[]};
  const sessionId=await window.aleaGetActiveGameSessionId?.()||null;
  await dbJson('combat_instances',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
   id:instanceId,campaign_id:centralCampaignId,session_id:sessionId,event_id:scene.source_event_id||null,map_id:scene.map_id||null,
   name:scene.name||'Strid',status:resetReady?'setup':'active',round_number:1,phase:'initiative',winning_side:null,
   initiative:pendingInitiative,active_actor_id:null,settings,started_by:activeUser()?.id||null,started_at:new Date().toISOString(),completed_at:null
  })});
  instanceCreated=true;

  if(combatantRows.length)await dbJson('combatants',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(combatantRows)});

  const hexRows=runtime.sceneHexes.map(row=>({
   combat_id:instanceId,campaign_id:centralCampaignId,q:Number(row.q),r:Number(row.r),
   movement_mode:row.movement_mode||'free',sight_mode:row.sight_mode||'clear',
   movement_cost:Number(row.movement_cost)||1,notes:row.notes||''
  }));
  if(hexRows.length)await dbJson('combat_hexes',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(hexRows)});

  if(startActorId){
   await dbJson('combat_instances?id=eq.'+encodeURIComponent(instanceId),{
    method:'PATCH',headers:{'Prefer':'return=minimal'},
    body:JSON.stringify({initiative,active_actor_id:startActorId,phase:startPhase,updated_at:new Date().toISOString()})
   })
  }
  return instanceId
 }catch(error){
  if(instanceCreated){
   try{await combatDeleteRuntime(instanceId)}catch(cleanupError){console.error('Kunde inte städa misslyckad stridsruntime',cleanupError)}
  }
  throw error
 }
}

async function combatStartScene(sceneId,{reset=false,prepare=false}={}){
 if(!combatCanManage()||combatSceneBusy)return;
 if(activeCombat?.status!=='completed'&&combatAmmoSpends.length>0){
  alert('Avsluta först striden och välj om projektiler kan återhämtas innan du byter eller återställer stridsscen.');
  return;
 }
 const scene=combatSceneFromId(sceneId);if(!scene){alert('Välj en stridsscen.');return}
 combatSceneBusy=true;renderCombatGmControls();
 const previousCombatId=activeCombat?.id||null;
 const previousCombatStatus=activeCombat?.status||null;
 const previousCombatCompleted=activeCombat?.status==='completed';
 let replacementCombatId=null,replacementCommitted=false;
 try{
  const initiativeSnapshot=reset?combatCaptureInitiativeForReset():null;
  replacementCombatId=await combatCreateRuntimeFromScene(scene,{initiativeSnapshot,resetReady:reset||prepare});
  combatSelectedSceneId=String(scene.id);
  await loadActiveCombat(replacementCombatId);
  if(String(activeCombat?.id||'')!==String(replacementCombatId))throw new Error('Den nya stridsruntime-instansen kunde inte verifieras.');
  if(!reset&&!prepare)await combatRollAndApplyInitiative(replacementCombatId);
  if(previousCombatId&&String(previousCombatId)!==String(replacementCombatId)&&!previousCombatCompleted)
   await combatArchiveRuntime(previousCombatId,previousCombatStatus);
  replacementCommitted=true;
  await loadActiveCombat(replacementCombatId);
 }catch(e){
  console.error('Kunde inte starta stridsscen',e);
  if(replacementCombatId&&!replacementCommitted){
   try{await combatDeleteRuntime(replacementCombatId)}catch(cleanupError){console.error('Kunde inte återställa efter misslyckat byte av stridsruntime',cleanupError)}
  }
  if(previousCombatId&&!replacementCommitted){
   try{await loadActiveCombat(previousCombatId)}catch(_error){}
  }else if(replacementCombatId&&replacementCommitted){
   try{await loadActiveCombat(replacementCombatId)}catch(_error){}
  }
  alert((reset?'Reset':'Play')+' kunde inte genomföras: '+(e?.message||e))
 }finally{
  combatSceneBusy=false;
  renderCombatGmControls()
 }
}
function combatIsResetReadyForPlay(scene){
 return !!activeCombat?.id&&
  activeCombat?.settings?.reset_ready_for_play===true&&
  String(combatActiveSceneId())===String(scene?.id||'')
}
function combatConfirmReplaceActiveRuntime(scene){
 if(!activeCombat?.id||combatIsResetReadyForPlay(scene))return true;
 const activeName=activeCombat.name||combatSceneFromId(combatActiveSceneId())?.name||'Strid';
 const selectedName=scene?.name||'vald stridsscen';
 return confirm('En pågående strid ("'+activeName+'") är sparad och kan återupptas där den slutade.\n\nPlay startar "'+selectedName+'" från början och ersätter den sparade striden. Vill du fortsätta?')
}
async function prepareCombatScene(){
 await loadCombatSceneChoices();
 const scene=combatSceneFromId(combatSelectedSceneId);
 if(!scene)return alert('Välj en stridsscen.');
 if(activeCombat?.id&&!combatConfirmReplaceActiveRuntime(scene))return;
 combatGmPlacementId=null;
 return combatStartScene(scene.id,{prepare:true})
}
async function combatPlayPreparedScene(){
 if(!combatCanManage()||!activeCombat?.id||combatSceneBusy)return;
 if(!combatants.some(combatInitiativeEligible))return alert('Placera minst en kombatant på hexkartan innan Play.');
 combatGmPlacementId=null;
 const id=activeCombat.id,settings={...(activeCombat.settings||{}),reset_ready_for_play:false};
 combatSceneBusy=true;renderCombatGmControls();
 try{
  await dbJson('combat_instances?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'active',phase:'initiative',initiative:{formula:'SMI+1T10',status:'pending',rolled_at:null,order:[],results:[]},active_actor_id:null,active_responder_id:null,settings,updated_at:new Date().toISOString()})});
  await loadActiveCombat(id);
  await combatRollAndApplyInitiative(id);
  await loadActiveCombat(id)
 }catch(error){
  console.error('Play efter förberedelse misslyckades',error);
  try{await dbJson('combat_instances?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'setup',settings:{...settings,reset_ready_for_play:true},updated_at:new Date().toISOString()})});await loadActiveCombat(id)}catch(restoreError){console.error('Kunde inte återställa förberedelser',restoreError)}
  alert('Play kunde inte genomföras: '+(error?.message||error))
 }finally{combatSceneBusy=false;renderCombatGmControls()}
}
async function playCombatScene(){
 await loadCombatSceneChoices();
 const scene=combatSceneFromId(combatSelectedSceneId);
 if(activeCombat?.id&&combatIsResetReadyForPlay(scene))return combatPlayPreparedScene();
 if(activeCombat?.id&&!combatConfirmReplaceActiveRuntime(scene))return;
 return combatStartScene(combatSelectedSceneId,{reset:false})
}
async function resetCombatScene(){
 const sceneId=combatActiveSceneId()||combatSelectedSceneId;
 if(!sceneId)return;
 combatSelectedSceneId=sceneId;
 return combatStartScene(sceneId,{reset:true})
}
async function combatRuntimeMapRecord(){
 if(!activeCombat?.map_id)return null;
 let map=(campaignMaps||[]).find(row=>String(row.id)===String(activeCombat.map_id))||null;
 if(map)return map;
 try{
  let rows=await dbJson('campaign_maps?id=eq.'+encodeURIComponent(activeCombat.map_id)+'&select=id,name,image_path,width,height&limit=1');
  map=rows?.[0]||null;
  if(map&&Array.isArray(campaignMaps)&&!campaignMaps.some(row=>String(row.id)===String(map.id)))campaignMaps.push(map);
  return map
 }catch(error){
  console.warn('Kunde inte läsa stridskartans kartpost',error);
  return null
 }
}
async function loadCombatRuntimeBackground(){
 combatRuntimeMapUrl='';combatRuntimeMapMeta=null;combatRuntimeMapError='';
 if(!activeCombat)return;
 const settings=activeCombat.settings&&typeof activeCombat.settings==='object'?activeCombat.settings:{};
 try{
  if(settings.background_image_path){
   if(typeof getCombatSceneBackgroundUrl!=='function')throw new Error('Bakgrundsläsaren för stridsscener saknas.');
   combatRuntimeMapUrl=await getCombatSceneBackgroundUrl(settings.background_image_path);
   combatRuntimeMapMeta={
    width:Math.max(1,Number(settings.background_width)||1600),
    height:Math.max(1,Number(settings.background_height)||1000),
    name:activeCombat.name||'Stridskarta'
   };
   return
  }
  const map=await combatRuntimeMapRecord();
  if(map?.image_path){
   if(typeof getMapImageUrl!=='function')throw new Error('Kartläsaren är inte tillgänglig.');
   combatRuntimeMapUrl=await getMapImageUrl(map);
   combatRuntimeMapMeta={
    width:Math.max(1,Number(map.width)||1600),
    height:Math.max(1,Number(map.height)||1000),
    name:map.name||activeCombat.name||'Stridskarta'
   };
  }
 }catch(error){
  combatRuntimeMapError=error?.message||String(error);
  console.error('Kunde inte läsa bakgrundsbild för aktiv strid',error)
 }
}
function combatRuntimeGeometry(){
 const settings=activeCombat?.settings&&typeof activeCombat.settings==='object'?activeCombat.settings:{};
 const meta=combatRuntimeMapMeta;
 if(!meta)return null;
 const width=Math.max(1,Number(meta.width)||1600),height=Math.max(1,Number(meta.height)||1000);
 const rows=Math.max(2,Number(settings.rows)||Math.round((Number(settings.map_height_m)||45)/(Number(settings.hex_m)||1.5))||30);
 const scale=Math.max(.5,Math.min(1.5,Number(settings.hex_scale)||1));
 const rowPitch=(height/rows)*scale,size=rowPitch/1.5,xPitch=Math.sqrt(3)*size;
 return{
  width,height,rows,size,xPitch,rowPitch,
  offsetX:Number(settings.offset_x)||0,
  offsetY:Number(settings.offset_y)||0
 }
}
function combatMapFrameStyle(){
 const g=combatRuntimeGeometry();
 const width=Math.max(1,Number(g?.width)||1600),height=Math.max(1,Number(g?.height)||1000);
 return 'aspect-ratio:'+width+' / '+height
}
function combatMapFooterHtml(){
 const names=[combatRuntimeMapMeta?.name,activeCombat?.name].map(value=>String(value||'').trim());
 const name=names.find(label=>label&&!/^(?:file[\s_-]*)?[0-9a-f]{16,}(?:\.[a-z0-9]+)?$/i.test(label))||'Aktiv stridsscen';
 return '<div class="combat-board-footer">'+
  '<div class="combat-board-footer-head">'+
   '<div class="combat-board-description"><span>Hexkarta</span><small>'+escAttr(name)+'</small></div>'+
   '<div class="combat-map-zoom-controls" role="group" aria-label="Kartans zoom och position">'+
    '<button type="button" title="Zooma ut" aria-label="Zooma ut" onclick="combatMapZoomStep(-1)">−</button>'+
    '<button id="combatMapZoomLabel" type="button" title="Återställ kartvy" aria-label="Zoomnivå, återställ kartvy" onclick="combatMapResetView()">'+Math.round((combatMapView.zoom||1)*100)+'%</button>'+
    '<button type="button" title="Zooma in" aria-label="Zooma in" onclick="combatMapZoomStep(1)">+</button>'+
    '<button type="button" class="combat-map-fit-btn" title="Fokusera alla kombatanter" aria-label="Fokusera alla kombatanter" onclick="combatMapFitCombatants()">◎</button>'+
    '<button type="button" title="Återställ kartvy" aria-label="Återställ kartvy" onclick="combatMapResetView()">⌂</button>'+
   '</div>'+
  '</div>'+
  '<div class="combat-board-legends" aria-label="Kartförklaring">'+
   '<div class="combat-board-legend-group combat-board-terrain">'+
    '<div class="combat-board-legend-title">Terräng</div>'+
    '<div class="combat-legend"><span class="terrain-free">Fri</span><span class="terrain-difficult">Svår</span><span class="terrain-blocked">Blockerad</span></div>'+
   '</div>'+
   '<div class="combat-board-legend-group combat-board-status">'+
    '<div class="combat-board-legend-title">Under strid</div>'+
    '<div class="combat-move-legend"><span class="keep-action">Handling kvar</span><span class="spend-action">Full rörelse</span></div>'+
   '</div>'+
  '</div>'+
  (typeof window==='undefined'?'':window.aleaAstridPaperDoll?.controlsHtml?.()||'')+
 '</div>'
}
function combatMapPresetsHtml(){
 const active=combatActiveActor();
 const presets=[['near','Nära','3 hex runt aktuell kombatant'],['medium','Mellan','6 hex runt aktuell kombatant'],['large','Stor','Visa hela kartan']];
 return '<div class="combat-map-presets" role="group" aria-label="Kartutsnitt">'+
  presets.map(([key,label,description])=>
   '<button type="button" class="combat-map-preset'+(combatMapPreset===key?' selected':'')+
   '" data-map-preset="'+key+'" title="'+description+'" aria-label="'+label+' – '+description+
   '" aria-pressed="'+(combatMapPreset===key?'true':'false')+'" onclick="combatMapSetPreset(\''+key+'\')"'+
   (!active&&key!=='large'?' disabled':'')+'><span class="combat-map-preset-text">'+label+'</span></button>'
  ).join('')+'</div>'
}

function combatRuntimeHexCells(){
 const g=combatRuntimeGeometry();if(!g)return[];
 const terrainByKey=new Map((combatHexes||[]).map(row=>[Number(row.q)+','+Number(row.r),row]));
 const objectsByKey=new Map();
 const adventureTerrain=typeof window==='undefined'?null:window.aleaAdventureCombatTerrain;
 (combatBattlefieldObjects||[]).filter(row=>row.visible_to_players!==false||combatCanManage()).forEach(row=>{
  const turns=((Number(row.rotation)||0)%6+6)%6,footprint=Array.isArray(row.footprint)&&row.footprint.length?row.footprint:[{q:0,r:0}];
  footprint.forEach(offset=>{let oq=Number(offset.q)||0,or=Number(offset.r)||0;for(let i=0;i<turns;i++)[oq,or]=[-or,oq+or];objectsByKey.set((Number(row.q)+oq)+','+(Number(row.r)+or),row)})
 });
 const cells=[];
 const rMin=Math.floor((-g.offsetY)/g.rowPitch)-3,rMax=Math.ceil((g.height-g.offsetY)/g.rowPitch)+3;
 for(let r=rMin;r<=rMax;r++){
  const qMin=Math.floor((-g.offsetX)/g.xPitch-r/2)-2,qMax=Math.ceil((g.width-g.offsetX)/g.xPitch-r/2)+2;
  for(let q=qMin;q<=qMax;q++){
   const x=g.xPitch*(q+r/2)+g.offsetX,y=g.rowPitch*r+g.offsetY;
   if(x<-g.size||x>g.width+g.size||y<-g.size||y>g.height+g.size)continue;
   const key=q+','+r,terrain=terrainByKey.get(key)||null,placedObject=objectsByKey.get(key)||null;
   const areaTerrain=combatAreaTerrainForHex(q,r);
   const baseMovement=placedObject?(placedObject.properties?.movement_mode||'blocked'):terrain?.movement_mode||'free',baseSight=placedObject?(placedObject.properties?.sight_mode||'blocked'):terrain?.sight_mode||'clear';
   const adventure_movement_blocked=adventureTerrain?.stand(q,r)===false;
   const movement_mode=adventure_movement_blocked||terrain?.movement_mode==='blocked'||baseMovement==='blocked'||areaTerrain.movement==='blocked'?'blocked':
    terrain?.movement_mode==='difficult'||baseMovement==='difficult'||areaTerrain.movement==='difficult'?'difficult':'free';
   const sight_mode=baseSight==='blocked'||areaTerrain.sight==='blocked'?'blocked':
    baseSight==='obscuring'||areaTerrain.sight==='obscuring'?'obscuring':'clear';
   cells.push({q,r,x,y,key,movement_mode,sight_mode,adventure_movement_blocked,stone:areaTerrain.stone,
    earth_tile_blocked:terrain?.movement_mode==='blocked'&&!/^(wall|vägg|mur)$/i.test(String(terrain.notes||'').trim()),
    earth_obstructed:areaTerrain.movement==='blocked'||(!!placedObject&&baseMovement==='blocked'),
    earth_difficult:terrain?.movement_mode==='difficult'||baseMovement==='difficult'||areaTerrain.movement==='difficult',
    air_obstructed:areaTerrain.movement==='blocked'||!!placedObject,
    movement_cost:movement_mode==='difficult'?2:Number(terrain?.movement_cost)||1,notes:terrain?.notes||'',object:placedObject})
  }
 }
 return cells
}
const COMBAT_PRIMARY_ACTIONS=[
 {key:'attack',type:'attack',label:'Attack',icon:'⚔',mode:'auto'},
 {key:'parry',type:'parry',label:'Parera',icon:'🛡',mode:'reaction',reactive:true},
 {key:'spell_cast',type:'spell',label:'Magi',icon:'✦',mode:'cast'},
 {key:'move_full',type:'move',label:'Full förflyttning',icon:'🏃',mode:'full',automatic:true},
 {key:'other',type:'other',label:'Annan handling',icon:'⚙',mode:'other'},
 {key:'weapon_switch',type:'other',label:'Byta/dra vapen',icon:'🗡',mode:'equipment'}
];
function combatIsActiveTurn(combatant){
 return combatIsOnBattlefield(combatant)&&String(activeCombat?.active_actor_id||'')===String(combatant.id)
}
function combatPreparing(action){
 return action?.status==='planned'&&action.source_data?.casting_spell===true&&action.source_data?.magic_casting?.quick!==true
}
function combatChosenAction(combatant){
 if(!combatant||!activeCombat)return null;
 const round=Number(activeCombat.round_number)||1;
 // An unfinished cast survives the SR transition and must take precedence
 // over a fresh action row in the new SR. Targets are chosen only at cast time.
 const prepared=(combatActions||[]).filter(action=>
  String(action.combatant_id)===String(combatant.id)&&
  Number(action.round_number)<=round&&
  action.slot_key==='primary'&&action.status==='planned'&&
  action.source_data?.casting_spell===true
 ).sort((a,b)=>Number(b.round_number)-Number(a.round_number))[0];
 return prepared||(combatActions||[]).find(action=>
  String(action.combatant_id)===String(combatant.id)&&
  Number(action.round_number)===round&&
  action.slot_key==='primary'&&action.status!=='cancelled'
 )||globalThis.aleaPlayerTurns?.draftFor?.(combatant)||null
}
// A cast may execute several rounds after its preparation row was created.
function combatSpellAttemptThisRound(combatant){
 if(!combatant||!activeCombat)return null;
 const round=Number(activeCombat.round_number)||1;
 return (combatActions||[]).find(action=>action.action_type==='spell'&&action.slot_key==='primary'&&
  String(action.combatant_id)===String(combatant.id)&&['pending','resolving','resolved'].includes(action.status)&&
  action.result?.cast_round===round)||null
}
function combatActionDefinition(action){
 if(!action)return null;
 const key=action.source_data?.action_key||'';
 return COMBAT_PRIMARY_ACTIONS.find(item=>item.key===key)||
  COMBAT_PRIMARY_ACTIONS.find(item=>item.type===action.action_type)||null
}
const combatSavingMisses=new Set();
function combatMissPending(actor){
 return combatSavingMisses.size>0&&!!actor&&combatSavingMisses.has(combatChosenAction(actor)?.id)
}
function combatCanChoosePrimaryAction(combatant){
 if(globalThis.aleaCombatFeedback?.locked||combatMissPending(combatant))return false;
 if(globalThis.aleaPlayerTurns?.resolvingDefense?.())return false;
 return (combatCanManage()||globalThis.aleaPlayerTurns?.can(combatant))&&combatIsActiveTurn(combatant)&&!combatCannotAct(combatant)&&activeCombat?.status==='active'
}
function combatPrimarySource(combatant,def){
 const weaponOptions=def.type==='attack'?combatAttackWeaponOptions(combatant,def.mode):[];
 const autoWeapon=weaponOptions.length===1?weaponOptions[0]:null;
 const sourceData={action_key:def.key,label:def.label,mode:def.mode};
 if(autoWeapon){
  sourceData.weapon_key=combatWeaponKey(autoWeapon);
  sourceData.weapon_name=autoWeapon.name||'Vapen';
  sourceData.weapon_id=autoWeapon.weapon_id||autoWeapon.weaponTypeId||null
 }else if(def.type==='attack'&&def.mode!=='ranged'&&!weaponOptions.length){
  sourceData.weapon_key='unarmed';sourceData.weapon_name='Obeväpnad'
 }
 return sourceData
}
async function chooseCombatPrimaryAction(combatantId,actionKey,{remote=false,confirmDraft=false}={}){
 const combatant=combatants.find(row=>String(row.id)===String(combatantId));
 const def=COMBAT_PRIMARY_ACTIONS.find(item=>item.key===actionKey);
 if(!combatant||!def||def.automatic||def.reactive||!combatCanChoosePrimaryAction(combatant)||window.combatWeaponSwitchIsOpen?.())return;
 if(combatMovementHasUsedMoreThanHalf(combatant)||combatSpellAttemptThisRound(combatant)||
   (combatShieldReactionUsed(combatant)&&(def.type!=='attack'||!combatAvailableWeapons(combatant,'melee').length)))return;
 await window.combatUndoBeforeActorAction?.();
 const round=Number(activeCombat.round_number)||1;
 const existing=combatChosenAction(combatant);
 if(existing?.source_data?.casting_spell&&existing.status==='planned'){alert('Avsluta först den förberedda besvärjelsen.');return}
 const sourceData=combatPrimarySource(combatant,def);
 const body={
  combat_id:activeCombat.id,campaign_id:centralCampaignId,combatant_id:combatant.id,
  round_number:round,phase:activeCombat.phase||'movement',action_type:def.type,slot_key:'primary',
  source_data:sourceData,
  target_combatant_id:null,status:def.type==='parry'?'reserved':'planned',
  sequence:Math.max(0,(combatNumber(combatant.state?.initiative_rank,1)||1)-1),
  result:{},player_visible:true,created_by:activeUser()?.id||null
 };
 try{
  if(confirmDraft&&remote&&window.aleaTempoFrame&&def.key==='attack'&&!existing){
   // The GM has just checked the target. Use the actual inserted row and
   // keep the normal attack resolver, including dice, defence and history.
   const [created]=await dbJson('combat_actions',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(body)});
   if(!created?.id||created.combat_id!==activeCombat?.id||created.campaign_id!==centralCampaignId||
      created.combatant_id!==combatant.id||created.round_number!==activeCombat.round_number||
      created.status!=='planned'||created.action_type!=='attack'||!combatIsActiveTurn(combatant))
    throw Error('Attacken behöver kontrolleras.');
   combatActions.push(created);
   return created;
  }
  if(existing){
   await dbJson('combat_actions?id=eq.'+encodeURIComponent(existing.id),{
    method:'PATCH',headers:{'Prefer':'return=minimal'},
    body:JSON.stringify({
     phase:body.phase,action_type:body.action_type,slot_key:body.slot_key,
     source_data:body.source_data,target_combatant_id:null,status:body.status,
     sequence:body.sequence,result:{},player_visible:true,updated_at:new Date().toISOString()
    })
   })
  }else{
   await dbJson('combat_actions',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(body)})
  }
  await loadActiveCombat(null,{preserveSelectedTarget:def.type==='attack'});
  if(def.key==='weapon_switch'&&!remote){
   const refreshed=combatants.find(row=>String(row.id)===String(combatant.id)),reserved=combatChosenAction(refreshed);
   if(!refreshed||!reserved||reserved.source_data?.action_key!=='weapon_switch'||!await window.aleaBeginCombatWeaponSwitch?.(refreshed,reserved))throw new Error('Utrustningspanelen kunde inte öppnas för den aktiva rollpersonen.')
  }
 }catch(error){
  if(confirmDraft)throw error;
  console.error('Kunde inte välja action',error);
  alert('Kunde inte välja action: '+(error?.message||error))
 }
}

let combatWeaponSwitchCommitBusy=false;
async function combatCommitWeaponSwitch(session){
 if(!session||combatWeaponSwitchCommitBusy||!combatCanManage()||activeCombat?.status!=='active'||String(activeCombat.id)!==String(session.combatId)||Number(activeCombat.round_number)!==Number(session.roundNumber))return false;
 const actor=combatants.find(row=>String(row.id)===String(session.combatantId)),action=actor&&combatChosenAction(actor);
 if(!actor||!combatIsActiveTurn(actor)||actor.source_type!=='character'||String(actor.source_id)!==String(session.characterId)||!action||String(action.id)!==String(session.actionId)||action.status!=='planned'||action.source_data?.action_key!=='weapon_switch')return false;
 combatWeaponSwitchCommitBusy=true;
 try{
  const result=await dbJson('rpc/combat_commit_weapon_switch',{method:'POST',body:JSON.stringify({
   p_combat_id:session.combatId,p_combatant_id:session.combatantId,p_action_id:session.actionId,p_character_id:session.characterId,p_round_number:Number(session.roundNumber),
   p_left_hand:session.newEquipment?.leftHand??null,p_right_hand:session.newEquipment?.rightHand??null
  })});
  if(result?.committed!==true)return false;
  try{await loadActiveCombat(null,{preserveSelectedTarget:true})}catch(refreshError){console.warn('Vapenbytet är sparat; stridsvyn kunde inte läsas om direkt',refreshError)}
  return true
 }finally{combatWeaponSwitchCommitBusy=false}
}
async function combatCancelWeaponSwitch(session){
 if(!session||!combatCanManage()||String(activeCombat?.id)!==String(session.combatId))return;
 try{
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(session.actionId)+'&combat_id=eq.'+encodeURIComponent(session.combatId)+'&combatant_id=eq.'+encodeURIComponent(session.combatantId)+'&round_number=eq.'+(Number(session.roundNumber)||1)+'&slot_key=eq.primary&status=eq.planned',{method:'DELETE',headers:{'Prefer':'return=minimal'}});
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){console.error('Vapenbyteshandlingen kunde inte avbrytas',error);alert('Utrustningen återställdes, men stridshandlingen kunde inte avbrytas. Läs in striden på nytt.')}
}
window.combatCommitWeaponSwitch=combatCommitWeaponSwitch;
window.combatCancelWeaponSwitch=combatCancelWeaponSwitch;
window.combatWeaponSwitchIsOpen=()=>!!combatWeaponSwitchCommitBusy||!!window.currentEquipmentCombatWeaponSwitchOpen?.();

function combatPrimaryActionIsSpent(action){
 if(!action)return false;
 if(action.action_type==='move'&&action.source_data?.action_key==='move_full')return true;
 return ['reserved','pending','resolving','resolved'].includes(action.status)
}
function combatHasUnusedAction(combatant){
 if(!combatant||combatMovementHasUsedMoreThanHalf(combatant))return false;
 return !combatSpellAttemptThisRound(combatant)&&!combatPrimaryActionIsSpent(combatChosenAction(combatant))
}
function combatShieldReactionUsed(defender){
 const round=Number(activeCombat?.round_number)||1;
 return (combatActions||[]).some(row=>String(row.combatant_id)===String(defender?.id)&&
  Number(row.round_number)===round&&row.slot_key==='shield_parry'&&row.status!=='cancelled')
}
function combatParryChoices(defender){
 if(!defender||combatCannotReact(defender)||combatMovementHasUsedMoreThanHalf(defender)||combatShieldReactionUsed(defender))return [];
 const options=combatParryOptions(defender),primary=combatChosenAction(defender);
 const primaryFree=combatHasUnusedAction(defender);
 const weaponAttack=primary?.action_type==='attack'&&
  !['unarmed','natural'].includes(primary.source_data?.weapon_key||primary.result?.weapon_key);
 // The shield exception only combines with a weapon attack, not spells,
 // weapon parries, or other actions. The normal parry remains unchanged.
 const canPair=combatAvailableWeapons(defender,'melee').length>0&&
  !combatSpellAttemptThisRound(defender)&&(!primary||weaponAttack);
 return options.flatMap(option=>option.kind==='shield'&&canPair
  ?[{...option,slot:'shield_parry'}]:primaryFree?[{...option,slot:'primary'}]:[])
}
function combatSuccessfulMeleeAttack(action){
 const mode=action?.result?.attack_mode||action?.source_data?.mode;
 return !!action&&action.action_type==='attack'&&mode==='melee'&&
  action.result?.success===true&&action.status!=='cancelled'
}
function combatPendingParryOpportunity(){
 const round=Number(activeCombat?.round_number)||1;
 for(let i=(combatActions||[]).length-1;i>=0;i--){
  const attack=combatActions[i];
  if(Number(attack.round_number)!==round||!combatSuccessfulMeleeAttack(attack))continue;
  if(!attack.target_combatant_id||attack.result?.hit_resolved===true||attack.result?.parry_decision)return null;
  const defender=combatants.find(row=>String(row.id)===String(attack.target_combatant_id));
  const attacker=combatants.find(row=>String(row.id)===String(attack.combatant_id));
  if(!defender||!attacker||['dead','removed'].includes(defender.status))return null;
  const options=combatParryChoices(defender);
  if(!options.length)return null;
  return{attack,defender,attacker,options}
 }
 return null
}

/* Alea reaction variant: Expert antimagic shield (EG vs EG) is offered
   immediately on a successful incoming cast and costs the defender's SR action.
   The pending spell/result is stored, never held only in browser memory. */
function combatAntimagicOptions(caster,ids){
 const targets=[...new Set((ids||[]).map(String))].map(id=>combatants.find(c=>String(c.id)===id)).filter(Boolean),options=[];
 for(const target of targets){
  if(!target||target.side===caster.side||['dead','removed'].includes(target.status))continue;
  for(const mage of combatants){
   if(mage.side!==target.side||['dead','removed'].includes(mage.status)||combatCannotReact(mage)||!combatHasUnusedAction(mage))continue;
   if(combatChosenAction(mage)?.source_data?.casting_spell===true)continue;
   const spell=combatSpellOptions(mage).find(s=>String(s.name||'').toLocaleUpperCase('sv').replace(/\s*\([^)]*\)/g,'').trim()==='ANTIMAGI');
   if(!spell||Number(mage.current_psy)<1)continue;
   const reach=combatSpellRangeHexes(mage,{source_data:{range_text:spell.range_text,spell_fv:spell.fv}});
   if(combatFootprintDistance(mage,target)>reach||!combatHasLineOfSight(mage,target))continue;
   options.push({mage,target,spell,maxGrade:Math.max(1,Math.min(Number(spell.school_fv)||1,Number(mage.current_psy)||1))})
  }
 }
 return options
}
function combatPendingAntimagic(){
 for(let i=(combatActions||[]).length-1;i>=0;i--){
  const action=combatActions[i];if(action.status!=='pending'||action.result?.awaiting_antimagic!==true)continue;
  const caster=combatants.find(c=>String(c.id)===String(action.combatant_id));
  if(!caster)return null;
  return {action,caster,options:combatAntimagicOptions(caster,action.result.antimagic_target_ids||[])}
 }
 return null
}
async function combatDeferForAntimagic(caster,action,result,ids,kind){
 if(!result.success||!combatAntimagicOptions(caster,ids).length)return false;
 const next={...result,awaiting_antimagic:true,antimagic_kind:kind,antimagic_target_ids:ids.map(String)};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'pending',result:next,updated_at:new Date().toISOString()})});
 action.status='pending';action.result=next;
 return true
}
function combatAntimagicEgResistance(incoming,defending,roll){
 const chance=Math.max(1,Math.min(19,10+Number(incoming)-Number(defending)));
 return {target:chance,roll:Number(roll),penetrates:Number(roll)<=chance}
}
function combatAntimagicPromptHtml(){
 const wait=combatPendingAntimagic();if(!wait)return '';
 const {action,caster,options}=wait,result=action.result;
 return '<section class="combat-mini-attack reaction combat-antimagic-reaction">'+
  '<div class="combat-mini-title"><span>ANTIMAGI · REAKTION</span><b>'+escAttr(caster.name_snapshot)+' kastar '+escAttr(action.source_data.spell_name)+'</b></div>'+
  '<div class="combat-mini-instruction">Lyckat kast · EG '+escAttr(result.effect_grade)+'. Reagera innan effekten verkställs. Antimagi förbrukar en handling i denna SR.</div>'+
  '<div class="combat-mini-parry"><div class="combat-antimagic-options">'+options.map(o=>'<div class="combat-antimagic-choice">'+
   '<b>'+escAttr(o.mage.name_snapshot)+'</b> skyddar '+escAttr(o.target.name_snapshot)+
   ' · EG <select id="antimagic-grade-'+o.mage.id+'-'+o.target.id+'">'+
   Array.from({length:o.maxGrade},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'</option>').join('')+
   '</select> <button type="button" class="btn combat-parry-btn" onclick="combatChooseAntimagic(\''+o.mage.id+'\',\''+action.id+'\',\''+o.target.id+'\')">Kasta Antimagi</button></div>').join('')+
   '<button type="button" class="btn combat-take-hit-btn" onclick="combatDeclineAntimagic(\''+action.id+'\')">Avstå Antimagi</button></div></section>'
}
async function combatFinalizeAntimagicSpell(caster,action){
 const data=action.source_data,result={...action.result},eg=Math.max(1,Number(result.effect_grade)||1),round=Number(activeCombat.round_number)||1;
 const bounce=result.antimagic?.reflected===true,protectedId=String(result.antimagic?.target_id||'');
 if(result.antimagic_kind==='damage'){
  const allocations=combatMagicTargetAllocations(action),targets=allocations.length?allocations:[{target_id:action.target_combatant_id,eg}];
  result.target_results=Array.isArray(result.target_results)?result.target_results:[];
  for(const allocation of targets){
   if((result.blocked_target_ids||[]).some(id=>String(id)===String(allocation.target_id)))continue;
   const original=combatants.find(c=>String(c.id)===String(allocation.target_id));if(!original)throw new Error('Magimålet saknas.');
   const victim=bounce&&String(original.id)===protectedId?caster:original;
   const formula=combatMagicDamageFormula(data,allocation.eg);if(!formula)throw new Error('Skadeformeln saknar regelstöd.');
   if(!globalThis.aleaEld?.play(action,caster,original,victim===caster?'reflect':'hit',allocation.eg))
    combatPlaySpellAnimation(caster,victim,action);
   const repetitions=combatItemMagicAutomatedCount(action);
   for(let index=1;index<=repetitions;index++){
    const damage=await combatResolveDamage(caster,victim,{name:data.spell_name,damage:formula,damage_kind:/^ELD/i.test(data.spell_name)?'fire':'magic',_spell_damage:true},result.full_damage===true,null,result.outcome==='perfect');
    result.target_results.push({target_id:victim.id,original_target_id:original.id,reflected:victim.id!==original.id,effect_grade:allocation.eg,repetition:index,effect_multiplier:repetitions,damage});
   }
  }
  result.damage=result.target_results.find(x=>x.damage)?.damage;result.hit_resolved=true
 }else if(result.antimagic_kind==='status'){
  const original=combatants.find(c=>String(c.id)===String(result.target_id));if(!original)throw new Error('Magimålet saknas.');
  if(!result.resisted){
   const victim=bounce?caster:original,def=combatEffectRegistry.find(e=>e.code===data.magic_binding?.code&&e.active);
   if(!def)throw new Error('Statuseffekten saknas.');
   const duration=combatSpellDurationRounds(action),defaultRound=def.default_duration_rounds;
   const expiry=Number.isInteger(duration)&&duration>0?{expires_round:round+duration-1,expires_at:null}:defaultRound==null?combatEffectExpiry(def,round,eg):{expires_round:round+Math.max(1,Number(defaultRound))-1,expires_at:null};
   const body={strength:eg,applied_round:round,...expiry,expiration_condition:def.expiration_condition||'duration',parameters:{},source_combatant_id:caster.id,source_action_id:action.id,updated_at:new Date().toISOString()};
   const existing=combatActiveEffects.find(e=>e.combatant_id===victim.id&&e.effect_id===def.id&&e.status==='active');
   if(existing)await dbJson('combatant_effects?id=eq.'+encodeURIComponent(existing.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify(body)});
   else await dbJson('combatant_effects',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({...body,combat_id:activeCombat.id,campaign_id:centralCampaignId,combatant_id:victim.id,effect_id:def.id})});
   result.effect_applied=true;result.effect_target_id=victim.id
  }
 }else if(result.antimagic_kind==='area'){
  if(bounce){result.gm_resolution_required=true;result.rebound_requires_gm=true}
  else{
   const def=combatEffectRegistry.find(e=>e.code===data.magic_binding?.code&&e.active);if(!def)throw new Error('Områdeseffekten saknas.');
   const duration=combatSpellDurationRounds(action),center=result.area_center;
   await dbJson('combat_area_effects',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
    combat_id:activeCombat.id,campaign_id:centralCampaignId,effect_id:def.id,source_combatant_id:caster.id,
    center_q:Number(center.q),center_r:Number(center.r),radius:Number(result.area_radius)||0,applied_round:round,
    expires_round:data.magic_binding?.cube?null:Number.isSafeInteger(duration)&&duration>0?round+duration-1:null,
    parameters:data.magic_binding?.cube?combatBeskyddareAreaParameters(data,action.id):{damage_on_enter:0,damage_on_stay:0,damage_on_exit:0,source_action_id:action.id}
   })});result.area_applied=true
  }
 }
 result.awaiting_antimagic=false;
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'resolved',result,updated_at:new Date().toISOString()})});
 await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
  combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:result.cast_round??round,phase:'magic',actor_id:caster.id,
  target_id:result.antimagic?.target_id||null,event_type:'spell_after_antimagic',
  message:caster.name_snapshot+' · '+data.spell_name+(bounce?' · Antimagi reflekterar besvärjelsen':' · effekten fullföljs')+(result.rebound_requires_gm?' · SL avgör tillbakastudsen':''),
  details:result,player_visible:true
 })});
 // The embedded DEV reload already reads all three effect relations.
 if(!globalThis.aleaCombatFeedback)await combatLoadEffects();
 await loadActiveCombat(null,{preserveSelectedTarget:true})
}
async function combatResolveAntimagic(actionId,mageId=null,targetId=null,eg=1){
 if(!combatCanManage())return;
 const opportunity=combatPendingAntimagic();if(!opportunity||String(opportunity.action.id)!==String(actionId))return;
 const {action,caster}=opportunity,choice=mageId?opportunity.options.find(o=>String(o.mage.id)===String(mageId)&&String(o.target.id)===String(targetId)):null;
 if(mageId&&!choice)return;
 if(choice&&(!Number.isInteger(Number(eg))||eg<1||eg>choice.maxGrade))return;
 if(globalThis.aleaCombatFeedback?.current)return;
 const snapshot={...action.result};
 const claimed=await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.pending&select=id',{method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({status:'resolving',updated_at:new Date().toISOString()})});
 if(!Array.isArray(claimed)||claimed.length!==1){await loadActiveCombat();return}
 action.status='resolving';
 const progress=globalThis.aleaCombatFeedback?.begin(action);
 try{
  let antimagic={declined:true,reflected:false};
  if(choice){
   const {mage,spell}=choice,preflight=combatMagicCastPreflight(mage,spell,eg);
   if(!preflight.valid)throw new Error(preflight.errors.join(' · '));
   const old=combatChosenAction(mage),reactionId=old?.id||crypto.randomUUID();
   const payload={phase:'reaction',action_type:'spell',slot_key:'primary',source_data:{action_key:'antimagic_reaction',label:'Antimagi',mode:'reaction',spell_name:spell.name,effect_grade:eg,reaction_to_action_id:action.id,protect_target_id:String(targetId)},target_combatant_id:String(targetId),status:'resolving',result:{},player_visible:true};
   if(old)await dbJson('combat_actions?id=eq.'+encodeURIComponent(old.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({...payload,updated_at:new Date().toISOString()})});
   else await dbJson('combat_actions',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({id:reactionId,combat_id:activeCombat.id,campaign_id:centralCampaignId,combatant_id:mage.id,round_number:Number(activeCombat.round_number)||1,sequence:Math.max(0,(Number(mage.state?.initiative_rank)||1)-1),...payload,created_by:activeUser()?.id||null})});
   (typeof window!=='undefined'?window.aleaAudio:null)?.play('magic.cast');
 const fv=Math.max(1,Number(spell.fv)-2*(eg-1)),rolled=await combatExpertRoll('Antimagi · '+mage.name_snapshot,fv,{kind:'antimagic',roller:mage,target:caster}),cost=combatMagicPsyCost(rolled.outcome,eg);
   await combatSpendMagicPsy(mage,cost);
   let resistance=null;
   if(rolled.success){
    const throwResult=await combatRollDice([{qty:1,sides:20}],'Motstånd · inkommande EG mot Antimagi EG',{kind:'resist',roller:caster,target:mage});
    const die=Number(throwResult?.rolls?.[0]?.value);if(!Number.isInteger(die)||die<1||die>20)throw new Error('Ogiltigt motståndsslag.');
    resistance=combatAntimagicEgResistance(snapshot.effect_grade,eg,die)
   }
   antimagic={mage_id:mage.id,target_id:String(targetId),effect_grade:eg,success:rolled.success,outcome:rolled.outcome,roll:rolled.roll,confirmation_roll:rolled.confirmation_roll,fv,psy_cost:cost,resistance,reflected:rolled.success&&!!resistance&&!resistance.penetrates};
   const erf=await combatAwardSpellErf(mage,{source_data:{spell_name:spell.name,spell_id:spell.rule_id}},rolled.outcome);if(erf)antimagic.erf=erf;
   if(antimagic.outcome==='fumble')await globalThis.aleaMishaps?.resolve(mage,payload.source_data,antimagic);
   await dbJson('combat_actions?id=eq.'+encodeURIComponent(reactionId),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'resolved',result:antimagic,updated_at:new Date().toISOString()})});
   await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,phase:'reaction',actor_id:mage.id,target_id:caster.id,event_type:'antimagic',message:mage.name_snapshot+' kastar Antimagi · '+combatOutcomeLabel(rolled.outcome)+(resistance?(resistance.penetrates?' · magin går igenom':' · magin studsar tillbaka'):''),details:antimagic,player_visible:true})});
   if(typeof combatHideMagicResultPopup==='function')combatHideMagicResultPopup();
   (typeof window!=='undefined'?window.aleaAudio:null)?.spellResult('Antimagi',rolled.outcome)
  }
  action.result={...snapshot,antimagic,awaiting_antimagic:false};
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({result:action.result,updated_at:new Date().toISOString()})});
  await combatFinalizeAntimagicSpell(caster,action)
 }catch(error){
  progress?.clear();
  console.error('Antimagi-reaktion',error);alert('Antimagi kunde inte slutföras: '+(error?.message||error));
  if(!action.result?.antimagic)await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'pending',result:snapshot,updated_at:new Date().toISOString()})}).catch(console.error);
  await loadActiveCombat()
 }finally{progress?.finish()}
}
function combatChooseAntimagic(mageId,actionId,targetId){
 const grade=Number(document.getElementById('antimagic-grade-'+mageId+'-'+targetId)?.value)||1;
 return combatResolveAntimagic(actionId,mageId,targetId,grade)
}
function combatDeclineAntimagic(actionId){return combatResolveAntimagic(actionId)}

let combatParryConfirmBusy=false;
function combatBreakKey(action){
 return action?.status==='planned'&&action.source_data?.casting_spell===true?
  JSON.stringify([action.id,action.updated_at,action.source_data.spell_key,action.source_data.preparation_round]):null
}
async function combatConfirmBreak(action,kind){
 const key=combatBreakKey(action);
 if(!key)return true;
 if(combatParryConfirmBusy)return false;
 combatParryConfirmBusy=true;
 const name=action.source_data.spell_name||'besvärjelsen';
 const parry=kind==='parry';
 try{
  return await askConfirm(parry?'Parera och avbryta förberedelsen av '+name+'?':'Avbryta '+name+'?',
   parry?'Om du parerar avbryts den förberedda besvärjelsen.':'Förberedelsen går förlorad. Fortsätta?',
   parry?'Parera och avbryt förberedelsen':'Ja, avbryt besvärjelsen')
 }finally{combatParryConfirmBusy=false}
}
async function chooseCombatParry(defenderId,attackActionId,parryKey='',consent){
 const opportunity=combatPendingParryOpportunity();
 if(!opportunity||String(opportunity.defender.id)!==String(defenderId)||String(opportunity.attack.id)!==String(attackActionId))return;
 const defender=opportunity.defender,attack=opportunity.attack,attacker=opportunity.attacker;
 if(!combatCanManage()||combatParryConfirmBusy)return;
 if(await combatResumeDefense(opportunity))return;
 const option=parryKey?opportunity.options.find(row=>row.key===String(parryKey)):
  opportunity.options.length===1?opportunity.options[0]:null;
 if(!option)return;
 const existing=option.slot==='primary'?combatChosenAction(defender):null;
 const key=combatBreakKey(existing);
 if(consent!==undefined&&consent!==key)throw Error('Förberedelsen har ändrats.');
 if(key&&consent===undefined){
  if(!await combatConfirmBreak(existing,'parry'))return;
  const current=combatPendingParryOpportunity();
  if(current?.attack.id!==attack.id||combatBreakKey(combatChosenAction(defender))!==key||
    !current.options.some(row=>row.key===option.key&&row.slot===option.slot))return;
 }
 const parryId=existing?.id||crypto.randomUUID();
 const sourceData={
  action_key:'parry',label:'Parera',mode:'reaction',
  reaction_to_action_id:attack.id,attacker_id:attack.combatant_id,
  parry_key:option.key,parry_name:option.name,parry_kind:option.kind
 };
 const payload={
  phase:'reaction',action_type:'parry',slot_key:option.slot,source_data:sourceData,
  target_combatant_id:attack.combatant_id,status:'resolving',
  sequence:Math.max(0,(combatNumber(defender.state?.initiative_rank,1)||1)-1),
  result:{reaction_to_action_id:attack.id},player_visible:true
 };
 if(globalThis.aleaCombatFeedback?.current)return;
 const progress=globalThis.aleaCombatFeedback?.begin(attack,'defence');
 if(option.kind==='shield')combatParryConfirmBusy=true;
 try{
  if(existing){
   await dbJson('combat_actions?id=eq.'+encodeURIComponent(existing.id),{
    method:'PATCH',headers:{'Prefer':'return=minimal'},
    body:JSON.stringify({...payload,updated_at:new Date().toISOString()})
   })
  }else{
   await dbJson('combat_actions',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
    id:parryId,combat_id:activeCombat.id,campaign_id:centralCampaignId,combatant_id:defender.id,
    round_number:Number(activeCombat.round_number)||1,...payload,created_by:activeUser()?.id||null
   })})
  }
  const rolled=await combatExpertRoll('Parering · '+defender.name_snapshot+' med '+option.name,option.fv,
   {kind:option.kind==='shield'?'shield':'parry',roller:defender,target:attacker});
  globalThis.aleaPrometheus?.measurement?.parry?.(rolled.roll,option.fv,rolled.success,defender.side==='enemies');
  const parryResult={
   success:rolled.success,outcome:rolled.outcome,roll:rolled.roll,confirmation_roll:rolled.confirmation_roll,
   fv:option.fv,item_key:option.key,item_name:option.name,item_kind:option.kind
  };
  if(rolled.success&&option.kind==='shield'){
   parryResult.shield_durability=Number.isFinite(option.abs)
    ?await combatCheckShieldDurability(attacker,defender,attack,option):{unavailable:true}
  }
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(parryId),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({status:'resolved',result:{...parryResult,reaction_to_action_id:attack.id},updated_at:new Date().toISOString()})
  });
  const attackResult={
   ...(attack.result||{}),
   awaiting_parry:false,
   hit_resolved:true,
   parry_decision:rolled.success?'parried':'failed',
   parry:parryResult,
   parry_action_id:parryId
  };
  const parryLog=()=>({
   combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,
   phase:'reaction',actor_id:defender.id,target_id:attacker.id,event_type:'parry',
   message:defender.name_snapshot+' parerar med '+option.name+' · '+combatOutcomeLabel(rolled.outcome)+
    (rolled.success?' · attacken stoppas':' · pareringen misslyckas'+(attackResult.hit_location?' · träff '+attackResult.hit_location.label:'')) +
    (parryResult.shield_durability?.destroyed?' · skölden totalförstörs':
     parryResult.shield_durability?.unavailable?' · sköldens tålighet kunde inte avgöras':''),
   details:parryResult,player_visible:true
  });
  const commit=attackResult.resolution_id&&attackResult.attack_mode==='melee'&&globalThis.aleaMeleeDecision;
  let committed=false;
  if(rolled.success&&commit){
   committed=!!await commit(attack,attacker,defender,attackResult,parryLog().message);
  }
  if(!rolled.success){
   const attackMode=attack.result?.attack_mode||attack.source_data?.mode||'melee';
   const weapon=combatActionWeapon(attacker,attack,attackMode);
   attackResult.hit_location=await combatResolveHitLocation(attacker,defender,attackMode,'parry_failed');
   if(weapon)attackResult.damage=await combatResolveDamage(attacker,defender,weapon,attack.result?.full_damage===true,attackResult.hit_location,attack.result?.outcome==='perfect',
    commit&&(async(damage,message)=>{
     const row=await commit(attack,attacker,defender,{...attackResult,damage},parryLog().message,message);
     committed=!!row;
     return row
    }));
  }
  if(!committed){
   await dbJson('combat_actions?id=eq.'+encodeURIComponent(attack.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({result:attackResult,updated_at:new Date().toISOString()})
  });
   await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(parryLog())});
  }
  // Parry and resulting damage already appear in the attack panel.
  combatHideMagicResultPopup();
  const impact=()=>{
   (typeof window!=='undefined'?window.aleaAudio:null)?.play(rolled.success?'melee.parry':'melee.hit');
   window.aleaAnimations?.play(rolled.success?'melee.parry':'melee.hit',{target:defender});
   (typeof window!=='undefined'?window.aleaSoundboard:null)?.broadcastCue?.(rolled.success?'melee.parry':'melee.hit');
  };
  if(!globalThis.aleaPrometheus?.impact?.(attack,attackResult,impact))impact();
  await (progress?.afterAttack?.(attackResult)??loadActiveCombat())
 }catch(error){
  progress?.clear();
  console.error('Kunde inte genomföra parering',error);
  alert('Kunde inte genomföra parering: '+(error?.message||error))
 }finally{progress?.finish();if(option.kind==='shield')combatParryConfirmBusy=false}
}
async function combatResumeDefense({attack,attacker,defender}){
 try{
  const resume=globalThis.aleaMeleeDecision?.resume?.(attack,attacker,defender);
  if(!resume)return false;
  await resume;
  await loadActiveCombat()
 }catch(error){alert('Kontrollera det tidigare slaget: '+error.message)}
 return true
}
async function declineCombatParry(defenderId,attackActionId){
 const opportunity=combatPendingParryOpportunity();
 if(!opportunity||String(opportunity.defender.id)!==String(defenderId)||String(opportunity.attack.id)!==String(attackActionId)||!combatCanManage()||combatParryConfirmBusy)return;
 if(globalThis.aleaCombatFeedback?.current)return;
 if(await combatResumeDefense(opportunity))return;
 const progress=globalThis.aleaCombatFeedback?.begin(opportunity.attack,'damage');
 try{
  const attackMode=opportunity.attack.result?.attack_mode||opportunity.attack.source_data?.mode||'melee';
  const weapon=combatActionWeapon(opportunity.attacker,opportunity.attack,attackMode);
  const attackResult={
   ...(opportunity.attack.result||{}),
   parry_decision:'declined',awaiting_parry:false,hit_resolved:true
  };
  attackResult.hit_location=await combatResolveHitLocation(
   opportunity.attacker,opportunity.defender,attackMode,'declined'
  );
  const commit=weapon&&attackResult.resolution_id&&attackResult.attack_mode==='melee'&&globalThis.aleaMeleeDecision;
  let committed=false;
  if(weapon)attackResult.damage=await combatResolveDamage(
   opportunity.attacker,opportunity.defender,weapon,opportunity.attack.result?.full_damage===true,attackResult.hit_location,opportunity.attack.result?.outcome==='perfect',
   commit&&(async(damage,message)=>{
    const row=await commit(opportunity.attack,opportunity.attacker,opportunity.defender,{...attackResult,damage},null,message);
    committed=!!row;
    return row
   })
  );
  if(!committed)await dbJson('combat_actions?id=eq.'+encodeURIComponent(opportunity.attack.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({result:attackResult,updated_at:new Date().toISOString()})
  });
  combatHideMagicResultPopup();
  const impact=()=>{
   (typeof window!=='undefined'?window.aleaAudio:null)?.play('melee.hit');
   window.aleaAnimations?.play('melee.hit',{target:opportunity.defender});
   (typeof window!=='undefined'?window.aleaSoundboard:null)?.broadcastCue?.('melee.hit');
  };
  if(!globalThis.aleaPrometheus?.impact?.(opportunity.attack,attackResult,impact))impact();
  await (progress?.afterAttack?.(attackResult)??loadActiveCombat())
 }catch(error){
  progress?.clear();
  console.error('Kunde inte avstå parering',error);
  alert('Kunde inte registrera valet: '+(error?.message||error))
 }finally{progress?.finish()}
}
function combatReactionPromptHtml(){
 return ''
}
function combatFumbleTableKey(mode,weapon=null){
 if(weapon?._unarmed)return 'natural';
 if(mode==='ranged')return 'ranged';
 return 'melee'
}
function combatFumbleRule(mode,weapon,roll){
 const tableKey=combatFumbleTableKey(mode,weapon);
 return typeof ruleCombatFumble==='function'?ruleCombatFumble(tableKey,roll):null
}
function combatFumbleTableLabel(tableKey){
 return tableKey==='ranged'?'avståndsvapen':tableKey==='natural'?'naturlig/obeväpnad attack':'närstridsvapen'
}
function combatParseSimpleDiceFormula(value){
 const match=String(value||'').trim().toUpperCase().match(/^(\d+)T(\d+)$/);
 if(!match)return null;
 const qty=Math.max(1,Math.min(20,Number(match[1])||1)),sides=Number(match[2]);
 return [3,4,6,8,10,20,100].includes(sides)?{qty,sides}:null
}
async function combatResolveFumbleParams(rule,weapon,description){
 const params={...(rule?.effect_params||{})};
 for(const key of ['count_dice','distance_dice']){
  const spec=combatParseSimpleDiceFormula(params[key]);
  if(!spec)continue;
  const rolled=await combatRollDice([spec],'Fummel · '+(key==='count_dice'?'antal':'avstånd'),description);
  const value=Number(rolled?.total);
  if(Number.isFinite(value))params[key==='count_dice'?'count':'distance_hex']=value
 }
 if(params.thrown_distance_dice){
  const category=weapon?.weaponCategory||weapon?.category||'';
  if(category==='thrown'){
   const spec=combatParseSimpleDiceFormula(params.thrown_distance_dice);
   if(spec){
    const rolled=await combatRollDice([spec],'Fummel · kastvapnets avstånd',description);
    const value=Number(rolled?.total);
    if(Number.isFinite(value))params.distance_hex=value
   }
  }else if(params.distance_hex==null){
   params.distance_hex=0
  }
 }
 return params
}
function combatFumbleOverlay(entry,totalEntries=1,index=0){
 const host=$('combatDiceReadout');if(!host||!entry)return;
 host.classList.remove('success','fail','special','perfect','outcome-show');
 host.classList.add('show','outcome-show','fumble','fumble-detail');
 host.innerHTML='<span class="combat-outcome-icon" aria-hidden="true">⚠</span>'+
  '<div class="combat-outcome-copy"><b>FUMMEL '+entry.roll+' · '+escAttr(entry.title)+'</b>'+
  '<span>'+escAttr(entry.effect_text||'')+(totalEntries>1?' · resultat '+(index+1)+'/'+totalEntries:'')+'</span></div>'
}
function combatFumbleEffectRecord(action,entry,weapon){
 return{
  id:(action?.id||'fumble')+':'+entry.sequence,
  source:'fumble',
  action_id:action?.id||null,
  round_number:Number(activeCombat?.round_number)||1,
  table_key:entry.table_key,
  roll:entry.roll,
  title:entry.title,
  effect_type:entry.effect_type,
  params:entry.params||{},
  weapon_key:weapon?._unarmed?'unarmed':combatWeaponKey(weapon),
  weapon_name:weapon?.name||'Obeväpnad',
  created_at:new Date().toISOString()
 }
}
async function combatApplyFumbleEntries(actor,action,weapon,entries){
 if(!actor||!entries?.length)return {applied:[],pending:[]};
 const state={...(actor.state||{})};
 const effects=Array.isArray(state.combat_effects)?[...state.combat_effects]:[];
 const broken=new Set((state.broken_weapon_keys||[]).map(String));
 const dropped=new Set((state.dropped_weapon_keys||[]).map(String));
 let movementMax=combatMovementMaximum(actor),movementRemaining=combatMovementBudget(actor);
 const applied=[],pending=[];
 for(const entry of entries){
  if(entry.effect_type==='roll_twice')continue;
  const effect=combatFumbleEffectRecord(action,entry,weapon);
  effects.push(effect);
  const key=weapon?._unarmed?'':combatWeaponKey(weapon);
  if(entry.effect_type==='weapon_break'&&key){
   broken.add(key);effect.applied=true;applied.push(effect.effect_type);continue
  }
  if(entry.effect_type==='drop_weapon'&&key){
   dropped.add(key);effect.applied=true;applied.push(effect.effect_type);continue
  }
  if(entry.effect_type==='prone'){
   state.prone=true;effect.applied=true;applied.push(effect.effect_type);continue
  }
  if(entry.effect_type==='movement_penalty'){
   const delta=Number(entry.params?.amount)||0;
   if(delta){
    movementMax=Math.max(0,movementMax+delta);
    movementRemaining=Math.max(0,Math.min(movementMax,movementRemaining+delta));
    state.fumble_movement_penalty=(Number(state.fumble_movement_penalty)||0)+delta;
    effect.applied=true;applied.push(effect.effect_type);continue
   }
  }
  effect.applied=false;
  effect.pending=true;
  pending.push(effect.effect_type)
 }
 state.combat_effects=effects;
 state.broken_weapon_keys=[...broken];
 state.dropped_weapon_keys=[...dropped];
 const patch={state,updated_at:new Date().toISOString()};
 if(movementMax!==combatMovementMaximum(actor))patch.movement_max=movementMax;
 if(movementRemaining!==combatMovementBudget(actor))patch.movement_remaining=movementRemaining;
 await dbJson('combatants?id=eq.'+encodeURIComponent(actor.id),{
  method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify(patch)
 });
 actor.state=state;
 if(patch.movement_max!=null)actor.movement_max=patch.movement_max;
 if(patch.movement_remaining!=null)actor.movement_remaining=patch.movement_remaining;
 return{applied:[...new Set(applied)],pending:[...new Set(pending)]}
}
async function combatResolveFumbleChain(actor,action,mode,weapon,target=null){
 const tableKey=combatFumbleTableKey(mode,weapon),entries=[];
 let pendingRolls=1,sequence=0,truncated=false;
 while(pendingRolls>0){
  if(sequence>=20){truncated=true;break}
  pendingRolls--;sequence++;
  const description={kind:'fumble',roller:actor,target};
  const rolled=await combatRollDice([{qty:1,sides:20}],'Fummel · '+combatFumbleTableLabel(tableKey),description);
  const value=Number(rolled?.rolls?.[0]?.value);
  if(!Number.isInteger(value))throw new Error('Fummelslaget gav inget giltigt T20-resultat.');
  const rule=combatFumbleRule(mode,weapon,value);
  if(!rule)throw new Error('Ingen fummelregel hittades för '+tableKey+' och T20 '+value+'.');
  const params=await combatResolveFumbleParams(rule,weapon,description);
  const entry={
   sequence,table_key:tableKey,roll:value,title:rule.title,effect_text:rule.effect_text,
   effect_type:rule.effect_type,params
  };
  entries.push(entry);
  if(globalThis.aleaAheadRoll)globalThis.aleaAheadRoll.detail?.(rolled.rolls,entry.title+' · '+entry.effect_text);
  else combatFumbleOverlay(entry);
  if(rule.effect_type==='roll_twice')pendingRolls+=Math.max(2,Number(params.count)||2);
  if(pendingRolls>0&&!globalThis.aleaAheadRoll)await new Promise(resolve=>setTimeout(resolve,650))
 }
 const effects=await combatApplyFumbleEntries(actor,action,weapon,entries);
 const result={table_key:tableKey,entries,effects,truncated};
 await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(entries.map(entry=>({
  combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,
  phase:'attack',actor_id:actor.id,target_id:null,event_type:'fumble',
  message:actor.name_snapshot+' · Fummel '+entry.roll+' · '+entry.title+' · '+entry.effect_text,
  details:{...entry,weapon_key:weapon?._unarmed?'unarmed':combatWeaponKey(weapon),weapon_name:weapon?.name||'Obeväpnad'},
  player_visible:true
 })))});
 if(entries.length&&!globalThis.aleaAheadRoll)combatFumbleOverlay(entries[entries.length-1],entries.length,entries.length-1);
 return result
}
function combatFumbleResultHtml(result){
 const fumble=result?.fumble;
 if(!fumble?.entries?.length)return '';
 return '<div class="combat-fumble-results"><div class="combat-fumble-head"><b>⚠ Fummeltabell · '+escAttr(combatFumbleTableLabel(fumble.table_key))+'</b><span>Automatiskt slag</span></div>'+
  fumble.entries.map(entry=>'<div class="combat-fumble-row"><strong>T20 '+entry.roll+'</strong><div><b>'+escAttr(entry.title)+'</b><span>'+escAttr(entry.effect_text||'')+'</span></div></div>').join('')+
  (fumble.truncated?'<div class="combat-fumble-warning">Fummelkedjan stoppades efter 20 tabellslag.</div>':'')+
 '</div>'
}
function combatCharacterSource(combatant){
 if(combatant?.source_type!=='character'||typeof chars==='undefined')return null;
 return (chars||[]).find(c=>String(c._dbId||c.id)===String(combatant.source_id))||null
}
function combatWeaponSkillTarget(combatant,weapon){
 const character=combatCharacterSource(combatant);
 if(!character||typeof characterWeaponSkillTarget!=='function')return null;
 return characterWeaponSkillTarget(weapon,character)
}
function combatAttackFv(weapon,combatant=null){
 const skillTarget=combatWeaponSkillTarget(combatant,weapon);
 if(skillTarget?.linked){
  const linkedFv=combatNumber(skillTarget.fv,null);
  return linkedFv!=null&&linkedFv>0?Math.floor(linkedFv):null
 }
 const fv=combatNumber(weapon?.fv,null);
 return fv!=null&&fv>0?Math.floor(fv):null
}
function combatOutcomeMeta(outcome){
 if(typeof expertOutcomePresentation==='function')return expertOutcomePresentation(outcome);
 return {
  fail:{label:'MISSLYCKAT SLAG',cls:'fail',icon:'✕',tier:'normal'},
  success:{label:'LYCKAT SLAG',cls:'success',icon:'✓',tier:'normal'},
  special:{label:'SÄRSKILT SLAG',cls:'special',icon:'✦',tier:'major'},
  perfect:{label:'PERFEKT SLAG',cls:'perfect',icon:'★',tier:'critical'},
  fumble:{label:'FUMMELSLAG',cls:'fumble',icon:'⚠',tier:'critical'}
 }[outcome]||{label:String(outcome||'').toUpperCase(),cls:'fail',icon:'?',tier:'normal'}
}
function combatOutcomeLabel(outcome){return combatOutcomeMeta(outcome).label}
function combatShowOutcomeOverlay(outcome,context=''){
 const host=$('combatDiceReadout');if(!host)return;
 const meta=combatOutcomeMeta(outcome);
 host.classList.remove('success','fail','special','perfect','fumble','outcome-show','mobile-damage-detail');
 host.innerHTML='<span class="combat-outcome-icon" aria-hidden="true">'+meta.icon+'</span><div class="combat-outcome-copy"><b>'+escAttr(meta.label)+'</b>'+(context?'<span>'+escAttr(context)+'</span>':'')+'</div>';
 host.classList.add('show','outcome-show',meta.cls);
 if(combatDiceLanding)combatPositionDiceTag()
}
// Spell results are presented in the magic panel, never in the floating dice readout.
function combatHideMagicResultPopup(){
 const host=$('combatDiceReadout');
 if(host)host.classList.remove('show','outcome-show','mobile-damage-detail','success','fail','special','perfect','fumble');
}
const COMBAT_HIT_LOCATION_TABLES={
 humanoid:{
  A:{die:8,label:'Projektil / oförsvarad närstrid',rows:[
   {min:1,max:1,key:'right_leg',label:'Höger ben'},
   {min:2,max:2,key:'left_leg',label:'Vänster ben'},
   {min:3,max:3,key:'abdomen',label:'Mage'},
   {min:4,max:5,key:'chest',label:'Bröstkorg'},
   {min:6,max:6,key:'right_arm',label:'Höger arm'},
   {min:7,max:7,key:'left_arm',label:'Vänster arm'},
   {min:8,max:8,key:'head',label:'Huvud'}
  ]},
  B:{die:10,label:'Försvarad närstrid',rows:[
   {min:1,max:1,key:'right_leg',label:'Höger ben'},
   {min:2,max:2,key:'left_leg',label:'Vänster ben'},
   {min:3,max:3,key:'abdomen',label:'Mage'},
   {min:4,max:4,key:'chest',label:'Bröstkorg'},
   {min:5,max:6,key:'right_arm',label:'Höger arm'},
   {min:7,max:8,key:'left_arm',label:'Vänster arm'},
   {min:9,max:10,key:'head',label:'Huvud'}
  ]}
 }
};
function combatHitLocationProfile(combatant){
 const profile=String(combatant?.state?.hit_location_profile||combatant?.state?.anatomy_profile||'humanoid').trim();
 return COMBAT_HIT_LOCATION_TABLES[profile]?profile:'humanoid'
}
function combatHitLocationTableKey(attackMode='melee',defenseMode='none'){
 return attackMode==='melee'&&defenseMode==='parry_failed'?'B':'A'
}
function combatHitLocationRule(profile,tableKey,roll){
 const table=COMBAT_HIT_LOCATION_TABLES[profile]?.[tableKey]||COMBAT_HIT_LOCATION_TABLES.humanoid?.[tableKey];
 if(!table)return null;
 const row=table.rows.find(entry=>roll>=entry.min&&roll<=entry.max);
 return row?{table,row}:null
}
async function combatResolveHitLocation(actor,target,attackMode='melee',defenseMode='none'){
 const progress=globalThis.aleaCombatFeedback?.current;
 progress?.locating?.();
 const profile=combatHitLocationProfile(target),tableKey=combatHitLocationTableKey(attackMode,defenseMode);
 const table=COMBAT_HIT_LOCATION_TABLES[profile]?.[tableKey];
 if(!table)return null;
 const rolled=await combatRollDice([{qty:1,sides:table.die}],'Träffområde · '+actor.name_snapshot+' → '+target.name_snapshot,{kind:'body',roller:actor,target});
 const roll=Number(rolled?.rolls?.[0]?.value);
 if(!Number.isInteger(roll))throw new Error('Träffområdesslaget gav inget giltigt resultat.');
 const resolved=combatHitLocationRule(profile,tableKey,roll);
 if(!resolved)return null;
 progress?.location(resolved.row.label);
 if(typeof window!=='undefined')window.aleaShareCombatRoll?.({kind:'body',roller:actor,target},'outcome',[],resolved.row.key,rolled.rolls);
 // Illustration is visual only; combat dice, hit table and armor are unchanged.
 const declaredAnatomy=String(target?.state?.anatomy_profile||target?.state?.hit_location_profile||'').trim();
 const figureRace=String(target?.state?.race_name||target?.state?.race||'Människa');
 const figureGender=String(target?.state?.gender||target?.state?.sex||'Man');
 const figureProfile=String(
  target?.state?.hit_figure_profile||
  target?.state?.hit_illustration_profile||
  (declaredAnatomy&&declaredAnatomy!=='humanoid'?declaredAnatomy:'humanoid_male')
 ).trim()||'humanoid_male';
 const location={profile,figure_profile:figureProfile,race:figureRace,gender:figureGender,table:tableKey,table_label:table.label,die:'1T'+table.die,roll,key:resolved.row.key,label:resolved.row.label,defense_mode:defenseMode};
 if(progress)void globalThis.aleaHitFigures?.warm?.(location);
 return location
}
let combatHitMaskSeq=0;
const COMBAT_HIT_CAMERA={
 head:{scale:2.5,tx:-75,ty:19},
 chest:{scale:2.05,tx:-52.5,ty:-11.5},
 abdomen:{scale:2.0,tx:-50,ty:-40},
 right_arm:{scale:1.9,tx:-5,ty:-20},
 left_arm:{scale:1.9,tx:-85,ty:-20},
 right_leg:{scale:1.55,tx:-12,ty:-59},
 left_leg:{scale:1.55,tx:-43,ty:-59}
};
function combatHitLocationFigureHtml(hitLocation){
 const active=String(hitLocation?.key||''),model=window.ALEA_HIT_BODY_MODEL?.src||'',data=window.ALEA_HIT_BODY_ZONES||null;
 const zone=data?.zones?.[active],outline=String(data?.outline||''),viewBox=String(data?.viewBox||'0 0 1024 1536');
 const camera=COMBAT_HIT_CAMERA[active]||{scale:1,tx:0,ty:0};
 if(!model||!zone||!outline){
  return '<div class="combat-hit-model-stage"><div class="combat-hit-model-missing">Kroppsmodell eller träffzon saknas</div></div>'
 }
 const uid='combatHit_'+(++combatHitMaskSeq),clipId=uid+'_clip';
 const zonePaths=(zone.paths||[]).map(d=>'<path d="'+d+'"/>').join('');
 const cameraStyle='--hit-scale:'+camera.scale+';--hit-tx:'+camera.tx+'%;--hit-ty:'+camera.ty+'%';
 return '<div class="combat-hit-model-stage">'+
  '<div class="combat-hit-camera" style="'+cameraStyle+'">'+
   '<img class="combat-hit-model-image" src="'+model+'" alt="" aria-hidden="true">'+
   '<svg class="combat-hit-model-overlay" viewBox="'+escAttr(viewBox)+'" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Träffområde '+escAttr(hitLocation?.label||'')+'">'+
    '<defs><clipPath id="'+clipId+'"><path d="'+outline+'"/></clipPath></defs>'+
    '<g class="combat-hit-zone-fill" clip-path="url(#'+clipId+')">'+zonePaths+'</g>'+
   '</svg>'+
  '</div>'+
 '</div>'
}
function combatHitLocationResultHtml(hitLocation){
 if(!hitLocation?.label)return '';
 return '<div class="combat-hit-location-result">'+
  '<div class="combat-hit-location-head"><span>🎯 Träffområde</span><b>'+escAttr(hitLocation.label)+'</b></div>'+
  '<div class="combat-hit-location-copy">'+
   '<small>'+escAttr(hitLocation.die||'')+' → '+escAttr(hitLocation.roll)+' · Expert tabell '+escAttr(hitLocation.table||'')+'</small>'+
  '</div>'+
 '</div>'
}
function combatHitLocationCameraHtml(hitLocation){
 if(!hitLocation?.label)return '';
 return '<aside class="combat-attack-hit-camera" aria-label="Träffkamera">'+
  '<div class="combat-hit-figure-wrap">'+combatHitLocationFigureHtml(hitLocation)+'</div>'+
 '</aside>'
}

function combatAttackResultHtml(action){
 if(!action||action.action_type!=='attack'||!action.result?.outcome)return '';
 const result=action.result,outcome=result.outcome,full=result.full_damage===true,meta=combatOutcomeMeta(outcome),hasHit=!!result.hit_location?.label;
 // Show the recorded decision, without guessing who made it or revealing
 // hidden equipment. A rolled defense already has its own result below.
 const defense=result.hit_resolved&&!result.parry&&!result.awaiting_parry&&(
  result.parry_decision==='declined'?'Parering avstådd':
  result.parry_decision==='unavailable'?'Parering ej möjlig':
  result.parry_decision==='not_applicable'&&result.attack_mode==='ranged'?'Avstånd · ingen parering':'');
 return '<div class="combat-attack-result '+escAttr(outcome)+(hasHit?' has-hit-camera':'')+'"'+
    (hasHit?' data-camera-victim="'+escAttr(action.target_combatant_id||'')+'" data-camera-zone="'+escAttr(result.hit_location.key||'')+'"':'')+'">'+
  '<div class="combat-attack-result-main">'+
   '<div class="combat-attack-result-heading"><span>Attackslag</span><b><i class="combat-result-icon" aria-hidden="true">'+meta.icon+'</i>'+escAttr(meta.label)+'</b></div>'+
   '<div class="combat-attack-result-rolls"><span>T20 <b>'+result.roll+'</b> mot FV <b>'+result.fv+'</b></span>'+
    (result.confirmation_roll!=null?'<span>Kontrollslag <b>'+result.confirmation_roll+'</b></span>':'')+
    (defense?'<span>'+defense+'</span>':'')+
   '</div>'+
   (full?'<div class="combat-attack-badges"><strong>FULL SKADA</strong>'+
    (outcome==='perfect'&&(result.damage?.armor_ignored===true||result.awaiting_parry===true)
     ?'<strong class="combat-no-armor-badge">INGEN RUSTNING</strong>':'')+
   '</div>':'')+
   combatHitLocationResultHtml(result.hit_location)+
   (result.erf&&(result.erf.awarded>0||!result.erf.locked)
    ?'<div class="combat-erf-result '+(result.erf.awarded>0?'gained':'locked')+'">'+
      (result.erf.awarded>0
       ?'<b>+'+result.erf.awarded+' ERF</b>'+(result.erf.erf_roll!=null?' · 1T3 '+result.erf.erf_roll+' + 1':'')
       :escAttr(result.erf.message||'Ingen ny ERF'))+
     '</div>'
    :'')+
   combatFumbleResultHtml(result)+
   combatParryResultHtml(result)+
   (action.target_combatant_id&&!combatResultMayShowKp(action.target_combatant_id)
    ?combatDamageResultHtml(result.damage,false,false):combatDamageResultHtml(result.damage))+
  '</div>'+
  combatHitLocationCameraHtml(result.hit_location)+
 '</div>'
}
function combatOutcomeEarnsErf(outcome){
 return ['success','special','perfect'].includes(outcome)
}
function combatAttackErfTarget(actor,weapon){
 const character=combatCharacterSource(actor),skillTarget=combatWeaponSkillTarget(actor,weapon);
 if(character&&skillTarget?.linked&&skillTarget.skillId&&skillTarget.skill){
  return{item_group:'skills',item_key:String(skillTarget.skillId),item:skillTarget.skill}
 }
 const data=character?(character.data&&typeof character.data==='object'?character.data:character):null;
 const key=String(weapon?.equipId||weapon?.name||'');
 const item=(data?.weapons||[]).find(entry=>String(entry.equipId||entry.name)===key)||null;
 return{item_group:'weapons',item_key:key,item}
}
function combatSyncAttackErfLocal(actor,weapon,newErf){
 if(actor?.source_type!=='character'||newErf==null||typeof chars==='undefined')return;
 const target=combatAttackErfTarget(actor,weapon);
 if(target.item)target.item.erf=Number(newErf)||0;
 try{localStorage.setItem(globalThis.aleaCharacterCacheKey?.()||'dod_chars_v03a',JSON.stringify(chars))}catch(_error){}
}
async function combatAwardAttackErf(actor,weapon,outcome,defer=false,prepared=null){
 if(actor?.source_type!=='character'||!combatOutcomeEarnsErf(outcome))return null;
 const erfTarget=combatAttackErfTarget(actor,weapon),itemKey=erfTarget.item_key,itemGroup=erfTarget.item_group;
 if(!itemKey||!actor.source_id)return null;
 try{
  let amount=prepared?.amount??null,erfRoll=prepared?.erf_roll??null;
  if(outcome==='perfect'&&!prepared){
   const roll=await combatRollDice([{qty:1,sides:3}],(weapon?.name||'Vapen')+' · ERF 1T3+1',globalThis.aleaAheadRoll?{kind:'erf',roller:actor,localOnly:true}:undefined);
   erfRoll=Number(roll?.rolls?.[0]?.value);
   if(!Number.isInteger(erfRoll))throw new Error('ERF-slaget gav inget giltigt T3-resultat.');
   amount=erfRoll+1
  }
  if(typeof awardCharacterErfItem!=='function')throw new Error('ERF-regelmotorn är inte tillgänglig.');
  if(defer)return {item_group:itemGroup,item_key:itemKey,amount:amount??1,erf_roll:erfRoll};
  const awarded=globalThis.aleaCombatErf?await globalThis.aleaCombatErf(actor.source_id,itemGroup,itemKey,outcome,{amount}):
   await awardCharacterErfItem(actor.source_id,itemGroup,itemKey,outcome,{amount});
  if(awarded?.locked)return awarded;
  combatSyncAttackErfLocal(actor,weapon,awarded?.new_erf);
  return {
   awarded:Number(awarded?.awarded)||amount||1,
   new_erf:Number(awarded?.new_erf),
   erf_roll:erfRoll,
   item_group:itemGroup,item_key:itemKey,reason:outcome
  }
 }catch(error){
  const message=String(error?.message||error||'');
  if(/redan tjänat ERF|redan.*ERF/i.test(message)){
   return {awarded:0,locked:true,reason:outcome,message:'ERF redan erhållet under aktuell viloperiod.'}
  }
  if(/ny dag med vila|kan inte tjänas denna dag/i.test(message)){
   return {awarded:0,locked:true,reason:outcome,message:'Tillräcklig vila krävs för ny ERF-period.'}
  }
  console.warn('ERF från vapenattack kunde inte registreras',error);
  return {awarded:0,error:true,reason:outcome,message:message||'ERF kunde inte registreras.'}
 }
}

/* v0.35.21 — melee choreography is visual only; dice remain authoritative. */

/* Cethiel CC0 weapon slash sprites: 5 variants × 4 colors, 6 frames each. */
const COMBAT_SLASH_SPRITE_DIR='./assets/combat/slashes/';
function combatSlashSpriteStyle(outcome,enchanted=false){
 if(!['success','special','perfect'].includes(outcome))return null;
 return enchanted?'purple':outcome==='perfect'?'fire':outcome==='special'?'blue':'classic'
}
function combatSlashSpritePath(style,variant){
 if(!['classic','purple','blue','fire'].includes(style)||!Number.isInteger(variant)||variant<1||variant>5)return '';
 return COMBAT_SLASH_SPRITE_DIR+style+'-slash-'+variant+'.png'
}
function combatSlashSpriteOnMap(group,target,size,style,variant,rotation=0){
 const path=combatSlashSpritePath(style,variant);
 if(!path||!group?.isConnected)return null;
 const ns='http://www.w3.org/2000/svg';
 const viewport=document.createElementNS(ns,'svg');
 viewport.setAttribute('class','combat-melee-sprite');
 viewport.setAttribute('x',String(target.x-size*1.54));
 viewport.setAttribute('y',String(target.y-size*1.85));
 viewport.setAttribute('width',String(size*3.08));
 viewport.setAttribute('height',String(size*3.70));
 viewport.setAttribute('viewBox','0 0 126 150');
 viewport.setAttribute('overflow','hidden');
 viewport.setAttribute('pointer-events','none');
 viewport.setAttribute('transform','rotate('+rotation+' '+target.x+' '+target.y+')');
 const image=document.createElementNS(ns,'image');
 image.setAttribute('href',path);
 image.setAttribute('width','756');
 image.setAttribute('height','150');
 image.setAttribute('x','0');
 image.setAttribute('y','0');
 image.setAttribute('preserveAspectRatio','none');
 let interval=null,finished=false;
 const stop=()=>{
  finished=true;
  if(interval!==null){clearInterval(interval);interval=null}
  viewport.remove()
 };
 image.addEventListener('error',stop,{once:true});
 image.addEventListener('load',()=>{
  if(finished||!group.isConnected){stop();return}
  group.classList.add('slash-sprite-active');
  let frame=0;
  interval=setInterval(()=>{
   frame+=1;
   if(frame>=6){stop();return}
   viewport.setAttribute('viewBox',String(frame*126)+' 0 126 150')
  },90)
 },{once:true});
 viewport.appendChild(image);
 group.appendChild(viewport);
 return{stop}
}

// DEV fallback is a short, neutral direction cue, never a hit or token motion.
function combatNeutralMeleeCue(svg,a,b,size){
 if(!svg.isConnected)return null;
 const cue=document.createElementNS('http://www.w3.org/2000/svg','path');
 const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),ux=dx/d,uy=dy/d;
 const x=a.x+ux*Math.min(size*.92,d*.42),y=a.y+uy*Math.min(size*.92,d*.42);
 const tail=Math.min(size*.35,d*.22),wing=Math.min(size*.19,d*.12);
 cue.setAttribute('d','M '+(x-ux*tail-uy*wing)+' '+(y-uy*tail+ux*wing)+' L '+x+' '+y+' L '+(x-ux*tail+uy*wing)+' '+(y-uy*tail-ux*wing));
 cue.setAttribute('class','combat-melee-direction-cue');
 cue.setAttribute('fill','none');cue.setAttribute('stroke','#e7c99a');
 cue.setAttribute('stroke-width',String(Math.max(1,size*.08)));cue.setAttribute('stroke-linecap','round');
 cue.setAttribute('stroke-linejoin','round');cue.setAttribute('opacity','.78');
 cue.setAttribute('pointer-events','none');cue.setAttribute('aria-hidden','true');
 svg.appendChild(cue);
 const stop=()=>cue.remove(),timer=setTimeout(stop,420);
 return{finish(){},stop(){clearTimeout(timer);stop();}}
}

function combatDevelopmentWeaponSwing(){return window.ALEA_SUPABASE_CONFIG?.name==='development';}

function combatStartMeleeFx(actor,target,weapon=null){
 if(globalThis.aleaPrometheus?.handles(actor,target,weapon,combatChosenAction(actor))){
  // Reserve only this DEV presentation. Its result comes from the next board.
  return {directed:true,stop(){},finish(){}};
 }
 const svg=document.querySelector('#combatPage .combat-board .combat-map-svg');
 const g=combatRuntimeGeometry();
 const dev=combatDevelopmentWeaponSwing(),reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 if(!svg||!g||(!dev&&reduce))return null;
 if(dev&&!combatCanManage()&&(actor?.visible_to_players===false||target?.visible_to_players===false))return null;
 const center=combatant=>{
  if(!combatant||combatant.q==null||combatant.r==null||combatant.state?.in_reserve)return null;
  const cells=combatFootprintCells(combatant);
  if(!cells.length)return null;
  let x=0,y=0;
  for(const pos of cells){
   const q=Number(pos.q),r=Number(pos.r);
   if(!Number.isFinite(q)||!Number.isFinite(r))return null;
   x+=g.xPitch*(q+r/2)+g.offsetX;
   y+=g.rowPitch*r+g.offsetY;
  }
  return{x:x/cells.length,y:y/cells.length}
 };
 const a=center(actor),b=center(target);
 if(!a||!b)return null;
 const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy);
 if(!Number.isFinite(distance)||distance<.01)return null;
 if(dev){
  const cue=()=>combatNeutralMeleeCue(svg,a,b,Math.max(9,Number(g.size)||15));
  const engine=window.aleaBattleWeaponMotion;
  if(reduce||!engine||!weapon||weapon._unarmed)return cue();
  let played=null,fallback=null;
  try{
   const rule=ruleWeaponForItem(weapon);
   const model=engine.weaponMotionModel(weapon,rule,combatAttackProfile(actor),
    row=>window.aleaHermesAssetResolver?.reference(row),ref=>window.aleaEquipmentArt?.src(ref));
   if(model){
    let spearPlacement={};
    if(model.hexThrust){
     const hexes=combatFootprintCells(actor).map(({q,r})=>({
      x:g.xPitch*(Number(q)+Number(r)/2)+g.offsetX,y:g.rowPitch*Number(r)+g.offsetY
     })).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
     const fromHex=hexes.sort((p,q)=>Math.hypot(p.x-b.x,p.y-b.y)-Math.hypot(q.x-b.x,q.y-b.y))[0];
     spearPlacement={fromHex,hexSize:Number(g.size)*.97};
    }
    played=engine.play({svg,a,b,...model,...spearPlacement,onFailure:()=>{fallback=cue();}});
   }
  }catch{ /* Graphic errors must never affect attack resolution. */ }
  if(!played)return cue();
  return {finish(value){played.finish(value);},stop(){played.stop();fallback?.stop();}};
 }
 // LIVE keeps the existing animation until separate release approval.
 const ux=dx/distance,uy=dy/distance,px=-uy,py=ux,size=Math.max(9,Number(g.size)||15);
 const slashVariant=1+Math.floor(Math.random()*5);
 // Cache likely result colors while the 3D dice are rolling.
 const preloadedSlashes=[];
 if(typeof Image==='function')for(const style of ['classic','blue','fire']){
  const preload=new Image();
  preload.src=combatSlashSpritePath(style,slashVariant);
  preloadedSlashes.push(preload)
 }
 const ns='http://www.w3.org/2000/svg';
 const fx=document.createElementNS(ns,'g');
 fx.setAttribute('class','combat-melee-fx');
 fx.setAttribute('aria-hidden','true');
 fx.setAttribute('pointer-events','none');
 fx.dataset.meleeActor=String(actor.id);
 const add=(name,cls,attrs={})=>{
  const node=document.createElementNS(ns,name);
  node.setAttribute('class',cls);
  Object.entries(attrs).forEach(([key,value])=>node.setAttribute(key,String(value)));
  fx.appendChild(node);
  return node
 };
 const pos=(x,y)=>x.toFixed(2)+' '+y.toFixed(2);
 add('circle','combat-melee-windup',{cx:a.x,cy:a.y,r:size*.78});
 const arc='M '+pos(a.x+ux*size*.26,a.y+uy*size*.26)+
  ' Q '+pos((a.x+b.x)/2+px*size*.65,(a.y+b.y)/2+py*size*.65)+
  ' '+pos(b.x-ux*size*.23,b.y-uy*size*.23);
 add('path','combat-melee-rush',{d:arc,pathLength:100});
 const slash='M '+pos(b.x-px*size*.88-ux*size*.30,b.y-py*size*.88-uy*size*.30)+
  ' Q '+pos(b.x+ux*size*.64,b.y+uy*size*.64)+
  ' '+pos(b.x+px*size*.89+ux*size*.23,b.y+py*size*.89+uy*size*.23);
 add('path','combat-melee-slash-glow',{d:slash,pathLength:100});
 add('path','combat-melee-slash',{d:slash,pathLength:100});
 add('circle','combat-melee-impact-ring',{cx:b.x,cy:b.y,r:size*.57});
 for(let i=0;i<8;i++){
  const angle=2*Math.PI*i/8, vx=Math.cos(angle),vy=Math.sin(angle);
  add('line','combat-melee-spark',{
   x1:b.x+vx*size*.30,y1:b.y+vy*size*.30,
   x2:b.x+vx*size*1.00,y2:b.y+vy*size*1.00
  }).style.setProperty('--melee-delay',i*27+'ms');
 }
 const caption=add('text','combat-melee-outcome',{
  x:b.x,y:b.y-size*1.15,'text-anchor':'middle'
 });
 svg.appendChild(fx);
 const token=[...svg.querySelectorAll('.combat-token-group')].find(el=>el.getAttribute('data-token-id')===String(actor.id));
 const lunge=token?.animate?.([
  {transform:'translate(0px,0px)',offset:0},
  {transform:'translate('+(ux*size*.36)+'px,'+(uy*size*.36)+'px)',offset:.38},
  {transform:'translate('+(ux*size*.21)+'px,'+(uy*size*.21)+'px)',offset:.57},
  {transform:'translate(0px,0px)',offset:1}
 ],{duration:800,easing:'ease-in-out'});
 let timer=null,finished=false,spriteAnimation=null;
 return{
  finish(outcome){
   if(finished)return;
   finished=true;
   const kind=['success','special','perfect'].includes(outcome)?'success':outcome==='fumble'?'fumble':'miss';
   fx.classList.add('resolved',kind);
   const style=combatSlashSpriteStyle(outcome);
   if(style){
    const rotation=Math.atan2(dy,dx)*180/Math.PI-90;
    spriteAnimation=combatSlashSpriteOnMap(fx,b,size,style,slashVariant,rotation)
   }
   caption.textContent={
    success:'LYCKAT',special:'SÄRSKILT',perfect:'PERFEKT',
    fail:'MISSLYCKAT',fumble:'FUMMEL'
   }[outcome]||'MISSLYCKAT';
   timer=setTimeout(()=>fx.remove(),1100)
  },
  stop(){
   if(timer)clearTimeout(timer);
   spriteAnimation?.stop();
   lunge?.cancel?.();
   fx.remove();
   finished=true
  }
 }
}

// Update just the GM's current card from the acknowledged row. The log and
// full refresh still run in order; a delayed reply must never replace another turn.
const combatRollingAttacks=new Set();
function combatMissCurrent(fight,actor,target,action){
 return activeCombat===fight&&fight.status==='active'&&fight.campaign_id===centralCampaignId&&
  combatCanManage()&&combatIsActiveTurn(actor)&&combatChosenAction(actor)===action&&
  action.status==='planned'&&combatSelectedTargetId===target.id
}
// Local presentation only. Never put tentative results into combatActions,
// shared dice, KP, or the durable log. Keep the original controls for rollback.
function combatPreviewMiss(fight,actor,target,action,result){
 if(window.ALEA_SUPABASE_CONFIG?.name!=='development'||!combatMissCurrent(fight,actor,target,action))return;
 const panel=$('combatActionPanel'),button=panel?.querySelector('.combat-confirm-attack');
 if(!button?.isConnected)return;
 const note=document.createElement('div');
 note.className='combat-miss-pending';
 note.setAttribute('role','status');
 note.textContent='Preliminärt · Misslyckat slag · T20 '+result.roll+' mot FV '+result.fv+' · Sparar…';
 const hidden=button.hidden;
 button.before(note);
 button.hidden=true;
 return ()=>{note.remove();button.hidden=hidden}
}
function combatMatchingMiss(rows,action,target,result){
 const saved=rows?.length===1?rows[0]:null;
 return saved?.id===action.id&&saved.status==='resolved'&&saved.target_combatant_id===target.id&&
  saved.result?.resolution_id===result.resolution_id&&saved.result.outcome==='fail'&&
  saved.result.roll===result.roll&&saved.result.fv===result.fv&&saved.result.success===false&&
  saved.result.awaiting_parry===false&&saved.result.hit_resolved===true
}
async function combatSaveMiss(fight,actor,target,action,result,path,options){
 let restore;
 combatSavingMisses.add(action.id);
 try{
  try{restore=combatPreviewMiss(fight,actor,target,action,result)}
  catch(error){console.warn('Visar resultatet efter sparandet',error)}
  try{return await dbJson(path,options)}
  catch(error){
   // A lost response may hide a successful write. Reconcile this exact roll
   // before offering one conditional retry. Never rerun dice or award ERF.
   if(!(error instanceof TypeError||error?.name==='TimeoutError'||[408,502,503,504].includes(error?.status))||
      !combatMissCurrent(fight,actor,target,action))throw error;
   const check=await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+
    '&combat_id=eq.'+encodeURIComponent(fight.id)+'&select=id,status,target_combatant_id,result');
   if(combatMatchingMiss(check,action,target,result))return check;
   if(check?.length!==1||check[0].id!==action.id||check[0].status!=='planned')return [];
   if(!combatMissCurrent(fight,actor,target,action)||typeof askConfirm!=='function'||
      !await askConfirm('Sparandet avbröts','Försöka spara samma tärningsslag igen?','Spara samma slag')||
      !combatMissCurrent(fight,actor,target,action))throw error;
   return await dbJson(path,options)
  }
 }finally{
  combatSavingMisses.delete(action.id);
  restore?.()
 }
}
function combatShowConfirmedMiss(fight,actor,target,action,saved){
 if(!combatMissCurrent(fight,actor,target,action))return;
 Object.assign(action,{status:saved.status,target_combatant_id:saved.target_combatant_id,result:saved.result});
 const panel=$('combatActionPanel');
 if(panel?.querySelector('.combat-confirm-attack'))panel.innerHTML=combatAttackPanelHtml()
}

async function combatResolveAttackAction(actor,target,action,weapon,attackMode='melee'){
 const fight=activeCombat;
 const resume=globalThis.aleaMeleeDecision?.resume?.(action,actor,target);
 if(resume){
  const row=await resume;
  if(row.result.erf)combatSyncAttackErfLocal(actor,weapon,row.result.erf.new_erf);
  return row.result
 }
 // Capture the order at the roll. A planned attack can still be cancelled,
 // and a later move must not make an attack from rest cost half a move.
 const movedBeforeAttack=actor.movement_remaining!=null&&Number(actor.movement_remaining)<Number(actor.movement_max);
 const fv=combatAttackFv(weapon,actor);
 if(fv==null)throw new Error((weapon?.name||'Vapnet')+' saknar ett giltigt FV.');
 const label=(weapon?.name||'Vapen')+' · '+actor.name_snapshot+' → '+target.name_snapshot;
 const meleeFx=attackMode==='melee'?combatStartMeleeFx(actor,target,weapon):null;
 // Visual-only HERMES cue: never await it and never alter dice or damage.
 if(attackMode==='melee'&&!combatDevelopmentWeaponSwing())window.aleaAnimations?.play('melee.attack',{target});
 else if(attackMode==='ranged'&&!globalThis.aleaPrometheus?.handles?.(actor,target,weapon,action,'ranged'))
  window.aleaAnimations?.play('ranged.attack',{target});
 if(attackMode==='melee')(typeof window!=='undefined'?window.aleaAudio:null)?.play('melee.swing');
 (typeof window!=='undefined'?window.aleaSoundboard:null)?.broadcastCue?.('melee.swing');
 let rolled;
 try{rolled=await combatExpertRoll(label,fv,{kind:'attack',roller:actor,target,attackMode})}
 catch(error){meleeFx?.stop();throw error}
 meleeFx?.finish(rolled.outcome);
 if(attackMode==='melee'&&!rolled.success){
  if(!meleeFx?.directed||rolled.outcome==='fumble')window.aleaAnimations?.play(rolled.outcome==='fumble'?'melee.fumble':'melee.miss',{target});
  (typeof window!=='undefined'?window.aleaAudio:null)?.play(rolled.outcome==='fumble'?'melee.fumble':'melee.miss');
  (typeof window!=='undefined'?window.aleaSoundboard:null)?.broadcastCue?.(rolled.outcome==='fumble'?'melee.fumble':'melee.miss');
 }
 if(attackMode==='melee'&&!combatDevelopmentWeaponSwing()&&rolled.outcome==='perfect')window.aleaAnimations?.play('melee.perfect',{target});
 const outcome=rolled.outcome,success=rolled.success,fullDamage=outcome==='special'||outcome==='perfect';
 const result={
  resolution_id:crypto.randomUUID(),
  moved_before_attack:movedBeforeAttack,
  success,outcome,roll:rolled.roll,confirmation_roll:rolled.confirmation_roll,fv,
  weapon_key:combatWeaponKey(weapon),weapon_name:weapon?.name||'Vapen',
  weapon_class:combatWeaponCategory(weapon)||null,attack_mode:attackMode,
  full_damage:fullDamage,damage_mode:fullDamage?'full':'roll',
  rule_engine:'expert_skill',
  hit_resolved:!success,
  awaiting_parry:false
 };
 const pending=success&&attackMode==='melee'&&combatCanParryAttack(target);
 const direct=attackMode==='melee'&&!pending&&(success||outcome==='fail')&&globalThis.aleaMeleeDecision?.direct;
 const commit=(pending||direct)&&action.status==='planned'&&globalThis.aleaMeleeDecision;
 let directReceipt;
 const attackMessage=()=>actor.name_snapshot+' attackerar '+target.name_snapshot+' med '+(weapon?.name||'vapen')+
   ' · '+(attackMode==='melee'?'närstrid':'avstånd')+
   ' · T20 '+rolled.roll+(rolled.confirmation_roll!=null?' / kontroll '+rolled.confirmation_roll:'')+
   ' mot FV '+fv+' · '+combatOutcomeLabel(outcome)+(fullDamage?' · FULL SKADA':'')+
   (result.hit_location?' · träff '+result.hit_location.label:'')+
   (result.awaiting_parry?' · inväntar parering':'');
 const erf=await combatAwardAttackErf(actor,weapon,outcome,!!commit);
 if(erf&&!commit)result.erf=erf;
 if(outcome==='fumble'){
  if(!globalThis.aleaAheadRoll){
   combatShowOutcomeOverlay(outcome,(weapon?.name||'Vapen')+' · T20 '+rolled.roll+' mot FV '+fv);
   await new Promise(resolve=>setTimeout(resolve,700));
  }
  result.fumble=await combatResolveFumbleChain(actor,action,attackMode,weapon,target)
 }
 // The attack card is authoritative; avoid a second floating result on normal rolls.
 if(success){
  if(pending){
   result.awaiting_parry=true;
   result.hit_resolved=false
  }else{
   result.parry_decision=attackMode==='melee'?'unavailable':'not_applicable';
   const defenseMode=attackMode==='melee'?'undefended':'ranged';
   result.hit_location=await combatResolveHitLocation(actor,target,attackMode,defenseMode);
   result.damage=await combatResolveDamage(actor,target,weapon,fullDamage,result.hit_location,outcome==='perfect',
    direct&&commit&&(async(damage,damageMessage)=>{
     directReceipt=await commit(action,actor,target,{...result,hit_resolved:true,damage},attackMessage(),damageMessage,erf?.item_key?erf:null);
     if(!directReceipt)throw Error('Kvittot för träffen saknas.');
     return directReceipt
    }));
   result.hit_resolved=true;
   const impact=()=>{
    if(!meleeFx?.directed)window.aleaAnimations?.play(attackMode==='melee'?'melee.hit':'ranged.hit',{target});
    if(attackMode==='melee'){
     (typeof window!=='undefined'?window.aleaAudio:null)?.play('melee.hit');
     (typeof window!=='undefined'?window.aleaSoundboard:null)?.broadcastCue?.('melee.hit')
    }
   };
   if(!globalThis.aleaPrometheus?.impact?.(action,result,impact))impact();
  }
 }
 const attackLog={
  combat_id:fight.id,campaign_id:fight.campaign_id,round_number:Number(fight.round_number)||1,
  phase:'attack',actor_id:actor.id,target_id:target.id,event_type:'attack',
  message:attackMessage(),
  details:result,player_visible:true
 };
 if(commit){
  const row=directReceipt||await commit(action,actor,target,result,attackLog.message,null,erf?.item_key?erf:null);
  if(row){
   if(row.result.erf)combatSyncAttackErfLocal(actor,weapon,row.result.erf.new_erf);
   combatHideMagicResultPopup();
   return row.result
  }
  if(erf)result.erf=erf.item_key?await combatAwardAttackErf(actor,weapon,outcome,false,erf):erf;
 }
 const fastMiss=attackMode==='melee'&&outcome==='fail'&&!success;
 const fields=fastMiss?'&status=eq.planned&select=id,status,target_combatant_id,result':'';
 const path='combat_actions?id=eq.'+encodeURIComponent(action.id)+fields;
 const options={
  method:'PATCH',headers:{'Prefer':fastMiss?'return=representation':'return=minimal'},
  body:JSON.stringify({
   target_combatant_id:target.id,status:'resolved',result,updated_at:new Date().toISOString()
  })
 };
 if(!fastMiss)await dbJson(path,options);
 else{
  const saved=await combatSaveMiss(fight,actor,target,action,result,path,options);
  // A concurrent decision can leave the conditional PATCH with no matching row.
  if(!combatMatchingMiss(saved,action,target,result))return null;
  try{combatShowConfirmedMiss(fight,actor,target,action,saved[0])}
  catch(error){console.warn('Visar anfallsresultatet vid ordinarie omläsning',error)}
 }
 await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(attackLog)});
 if(outcome!=='fumble')combatHideMagicResultPopup();
 return result
}
async function rollCombatAttack(actorId,targetId){
 if(combatDiceBusy||!combatCanManage())return;
 const actor=combatants.find(row=>String(row.id)===String(actorId));
 const target=combatants.find(row=>String(row.id)===String(targetId));
 const action=combatChosenAction(actor),def=combatActionDefinition(action);
 if(!actor||!target||!action||combatCannotAct(actor)||def?.type!=='attack'||!combatIsActiveTurn(actor)||action.status!=='planned')return;
 const mode=def.mode||action?.source_data?.mode||'auto';
 const weapon=combatActionWeapon(actor,action,mode);
 if(!weapon)return;
 const possible=combatPossibleAttackTargets(actor,mode,weapon),info=possible.get(String(target.id));
 if(!info)return;
 const projectileKey=info.mode==='ranged'?combatWeaponProjectileKey(weapon):'';
 if(combatRollingAttacks.has(action.id))return;
 if(globalThis.aleaCombatFeedback?.current)return;
 const progress=globalThis.aleaCombatFeedback?.begin(action,'attack',target.id);
 combatRollingAttacks.add(action.id);
 let consumed=false;
 try{
  if(info.mode==='ranged'&&!projectileKey&&['projectile','thrown'].includes(combatWeaponCategory(weapon)))
   throw new Error('Vapnet saknar projektiltyp i vapenregistret.');
  if(projectileKey){
   if(combatAmmoStock(actor,projectileKey)<1)throw new Error('Slut på ammunition. Fyll på projektiler under rollpersonens Vapen.');
   const response=await dbJson('rpc/combat_spend_ammunition',{method:'POST',body:JSON.stringify({
    p_action_id:action.id,p_weapon_key:combatWeaponKey(weapon),p_projectile_key:projectileKey
   })});
   if(response?.already_spent)throw new Error('Detta skott har redan förbrukat ammunition.');
   consumed=true;
   await combatReloadAmmoCharacter(actor);
  }
  const result=await combatResolveAttackAction(actor,target,action,weapon,info.mode);
  await (progress?.afterAttack?.(result,true)??loadActiveCombat(null,{preserveSelectedTarget:true}))
 }catch(error){
  progress?.clear();
  if(consumed){
   try{
    const refunded=await dbJson('rpc/combat_refund_ammunition',{method:'POST',body:JSON.stringify({p_action_id:action.id})});
    if(refunded===true)await combatReloadAmmoCharacter(actor)
   }catch(refundError){console.error('Kunde inte återställa projektil efter avbruten attack',refundError)}
  }
  if(action.status==='resolved'&&action.result?.outcome==='fail'&&info.mode==='melee'){
   console.warn('Anfallet är sparat men logg eller omläsning misslyckades',error);
   alert('Anfallet är sparat. Kontrollera stridsloggen innan du går vidare.');
   return
  }
  console.error('Kunde inte slå attack',error);
  alert('Attackslaget kunde inte genomföras: '+(error?.message||error))
 }finally{progress?.finish();combatRollingAttacks.delete(action.id)}
}
function combatAttackExecutionHtml(target){
 const actor=combatActiveActor(),action=combatChosenAction(actor),def=combatActionDefinition(action);
 if(!actor||!target||!action||combatCannotAct(actor)||def?.type!=='attack')return '';
 if(action.result?.outcome&&String(action.target_combatant_id||'')===String(target.id))return combatAttackResultHtml(action);
 if(action.status!=='planned')return '';
 const mode=def.mode||action?.source_data?.mode||'auto';
 const weapon=combatActionWeapon(actor,action,mode);
 if(!weapon)return '';
 const possible=combatPossibleAttackTargets(actor,mode,weapon),info=possible.get(String(target.id));
 if(!info)return '';
 const ammoKey=info.mode==='ranged'?combatWeaponProjectileKey(weapon):'';
 if(info.mode==='ranged'&&(!ammoKey||combatAmmoStock(actor,ammoKey)<1))
  return '<div class="combat-attack-execute disabled"><b>'+escAttr(weapon.name||'Vapen')+'</b><span>'+
   (ammoKey?'Slut på ammunition. Lägg till '+escAttr((typeof ruleProjectileFromKey==='function'?ruleProjectileFromKey(ammoKey)?.name:null)||ammoKey)+' under Vapen → Projektiler.':'Vapnet saknar projektiltyp i grundregistret.')+
   '</span></div>';
 const fv=combatAttackFv(weapon,actor);
 if(fv==null)return '<div class="combat-attack-execute disabled"><b>'+escAttr(weapon.name||'Vapen')+'</b><span>Vapnet saknar FV och kan inte slås ännu.</span></div>';
 return '<div class="combat-attack-execute">'+
  '<div><span>Valt mål · '+(info.mode==='melee'?'Närstrid':'Avstånd')+'</span><b>'+escAttr(target.name_snapshot)+'</b><small>'+escAttr(weapon.name||'Vapen')+' · FV '+fv+' · '+info.distance+' hex</small></div>'+
  '<button type="button" class="btn combat-attack-roll-btn" onclick="rollCombatAttack(\''+actor.id+'\',\''+target.id+'\')">🎲 Slå attack 1T20</button>'+
 '</div>'
}
async function chooseCombatAttackWeapon(combatantId,weaponKey){
 const combatant=combatants.find(row=>String(row.id)===String(combatantId));
 const action=combatChosenAction(combatant),def=combatActionDefinition(action);
 if(!combatant||!action||def?.type!=='attack'||!combatCanChoosePrimaryAction(combatant))return;
 const mode=def.mode||action?.source_data?.mode||'auto';
 const weapon=combatAttackWeaponOptions(combatant,mode).find(item=>combatWeaponKey(item)===String(weaponKey));
 if(!weapon)return;
 const sourceData={...(action.source_data||{}),weapon_key:combatWeaponKey(weapon),weapon_name:weapon.name||'Vapen',weapon_id:weapon.weapon_id||weapon.weaponTypeId||null};
 try{
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({source_data:sourceData,target_combatant_id:null,updated_at:new Date().toISOString()})
  });
  if(combatActionMenuKind==='attack')combatCloseRowActionMenu();
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){
  console.error('Kunde inte välja attackvapen',error);
  alert('Kunde inte välja vapen: '+(error?.message||error))
 }
}
function combatWeaponAttackHint(weapon,combatant){
 const profile=combatAttackProfile(combatant),eq=profile.currentEquipment||{};
 const key=String(combatWeaponKey(weapon));
 const right=eq.rightHand?.kind==='weapon'&&String(eq.rightHand.itemId)===key;
 const left=eq.leftHand?.kind==='weapon'&&String(eq.leftHand.itemId)===key;
 const roles=combatant?.source_type==='character'&&globalThis.aleaArmRoles;
 const hand=right&&left?'Båda händerna':roles&&(right||left)?
  roles.label(profile.swordSlot||roles.resolve(profile),right?'rightHand':'leftHand'):right?'Höger hand':left?'Vänster hand':'';
 const freeHand=profile.ambidextrous===true&&hand&&(left!==right)?' · Ambidextri':'';
 const category=combatWeaponCategory(weapon),fv=combatAttackFv(weapon,combatant);
 const fvText=(hand?hand+' · ':'')+(fv==null?'FV —':'FV '+fv)+freeHand+' · ';
 if(category==='thrown')return fvText+'Närkontakt = närstrid · annars avstånd '+combatWeaponRangeHexes(weapon,combatant)+' hex'+(combatAmmoHint(combatant,weapon)?' · '+combatAmmoHint(combatant,weapon):'');
 if(category==='projectile')return fvText+'Avstånd · '+combatWeaponRangeHexes(weapon,combatant)+' hex'+(combatAmmoHint(combatant,weapon)?' · '+combatAmmoHint(combatant,weapon):'');
 return fvText+'Närstrid · '+combatMeleeReachHexesForWeapon(weapon)+' hex'
}
function combatAttackWeaponChooserHtml(combatant,action,def){
 if(def?.type!=='attack')return '';
 const mode=def.mode||action?.source_data?.mode||'auto';
 const options=combatAttackWeaponOptions(combatant,mode);
 if(!options.length)return '<div class="combat-weapon-choice single"><span>Vapen</span><b>👊 Obeväpnad</b><small>Närstrid · 1 hex</small></div>';
 const selected=combatActionWeapon(combatant,action,mode);
 if(options.length===1){
  return '<div class="combat-weapon-choice single"><span>Vapen</span><b>⚔ '+escAttr(options[0].name||'Vapen')+'</b><small>'+escAttr(combatWeaponAttackHint(options[0],combatant))+'</small></div>'
 }
 return '<div class="combat-weapon-choice"><span>Välj aktivt vapen</span><div class="combat-weapon-choice-grid">'+
  options.map(weapon=>{
   const key=combatWeaponKey(weapon),active=selected&&combatWeaponKey(selected)===key;
   return '<button type="button" class="combat-weapon-choice-btn'+(active?' active':'')+'" onclick="chooseCombatAttackWeapon(\''+combatant.id+'\',\''+escAttr(key)+'\')"><b>'+escAttr(weapon.name||'Vapen')+'</b><small>'+escAttr(combatWeaponAttackHint(weapon,combatant))+'</small></button>'
  }).join('')+
 '</div></div>'
}
const COMBAT_SPELL_EFFECTS={"FÖRROLLAD SÖMN":{"category":"indirect","effect":"sleep","target":"creature"},"MÖRKER (F)":{"category":"indirect","effect":"darkness","target":"area"},"DIMMA":{"category":"indirect","effect":"obscured","target":"area"},"PARALYSERING":{"category":"indirect","effect":"paralyzed","target":"creature"},"FÖRVIRRA":{"category":"indirect","effect":"confused","target":"creature"},"PANIK":{"category":"indirect","effect":"panic","target":"creature"},"RÄDSLA (K)":{"category":"indirect","effect":"fear","target":"creature"},"TERROR":{"category":"indirect","effect":"terror","target":"creature"},"SMÄRTA":{"category":"indirect","effect":"pain","target":"creature"},"LÅNGSAMHET":{"category":"indirect","effect":"slow","target":"creature"},"SNUBBLA (K)":{"category":"indirect","effect":"prone","target":"creature"},"DISTRAKTION (K)":{"category":"indirect","effect":"distracted","target":"creature"},"BLIDHET":{"category":"indirect","effect":"pacified","target":"creature"},"KONTROLLERA VARELSE":{"category":"indirect","effect":"controlled","target":"creature"},"STENVÄGG (F)":{"category":"indirect","effect":"wall","target":"area"},"OSYNLIGHET":{"category":"indirect","effect":"invisible","target":"creature"},"ILLUSION (F)":{"category":"indirect","effect":"illusion","target":"area"},"FATA MORGANA (STOR ILLUSION) (F, R)":{"category":"indirect","effect":"illusion","target":"area"},"SNABBHET":{"category":"support","effect":"haste","target":"creature"},"MOTSTÅNDSKRAFT":{"category":"support","effect":"resistance","target":"creature"},"ANTIMAGI":{"category":"support","effect":"antimagic","target":"creature"},"SKINGRA":{"category":"support","effect":"dispel","target":"creature"},"HELA":{"category":"support","effect":"heal","target":"creature"},"ORÄDD":{"category":"support","effect":"fear_resistance","target":"creature"},"MÖRKERSYN":{"category":"support","effect":"darkvision","target":"creature"}};
function combatSpellEffectProfile(spell){const name=String(spell?.name||'').toUpperCase().trim();return COMBAT_SPELL_EFFECTS[name]||{category:spell?.attack_magic?'direct':'none',effect:spell?.attack_magic?'damage':null,target:spell?.attack_magic?'creature':null}}
// Reusable summon profiles are campaign-independent; a cast creates a combat instance.
// Expert scaling formulas are deliberately data-driven, never guessed.
const COMBAT_SUMMON_TEMPLATES={
 earth:{key:'earth',name:'Jordelementar',kind:'elemental',scaling:{}},
 fire:{key:'fire',name:'Eldelementar',kind:'elemental',scaling:{}},
 air:{key:'air',name:'Luftelementar',kind:'elemental',scaling:{}},
 water:{key:'water',name:'Vattenelementar',kind:'elemental',scaling:{}}
};
function combatSummonScaledValue(base,rule,eg){
 if(!rule)return base;
 const n=Number(base)||0,e=Math.max(1,Math.floor(Number(eg)||1));
 if(rule.mode==='per_eg')return n*e;
 if(rule.mode==='base_plus_per_eg')return n+(e-1)*(Number(rule.step)||0);
 return base
}
function combatSummonSnapshot(template,effectGrade){
 const eg=Math.max(1,Math.floor(Number(effectGrade)||1));
 const stats={...template.stats};
 for(const [field,rule] of Object.entries(template.scaling||{}))stats[field]=combatSummonScaledValue(stats[field],rule,eg);
 return {template_key:template.key,template_name:template.name,kind:template.kind,effect_grade:eg,stats}
}
function combatIsSummoningSpell(spell){
 return /^(FRAMMANA\/SKICKA BORT ELEMENTAR|TILLKALLA VARELSE)/i.test(String(spell?.name||''))
}
// Shared magic metadata and casting preflight. Unknown Expert values stay unresolved.
const COMBAT_MAGIC_CATEGORIES=['direct','indirect','support','summon','none'];
function combatMagicRuleProfile(spell){
 const known=combatSpellEffectProfile(spell),summon=combatIsSummoningSpell(spell);
 return {category:summon?'summon':known.category,effect:summon?'summon':known.effect,target:summon?'hex':known.target,range_text:spell?.range_text||'',duration_text:spell?.duration_text||'',psy_cost_text:spell?.psy_cost_text||'',damage_text:spell?.damage_text||'',resistance_text:spell?.resistance_text||'',effect_per_eg:spell?.effect_per_eg||''}
}
// Expert Magiboken pp. 3–5: one PSY per EG, -2 CL per EG beyond the first.
// Normal spells resolve next SR; K spells are immediate. No invented per-EG casting rounds.
function combatMagicCastingRules(spell,effectGrade){
 const eg=Math.max(1,Math.floor(Number(effectGrade)||1));
 const marker=String(spell?.casting_marker||spell?.casting_time||spell?.type_marker||'');
 const quick=spell?.item_spell?.battery===true||spell?.kvick===true||/(?:^|[\s(,])K(?:[\s,)]|$)/i.test(marker)||/\((?:F\s*,\s*)?K(?:\s*,\s*F)?\)/i.test(String(spell?.name||''));
 return {effect_grade:eg,psy_cost:eg,cl_modifier:eg===1?0:-2*(eg-1),casting_rounds:1,quick,resolve_round_offset:quick?0:1};
}
function combatMagicCastPreflight(combatant,spell,effectGrade){
 const eg=Number(effectGrade),fv=Number(spell?.fv),errors=[];
 const binding=combatMagicBinding(spell);
 if(!binding.supported)errors.push(binding.reason||'Ej implementerad');
 const rules=combatMagicCastingRules(spell,eg);
 if(!spell?.name)errors.push('Ingen besvärjelse vald');
 if(!Number.isInteger(eg)||eg<1)errors.push('Ogiltig effektgrad');
 if(!Number.isFinite(fv)||fv<1)errors.push('Besvärjelsen saknar giltigt FV');
 const schoolFv=Number(spell?.school_fv??spell?.school_skill_value);
 if(Number.isFinite(schoolFv)&&schoolFv>0&&eg>schoolFv)errors.push('EG överstiger FV i magiskolan');
 if(Number.isFinite(Number(combatant?.current_psy))&&combatant?.current_psy!=null&&rules.psy_cost>Number(combatant.current_psy))errors.push('Otillräcklig PSY');
 return {valid:errors.length===0,errors,effect_grade:eg,psy_cost:rules.psy_cost,casting:rules,rule:combatMagicRuleProfile(spell)}
}
// Casting mechanics are independent of effect automation. Unknown effects are resolved by SL.
function combatMagicBinding(spell){
 const name=String(spell?.name||'').toUpperCase().replace(/\s*\([^)]*\)/g,'').trim();
 // The spell registry binds a successful cast. Movement only reads active effects.
 if(spell?.spell_key==='oppna'||name==='ÖPPNA')return {kind:'object',code:'spell_oppna',supported:true,requires_resistance:false};
 if(spell?.spell_key==='jordvag'||name==='JORDVÄG')return {kind:'status',code:'spell_jordvag',supported:true,requires_resistance:false};
 if(spell?.spell_key==='luftvag'||name==='LUFTVÄG')return {kind:'status',code:'spell_luftvag',supported:true,requires_resistance:false};
 const effects={'FLYGA':'spell_flyga','FÖRROLLAD SÖMN':'condition_sleep',
 'PARALYSERING':'condition_paralysis','FÖRVIRRA':'condition_confusion',
 'PANIK':'condition_panic','RÄDSLA':'condition_fear','KONTROLLERA VARELSE':'condition_control'};
 if(name==='HELA')return {kind:'heal',supported:true,requires_resistance:false,manual_amount:true};
 if(name==='BESKYDDARE')return {kind:'area',code:'area_beskyddare',supported:true,ritual:true,cube:true,requires_resistance:false};
 if(spell?.ritual===true||/\([^)]*\bR\b[^)]*\)/i.test(String(spell?.name||'')))
  return {kind:'manual',supported:true,ritual:true,reason:'Ritual · SL avgör tid och effekt'};
 if(name==='ÖKA'||name==='MINSKA')return {kind:'status',code:name==='ÖKA'?'spell_oka':'spell_minska',supported:true,requires_resistance:name==='MINSKA',attribute_spell:true};
 if(effects[name])return {kind:'status',code:effects[name],supported:true,requires_resistance:effects[name]!=='spell_flyga'};
 if(spell?.spell_key==='stenvagg'||name==='STENVÄGG')return {kind:'area',code:'area_stenvagg',supported:true,requires_resistance:false};
 if(name==='DIMMA')return {kind:'area',code:'area_fog',supported:true,requires_resistance:false};
 if(['ELD','BLIXT','ENERGISTRÅLE','FROST'].includes(name)&&
  /^\s*\d+T\d+\s+per\s+EG\s*$/i.test(String(spell?.damage_text||'')))
  return {kind:'damage',supported:true,requires_resistance:false};
 return {kind:'manual',supported:true,reason:'SL avgör effekten'};
}
function combatMagicDamageFormula(spell,eg=1){
 const match=/^\s*(\d+)T(\d+)\s+per\s+EG\s*$/i.exec(String(spell?.damage_text||''));
 if(!match)return null;
 const dice=Number(match[1])*Number(eg),sides=Number(match[2]);
 return Number.isSafeInteger(dice)&&dice>=1&&dice<=40&&[3,4,6,8,10,20,100].includes(sides)?dice+'T'+sides:null
}

/* FALK: Expert ERF for spells uses the shared once-per-rest award RPC. */
function combatSpellErfTarget(actor,action){
 const character=combatCharacterSource(actor);
 const data=character?.data&&typeof character.data==='object'?character.data:character;
 const spells=Array.isArray(data?.spells)?data.spells:[];
 const wantedId=String(action?.source_data?.spell_id||'');
 const wantedName=String(action?.source_data?.spell_name||'').toLocaleUpperCase('sv').replace(/\s*\([^)]*\)/g,'').trim();
 const item=spells.find(spell=>
  (wantedId&&[spell?.id,spell?.rule_id].some(id=>id!=null&&String(id)===wantedId))||
  String(spell?.name||'').toLocaleUpperCase('sv').replace(/\s*\([^)]*\)/g,'').trim()===wantedName
 )||null;
 return {item_key:String(item?.id||item?.name||''),item};
}
async function combatAwardSpellErf(actor,action,outcome){
 if(action?.source_data?.item_magic)return null;
 if(actor?.source_type!=='character'||!combatOutcomeEarnsErf(outcome)||!actor.source_id)return null;
 const {item_key:itemKey,item}=combatSpellErfTarget(actor,action);
 if(!itemKey)return null;
 try{
  let amount=null,erfRoll=null;
  if(outcome==='perfect'){
   const roll=await combatRollDice([{qty:1,sides:3}],(action.source_data?.spell_name||'Magi')+' · ERF 1T3+1',globalThis.aleaAheadRoll?{kind:'erf',roller:actor,localOnly:true}:undefined);
   erfRoll=Number(roll?.rolls?.[0]?.value);
   if(!Number.isInteger(erfRoll))throw new Error('ERF-slaget gav inget giltigt T3-resultat.');
   amount=erfRoll+1
  }
  if(typeof awardCharacterErfItem!=='function')throw new Error('ERF-regelmotorn är inte tillgänglig.');
  const awarded=globalThis.aleaCombatErf?await globalThis.aleaCombatErf(actor.source_id,'spells',itemKey,outcome,{amount}):
   await awardCharacterErfItem(actor.source_id,'spells',itemKey,outcome,{amount});
  if(awarded?.locked)return awarded;
  if(item&&Number.isFinite(Number(awarded?.new_erf)))item.erf=Number(awarded.new_erf);
  try{if(typeof chars!=='undefined')localStorage.setItem(globalThis.aleaCharacterCacheKey?.()||'dod_chars_v03a',JSON.stringify(chars))}catch(_error){}
  return {awarded:Number(awarded?.awarded)||amount||1,
   new_erf:Number(awarded?.new_erf),erf_roll:erfRoll,item_group:'spells',item_key:itemKey,reason:outcome};
 }catch(error){
  const message=String(error?.message||error||'');
  if(/redan tjänat ERF|redan.*ERF/i.test(message))
   return {awarded:0,locked:true,reason:outcome,message:'ERF redan erhållet under aktuell viloperiod.'};
  if(/ny dag med vila|kan inte tjänas denna dag/i.test(message))
   return {awarded:0,locked:true,reason:outcome,message:'Tillräcklig vila krävs för ny ERF-period.'};
  console.warn('ERF från besvärjelse kunde inte registreras',error);
  return {awarded:0,error:true,reason:outcome,message:message||'ERF kunde inte registreras.'};
 }
}
/* LEJON: convert verified Expert SR durations only. Hours and minutes remain
   SL-controlled so effects do not expire while a session is paused. */
function combatSpellRuleDurationRounds(action){
 if(action?.source_data?.magic_binding?.code==='spell_jordvag')return null;
 if(globalThis.aleaElementals){
  const duration=globalThis.aleaElementals.duration(action);
  if(duration)return duration.rounds??null;
 }
 const text=String(action?.source_data?.duration_text||'').trim();
 const match=/^S\s*[x×*]\s*(\d+)\s*SR$/i.exec(text);
 if(!match)return null;
 // S is the spell FV at selection, before EG modifies the casting roll.
 const raw=action.source_data.spell_fv;
 const fv=typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):raw;
 if(!Number.isSafeInteger(fv)||fv<1)return null;
 const rounds=fv*Number(match[1])*(1+(action.source_data.duration_eg??0));
 return Number.isSafeInteger(rounds)&&rounds>=1&&rounds<=9999?rounds:null
}
function combatSpellDurationRounds(action){
 const custom=action?.source_data?.effect_duration_rounds;
 if(custom!=null){
  const value=Number(custom);
  if(Number.isSafeInteger(value)&&value>=1&&value<=9999)return value
 }
 return combatSpellRuleDurationRounds(action)
}
function combatMagicPsyCost(outcome,eg){
 // Magi pp. 4–5. A fumble spends the full cost even though the spell fails.
 if(outcome==='perfect')return Math.max(1,Math.floor(eg/2));
 return ['success','special','fumble'].includes(outcome)?eg:1
}
function combatSpellActualPsyCost(action,outcome,eg){
 const source=action?.source_data?.item_magic;
 return source&&source.psy_source!=='wearer'?0:combatMagicPsyCost(outcome,eg+(action?.source_data?.range_eg??0)+(action?.source_data?.duration_eg??0))
}
/* A multiplier repeats discrete results, not EG, CL, PSY or casting time.
   Every item activation remains ONE action and ONE casting roll. */
function combatItemMagicMultiplier(action){
 const n=Number(action?.source_data?.item_magic?.effect_multiplier??1);
 if(!Number.isSafeInteger(n)||n<1||n>1000)throw new Error('Ogiltig multiplikator.');
 return n
}
function combatItemMagicAutomatedCount(action){
 const n=combatItemMagicMultiplier(action);
 if(n>20)throw new Error('Automatiska upprepningar stöder högst 20 effekter per kast. Ändra multiplikatorn eller låt SL hantera utfallet.');
 return n
}
async function combatRecordItemMagicUse(actor,action){
 const source=action?.source_data?.item_magic;
 if(!source)return;
 const model=typeof window!=='undefined'?window.aleaMagicConfigurator:null;
 if(!model?.markUsed)throw new Error('Föremålsmagins regelmodell saknas.');
 const character=typeof chars!=='undefined'?(chars||[]).find(c=>String(c._dbId||c.id)===String(actor.source_id)):null;
 if(!character)throw new Error('Rollpersonens föremål måste laddas innan magin kan användas.');
 const inventory=character[source.group],item=Array.isArray(inventory)?inventory.find(x=>String(x.equipId)===String(source.item_id)):null;
 const power=item?.magicPowers?.find(p=>String(p.id)===String(source.power_id));
 if(!power||(item?.isMagical!==true&&item?.magic?.enabled!==true))throw new Error('Det magiska föremålet eller dess förmåga finns inte längre.');
 if(source.battery){
  const loaded=power.battery_loaded;
  if(power.property_key!=='magic_battery'||!loaded||
     String(loaded.spell_id)!==String(source.battery_spell_id)||
     Number(loaded.effect_grade)!==Number(action.source_data.effect_grade))
   throw new Error('Det magiska batteriets laddning har ändrats. Välj om besvärjelsen.');
 }
 const day=typeof campaignDayState!=='undefined'?Number(campaignDayState?.day_number)||null:null;
 item.magicPowers[item.magicPowers.indexOf(power)]=model.markUsed(power,day);
 if(typeof save==='function')save();
}
async function combatPayForSpell(actor,cost,action){
 if(action?.source_data?.item_magic)await combatRecordItemMagicUse(actor,action);
 if(cost>0)await combatSpendMagicPsy(actor,cost)
}
async function combatSpendMagicPsy(actor,cost){
 if(actor.current_psy==null)return;
 const before=Number(actor.current_psy);
 if(!Number.isInteger(before)||before<cost)throw new Error('Otillräcklig PSY för kastet.');
 const saved=await dbJson('combatants?id=eq.'+encodeURIComponent(actor.id)+
  '&combat_id=eq.'+encodeURIComponent(activeCombat.id)+
  '&current_psy=eq.'+before+'&select=id,current_psy',{
  method:'PATCH',headers:{'Prefer':'return=representation'},
  body:JSON.stringify({current_psy:before-cost,updated_at:new Date().toISOString()})
 });
 if(!Array.isArray(saved)||saved.length!==1)throw new Error('PSY ändrades under kastet. Ladda om.');
 actor.current_psy=Number(saved[0].current_psy)
}
function combatItemSpellSources(combatant){
 if(combatant?.source_type!=='character')return [];
 const projection=typeof window!=='undefined'?window.aleaItemSpells:null;
 if(!projection?.list)return [];
 const profile=combatAttackProfile(combatant);
 // Read CURRENT owned items if loaded; retain combat snapshot as fallback.
 const day=typeof campaignDayState!=='undefined'?Number(campaignDayState?.day_number)||null:null;
 return projection.list(profile,combatSpellRegistry(),day)
}
function combatSpellOptions(combatant){
 const spells=Array.isArray(combatant?.state?.attack_profile?.spells)?combatant.state.attack_profile.spells:[];
 const learned=spells.map(spell=>{
  const rule=combatLearnedSpellRule(spell);
  return rule?{...rule,...spell,rule_id:rule.id,
   image_path:rule.image_path||null,image_focus_x:rule.image_focus_x??80,image_focus_y:rule.image_focus_y??78,
   icon_path:rule.icon_path??null,icon_focus_x:rule.icon_focus_x??50,icon_focus_y:rule.icon_focus_y??50,icon_zoom:rule.icon_zoom??120,
   effect_image_path:rule.effect_image_path??null,effect_focus_x:rule.effect_focus_x??50,effect_focus_y:rule.effect_focus_y??50,effect_zoom:rule.effect_zoom??120,
   cutout_path:rule.cutout_path??null,cutout_x:rule.cutout_x??50,cutout_y:rule.cutout_y??90,cutout_scale:rule.cutout_scale??160,
   attack_magic:rule.attack_magic===true,
   damage_text:rule.damage_text||'',ritual:rule.ritual===true,kvick:rule.kvick===true,
   range_text:rule.range_text||'',duration_text:rule.duration_text||'',spell_source:'learned'}:null
 }).filter(spell=>spell?.name);
 const granted=(typeof combatItemSpellSources==='function'?combatItemSpellSources(combatant):[]).map(entry=>({
  ...entry.rule,rule_id:entry.rule.id,name:entry.name,
  fv:entry.cast_mode==='automatic'?100:entry.fv,
  spell_source:'item',item_spell:entry,
  attack_magic:entry.rule.attack_magic===true,
  damage_text:entry.rule.damage_text||'',ritual:entry.rule.ritual===true,
  kvick:entry.battery===true||entry.rule.kvick===true,range_text:entry.rule.range_text||'',
  duration_text:entry.rule.duration_text||''
 }));
 return [...learned,...granted]
}
function combatSpellRegistry(){
 if(typeof ruleSpells==='undefined')return [];
 const registry=Array.isArray(ruleSpells)?ruleSpells:[];
 return registry
}
function combatLearnedSpellRule(spell){
 return combatSpellRegistry().find(row=>(spell?.rule_id&&String(row.id)===String(spell.rule_id))||
  String(row.name||'').localeCompare(String(spell?.name||''),'sv',{sensitivity:'base'})===0)
}
// The turn row only needs the first usable spell, not the entire illustrated chooser.
function combatHasTurnMagic(actor){
 const spells=actor?.state?.attack_profile?.spells;
 return (Array.isArray(spells)&&spells.some(spell=>{
  const rule=combatLearnedSpellRule(spell);
  return rule&&(spell?.name??rule.name)
 }))||combatItemSpellSources(actor).some(item=>item.ready===true)
}
function combatSpellKey(spell){return String(spell?.item_spell?.key||spell?.rule_id||spell?.name||'spell')}
function combatSpellArtPath(path){
 const value=String(path||'');
 return /^(?:spell\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp|assets\/spells\/arcane-ivory\/[a-z0-9-]+\.(?:png|webp)|hermes\/spell\/[a-z0-9-]+\/[a-f0-9]{64}\.webp)$/.test(value)?value:'';
}
function combatSpellArtNumber(value,fallback,min=0,max=100){
 const n=Number(value??fallback);
 return Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):fallback
}
/* Battle visuals follow the live Expert spell master. Snapshot art is a
   fallback only when the master registry has not loaded yet. This lets an
   existing prepared spell reflect admin edits, including a removed image. */
function combatSpellMasterForAction(action){
 const data=action?.source_data||{};
 const registry=typeof ruleSpells!=='undefined'&&Array.isArray(ruleSpells)?ruleSpells:[];
 const id=String(data.spell_id||'');
 const key=String(data.spell_key||'');
 const name=String(data.spell_name||'');
 return registry.find(row=>id&&String(row.id)===id)||
  registry.find(row=>key&&(String(row.id)===key||String(row.spell_key)===key))||
  registry.find(row=>name&&String(row.name||'').localeCompare(name,'sv',{sensitivity:'base'})===0)||null;
}
function combatSpellArtworkForAction(action){
 const data=action?.source_data||{};
 const master=combatSpellMasterForAction(action);
 const sources=master?[
  [master.effect_image_path,master.effect_focus_x,master.effect_focus_y,master.effect_zoom],
  [master.icon_path,master.icon_focus_x,master.icon_focus_y,master.icon_zoom],
  [master.image_path,master.image_focus_x,master.image_focus_y,100]
 ]:[
  [data.spell_effect_image_path,data.spell_effect_focus_x,data.spell_effect_focus_y,data.spell_effect_zoom],
  [data.spell_icon_path,data.spell_icon_focus_x,data.spell_icon_focus_y,data.spell_icon_zoom],
  [data.spell_image_path,data.spell_image_focus_x,data.spell_image_focus_y,100]
 ];
 const selected=sources.find(entry=>combatSpellArtPath(entry[0]));
 return selected?{path:combatSpellArtPath(selected[0]),
  x:combatSpellArtNumber(selected[1],50),y:combatSpellArtNumber(selected[2],50),
  zoom:combatSpellArtNumber(selected[3],100,100,300)}:
  {path:'',x:50,y:50,zoom:100};
}
function combatSpellCutoutForAction(action){
 const data=action?.source_data||{};
 const master=combatSpellMasterForAction(action);
 // A loaded master is authoritative even when its cutout was DELETED.
 // spell_key on an action may be a rule UUID instead of master.spell_key.
 const path=combatSpellArtPath(master?master.cutout_path:data.spell_cutout_path);
 if(!path)return null;
 return {cutout:true,path,
  x:combatSpellArtNumber(master?master.cutout_x:data.spell_cutout_x,50),
  y:combatSpellArtNumber(master?master.cutout_y:data.spell_cutout_y,90),
  zoom:combatSpellArtNumber(master?master.cutout_scale:data.spell_cutout_scale,160,50,250)};
}

/* Keep a combat view already open on another device in sync with admin.
   Only the active spell's artwork fields are fetched, at most every 12 s.
   Never mutate immutable combat action / casting rule snapshots. */
let combatSpellArtSyncBusy=false,combatSpellArtSyncAt=0,combatSpellArtSyncId='';
async function combatSyncActiveSpellArtwork(force=false){
 if(!activeCombat||typeof dbJson!=='function'||
    typeof document!=='undefined'&&(document.hidden||
      document.getElementById('combatPage')?.classList.contains('hidden')))return;
 const actor=combatActiveActor();
 const action=actor?combatChosenAction(actor):null;
 if(!action||combatActionDefinition(action)?.key!=='spell_cast'||
    !action.source_data?.spell_prepared)return;
 const master=combatSpellMasterForAction(action);
 if(!master?.id)return;
 const id=String(master.id),now=Date.now();
 if(combatSpellArtSyncBusy||(!force&&combatSpellArtSyncId===id&&now-combatSpellArtSyncAt<12000))return;
 combatSpellArtSyncBusy=true;combatSpellArtSyncAt=now;combatSpellArtSyncId=id;
 try{
  const fields=['cutout_path','cutout_x','cutout_y','cutout_scale',
   'icon_path','icon_focus_x','icon_focus_y','icon_zoom',
   'effect_image_path','effect_focus_x','effect_focus_y','effect_zoom',
   'image_path','image_focus_x','image_focus_y'];
  const rows=await dbJson('rule_spells?id=eq.'+encodeURIComponent(id)+
   '&select=id,'+fields.join(',')+'&limit=1');
  const next=Array.isArray(rows)?rows[0]:null;
  const current=combatSpellMasterForAction(action);
  if(!next||String(current?.id||'')!==id)return;
  if(fields.some(field=>current[field]!==next[field])){
   for(const field of fields)current[field]=next[field];
   if(combatChosenAction(combatActiveActor())===action)renderCombat();
  }
 }catch(error){console.warn('Kunde inte synka besvärjelsebilder',error)}
 finally{combatSpellArtSyncBusy=false}
}
function combatSpellChooserHtml(combatant,action){
 const options=combatSpellOptions(combatant),selectedKey=String(action?.source_data?.spell_key||'');
 const chosen=options.find(spell=>combatSpellKey(spell)===selectedKey);
 const effect=chosen?.item_spell?.effect_grade||Math.max(1,Number(action?.source_data?.effect_grade)||1);
 if(!options.length)return '<div class="combat-spell-choice"><p class="combat-spell-empty">Rollfiguren har inga besvärjelser.</p></div>';
 // One compact alphabetic list for both learned spells and enchanted items.
 // Item spells have unique keys and their own EG/FV and remain distinguishable.
 const sorted=[...options].sort((a,b)=>
  String(a.name||'').localeCompare(String(b.name||''),'sv',{sensitivity:'base'})||
  combatSpellKey(a).localeCompare(combatSpellKey(b),'sv',{sensitivity:'base'}));
 const binding=chosen&&!chosen.item_spell?combatMagicBinding(chosen):null;
 const detail=chosen?.item_spell?
  'Föremål: '+escAttr(chosen.item_spell.item_name||'Magiskt föremål')+
   ' · FV '+escAttr(chosen.fv??'—')+
   ' · '+(chosen.item_spell.battery?'Lagrad EG ':'Fast EG ')+escAttr(effect)+
   ' ×'+escAttr(chosen.item_spell.effect_multiplier??1):
  chosen?'FV '+escAttr(chosen.fv??'—')+
   (chosen.range_text?' · '+escAttr(chosen.range_text):'')+
   (binding?.kind==='manual'?' · '+escAttr(binding.reason||'SL avgör effekten'):''):'';
 return '<div class="combat-spell-choice combat-spell-choice--compact">'+
  '<label class="combat-spell-picker"><span>Besvärjelse</span>'+
   '<span class="combat-spell-select-frame"><select aria-label="Välj besvärjelse" '+
    'onchange="selectCombatPreparedSpell(\''+escAttr(combatant.id)+'\',this.value)">'+
    '<option value=""'+(!chosen?' selected':'')+' disabled>Välj besvärjelse…</option>'+
    sorted.map(spell=>{
     const source=spell.item_spell;
     const unavailable=source&&(!source.ready||source.cast_mode==='automatic'||!Number.isFinite(Number(source.fv))||Number(source.fv)<1);
     const label=String(spell.name||'Besvärjelse')+
      (source?' · '+String(source.item_name||'Magiskt föremål')+' (föremål)':'');
     return '<option value="'+escAttr(combatSpellKey(spell))+'"'+
      (combatSpellKey(spell)===selectedKey?' selected':'')+
      (unavailable?' disabled':'')+'>'+escAttr(label)+'</option>'
    }).join('')+'</select><span class="combat-spell-chevron" aria-hidden="true">⌄</span></span></label>'+
  (chosen?'<div class="combat-spell-current-info" title="'+escAttr(detail)+'">'+detail+'</div>':'')+
  '<div class="combat-spell-effect"><span>Effektgrad</span>'+
   (chosen?.item_spell?
    '<b>'+effect+'</b>':
    '<button type="button" aria-label="Minska effektgrad" onclick="stepCombatSpellEffect(\''+combatant.id+'\',-1)"'+(!chosen?' disabled':'')+'>−</button><b>'+effect+'</b><button type="button" aria-label="Öka effektgrad" onclick="stepCombatSpellEffect(\''+combatant.id+'\',1)"'+(!chosen?' disabled':'')+'>+</button>')+
   '</div></div>'
}
async function combatMagicButton(event,combatantId){
 event?.stopPropagation?.();
 const combatant=combatants.find(row=>String(row.id)===String(combatantId));if(!combatCanUseActionMenu(combatant)||combatShieldReactionUsed(combatant))return;
 combatMovementPlan=null;
 const action=combatChosenAction(combatant),data=action?.source_data||{};
 if(combatActionDefinition(action)?.key==='spell_cast'&&action?.status==='planned'&&data.spell_prepared){
  const known=combatSpellOptions(combatant).some(spell=>combatSpellKey(spell)===String(data.spell_key)||
   (!data.item_magic&&spell.spell_source!=='item'&&
    String(spell.name).localeCompare(String(data.spell_name||''),'sv',{sensitivity:'base'})===0));
  if(!known){
   const cleared={...data,spell_prepared:false,casting_spell:false,spell_locked:false,spell_name:null,spell_key:null};
   await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{
    method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data:cleared,updated_at:new Date().toISOString()})
   });
   alert('Den förberedda besvärjelsen finns inte längre i registret. Välj en annan.');
   await loadActiveCombat(null,{preserveSelectedTarget:true});return
  }
  const summon=globalThis.aleaElementals?.duration(action);
  if(summon?.error){alert(summon.error);return}
  if(data.range_eg||data.duration_eg){
   const spell=combatSpellOptions(combatant).find(row=>combatSpellKey(row)===data.spell_key);
   if(!spell||!globalThis.aleaGrades.valid(data,data)){alert('Kontrollera fördelningen av effektgrader.');return}
   const check=combatMagicCastPreflight(combatant,spell,globalThis.aleaGrades.total(data));
   if(!check.valid){alert(check.errors.join(' · '));return}
  }
  if(data.casting_spell){
   if(globalThis.aleaCombatFeedback?.current)return;
   if(data.item_magic){
    const source=combatSpellOptions(combatant).find(spell=>spell.spell_source==='item'&&combatSpellKey(spell)===String(data.spell_key));
    if(!source?.item_spell?.ready){alert(source?.item_spell?.unavailable_reason||'Föremålet kan inte längre aktiveras.');return}
   }
   if((Number(activeCombat?.round_number)||1)<(Number(data.ready_round)||1)){alert('Besvärjelsen förbereds. Klar i SR '+data.ready_round+'.');return}
   const targetId=String(combatSelectedTargetId||''),statusSpell=combatSupportedStatusSpell(action);
   if(data.magic_binding?.code==='spell_oppna'){
     const progress=globalThis.aleaCombatFeedback?.begin(action);
     try{await combatCastOpening(combatant,action)}finally{progress?.finish()}
     return
    }
   if(data.magic_binding?.kind==='manual'||data.magic_binding?.kind==='heal'){
    const healing=data.magic_binding?.kind==='heal';
    const target=healing?combatHealingTarget(combatant,action,targetId):null;
    if(healing&&!target){combatActionMenuId=String(combatantId);combatActionMenuKind='magic';renderCombat();return}
    const progress=globalThis.aleaCombatFeedback?.begin(action);
    try{
     const claimed=await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&status=eq.planned&select=id',{
      method:'PATCH',headers:{'Prefer':'return=representation'},
      body:JSON.stringify({status:'resolving',updated_at:new Date().toISOString()})
     });
     if(!Array.isArray(claimed)||claimed.length!==1)throw new Error('Besvärjelsen hanteras redan. Ladda om striden.');
     action.status='resolving';await combatCastManualSpell(combatant,action,target)
    }catch(error){progress?.clear();console.error('Manuell besvärjelse kunde inte slutföras',error);alert('Besvärjelsen kunde inte slutföras: '+error.message);await loadActiveCombat(null,{preserveSelectedTarget:true})}
    finally{progress?.finish()}
    return
   }
   if(data.magic_binding?.kind==='area'){
    if(data.magic_binding?.cube&&!data.beskyddare_ritual_confirmed){combatActionMenuId=String(combatantId);combatActionMenuKind='magic';renderCombat();return}
    if(data.magic_binding.code==='area_stenvagg'){
     const problem=combatStonePlan(combatant,data).reason;
     if(problem){alert(problem);return}
    }
    if(!data.area_center){combatActionMenuId=String(combatantId);combatActionMenuKind='magic';renderCombat();return}
    const progress=globalThis.aleaCombatFeedback?.begin(action);
    try{
     const claimed=await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.planned&select=id',{
      method:'PATCH',headers:{'Prefer':'return=representation'},
      body:JSON.stringify({status:'resolving',updated_at:new Date().toISOString()})
     });
     if(!Array.isArray(claimed)||claimed.length!==1)throw new Error('Kastet hanteras redan.');
     action.status='resolving';await combatCastAreaSpell(combatant,action)
    }catch(error){progress?.clear();alert('Områdesbesvärjelsen kunde inte slutföras: '+error.message);await loadActiveCombat(null,{preserveSelectedTarget:true})}
    finally{progress?.finish()}
    return
   }
   if(statusSpell){
    const target=combatSpellEffectTargets(combatant,action).find(row=>String(row.id)===targetId);
    if(!target){combatActionMenuId=String(combatantId);combatActionMenuKind='magic';renderCombat();return}
    if(data.magic_binding?.attribute_spell&&!COMBAT_ATTRIBUTE_SPELL_ATTRIBUTES.includes(String(data.effect_attribute||''))){alert('Välj först grundegenskap.');combatActionMenuId=String(combatantId);combatActionMenuKind='magic';renderCombat();return}
    if(data.magic_binding?.requires_resistance&&(data.resistance_target_id!==targetId||!['resisted','affected'].includes(data.resistance_decision))){combatActionMenuId=String(combatantId);combatActionMenuKind='magic';renderCombat();return}
    const progress=globalThis.aleaCombatFeedback?.begin(action);
    try{
     const claimed=await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.planned&select=id',{method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({status:'resolving',updated_at:new Date().toISOString()})});
     if(!Array.isArray(claimed)||claimed.length!==1)throw new Error('Besvärjelsen är redan under behandling.');
     action.status='resolving';await combatCastStatusSpell(combatant,target,action)
    }catch(error){progress?.clear();alert('Besvärjelsen kunde inte slutföras: '+error.message);await loadActiveCombat(null,{preserveSelectedTarget:true})}
    finally{progress?.finish()}
    return
   }
   const targets=combatFireballTargets();
   if(targetId&&targets.has(targetId)){await rollCombatTestFireball(combatant.id,targetId);return}
   combatSelectedTargetId=null;renderCombat();return
  }
  const castRules=data.magic_casting||combatMagicCastingRules({name:data.spell_name},data.effect_grade);
  const currentRound=Number(activeCombat?.round_number)||1;
  const sourceData={...data,casting_spell:true,spell_locked:true,
   preparation_round:currentRound,ready_round:currentRound+(castRules.quick?0:1),
   test_fireball:data.magic_binding?.kind==='damage'};
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})});
  action.source_data=sourceData;combatCloseRowActionMenu();combatSelectedTargetId=null;renderCombat();return
 }
 if(!action||combatActionDefinition(action)?.key!=='spell_cast'||action.status!=='planned'){
  await chooseCombatPrimaryAction(combatantId,'spell_cast')
 }
 combatActionMenuId=String(combatantId);combatActionMenuKind='magic';combatSelectedTargetId=null;renderCombat()
}
async function chooseCombatPreparedSpell(combatantId,spellKey){
 const combatant=combatants.find(row=>String(row.id)===String(combatantId)),action=combatChosenAction(combatant);
 if(!combatant||!action||combatCannotAct(combatant)||action.status!=='planned'||action.source_data?.spell_locked||combatActionDefinition(action)?.key!=='spell_cast')return;
 const spell=combatSpellOptions(combatant).find(row=>combatSpellKey(row)===String(spellKey));if(!spell)return;
 const item=spell.item_spell||null;
 if(item&&(!item.ready||item.cast_mode==='automatic'||!(Number(item.fv)>0))){alert(item.unavailable_reason||'Föremålets besvärjelse är inte tillgänglig.');return}
 const grade=item?.effect_grade||Math.max(1,Number(action.source_data?.effect_grade)||1);
 if(item&&Number(item.effect_multiplier)>20&&
  (combatMagicBinding(spell).kind==='damage'||combatIsSummoningSpell(spell))){
  alert('Automatisk multiplikator kan högst vara 20 för skada och frammaning. Justera föremålets egenskap eller hantera effekten med SL.');return
 }
 const preflight=combatMagicCastPreflight(combatant,spell,grade);
 if(item&&item.psy_source!=='wearer'){
  preflight.errors=preflight.errors.filter(error=>error!=='Otillräcklig PSY');
  preflight.psy_cost=0;
  preflight.valid=preflight.errors.length===0
 }
 if(!preflight.valid){alert(preflight.errors.join(' · '));return}
 const sourceData={...(action.source_data||{}),range_eg:0,duration_eg:0,effect_duration_rounds:null,target_allocations:[],magic_rule:preflight.rule,magic_casting:preflight.casting,psy_cost:preflight.psy_cost,spell_key:combatSpellKey(spell),spell_id:spell.rule_id||null,spell_name:spell.name,spell_fv:Number(spell.fv)||0,spell_description:spell.description||'',
  // Art snapshots remain as a fallback; the live spell master controls UI.
  spell_icon_path:combatSpellArtPath(spell.icon_path!==undefined?spell.icon_path:spell.image_path)||null,
  spell_icon_focus_x:combatSpellArtNumber(spell.icon_focus_x??spell.image_focus_x,50),
  spell_icon_focus_y:combatSpellArtNumber(spell.icon_focus_y??spell.image_focus_y,50),
  spell_icon_zoom:combatSpellArtNumber(spell.icon_zoom,120,100,300),
  spell_effect_image_path:combatSpellArtPath(spell.effect_image_path!==undefined?spell.effect_image_path:spell.image_path)||null,
  spell_effect_focus_x:combatSpellArtNumber(spell.effect_focus_x??spell.image_focus_x,50),
  spell_effect_focus_y:combatSpellArtNumber(spell.effect_focus_y??spell.image_focus_y,50),
  spell_effect_zoom:combatSpellArtNumber(spell.effect_zoom,120,100,300),
  // Save the optional third image with the individual cast.
  spell_cutout_path:combatSpellArtPath(spell.cutout_path)||null,
  spell_cutout_x:combatSpellArtNumber(spell.cutout_x,50),
  spell_cutout_y:combatSpellArtNumber(spell.cutout_y,90),
  spell_cutout_scale:combatSpellArtNumber(spell.cutout_scale,160,50,250),
  // Old action readers still understand these legacy fields.
  spell_image_path:combatSpellArtPath(spell.effect_image_path!==undefined?spell.effect_image_path:spell.image_path)||null,
  spell_image_focus_x:combatSpellArtNumber(spell.effect_focus_x??spell.image_focus_x,50),
  spell_image_focus_y:combatSpellArtNumber(spell.effect_focus_y??spell.image_focus_y,50),
  damage_text:spell.damage_text||'',range_text:spell.range_text||'',duration_text:spell.duration_text||'',attack_magic:spell.attack_magic===true,combat_effect:preflight.rule,effect_grade:grade,item_magic:item?{group:item.group,item_id:item.item_id,power_id:item.power_id,psy_source:item.psy_source,effect_multiplier:item.effect_multiplier,recharge_rule:item.recharge_rule,item_name:item.item_name,battery:item.battery===true,battery_spell_id:item.battery_spell_id}:null,spell_prepared:true,casting_spell:false,test_fireball:false,magic_binding:combatMagicBinding(spell)};
 if(sourceData.magic_binding.code==='spell_oppna'){
  Object.assign(sourceData,{range_text:'Beröring',duration_text:'Omedelbar'});
  // Legacy scenes without adventure objects keep their manual resolution.
  if(!globalThis.aleaOpenSpell)sourceData.magic_binding={kind:'manual',supported:true};
 }
 if(sourceData.magic_binding.code==='area_stenvagg'){
  Object.assign(sourceData,{wall_axis:0,
   area_center:null,area_radius:0,effect_duration_rounds:null,range_text:'S/2 rutor',duration_text:'S/4 minuter'});
 }
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})});
 action.source_data=sourceData;renderCombat()
}
async function selectCombatPreparedSpell(combatantId,spellKey){
 try{await chooseCombatPreparedSpell(combatantId,spellKey)}
 catch(error){console.error('Kunde inte välja besvärjelse',error);alert('Kunde inte välja besvärjelse: '+(error?.message||error))}
 finally{renderCombat()}
}
let combatSpellEffectUpdating=false;
async function stepCombatSpellEffect(combatantId,delta,allocation=null){
 const combatant=combatants.find(row=>String(row.id)===String(combatantId)),action=combatChosenAction(combatant);
 if(!combatant||!action||action.status!=='planned'||!action.source_data?.spell_prepared||
  action.source_data?.item_magic||combatCannotAct(combatant)||!combatCanManage()||
  !combatIsActiveTurn(combatant)||combatSpellEffectUpdating)return;
 if(action.source_data?.item_magic)return;
 const previous=Math.max(1,Number(action.source_data.effect_grade)||1);
 if(allocation&&!globalThis.aleaGrades?.valid(action.source_data,allocation))return;
 const effect=allocation?.effect_grade??Math.max(1,previous+Number(delta||0));
 if(!allocation&&effect===previous)return;
 const range_eg=allocation?.range_eg??action.source_data.range_eg??0;
 const duration_eg=allocation?.duration_eg??action.source_data.duration_eg??0;
 const total=effect+range_eg+duration_eg;
 const spell=combatSpellOptions(combatant).find(row=>combatSpellKey(row)===String(action.source_data?.spell_key));
 if(!spell&&(allocation||range_eg||duration_eg))return;
 const check=spell?combatMagicCastPreflight(combatant,spell,total):null;
 if(check&&!check.valid){alert(check.errors.join(' · '));return}
 // EG is adjustable until the actual casting roll. This never moves the
 // already established ready_round; only the cost/CL and target allocations change.
 const sourceData={...action.source_data,effect_grade:effect,range_eg,duration_eg,
  magic_casting:spell?combatMagicCastingRules(spell,total):action.source_data?.magic_casting,
  psy_cost:check?.psy_cost??total,target_allocations:[]};
 if(range_eg<(action.source_data.range_eg??0)){
  Object.assign(sourceData,{area_center:null,resistance_target_id:null,resistance_decision:null});
 }
 combatSpellEffectUpdating=true;
 try{
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.planned',{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
  });
  action.source_data=sourceData;renderCombat();
 }catch(error){
  console.error('Kunde inte ändra effektgrad',error);
  alert('Effektgraden kunde inte sparas: '+(error?.message||error))
 }finally{combatSpellEffectUpdating=false}
}
function combatRowMagicMenuHtml(combatant){
 if(!combatant||String(combatActionMenuId||'')!==String(combatant.id)||combatActionMenuKind!=='magic')return '';
 const action=combatChosenAction(combatant);
 return '<section class="combat-row-action-menu combat-row-magic-menu" role="region" aria-label="Förbered besvärjelse" onclick="event.stopPropagation()">'+
  '<div class="combat-spell-panel-top"><h3>Förbered besvärjelse</h3><button type="button" aria-label="Stäng besvärjelseval" onclick="combatCloseMagicChooser()">✕</button></div>'+
  (action?.source_data?.casting_spell?combatMagicTargetChooserHtml(combatant,action):combatSpellChooserHtml(combatant,action))+'</section>'
}
function combatCloseMagicChooser(){
 combatCloseRowActionMenu();
 renderCombat();
}
function combatActionChooserHtml(combatant){
 if(!combatant)return '';
 const chosen=combatChosenAction(combatant),chosenDef=combatActionDefinition(chosen);
 if(combatCannotAct(combatant))return '<div class="combat-action-box waiting"><b>'+escAttr(combatIncapacitation(combatant)?.definition?.name||'Står över denna SR')+'</b><span>Handlingar spärrade'+(combatCannotMove(combatant)?' och förflyttning spärrad':' · förflyttning möjlig')+'. Avsluta turen för att fortsätta.</span></div>';
 if(!combatIsActiveTurn(combatant)){
  const active=combatants.find(row=>String(row.id)===String(activeCombat?.active_actor_id||''));
  return '<div class="combat-action-box waiting"><b>Inte den här kombatantens tur</b><span>Aktuell tur: '+escAttr(active?.name_snapshot||'—')+'</span></div>'
 }
 if(!combatCanManage()&&!globalThis.aleaPlayerTurns?.can(combatant)){
  return '<div class="combat-action-box waiting"><b>Aktuell tur</b><span>Inväntar handling.</span></div>'
 }
 if(combatMovementHasUsedMoreThanHalf(combatant)){
  return '<div class="combat-action-box waiting full-move"><b>Full förflyttning</b><span>Mer än halva förflyttningsförmågan är använd. Actionen är förbrukad och resten av turen avvaktas.</span></div>'
 }
 return '<div class="combat-action-box">'+
  '<div class="combat-action-head"><div><b>Välj action</b><span>En action denna SR</span></div>'+
   (chosenDef?'<strong>Vald: '+chosenDef.icon+' '+escAttr(chosenDef.label)+'</strong>':'<strong>Ingen vald</strong>')+
  '</div>'+
  '<div class="combat-action-grid">'+COMBAT_PRIMARY_ACTIONS.filter(def=>!def.automatic&&!def.reactive).map(def=>{
   const active=chosenDef?.key===def.key;
   return '<button type="button" class="combat-action-btn'+(active?' active':'')+'" onclick="chooseCombatPrimaryAction(\''+combatant.id+'\',\''+def.key+'\')">'+
    '<span>'+def.icon+'</span><b>'+escAttr(def.label)+'</b>'+
   '</button>'
  }).join('')+'</div>'+
  combatAttackWeaponChooserHtml(combatant,chosen,chosenDef)+
  '<div class="combat-action-note">Vald action begränsar återstående förflyttning till högst halva förflyttningsförmågan denna SR. Går du först mer än halva sträckan förbrukas actionen automatiskt.</div>'+
 '</div>'
}
function combatCanUseActionMenu(combatant){
 if(combatPendingAntimagic())return false;
 const pending=combatChosenAction(combatant);
 if(pending?.source_data?.casting_spell===true&&pending.status==='planned')return combatCanChoosePrimaryAction(combatant);
 return !!combatant&&combatCanChoosePrimaryAction(combatant)&&!combatMovementHasUsedMoreThanHalf(combatant)&&combatHasUnusedAction(combatant)
}
function combatCloseRowActionMenu(){
 combatActionMenuId=null;combatActionMenuKind=null
}
async function combatCancelPlannedAttack(combatant,action){
 if(!combatant||!action||action.status!=='planned')return;
 combatSelectedTargetId=null;
 combatCloseRowActionMenu();
 try{
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{
   method:'DELETE',headers:{'Prefer':'return=minimal'}
  });
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){
  console.error('Kunde inte avbryta attackläge',error);
  alert('Kunde inte avbryta attackläget: '+(error?.message||error))
 }
}
async function combatAttackButton(event,combatantId){
 event?.stopPropagation?.();
 const combatant=combatants.find(row=>String(row.id)===String(combatantId));
 if(!combatCanUseActionMenu(combatant))return;
 combatMovementPlan=null;
 combatCloseRowActionMenu();
 const chosen=combatChosenAction(combatant),chosenDef=combatActionDefinition(chosen);
 if(chosen&&combatRollingAttacks.has(chosen.id))return;
 if(chosenDef?.key==='attack'&&chosen?.status==='planned'){
  const selectedTargetId=String(combatSelectedTargetId||'');
  const validTargets=combatCurrentAttackTargets();
  const target=selectedTargetId&&validTargets.has(selectedTargetId)
   ?combatants.find(row=>String(row.id)===selectedTargetId)
   :null;
  if(!target){
   await combatCancelPlannedAttack(combatant,chosen);
   return
  }
  const mode=chosenDef.mode||chosen?.source_data?.mode||'auto';
  let weapon=combatActionWeapon(combatant,chosen,mode);
  let info=weapon?combatAttackTargetInfo(combatant,target,weapon,mode):null;
  if(!info){
   const valid=combatAttackWeaponOptions(combatant,mode).filter(item=>combatAttackTargetInfo(combatant,target,item,mode));
   if(valid.length!==1){renderCombat();return}
   weapon=valid[0];
   const sourceData={...(chosen.source_data||{}),weapon_key:combatWeaponKey(weapon),weapon_name:weapon.name||'Vapen',weapon_id:weapon.weapon_id||weapon.weaponTypeId||null};
   await dbJson('combat_actions?id=eq.'+encodeURIComponent(chosen.id),{
    method:'PATCH',headers:{'Prefer':'return=minimal'},
    body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
   });
   chosen.source_data=sourceData;
   info=combatAttackTargetInfo(combatant,target,weapon,mode)
  }
  if(info)await rollCombatAttack(combatant.id,target.id);
  return
 }
 combatSelectedTargetId=null;
 await chooseCombatPrimaryAction(combatantId,'attack')
}
function toggleCombatOtherActionsMenu(event,combatantId){
 event?.stopPropagation?.();
 const combatant=combatants.find(row=>String(row.id)===String(combatantId));
 if(!combatCanUseActionMenu(combatant)||combatShieldReactionUsed(combatant))return;
 combatMovementPlan=null;
 const open=String(combatActionMenuId||'')===String(combatantId)&&combatActionMenuKind==='other';
 combatActionMenuId=open?null:String(combatant.id);
 combatActionMenuKind=open?null:'other';
 combatSelectedTargetId=combatant.id;
 renderCombat()
}
function toggleCombatActionMenu(event,combatantId){
 return toggleCombatOtherActionsMenu(event,combatantId)
}
async function chooseCombatRowAction(event,combatantId,actionKey){
 event?.stopPropagation?.();
 combatCloseRowActionMenu();
 await chooseCombatPrimaryAction(combatantId,actionKey)
}
function combatRowAttackMenuHtml(combatant){
 if(!combatant||String(combatActionMenuId||'')!==String(combatant.id)||combatActionMenuKind!=='attack')return '';
 const chosen=combatChosenAction(combatant),chosenDef=combatActionDefinition(chosen);
 if(chosenDef?.key!=='attack')return '';
 return '<div class="combat-row-action-menu combat-row-attack-menu" role="menu" onclick="event.stopPropagation()">'+
  '<div class="combat-row-action-menu-title">Attack · välj vapen</div>'+
  combatAttackWeaponChooserHtml(combatant,chosen,chosenDef)+
 '</div>'
}
function combatRowActionMenuHtml(combatant){
 if(!combatant||String(combatActionMenuId||'')!==String(combatant.id)||combatActionMenuKind!=='other')return '';
 const chosen=combatChosenAction(combatant),chosenDef=combatActionDefinition(chosen);
 const options=COMBAT_PRIMARY_ACTIONS.filter(def=>!def.automatic&&!def.reactive&&def.key!=='attack'&&def.type!=='spell');
 return '<div class="combat-row-action-menu combat-row-other-menu" role="menu" onclick="event.stopPropagation()">'+
  '<div class="combat-row-action-menu-title">Andra actions</div>'+
  '<div class="combat-row-action-menu-grid">'+options.map(def=>{
   const active=chosenDef?.key===def.key;
   return '<button type="button" role="menuitem" class="combat-row-action-option'+(active?' active':'')+'" onclick="chooseCombatRowAction(event,\''+combatant.id+'\',\''+def.key+'\')">'+
    '<span>'+def.icon+'</span><b>'+escAttr(def.label)+'</b>'+
   '</button>'
  }).join('')+'</div>'+
 '</div>'
}
function combatTurnOrderIds(){
 const initiative=activeCombat?.initiative||{};
 const fromInitiative=Array.isArray(initiative.order)?initiative.order.map(String):[];
 const valid=new Set((combatants||[]).filter(row=>combatInitiativeEligible(row)&&
  row.state?.initiative_rank!=null).map(row=>String(row.id)));
 const ordered=fromInitiative.filter(id=>valid.has(id));
 // Only a newly cast elemental may join an already rolled initiative.
 if(globalThis.aleaElementals){
  const fresh=globalThis.aleaElementals.firstTurns(combatants.filter(combatInitiativeEligible),activeCombat.round_number);
  for(const row of fresh)if(!ordered.includes(String(row.id)))ordered.push(String(row.id));
 }
 if(initiative.status==='resolved'||fromInitiative.length)return ordered;
 return (combatants||[]).filter(combatInitiativeEligible)
  .slice().sort((a,b)=>(combatNumber(a.state?.initiative_rank,999)-combatNumber(b.state?.initiative_rank,999))||(Number(a.sort_order)||0)-(Number(b.sort_order)||0))
  .map(row=>String(row.id))
}
function combatCanEndTurn(combatant){
 if(globalThis.aleaCombatFeedback?.locked||combatMissPending(combatant))return false;
 if(globalThis.aleaPlayerTurns?.resolvingDefense?.())return false;
 return !!combatant&&(combatCanManage()||globalThis.aleaPlayerTurns?.can(combatant))&&combatIsActiveTurn(combatant)&&activeCombat?.status==='active'&&(!combatIsMovementPlanning(combatant)||combatCannotMove(combatant))&&!combatPendingParryOpportunity()&&!combatPendingAntimagic()
}
let combatRoundClosePrompt=false;
function combatRoundPending(){
 return !!window.aleaRoundTransition&&activeCombat?.status==='active'&&activeCombat.round_number>1&&
  activeCombat.phase==='initiative'&&activeCombat.initiative?.status==='pending'&&
  activeCombat.active_actor_id===null&&activeCombat.active_responder_id===null
}
function combatSaveRoundInitiative(transition,round){
 // Build on copies so an unconfirmed receipt cannot change local ranks.
 return transition.finish(round,combatants,combatBuildInitiative(combatants.map(row=>({...row})),
  new Map(),combatInitiativeColors(combatants.filter(combatInitiativeEligible))))
}
async function combatResumeInitiative(){
 if(!combatCanManage()||combatRoundClosePrompt||!combatRoundPending())return;
 const {id,round_number:round}=activeCombat;
 const previous=activeCombat;
 combatRoundClosePrompt=true;
 try{
  // After a disconnect a fresh board may already contain the winning roll.
  // Never reuse a retained board, replay turn_end or advance another round.
  await loadActiveCombat(id);
  if(activeCombat===previous)throw Error('Kunde inte hämta aktuellt initiativ.');
  if(activeCombat?.id!==id||activeCombat.round_number!==round||!combatRoundPending()||!combatCanManage())return;
  await combatSaveRoundInitiative(window.aleaRoundTransition,round);
  await loadActiveCombat(id);
 }catch(error){
  if(activeCombat?.id===id)await loadActiveCombat(id).catch(()=>{});
  if(combatRoundPending())alert('Kunde inte bekräfta initiativet. '+error.message);
 }finally{
  combatRoundClosePrompt=false;
  if(combatRoundPending())renderCombat();
 }
}
async function endCombatTurn(event,combatantId){
 event?.stopPropagation?.();
 const actor=combatActiveActor();
 if(!actor||String(actor.id)!==String(combatantId)||!combatCanEndTurn(actor))return;
 combatCloseRowActionMenu();combatMovementPlan=null;
 const order=combatTurnOrderIds();
 if(!order.length)return;
 const currentIndex=Math.max(0,order.indexOf(String(actor.id)));
 const nextIndex=currentIndex+1;
 const newRound=nextIndex>=order.length;
 const currentRound=Number(activeCombat.round_number)||1;
 const nextActorId=newRound?null:order[nextIndex];
 const round=currentRound+(newRound?1:0);
 const combatId=activeCombat.id;
 if(combatRoundClosePrompt)return;
 if(newRound && typeof window!=='undefined' && window.aleaAskEncounterEnemyOutcome && combatAllEnemiesDefeated(combatants)){
  combatRoundClosePrompt=true;
  let choice;
  try{choice=await window.aleaAskEncounterEnemyOutcome()}
  finally{combatRoundClosePrompt=false}
  if(activeCombat?.id!==combatId || Number(activeCombat.round_number)!==currentRound ||
    !combatCanEndTurn(combatActiveActor()) || combatActiveActor()?.id!==actor.id)return;
  if(choice==='finish'){await window.combatFinishAndRecover();return}
  if(choice!=='continue')return;
 }
 const closing=newRound&&!!globalThis.aleaElementals;
 if(closing)combatRoundClosePrompt=true;
 try{
  const undoSnapshot=await window.combatUndoBeforeActorAction?.();
  await combatTickAreaStay(actor,currentRound);
  await combatTickOngoingEffects(actor,currentRound);
  await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
   combat_id:combatId,campaign_id:centralCampaignId,round_number:currentRound,
   phase:'movement',actor_id:actor.id,target_id:null,event_type:'turn_end',
   message:actor.name_snapshot+' avslutar draget'+(newRound?' · SR '+currentRound+' avslutad':''),
   details:{next_actor_id:nextActorId,new_round:newRound,round_number:round},player_visible:true
  })});
  if(newRound){
   if(closing){
    if(globalThis.aleaAheadRoll){
     const depart=async()=>globalThis.aleaElementals.depart(currentRound);
     void depart().catch(error=>console.warn('Elementareffekt',error))
    }else await globalThis.aleaElementals.depart(currentRound);
    if(activeCombat?.id!==combatId||activeCombat.round_number!==currentRound||
       activeCombat.status!=='active'||activeCombat.active_actor_id!==actor.id)return;
   }
   const transition=window.aleaRoundTransition;
   const grouped=transition&&await transition.begin(activeCombat,actor.id);
   if(!grouped){
    await Promise.all((combatants||[]).filter(combatInitiativeEligible).map(row=>dbJson('combatants?id=eq.'+encodeURIComponent(row.id),{
     method:'PATCH',headers:{'Prefer':'return=minimal'},
     body:JSON.stringify({movement_remaining:combatMovementMaximum(row),updated_at:new Date().toISOString()})
    })));
    const pendingInitiative={formula:'SMI+1T10',status:'pending',rolled_at:null,order:[],results:[]};
    await dbJson('combat_instances?id=eq.'+encodeURIComponent(combatId),{
     method:'PATCH',headers:{'Prefer':'return=minimal'},
     body:JSON.stringify({
      active_actor_id:null,active_responder_id:null,round_number:round,phase:'initiative',
      initiative:pendingInitiative,updated_at:new Date().toISOString()
     })
    });
   }
   const gmStepBoard=window.aleaTempoFrame?await window.aleaReadRouteBoard?.(activeCombat,'initiative'):null;
   await loadActiveCombat(combatId,{gmStepBoard:gmStepBoard??null});
   if((grouped||window.aleaTempoFrame)&&(activeCombat?.id!==combatId||activeCombat.status!=='active'||
      activeCombat.round_number!==round||activeCombat.phase!=='initiative'||activeCombat.initiative?.status!=='pending'||
      activeCombat.active_actor_id!==null||activeCombat.active_responder_id!==null))
    throw Error('Ronden har ändrats. Kontrollera initiativet.');
   const advanced=grouped
    ?await combatSaveRoundInitiative(transition,round)
    :gmStepBoard&&undoSnapshot
    ?await combatRollAndApplyInitiative(combatId,{roundNumber:round,previousTurn:undoSnapshot})
    :await combatRollAndApplyInitiative(combatId,{roundNumber:round});
   await loadActiveCombat(combatId);
   if(advanced?.checkpoint)return;
   try{await window.combatUndoAfterTurnAdvanced?.(undoSnapshot)}catch(undoError){console.warn('Kunde inte uppdatera ångra-checkpoint efter turbyte',undoError)}
   return
  }
  await dbJson('combat_instances?id=eq.'+encodeURIComponent(combatId),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({active_actor_id:nextActorId,active_responder_id:null,round_number:round,phase:'movement',updated_at:new Date().toISOString()})
  });
  if(window.aleaGmBattle){
   const fresh=await window.aleaGmBattle.reload(combatId,{actor:nextActorId});
   if(fresh?.id!==combatId||fresh.round_number!==round||fresh.active_actor_id!==nextActorId)return;
  }else await loadActiveCombat(combatId);
  try{await window.combatUndoAfterTurnAdvanced?.(undoSnapshot)}catch(undoError){console.warn('Kunde inte uppdatera ångra-checkpoint efter turbyte',undoError)}
 }catch(error){
  // A lost receipt may mean the server already advanced. Reconcile once
  // without rolling again or replaying the previous turn.
  if(newRound&&window.aleaRoundTransition&&activeCombat?.id===combatId){
   try{await loadActiveCombat(combatId)}catch(readError){console.warn('Kunde inte läsa om ronden',readError)}
  }
  console.error('Kunde inte avsluta draget',error);
  alert('Kunde inte avsluta draget: '+(error?.message||error))
 }finally{
  if(closing){
   combatRoundClosePrompt=false;
   if(combatRoundPending())renderCombat();
  }
 }
}
async function loadActiveCombat(combatId=null,{preserveSelectedTarget=false,gmStepBoard=undefined}={}){
 // For the isolated DEV encounter only, read all GM relations together
 // before and after a decision. Never reuse the pre-decision snapshot.
 if(gmStepBoard===undefined&&window.aleaReadRouteBoard&&activeCombat?.status==='active'&&
    (!combatId||combatId===activeCombat.id)&&activeCombat.campaign_id===centralCampaignId&&combatCanManage()){
  const current=activeCombat;
  const board=await window.aleaReadRouteBoard(current);
  if(current===activeCombat&&board){gmStepBoard=board;combatId=current.id;}
 }
 globalThis.aleaPrometheus?.measurement?.note?.('refresh');
 const selectedTargetBeforeLoad=combatSelectedTargetId;
 const retain=(window.aleaReadEncounterBoard||(window.aleaDuelFrame&&window.aleaReadRouteBoard))&&
   combatId&&activeCombat?.id===combatId&&activeCombat.campaign_id===centralCampaignId;
 const previous=retain?{activeCombat,combatants,combatHexes,combatBattlefieldObjects,combatHexTriggers,combatActions,combatLogRows,combatActiveEffects,combatAreaEffects,combatSelectedTargetId,combatRuntimeMapUrl,combatRuntimeMapMeta,combatRuntimeMapError,combatIndicatorSnapshot}:null;
 const reset=()=>{activeCombat=null;combatants=[];combatHexes=[];combatBattlefieldObjects=[];combatHexTriggers=[];combatActions=[];combatLogRows=[];combatActiveEffects=[];combatAreaEffects=[];combatSelectedTargetId=null;combatRuntimeMapUrl='';combatRuntimeMapMeta=null;combatRuntimeMapError='';};
 // The embedded GM can keep painting the last authorised board while the
 // command state is empty. Never expose that picture to another command.
 let endRefresh;
 const releasePicture=()=>{
  if(typeof endRefresh==='function')try{endRefresh()}catch{}
  endRefresh=null;
 };
 if(!retain){
  if(centralCampaignId)try{endRefresh=globalThis.aleaPrometheus?.beginRefresh?.(combatId)}catch{}
  reset();
 }
 if(!centralCampaignId){renderCombat();return null}
 try{
  const instanceQuery=combatId
   ?'combat_instances?id=eq.'+encodeURIComponent(combatId)+'&campaign_id=eq.'+encodeURIComponent(centralCampaignId)+'&select=*&limit=1'
   :'combat_instances?campaign_id=eq.'+encodeURIComponent(centralCampaignId)+'&status=in.(setup,active,paused)&select=*&order=updated_at.desc&limit=1';
  const gmRead=gmStepBoard&&(window.aleaStepFrame||window.aleaGmBattle)&&combatCanManage()&&gmStepBoard.fight.id===combatId&&gmStepBoard.fight.campaign_id===centralCampaignId;
  const snapshot=gmRead?gmStepBoard:combatId&&await window.aleaReadEncounterBoard?.(combatId);
  let rows=snapshot?[snapshot.fight]:await dbJson(instanceQuery);
  // Completed battles remain archived and the GM can reopen their report.
  if(!combatId&&(!Array.isArray(rows)||!rows.length)&&combatCanManage()){
   rows=await dbJson('combat_instances?campaign_id=eq.'+encodeURIComponent(centralCampaignId)+'&status=eq.completed&select=*&order=updated_at.desc&limit=1');
  }
  const nextFight=rows?.[0]||null;
  if(nextFight?.settings?.place_undo_version&&combatCanManage()){
   const cached=activeCombat?.id===nextFight.id&&activeCombat.settings?.place_undo_version===nextFight.settings.place_undo_version;
   const undo=cached?activeCombat.settings:await dbJson('rpc/read_place_undo',{method:'POST',body:JSON.stringify({p_fight:nextFight.id})});
   for(const key of ['turn_undo_current','turn_undo_last'])if(undo&&key in undo)nextFight.settings[key]=undo[key];
  }
  activeCombat=nextFight;
  if(activeCombat){
   const activeSceneId=combatActiveSceneId();
   if(activeSceneId&&!combatSceneFromId(combatSelectedSceneId)&&combatSceneFromId(activeSceneId))combatSelectedSceneId=activeSceneId;
   let cid=encodeURIComponent(activeCombat.id),round=Number(activeCombat.round_number)||1;
   let data=await Promise.all([
    snapshot?snapshot.actors:dbJson('combatants?combat_id=eq.'+cid+'&select=*&order=sort_order.asc,name_snapshot.asc'),
    snapshot?snapshot.hexes:dbJson('combat_hexes?combat_id=eq.'+cid+'&select=*&order=r.asc,q.asc'),
    snapshot?snapshot.actions:dbJson('combat_actions?combat_id=eq.'+cid+'&and=(or(round_number.gte.'+Math.max(1,round-1)+',result->>cast_round.eq.'+round+',and(action_type.eq.parry,status.eq.resolved,result->shield_durability->>destroyed.eq.true),and(action_type.eq.spell,status.eq.planned,source_data->>casting_spell.eq.true)))&select=*&order=round_number.desc,sequence.asc,created_at.asc'),
    snapshot?snapshot.log:dbJson('combat_log?combat_id=eq.'+cid+'&or=(event_type.neq.gm_event_pending,details->>queue_status.eq.pending)&select=*&order=created_at.desc,id.desc&limit=60'),
    snapshot?snapshot.objects:dbJson('combat_battlefield_objects?combat_id=eq.'+cid+'&select=*&order=r.asc,q.asc').catch(error=>{console.warn('Kartobjektstabellen är inte tillgänglig ännu',error);return []}),
    snapshot?(gmRead?snapshot.triggers:[]):dbJson('combat_log?combat_id=eq.'+cid+'&event_type=eq.gm_hex_trigger&select=*&order=created_at.desc,id.desc').catch(error=>{console.warn('Hexutlösare kunde inte läsas in',error);return []}),
    snapshot?snapshot.indicators:combatReadIndicatorRows(cid).catch(error=>{console.warn('Stridens sparade status kunde inte läsas',error);return null})
   ]);
   // Publish actors and their confirmed actions together. Even a single
   // frame with an empty action list would invalidate an ongoing duel.
   combatants=Array.isArray(data[0])?data[0]:[];
   combatActions=Array.isArray(data[2])?data[2]:[];
   releasePicture();
   await combatLoadActorImageSources();
   await combatHydrateFigureIdentity();
   combatHexes=Array.isArray(data[1])?data[1]:[];
   combatBattlefieldObjects=Array.isArray(data[4])?data[4]:[];
   combatHexTriggers=Array.isArray(data[5])?data[5]:[];
   combatMagicCarouselRecordCasts();
   combatLogRows=(Array.isArray(data[3])?data[3]:[]).reverse();
   combatIndicatorSnapshot=data[6]&&['active','paused'].includes(activeCombat.status)
    ?combatObserveIndicatorRows(activeCombat,combatants,data[6],combatCanManage(),combatIndicatorSnapshot):null;
   if(snapshot){
    if(!combatEffectRegistry?.length)combatEffectRegistry=await dbJson('rule_effects?select=*&order=name.asc');
    combatActiveEffects=snapshot.effects;combatAreaEffects=snapshot.areas;
    if(gmRead)combatAmmoSpends=snapshot.ammo;
    else await combatLoadAmmoSpends();
   }else{
    await Promise.all([combatLoadEffects(),combatLoadAmmoSpends()]);
    if(activeCombat!==nextFight)return activeCombat;
   }
   await combatExpireElapsedEffects();
   // A live refresh can finish after the player selects (or clears) a spell
   // target. Keep the latest choice on this turn, subject to visibility.
   const sameTurn=retain&&previous.activeCombat.active_actor_id===activeCombat.active_actor_id&&
    previous.activeCombat.round_number===activeCombat.round_number;
   const selectedTarget=sameTurn?combatSelectedTargetId:selectedTargetBeforeLoad;
   const selectedTargetStillExists=selectedTarget==null||combatants.some(row=>String(row.id)===String(selectedTarget));
   if(combatGmPlacementId&&!combatants.some(row=>String(row.id)===String(combatGmPlacementId)&&!row.state?.summon_dismissed))combatGmPlacementId=null;
   combatSelectedTargetId=preserveSelectedTarget&&selectedTargetStillExists?selectedTarget:(activeCombat.active_actor_id||null);
   if(combatMovementPlan&&String(combatMovementPlan.combatantId)!==String(activeCombat.active_actor_id||''))combatMovementPlan=null;
   if(combatActionMenuId&&String(combatActionMenuId)!==String(activeCombat.active_actor_id||''))combatCloseRowActionMenu();
   await loadCombatRuntimeBackground()
   await window.aleaRoundGallery?.activate?.(activeCombat,combatActiveActor())
  }
 }catch(e){
  if(window.aleaReadEncounterBoard&&e.name==='AbortError')return activeCombat;
  console.error('Kunde inte läsa strid',e);
  if(previous&&centralCampaignId===previous.activeCombat.campaign_id&&
    (e instanceof TypeError||e.name==='TimeoutError'||[408,429].includes(e.status)||e.status>=500)){
   ({activeCombat,combatants,combatHexes,combatBattlefieldObjects,combatHexTriggers,combatActions,combatLogRows,combatActiveEffects,combatAreaEffects,combatSelectedTargetId,combatRuntimeMapUrl,combatRuntimeMapMeta,combatRuntimeMapError,combatIndicatorSnapshot}=previous);
   window.aleaRetryEncounter?.();
   return activeCombat;
  }
  reset();
 }finally{
  releasePicture();
 }
 if(!activeCombat){reset();combatIndicatorSnapshot=null;}
 // Each render path paints its controls after replacing the combat shell.
 renderCombat();
 combatUpdatePrometheus('confirmed');
 window.aleaEncounterRendered?.(Boolean(activeCombat));return activeCombat
}
// Spelarnas stridsvy följer SL:s Play/Reset utan att visa dolda, förberedda scener.
let combatPlayerSyncTimer=null,combatPlayerSyncBusy=false;
let combatPlayerRefreshPending=false;
async function combatPollPlayerView(force=false){
 if(force===true)combatPlayerRefreshPending=true;
 if(combatCanManage()||!supabaseSession?.user?.id||!centralCampaignId||
    document.hidden||$('combatPage')?.classList.contains('hidden')||combatPlayerSyncBusy)return;
 combatPlayerSyncBusy=true;
 globalThis.aleaPrometheus?.measurement?.note?.('poll');
 const reload=combatPlayerRefreshPending;combatPlayerRefreshPending=false;
 // A background probe for art or log changes cannot replace the roster.
 // If it needs a real board, switch to the exclusive path before reading.
 if(window.aleaRouteFrame)window.aleaRouteProbe=!reload;
 function loadBoard(...args){
  if(window.aleaRouteFrame)window.aleaRouteProbe=false;
  return loadActiveCombat(...args);
 }
 try{
  if(reload&&window.aleaReadEncounterBoard&&activeCombat?.id){
   await loadBoard(activeCombat.id,{preserveSelectedTarget:true});return;
  }
  if(!reload&&window.aleaEncounterHealthy?.())return;
  const cid=encodeURIComponent(centralCampaignId);
  const rows=await dbJson('combat_instances?campaign_id=eq.'+cid+
   '&status=in.(setup,active,paused)&select=id,updated_at,status&order=updated_at.desc&limit=1');
  const newest=rows?.[0]||null;
  if(reload||String(newest?.id||'')!==String(activeCombat?.id||'')||
     String(newest?.updated_at||'')!==String(activeCombat?.updated_at||'')||
     String(newest?.status||'')!==String(activeCombat?.status||'')){
   await loadBoard(newest?.id||null,{preserveSelectedTarget:true})
  }else if(newest?.status==='active'&&await window.aleaEmbeddedSummonArtChanged?.()){
   // Placement and pose publication can change without rewriting the encounter.
   await loadBoard(newest.id,{preserveSelectedTarget:true})
  }else if(newest?.status==='active'&&combatIndicatorSnapshot?.id===String(newest.id)){
   // Damage can commit without touching combat_instances.updated_at.
   const query=combatIndicatorLogQuery(encodeURIComponent(newest.id),0);
   // A concurrent earlier sequence ID may commit after the highest ID.
   // Compare a small ID-only tail rather than polling just the high watermark.
   const recent=await dbJson(query+'&select=id&order=id.desc&limit=64');
   if(Array.isArray(recent)&&recent.some(row=>{
    const id=combatIndicatorNumber(row?.id);
    return id!==null&&!combatIndicatorSnapshot?.seen.has(id)
   }))await loadBoard(newest.id,{preserveSelectedTarget:true})
  }
 }catch(error){console.warn('Kunde inte uppdatera spelarens stridsvy',error)}
 finally{if(window.aleaRouteFrame)window.aleaRouteProbe=false;combatPlayerSyncBusy=false;if(combatPlayerRefreshPending)void combatPollPlayerView()}
}
function combatStartPlayerSync(){
 combatStopPlayerSync();
 if(!combatCanManage())combatPlayerSyncTimer=setInterval(combatPollPlayerView,5000)
}
function combatStopPlayerSync(){
 combatPlayerRefreshPending=false;
 if(combatPlayerSyncTimer){clearInterval(combatPlayerSyncTimer);combatPlayerSyncTimer=null}
}
async function openCombat(){
 combatReturn=!$('mapPage').classList.contains('hidden')?'map':(!$('dicePage').classList.contains('hidden')?'dice':(!$('view').classList.contains('hidden')?'view':(!$('admin').classList.contains('hidden')?'admin':'home')));
 ['home','view','admin','mapPage','dicePage'].forEach(id=>$(id).classList.add('hidden'));
 $('combatPage').classList.remove('hidden');$('back').classList.add('hidden');$('editBtn').classList.add('hidden');$('cancelEditBtn').classList.add('hidden');
 $('combatBody').innerHTML='<div class="combat-empty">Laddar strid…</div>';
 await loadCombatSceneChoices();
 await window.aleaAnimations?.refresh?.(true);
 combatActorImageSources.clear(); // Recheck uploaded pictures when the battle reopens.
 await loadActiveCombat();
 combatStartPlayerSync()
}
function closeCombat(){
 combatStopPlayerSync();
 combatHideInitiativeLegend();
 combatClearDiceTag();
 combatFadeInitiativeDice();
 combatIndicatorSnapshot=null;
 combatantDetailCombatantId=null;
 $('combatPage').classList.add('hidden');
 if(combatReturn==='map'){$('mapPage').classList.remove('hidden')}
 else if(combatReturn==='dice'){$('dicePage').classList.remove('hidden')}
 else if(combatReturn==='view'&&current){$('view').classList.remove('hidden');$('back').classList.remove('hidden');$('editBtn').classList.remove('hidden')}
 else if(combatReturn==='admin'&&activeUser()?.admin){$('admin').classList.remove('hidden')}
 else{$('home').classList.remove('hidden');renderCards()}
}
// Only local presentation changes on the same DEV board can skip a rebuild.
// No command, hit test or authorisation decision uses this presentation record.
const combatLocalBoards=new WeakMap();
function combatBoardViewer(){
 return typeof supabaseSession!=='undefined'?supabaseSession?.user?.id:activeUser()?.id
}
function combatBoardRow(c){
 return [c,c.q,c.r,c.side,c.status,c.visible_to_players,c.current_kp,c.current_psy,c.movement_remaining,
  c.state,c.state?.in_reserve,c.state?.footprint?.shape,c.state?.footprint?.facing]
}
function combatRememberBoard(body,gm,road){
 if(!globalThis.aleaPrometheus||globalThis.ALEA_SUPABASE_CONFIG?.name!=='development')return;
 const panel=body.querySelector('#combatActionPanel'),svg=body.querySelector('.combat-map-svg');
 if(!panel||!svg)return;
 const actor=combatActiveActor();
 combatLocalBoards.set(panel,{panel,svg,body,gm,actor,fight:activeCombat,round:activeCombat.round_number,
  viewer:combatBoardViewer(),campaign:centralCampaignId,road,action:combatChosenAction(actor),rows:combatants,
  actions:combatActions,actionCount:combatActions?.length,roster:combatants.map(combatBoardRow),
  keepOrigin:Boolean(globalThis.aleaPlayerTurns?.keepOrigin||globalThis.aleaGmBattle?.keepOrigin)});
}
function combatLocalBoard(actor){
 if(!globalThis.aleaPrometheus||globalThis.ALEA_SUPABASE_CONFIG?.name!=='development'||
    activeCombat?.status!=='active'||activeCombat.phase!=='movement'||!actor||combatDiceBusy||
    combatMovementCommitting||combatantDetailCombatantId||combatActionMenuId||combatSceneSelectionIsPreview()||
    globalThis.aleaCombatFeedback?.locked||globalThis.aleaPlayerTurns?.deciding)return;
 const panel=$('combatActionPanel'),state=combatLocalBoards.get(panel);
 if(!state||!state.svg.isConnected||!state.body.contains(state.svg)||state.gm!==combatCanManage()||
    state.viewer!==combatBoardViewer()||state.campaign!==centralCampaignId||state.fight!==activeCombat||state.round!==activeCombat.round_number||
    state.actor!==actor||state.action!==combatChosenAction(actor)||state.rows!==combatants||
    state.actions!==combatActions||state.actionCount!==combatActions?.length||
    state.roster.length!==combatants.length||combatants.some((c,i)=>
     combatBoardRow(c).some((value,j)=>state.roster[i][j]!==value))||
    combatPendingParryOpportunity()||combatPendingAntimagic())return;
 return state
}
function combatPaintSelection(rows,svg){
 for(const row of rows)row.classList.toggle('selected',row.dataset.combatantId===combatSelectedTargetId);
 for(const token of svg.querySelectorAll('.combat-token-group[data-token-id]')){
  const selected=token.dataset.tokenId===combatSelectedTargetId;
  // Encounter artwork under data-face is independent of targeting.
  for(const node of token.querySelectorAll('[data-icarus] > .combat-token,[data-icarus] > .combat-miniature'))
   node.classList.toggle('selected',selected);
  for(const hex of token.querySelectorAll('.combat-footprint-hex'))
   hex.setAttribute('stroke-width',selected||token.classList.contains('active-turn')?'3':'1.8');
 }
}
function combatPaintTarget(actor,id,pickerOnly=false){
 const state=combatLocalBoard(actor);
 if(!state||combatMovementPlan||!state.panel.querySelector('.combat-mini-attack.planning .combat-confirm-attack')||
    state.body.querySelector('.combat-row-action-menu'))return false;
 const {panel,svg,body}=state;
 const stage=globalThis.aleaPrometheus.measurement?.stage,start=stage&&performance.now();
 const rows=body.querySelectorAll('.combat-participant-list .combatant-card[data-combatant-id]');
 const html=combatWithTargetSnapshot(()=>{
  const targets=combatCurrentAttackTargets();
  // Doors, weapon choices and effects can change while the picker is open.
  // Refresh all range indicators if the eligible set has changed.
  if(!rows.length||Array.from(rows).some(row=>row.classList.contains('attack-target')!==targets.has(row.dataset.combatantId)))return;
  if(!pickerOnly)combatSelectedTargetId=id&&String(id)!==String(actor.id)&&targets.has(String(id))&&
   String(combatSelectedTargetId||'')!==String(id)?id:null;
  return combatAttackPanelHtml()
 });
 if(!html)return false;
 panel.innerHTML=html;
 body.querySelector('#combatArtViewer')?.selectView?.('camera');
 combatPaintSelection(rows,svg);
 globalThis.aleaPlayerTurns?.paint?.();
 void window.aleaHitFigures?.hydrate?.(panel);
 if(stage)stage('target',start);
 return true
}
function selectCombatTarget(id){
 if(globalThis.aleaCombatFeedback?.locked||(typeof combatMissPending==='function'&&combatMissPending(combatActiveActor())))return;
 if(combatActionMenuId&&String(combatActionMenuId)!==String(id||''))combatActionMenuId=null;
 const actor=combatActiveActor(),action=combatChosenAction(actor),def=combatActionDefinition(action);
 if(def?.type==='attack'&&action?.status==='planned'&&combatPaintTarget(actor,id))return;
 if(actor&&(def?.type==='attack'||action?.source_data?.test_fireball===true||
  (action?.source_data?.casting_spell===true&&['damage','status','heal'].includes(action.source_data?.magic_binding?.kind)))&&action?.status==='planned'){
  if(id&&String(id)===String(actor.id)&&(def?.type==='attack'||action?.source_data?.test_fireball===true||
   (action?.source_data?.casting_spell===true&&action.source_data.magic_binding?.kind==='damage'))){
   combatSelectedTargetId=null;
   renderCombat();
   return
  }
  if(id){
   const targets=combatCurrentAttackTargets();
   if(!targets.has(String(id))){
    combatSelectedTargetId=null;
    renderCombat();
    return
   }
   if(action?.source_data?.casting_spell===true)combatMobileMagicTargetPickerOpen=false;
   if(String(combatSelectedTargetId||'')===String(id)){
    combatSelectedTargetId=null;
    renderCombat();
    return
   }
  }
 }
 combatSelectedTargetId=id||null;renderCombat()
}
function combatTokenInitials(name){let a=String(name||'?').trim().split(/\s+/).filter(Boolean);return(a.length>1?(a[0][0]+a[a.length-1][0]):a[0]?.slice(0,2)||'?').toUpperCase()}
function combatPlayerMiniatureKind(combatant){
 if(combatant?.source_type!=='character')return null;
 const explicit=String(combatant?.state?.miniature_kind||'').toLowerCase();
 if(['warrior','wizard','duck'].includes(explicit))return explicit;
 const name=String(combatant?.name_snapshot||'').toLowerCase();
 if(name.includes('astrid'))return 'warrior';
 if(name.includes('lyra'))return 'wizard';
 if(name.includes('evalin'))return 'duck';
 return null
}
function combatMiniatureDefs(){
 return '<defs>'+
  '<linearGradient id="miniMetal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0f2f3"/><stop offset=".45" stop-color="#8e989e"/><stop offset="1" stop-color="#444d52"/></linearGradient>'+
  '<linearGradient id="miniBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#315c8e"/><stop offset="1" stop-color="#142e50"/></linearGradient>'+
  '<linearGradient id="miniGreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#557c43"/><stop offset="1" stop-color="#223a25"/></linearGradient>'+
  '<linearGradient id="miniLeather" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9d6d3e"/><stop offset="1" stop-color="#4f301f"/></linearGradient>'+
  '<radialGradient id="miniMagic"><stop offset="0" stop-color="#d8fbff"/><stop offset=".35" stop-color="#59d9ff"/><stop offset="1" stop-color="#2775d8" stop-opacity=".15"/></radialGradient>'+
  '<filter id="miniDrop" x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="0" dy="3" stdDeviation="2.2" flood-color="#000" flood-opacity=".55"/></filter>'+
  '<linearGradient id="portraitHexFrame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d7b56f"/><stop offset=".22" stop-color="#7b633d"/><stop offset=".58" stop-color="#30271d"/><stop offset="1" stop-color="#0f0d0a"/></linearGradient>'+
  '<linearGradient id="portraitHexGreen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dff8d"/><stop offset=".42" stop-color="#1fd04a"/><stop offset="1" stop-color="#087926"/></linearGradient>'+
  '<filter id="portraitHexShadow" x="-60%" y="-60%" width="220%" height="240%"><feDropShadow dx="0" dy="4" stdDeviation="2.4" flood-color="#000" flood-opacity=".72"/></filter>'+
 '</defs>'
}
function combatMiniatureWarrior(){
 return '<g class="mini-figure mini-warrior" filter="url(#miniDrop)">'+
  '<path d="M-10 5 L-8 -13 L-2 -17 L0 6 Z" fill="#5b3928"/><path d="M10 5 L8 -13 L2 -17 L0 6 Z" fill="#5b3928"/>'+
  '<path d="M-12 -12 L-9 -31 Q0 -38 9 -31 L12 -12 L7 -2 L-7 -2 Z" fill="url(#miniMetal)" stroke="#d9b25b" stroke-width="1.5"/>'+
  '<path d="M-9 -29 Q0 -35 9 -29 L7 -19 L-7 -19 Z" fill="#6e3030" opacity=".75"/>'+
  '<circle cx="0" cy="-39" r="7" fill="#e7b18c" stroke="#5b3427" stroke-width="1.5"/>'+
  '<path d="M-7 -42 Q0 -51 8 -42 Q3 -45 -1 -43 Q-4 -38 -8 -36 Z" fill="#8a3f27"/>'+
  '<path d="M-11 -28 L-23 -20" stroke="url(#miniMetal)" stroke-width="6" stroke-linecap="round"/>'+
  '<path d="M-23 -20 L-34 -34" stroke="#d8dfe2" stroke-width="3.2" stroke-linecap="round"/><path d="M-29 -29 L-35 -26" stroke="#d1a247" stroke-width="2"/>'+
  '<path d="M11 -28 L23 -23" stroke="url(#miniMetal)" stroke-width="6" stroke-linecap="round"/>'+
  '<path d="M20 -32 Q31 -29 30 -13 Q22 -8 16 -17 Z" fill="#68727a" stroke="#d0a84f" stroke-width="2"/><path d="M21 -25 L28 -20 M25 -29 L22 -14" stroke="#d0a84f" stroke-width="1.5"/>'+
 '</g>'
}
function combatMiniatureWizard(){
 return '<g class="mini-figure mini-wizard" filter="url(#miniDrop)">'+
  '<path d="M0 -3 L-17 -6 L-11 -31 Q0 -38 11 -31 L17 -6 Z" fill="url(#miniBlue)" stroke="#c7a45b" stroke-width="1.4"/>'+
  '<path d="M-7 -33 Q0 -45 7 -33 L4 -27 L-4 -27 Z" fill="#152b4c" stroke="#c7a45b" stroke-width="1.3"/>'+
  '<circle cx="0" cy="-36" r="5.5" fill="#e5b38e"/>'+
  '<path d="M-4 -38 Q0 -44 6 -37" stroke="#d7d1c8" stroke-width="3" fill="none"/>'+
  '<path d="M-9 -27 L-23 -17" stroke="#e7d7bf" stroke-width="5" stroke-linecap="round"/>'+
  '<path d="M-23 -44 L-23 -7" stroke="#6a4525" stroke-width="3.2" stroke-linecap="round"/><circle cx="-23" cy="-47" r="5" fill="url(#miniMagic)" stroke="#81e4ff" stroke-width="1.5"/>'+
  '<path d="M10 -26 Q20 -23 24 -31" stroke="#e7d7bf" stroke-width="5" fill="none" stroke-linecap="round"/>'+
  '<circle cx="27" cy="-34" r="7" fill="url(#miniMagic)"/><path d="M20 -34 Q27 -43 34 -34 Q27 -25 20 -34 Z" fill="none" stroke="#8de7ff" stroke-width="1.4" opacity=".9"/>'+
 '</g>'
}
function combatMiniatureDuck(){
 return '<g class="mini-figure mini-duck" filter="url(#miniDrop)">'+
  '<path d="M-12 -2 Q-12 -24 -6 -30 Q0 -35 8 -28 Q13 -17 11 -2 Z" fill="url(#miniGreen)" stroke="#263c25" stroke-width="1.4"/>'+
  '<circle cx="0" cy="-36" r="8" fill="#f3efe1" stroke="#b9aa91" stroke-width="1.1"/>'+
  '<path d="M6 -37 L18 -33 L6 -29 Z" fill="#e99b25" stroke="#9c5f16" stroke-width="1"/>'+
  '<circle cx="-2" cy="-38" r="1.7" fill="#2b211b"/>'+
  '<path d="M-7 -42 Q0 -50 9 -42 L11 -37 Q0 -40 -8 -36 Z" fill="#315b35" stroke="#213a25" stroke-width="1.2"/><path d="M4 -48 L12 -54" stroke="#b04d28" stroke-width="2.5" stroke-linecap="round"/>'+
  '<path d="M-7 -25 L-20 -18" stroke="#f3efe1" stroke-width="5" stroke-linecap="round"/><path d="M-20 -18 L-30 -29" stroke="#d9d9d6" stroke-width="2.8" stroke-linecap="round"/>'+
  '<path d="M7 -24 L18 -15" stroke="#f3efe1" stroke-width="5" stroke-linecap="round"/>'+
  '<path d="M-5 0 L-9 8 M5 0 L9 8" stroke="#d98522" stroke-width="5" stroke-linecap="round"/><path d="M-13 9 L-5 9 M5 9 L13 9" stroke="#e99b25" stroke-width="4" stroke-linecap="round"/>'+
 '</g>'
}
function combatPlayerPortraitSource(combatant){
 if(combatant?.source_type!=='character'||typeof chars==='undefined')return null;
 const source=(chars||[]).find(c=>String(c?._dbId||c?.id||'')===String(combatant.source_id||''));
 if(!source)return null;
 let portrait='';
 try{portrait=typeof getPortraitSrc==='function'?getPortraitSrc(source):(source.portrait||'')}catch(_error){portrait=source.portrait||''}
 return portrait?{source,url:String(portrait)}:null
}
function combatPortraitHexPoints(size){
 return combatHexPoints(0,0,size)
}
function combatPlayerMiniatureSvg(combatant,cell,g,stateClasses=''){
 if(!combatant)return '';
 // Explicit hex icons outrank regular portraits; otherwise reuse the portrait.
 const visual=combatMiniatureVisual(combatant);
 const portraitUrl=visual.url;
 const fallbackClass=visual.type==='portrait'&&combatant.source_type==='npc'?' portrait-fallback':'';
 const scale=Math.max(.55,g.size/42);
 if(!portraitUrl){
  if(combatant.source_type!=='character')return '';
  const kind=combatPlayerMiniatureKind(combatant);if(!kind)return '';
  const figure=kind==='warrior'?combatMiniatureWarrior():kind==='wizard'?combatMiniatureWizard():combatMiniatureDuck();
  return '<g class="combat-miniature '+kind+stateClasses+'" transform="translate('+cell.x+' '+cell.y+') scale('+scale.toFixed(3)+')">'+
   '<ellipse class="combat-mini-shadow" cx="0" cy="9" rx="23" ry="8"/>'+
   '<ellipse class="combat-mini-base" cx="0" cy="7" rx="21" ry="7"/>'+
   '<ellipse class="combat-mini-base-ring" cx="0" cy="7" rx="21" ry="7"/>'+
   figure+
   '<rect class="combat-mini-hit" x="-31" y="-64" width="62" height="78" rx="8"/>'+
  '</g>'
 }
 const safeId=String(combatant.id||combatant.source_id||'combatant').replace(/[^a-zA-Z0-9_-]/g,'_');
 const sideClass=combatant.source_type==='npc'?' npc-mini':combatant.source_type==='monster'?' enemy-mini':' player-mini';
 const clipId='combatPortraitClip_'+safeId;
 const outer=combatPortraitHexPoints(34),inner=combatPortraitHexPoints(28.7);
 const depthOffset=2.5;
 return '<g class="combat-miniature combat-portrait-hex'+sideClass+fallbackClass+stateClasses+'" transform="translate('+cell.x+' '+cell.y+') scale('+scale.toFixed(3)+')">'+
  '<defs><clipPath id="'+clipId+'"><polygon points="'+inner+'"/></clipPath></defs>'+
  '<g class="combat-portrait-visual" transform="translate(0 -'+depthOffset+')">'+
   '<polygon class="combat-portrait-depth" points="'+outer+'" transform="translate(0 5)"/>'+
   '<polygon class="combat-portrait-frame-back" points="'+outer+'"/>'+
   '<polygon class="combat-portrait-green-ring" points="'+outer+'"/>'+
   '<polygon class="combat-portrait-inner-frame" points="'+combatPortraitHexPoints(30.7)+'"/>'+
   '<image class="combat-portrait-image" href="'+escAttr(portraitUrl)+'" x="-31" y="-31" width="62" height="62" preserveAspectRatio="xMidYMid slice" clip-path="url(#'+clipId+')"/>'+
   '<polygon class="combat-portrait-image-edge" points="'+inner+'"/>'+
   '<polyline class="combat-portrait-bevel-light" points="-29.4,-17 0,-34 29.4,-17"/>'+
   '<polyline class="combat-portrait-bevel-dark" points="29.4,17 0,34 -29.4,17"/>'+
  '</g>'+
  '<rect class="combat-mini-hit" x="-35" y="-39" width="70" height="80" rx="8"/>'+
 '</g>'
}
function combatHexNeighbors(q,r){
 return [[q+1,r],[q-1,r],[q,r+1],[q,r-1],[q+1,r-1],[q-1,r+1]]
}
function combatSelectedCombatant(){
 return combatants.find(row=>String(row.id)===String(combatSelectedTargetId))||null
}
function combatActiveActor(){
 return combatants.find(row=>combatIsOnBattlefield(row)&&String(row.id)===String(activeCombat?.active_actor_id||''))||null
}
function combatMovementPlanningActor(){
 const actor=combatActiveActor();
 return actor&&String(combatMovementPlan?.combatantId||'')===String(actor.id)?actor:null
}
function combatIsMovementPlanning(combatant){
 return !!combatant&&String(combatMovementPlan?.combatantId||'')===String(combatant.id)
}
function combatCanPlanMovement(combatant){
 if(globalThis.aleaCombatFeedback?.locked||combatMissPending(combatant))return false;
 if(globalThis.aleaPlayerTurns?.resolvingDefense?.())return false;
 return !!combatant&&(combatCanManage()||globalThis.aleaPlayerTurns?.can(combatant))&&combatIsActiveTurn(combatant)&&
  activeCombat?.status==='active'&&activeCombat?.phase==='movement'&&!combatCannotMove(combatant)&&combatMovementBudget(combatant)>0&&
  combatMovementAllowance(combatant)>0
}
function combatMovementOccupied(combatant,q,r,facing=combatFootprintFacing(combatant)){
 const proposal={...combatant,q,r,state:{...(combatant?.state||{}),footprint:{shape:combatFootprintShape(combatant),facing}}};
 return combatants.some(row=>row.status!=='removed'&&String(row.id)!==String(combatant?.id||'')&&combatFootprintOverlaps(proposal,row))
}
function combatJordvag(actor){
 return !!actor&&combatActiveEffects.some(e=>e.combatant_id===actor.id&&combatEffectIsActive(e)&&
  combatEffectDefinition(e)?.active&&combatEffectDefinition(e).code==='spell_jordvag')
}
function combatJordvagRemaining(actor){
 const travel=actor?.state?.jordvag;
 return travel?.round===activeCombat?.round_number?Math.max(0,3-travel.used):3
}
function combatAirCorridor(cell){
 // A positive declaration covers just this terrain layer. Unknown notes,
 // overlapping objects, walls, masks and blocking spell areas stay solid.
 return !cell.air_obstructed&&!cell.object&&['air-floor','air-roof'].includes(cell.notes)
}
function combatFootprintCanStand(actor,q,r,facing=combatFootprintFacing(actor),terrain=null,transit=false){
 if(!actor)return false;
 terrain=terrain||new Map(combatRuntimeHexCells().map(cell=>[cell.key,cell]));
 const footprint=terrain.placement||combatFootprintCells(actor,q,r,facing);
 // A wall between occupied cells can leave every individual centre passable.
 // Only the GM has the complete edge geometry. Player travel uses authorised edges.
 const ground=globalThis.aleaAdventureCombatTerrain;
 if(actor.state?.summon_template_key==='eldsalamander_frammanad'&&ground&&combatCanManage()){
  if(ground.unavailable)return false;
  for(const a of footprint)for(const b of footprint){
   const dx=b.q-a.q,dy=b.r-a.r;
   if((dx>0||(!dx&&dy>0))&&Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dx+dy))===1&&
      !ground.step(a.q,a.r,b.q,b.r))return false;
  }
 }
 return footprint.length>0&&footprint.every(cell=>{
  const found=terrain.get(combatFootprintKey(cell));
  return found&&!found.adventure_movement_blocked&&!combatTerrainIsWall(found)&&(found.movement_mode!=='blocked'||(transit&&combatAirCorridor(found)))
 })&&!(terrain.occupied?footprint.some(c=>terrain.occupied.has(combatFootprintKey(c))):combatMovementOccupied(actor,q,r,facing))
}
// The desktop board keeps the token at the starting hex until the move is
// confirmed. Only the guide, destination and action text need to change.
function combatPaintRoad(actor,reachable,byCoord){
 const state=combatLocalBoard(actor);
 if(!state?.keepOrigin||!(globalThis.aleaPlayerTurns?.keepOrigin||globalThis.aleaGmBattle?.keepOrigin)||
    globalThis.aleaPlayerTurns?.shortRoutes||reachable.routes||!state.panel.querySelector('.combat-movement-panel'))return false;
 const {body,svg,panel}=state;
 const button=body.querySelector('.combat-row-move.active');
 if(!button||button.disabled)return false;
 const {q,r,cost}=combatMovementPlan;
 const path=cost?combatMovementHexPath(actor,q,r,reachable)?.path:[];
 if(!path)return false;
 const stage=globalThis.aleaPrometheus.measurement?.stage,start=stage&&performance.now();
 const layer=svg.querySelector('[data-movement-road]');
 if(!layer||state.road?.size!==reachable.size)return false;
 // Re-evaluate the exact costs, including intervening terrain changes.
 for(const [key,cost] of reachable)if(state.road.get(key)!==cost)return false;
 const nodes=[],points=[];
 for(const step of path){
  const node=svg.querySelector('.combat-hex[data-q="'+step.q+'"][data-r="'+step.r+'"]:not(.combat-movement-hit)');
  if(!node)return false;
  nodes.push(node);
 }
 for(const step of [actor,...path]){
  const cell=byCoord.get(combatFootprintKey(step));
  if(!cell)return false;
  points.push(cell.x+','+cell.y);
 }
 for(const old of svg.querySelectorAll('.yellow-brick-road,.move-preview'))old.classList.remove('yellow-brick-road','move-preview');
 let line=layer.querySelector('.yellow-brick-road-line');
 if(!cost)line?.remove();
 else{
  for(const hex of nodes){
   hex.classList.add('yellow-brick-road');
   if(+hex.dataset.q===q&&+hex.dataset.r===r)hex.classList.add('move-preview');
  }
  if(!line){
   line=document.createElementNS('http://www.w3.org/2000/svg','polyline');
   line.setAttribute('class','yellow-brick-road-line');line.setAttribute('fill','none');
   line.setAttribute('pointer-events','none');line.setAttribute('aria-hidden','true');
   layer.append(line);
  }
  line.setAttribute('points',points.join(' '));
 }
 const title=cost?'Lås förflyttning':'Avbryt förflyttning';
 button.title=title+button.title.slice(button.title.split(' · ')[0].length);
 button.setAttribute('aria-label',button.title);
 panel.innerHTML=combatMovementPanelHtml();
 globalThis.aleaPlayerTurns?.paint?.();
 if(stage)stage('road',start);
 return true
}
function combatSetMovementPreview(q,r,{render=true}={}){
 const actor=combatMovementPlanningActor();if(!actor)return false;
 q=Number(q);r=Number(r);
 const cells=combatRuntimeHexCells();
 const key=q+','+r,reachable=combatReachableHexes(actor,cells),cost=reachable.get(key);
 if(cost==null)return false;
 const byCoord=new Map();
 for(const cell of cells)byCoord.set(cell.key,cell);
 if(!reachable.routes&&!combatFootprintCanStand(actor,q,r,undefined,byCoord))return false;
 combatMovementPlan={...combatMovementPlan,q,r,cost:Number(cost)||0,overflight:combatFlightCapabilities(actor,true).ignore_terrain};
 if(globalThis.aleaPlayerTurns?.shortRoutes){
  const parent=reachable.predecessors.get(key);
  const start=actor.q+','+actor.r;
  const [x,y]=(parent||'').split(',').map(Number);
  combatMovementPlan.shortPath=parent===start?[{q,r}]:reachable.predecessors.get(parent)===start?[{q:x,r:y},{q,r}]:null;
 }
 if(render&&!combatPaintRoad(actor,reachable,byCoord))renderCombat();
 return true
}
function previewCombatMovementToHex(event,q,r){
 event?.stopPropagation?.();
 if(Date.now()<combatMapSuppressClickUntil)return false;
 const actor=combatMovementPlanningActor();if(!actor)return false;
 // Clicking a destination rebuilds the SVG; track mouse clicks independently
 // because some browsers no longer dispatch dblclick to the replaced polygon.
 const now=Date.now(),last=combatMovementLastClick;
 const mouseClick=combatMapLastPointerType==='mouse'&&Number(event?.detail)>0;
 const isDouble=mouseClick&&last?.actorId===String(actor.id)&&
  last.q===Number(q)&&last.r===Number(r)&&now>=last.when&&now-last.when<=500;
 if(!combatSetMovementPreview(q,r,{render:!isDouble})){combatMovementLastClick=null;return false}
 combatMovementLastClick=mouseClick&&!isDouble
  ?{actorId:String(actor.id),q:Number(q),r:Number(r),when:now}:null;
 return isDouble?commitCombatMovementPlan():true
}
function combatMovementButton(event,combatantId){
 event?.stopPropagation?.();
 combatMovementLastClick=null;
 combatActionMenuId=null;
 const actor=combatActiveActor();
 if(!actor||String(actor.id)!==String(combatantId)||!combatCanPlanMovement(actor))return;
 if(!combatIsMovementPlanning(actor)){
  globalThis.aleaPlayerTurns?.discardDraft?.();
  combatMovementPlan={
   combatantId:String(actor.id),
   startQ:Number(actor.q)||0,startR:Number(actor.r)||0,
   q:Number(actor.q)||0,r:Number(actor.r)||0,cost:0
  };
  combatSelectedTargetId=actor.id;
  globalThis.aleaPrepareMovement?.(actor);
  renderCombat();
  return
 }
 if((Number(combatMovementPlan.cost)||0)<=0){
  combatMovementPlan=null;
  renderCombat();
  return
 }
 return commitCombatMovementPlan()
}
function combatSvgPoint(event,svg){
 const projection=svg?.prometheusProjection;
 if(projection)return projection.point(event.clientX,event.clientY);
 if(!svg?.createSVGPoint)return null;
 const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;
 const matrix=svg.getScreenCTM();if(!matrix)return null;
 return point.matrixTransform(matrix.inverse())
}
function combatNearestRuntimeCell(point){
 if(!point)return null;
 let best=null,bestDistance=Infinity;
 for(const cell of combatRuntimeHexCells()){
  const dx=cell.x-point.x,dy=cell.y-point.y,d=dx*dx+dy*dy;
  if(d<bestDistance){best=cell;bestDistance=d}
 }
 return best
}
function combatMovementDragStart(event,combatantId){
 combatMovementLastClick=null;
 const actor=combatMovementPlanningActor();
 if(!actor||String(actor.id)!==String(combatantId))return;
 event.stopPropagation();event.preventDefault();
 const token=event.currentTarget,svg=token?.ownerSVGElement,point=combatSvgPoint(event,svg);
 if(!svg||!point)return;
 combatMovementDrag={
  pointerId:event.pointerId,combatantId:String(actor.id),token,svg,
  startPoint:point,moved:false
 };
 try{token.setPointerCapture?.(event.pointerId)}catch(_error){}
}
function combatMovementDragMove(event){
 const drag=combatMovementDrag;
 if(!drag||drag.pointerId!==event.pointerId)return;
 event.preventDefault();
 const point=combatSvgPoint(event,drag.svg);if(!point)return;
 const dx=point.x-drag.startPoint.x,dy=point.y-drag.startPoint.y;
 if(Math.abs(dx)+Math.abs(dy)>3)drag.moved=true;
 drag.token?.setAttribute('transform','translate('+dx+' '+dy+')')
}
function combatMovementDragEnd(event){
 const drag=combatMovementDrag;
 if(!drag||drag.pointerId!==event.pointerId)return;
 event.preventDefault();event.stopPropagation();
 const point=combatSvgPoint(event,drag.svg);
 try{drag.token?.releasePointerCapture?.(event.pointerId)}catch(_error){}
 drag.token?.removeAttribute('transform');
 combatMovementDrag=null;
 if(!drag.moved)return;
 combatMovementSuppressClickUntil=Date.now()+350;
 const cell=combatNearestRuntimeCell(point);
 if(cell)combatSetMovementPreview(cell.q,cell.r)
}
function combatTokenClick(event,combatantId){
 if(Date.now()<combatMovementSuppressClickUntil||Date.now()<combatMapSuppressClickUntil){event?.stopPropagation?.();return}
 const at=performance.now();
 selectCombatTarget(combatantId)
 if(combatSelectedTargetId===combatantId)globalThis.aleaPrometheus?.focusChanged?.(combatantId,at);
}
function combatMovementHasUsedMoreThanHalf(combatant){
 return combatMovementSpent(combatant)>combatHalfMoveLimit(combatant)
}
function combatAttackSpentHalfMove(action){
 return action?.action_type==='attack'&&action.status==='resolved'&&action.result?.moved_before_attack===true
}
function combatMovementAllowance(combatant){
 if(!combatant)return 0;
 const action=combatChosenAction(combatant);
 if(combatAttackSpentHalfMove(action))return 0;
 const remaining=combatMovementBudget(combatant);
 if(combatMovementHasUsedMoreThanHalf(combatant))return remaining;
 if(!action)return remaining;
 const def=combatActionDefinition(action);
 if(def?.key==='move_full')return remaining;
 const halfLeft=Math.max(0,combatHalfMoveLimit(combatant)-combatMovementSpent(combatant));
 return Math.min(remaining,halfLeft)
}
function combatAxialDistance(a,b){
 const aq=Number(a?.q)||0,ar=Number(a?.r)||0,bq=Number(b?.q)||0,br=Number(b?.r)||0;
 const dq=aq-bq,dr=ar-br;
 return (Math.abs(dq)+Math.abs(dr)+Math.abs(dq+dr))/2
}
function combatCubeRound(x,y,z){
 let rx=Math.round(x),ry=Math.round(y),rz=Math.round(z);
 const dx=Math.abs(rx-x),dy=Math.abs(ry-y),dz=Math.abs(rz-z);
 if(dx>dy&&dx>dz)rx=-ry-rz;
 else if(dy>dz)ry=-rx-rz;
 else rz=-rx-ry;
 return{q:rx,r:rz}
}
function combatHexLine(a,b){
 const aq=Number(a?.q)||0,ar=Number(a?.r)||0,bq=Number(b?.q)||0,br=Number(b?.r)||0;
 const ax=aq,az=ar,ay=-ax-az,bx=bq,bz=br,by=-bx-bz;
 const n=Math.max(0,combatAxialDistance(a,b)),out=[];
 if(!n)return[{q:aq,r:ar}];
 for(let i=0;i<=n;i++){
  const t=i/n;
  out.push(combatCubeRound(ax+(bx-ax)*t,ay+(by-ay)*t,az+(bz-az)*t))
 }
 return out
}
// Preserve ÖRN's melee and vision semantics. A movement-only effect never
// grants those capabilities, even while sharing the flight presentation.
function combatFlightCapabilities(combatant,movement=false){
 const state={flying:combatant?.flying===true,ignore_terrain:combatant?.flying===true,ignore_obscuring_intermediate:combatant?.flying===true};
 if(!combatant)return state;
 for(const effect of combatActiveEffects){
  if(String(effect.combatant_id)!==String(combatant.id)||!combatEffectIsActive(effect))continue;
  const def=combatEffectDefinition(effect);
  if(!def?.active)continue;
  if(movement&&def.modifiers?.type==='air_passage'){
   state.flying=true;state.ignore_terrain=true;continue
  }
  if(def.modifiers?.type!=='flight')continue;
  state.flying=true;
  state.ignore_terrain ||= def.modifiers.ignore_terrain===true;
  state.ignore_obscuring_intermediate ||= def.modifiers.ignore_obscuring_intermediate===true
 }
 return state
}
function combatIsFlying(combatant){return combatFlightCapabilities(combatant).flying}
function combatTerrainIsWall(cell){
 if(cell?.stone)return true;
 // Explicit wall markers are stronger than either terrain or sight mode.
 return /(?:^|[\s,;|])(?:wall|vägg|mur)(?:$|[\s,;|])/i.test(String(cell?.notes||''))
}
function combatIgnoresSightObstacle(actor,cell){
 if(!actor||!cell)return false;
 // Height permits seeing beyond obscuring terrain, never through a tagged wall.
 if(combatFlightCapabilities(actor).ignore_obscuring_intermediate)return true;
 return combatActiveEffects.some(effect=>{
  if(String(effect.combatant_id)!==String(actor.id)||!combatEffectIsActive(effect))return false;
  const def=combatEffectDefinition(effect),m=def?.modifiers||{};
  if(!def?.active||m.type!=='vision')return false;
  if(m.ignore_obscuring_intermediate===true)return true;
  const tags=String(cell.notes||'').toLowerCase();
  return (m.see_through_darkness===true&&/(?:mörker|darkness)/.test(tags))||
   (m.see_through_fog===true&&/(?:dimma|fog|mist)/.test(tags))
 })
}
// Cards, the action panel and the map read the same targets during a single
// synchronous HTML build. Discard both the targets and their terrain before
// touching the DOM. Commands and nested renders always start a fresh read.
let combatTargetSnapshot=null;
function combatWithTargetSnapshot(read,snapshot={}){
 const previous=combatTargetSnapshot;
 combatTargetSnapshot=snapshot;
 try{return read()}
 finally{combatTargetSnapshot=previous}
}
function combatHasLineOfSight(actor,target){
 if(!actor||!target)return false;
 if(actor.id!==target.id&&(actor.state?.jordvag?.inside||target.state?.jordvag?.inside))return false;
 let terrain=combatTargetSnapshot?.terrain;
 const flight=combatFlightCapabilities(actor);
 return combatFootprintCells(actor).some(a=>combatFootprintCells(target).some(b=>{
  if(globalThis.aleaOpenSpell?.obscures(a,b,combatRuntimeGeometry()))return false;
  const line=combatHexLine(a,b);
  if(line.length<=2)return true;
  if(!terrain){
   const cells=combatRuntimeHexCells();
   terrain={cells,byCoord:new Map(cells.map(cell=>[cell.key,cell]))};
   if(combatTargetSnapshot)combatTargetSnapshot.terrain=terrain;
  }
  for(let i=1;i<line.length-1;i++){
   const cell=terrain.byCoord.get(line[i].q+','+line[i].r);
   if(combatTerrainIsWall(cell))return false;
   if(cell?.sight_mode==='blocked'&&!flight.ignore_terrain)return false;
   if(cell?.sight_mode==='obscuring'&&!combatIgnoresSightObstacle(actor,cell))return false
  }
  return true
 }))
}
function combatAttackProfile(combatant){
 const stored=combatant?.state?.attack_profile&&typeof combatant.state.attack_profile==='object'?combatant.state.attack_profile:{};
 // For NPCs and monsters this combat instance's snapshot, not the source register, is authoritative.
 if(['npc','monster'].includes(combatant?.source_type)&&combatant?.state?.attack_profile){
  const npcProfile=typeof combatNpcNormalizeProfile==='function'?combatNpcNormalizeProfile(stored):stored;
  return {...npcProfile,weapons:Array.isArray(npcProfile.weapons)?npcProfile.weapons:[],shields:npcProfile.shields||[],
   armor:npcProfile.armor||[],projectiles:npcProfile.projectiles||[],
   sty:combatNumber(combatEffectiveAttribute(combatant,'STY'),combatNumber(stored.sty,10)),
   sto:combatNumber(combatEffectiveAttribute(combatant,'STO'),combatNumber(stored.sto,10)),
   smi:combatNumber(combatEffectiveAttribute(combatant,'SMI'),combatNumber(stored.smi,10))}
 }
 let src=null;
 if(combatant?.source_type==='character'&&typeof chars!=='undefined')src=(chars||[]).find(c=>String(c._dbId||c.id)===String(combatant.source_id));
 else if(combatant?.source_type==='npc'&&typeof campaignNpcs!=='undefined')src=(campaignNpcs||[]).find(c=>String(c.id)===String(combatant.source_id));
 else if(combatant?.source_type==='monster'&&typeof campaignMonsters!=='undefined')src=(campaignMonsters||[]).find(c=>String(c.id)===String(combatant.source_id));
 if(!src)return{
  weapons:Array.isArray(stored.weapons)?stored.weapons:[],
  currentEquipment:stored.currentEquipment||null,
  swordSlot:stored.swordSlot||globalThis.aleaArmRoles?.resolve(stored),
  shields:Array.isArray(stored.shields)?stored.shields:[],
  armor:Array.isArray(stored.armor)?stored.armor:[],equipment:Array.isArray(stored.equipment)?stored.equipment:[],projectiles:Array.isArray(stored.projectiles)?stored.projectiles:[],
  damage_bonus:stored.damage_bonus??null,
  sty:combatNumber(stored.sty,combatNumber(combatant?.state?.sty,10)),
  sto:combatNumber(stored.sto,combatNumber(combatant?.state?.sto,10)),
  smi:combatNumber(stored.smi,combatNumber(combatant?.state?.smi,10))
 };
 const data=src.data&&typeof src.data==='object'?src.data:src;
 const base=data.base&&typeof data.base==='object'?data.base:{};
 const derived=data.derived&&typeof data.derived==='object'?data.derived:{};
 const attrs=src.attributes&&typeof src.attributes==='object'?src.attributes:{};
 const sty=combatNumber(base.Styrka?.v??base.STY,combatNumber(attrs.STY,combatNumber(stored.sty,combatNumber(combatant?.state?.sty,10))));
 const sto=combatNumber(base.Storlek?.v??base.STO,combatNumber(attrs.STO,combatNumber(stored.sto,combatNumber(combatant?.state?.sto,10))));
 const smi=combatNumber(base.Smidighet?.v??base.SMI,combatNumber(attrs.SMI,combatNumber(stored.smi,combatNumber(combatant?.state?.smi,10))));
 const shields=Array.isArray(data.shields)?data.shields:
  Array.isArray(src.shield)?src.shield:(src.shield&&typeof src.shield==='object'?[src.shield]:(Array.isArray(stored.shields)?stored.shields:[]));
 const armor=Array.isArray(data.armor)?data.armor:
  Array.isArray(src.armor)?src.armor:(src.armor&&typeof src.armor==='object'?[src.armor]:(Array.isArray(stored.armor)?stored.armor:[]));
 return{
  ...stored,
  weapons:Array.isArray(data.weapons)?data.weapons:(Array.isArray(src.weapons)?src.weapons:(Array.isArray(stored.weapons)?stored.weapons:[])),
  currentEquipment:data.currentEquipment||stored.currentEquipment||null,
  ...(combatant.source_type==='character'&&globalThis.aleaArmRoles?{
   swordSlot:globalThis.aleaArmRoles.explicit(data)||stored.swordSlot||globalThis.aleaArmRoles.resolve({...stored,...data})
  }:{}),
  shields,armor,equipment:Array.isArray(data.equipment)?data.equipment:(Array.isArray(stored.equipment)?stored.equipment:[]),projectiles:Array.isArray(data.projectiles)?data.projectiles:(Array.isArray(stored.projectiles)?stored.projectiles:[]),
  damage_bonus:derived.Skadebonus??derived.skadebonus??stored.damage_bonus??null,
  sty:combatNumber(combatEffectiveAttribute(combatant,'STY'),sty),
  sto:combatNumber(combatEffectiveAttribute(combatant,'STO'),sto),
  smi:combatNumber(combatEffectiveAttribute(combatant,'SMI'),smi)
 }
}
function combatWeaponCategory(weapon){
 if(weapon?._unarmed)return 'melee';
 return String(weapon?.weaponCategory||weapon?.category||'melee').toLowerCase()
}
function combatAvailableWeapons(combatant,mode='auto'){
 const profile=combatAttackProfile(combatant),weapons=Array.isArray(profile.weapons)?profile.weapons:[];
 let available=weapons;
 if(profile.currentEquipment){
  const refs=[profile.currentEquipment.leftHand,profile.currentEquipment.rightHand].filter(ref=>ref?.kind==='weapon'&&ref.itemId);
  const ids=new Set(refs.map(ref=>String(ref.itemId)));
  available=weapons.filter(weapon=>ids.has(String(weapon.equipId||weapon.id)))
 }
 const disabled=new Set([
  ...(Array.isArray(combatant?.state?.broken_weapon_keys)?combatant.state.broken_weapon_keys:[]),
  ...(Array.isArray(combatant?.state?.dropped_weapon_keys)?combatant.state.dropped_weapon_keys:[])
 ].map(String));
 if(disabled.size)available=available.filter(weapon=>!disabled.has(combatWeaponKey(weapon)));
 // A thrown object cannot be wielded again after leaving the hand.
 available=available.filter(weapon=>combatWeaponCategory(weapon)!=='thrown'||
  !combatWeaponProjectileKey(weapon)||combatAmmoStock(combatant,combatWeaponProjectileKey(weapon))>0);
 if(mode==='auto')return available;
 if(mode==='melee')return available.filter(weapon=>combatWeaponCategory(weapon)==='melee');
 return available.filter(weapon=>['projectile','thrown'].includes(combatWeaponCategory(weapon)))
}
function combatWeaponKey(weapon){
 return String(weapon?.equipId||weapon?.weapon_id||weapon?.weaponTypeId||weapon?.id||weapon?.name||'')
}

/* v0.35.13 — authoritative projectile types and per-shot server-side stock updates. */
let combatAmmoSpends=[],combatAmmoLastSummary=null;
function combatWeaponProjectileKey(weapon){
 if(!weapon||weapon._unarmed)return '';
 const rule=typeof ruleWeaponForItem==='function'?ruleWeaponForItem(weapon):null;
 return String(rule?.projectile_key||weapon.projectileKey||weapon.projectile_key||'');
}
function combatAmmoStock(combatant,key){
 if(!key)return null;
 const profile=combatAttackProfile(combatant);
 const stocks=Array.isArray(profile.projectiles)?profile.projectiles:[];
 return stocks.reduce((sum,p)=>{
  const kind=p.projectileKey||p.projectile_key||(typeof projectileKeyFromName==='function'?projectileKeyFromName(p.name):'');
  return sum+(kind===key?Math.max(0,Math.floor(Number(p.count)||0)):0)
 },0)
}
function combatAmmoHint(combatant,weapon){
 const key=combatWeaponProjectileKey(weapon);if(!key)return '';
 const name=(typeof ruleProjectileFromKey==='function'?ruleProjectileFromKey(key)?.name:null)||key;
 return name+' '+combatAmmoStock(combatant,key)+' kvar';
}
async function combatReloadAmmoCharacter(combatant){
 if(combatant?.source_type!=='character')return;
 const row=(await dbJson('characters?id=eq.'+encodeURIComponent(combatant.source_id)+'&select=id,data&limit=1'))?.[0];
 if(!row)return;
 const local=(typeof chars!=='undefined'?chars:[]).find(c=>String(c._dbId||c.id)===String(row.id));
 if(local){
  local.projectiles=Array.isArray(row.data?.projectiles)?row.data.projectiles:[];
  if(typeof centralCharacterSnapshots!=='undefined'&&centralCharacterSnapshots?.set&&typeof characterSyncFingerprint==='function')
   centralCharacterSnapshots.set(row.id,characterSyncFingerprint(local))
 }
 const state={...(combatant.state||{})},profile={...(state.attack_profile||{})};
 profile.projectiles=Array.isArray(row.data?.projectiles)?row.data.projectiles:[];
 combatant.state={...state,attack_profile:profile}
}
async function combatLoadAmmoSpends(){
 if(!activeCombat||!combatCanManage()){combatAmmoSpends=[];return}
 const fight=activeCombat;
 try{
  const rows=await dbJson('combat_ammunition_spends?combat_id=eq.'+encodeURIComponent(fight.id)+'&select=*&order=created_at.asc');
  if(fight===activeCombat&&combatCanManage())combatAmmoSpends=rows||[]
 }
 catch(error){if(fight===activeCombat)combatAmmoSpends=[];console.warn('Kunde inte läsa projektilförbrukning',error)}
}
function combatAmmoSummaryHtml(){
 if(!activeCombat||!combatCanManage())return '';
 const ended=activeCombat.status==='completed';
 const spent=combatAmmoSpends.length,recovered=combatAmmoSpends.filter(e=>e.recovered).length;
 const groups=new Map();
 combatAmmoSpends.forEach(entry=>{
  const type=entry.projectile_key,actor=combatants.find(c=>String(c.id)===String(entry.combatant_id));
  const key=entry.combatant_id+'|'+type,old=groups.get(key)||{name:actor?.name_snapshot||'Kombatant',type,used:0,recovered:0};
  old.used++;if(entry.recovered)old.recovered++;groups.set(key,old)
 });
 const names=key=>(typeof ruleProjectileFromKey==='function'?ruleProjectileFromKey(key)?.name:null)||key;
 return '<details class="combat-ammo-admin" '+(ended?'open':'')+'><summary>🏹 Projektiler · '+spent+' avfyrade'+(ended?' · '+recovered+' återvunna':'')+'</summary>'+
  '<div class="combat-ammo-results">'+
   (groups.size?[...groups.values()].map(g=>'<div><b>'+escAttr(g.name)+'</b> · '+escAttr(names(g.type))+
    ' · avfyrade '+g.used+(ended?' · hela '+g.recovered+' · förlorade '+(g.used-g.recovered):'')+'</div>').join(''):'Inga projektiler har förbrukats i denna strid.')+
  '</div>'+
  (!ended?'<div class="combat-ammo-finish">'+
   '<label><input id="combatAmmoRecoverAllowed" type="checkbox"> Berättelsen tillåter att projektiler samlas upp</label>'+
   '<label>Chans (%) <input id="combatAmmoRecoverChance" type="number" min="80" max="90" value="85"></label>'+
   '<small>Avsluta striden med stoppknappen vid SL-kontrollerna bredvid Play och Reset.</small>'+
   '<small>SL avgör om uppsamling går att göra. Varje använd projektil prövas en gång (85 % som standard). Inget avdrag görs vid omladdning.</small></div>':
   '<p>Striden avslutad. Totalt '+spent+' avfyrade, '+recovered+' återvunna, '+(spent-recovered)+' förlorade.</p>')+
 '</details>'
}
function combatAllEnemiesDefeated(fighters){
 const enemies=fighters.filter(row=>row.side==='enemies'&&row.status!=='removed'&&!row.state?.in_reserve);
 return enemies.length>0&&enemies.every(row=>['dead','defeated','unconscious'].includes(row.status)||
  (row.current_kp!=null&&Number(row.current_kp)<=0));
}
async function combatAskEnemyOutcome(confirm=askConfirm){
 const finish=document.createElement('button');
 finish.type='button';finish.className='btn';finish.textContent='Avsluta striden';
 let selected=false;
 finish.onclick=()=>{selected=true;closeAppConfirm(false)};
 $('appConfirmOk').before(finish);
 try{
  const next=await confirm('Alla fiender är nedkämpade',
   'Avsluta striden eller fortsätt med en ny rond.','Fortsätt striden');
  return next?'continue':selected?'finish':null;
 }finally{finish.remove()}
}
async function combatAskFinishReason(body,suggested,confirm=askConfirm){
 const label=document.createElement('label');
 label.textContent='Hur slutade striden? ';
 const select=document.createElement('select');
 for(const [key,text] of [['enemies_defeated','Fienderna nedkämpade'],['party_fled','Äventyrarna flyr'],['interrupted','Striden avbruten av annat skäl']]){
  const option=document.createElement('option');
  option.value=key;option.textContent=text;select.append(option);
 }
 select.value=suggested;
 label.append(select);
 $('appConfirmText').after(label);
 try{return await confirm('Avsluta striden',body,'■ Avsluta strid')?select.value:null}
 finally{label.remove()}
}
async function combatFinishAndRecover(){
 if(!combatCanManage()||!activeCombat||!['active','paused'].includes(activeCombat.status)||combatStopBusy)return;
 const allow=$('combatAmmoRecoverAllowed')?.checked===true;
 const percent=Number($('combatAmmoRecoverChance')?.value||85);
 if(allow&&(!Number.isInteger(percent)||percent<80||percent>90))return alert('Ange 80–90 % återhämtningschans.');
 const spent=combatAmmoSpends.length;
 const recoveryHint=spent
  ?(allow?'Projektiler kan återvinnas med '+percent+' % chans per skott.':'Ingen uppsamling är vald – '+spent+' avfyrade projektiler förloras. Du kan ändra detta under Projektiler i SL-kontrollen före avslut.')
  :'Inga förbrukade projektiler finns registrerade.';
 const prompt='Striden stoppas och en sparad sammanfattning skapas. '+recoveryHint+
  ' Striden kan inte återupptas efter avslut.';
 const suggested=combatAllEnemiesDefeated(combatants)?'enemies_defeated':'interrupted';
 const combatId=activeCombat.id;
 // A busy button must never require a redraw of the active 3D scene.
 // Refresh it on cancellation too: a live update may have disabled it
 // while the confirmation dialog was open.
 const updateControls=()=>{
  try{renderCombatGmControls()}
  catch(error){console.warn('Kunde inte uppdatera SL-kontrollerna vid avslut',error)}
 };
 combatStopBusy=true;
 let finished=false;
 try{
  const reason=await (window.aleaAskEncounterFinishReason||combatAskFinishReason)(prompt,suggested);
  if(!reason||activeCombat?.id!==combatId||!['active','paused'].includes(activeCombat.status))return;
  updateControls();
  const result=await submitGroupEnding('rpc/combat_finish_and_recover_with_reason',{method:'POST',body:JSON.stringify({
   p_combat_id:combatId,p_allow_recovery:allow,p_percent:allow?percent:85,p_reason:reason})});
  finished=true;
  window.aleaGroupEndings?.refresh();
  combatAmmoLastSummary=result;
  // The committed final board and refreshed character ammunition are
  // independent reads. The report still reads its full, unfiltered history.
  const finalFight=activeCombat;
  const finalBoard=window.aleaTempoFrame?window.aleaReadRouteBoard?.(finalFight,'completed'):null;
  const party=combatants.filter(c=>c.source_type==='character');
  const reload=async actor=>{
   try{await combatReloadAmmoCharacter(actor)}
   catch(error){console.warn('Kunde inte uppdatera lokala projektiler',error)}
  };
  if(window.aleaRouteFrame){
   for(let j=0;j<party.length;j+=4)await Promise.all(party.slice(j,j+4).map(reload));
  }else for(const actor of party)await reload(actor);
  const saved=await finalBoard;
  await loadActiveCombat(combatId,{gmStepBoard:activeCombat===finalFight&&saved?saved:null});
  await window.combatPersistFinishedSummary(combatId,result);
 }catch(error){
  console.error('Avsluta strid och sammanfatta',error);
  if(finished){
   alert('Striden avslutades, men sammanfattningen kunde inte sparas automatiskt. Öppna den avslutade striden och välj Skapa sammanfattning. '+(error?.message||error));
   try{await loadActiveCombat(combatId)}catch(_error){}
  }else alert('Kunde inte avsluta striden: '+(error?.message||error));
 }finally{
  combatStopBusy=false;
  if(finished&&activeCombat?.id===combatId&&activeCombat.status==='completed')renderCombat();
  else updateControls();
 }
}
function combatAttackWeaponOptions(combatant,mode='auto'){
 const weapons=combatAvailableWeapons(combatant,mode),seen=new Set();
 return weapons.filter(weapon=>{
  const key=combatWeaponKey(weapon);
  if(!key||seen.has(key))return false;
  seen.add(key);return true
 })
}
function combatShieldSkillFv(combatant,shield){
 const character=combatCharacterSource(combatant);
 if(character&&typeof window!=='undefined'&&window.aleaSkillResolver){
  const skillId=String(shield?.skill_id||shield?.skillId||'skoldar');
  const resolved=window.aleaSkillResolver.resolve(character,skillId,typeof ruleSkills!=='undefined'?ruleSkills:[]);
  return resolved.fv;
 }
 // Preserve explicit FV for NPC/monster snapshots, which have no character sheet.
 const fv=combatNumber(shield?.fv,null);
 return fv!=null&&fv>0?fv:null;
}
function combatShieldKey(shield){
 return 'shield:'+(shield?.equipId||shield?.id||shield?.name||'shield')
}
// Read the recorded shield result, including after reload and later rounds.
// Undo/restart restores the action rows, so no separate inventory write is needed.
function combatShieldDestroyed(combatant,shield){
 const key=combatShieldKey(shield);
 return (typeof combatActions==='undefined'?[]:combatActions||[]).some(row=>
  row.action_type==='parry'&&row.status==='resolved'&&String(row.combatant_id)===String(combatant?.id)&&
  row.result?.item_key===key&&row.result?.shield_durability?.destroyed===true
 )
}
function combatParryOptions(combatant){
 const profile=combatAttackProfile(combatant),out=[],seen=new Set();
 const add=(option)=>{
  if(!option||combatNumber(option.fv,null)==null||combatNumber(option.fv,0)<=0)return;
  const key=String(option.key||'');if(!key||seen.has(key))return;
  seen.add(key);out.push(option)
 };
 const shields=Array.isArray(profile.shields)?profile.shields:[];
 let shieldIds=null;
 if(profile.currentEquipment){
  shieldIds=new Set([profile.currentEquipment.leftHand,profile.currentEquipment.rightHand]
   .filter(ref=>ref?.kind==='shield'&&ref.itemId).map(ref=>String(ref.itemId)))
 }
 shields.forEach(shield=>{
  if((shieldIds&&!shieldIds.has(String(shield.equipId||shield.id)))||combatShieldDestroyed(combatant,shield))return;
  const master=typeof characterShieldRule==='function'&&typeof ruleShields!=='undefined'?characterShieldRule(shield):null;
  const abs=[shield.abs,shield.absorption,shield.protection,master?.absorption,master?.abs,master?.protection].find(value=>value!=null&&value!==''&&Number.isFinite(Number(value)));
  add({
   kind:'shield',
   key:combatShieldKey(shield),
   name:shield.name||'Sköld',
   fv:combatShieldSkillFv(combatant,shield),
   abs:abs==null?null:Math.max(0,Math.floor(Number(abs))),
   item:shield
  })
 });
 combatAvailableWeapons(combatant,'melee').forEach(weapon=>add({
  kind:'weapon',
  key:'weapon:'+combatWeaponKey(weapon),
  name:weapon.name||'Vapen',
  fv:combatAttackFv(weapon,combatant),
  abs:0,
  item:weapon
 }));
 return out
}
function combatParryOption(combatant,key){
 const options=combatParryOptions(combatant);
 if(!key)return options.length===1?options[0]:null;
 return options.find(option=>option.key===String(key))||null
}
function combatCanParryAttack(defender){
 return combatParryChoices(defender).length>0
}
async function combatExpertRoll(label,fv,description=null){
 const progress=globalThis.aleaCombatFeedback?.current;
 const first=await combatRollDice([{qty:1,sides:20}],label,description?{...description,fv}:null);
 const roll=Number(first?.rolls?.[0]?.value);
 if(!Number.isInteger(roll))throw new Error('Slaget gav inget giltigt T20-resultat.');
 const ctx={target:fv,baseTarget:fv,skillConfirmKind:null};
 let resolution=typeof expertSkillInitialResolution==='function'
  ?expertSkillInitialResolution(ctx,roll)
  :{outcome:(roll!==20&&roll<=fv)?'success':'fail'};
 let confirmationRoll=null,outcome=resolution.outcome,settled=first;
 if(!outcome&&resolution.confirm){
  ctx.skillConfirmKind=resolution.confirm;
  if(!description||!globalThis.aleaAheadRoll)await new Promise(resolve=>setTimeout(resolve,520));
  const confirm=await combatRollDice([{qty:1,sides:20}],label+' · kontrollslag',description?{...description,confirmation:true}:null);
  settled=confirm;
  confirmationRoll=Number(confirm?.rolls?.[0]?.value);
  if(!Number.isInteger(confirmationRoll))throw new Error('Kontrollslaget gav inget giltigt T20-resultat.');
  outcome=typeof expertSkillConfirmationResolution==='function'
   ?expertSkillConfirmationResolution(ctx,confirmationRoll)
   :resolution.fallback
 }
 const plate=typeof combatDiceLanding!=='undefined'&&combatDiceLanding?.[0];
 if(plate&&plate.roll===settled)plate.node.dataset.outcome=outcome;
 progress?.roll(description,outcome,roll,fv,confirmationRoll);
 if(description&&typeof window!=='undefined')window.aleaShareCombatRoll?.(settled===first?description:{...description,confirmation:true},'outcome',[],outcome,settled.rolls);
 return{
  roll,confirmation_roll:confirmationRoll,outcome,
  success:['success','special','perfect'].includes(outcome)
 }
}
function combatParseDamageFormula(formula,fallback=''){
 const raw=String(formula||fallback||'').trim().toUpperCase().replace(/\s+/g,'');
 if(!raw)return null;
 if(/^[+-]?\d+$/.test(raw))return{qty:0,sides:0,modifier:Number(raw),formula:raw};
 const match=raw.match(/^(\d+)T(\d+)([+-]\d+)?$/);
 if(!match)return null;
 return{
  qty:Math.max(0,Number(match[1])||0),
  sides:Math.max(0,Number(match[2])||0),
  modifier:Number(match[3]||0),
  formula:raw
 }
}
function combatDamageBonusSpec(combatant){
 const profile=combatAttackProfile(combatant),raw=profile.damage_bonus;
 if(raw&&typeof raw==='object'){
  const qty=combatNumber(raw.dice??raw.qty,0),sides=combatNumber(raw.sides,0),modifier=combatNumber(raw.modifier,0);
  if(qty>0&&sides>0)return{qty,sides,modifier,formula:qty+'T'+sides+(modifier?(modifier>0?'+':'')+modifier:'')};
  if(modifier)return{qty:0,sides:0,modifier,formula:String(modifier)}
 }
 if(typeof raw==='string'){
  const parsed=combatParseDamageFormula(raw);
  if(parsed)return parsed
 }
 const sty=combatNumber(profile.sty,null),sto=combatNumber(profile.sto,null);
 if(sty==null||sto==null)return{qty:0,sides:0,modifier:0,formula:'Ingen'};
 const avg=Math.ceil((sty+sto)/2);
 if(avg<=16)return{qty:0,sides:0,modifier:0,formula:'Ingen'};
 if(avg<=20)return{qty:1,sides:4,modifier:0,formula:'1T4'};
 if(avg<=25)return{qty:1,sides:6,modifier:0,formula:'1T6'};
 if(avg<=30)return{qty:1,sides:10,modifier:0,formula:'1T10'};
 const qty=avg<=40?2:avg<=50?3:avg<=70?4:avg<=90?5:5+Math.ceil((avg-90)/20);
 return{qty,sides:6,modifier:0,formula:qty+'T6'}
}
function combatArmorAbsorption(combatant,hitLocation=null){
 const profile=combatAttackProfile(combatant),all=Array.isArray(profile.armor)?profile.armor:[];
 // NPCs and monsters have a general armor value. Spells without a hit
 // location still use the strongest protection the character is wearing.
 let items=all,uncovered=false;
 if(combatant?.source_type==='character'){
  const slot={head:'head',chest:'torso',abdomen:'torso',
   right_arm:'arms',left_arm:'arms',right_leg:'legs',left_leg:'legs'}[hitLocation?.key];
  items=combatWornArmor(profile).filter(entry=>!hitLocation?.key||entry.slot===slot).map(entry=>entry.item);
  uncovered=Boolean(hitLocation?.key)&&items.length===0
 }
 let absorption=0,names=[];
 items.forEach(item=>{
  const value=Math.max(0,combatNumber(item?.absorption??item?.protection??item?.abs,0));
  if(value>absorption)absorption=value;
  if(item?.name)names.push(item.name)
 });
 return{absorption,names:[...new Set(names)],uncovered}
}
async function combatResolveDamage(actor,target,weapon,fullDamage=false,hitLocation=null,ignoreArmor=false,commit=null){
 const progress=globalThis.aleaCombatFeedback?.current;
 const {damageRolls,weaponSpec,bonusSpec,weaponValue,bonusValue,gross}=await combatRollGrossDamage(actor,target,weapon,fullDamage);
 const armor=combatArmorAbsorption(target,hitLocation),ward=combatProtectionValue(target,weapon?.damage_kind||'physical');
 // Perfect attacks inflict full damage without mundane armor absorption.
 // Magical protection wards remain effective and are accounted for separately.
 const effectiveArmor=ignoreArmor===true?0:armor.absorption;
 const net=Math.max(0,gross-effectiveArmor-ward.points);
 const before=Math.max(0,combatNumber(target.current_kp,0)),after=Math.max(0,before-net),defeated=after<=0;
 const patch={current_kp:after,updated_at:new Date().toISOString()};
 if(defeated)patch.status='dead';
 progress?.damage(target,net);
 const result={
  spell_damage:weapon?._spell_damage===true,
  damage_rolls:damageRolls,
  weapon_formula:weaponSpec.formula,
  weapon_damage_value:weaponValue,
  damage_bonus:bonusSpec.formula||'Ingen',
  damage_bonus_value:bonusValue,
  gross_damage:gross,
  armor_absorption:effectiveArmor,
  armor_original_absorption:armor.absorption,
  armor_ignored:ignoreArmor===true,
  armor_uncovered:armor.uncovered===true,
  armor_names:armor.names,
  effect_protection:ward.points,protection_names:ward.names,
  net_damage:net,
  kp_before:before,kp_after:after,
  full_damage:fullDamage===true,
  hit_location:hitLocation||null,
  defeated
 };
 const damageLog={
  combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,
  phase:'damage',actor_id:actor.id,target_id:target.id,event_type:defeated?'defeated':'damage',
  message:actor.name_snapshot+' träffar '+(hitLocation?.label||'målet')+' och gör '+net+' KP skada på '+target.name_snapshot+
   ' ('+weaponValue+(weapon?._spell_damage?'':' + '+bonusValue)+' − ABS '+effectiveArmor+(ignoreArmor===true?' [ingen rustning]':armor.uncovered?' [utan rustning här]':'')+' − Skydd '+ward.points+' = '+net+') · KP '+before+' → '+after+(defeated?' · NEDKÄMPAD':''),
  details:result,player_visible:true
 };
 // Optimistic concurrency: never overwrite damage committed by another player.
 // A stale combatant snapshot must be reloaded and the action retried.
 const receipt=commit&&await commit(result,damageLog.message);
 const saved=receipt?[receipt]:await dbJson('combatants?id=eq.'+encodeURIComponent(target.id)+
  '&combat_id=eq.'+encodeURIComponent(activeCombat.id)+
  '&current_kp=eq.'+encodeURIComponent(before)+'&select=id,current_kp,status',{
  method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify(patch)
 });
 if(!Array.isArray(saved)||saved.length!==1){
  throw new Error('Målets KP har ändrats av en annan handling. Uppdatera striden och försök igen.');
 }
 target.current_kp=Number(saved[0].current_kp);target.status=saved[0].status;
 progress?.saved(target,saved[0],before,after);
 if(!receipt)await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(damageLog)});
 // Result details live in the attack/magic panel; the floating dice readout is transient.
 combatHideMagicResultPopup();
 return result
}
async function combatRollGrossDamage(actor,target,weapon,fullDamage=false){
 const damageRolls=[];
 const weaponSpec=combatParseDamageFormula(weapon?.damage,weapon?._unarmed?'1T3':'');
 if(!weaponSpec)throw new Error((weapon?.name||'Vapnet')+' saknar giltig skadetärning.');
 const bonusSpec=weapon?._spell_damage?{qty:0,sides:0,modifier:0,formula:'Ingen'}:combatDamageBonusSpec(actor);
 let weaponValue=Number(weaponSpec.modifier)||0,bonusValue=Number(bonusSpec.modifier)||0;
 if(fullDamage){
  weaponValue+=weaponSpec.qty*weaponSpec.sides;
  bonusValue+=bonusSpec.qty*bonusSpec.sides
 }else{
  const specs=[];
  if(weaponSpec.qty>0&&weaponSpec.sides>0)specs.push({kind:'weapon',qty:weaponSpec.qty,sides:weaponSpec.sides});
  if(bonusSpec.qty>0&&bonusSpec.sides>0)specs.push({kind:'bonus',qty:bonusSpec.qty,sides:bonusSpec.sides});
  if(specs.length){
   const rolled=await combatRollDice(specs.map(({qty,sides})=>({qty,sides})),'Skada · '+actor.name_snapshot+' → '+target.name_snapshot,{kind:'damage',roller:actor,target,groups:specs});
   let rollIndex=0;
   for(const spec of specs){
    let subtotal=0;const faces=[];
    for(let i=0;i<spec.qty;i++){
     const face=Number(rolled?.rolls?.[rollIndex++]?.value)||0;
     faces.push(face);subtotal+=face
    }
    damageRolls.push({kind:spec.kind,qty:spec.qty,sides:spec.sides,faces});
    if(spec.kind==='weapon')weaponValue+=subtotal;
    else bonusValue+=subtotal
   }
  }
 }
 weaponValue=Math.max(0,Math.floor(weaponValue));
 bonusValue=Math.floor(bonusValue);
 const gross=Math.max(0,weaponValue+bonusValue);
 return {damageRolls,weaponSpec,bonusSpec,weaponValue,bonusValue,gross}
}
// The durability roll uses damage before armor. It never writes KP or a hit location.
async function combatCheckShieldDurability(attacker,defender,attack,option){
 const mode=attack.result?.attack_mode||attack.source_data?.mode||'melee';
 const weapon=combatActionWeapon(attacker,attack,mode);
 if(!weapon||!combatParseDamageFormula(weapon.damage,weapon._unarmed?'1T3':''))return {unavailable:true};
 const {gross,damageRolls}=await combatRollGrossDamage(attacker,defender,weapon,attack.result?.full_damage===true);
 const excess=Math.max(0,gross-option.abs),threshold=Math.min(20,excess);
 if(!threshold)return {gross,abs:option.abs,excess,threshold,roll:null,destroyed:false,damage_rolls:damageRolls};
 const dice=await combatRollDice([{qty:1,sides:20}],'Sköldens tålighet · '+option.name,{kind:'durability',roller:defender,target:attacker});
 const roll=Number(dice?.rolls?.[0]?.value);
 if(!Number.isInteger(roll)||roll<1||roll>20)throw new Error('Sköldens tålighet gav inget giltigt T20-resultat.');
 return {gross,abs:option.abs,excess,threshold,roll,destroyed:roll<=threshold,damage_rolls:damageRolls}
}
function combatDamageResultHtml(damage,spellDamage=false,showKp=true){
 if(!damage)return '';
 spellDamage=spellDamage||damage.spell_damage===true;
 const weaponFormula=String(damage.weapon_formula||'—');
 const bonusRaw=String(damage.damage_bonus||'').trim();
 const bonusFormula=!bonusRaw||bonusRaw.toLowerCase()==='ingen'?'—':bonusRaw;
 let weaponValue=Number(damage.weapon_damage_value),bonusValue=Number(damage.damage_bonus_value);
 if(!Number.isFinite(weaponValue)||!Number.isFinite(bonusValue)){
  if(damage.full_damage===true){
   const weaponSpec=combatParseDamageFormula(weaponFormula),bonusSpec=combatParseDamageFormula(bonusRaw);
   weaponValue=weaponSpec?Math.max(0,weaponSpec.qty*weaponSpec.sides+weaponSpec.modifier):Number(damage.gross_damage)||0;
   bonusValue=bonusSpec?bonusSpec.qty*bonusSpec.sides+bonusSpec.modifier:0
  }else{
   weaponValue=Number(damage.gross_damage)||0;
   bonusValue=0
  }
 }
 const armor=Math.max(0,Number(damage.armor_absorption)||0),ward=Math.max(0,Number(damage.effect_protection)||0),net=Math.max(0,Number(damage.net_damage)||0);
 const armorText=damage.armor_ignored===true?'Ignorerad':damage.armor_uncovered?'Ingen här':Array.isArray(damage.armor_names)&&damage.armor_names.length?damage.armor_names.join(', '):'ABS';
 return '<div class="combat-damage-result'+(damage.defeated?' defeated':'')+'">'+
  '<div class="combat-damage-grid">'+
   '<div class="combat-damage-col"><span>Skada</span><b>'+weaponValue+'</b><small>'+escAttr(weaponFormula)+'</small></div>'+
   (spellDamage?'':'<i class="combat-damage-op">+</i>'+
    '<div class="combat-damage-col"><span>SB</span><b>'+bonusValue+'</b><small>'+escAttr(bonusFormula)+'</small></div>')+
   '<i class="combat-damage-op">−</i>'+
   '<div class="combat-damage-col"><span>Rustning</span><b>'+armor+'</b><small>'+escAttr(armorText)+'</small></div>'+
   (ward?'<i class="combat-damage-op">−</i><div class="combat-damage-col"><span>Skydd</span><b>'+ward+'</b><small>'+escAttr((damage.protection_names||[]).join(', ')||'Effekt')+'</small></div>':'')+
   '<i class="combat-damage-op">=</i>'+
   '<div class="combat-damage-col total"><span>Totalt</span><b>'+net+'</b><small>KP skada</small></div>'+
  '</div>'+
  (showKp?'<div class="combat-damage-kp"><span>KP</span><b>'+damage.kp_before+' − '+net+' = '+damage.kp_after+(damage.defeated?' · NEDKÄMPAD':'')+'</b></div>':
   damage.defeated?'<div class="combat-damage-kp"><b>NEDKÄMPAD</b></div>':'')+
 '</div>'
}
function combatParryResultHtml(result){
 const parry=result?.parry;if(!parry)return '';
 const meta=combatOutcomeMeta(parry.outcome),durability=parry.shield_durability;
 const durabilityText=durability?.unavailable?'Sköldens tålighet kunde inte avgöras':
  durability?.roll!=null?'Sköldens tålighet: T20 '+durability.roll+' mot '+durability.threshold+
   ' ('+durability.gross+' − '+durability.abs+' ABS) · '+(durability.destroyed?'Totalförstörd':'Höll'):'';

 return '<div class="combat-parry-result '+(parry.success?'success':'fail')+'">'+
  '<span>Parering · '+escAttr(parry.item_name||'Försvar')+'</span>'+
  '<b><i class="combat-result-icon" aria-hidden="true">'+meta.icon+'</i>'+escAttr(meta.label)+'</b>'+
  '<small>T20 '+parry.roll+(parry.confirmation_roll!=null?' / kontroll '+parry.confirmation_roll:'')+' mot FV '+parry.fv+'</small>'+
  (durabilityText?'<small>'+escAttr(durabilityText)+'</small>':'')+
 '</div>'
}

/* Attack displays the equipped primary hand (right unless explicitly left).
   An ambidextrous combatant can swap between two equipped weapons in this tile. */
function combatPrimaryHandWeapon(combatant,mode='auto'){
 const profile=combatAttackProfile(combatant),eq=profile.currentEquipment||{};
 const preferred=String(eq.mainHand||eq.primaryHand||eq.dominantHand||
  profile.mainHand||profile.primaryHand||profile.dominantHand||profile.dominant_hand||'right').toLowerCase();
 const roles=combatant?.source_type==='character'&&globalThis.aleaArmRoles;
 const main=roles?(profile.swordSlot||roles.resolve(profile)):(/^(left|vänster)/.test(preferred)?'leftHand':'rightHand');
 const options=combatAttackWeaponOptions(combatant,mode);
 const equipped=slot=>{
  const ref=eq[slot];
  return ref?.kind==='weapon'&&ref.itemId?
   options.find(weapon=>String(weapon.equipId||weapon.id||combatWeaponKey(weapon))===String(ref.itemId))||null:null
 };
 return equipped(main)||equipped(main==='rightHand'?'leftHand':'rightHand')||null
}
function combatAmbidextrousDuelWeapons(combatant,action,mode='auto'){
 if(!combatant||action?.status!=='planned')return [];
 const profile=combatAttackProfile(combatant),eq=profile.currentEquipment||{};
 if(profile.ambidextrous!==true&&combatant?.state?.attributes?.ambidextrous!==true)return [];
 const options=combatAttackWeaponOptions(combatant,mode);
 const hands=['rightHand','leftHand'].map(slot=>{
  const ref=eq[slot];return ref?.kind==='weapon'&&ref.itemId?
   options.find(weapon=>String(weapon.equipId||weapon.id||combatWeaponKey(weapon))===String(ref.itemId))||null:null
 });
 return hands.every(Boolean)&&combatWeaponKey(hands[0])!==combatWeaponKey(hands[1])?hands:[]
}
async function combatCycleDuelWeapon(combatantId){
 const actor=combatants.find(row=>String(row.id)===String(combatantId));
 const action=combatChosenAction(actor),def=combatActionDefinition(action);
 if(def?.type!=='attack'||!combatCanChoosePrimaryAction(actor))return;
 const mode=def.mode||action?.source_data?.mode||'auto';
 const hands=combatAmbidextrousDuelWeapons(actor,action,mode);
 if(hands.length!==2)return;
 const current=combatActionWeapon(actor,action,mode);
 const next=hands.find(item=>combatWeaponKey(item)!==combatWeaponKey(current))||hands[0];
 await chooseCombatAttackWeapon(combatantId,combatWeaponKey(next))
}
function combatActionWeapon(combatant,action,mode='auto'){
 const selectedKey=String(action?.source_data?.weapon_key||action?.result?.weapon_key||'');
 if(selectedKey==='unarmed')return {name:'Obeväpnad',_unarmed:true};
 if(selectedKey){
  const selected=combatAttackWeaponOptions(combatant,'auto').find(weapon=>combatWeaponKey(weapon)===selectedKey);
  if(selected)return selected
 }
 const options=combatAttackWeaponOptions(combatant,mode);
 if(!options.length)return mode==='ranged'?null:{name:'Obeväpnad',_unarmed:true};
 return combatPrimaryHandWeapon(combatant,mode)||(options.length===1?options[0]:null)
}
function combatMeleeReachHexesForWeapon(weapon){
 const length=combatNumber(weapon?.weapon_length??weapon?.length,null);
 if(length==null)return 1;
 if(length<=1)return 1;
 if(length<=3)return 2;
 return 3
}
function combatMeleeRangeHexes(combatant,weapon=null){
 if(weapon?._unarmed)return 1;
 if(weapon)return combatMeleeReachHexesForWeapon(weapon);
 const weapons=combatAttackWeaponOptions(combatant,'melee');
 if(!weapons.length)return 1;
 return weapons.length===1?combatMeleeReachHexesForWeapon(weapons[0]):0
}
function combatWeaponRangeHexes(weapon,combatant){
 const raw=String(weapon?.range??weapon?.range_text??'').trim();
 if(!raw)return 0;
 const profile=combatAttackProfile(combatant),hexM=Math.max(.1,combatNumber(activeCombat?.settings?.hex_m,1.5));
 let match=raw.match(/([0-9]+(?:[.,][0-9]+)?)\s*m\b/i);
 if(match)return Math.max(0,Math.floor(Number(match[1].replace(',','.'))/hexM));
 match=raw.match(/(STY|SMI)\s*[×x*]\s*([0-9]+(?:[.,][0-9]+)?)\s*rutor?/i);
 if(match){
  const base=match[1].toUpperCase()==='STY'?profile.sty:profile.smi;
  return Math.max(0,Math.floor(combatNumber(base,0)*Number(match[2].replace(',','.'))))
 }
 match=raw.match(/([0-9]+(?:[.,][0-9]+)?)\s*rutor?/i);
 if(match)return Math.max(0,Math.floor(Number(match[1].replace(',','.'))));
 return 0
}
function combatAttackModeForTarget(actor,target,weapon,preferredMode='auto'){
 if(!actor||!target||!weapon)return null;
 if(preferredMode==='melee'||preferredMode==='ranged')return preferredMode;
 const category=combatWeaponCategory(weapon),distance=combatFootprintDistance(actor,target);
 if(category==='thrown')return distance===1?'melee':'ranged';
 if(category==='projectile')return 'ranged';
 return 'melee'
}
function combatAttackRangeHexes(combatant,mode,weapon=null){
 if(mode==='melee')return combatMeleeRangeHexes(combatant,weapon);
 if(mode==='ranged'){
  if(weapon)return combatWeaponRangeHexes(weapon,combatant);
  const weapons=combatAttackWeaponOptions(combatant,'ranged');
  return weapons.length===1?combatWeaponRangeHexes(weapons[0],combatant):0
 }
 if(weapon){
  const category=combatWeaponCategory(weapon);
  if(category==='melee'||weapon?._unarmed)return combatMeleeRangeHexes(combatant,weapon);
  return combatWeaponRangeHexes(weapon,combatant)
 }
 return 0
}
function combatAttackTargetInfo(actor,target,weapon,preferredMode='auto'){
 if(!actor||!target||!weapon)return null;
 if(String(target.id)===String(actor.id)||target.visible_to_players===false)return null;
 if(!combatCanTargetHostile(actor,target))return null;
 const distance=combatFootprintDistance(actor,target);
 if(distance<1||!combatHasLineOfSight(actor,target))return null;
 const mode=combatAttackModeForTarget(actor,target,weapon,preferredMode);
 if(!mode)return null;
 if(mode==='melee'&&(combatIsFlying(actor)||combatIsFlying(target)))return null;
 let maxRange;
 if(mode==='melee'){
  maxRange=preferredMode==='auto'&&combatWeaponCategory(weapon)==='thrown'?1:combatMeleeRangeHexes(actor,weapon)
 }else{
  maxRange=combatWeaponRangeHexes(weapon,actor)
 }
 if(maxRange<=0||distance>maxRange)return null;
 return{distance,maxRange,mode}
}
function combatPossibleAttackTargets(actor,mode='auto',weapon=null){
 const out=new Map();
 if(!actor||!weapon)return out;
 for(const target of combatants){
  const info=combatAttackTargetInfo(actor,target,weapon,mode);
  if(info)out.set(String(target.id),info)
 }
 return out
}
function combatSpellRangeHexes(actor,action){
 const data=action?.source_data||{},text=String(data.range_text||'').trim();
 if(data.magic_binding?.code==='area_stenvagg')return globalThis.aleaStoneWall.metrics(data)?.range??-1;
 if(/^personlig$/i.test(text))return 0;
 if(/berör|kontakt|touch/i.test(text))return 1;
 // Magi pp. 6–7. S is the unmodified spell FV, including a fixed item FV.
 // Keep fractional kilometres until the final conversion to whole hexes.
 const scaled=/^S\s*([x×*\/])\s*(\d+)\s*(ruta|rutor|km|kilometer)$/i.exec(text);
 if(scaled){
  const raw=data.spell_fv;
  const fv=typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):raw;
  const factor=Number(scaled[2]);
  if(!Number.isSafeInteger(fv)||fv<1||!Number.isSafeInteger(factor)||factor<1)return -1;
  const multiplier=1+(data.range_eg??0);
  const reach=scaled[1]==='/'?fv/factor:fv*factor;
  if(/^k/i.test(scaled[3])){
   const hexM=Number(activeCombat?.settings?.hex_m);
   return Math.floor(reach*multiplier*1000/(Number.isFinite(hexM)&&hexM>0?hexM:1.5));
  }
  return Math.floor(reach)*multiplier;
 }
 return Math.max(1,combatWeaponRangeHexes({range:text||'30 m'},actor)||20)
}
function combatFireballTargets(actor=combatActiveActor(),action=combatChosenAction(actor)){
 if(!actor||action?.status!=='planned'||action?.source_data?.casting_spell!==true||action?.source_data?.magic_binding?.kind!=='damage')return new Map();
 const out=new Map(),range=combatSpellRangeHexes(actor,action);
 for(const target of combatants){
  // A targeted damage spell can hit any other visible living combatant, not
  // only opposing sides. The caster is never an eligible damage target.
  if(String(target.id)===String(actor.id)||['dead','removed'].includes(target.status)||
    (target.visible_to_players===false&&!combatCanManage()))continue;
  if(combatEffectiveSide(actor)!==combatEffectiveSide(target)){
   // Keep fear/panic targeting restrictions for opponents. Friendly fire is
   // still a valid explicit spell target under the same range/LOS rules.
   if(!combatCanTargetHostile(actor,target))continue;
  }
  const distance=combatFootprintDistance(actor,target);
  if(distance>=1&&distance<=range&&combatHasLineOfSight(actor,target))out.set(String(target.id),{distance,maxRange:range,mode:'ranged'})
 }
 return out
}
// BESKYDDARE: (EG + 2)^3 grid cells; on the 2D hex map the footprint is (EG + 2)^2 hexes.
function combatBeskyddareSideCells(data){
 const eg=Number(data?.effect_grade);
 return Number.isSafeInteger(eg)&&eg>=1?eg+2:3
}
function combatBeskyddareDimensions(data){
 const side=combatBeskyddareSideCells(data);
 return {x:side,y:side,z:side}
}
function combatBeskyddareStoredSideCells(parameters){
 const side=Number(parameters?.cube_side_cells??parameters?.cube_dimensions_cells?.x);
 if(Number.isSafeInteger(side)&&side>=3)return side;
 // Old placed wards used a +3 m/EG axis model. Keep their EG while correcting all sides.
 if(Array.isArray(parameters?.cube_axes))return parameters.cube_axes.length+3;
 const legacy=parameters?.cube_dimensions_m;
 if(legacy&&[legacy.x,legacy.y,legacy.z].every(v=>Number.isFinite(Number(v))&&Number(v)>=3)){
  const converted=(Number(legacy.x)+Number(legacy.y)+Number(legacy.z))/3;
  if(Number.isSafeInteger(converted)&&converted>=3)return converted
 }
 return 3
}
function combatBeskyddareAreaParameters(data,sourceActionId){
 const side=combatBeskyddareSideCells(data);
 return {shape:'cube',cube_side_cells:side,cube_dimensions_cells:{x:side,y:side,z:side},
  effect_grade:side-2,barrier_eg:1,blocks_magic_both_directions:true,
  object_passage:'ENERGISTRÅLE EG 1 – SL avgör skadan',damage_on_enter:0,
  damage_on_stay:0,damage_on_exit:0,source_action_id:sourceActionId}
}
function combatIsBeskyddareArea(area){
 return !!area&&combatEffectDefinition({effect_id:area.effect_id})?.code==='area_beskyddare'&&area.parameters?.shape==='cube'
}
function combatBeskyddareContains(area,point){
 if(!combatIsBeskyddareArea(area)||!point)return false;
 const side=combatBeskyddareStoredSideCells(area.parameters);
 const dq=Number(point.q)-Number(area.center_q),dr=Number(point.r)-Number(area.center_r);
 if(!Number.isInteger(dq)||!Number.isInteger(dr))return false;
 // A centred axial square of side^2 map hexes represents the horizontal slice of the cube.
 const first=-Math.floor((side-1)/2),last=first+side-1;
 return dq>=first&&dq<=last&&dr>=first&&dr<=last
}
function combatBeskyddareCrossings(source,target,round=Number(activeCombat?.round_number)||1){
 if(!source||!target)return [];
 const line=combatHexLine(source,target);
 return (combatAreaEffects||[]).filter(area=>{
  if(!combatAreaActive(area,round)||!combatIsBeskyddareArea(area))return false;
  let prev=combatBeskyddareContains(area,line[0]);
  for(let i=1;i<line.length;i++){
   const inside=combatBeskyddareContains(area,line[i]);
   if(prev!==inside)return true;
   prev=inside
  }
  return false
 })
}
async function combatResolveBeskyddarePassage(caster,target,eg){
 // No barrier: leave ordinary Expert casts and existing standalone tests untouched.
 if(typeof combatAreaEffects==='undefined'||!Array.isArray(combatAreaEffects)||!combatAreaEffects.length)return {blocked:false,checks:[]};
 const checks=[];
 for(const area of combatBeskyddareCrossings(caster,target)){
  const dieResult=await combatRollDice([{qty:1,sides:20}],'Beskyddare · passera magispärr',{kind:'resist',roller:caster,target});
  const die=Number(dieResult?.rolls?.[0]?.value??dieResult?.total??dieResult?.result);
  if(!Number.isFinite(die))throw Error('Kunde inte läsa motståndsslaget mot Beskyddare.');
  const resistance=combatAntimagicEgResistance(eg,Number(area.parameters?.barrier_eg)||1,die);
  checks.push({area_id:area.id,barrier_eg:1,incoming_eg:eg,roll:die,
   resistance,blocked:!resistance.penetrates})
 }
 return {blocked:checks.some(x=>x.blocked),checks}
}
function combatMagicAreaCells(center,radius){
 const r=Math.max(0,Math.floor(Number(radius)||0));
 return combatRuntimeHexCells().filter(cell=>combatAxialDistance(center,cell)<=r)
}
function combatMagicAreaCombatants(center,radius){
 const affected=new Set(combatMagicAreaCells(center,radius).map(cell=>cell.key));
 return combatants.filter(row=>!['dead','removed'].includes(row.status)&&
  combatFootprintCells(row).some(cell=>affected.has(combatFootprintKey(cell))))
}
async function combatSetMagicAreaCenter(actorId,q,r,radius=0){
 const actor=combatants.find(row=>String(row.id)===String(actorId)),action=combatChosenAction(actor);
 if(!actor||!action||action.status!=='planned'||!action.source_data?.casting_spell)return;
 const center={q:Number(q),r:Number(r)},range=combatSpellRangeHexes(actor,action);
 if(!Number.isInteger(center.q)||!Number.isInteger(center.r)||!Number.isInteger(Number(radius))||Number(radius)<0||
  !combatRuntimeHexCells().some(cell=>cell.q===center.q&&cell.r===center.r)||
  combatAxialDistance(actor,center)>range||!combatHasLineOfSight(actor,center))
  throw new Error('Centrumhexagonen ligger utanför kartan, räckvidden eller fri sikt.');
 const sourceData={...action.source_data,area_center:center,area_radius:Number(radius),target_mode:'hex_area'};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.planned',{
  method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
 });
 action.source_data=sourceData;renderCombat()
}
function combatMagicTargetAllocations(action){
 return Array.isArray(action?.source_data?.target_allocations)?action.source_data.target_allocations:[]
}
async function combatSetMagicTargets(actorId,targets){
 const actor=combatants.find(row=>String(row.id)===String(actorId)),action=combatChosenAction(actor);
 if(!actor||!action||action.status!=='planned'||!action.source_data?.casting_spell)return;
 const total=Math.max(1,Number(action.source_data.effect_grade)||1);
 const valid=combatFireballTargets();
 if(!Array.isArray(targets)||!targets.length||targets.some(t=>!Number.isInteger(t.eg)||t.eg<1||!valid.has(String(t.target_id)))||
  new Set(targets.map(t=>String(t.target_id))).size!==targets.length||targets.reduce((sum,t)=>sum+t.eg,0)!==total){
  throw new Error('Fördela hela effektgraden mellan unika mål inom räckvidd.');
 }
 const sourceData={...action.source_data,target_allocations:targets};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.planned',{
  method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
 });
 action.source_data=sourceData;renderCombat()
}
async function combatAddMagicTarget(actorId,targetId){
 const actor=combatants.find(row=>String(row.id)===String(actorId)),action=combatChosenAction(actor);
 if(!action||!combatFireballTargets().has(String(targetId)))return;
 const total=Math.max(1,Number(action.source_data.effect_grade)||1);
 const old=combatMagicTargetAllocations(action),existing=old.find(t=>String(t.target_id)===String(targetId));
 const next=existing?old.map(t=>String(t.target_id)===String(targetId)?{...t,eg:t.eg+1}:t):[...old,{target_id:String(targetId),eg:1}];
 if(next.reduce((sum,t)=>sum+t.eg,0)>total){alert('Alla effektgrader är redan fördelade. Ta bort ett mål först.');return}
 const sourceData={...action.source_data,target_allocations:next};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.planned',{
  method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
 });
 action.source_data=sourceData;renderCombat()
}
async function combatRemoveMagicTarget(actorId,targetId){
 const actor=combatants.find(row=>String(row.id)===String(actorId)),action=combatChosenAction(actor);if(!action||action.status!=='planned')return;
 const sourceData={...action.source_data,target_allocations:combatMagicTargetAllocations(action).filter(t=>String(t.target_id)!==String(targetId))};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&status=eq.planned',{
  method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
 });action.source_data=sourceData;renderCombat()
}
async function combatConfirmBeskyddareRitual(actorId){
 if(!combatCanManage())return;
 const actor=combatants.find(c=>String(c.id)===String(actorId)),action=combatChosenAction(actor);
 if(!action||action.status!=='planned'||!action.source_data?.magic_binding?.cube)return;
 const source_data={...action.source_data,beskyddare_ritual_confirmed:true};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',
  headers:{'Prefer':'return=minimal'},body:JSON.stringify({source_data,updated_at:new Date().toISOString()})});
 action.source_data=source_data;renderCombat()
}
async function combatSetMagicAreaRadius(actorId,delta){
 const actor=combatants.find(row=>String(row.id)===String(actorId)),action=combatChosenAction(actor);
 if(!actor||action?.status!=='planned'||action.source_data?.magic_binding?.kind!=='area')return;
 const radius=Math.max(0,Math.min(15,Number(action.source_data.area_radius||0)+Number(delta||0)));
 // A wall uses the same signed area adjustment from the player, rotating around its fixed center.
 const sourceData=action.source_data.magic_binding.code==='area_stenvagg'?
  {...action.source_data,wall_axis:((action.source_data.wall_axis||0)+Number(delta)+3)%3,area_radius:0}:
  {...action.source_data,area_radius:radius,area_center:null};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{
  method:'PATCH',headers:{'Prefer':'return=minimal'},
  body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
 });
 action.source_data=sourceData;renderCombat()
}
async function combatSetMagicDuration(actorId,delta){
 const actor=combatants.find(row=>String(row.id)===String(actorId)),action=combatChosenAction(actor);
 if(!actor||action?.status!=='planned'||!['status','area'].includes(action.source_data?.magic_binding?.kind))return;
 if(action.source_data.duration_eg)return;
 const duration=Math.max(0,Math.min(9999,Number(combatSpellDurationRounds(action)||0)+Number(delta||0)));
 const sourceData={...action.source_data,effect_duration_rounds:duration||null};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{
  method:'PATCH',headers:{'Prefer':'return=minimal'},
  body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
 });
 action.source_data=sourceData;renderCombat()
}
function combatHealingTarget(actor,action,targetId){
 const available=combatSpellEffectTargets(actor,action);
 const others=available.filter(row=>String(row.id)!==String(actor.id));
 // Nobody else within touching distance -> the spell defaults to its caster.
 if(!others.length)return available.find(row=>String(row.id)===String(actor.id))||null;
 return available.find(row=>String(row.id)===String(targetId||''))||null
}
async function combatChooseSpellAttribute(actorId,attribute){
 const actor=combatants.find(row=>String(row.id)===String(actorId)),action=combatChosenAction(actor);
 if(!actor||action?.status!=='planned'||action.source_data?.magic_binding?.attribute_spell!==true||
  !COMBAT_ATTRIBUTE_SPELL_ATTRIBUTES.includes(attribute))return;
 const sourceData={...action.source_data,effect_attribute:attribute};
 try{
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
  });
  action.source_data=sourceData;renderCombat()
 }catch(error){alert('Kunde inte välja egenskap: '+error.message)}
}
function combatMagicTargetChooserHtml(actor,action){
 if(!action?.source_data?.casting_spell)return '';
 if((Number((typeof activeCombat!=='undefined'?activeCombat:null)?.round_number)||Number(action.source_data.ready_round)||1)<(Number(action.source_data.ready_round)||1))
  return '<div class="combat-spell-choice"><b>Förbereder besvärjelse</b><small>Klar att kasta i SR '+escAttr(action.source_data.ready_round)+'.</small></div>';
 if(action.source_data.magic_binding?.code==='spell_oppna')return globalThis.aleaOpenSpell?.chooser(actor,action)||'';
 if(action.source_data.magic_binding?.kind==='heal'){
  const targets=combatSpellEffectTargets(actor,action);
  const alone=!targets.some(row=>String(row.id)!==String(actor.id));
  return '<div class="combat-spell-choice"><b>HELA · '+(alone?'helar dig själv':'välj mål')+'</b>'+
   '<small>'+(alone?'Ingen annan inom beröringsavstånd – '+escAttr(actor.name_snapshot)+' blir automatiskt mål. Tryck ✦ för att kasta.':'Beröring · välj dig själv eller en kombatant inom räckvidd på kartan, raden eller här. Tryck sedan ✦ igen.')+'</small>'+
   targets.map(target=>'<button type="button" class="combat-weapon-choice-btn'+
    (String(combatSelectedTargetId)===String(target.id)?' active':'')+
    '" onclick="selectCombatTarget(\''+target.id+'\')">'+escAttr(target.name_snapshot)+
    ((combatCanManage()||combatPublicVitals(target))?' · KP '+escAttr(target.current_kp??'—')+'/'+escAttr(target.max_kp??'—'):'')+'</button>').join('')+
   '<small>Vid lyckat slag anger SL läkningen i resultatkortet. KP före och efter visas där.</small></div>'
 }
 if(action.source_data.magic_binding?.kind==='manual'){
  if(globalThis.aleaElementals&&combatElementalSummonDefinition(action.source_data.spell_name))
   return '<div class="combat-spell-choice"><b>Framkallning</b><small>SL placerar elementaren. Den får agera sist med en halvrörelse förbrukad.</small></div>';
  const ritual=action.source_data.magic_binding.ritual===true;
  return '<div class="combat-spell-choice"><b>'+escAttr(action.source_data.spell_name||'Besvärjelse')+'</b>'+
   '<small>'+ (ritual?'Ritual: SL avgör när förberedelsen är färdig.':'Effekten avgörs av SL och påverkar inte stridsvärden automatiskt.')+'</small>'+
   '<small>'+ (ritual?'När SL har godkänt tidsåtgången, tryck ✦ för att slå kastet.':'Tryck ✦ för FV-slag och PSY-kostnad. SL avgör effekten vid lyckat kast.')+'</small></div>'
 }
 const allocations=combatMagicTargetAllocations(action),total=Math.max(1,Number(action.source_data.effect_grade)||1),spent=allocations.reduce((n,t)=>n+t.eg,0);
 const candidates=[...combatFireballTargets().keys()];
 const statusSpell=combatSupportedStatusSpell(action);
 const manualDuration=Number(action.source_data?.effect_duration_rounds)||0;
 const ruleDuration=combatSpellRuleDurationRounds(action);
 const duration=manualDuration||ruleDuration||0;
 const airDuration=action.source_data.magic_binding?.code==='spell_jordvag'?'S × 1 minuter · beröring · högst 3 steg genom materia per SR':['spell_luftvag','spell_flyga'].includes(action.source_data.magic_binding?.code)&&action.source_data.duration_text;
 const durationLabel=manualDuration?'SL: '+duration+' SR':ruleDuration?'Expert: '+duration+' SR':airDuration?escAttr(airDuration)+' · SL avslutar effekten':'SL avgör – avslutas manuellt';
 const durationHtml=action.source_data.duration_eg?'<small>'+escAttr(globalThis.aleaGrades.measure(action.source_data,'duration'))+(ruleDuration?'':' · SL avslutar effekten')+'</small>':typeof combatCanManage==='function'&&!combatCanManage()?'<small>'+durationLabel+'</small>':'<div class="combat-spell-effect"><span>Varaktighet: '+durationLabel+'</span>'+
  '<button type="button" onclick="combatSetMagicDuration(\''+actor.id+'\',-1)">−</button>'+
  '<button type="button" onclick="combatSetMagicDuration(\''+actor.id+'\',1)">+</button></div>';
 if(action.source_data?.magic_binding?.kind==='area'){
  if(action.source_data.magic_binding.code==='area_stenvagg')return combatStoneChooser(actor,action,durationHtml);
  if(action.source_data.magic_binding.cube){
   const d=combatBeskyddareDimensions(action.source_data);
   const confirmed=action.source_data.beskyddare_ritual_confirmed===true;
   return '<div class="combat-spell-choice"><b>Beskyddare · magisk kub</b>'+
    '<small>Kubens sida = EG + 2 rutor. EG 1 ger 3 × 3 × 3 rutor.</small>'+
    '<small>Storlek: '+d.x+' × '+d.y+' × '+d.z+' rutor · permanent · skyddar mot magi i båda riktningarna.</small>'+
    '<small>Välj centrum på magikerns hex eller en intilliggande hex (beröring).</small>'+
    '<small>Ritual med nio stenar. SL bekräftar förberedelsen innan kastet.</small>'+
    '<button type="button" class="btn" onclick="combatConfirmBeskyddareRitual(\''+actor.id+'\')">'+(confirmed?'✓ Ritual bekräftad':'SL: Bekräfta ritual')+'</button>'+
    '<small>Centrum: '+(action.source_data.area_center?String(action.source_data.area_center.q)+','+String(action.source_data.area_center.r):'inte valt')+'</small></div>'
  }
  const radius=Number(action.source_data.area_radius)||0,center=action.source_data.area_center;
  return '<div class="combat-spell-choice"><b>'+escAttr(action.source_data.spell_name)+' · område</b>'+
   '<small>Klicka på centrumhexagonen på kartan. Tryck sedan ✦ för att kasta.</small>'+
   '<div class="combat-spell-effect"><span>Radie '+radius+' hex</span>'+
   '<button type="button" onclick="combatSetMagicAreaRadius(\''+actor.id+'\',-1)">−</button>'+
   '<button type="button" onclick="combatSetMagicAreaRadius(\''+actor.id+'\',1)">+</button>'+
   '<small>Centrum '+(center?center.q+','+center.r:'inte valt')+'</small></div>'+durationHtml+'</div>'
 }
 if(statusSpell){
  const candidates=combatSpellEffectTargets(actor,action);
  const attributeSpell=action.source_data.magic_binding?.attribute_spell===true;
  const selectedAttribute=String(action.source_data.effect_attribute||'');
  const attributeHtml=attributeSpell?
   '<label class="combat-spell-effect"><span>Grundegenskap</span><select aria-label="Välj grundegenskap" onchange="combatChooseSpellAttribute(&quot;'+actor.id+'&quot;,this.value)"><option value="">Välj egenskap…</option>'+
   COMBAT_ATTRIBUTE_SPELL_ATTRIBUTES.map(attribute=>'<option value="'+attribute+'"'+(selectedAttribute===attribute?' selected':'')+'>'+attribute+'</option>').join('')+'</select></label>'+
   '<small>1 poäng per EG · '+(statusSpell==='MINSKA'?'lägst 1 · ':'')+'varaktighet '+(Number(action.source_data.spell_fv)*15*(1+(action.source_data.duration_eg??0)))+' sekunder (S/4 minuter).</small>':durationHtml;
  return '<div class="combat-spell-choice">'+attributeHtml+'<b>'+escAttr(statusSpell)+' · välj mål</b><small>Välj målet på kartan eller i listan. Tryck sedan ✦ igen för att kasta.</small>'+
   candidates.map(target=>'<button type="button" class="combat-weapon-choice-btn'+(String(combatSelectedTargetId)===String(target.id)?' active':'')+'" onclick="combatSelectedTargetId=&quot;'+target.id+'&quot;;renderCombat()">'+escAttr(target.name_snapshot)+'</button>').join('')+
   (action.source_data.magic_binding?.requires_resistance&&candidates.some(c=>String(c.id)===String(combatSelectedTargetId))?
    '<div class="combat-spell-effect"><span>SL avgör målets motstånd (regeldetaljer saknas)</span>'+
    ['affected','resisted'].map(decision=>'<button type="button" class="combat-weapon-choice-btn'+(action.source_data.resistance_decision===decision&&action.source_data.resistance_target_id===String(combatSelectedTargetId)?' active':'')+'" onclick="combatSetMagicResistance(\''+actor.id+'\',\''+combatSelectedTargetId+'\',\''+decision+'\')">'+(decision==='resisted'?'Motstånd lyckades':'Motstånd misslyckades')+'</button>').join('')+'</div>':'')+'</div>'
 }
 return '<div class="combat-spell-choice"><b>Mål i kast-SR · EG '+spent+'/'+total+'</b><small>Välj fiender och fördela effektgrad innan kastet.</small>'+
 candidates.map(id=>{const target=combatants.find(c=>String(c.id)===id),assigned=allocations.find(t=>String(t.target_id)===id);
 return '<div class="combat-spell-effect"><span>'+escAttr(target?.name_snapshot||id)+'</span><b>EG '+(assigned?.eg||0)+'</b><button type="button" onclick="combatAddMagicTarget(\''+actor.id+'\',\''+id+'\')">+</button><button type="button" onclick="combatRemoveMagicTarget(\''+actor.id+'\',\''+id+'\')">×</button></div>'
 }).join('')+'</div>'
}
async function combatSetMagicResistance(actorId,targetId,decision){
 if(!['resisted','affected'].includes(decision))return;
 const actor=combatants.find(c=>String(c.id)===String(actorId)),action=combatChosenAction(actor);
 if(!actor||action?.status!=='planned'||action.source_data?.magic_binding?.kind!=='status'||
  !action.source_data.magic_binding.requires_resistance||
  !combatSpellEffectTargets(actor,action).some(c=>String(c.id)===String(targetId)))return;
 const sourceData={...action.source_data,resistance_decision:decision,resistance_target_id:String(targetId)};
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{
  method:'PATCH',headers:{'Prefer':'return=minimal'},
  body:JSON.stringify({source_data:sourceData,updated_at:new Date().toISOString()})
 });
 action.source_data=sourceData;combatSelectedTargetId=String(targetId);renderCombat()
}
function combatSupportedStatusSpell(action){
 const name=String(action?.source_data?.spell_name||'').trim().toUpperCase();
 return action?.source_data?.magic_binding?.kind==='status'?name:null
}
function combatSpellEffectTargets(actor,action){
 const range=String(action?.source_data?.range_text||'').toLowerCase();
 const touch=action?.source_data?.magic_binding?.code==='spell_jordvag'||/berör|kontakt|touch/.test(range);
 const maxRange=touch?1:combatSpellRangeHexes(actor,action);
 return combatants.filter(target=>!['dead','removed'].includes(target.status)&&
  (target.visible_to_players!==false||combatCanManage())&&
  combatFootprintDistance(actor,target)<=(touch?1:maxRange)&&combatHasLineOfSight(actor,target))
}
async function combatCastManualSpell(actor,action,target=null){
 const summon=globalThis.aleaElementals?.duration(action);
 if(summon?.error)throw Error(summon.error);
 if(combatCannotAct(actor))throw new Error('Kombatanten kan inte kasta besvärjelser under detta tillstånd.');
 const data=action?.source_data||{},healing=data.magic_binding?.kind==='heal';
 if(!healing&&data.magic_binding?.kind!=='manual')throw new Error('Endast besvärjelser med SL-styrd effekt kan hanteras manuellt.');
 if(healing&&(!target||!combatSpellEffectTargets(actor,action).some(row=>String(row.id)===String(target.id))))
  throw new Error('HELA kräver ett giltigt mål inom beröringsavstånd.');
 const spellName=data.spell_name||'Besvärjelse',eg=Math.max(1,Number(data.effect_grade)||1);
 const fv=Math.max(1,(Number(data.spell_fv)||10)-2*((globalThis.aleaGrades?.total(action.source_data)??eg)-1));
 (typeof window!=='undefined'?window.aleaAudio:null)?.play('magic.cast');
 const rolled=await combatExpertRoll(spellName+' · '+actor.name_snapshot,fv,{kind:'magic',roller:actor,target});
 const cost=combatSpellActualPsyCost(action,rolled.outcome,eg);
 await combatPayForSpell(actor,cost,action);
 const erf=await combatAwardSpellErf(actor,action,rolled.outcome);
 const result={cast_round:Number(activeCombat.round_number)||1,success:rolled.success,outcome:rolled.outcome,roll:rolled.roll,
  confirmation_roll:rolled.confirmation_roll,fv,effect_grade:eg,psy_cost:cost,
  ...(summon?.rounds?{summon_rounds:summon.rounds}:{}),
  spell_name:spellName,manual_effect:true,effect_applied:false,
  target_id:target?.id||null,target_name:target?.name_snapshot||null,
  healing_target_id:healing?target.id:null,healing_applied:false,
  healing_pending:healing&&rolled.success,healing_amount:null,healing_restored:null,
  gm_resolution_required:rolled.success,ritual:data.magic_binding.ritual===true};
 if(erf)result.erf=erf;
 if(result.outcome==='fumble')await globalThis.aleaMishaps?.resolve(actor,action.source_data,result);
 if(healing&&rolled.success){
  result.barrier=await combatResolveBeskyddarePassage(actor,target,eg);
  if(result.barrier.blocked){result.blocked_by_beskyddare=true;result.gm_resolution_required=false;result.healing_pending=false}
 }
 if(typeof combatHideMagicResultPopup==='function')combatHideMagicResultPopup();
 (typeof window!=='undefined'?window.aleaAudio:null)?.spellResult(spellName,rolled.outcome);
 const round=Number(activeCombat.round_number)||1;
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',
  headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'resolved',target_combatant_id:target?.id||null,result,updated_at:new Date().toISOString()})});
 await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
  combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:round,phase:'magic',
  actor_id:actor.id,target_id:target?.id||null,event_type:healing?'spell_heal':'spell_manual',
  message:actor.name_snapshot+' kastar '+spellName+(target?' på '+target.name_snapshot:'')+' · '+combatOutcomeLabel(rolled.outcome)+
   (rolled.success?(result.blocked_by_beskyddare?' · Beskyddare stoppar magin':healing?' · inväntar läkning i resultatkortet':' · SL avgör effekten'):' · ingen automatisk effekt'),
  details:result,player_visible:true
 })});
 // Each successful summon gets its own NPC instance and figure.
 if(result.success&&!result.blocked_by_beskyddare&&
  combatElementalSummonDefinition(spellName)){
  action.status='resolved';action.result=result;
  const created=await combatCreateElementalFromSpell(action.id,{skipReload:true,silent:true});
  if(!created&&globalThis.aleaPlayerTurns)alert('Kastet lyckades men varelsen kunde inte skapas. Kontrollera SLP-mallen under Stridande.');
 }
 await loadActiveCombat(null,{preserveSelectedTarget:true})
}
// SL applies a verified amount for HELA in the current combat. The Expert
// spell registry has no numeric healing formula, so no dice are invented here.
async function combatApplySpellHealing(actionId){
 if(!combatCanManage()||!activeCombat)return;
 const action=combatActions.find(row=>String(row.id)===String(actionId)),result=action?.result;
 if(!action||action.status!=='resolved'||!result?.healing_target_id||result.success!==true||
    result.blocked_by_beskyddare||result.healing_applied===true||result.healing_pending!==true)return;
 const target=combatants.find(row=>String(row.id)===String(result.healing_target_id));
 if(!target){alert('HELA-målet finns inte längre i striden.');return}
 const input=document.getElementById('combatHealAmount-'+action.id),raw=String(input?.value??'').trim(),amount=Number(raw);
 if(!/^\d+$/.test(raw)||!Number.isSafeInteger(amount)||amount<0||amount>9999){
  alert('Ange ett heltal mellan 0 och 9999 för läkningens KP.');return
 }
 const before=Number(target.current_kp),max=Number(target.max_kp);
 if(!Number.isSafeInteger(before)||!Number.isSafeInteger(max)||max<1){
  alert('Målet saknar giltiga KP-värden. Kontrollera KP i kombatantens detaljruta.');return
 }
 const restored=Math.max(0,Math.min(amount,max-before)),after=before+restored;
 const button=document.getElementById('combatHealApply-'+action.id);
 if(button?.disabled)return;
 if(button)button.disabled=true;
 try{
  if(restored>0){
   const rows=await dbJson('combatants?id=eq.'+encodeURIComponent(target.id)+
    '&combat_id=eq.'+encodeURIComponent(activeCombat.id)+
    '&current_kp=eq.'+encodeURIComponent(before)+'&select=id,current_kp,status',{
    method:'PATCH',headers:{'Prefer':'return=representation'},
    body:JSON.stringify({current_kp:after,status:target.status==='dead'?'active':target.status,updated_at:new Date().toISOString()})
   });
   if(!Array.isArray(rows)||rows.length!==1)throw Error('Målets KP har ändrats under tiden. Ladda om striden.');
   target.current_kp=Number(rows[0].current_kp);target.status=rows[0].status
  }
  const next={...result,healing_pending:false,healing_applied:true,effect_applied:true,
   manual_effect:false,gm_resolution_required:false,
   healing_amount:amount,healing_restored:restored,kp_before:before,kp_after:after,kp_max:max};
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+
   '&combat_id=eq.'+encodeURIComponent(activeCombat.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({result:next,updated_at:new Date().toISOString()})
  });
  await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
   combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,
   phase:'magic',actor_id:action.combatant_id,target_id:target.id,event_type:'spell_healing_applied',
   message:'HELA · '+target.name_snapshot+' återfår '+restored+' KP ('+before+' → '+after+' / '+max+')',
   details:{action_id:action.id,healing_amount:amount,healing_restored:restored,kp_before:before,kp_after:after,kp_max:max},
   player_visible:true
  })});
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){
  alert('Kunde inte tillämpa läkningen: '+(error?.message||error));
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }finally{if(button)button.disabled=false}
}

async function combatCastStatusSpell(actor,target,action){
 if(combatCannotAct(actor))throw new Error('Kombatanten kan inte kasta besvärjelser under detta tillstånd.');
 const spellName=combatSupportedStatusSpell(action),eg=Math.max(1,Number(action.source_data?.effect_grade)||1);
 if(!spellName||!combatSpellEffectTargets(actor,action).some(row=>String(row.id)===String(target.id)))throw new Error('Ogiltigt mål för besvärjelsen.');
 if(action.source_data.magic_binding.requires_resistance&&
  (action.source_data.resistance_target_id!==String(target.id)||
   !['resisted','affected'].includes(action.source_data.resistance_decision)))
  throw new Error('SL måste först avgöra motstånd för detta mål.');
 const code=action.source_data.magic_binding.code;
 const effect=combatEffectRegistry.find(row=>row.code===code&&row.active);
 if(!effect)throw new Error('Besvärjelsens effekt saknas i effektregistret.');
 const attributeSpell=action.source_data.magic_binding.attribute_spell===true;
 const attribute=String(action.source_data.effect_attribute||'');
 if(attributeSpell&&(!COMBAT_ATTRIBUTE_SPELL_ATTRIBUTES.includes(attribute)||!Number.isFinite(combatBaseAttribute(target,attribute))))
  throw new Error('Välj en giltig grundegenskap som finns registrerad på målet.');
 const fv=Math.max(1,(Number(action.source_data.spell_fv)||10)-2*((globalThis.aleaGrades?.total(action.source_data)??eg)-1));
 (typeof window!=='undefined'?window.aleaAudio:null)?.play('magic.cast');
 const rolled=await combatExpertRoll(spellName+' · '+actor.name_snapshot+' → '+target.name_snapshot,fv,{kind:'magic',roller:actor,target});
 const cost=combatSpellActualPsyCost(action,rolled.outcome,eg);
 const round=Number(activeCombat.round_number)||1;
 await combatPayForSpell(actor,cost,action);
 const erf=await combatAwardSpellErf(actor,action,rolled.outcome);
 const resisted=rolled.success&&action.source_data.magic_binding.requires_resistance&&action.source_data.resistance_decision==='resisted';
 const result={cast_round:Number(activeCombat.round_number)||1,success:rolled.success,outcome:rolled.outcome,roll:rolled.roll,confirmation_roll:rolled.confirmation_roll,fv,effect_grade:eg,psy_cost:cost,spell_name:spellName,target_id:target.id,resisted,manual_resistance:action.source_data.magic_binding.requires_resistance};
 if(erf)result.erf=erf;
 if(result.outcome==='fumble')await globalThis.aleaMishaps?.resolve(actor,action.source_data,result);
 if(rolled.success&&!resisted){
  result.barrier=await combatResolveBeskyddarePassage(actor,target,eg);
  if(result.barrier.blocked)result.blocked_by_beskyddare=true
 }
 if(typeof combatHideMagicResultPopup==='function')combatHideMagicResultPopup();
 (typeof window!=='undefined'?window.aleaAudio:null)?.spellResult(spellName,rolled.outcome);
 if(rolled.success&&!resisted&&!result.blocked_by_beskyddare&&await combatDeferForAntimagic(actor,action,result,[target.id],'status')){
  await loadActiveCombat(null,{preserveSelectedTarget:true});return
 }
 if(rolled.success&&!resisted&&!result.blocked_by_beskyddare){
  const duration=effect.default_duration_rounds;
  const existing=combatActiveEffects.find(e=>e.combatant_id===target.id&&e.effect_id===effect.id&&e.status==='active'&&
   (!attributeSpell||e.parameters?.attribute===attribute));
  const custom=combatSpellDurationRounds(action);
  // Magi s. 7. S/4 minuter ger 15 sekunder per FV före förlängning.
  const seconds=Number(action.source_data.spell_fv)*15*(1+(action.source_data.duration_eg??0));
  const spellExpiry=attributeSpell?{expires_round:null,expires_at:new Date(Date.now()+seconds*1000).toISOString()}:
   Number.isSafeInteger(custom)&&custom>0?{expires_round:round+custom-1,expires_at:null}:
   duration==null?combatEffectExpiry(effect,round,eg):{expires_round:round+Math.max(1,Number(duration))-1,expires_at:null};
  const body={strength:eg,applied_round:round,...spellExpiry,expiration_condition:effect.expiration_condition||'duration',
   parameters:attributeSpell?{attribute,points_per_eg:1}:{},source_combatant_id:actor.id,source_action_id:action.id,updated_at:new Date().toISOString()};
  if(existing)await dbJson('combatant_effects?id=eq.'+encodeURIComponent(existing.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify(body)});
  else await dbJson('combatant_effects',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({...body,combat_id:activeCombat.id,campaign_id:centralCampaignId,combatant_id:target.id,effect_id:effect.id})});
  result.effect_applied=true;
  if(attributeSpell){result.effect_attribute=attribute;result.attribute_delta=(spellName==='MINSKA'?-eg:eg);result.duration_seconds=seconds}
 }
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'resolved',target_combatant_id:target.id,result,updated_at:new Date().toISOString()})});
 await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:round,phase:'magic',actor_id:actor.id,target_id:target.id,event_type:'spell_effect',message:actor.name_snapshot+' kastar '+spellName+' på '+target.name_snapshot+' · '+combatOutcomeLabel(rolled.outcome),details:result,player_visible:true})});
 // The embedded DEV reload already reads all three effect relations.
 if(!globalThis.aleaCombatFeedback)await combatLoadEffects();
 await loadActiveCombat(null,{preserveSelectedTarget:true})
}
async function combatCastAreaSpell(actor,action){
 if(combatCannotAct(actor))throw new Error('Kan inte kasta under detta tillstånd.');
 const data=action.source_data||{},binding=data.magic_binding;
 const center=data.area_center,radius=Number(data.area_radius??0),eg=Math.max(1,Number(data.effect_grade)||1);
 const stone=binding?.code==='area_stenvagg';
 if(stone){
  const check=combatStonePlan(actor,data);
  if(check.reason)throw Error(check.reason);
 }
 if(binding?.kind!=='area'||!binding.supported||!center||
  !Number.isInteger(radius)||radius<0||radius>15||
  !combatRuntimeHexCells().some(c=>c.q===Number(center.q)&&c.r===Number(center.r)))
  throw new Error('Välj en giltig centrumhex och radie för besvärjelsen.'); if(combatFootprintDistance(actor,center)>combatSpellRangeHexes(actor,action)||!combatHasLineOfSight(actor,center))
  throw new Error('Områdets centrum är inte längre inom räckvidd och fri sikt.');

 const effect=combatEffectRegistry.find(row=>row.code===binding.code&&row.active);
 if(!effect)throw new Error('Områdeseffekten finns inte i registret.');
 const fv=Math.max(1,(Number(data.spell_fv)||10)-2*((globalThis.aleaGrades?.total(action.source_data)??eg)-1));
 (typeof window!=='undefined'?window.aleaAudio:null)?.play('magic.cast');
 const rolled=await combatExpertRoll(data.spell_name+' · '+actor.name_snapshot,fv,{kind:'magic',roller:actor}),cost=combatSpellActualPsyCost(action,rolled.outcome,eg);
 await combatPayForSpell(actor,cost,action);
 const erf=await combatAwardSpellErf(actor,action,rolled.outcome);
 const round=Number(activeCombat.round_number)||1,result={cast_round:round,success:rolled.success,
  outcome:rolled.outcome,roll:rolled.roll,confirmation_roll:rolled.confirmation_roll,fv,
  effect_grade:eg,psy_cost:cost,spell_name:data.spell_name,area_center:center,area_radius:radius};
 if(erf)result.erf=erf;
 if(result.outcome==='fumble')await globalThis.aleaMishaps?.resolve(actor,action.source_data,result);
 if(typeof combatHideMagicResultPopup==='function')combatHideMagicResultPopup();
 (typeof window!=='undefined'?window.aleaAudio:null)?.spellResult(data.spell_name,rolled.outcome);
 if(rolled.success){
  result.barrier=await combatResolveBeskyddarePassage(actor,center,eg);
  if(result.barrier.blocked)result.blocked_by_beskyddare=true
 }
 if(rolled.success&&!result.blocked_by_beskyddare){
  const cubeArea=data.magic_binding?.cube?{effect_id:effect.id,center_q:center.q,center_r:center.r,
    parameters:combatBeskyddareAreaParameters(data,action.id)}:null;
   // The line may only occupy empty ground, so no creature is a target.
   const affected=stone?[]:combatants.filter(row=>!['dead','removed'].includes(row.status)&&
    (cubeArea?combatFootprintCells(row).some(cell=>combatBeskyddareContains(cubeArea,cell)):combatFootprintIntersectsRadius(row,center,radius))).map(row=>row.id);
  if(await combatDeferForAntimagic(actor,action,result,affected,'area')){
   await loadActiveCombat(null,{preserveSelectedTarget:true});return
  }
  const duration=combatSpellDurationRounds(action);
  const area={combat_id:activeCombat.id,campaign_id:centralCampaignId,
    effect_id:effect.id,source_combatant_id:actor.id,center_q:Number(center.q),center_r:Number(center.r),
    radius,applied_round:round,expires_round:data.magic_binding?.cube?null:Number.isSafeInteger(duration)&&duration>0?round+duration-1:null,
    parameters:data.magic_binding?.cube?combatBeskyddareAreaParameters(data,action.id):{damage_on_enter:0,damage_on_stay:0,damage_on_exit:0,source_action_id:action.id}};
  // A bulk PostgREST insert is one transaction for the whole wall.
  const body=stone?globalThis.aleaStoneWall.sections(data,area):area;
  await dbJson('combat_area_effects',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify(body)});
  if(stone)result.wall_sections=body.length;
  result.area_applied=true
 }
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',
  headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'resolved',result,updated_at:new Date().toISOString()})});
 await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
  combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:round,phase:'magic',
  actor_id:actor.id,target_id:null,event_type:'spell_area',
  message:actor.name_snapshot+' kastar '+data.spell_name+' på hex '+center.q+','+center.r+
   ' · '+combatOutcomeLabel(rolled.outcome),details:result,player_visible:true
 })});
 await loadActiveCombat(null,{preserveSelectedTarget:true})
}
function combatPlaySpellAnimation(caster,victim,action){
 // HERMES is visual only. Never block rolls, antimagic, spell cost or damage.
 try{
  const data=action?.source_data||{},name=String(data.spell_name||'').toLocaleUpperCase('sv-SE');
  const key=String(data.spell_key||'');
  const registry=typeof ruleSpells!=='undefined'&&Array.isArray(ruleSpells)?ruleSpells:[];
  const base=value=>String(value||'').toLocaleUpperCase('sv-SE').replace(/\s*\([^)]*\)/g,'').trim();
  const spell=registry.find(x=>(key&&x.spell_key===key)||base(x.name)===base(name));
  if(!spell?.projectile_animation_key&&!spell?.impact_animation_key)return;
  void window.aleaAnimations?.playSequence?.({projectileKey:spell.projectile_animation_key,impactKey:spell.impact_animation_key,from:caster,to:victim});
 }catch(error){console.warn('HERMES: besvärjelseanimation kunde inte spelas',error)}
}
async function combatResolveTestFireball(actor,target,action){
 (typeof window!=='undefined'?window.aleaAudio:null)?.play('magic.cast');
 const spellName=action.source_data?.spell_name||'Eld',eg=Math.max(1,Number(action.source_data?.effect_grade)||1),fv=Math.max(1,(Number(action.source_data?.spell_fv)||10)-2*((globalThis.aleaGrades?.total(action.source_data)??eg)-1)),rolled=await combatExpertRoll(spellName+' · '+actor.name_snapshot+' → '+target.name_snapshot,fv,{kind:'magic',roller:actor,target});
 const outcome=rolled.outcome,success=rolled.success,fullDamage=outcome==='special'||outcome==='perfect';
 const result={cast_round:Number(activeCombat.round_number)||1,success,outcome,roll:rolled.roll,confirmation_roll:rolled.confirmation_roll,fv,effect_grade:eg,psy_cost:combatSpellActualPsyCost(action,outcome,eg),spell_name:spellName,attack_mode:'ranged',full_damage:fullDamage,damage_mode:fullDamage?'full':'roll',rule_engine:'expert_skill',hit_resolved:!success};
 if(typeof combatHideMagicResultPopup==='function')combatHideMagicResultPopup();
 (typeof window!=='undefined'?window.aleaAudio:null)?.spellResult(spellName,outcome);
 await combatPayForSpell(actor,result.psy_cost,action);
 const erf=await combatAwardSpellErf(actor,action,rolled.outcome);
 if(erf)result.erf=erf;
 if(result.outcome==='fumble')await globalThis.aleaMishaps?.resolve(actor,action.source_data,result);
 if(!success)globalThis.aleaEld?.play(action,actor,actor,'fail',eg);
 if(success){
  const allocations=combatMagicTargetAllocations(action);
  const targets=allocations.length?allocations:[{target_id:target.id,eg}];
  result.target_results=[];result.blocked_target_ids=[];
  for(const allocation of targets){
   const victim=combatants.find(c=>String(c.id)===String(allocation.target_id));
   if(!victim)throw new Error('Målet saknas vid magikastet.');
   const gate=await combatResolveBeskyddarePassage(actor,victim,allocation.eg);
   if(gate.checks.length){
    (result.barrier_checks||(result.barrier_checks=[])).push({target_id:victim.id,...gate});
    if(gate.blocked){
     globalThis.aleaEld?.play(action,actor,victim,'block',allocation.eg,gate.checks);
     result.blocked_target_ids.push(String(victim.id));
     result.target_results.push({target_id:victim.id,effect_grade:allocation.eg,blocked_by_beskyddare:true});
    }
   }
  }
  if(result.blocked_target_ids.length===targets.length)result.blocked_by_beskyddare=true;
  const accepted=targets.filter(t=>!result.blocked_target_ids.includes(String(t.target_id)));
  if(accepted.length&&await combatDeferForAntimagic(actor,action,result,accepted.map(t=>t.target_id),'damage'))return;
  for(const allocation of accepted){
   const victim=combatants.find(c=>String(c.id)===String(allocation.target_id));
   if(!victim)throw new Error('Målet saknas vid kastet.');
   const formula=combatMagicDamageFormula(action.source_data,allocation.eg);
   if(!formula)throw new Error('Skadeformeln är inte verifierad för vald effektgrad.');
   if(!globalThis.aleaEld?.play(action,actor,victim,'hit',allocation.eg))
    combatPlaySpellAnimation(actor,victim,action);
   const pseudoWeapon={name:spellName,damage:formula,damage_kind:/^ELD/i.test(spellName)?'fire':'magic',_spell_damage:true};
   const repetitions=combatItemMagicAutomatedCount(action);
   for(let index=1;index<=repetitions;index++){
    const damage=await combatResolveDamage(actor,victim,pseudoWeapon,fullDamage,null,outcome==='perfect');
    result.target_results.push({target_id:victim.id,effect_grade:allocation.eg,repetition:index,effect_multiplier:repetitions,damage});
   }
  }
  result.damage=result.target_results.find(x=>x.damage)?.damage;
  result.hit_resolved=true
 }
 await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({target_combatant_id:target.id,status:'resolved',result,updated_at:new Date().toISOString()})});
 await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,phase:'magic',actor_id:actor.id,target_id:target.id,event_type:'spell_attack',message:actor.name_snapshot+' slungar '+spellName+' mot '+target.name_snapshot+' · T20 '+rolled.roll+' mot FV '+fv+' · '+combatOutcomeLabel(outcome),details:result,player_visible:true})})
}
async function rollCombatTestFireball(actorId,targetId){
 if(combatDiceBusy||!combatCanManage())return;
 const actor=combatants.find(row=>String(row.id)===String(actorId)),target=combatants.find(row=>String(row.id)===String(targetId)),action=combatChosenAction(actor);
 if(!actor||!target||combatCannotAct(actor)||action?.source_data?.casting_spell!==true||action.status!=='planned'||(Number(activeCombat?.round_number)||1)<(Number(action.source_data?.ready_round)||1)||!combatFireballTargets().has(String(target.id)))return;
 const allocations=combatMagicTargetAllocations(action),total=Math.max(1,Number(action.source_data.effect_grade)||1);
 if(allocations.length&&(allocations.reduce((n,t)=>n+t.eg,0)!==total||allocations.some(t=>!combatFireballTargets().has(String(t.target_id))))){
  alert('Fördela samtliga effektgrader mellan giltiga mål före kastet.');return
 }
 if(globalThis.aleaCombatFeedback?.current)return;
 const progress=globalThis.aleaCombatFeedback?.begin(action);
 try{
  const claimed=await dbJson('combat_actions?id=eq.'+encodeURIComponent(action.id)+
   '&combat_id=eq.'+encodeURIComponent(activeCombat.id)+
   '&status=eq.planned&select=id,status',{
   method:'PATCH',headers:{'Prefer':'return=representation'},
   body:JSON.stringify({status:'resolving',updated_at:new Date().toISOString()})
  });
  if(!Array.isArray(claimed)||claimed.length!==1)
   throw new Error('Besvärjelsen hanteras redan av en annan spelare. Ladda om striden.');
  action.status='resolving';
  await combatResolveTestFireball(actor,target,action);
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){
  progress?.clear();
  console.error('Eldklot misslyckades',error);
  alert('Eldklot kunde inte genomföras: '+(error?.message||error));
  await loadActiveCombat(null,{preserveSelectedTarget:true}).catch(console.error)
 }finally{progress?.finish()}
}
function combatCurrentAttackTargets(){
 if(!combatTargetSnapshot)return combatWithTargetSnapshot(combatComputeAttackTargets);
 return combatTargetSnapshot.targets??=combatComputeAttackTargets()
}
function combatComputeAttackTargets(){
 const actor=combatActiveActor(),action=combatChosenAction(actor),def=combatActionDefinition(action);
 if(!actor||combatCannotAct(actor))return new Map();
 if(action?.source_data?.casting_spell===true&&['status','heal'].includes(action.source_data.magic_binding?.kind))return new Map(combatSpellEffectTargets(actor,action).map(target=>[String(target.id),{mode:'magic',distance:combatAxialDistance(actor,target)}]));
 if(action?.source_data?.casting_spell===true&&action?.source_data?.magic_binding?.kind==='damage')return combatFireballTargets(actor,action);
 if(!actor||def?.type!=='attack'||action?.status!=='planned')return new Map();
 const mode=def.mode||action?.source_data?.mode||'auto';
 const selected=combatActionWeapon(actor,action,mode);
 const weapons=selected?[selected]:combatAttackWeaponOptions(actor,mode);
 const out=new Map();
 weapons.forEach(weapon=>{
  const targets=combatPossibleAttackTargets(actor,mode,weapon);
  targets.forEach((info,id)=>{
   const current=out.get(id),entry={
    ...info,
    weapon_keys:[...(current?.weapon_keys||[]),combatWeaponKey(weapon)],
    weapon_names:[...(current?.weapon_names||[]),weapon.name||'Vapen']
   };
   if(!current||info.maxRange>current.maxRange)out.set(id,entry);
   else out.set(id,{...current,weapon_keys:entry.weapon_keys,weapon_names:entry.weapon_names})
  })
 });
 return out
}
// With no action, return the stored balance used by the movement RPC.
// For turn displays, a move followed by an attack costs
// at least half the movement. A miss or parry still spends that attack.
function combatMovementBudget(combatant,action){
 if(!combatant)return 0;
 const remaining=combatNumber(combatant.movement_remaining,null);
 const maximum=combatNumber(combatant.movement_max,0);
 const balance=Math.max(0,remaining==null?maximum:remaining);
 if(combatAttackSpentHalfMove(action))
  return Math.min(balance,maximum-combatHalfMoveLimit(combatant));
 return balance
}
function combatMovementMaximum(combatant){
 return Math.max(0,combatNumber(combatant?.movement_max,0))
}
function combatMovementSpent(combatant){
 const maximum=combatMovementMaximum(combatant);
 return Math.max(0,maximum-combatMovementBudget(combatant))
}
function combatHalfMoveLimit(combatant){
 return Math.floor(combatMovementMaximum(combatant)/2)
}
function combatDestinationKeepsAction(combatant,pathCost){
 if(!combatant||pathCost==null)return false;
 return combatMovementSpent(combatant)+Number(pathCost)<=combatHalfMoveLimit(combatant)
}
function combatReachableHexes(combatant,cells){
 const stage=globalThis.aleaPrometheus?.measurement?.stage;
 const start=stage&&performance.now();
 const result=combatFindReachableHexes(combatant,cells||combatRuntimeHexCells());
 if(stage)stage('reach',start);
 return result
}
function combatFindReachableHexes(combatant,cells){
 const cellByKey=new Map();
 for(const cell of cells)cellByKey.set(cell.key,cell);
 const adventureTerrain=typeof window==='undefined'?null:window.aleaAdventureCombatTerrain;
 const out=new Map(),predecessors=new Map();
 out.predecessors=predecessors;
 if(!combatant||combatCannotMove(combatant)||activeCombat?.phase!=='movement')return out;
 const startQ=Number(combatant.q)||0,startR=Number(combatant.r)||0,startKey=startQ+','+startR;
 const budget=combatMovementAllowance(combatant),flight=combatFlightCapabilities(combatant,true);
 const adjacentOnly=globalThis.aleaPlayerTurns?.adjacentOnly;
 const shortRoutes=globalThis.aleaPlayerTurns?.shortRoutes;
 if(globalThis.aleaJordvag?.enabled(combatant)){
  return globalThis.aleaJordvag.routes(combatant,cellByKey,budget,flight.ignore_terrain,{
   round:activeCombat.round_number,remaining:combatJordvagRemaining(combatant),neighbors:combatHexNeighbors,
   occupied:combatMovementOccupied,mental:combatMentalMovementAllowed,cells:combatFootprintCells,air:combatAirCorridor
  });
 }
 // Keep transit nodes in the search tree, but never offer them as destinations.
 const distances=new Map([[startKey,0]]);
 if(!cellByKey.has(startKey))return out;
 // Scope occupancy to this search. The overlay still gets visible rows
 // only, while this validator honours every footprint in the local roster.
 const occupied=cellByKey.occupied=new Set();
 if(typeof combatants!=='undefined')for(const other of combatants){
  if(other.status==='removed'||String(other.id)===String(combatant.id||''))continue;
  for(const c of combatFootprintCells(other))occupied.add(combatFootprintKey(c));
 }
 // Ordinary paths have integer costs of one or two. FIFO cost buckets
 // preserve the stable tie order without sorting the frontier at each hex.
 // Rotate once per search. This private grid and its candidate footprint
 // are discarded together. Only keys, costs and predecessors leave the loop.
 const offsets=combatFootprintCells(combatant,0,0);
 const footprint=cellByKey.placement=offsets.map(()=>({q:0,r:0}));
 const frontier=[[startKey]];
 out.set(startKey,0);
 out.checkedOccupancy=true;
 for(let cost=0;cost<frontier.length&&cost<budget;cost++)for(const currentKey of frontier[cost]||[]){
  if(cost!==distances.get(currentKey))continue;
  const [q,r]=currentKey.split(',').map(Number);
  for(const [nq,nr] of combatHexNeighbors(q,r)){
   const key=nq+','+nr,cell=cellByKey.get(key);
   // Every step costs at least one. Skip expensive footprint and wall tests
   // when even an unobstructed step cannot improve the recorded path.
   const known=distances.get(key);
   if(known!=null&&known<=cost+1)continue;
   for(let i=0;i<offsets.length;i++){
    footprint[i].q=nq+offsets[i].q;
    footprint[i].r=nr+offsets[i].r;
   }
   if(!cell||!combatFootprintCanStand(combatant,nq,nr,undefined,cellByKey,flight.ignore_terrain))continue;
   // Each occupied hex crosses an edge, including the ones away from the anchor.
   if(adventureTerrain&&footprint.some(c=>adventureTerrain.step(c.q+q-nq,c.r+r-nr,c.q,c.r)===false))continue;
   if(!combatMentalMovementAllowed(combatant,{q,r},{q:nq,r:nr}))continue;
   const stepCost=flight.ignore_terrain?1:footprint.some(c=>cellByKey.get(combatFootprintKey(c))?.movement_mode==='difficult')?2:1;
   const nextCost=cost+stepCost;
   if(nextCost>budget)continue;
   if(known==null||nextCost<known){
    distances.set(key,nextCost);
    if(!footprint.some(c=>cellByKey.get(combatFootprintKey(c)).movement_mode==='blocked'))out.set(key,nextCost);
    predecessors.set(key,currentKey);
    // Bound the pilot by legs, not cost. A difficult first step may cost two.
    if(!adjacentOnly&&(!shortRoutes||currentKey===startKey))(frontier[nextCost]??=[]).push(key)
   }
  }
 }
 return out
}
// The preview already computed all paths in this render. Confirmation and
// incoming commands always use a fresh search on the current board.
function combatMovementHexPath(combatant,q,r,reachable=combatReachableHexes(combatant)){
 const start=(Number(combatant.q)||0)+','+(Number(combatant.r)||0);
 const goal=Number(q)+','+Number(r);
 if(!reachable.has(goal)||goal===start)return null;
 if(reachable.routes)return reachable.routes.get(goal)||null;
 const keys=[],seen=new Set();
 let key=goal;
 while(key!==start){
  if(seen.has(key)||keys.length>160)return null;
  seen.add(key);keys.push(key);key=reachable.predecessors.get(key);
  if(!key)return null
 }
 keys.reverse();
 return {path:keys.map(k=>{const [q,r]=k.split(',').map(Number);return {q,r}}),cost:reachable.get(goal)}
}
function combatEnteredHexKeys(actor,path,startQ=actor?.q,startR=actor?.r){
 const entered=new Set(),steps=Array.isArray(path)?path:[];
 let previous=new Set(combatFootprintCells(actor,Number(startQ),Number(startR)).map(combatFootprintKey));
 for(const step of steps){
  const currentCells=combatFootprintCells(actor,Number(step.q),Number(step.r));
  const current=new Set(currentCells.map(combatFootprintKey));
  currentCells.forEach(cell=>{const key=combatFootprintKey(cell);if(!previous.has(key))entered.add(key)});
  previous=current
 }
 return entered
}
async function combatTriggerHexEvents(actor,path,startQ,startR){
 if(!actor||!activeCombat?.id||!combatHexTriggers.length)return;
 const entered=combatEnteredHexKeys(actor,path,startQ,startR);
 if(!entered.size)return;
 const round=Number(activeCombat.round_number)||1;
 for(const trigger of combatHexTriggers){
  if(trigger.event_type!=='gm_hex_trigger'||trigger.details?.trigger_status!=='armed')continue;
  const triggerHexes=(Array.isArray(trigger.details?.trigger_hexes)?trigger.details.trigger_hexes:[])
   .map(cell=>({q:Number(cell?.q),r:Number(cell?.r)})).filter(cell=>Number.isInteger(cell.q)&&Number.isInteger(cell.r));
  const touched=triggerHexes.filter(cell=>entered.has(cell.q+','+cell.r));
  if(!touched.length)continue;
  try{
   const rows=await dbJson('combat_log?id=eq.'+encodeURIComponent(trigger.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&event_type=eq.gm_hex_trigger&details->>trigger_status=eq.armed&select=id',{
    method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({
     event_type:'gm_event_pending',round_number:round,phase:activeCombat.phase||'movement',player_visible:false,
     details:{scope:'gm',queue_status:'pending',due_round:round,source:'hex_trigger',trigger_status:'triggered',
      trigger_hexes:triggerHexes,entered_hexes:touched,triggered_by:actor.id,triggered_by_name:actor.name_snapshot||'Stridande',
      triggered_at:new Date().toISOString()}
    })
   });
   if(Array.isArray(rows)&&rows.some(row=>String(row.id)===String(trigger.id)))trigger.event_type='gm_event_pending'
  }catch(error){
   console.error('Hexutlösaren kunde inte läggas i händelsekön',error);
   alert('Förflyttningen sparades, men en hexutlösare kunde inte köas: '+(error?.message||error))
  }
 }
}
async function combatRecordFullMoveAction(combatant){
 if(!combatant||!activeCombat||combatSpellAttemptThisRound(combatant))return;
 const existing=combatChosenAction(combatant),def=COMBAT_PRIMARY_ACTIONS.find(item=>item.key==='move_full');
 if(!def)return;
 const round=Number(activeCombat.round_number)||1;
 const payload={
  phase:activeCombat.phase||'movement',action_type:'move',slot_key:'primary',
  source_data:{action_key:'move_full',label:'Full förflyttning',mode:'full',auto_wait:true},
  target_combatant_id:null,status:'resolved',
  sequence:Math.max(0,(combatNumber(combatant.state?.initiative_rank,1)||1)-1),
  result:{movement_spent:combatMovementSpent(combatant),wait_rest_of_turn:true},
  player_visible:true
 };
 if(existing){
  await dbJson('combat_actions?id=eq.'+encodeURIComponent(existing.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({...payload,updated_at:new Date().toISOString()})
  })
 }else{
  await dbJson('combat_actions',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
   combat_id:activeCombat.id,campaign_id:centralCampaignId,combatant_id:combatant.id,
   round_number:round,...payload,created_by:activeUser()?.id||null
  })})
 }
}
async function commitCombatMovementPlan(){
 const actor=combatMovementPlanningActor(),plan=combatMovementPlan;
 if(combatMovementCommitting||!actor||!plan||!combatCanPlanMovement(actor))return;
 const q=Number(plan.q),r=Number(plan.r),cost=Number(plan.cost)||0;
 if(cost<=0||(!globalThis.aleaJordvag?.enabled(actor)&&!combatFootprintCanStand(actor,q,r)))return;
 const route=combatMovementHexPath(actor,q,r);
 if(!route||route.cost!==cost||plan.overflight!==combatFlightCapabilities(actor,true).ignore_terrain){
  alert('Förflyttningen har ändrats. Välj målet igen.');return false
 }
 const fromQ=Number(actor.q)||0,fromR=Number(actor.r)||0;
 combatMovementCommitting=true;
 try{
  await window.combatUndoBeforeActorAction?.();
  const moved=await dbJson('rpc/alea_move_multhex',{
   method:'POST',headers:{'Prefer':'return=representation'},
   body:JSON.stringify({p_combatant_id:actor.id,p_from_q:fromQ,p_from_r:fromR,
    p_expected_remaining:combatMovementBudget(actor),
    p_path:route.path.map((h,i)=>i===0?{...h,overflight:plan.overflight,expected_cost:cost}:h)})
  });
  if(!moved||String(moved.id)!==String(actor.id))
   throw new Error('Kombatanten har redan flyttats eller fått ändrad förflyttning. Ladda om striden.');
  actor.q=Number(moved.q);actor.r=Number(moved.r);actor.movement_remaining=Number(moved.movement_remaining);
  actor.current_kp=moved.current_kp;actor.status=moved.status;
  if(actor.status!=='dead'&&combatMovementHasUsedMoreThanHalf(actor))await combatRecordFullMoveAction(actor);
  combatMovementAnimation=window.aleaGmBattle?.played(moved)?null:{combatantId:String(actor.id),fromQ,fromR,toQ:actor.q,toR:actor.r};
  combatMovementPlan=null;
  if(moved.interrupted)route.path=route.path.slice(0,route.path.findIndex(h=>h.q===actor.q&&h.r===actor.r)+1);
  await combatTriggerHexEvents(actor,route.path,fromQ,fromR);
  if(window.aleaGmBattle&&!moved.interrupted)await window.aleaGmBattle.reload(actor.combat_id,{actor:actor.id,move:moved});
  else await loadActiveCombat();
  if(moved.interrupted)alert('Förflyttningen avbröts eftersom kombatanten nedkämpades i ett effektområde.');
  return true
 }catch(error){
  console.error('Kunde inte låsa förflyttning',error);
  alert('Kunde inte låsa förflyttningen: '+(error?.message||error))
 }finally{
  combatMovementCommitting=false
 }
}
async function moveActiveCombatantToHex(q,r){
 const actor=combatActiveActor();if(!actor)return;
 if(!combatIsMovementPlanning(actor)){
  combatMovementPlan={combatantId:String(actor.id),startQ:Number(actor.q)||0,startR:Number(actor.r)||0,q:Number(actor.q)||0,r:Number(actor.r)||0,cost:0}
 }
 if(!combatSetMovementPreview(q,r,{render:false}))return;
 return commitCombatMovementPlan()
}
function combatAnimateCommittedMovement(){
 const move=combatMovementAnimation;if(!move)return;
 const g=combatRuntimeGeometry();if(!g)return;
 const token=document.querySelector('#combatPage .combat-token-group[data-token-id="'+CSS.escape(String(move.combatantId))+'"]');
 if(!token)return;
 combatMovementAnimation=null;
 const fromX=g.xPitch*(Number(move.fromQ)+Number(move.fromR)/2)+g.offsetX;
 const fromY=g.rowPitch*Number(move.fromR)+g.offsetY;
 const toX=g.xPitch*(Number(move.toQ)+Number(move.toR)/2)+g.offsetX;
 const toY=g.rowPitch*Number(move.toR)+g.offsetY;
 const dx=fromX-toX,dy=fromY-toY;
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return;
 token.animate([
  {transform:'translate('+dx+'px,'+dy+'px)',filter:'brightness(1.22)',offset:0},
  {transform:'translate('+(dx*.28)+'px,'+(dy*.28)+'px)',filter:'brightness(1.12)',offset:.58},
  {transform:'translate('+(dx*.09)+'px,'+(dy*.09)+'px)',filter:'brightness(1.05)',offset:.82},
  {transform:'translate('+(dx*.025)+'px,'+(dy*.025)+'px)',filter:'brightness(1.02)',offset:.94},
  {transform:'translate(0,0)',filter:'brightness(1)',offset:1}
 ],{duration:780,easing:'linear',fill:'both'})
}
function combatHexPoints(x,y,size){
 let pts=[];for(let i=0;i<6;i++){let a=(Math.PI/180)*(60*i-30);pts.push((x+size*Math.cos(a)).toFixed(1)+','+(y+size*Math.sin(a)).toFixed(1))}return pts.join(' ')
}
const COMBAT_MAP_MIN_ZOOM=1,COMBAT_MAP_MAX_ZOOM=8;

function combatMapPresetViewport(g,actor,radius){
 if(!g||!actor||![3,6].includes(radius))return null;
 const q=Number(actor.q),r=Number(actor.r);
 if(!Number.isFinite(q)||!Number.isFinite(r))return null;
 // Axial hex coordinates: fit all six corners of the requested hex radius.
 const centerX=g.xPitch*(q+r/2)+g.offsetX,centerY=g.rowPitch*r+g.offsetY;
 const margin=.75;
 const width=(radius+margin)*2*g.xPitch,height=(radius+margin)*2*g.rowPitch;
 const zoom=Math.max(COMBAT_MAP_MIN_ZOOM,Math.min(COMBAT_MAP_MAX_ZOOM,g.width/width,g.height/height));
 const viewportWidth=g.width/zoom,viewportHeight=g.height/zoom;
 return{zoom,x:centerX-viewportWidth/2,y:centerY-viewportHeight/2}
}
function combatMapPresetActorPosition(actor){
 return actor?String(actor.id)+'|'+Number(actor.q)+','+Number(actor.r):''
}
function combatMapRecenterPreset(g){
 if(!g||!['near','medium'].includes(combatMapPreset))return;
 const actor=combatActiveActor(),key=combatMapPresetActorPosition(actor);
 if(!actor||!key||key===combatMapPresetActorKey)return;
 const view=combatMapPresetViewport(g,actor,combatMapPreset==='near'?3:6);
 if(!view)return;
 combatMapView=view;combatMapPresetActorKey=key
}
function combatMapSetPreset(preset){
 if(!['near','medium','large'].includes(preset))return;
 if(preset==='large'){combatMapResetView();return}
 const g=combatMapViewGeometry(),actor=combatActiveActor();
 if(!g||!actor)return;
 combatMapEnsureView(g);
 const view=combatMapPresetViewport(g,actor,preset==='near'?3:6);
 if(!view)return;
 combatMapPreset=preset;
 combatMapPresetActorKey=combatMapPresetActorPosition(actor);
 combatMapView=view;
 combatMapPan=null;combatMapPointers.clear();combatMapPinch=null;
 combatMapEnsureView(g);
 combatMapApplyView(true)
}
function combatMapSyncPresetButtons(){
 const active=combatActiveActor();
 document.querySelectorAll('#combatPage .combat-map-preset').forEach(button=>{
  const selected=button.dataset.mapPreset===combatMapPreset;
  button.classList.toggle('selected',selected);
  if(button.getAttribute('aria-pressed')!==String(selected))button.setAttribute('aria-pressed',String(selected));
  const disabled=button.dataset.mapPreset!=='large'&&!active;
  if(button.disabled!==disabled)button.disabled=disabled;
 })
}

function combatMapViewGeometry(){
 return combatRuntimeGeometry()
}
function combatMapEnsureView(g){
 if(!g)return;
 const key=String(activeCombat?.id||'')+'|'+String(combatActiveSceneId()||'')+'|'+g.width+'x'+g.height;
 if(combatMapViewKey!==key){
  combatMapViewKey=key;
  combatMapView={zoom:1,x:0,y:0};
  combatMapPreset='large';combatMapPresetActorKey='';
  combatMapPan=null;combatMapPointers.clear();combatMapPinch=null
 }
 combatMapRecenterPreset(g);
 const zoom=Math.max(1,Math.min(COMBAT_MAP_MAX_ZOOM,Number(combatMapView.zoom)||1));
 const width=g.width/zoom,height=g.height/zoom;
 combatMapView.zoom=zoom;
 combatMapView.x=Math.max(0,Math.min(g.width-width,Number(combatMapView.x)||0));
 combatMapView.y=Math.max(0,Math.min(g.height-height,Number(combatMapView.y)||0))
}
function combatMapViewBox(g=combatMapViewGeometry()){
 if(!g)return{x:0,y:0,width:1,height:1};
 combatMapEnsureView(g);
 return{x:combatMapView.x,y:combatMapView.y,width:g.width/combatMapView.zoom,height:g.height/combatMapView.zoom}
}
function combatMapApplyView(glide){
 const svg=document.querySelector('#combatPage .combat-map-svg'),g=combatMapViewGeometry();
 if(!svg||!g)return;
 // The projection eases discrete camera commands. Wheel, pinch and drag
 // remain synchronous and can interrupt before the next submission.
 if(svg.prometheusProjection&&typeof glide==='boolean')svg.prometheusGlide=glide;
 const view=combatMapViewBox(g);
 const box=view.x+' '+view.y+' '+view.width+' '+view.height;
 if(svg.getAttribute?.('viewBox')!==box)svg.setAttribute('viewBox',box);
 const label=$('combatMapZoomLabel'),text=Math.round(combatMapView.zoom*100)+'%';
 if(label&&label.textContent!==text)label.textContent=text;
 svg.classList.toggle('zoomed',combatMapView.zoom>1.001);
 combatMapSyncPresetButtons()
}
function combatMapZoomAt(clientX,clientY,nextZoom,fromX=clientX,fromY=clientY){
 const svg=document.querySelector('#combatPage .combat-map-svg'),g=combatMapViewGeometry();
 if(!svg||!g)return;
 const projection=svg.prometheusProjection;
 if(projection&&projection.mode!=='fight')return;
 combatMapEnsureView(g);
 const old=combatMapViewBox(g);
 const zoom=Math.max(1,Math.min(COMBAT_MAP_MAX_ZOOM,Number(nextZoom)||1));
 const width=g.width/zoom,height=g.height/zoom;
 if(projection){
  // Solve pan and zoom together on the ground plane. The projected SVG's
  // bounding box is not a map scale, and that scale changes with depth.
  let dx=0,dy=0;
  if(clientX!=null&&clientY!=null){
   const before=projection.point(fromX,fromY);
   const after=projection.point(clientX,clientY,zoom/combatMapView.zoom);
   if(!before||!after)return;
   dx=before.x-after.x;dy=before.y-after.y;
   if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
  }
  combatMapView.x=old.x+(old.width-width)/2+dx;
  combatMapView.y=old.y+(old.height-height)/2+dy
 }else{
  const rect=svg.getBoundingClientRect();
  if(rect.width<=0||rect.height<=0)return;
  const px=Math.max(0,Math.min(1,(clientX-rect.left)/rect.width));
  const py=Math.max(0,Math.min(1,(clientY-rect.top)/rect.height));
  const anchorX=old.x+px*old.width,anchorY=old.y+py*old.height;
  combatMapView.x=anchorX-px*width;
  combatMapView.y=anchorY-py*height
 }
 combatMapView.zoom=zoom;
 combatMapPreset=null;combatMapPresetActorKey='';
 combatMapEnsureView(g);
 combatMapApplyView(clientX==null&&clientY==null)
}
function combatMapZoomStep(direction){
 const svg=document.querySelector('#combatPage .combat-map-svg');if(!svg)return;
 const factor=direction>0?1.25:0.8;
 if(svg.prometheusProjection)return combatMapZoomAt(null,null,combatMapView.zoom*factor);
 const rect=svg.getBoundingClientRect();
 combatMapZoomAt(rect.left+rect.width/2,rect.top+rect.height/2,combatMapView.zoom*factor)
}
function combatMapResetView(){
 combatMapView={zoom:1,x:0,y:0};combatMapPreset='large';combatMapPresetActorKey='';
 combatMapPan=null;combatMapPointers.clear();combatMapPinch=null;
 combatMapApplyView(true)
}
function combatMapCombatantCenters(g=combatMapViewGeometry()){
 if(!g)return[];
 return (combatants||[]).filter(c=>c&&c.status!=='removed').map(c=>{
  const isPlanning=combatIsMovementPlanning(c)&&!globalThis.aleaPlayerTurns?.keepOrigin&&!globalThis.aleaGmBattle?.keepOrigin;
  const q=isPlanning&&combatMovementPlan?Number(combatMovementPlan.q):Number(c.q);
  const r=isPlanning&&combatMovementPlan?Number(combatMovementPlan.r):Number(c.r);
  if(!Number.isFinite(q)||!Number.isFinite(r))return null;
  return{
   x:g.xPitch*(q+r/2)+g.offsetX,
   y:g.rowPitch*r+g.offsetY
  }
 }).filter(Boolean)
}
function combatMapFitCombatants(){
 const svg=document.querySelector('#combatPage .combat-map-svg'),g=combatMapViewGeometry();
 if(!svg||!g)return;
 const points=combatMapCombatantCenters(g);
 if(!points.length){combatMapResetView();return}
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 const marginX=g.xPitch,marginY=g.rowPitch;
 const minX=Math.min(...xs)-marginX,maxX=Math.max(...xs)+marginX;
 const minY=Math.min(...ys)-marginY,maxY=Math.max(...ys)+marginY;
 const boundsWidth=Math.max(g.xPitch*2,maxX-minX);
 const boundsHeight=Math.max(g.rowPitch*2,maxY-minY);
 const zoomX=g.width/boundsWidth,zoomY=g.height/boundsHeight;
 const zoom=Math.max(COMBAT_MAP_MIN_ZOOM,Math.min(COMBAT_MAP_MAX_ZOOM,zoomX,zoomY));
 const viewWidth=g.width/zoom,viewHeight=g.height/zoom;
 const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
 combatMapView.zoom=zoom;
 combatMapView.x=centerX-viewWidth/2;
 combatMapView.y=centerY-viewHeight/2;
 combatMapPreset=null;combatMapPresetActorKey='';
 combatMapPan=null;combatMapPointers.clear();combatMapPinch=null;
 combatMapEnsureView(g);
 combatMapApplyView(true)
}

function combatMapWheel(event){
 event.preventDefault();
 const factor=Math.exp(-event.deltaY*.0014);
 combatMapZoomAt(event.clientX,event.clientY,combatMapView.zoom*factor)
}
function combatMapTouchGate(event){
 if((event.touches?.length||0)>=2&&event.cancelable)event.preventDefault()
}
function combatMapDoubleClick(event){
 const actor=combatMovementPlanningActor();
 if(!actor)return combatMapResetView();
 // Desktop double-clicking a reachable hex is the shortcut for select + move.
 if(combatMapLastPointerType!=='mouse')return combatMapResetView();
 event?.preventDefault?.();event?.stopPropagation?.();
 if(combatMovementCommitting||combatGmPlacementId||combatAreaPlacementActive)return;
 if(event?.target?.closest?.('.combat-token-group'))return;
 let q,r;
 const polygon=event?.target?.closest?.('polygon.combat-hex.move-reachable');
 if(polygon){
  q=Number(polygon.dataset.q);r=Number(polygon.dataset.r)
 }else{
  // A single-click preview may have replaced the original SVG/polygon.
  // Locate the double-click in map coordinates, but reject clicks outside a hex.
  const point=combatSvgPoint(event,event.currentTarget);
  const cell=combatNearestRuntimeCell(point),g=combatRuntimeGeometry();
  if(!point||!cell||!g)return;
  const radius=g.size*.97,dx=Math.abs(point.x-cell.x),dy=Math.abs(point.y-cell.y);
  if(dy>radius||dx>(dy<=radius/2?Math.sqrt(3)*radius/2:Math.sqrt(3)*(radius-dy)))return;
  q=cell.q;r=cell.r
 }
 if(!Number.isFinite(q)||!Number.isFinite(r))return;
 combatMovementLastClick=null;
 if(!combatSetMovementPreview(q,r,{render:false}))return;
 return commitCombatMovementPlan()
}
function combatMapPointerDown(event){
 if(event.button!=null&&event.button!==0&&event.pointerType!=='touch')return;
 combatMapLastPointerType=event.pointerType||'mouse';
 if(combatMovementDrag)return;
 if(event.target?.closest?.('.combat-token-group')){combatMovementLastClick=null;return}
 if(!event.target?.closest?.('.combat-hex.move-reachable'))combatMovementLastClick=null;
 const projection=event.currentTarget?.prometheusProjection;
 if(projection&&projection.mode!=='fight')return;
 combatMapPointers.set(event.pointerId,{x:event.clientX,y:event.clientY,pointerType:event.pointerType||'mouse'});
 const svg=event.currentTarget;
 if(event.pointerType==='touch'){
  combatMapPan=null;
  if(combatMapPointers.size<2)return;
  if(combatMapPointers.size===2){
   for(const pointerId of combatMapPointers.keys()){
    try{svg.setPointerCapture?.(pointerId)}catch(_error){}
   }
   const pts=[...combatMapPointers.values()];
   const dx=pts[1].x-pts[0].x,dy=pts[1].y-pts[0].y;
   const centerX=(pts[0].x+pts[1].x)/2,centerY=(pts[0].y+pts[1].y)/2;
   combatMapPinch={distance:Math.max(1,Math.hypot(dx,dy)),zoom:combatMapView.zoom,centerX,centerY,lastCenterX:centerX,lastCenterY:centerY};
   if(event.cancelable)event.preventDefault()
  }
  return
 }
 // Do not capture on mouse-down: the destination polygon must receive its click.
 combatMapPan={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,lastX:event.clientX,lastY:event.clientY,moved:false}
}
function combatMapPointerMove(event){
 if(combatMovementDrag){combatMovementDragMove(event);return}
 const tracked=combatMapPointers.get(event.pointerId);
 if(!tracked)return;
 combatMapPointers.set(event.pointerId,{x:event.clientX,y:event.clientY,pointerType:tracked.pointerType||event.pointerType||'mouse'});
 const svg=event.currentTarget,g=combatMapViewGeometry();if(!g)return;
 const projection=svg.prometheusProjection;
 if(projection&&projection.mode!=='fight')return;
 if(combatMapPointers.size>=2){
  event.preventDefault();
  const pts=[...combatMapPointers.values()].slice(0,2);
  const dx=pts[1].x-pts[0].x,dy=pts[1].y-pts[0].y,distance=Math.max(1,Math.hypot(dx,dy));
  const centerX=(pts[0].x+pts[1].x)/2,centerY=(pts[0].y+pts[1].y)/2;
  if(!combatMapPinch)combatMapPinch={distance,zoom:combatMapView.zoom,centerX,centerY,lastCenterX:centerX,lastCenterY:centerY};
  const fromX=combatMapPinch.lastCenterX??centerX,fromY=combatMapPinch.lastCenterY??centerY;
  if(!projection){
   const rect=svg.getBoundingClientRect(),view=combatMapViewBox(g);
   if(rect.width>0&&rect.height>0){
    combatMapView.x-=(centerX-fromX)*(view.width/rect.width);
    combatMapView.y-=(centerY-fromY)*(view.height/rect.height);
    combatMapEnsureView(g)
   }
  }
  combatMapPinch.lastCenterX=centerX;combatMapPinch.lastCenterY=centerY;
  combatMapZoomAt(centerX,centerY,combatMapPinch.zoom*(distance/combatMapPinch.distance),fromX,fromY);
  combatMapSuppressClickUntil=Date.now()+450;
  return
 }
 if((tracked.pointerType||event.pointerType)==='touch')return;
 const pan=combatMapPan;
 if(!pan||pan.pointerId!==event.pointerId)return;
 const dx=event.clientX-pan.lastX,dy=event.clientY-pan.lastY;
 if(!pan.moved&&Math.abs(event.clientX-pan.startX)+Math.abs(event.clientY-pan.startY)>5){
  pan.moved=true;
  combatMovementLastClick=null;
  // Capture only after a genuine pan starts, so ordinary hex clicks are not retargeted to the SVG.
  try{svg.setPointerCapture?.(event.pointerId)}catch(_error){}
 }
 pan.lastX=event.clientX;pan.lastY=event.clientY;
 if(!pan.moved)return;
 event.preventDefault();
 if(projection){
  combatMapZoomAt(event.clientX,event.clientY,combatMapView.zoom,event.clientX-dx,event.clientY-dy);
  combatMapSuppressClickUntil=Date.now()+350;
  return
 }
 const rect=svg.getBoundingClientRect(),view=combatMapViewBox(g);
 if(rect.width<=0||rect.height<=0)return;
 combatMapView.x-=dx*(view.width/rect.width);
 combatMapView.y-=dy*(view.height/rect.height);
 combatMapPreset=null;combatMapPresetActorKey='';
 combatMapEnsureView(g);
 combatMapApplyView();
 combatMapSuppressClickUntil=Date.now()+350
}
function combatMapPointerEnd(event){
 if(combatMovementDrag){combatMovementDragEnd(event);return}
 const svg=event.currentTarget;
 combatMapPointers.delete(event.pointerId);
 try{svg.releasePointerCapture?.(event.pointerId)}catch(_error){}
 if(combatMapPan?.pointerId===event.pointerId){
  if(combatMapPan.moved)combatMapSuppressClickUntil=Date.now()+350;
  combatMapPan=null
 }
 if(combatMapPointers.size<2)combatMapPinch=null;
 if(combatMapPointers.size===1){
  const [id,pt]=[...combatMapPointers.entries()][0];
  combatMapPan=pt.pointerType==='touch'
   ?null
   :{pointerId:id,startX:pt.x,startY:pt.y,lastX:pt.x,lastY:pt.y,moved:false}
 }
}
function combatMovementHitTargetsHtml(cells,reachable,planningActor,originKey,g){
 if(!planningActor)return '';
 // Hit targets are drawn ABOVE the preview miniature: after the first click
 // the active miniature moves over the destination and otherwise steals click #2.
 // The shapes have no visible paint, so existing terrain and token art stay intact.
 return cells.filter(cell=>cell.key!==originKey&&reachable.get(cell.key)>0&&
  (reachable.checkedOccupancy||!combatMovementOccupied(planningActor,cell.q,cell.r)))
  .map(cell=>'<polygon class="combat-hex move-reachable combat-movement-hit" data-q="'+cell.q+'" data-r="'+cell.r+
   '" style="fill:transparent;stroke:none;pointer-events:all;cursor:pointer" onclick="previewCombatMovementToHex(event,'+
   cell.q+','+cell.r+')" points="'+combatHexPoints(cell.x,cell.y,g.size*.97)+
   '"><title>Förflytta till '+cell.q+','+cell.r+' · dubbelklicka för att genomföra</title></polygon>').join('')
}
// The tactical overlay redraws the tokens and both columns on each confirmed
// turn. Reuse only unchanged base polygons, never actors, discovery or effects.
// The newly generated markup remains the authority, including every title,
// movement cost, click target, wall and occupancy flag.
const combatHexLayers=new WeakMap();
function combatHexLayer(body,gm){
 if(!gm||body.prometheusMask||activeCombat.status!=='active'||!globalThis.aleaPrometheus||globalThis.ALEA_SUPABASE_CONFIG?.name!=='development'||
    !globalThis.matchMedia?.('(min-width:1024px)').matches||
    typeof MutationObserver==='undefined')return;
 // Separate Bystrid boards have their own viewBox outside the room overlay.
 // Only the prepared DEV maps receive a GAIA foundation.
 const root=body.ownerDocument?.documentElement.classList;
 const overlay=root?.contains('adventure-tactical-overlay');
 const foundation=overlay?null:body.gaia;
 if(!overlay&&(!foundation||!root?.contains('adventure-encounter-document')||
    activeCombat.settings?.position_scope!=='battle'||combatMovementDrag||combatMapPointers.size))return;
 const viewer=combatBoardViewer(),battle=activeCombat.id,campaign=centralCampaignId,map=activeCombat.map_id;
 if(!overlay&&(!viewer||!battle||!map||!campaign||activeCombat.campaign_id!==campaign))return;
 const group=body.querySelector('.combat-map-svg [data-combat-grid]');
 const previous=group&&combatHexLayers.get(group);
 const reusable=previous&&previous.viewer===viewer&&previous.battle===battle&&
   previous.campaign===campaign&&previous.map===map&&previous.foundation===foundation;
 return {group,previous:reusable?previous:null,viewer,battle,campaign,map,foundation};
}
// A local route preview changes classes on a few polygons. Replace exactly
// those polygons from authoritative markup, even if the two server reads are
// identical. Any structural edit still requires the complete grid.
function combatGridMutations(state,group,records){
 for(const change of records){
  if(change.type!=='attributes'||change.attributeName!=='class'||change.target.parentNode!==group){
   state.dirty=true;break;
  }
  state.edited.add(change.target);
  if(state.edited.size>32){state.dirty=true;break;}
 }
 if(state.dirty)state.observer.disconnect();
}
function combatHexMarkup(layer,rows){
 layer.rows=rows;
 const {group,previous}=layer;
 if(previous&&!previous.dirty)combatGridMutations(previous,group,previous.observer.takeRecords());
 if(previous&&!previous.dirty&&previous.rows.length===rows.length&&group.childElementCount===rows.length){
  const patches=[];
  for(let i=0;i<rows.length;i++){
   if(rows[i]===previous.rows[i]&&(!previous.edited.size||!previous.edited.has(group.children[i])))continue;
   // Wholesale changes such as entering movement mode use the full renderer.
   if(patches.length>=32)return '<g data-combat-grid>'+rows.join('')+'</g>';
   patches.push(i);
  }
  layer.patches=patches;
  return '<g data-combat-grid>'+patches.map(i=>rows[i]).join('')+'</g>';
 }
 return '<g data-combat-grid>'+rows.join('')+'</g>';
}
// Retain the grid in its live SVG. Disconnecting and appending the same
// 1,000+ polygons would still force layout of all their titles and paths.
function combatPatchGrid(body,html,group,patches){
 const template=body.ownerDocument.createElement('template');
 template.innerHTML=html;
 const delta=template.content.querySelector('.combat-map-svg [data-combat-grid]');
 const svg=group.parentElement;
 if(!delta||!svg.matches('svg.combat-map-svg')||delta.childElementCount!==patches.length||
    svg.querySelector('#encounter-discovery'))return false;
 // Validate the fixed shell before touching anything. Extras such as the
 // camera's style are owned by their original renderer and restored on rebind.
 const path=[];
 let a=group,b=delta;
 for(const selector of ['svg.combat-map-svg','.combat-board','.combat-board-wrap','.combat-center-column','.combat-shell-live']){
  const old=a.parentElement,fresh=b.parentElement;
  if(!old?.matches(selector)||!fresh?.matches(selector))return false;
  if(old!==svg&&(old.className!==fresh.className||old.getAttribute('style')!==fresh.getAttribute('style')))return false;
  path.push([a,b]);
  a=old;b=fresh;
 }
 if(a.parentElement!==body||b.parentNode!==template.content)return false;
 path.push([a,b]);
 for(const i of patches)group.children[i].replaceWith(delta.firstElementChild);
 const box=delta.parentElement.getAttribute('viewBox');
 if(svg.getAttribute('viewBox')!==box)svg.setAttribute('viewBox',box);
 svg.classList.toggle('zoomed',delta.parentElement.classList.contains('zoomed'));
 for(const [old,fresh] of path){
  while(old.previousSibling)old.previousSibling.remove();
  while(old.nextSibling)old.nextSibling.remove();
  while(fresh.previousSibling)old.before(fresh.parentNode.firstChild);
  while(fresh.nextSibling)old.after(fresh.parentNode.lastChild);
 }
 return true;
}
function combatReplaceShell(body,html,layer){
 const {rows,group,previous,patches,viewer,battle,campaign,map}=layer;
 previous?.observer.disconnect();
 // The camera dock and Olympus observe only direct child changes. Give
 // them a fresh render boundary even when the shell itself survives.
 html+='<!--combat-layout-->';
 const stage=globalThis.aleaPrometheus?.measurement?.stage,start=stage&&performance.now();
 const patched=patches&&combatPatchGrid(body,html,group,patches);
 if(!patched){
  body.innerHTML=patches?html.replace('<g data-combat-grid>'+patches.map(i=>rows[i]).join('')+'</g>',
   ()=>'<g data-combat-grid>'+rows.join('')+'</g>'):html;
 }
 if(stage)stage(patched?'gridPatch':'gridFull',start);
 if(!rows)return;
 const next=body.querySelector('.combat-map-svg [data-combat-grid]');
 if(!next)return;
 const state={viewer,battle,campaign,map,foundation:layer.foundation,rows,dirty:false,edited:new Set()};
 state.observer=new MutationObserver(records=>combatGridMutations(state,next,records));
 state.observer.observe(next,{subtree:true,attributes:true,childList:true,characterData:true});
 combatHexLayers.set(next,state);
}

function renderCombatMap(){
 const stage=globalThis.aleaPrometheus?.measurement?.stage,start=stage&&performance.now();
 if(typeof combatBattlefieldArtLoadState!=='undefined'&&combatBattlefieldArtLoadState==='idle'&&typeof combatLoadBattlefieldArt==='function')void combatLoadBattlefieldArt();
 const g=combatRuntimeGeometry();
 if(!g){
  const note=combatRuntimeMapError
   ?'Kunde inte ladda kartbilden: '+escAttr(combatRuntimeMapError)
   :'Stridsscenen saknar en tillgänglig kartbild.';
  return '<div class="combat-map-missing">'+note+'</div>'
 }
 combatMapEnsureView(g);
 const mapView=combatMapViewBox(g);
 const readability=typeof window==='undefined'?null:window.aleaAdventureTacticalReadability;
 const gm=combatCanManage(),mapActors=combatants.filter(c=>combatIndicatorActorVisible(c,gm));
 const indicator=combatIndicatorSnapshot;
 const sightGrid=typeof combatTargetSnapshot==='undefined'?null:combatTargetSnapshot?.terrain;
 const cells=sightGrid?.cells||combatRuntimeHexCells(),byCoord=sightGrid?.byCoord||new Map(cells.map(cell=>[cell.key,cell]));
 const actor=combatActiveActor(),planningActor=combatMovementPlanningActor();
 const reachable=planningActor?combatReachableHexes(planningActor,cells):new Map();
 const originKey=planningActor?((Number(planningActor.q)||0)+','+(Number(planningActor.r)||0)):'';
 const previewKey=planningActor&&combatMovementPlan?Number(combatMovementPlan.q)+','+Number(combatMovementPlan.r):'';
 // YELLOW BRICK ROAD: highlight the exact costed path used for movement commit.
 const previewRoute=planningActor&&combatMovementPlan&&previewKey!==originKey
  ?(globalThis.aleaPlayerTurns?.shortRoutes?{path:combatMovementPlan.shortPath||[]}
    :combatMovementHexPath(planningActor,combatMovementPlan.q,combatMovementPlan.r,reachable)):null;
 const roadKeys=new Set((previewRoute?.path||[]).map(step=>step.q+','+step.r));
 const attackTargets=combatCurrentAttackTargets();
 const areaMode=combatAreaPlacementActive&&combatCanManage();
 const gmPlaceMode=!!combatGmPlacementId&&combatCanManage();
 const placementActor=gmPlaceMode&&combatants.find(c=>String(c.id)===String(combatGmPlacementId));
 const battlefieldPlaceMode=typeof combatBattlefieldBrushKey!=='undefined'&&!!combatBattlefieldBrushKey&&combatCanManage();
 const battlefieldObjectPlaceMode=typeof combatBattlefieldObjectPlacementKey!=='undefined'&&!!combatBattlefieldObjectPlacementKey&&combatCanManage();
 const currentMagic=actor&&combatChosenAction(actor);
 const spellAreaMode=currentMagic?.status==='planned'&&currentMagic.source_data?.casting_spell===true&&currentMagic.source_data.magic_binding?.kind==='area';
 const stonePreview=spellAreaMode&&currentMagic.source_data.magic_binding.code==='area_stenvagg'?
   combatStonePlan(actor,currentMagic.source_data,cells):null;
 const stoneKeys=stonePreview&&new Set(stonePreview.path.map(p=>p.q+','+p.r));
 const cubePreview=spellAreaMode&&currentMagic.source_data?.magic_binding?.cube&&currentMagic.source_data?.area_center?
   {center_q:currentMagic.source_data.area_center.q,center_r:currentMagic.source_data.area_center.r,
    effect_id:combatEffectRegistry.find(d=>d.code==='area_beskyddare'&&d.active)?.id,
    parameters:combatBeskyddareAreaParameters(currentMagic.source_data,currentMagic.id)}:null;
 const fields={blocked:[],difficult:[],passage:[]};
 const overfly=!!(readability&&planningActor&&combatFlightCapabilities(planningActor,true).ignore_terrain);
 // Occupancy for the overlay comes only from this viewer's visible actors.
 // The placement validator independently checks all blocking footprints.
 const occupiedKeys=new Set();
 for(const row of mapActors){
  if(String(row.id)===String(planningActor?.id||''))continue;
  for(const pos of combatFootprintCells(row))occupiedKeys.add(combatFootprintKey(pos));
 }
 // Keep only numeric corner geometry, never labels, actors, permissions
 // or interaction state. ViewBox changes do not change map coordinates.
 const corners=renderCombatMap.corners??=[];
 corners.length=cells.length;
 const radius=g.size*.97;
 const polygons=cells.map((cell,index)=>{
  let shape=corners[index];
  if(!shape||shape.x!==cell.x||shape.y!==cell.y||shape.radius!==radius){
   shape=corners[index]={x:cell.x,y:cell.y,radius,points:combatHexPoints(cell.x,cell.y,radius)};
  }
  const cls=['combat-hex'];
  const moveCost=reachable.get(cell.key);
  const wall=combatTerrainIsWall(cell);
  const earth=reachable.earth?.has(cell.key);
  const kind=earth?'':overfly&&!wall&&!cell.adventure_movement_blocked&&cell.movement_mode==='blocked'&&combatAirCorridor(cell)?
   'passage':readability?readability.terrainKind(cell,wall,overfly):cell.movement_mode;
  if(kind==='difficult')cls.push('difficult');
  if(kind==='blocked')cls.push('move-blocked');
  if(wall&&!earth)cls.push('wall');
  if(earth)cls.push('earth-route');
  if(readability&&kind){
   // The geometry includes a margin of off-board cells. Its clipped floor
   // must not produce an artificial glowing ring around the entire map.
   const inside=cell.x>0&&cell.x<g.width&&cell.y>0&&cell.y<g.height;
   if(inside)fields[kind].push(cell);
   if(!planningActor||!inside)cls.push('terrain-rest');
   if(kind==='blocked'&&planningActor&&inside)cls.push('adventure-show-blocked');
  }
  if(cell.sight_mode==='obscuring')cls.push('sight-obscuring');
  if(cell.sight_mode==='blocked')cls.push('sight-blocked');
  if(moveCost!=null&&cell.key!==originKey){
   cls.push('move-reachable');
   cls.push(combatDestinationKeepsAction(actor,moveCost)?'move-action-kept':'move-action-spent')
  }
  if(cell.key===originKey)cls.push('move-origin');
  if(roadKeys.has(cell.key))cls.push('yellow-brick-road');
  const triggerSelected=combatHexTriggerSelected.includes(cell.key);
  if(combatHexTriggerPlacement)cls.push('hex-trigger-selectable');
  if(triggerSelected)cls.push('hex-trigger-selected');
  const terrainLabel=earth?'Jordväg · '+reachable.routes.get(cell.key).earth+' steg genom materia':readability?(kind==='blocked'?'blockerad':kind==='difficult'?'svår (två steg)':'fri'):cell.movement_mode;
  const reachText=moveCost!=null
   ?' · kostnad '+moveCost+(combatDestinationKeepsAction(actor,moveCost)?' · handling kvar':' · full rörelse')
   :'';
  const occupied=occupiedKeys.has(cell.key);
  if(occupied)cls.push('move-occupied');
  if(previewKey&&cell.key===previewKey&&cell.key!==originKey)cls.push('move-preview');
  if(placementActor&&!occupied&&cell.movement_mode!=='blocked'&&combatFootprintCanStand(placementActor,cell.q,cell.r,undefined,byCoord))cls.push('gm-placement-hex');
  if(battlefieldPlaceMode||battlefieldObjectPlaceMode)cls.push('battlefield-placement-hex');
  const section=gm&&!planningActor&&cell.stone&&combatAreasForHex(cell.q,cell.r).find(a=>a.parameters?.shape==='stenvagg');
  const clickable=section||combatHexTriggerPlacement||gmPlaceMode||battlefieldPlaceMode||battlefieldObjectPlaceMode||spellAreaMode||areaMode||!!planningActor&&moveCost!=null&&moveCost>0&&!occupied;
  const click=combatHexTriggerPlacement?'onclick="combatHexTriggerPick(event,'+cell.q+','+cell.r+')"':gmPlaceMode?'onclick="combatChooseGmHex(event,'+cell.q+','+cell.r+')"':battlefieldObjectPlaceMode?'onclick="combatPlaceBattlefieldObject(event,'+cell.q+','+cell.r+')"':battlefieldPlaceMode?'onclick="combatApplyBattlefieldPreset(event,'+cell.q+','+cell.r+')"':spellAreaMode?'onclick="combatSetMagicAreaCenter(\''+actor.id+'\','+cell.q+','+cell.r+','+(Number(currentMagic.source_data.area_radius)||0)+')"':
   areaMode?'onclick="combatChooseAreaCenter(event,'+cell.q+','+cell.r+')"':
   section?'onclick="combatStoneChange(\''+section.id+'\')"':
   clickable?'onclick="previewCombatMovementToHex(event,'+cell.q+','+cell.r+')"':'';
  return '<polygon class="'+cls.join(' ')+'" data-q="'+cell.q+'" data-r="'+cell.r+'" data-move-cost="'+(moveCost==null?'':moveCost)+'" '+click+' points="'+shape.points+'"><title>Hex '+cell.q+','+cell.r+' · rörelse '+terrainLabel+' · sikt '+cell.sight_mode+(section?' · Stenvägg '+Number(section.parameters.hp)+' KP · ge skada':'')+reachText+(occupied?' · upptagen':'')+(combatHexTriggerPlacement?' · välj för händelseutlösare':'')+(triggerSelected?' · vald för händelseutlösare':'')+'</title></polygon>'
 });
 // Keep pointer feedback in the same paint order but outside the observed
 // base grid. Hovering a single hex must not invalidate the next redraw.
 const hexes=typeof combatTargetSnapshot!=='undefined'&&combatTargetSnapshot?.grid?
  combatHexMarkup(combatTargetSnapshot.grid,polygons)+'<g data-combat-feedback></g>':polygons.join('');
 const terrain=hexes+(readability?.terrainOverlay(fields,g,!!planningActor)||'');
 // Visual guide only: the exact server-validated route, never a straight shortcut.
 const roadPoints=previewRoute&&planningActor
  ?[{q:Number(planningActor.q)||0,r:Number(planningActor.r)||0},...previewRoute.path]
   .map(step=>byCoord.get(step.q+','+step.r)).filter(Boolean):[];
 const pathLine=roadPoints.length>1
  ?'<polyline class="yellow-brick-road-line" points="'+roadPoints.map(p=>p.x+','+p.y).join(' ')+'" fill="none" pointer-events="none" aria-hidden="true"/>':'';
 const localRoad=planningActor&&!reachable.routes&&typeof combatTargetSnapshot!=='undefined'&&combatTargetSnapshot&&
  globalThis.aleaPrometheus&&globalThis.ALEA_SUPABASE_CONFIG?.name==='development'&&
  (globalThis.aleaPlayerTurns?.keepOrigin||globalThis.aleaGmBattle?.keepOrigin)&&!globalThis.aleaPlayerTurns?.shortRoutes;
 if(localRoad)combatTargetSnapshot.road=new Map(reachable);
 const roadLine=localRoad?'<g data-movement-road>'+pathLine+'</g>':pathLine;
 const areasOverlay=cells.map(cell=>{
  const areas=combatAreasForHex(cell.q,cell.r);
  const preview=combatAreaDraftCenter&&cell.q===combatAreaDraftCenter.q&&cell.r===combatAreaDraftCenter.r;
  const cubeSelected=cubePreview&&combatBeskyddareContains(cubePreview,cell);
  const stoneSelected=stoneKeys?.has(cell.key);
  if(!areas.length&&!preview&&!cubeSelected&&!stoneSelected)return '';
  if(stoneSelected){
   const color=stonePreview.reason?'#ed735a':'#ffd491',mid=cell.q===currentMagic.source_data.area_center.q&&cell.r===currentMagic.source_data.area_center.r;
   return '<polygon data-wall-preview pointer-events="none" fill="'+color+'" fill-opacity="'+(mid?.55:.28)+'" stroke="'+color+'" stroke-width="2" points="'+combatHexPoints(cell.x,cell.y,g.size*.93)+'"/>';
  }
  const codes=areas.map(area=>combatEffectDefinition({effect_id:area.effect_id})?.code||'');
  const color=cubeSelected||codes.some(x=>x==='area_beskyddare')?'#b68bff':
   codes.some(x=>x==='area_fire')?'#fa7045':
   codes.some(x=>x==='area_poison')?'#70c97b':
   codes.some(x=>x==='area_fog')?'#aec9dc':'#e1b759';
  const names=areas.map(area=>{const name=combatEffectDefinition({effect_id:area.effect_id})?.name||'Område';return combatIsBeskyddareArea(area)?name+' '+Array(3).fill(combatBeskyddareStoredSideCells(area.parameters)).join('×')+' rutor':name}).join(', ');
  return '<polygon class="combat-area-hex" pointer-events="none" fill="'+color+'" fill-opacity="'+(preview||cubeSelected?'.36':'.24')+'" stroke="'+color+'" stroke-opacity=".85" stroke-width="'+(preview||cubeSelected?2.5:1)+'" points="'+combatHexPoints(cell.x,cell.y,g.size*.93)+'"><title>'+escAttr(cubeSelected?'Förhandsvisning: Beskyddares kub':names||'Valt centrum')+'</title></polygon>'
 }).join('')+'<g data-stone-layer="" pointer-events="none"></g>';
 const battlefieldObjects=typeof combatBattlefieldObjects==='undefined'?[]:combatBattlefieldObjects;
 const artPaths=typeof combatBattlefieldArtPaths==='undefined'?new Map():combatBattlefieldArtPaths;
 const battlefieldObjectsOverlay=(battlefieldObjects||[]).filter(row=>row.visible_to_players!==false||combatCanManage()).map(row=>{
  const q=Number(row.q),r=Number(row.r),cell=byCoord.get(q+','+r),assetKey=String(row.asset_key||''),path=artPaths.get(assetKey);
  if(!cell||!path||!/^arcane-battlefield-[a-z0-9-]+$/.test(assetKey))return '';
  const clipId='battlefield-object-'+q+'-'+r,rotation=((Number(row.rotation)||0)%6+6)%6*60;
  const clip='<defs><clipPath id="'+clipId+'"><polygon points="'+combatHexPoints(cell.x,cell.y,g.size*.94)+'"/></clipPath></defs>';
  const img='<image class="combat-battlefield-object" href="'+escAttr((typeof SUPABASE_URL==='string'?SUPABASE_URL:'')+'/storage/v1/object/public/alea-hermes-public/'+path.split('/').map(part=>encodeURIComponent(part)).join('/'))+'" x="'+(cell.x-g.size*.82)+'" y="'+(cell.y-g.size*.52)+'" width="'+(g.size*1.64)+'" height="'+(g.size*1.04)+'" preserveAspectRatio="xMidYMid slice" clip-path="url(#'+clipId+')" transform="rotate('+rotation+' '+cell.x+' '+cell.y+')"><title>'+escAttr(row.name_snapshot||'Mur')+' · '+escAttr(String(row.damage||0))+'/'+escAttr(String(row.max_damage||10))+' skada</title></image>';
  return clip+img;
 }).join('');
 const tokenRows=mapActors.map(c=>{
  const isPlanning=combatIsMovementPlanning(c);
  // When the current SVG will play a confirmed route, only the road
  // previews its destination. Keep the token and camera at the saved hex.
  const previewToken=isPlanning&&!globalThis.aleaPlayerTurns?.keepOrigin&&!globalThis.aleaGmBattle?.keepOrigin;
  const displayQ=previewToken&&combatMovementPlan?Number(combatMovementPlan.q):Number(c.q)||0;
  const displayR=previewToken&&combatMovementPlan?Number(combatMovementPlan.r):Number(c.r)||0;
  const key=displayQ+','+displayR;
  let cell=byCoord.get(key);
  if(!cell)cell={x:g.xPitch*(displayQ+displayR/2)+g.offsetX,y:g.rowPitch*displayR+g.offsetY};
  const footprint=combatFootprintCells(c,displayQ,displayR);
  const points=footprint.map(pos=>byCoord.get(combatFootprintKey(pos))||{x:g.xPitch*(pos.q+pos.r/2)+g.offsetX,y:g.rowPitch*pos.r+g.offsetY});
  const centroid=points.length?{x:points.reduce((n,p)=>n+p.x,0)/points.length,y:points.reduce((n,p)=>n+p.y,0)/points.length}:cell;
  return{c,isPlanning,cell:centroid,footprint,points}
 }).sort((a,b)=>a.cell.y-b.cell.y);
 globalThis.aleaEncounterLights?.(tokenRows,g.xPitch);
 const focusShape=globalThis.aleaPrometheus?combatHexPoints:null;
 const tokens=tokenRows.map(row=>combatMapTokenHtml(row,g,gm,indicator,readability,attackTargets,focusShape)).join('');
 // Cues are rendered once, not repeated by map-layout or portrait refreshes.
 indicator?.floats.clear();
 // Invisible click layer ABOVE miniatures; ensures the preview cannot swallow
 // the second click while planning a desktop double-click movement.
 const movementHitTargets=planningActor&&!gmPlaceMode&&!spellAreaMode&&!areaMode
  ?combatMovementHitTargetsHtml(cells,reachable,planningActor,originKey,g):'';
 const image=combatRuntimeMapUrl
  ?'<image class="combat-map-background" href="'+escAttr(combatRuntimeMapUrl)+'" x="0" y="0" width="'+g.width+'" height="'+g.height+'" preserveAspectRatio="none"/>'
  :'';
 if(stage)stage('mapHtml',start);
 return '<svg class="combat-map-svg'+(combatMapView.zoom>1.001?' zoomed':'')+'" viewBox="'+mapView.x+' '+mapView.y+' '+mapView.width+' '+mapView.height+'" preserveAspectRatio="xMidYMid meet" aria-label="Hexkarta med bakgrund" onwheel="combatMapWheel(event)" ontouchstart="combatMapTouchGate(event)" ontouchmove="combatMapTouchGate(event)" onpointerdown="combatMapPointerDown(event)" onpointermove="combatMapPointerMove(event)" onpointerup="combatMapPointerEnd(event)" onpointercancel="combatMapPointerEnd(event)" ondblclick="combatMapDoubleClick(event)">'+combatMiniatureDefs()+image+terrain+roadLine+areasOverlay+battlefieldObjectsOverlay+tokens+movementHitTargets+'</svg>'
}

function combatMapTokenHtml({c,isPlanning,cell,footprint,points},g,gm,indicator,readability,attackTargets,focusShape){
  const side=c.side==='enemies'?'enemy':c.source_type==='npc'?'neutral':c.side==='heroes'?'hero':'neutral',selected=combatSelectedTargetId===c.id?' selected':'',turn=combatIsActiveTurn(c)?' active-turn':'';
  const attack=attackTargets.get(String(c.id)),targetClass=attack?' attack-target':'',planningClass=isPlanning?' movement-planning':'',defeated=c.status==='dead';
  const targetTitle=attack?' · möjligt mål · '+attack.distance+' hex':'';
  let visual='';
  if(defeated){
   visual=c.side==='enemies'||combatDefeatedImage?combatDefeatedMarker(cell,g.size,selected):
    '<circle class="combat-token defeated'+selected+'" cx="'+cell.x+'" cy="'+cell.y+'" r="'+(g.size*.48)+'"></circle>'+
    '<text class="combat-token-skull" x="'+cell.x+'" y="'+cell.y+'">☠</text>'
  }else{
   const miniature=combatPlayerMiniatureSvg(c,cell,g,selected+turn+targetClass+planningClass);
   visual=miniature||('<circle class="combat-token '+side+selected+turn+targetClass+planningClass+'" cx="'+cell.x+'" cy="'+cell.y+'" r="'+(g.size*.48)+'"><title>'+escAttr(c.name_snapshot)+targetTitle+(isPlanning?' · dra för att planera förflyttning':'')+'</title></circle><text class="combat-token-label" x="'+cell.x+'" y="'+cell.y+'">'+escAttr(combatTokenInitials(c.name_snapshot))+'</text>')
  }
  if(typeof window!=='undefined'&&window.aleaCombatPaperDollMap)
   visual=window.aleaCombatPaperDollMap.render(visual,c,cell,g,selected+turn+targetClass+planningClass);
  else if(typeof window!=='undefined'&&window.aleaAstridPaperDoll)
   visual=window.aleaAstridPaperDoll.render(visual,c,cell,g,selected+turn+targetClass+planningClass);
  if(readability&&c.state?.summon_template_key==='eldsalamander_frammanad'){
   visual=points.map(p=>'<polygon fill="transparent" points="'+combatHexPoints(p.x,p.y,g.size*.96)+'"/>').join('')+visual;
  }
  const focusHex=!defeated&&focusShape?points.map(p=>
   '<polygon data-figure-hex="" fill="none" pointer-events="none" points="'+focusShape(p.x,p.y,g.size*.96)+'"/>').join(''):'';
  const footprintVisual=readability?readability.outline(c,points.map(p=>combatHexPoints(p.x,p.y,g.size*.97)),Boolean(turn)):footprint.length>1?points.map(p=>'<polygon class="combat-footprint-hex" points="'+combatHexPoints(p.x,p.y,g.size*.94)+'" fill="'+(side==='hero'?'#4fa86d':side==='enemy'?'#cb5e52':'#739ec0')+'" fill-opacity="'+(isPlanning?'.4':'.24')+'" stroke="'+(attack?'#f5cb69':side==='hero'?'#79d9a0':side==='enemy'?'#ff9a86':'#9bc9e3')+'" stroke-width="'+(selected||turn?'3':'1.8')+'"/>').join(''):'';
  // DEV follows every occupied cell. Only artwork, badge and status
  // stay at the centroid. Other boards keep the original turn halo.
  const turnHalo=turn&&!defeated
   ?readability?.turnHalo?.(c,points,g.size,combatHexPoints)??'<polygon class="combat-active-turn-aura" points="'+combatHexPoints(cell.x,cell.y,g.size*.94)+'"/>'+
    '<polygon class="combat-active-turn-outline" points="'+combatHexPoints(cell.x,cell.y,g.size*.88)+'"/>'
   :'';
  const turnBadge=turn&&!defeated
   ?'<g class="combat-active-turn-badge" transform="translate('+(cell.x)+' '+(cell.y+g.size*.70)+') scale('+(g.size/42).toFixed(3)+')">'+
    '<rect x="-18" y="-10" width="36" height="18" rx="6"/><text x="0" y="0" text-anchor="middle">TUR</text></g>'
   :'';
  const status=combatIndicatorStatusMarkup(c,cell,g.size,{gm,turn:Boolean(turn),defeated,snapshot:indicator});
  const cast=combatChosenAction(c);
  const airborne=!defeated&&combatFlightCapabilities(c,true).flying;
  const preparing=!defeated&&combatPreparing(cast)&&(gm||cast.player_visible!==false);
  const castingAttrs=preparing?' data-casting-id="'+escAttr(cast.id)+'" data-casting-ready="'+
   Number(Number(activeCombat.round_number)>=Number(cast.source_data.ready_round||1))+'"':'';
  visual='<g data-icarus="'+(airborne?'air':'ground')+'" data-preparing="'+Number(preparing)+'"'+castingAttrs+' data-x="'+cell.x+'" data-y="'+cell.y+'" data-size="'+g.size+'">'+visual+'</g>';
  return '<g class="combat-token-group'+(turn?' active-turn':'')+planningClass+(defeated?' defeated':'')+'" data-token-id="'+escAttr(c.id)+'" onclick="combatTokenClick(event,\''+c.id+'\')" '+(isPlanning&&!defeated?'onpointerdown="combatMovementDragStart(event,\''+c.id+'\')"':'')+'>'+focusHex+footprintVisual+turnHalo+visual+turnBadge+status+'<title>'+escAttr(c.name_snapshot)+(airborne?' · Luftburen':'')+(preparing?' · Förbereder magi':'')+(turn?' · på tur':'')+' · '+footprint.length+' hex'+targetTitle+(defeated?' · nedkämpad':'')+(isPlanning?' · dra för att planera förflyttning':'')+'</title></g>'
}

/* Presentation only. Saved damage and turn receipts are authoritative; do not
   infer loss from max KP or mutate combatants from rendering code. */
let combatIndicatorSnapshot=null;
const COMBAT_INDICATOR_PAGE_SIZE=500;
function combatIndicatorActorVisible(actor,gm){
 return !!actor&&actor.status!=='removed'&&actor.state?.in_reserve!==true&&
  (gm||actor.visible_to_players!==false)
}
function combatIndicatorNumber(value){
 if(value==null||value===''||typeof value==='boolean')return null;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>=0?n:null
}
function combatIndicatorLoss(row){
 const before=combatIndicatorNumber(row?.details?.kp_before),after=combatIndicatorNumber(row?.details?.kp_after);
 return row?.phase==='damage'&&before!==null&&after!==null?Math.max(0,before-after):0
}
function combatIndicatorLogQuery(cid,after){
 return 'combat_log?combat_id=eq.'+cid+'&and=(or(phase.eq.damage,event_type.in.(turn_end,turn_undo)))&id=gt.'+after
}
async function combatReadIndicatorRows(cid){
 const rows=[];
 let after=0;
 for(;;){
  // Separate from the bounded history panel: don’t lose old damage in a long fight.
  const page=await dbJson(combatIndicatorLogQuery(cid,after)+
   '&select=id,round_number,phase,actor_id,target_id,event_type,details,player_visible&order=id.asc&limit='+COMBAT_INDICATOR_PAGE_SIZE);
  if(!Array.isArray(page))throw Error('Stridens sparade status kunde inte läsas.');
  rows.push(...page);
  if(page.length<COMBAT_INDICATOR_PAGE_SIZE)return rows;
  const last=combatIndicatorNumber(page.at(-1)?.id);
  if(last===null||last<=after)throw Error('Stridens sparade status kunde inte sidindelas.');
  after=last
 }
}
function combatObserveIndicatorRows(instance,actors,rows,gm,previous=null){
 const id=String(instance.id),round=Number(instance.round_number)||1;
 const visible=new Set(actors.filter(a=>combatIndicatorActorVisible(a,gm)).map(a=>String(a.id)));
 const same=previous?.id===id&&previous.gm===gm;
 const eligible=instance.initiative?.status==='resolved'&&Array.isArray(instance.initiative.order)
  ?new Set(instance.initiative.order.map(String)):null;
 const damage=new Map(),finished=new Set(),floats=new Map(),batch=new Set();
 const seen=new Set(same?previous.seen:[]);
 const previewed=new Set(same?previous.previewed:[]),floatIds=new Map();
 const rollback=rows.some(row=>row.event_type==='turn_undo'&&!seen.has(combatIndicatorNumber(row.id)));
 for(const row of rows){
  const key=combatIndicatorNumber(row.id);
  if(key===null||batch.has(key))continue;
  const fresh=!seen.has(key);
  batch.add(key);seen.add(key);
  const alreadyShown=previewed.delete(key);
  const target=String(row.target_id||''),actor=String(row.actor_id||'');
  if(!gm&&(row.player_visible===false||(actor&&!visible.has(actor))||(target&&!visible.has(target))))continue;
  if(row.event_type==='turn_end'&&Number(row.round_number)===round&&visible.has(actor))finished.add(actor);
  const delta=combatIndicatorLoss(row);
  if(!delta||!visible.has(target))continue;
  damage.set(target,(damage.get(target)||0)+delta);
  if(same&&!rollback&&fresh&&!alreadyShown&&previous.visible.has(target)&&(!actor||previous.visible.has(actor))){
   const losses=floats.get(target)||[];
   losses.push(delta);floats.set(target,losses);floatIds.set(key,target)
  }
 }
 return {id,gm,visible,round,seen,damage,finished,floats,eligible,previewed,floatIds}
}
function combatIndicatorStatusMarkup(actor,cell,size,{gm=false,turn=false,defeated=false,snapshot=null}={}){
 if(!combatIndicatorActorVisible(actor,gm)||!Number.isFinite(size)||size<=0)return '';
 const id=String(actor.id),status=!!snapshot&&actor.status==='active'&&!defeated&&!turn&&
  (!snapshot.eligible||snapshot.eligible.has(id));
 const complete=snapshot?.finished.has(id)===true;
 const current=combatIndicatorNumber(actor.current_kp),max=combatIndicatorNumber(actor.max_kp);
 const isFoe=actor.side==='enemies';
 const companion=actor.source_type==='npc'&&actor.side==='heroes'&&
  !!actor.state?.summon_template_key&&actor.status==='active'&&!defeated;
 const assigned=(actor.source_type==='character'||companion)&&!isFoe&&current!==null&&max>0;
 const total=isFoe&&snapshot?Math.min(20,snapshot.damage.get(id)||0):null;
 const fraction=assigned?Math.min(1,current/max):total===null?null:total/20;
 const fill=isFoe?'enemy':fraction>2/3?'high':fraction>1/3?'middle':'low';
 const vitals=companion&&!gm?'Frammanad allierad':assigned?'Återstående KP: '+current+' / '+max:
  total===null?'':'Tillfogad skada: '+(total===20?'20+':total)+' KP (20+ vid full stapel)';
 const turnText=defeated?'Nedkämpad':turn?'På tur':status?(complete?'Har avslutat sin tur':'Har sin tur kvar'):'';
 const hidden=gm&&actor.visible_to_players===false?'Dold för spelarna':'';
 const labels=[vitals,turnText,hidden].filter(Boolean);
 const width=34,height=5;
 // Position below miniature art. The existing active TUR badge is lower still.
 const bar=fraction!==null?'<rect class="combat-indicator-bar-track" x="-17" y="0" width="'+width+'" height="'+height+'" rx="2.5"/>'+
  (fraction>0?'<rect class="combat-indicator-bar-fill '+fill+'" x="-16" y="1" width="'+(32*fraction)+'" height="3" rx="1.5"/>':''):'';
 const diamond=status?'<g class="combat-indicator-turn'+(complete?' complete':'')+'" transform="translate(0 13)">'+
  (complete?'<path class="combat-indicator-turn-halo" d="M0 -6 L6 0 0 6 -6 0 Z"/><path class="combat-indicator-turn-rhombus" d="M0 -6 L6 0 0 6 -6 0 Z"/><path class="combat-indicator-check" d="M-2.7 0 L-.75 2.1 3 -2.4"/>':
   '<path class="combat-indicator-turn-rhombus" d="M0 -5 L5 0 0 5 -5 0 Z"/>')+'</g>':'';
 const eye=hidden?'<g class="combat-indicator-hidden-eye" transform="translate(24 2)"><path d="M-7 0 Q0 -8 7 0 Q0 8 -7 0Z M-6 -6 L6 6"/><circle r="2"/><title>Dold för spelarna</title></g>':'';
 const tooltipWidth=Math.max(86,...labels.map(text=>text.length*4.3+14));
 const tip=labels.length?'<g class="combat-indicator-help" aria-hidden="true" transform="translate(0 -10)">'+
  '<rect x="'+(-tooltipWidth/2)+'" y="'+(-12*labels.length)+'" width="'+tooltipWidth+'" height="'+(12*labels.length+4)+'" rx="4"/>'+
  labels.map((text,i)=>'<text y="'+(-12*(labels.length-i)+10)+'">'+escAttr(text)+'</text>').join('')+'</g>':'';
 const accessibility=labels.length?' tabindex="0" role="button" aria-label="'+escAttr(labels.join(' · '))+'" aria-expanded="false" onclick="combatToggleIndicatorHelp(event)" onpointerdown="event.stopPropagation()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'||event.key===\'Escape\')combatToggleIndicatorHelp(event)"':'';
 const controls=labels.length&&(bar||diamond||eye)?'<g class="combat-indicator-status" transform="translate('+cell.x+' '+(cell.y+size*.30)+') scale('+(size/42)+')"'+accessibility+'>'+
  '<rect x="-20" y="-3" width="'+(hidden?53:40)+'" height="25" fill="transparent"/>'+bar+diamond+eye+tip+'</g>':'';
 return controls+combatLossMarkup(cell,size,snapshot?.floats.get(id)||[])
}
function combatLossMarkup(cell,size,losses){
 // Avoid a wall of simultaneous text; all overflow contributes to the last cue.
 const cues=losses.length>3?[...losses.slice(0,2),losses.slice(2).reduce((sum,n)=>sum+n,0)]:losses;
 const float=cues.length?'<g class="combat-indicator-loss-anchor" transform="translate('+cell.x+' '+(cell.y-size*.55)+') scale('+(size/42)+')" pointer-events="none">'+
  cues.map((lost,index)=>'<text class="combat-indicator-loss" y="'+(-12*index)+'" text-anchor="middle" aria-hidden="true">−'+lost+' KP</text>').join('')+'</g>':'';
 return float
}
function combatToggleIndicatorHelp(event){
 event.stopPropagation();
 if(event.type==='keydown')event.preventDefault();
 const node=event.currentTarget,open=node.getAttribute('aria-expanded')==='true';
 node.ownerSVGElement?.querySelectorAll('.combat-indicator-status[aria-expanded=true]').forEach(other=>other.setAttribute('aria-expanded','false'));
 node.setAttribute('aria-expanded',String(!open&&event.key!=='Escape'))
}
const COMBAT_DEFEATED_ART_KEY='arcane-combat-defeated-bronze-shield-v1';
const COMBAT_DEFEATED_COIN_KEY='arcane-nedkampad-skull-coin-v1';
let combatDefeatedArtUrl='',combatDefeatedImage=null,combatDefeatedLoad;
function combatDefeatedArtStorageUrl(base,row,key=COMBAT_DEFEATED_ART_KEY){
 if(!base||row?.asset_key!==key)return '';
 const prefix='hermes/system-asset/'+key+'/';
 const path=typeof row.asset_path==='string'?row.asset_path:'';
 return path.startsWith(prefix)&&/^[a-f0-9]{64}\.webp$/.test(path.slice(prefix.length))
  ?base+'/storage/v1/object/public/alea-hermes-public/'+path:''
}
function combatReadDefeatedArt(url,coin){
 return new Promise(resolve=>{
  const icon=new Image();
  const finish=value=>{clearTimeout(timeout);icon.onload=icon.onerror=null;resolve(value)};
  const timeout=setTimeout(()=>finish(null),5000);
  if(coin)icon.crossOrigin='anonymous';
  icon.onerror=()=>finish(null);
  icon.onload=async()=>{
   try{
    if(coin)await icon.decode?.();
    finish(icon.naturalWidth>0?icon:null);
   }catch{finish(null)}
  };
  icon.src=url;
 })
}
function combatLoadDefeatedArt(){
 if(typeof SUPABASE_URL!=='string'||typeof dbJson!=='function'||typeof Image!=='function')return;
 const art=globalThis.ALEA_SUPABASE_CONFIG?.name==='development'?globalThis.aleaPrometheus?.coinArt:null;
 if(!combatDefeatedLoad||combatDefeatedLoad.art!==art){
  combatDefeatedArtUrl='';combatDefeatedImage=null;
  combatDefeatedLoad={art,pending:false,retryAt:0};
 }
 const load=combatDefeatedLoad;
 if(combatDefeatedArtUrl||load.pending||Date.now()<load.retryAt)return;
 load.pending=true;
 // Resolve both approved keys in the same lookup. A missing or unreadable
 // coin must still leave the original shield and SVG fallbacks available.
 const keys=art?[COMBAT_DEFEATED_COIN_KEY,COMBAT_DEFEATED_ART_KEY]:[COMBAT_DEFEATED_ART_KEY];
 const filter=art?'in.('+keys.join(',')+')':'eq.'+COMBAT_DEFEATED_ART_KEY;
 Promise.resolve().then(()=>dbJson('arcane_system_assets?select=asset_key,asset_path&asset_key='+filter)).then(async rows=>{
  if(!Array.isArray(rows))return;
  for(const key of keys){
   const url=combatDefeatedArtStorageUrl(SUPABASE_URL,rows.find(r=>r?.asset_key===key),key);
   if(!url)continue;
   const coin=key===COMBAT_DEFEATED_COIN_KEY;
   const image=await combatReadDefeatedArt(url,coin);
   if(load!==combatDefeatedLoad)return;
   if(!image)continue;
   combatDefeatedArtUrl=url;
   combatDefeatedImage=coin?image:null;
   if(activeCombat&&combatants.some(c=>c.status==='dead'&&combatIndicatorActorVisible(c,combatCanManage())))renderCombat();
   return;
  }
 }).catch(()=>{}).finally(()=>{
  load.pending=false;
  load.retryAt=Date.now()+30000;
 });
}
function combatDefeatedInitiativeHtml(){
 const attrs=combatDefeatedImage?' data-arcane-coin="" crossorigin="anonymous"':'';
 const image=combatDefeatedArtUrl?'<img class="combat-row-defeated-icon"'+attrs+' src="'+escAttr(combatDefeatedArtUrl)+'" alt="">':
  '<span class="combat-row-defeated-fallback" aria-hidden="true">☠</span>';
 return '<div class="combat-row-init combat-row-init-defeated" role="img" aria-label="Nedkämpad" title="Nedkämpad">'+image+'</div>'
}

function combatDefeatedMarker(cell,size,selected){
 if(combatDefeatedArtUrl){
  const art=combatDefeatedImage&&combatDefeatedLoad.art;
  const width=size*(art?art.width:1.04);
  const x=cell.x+width*((art?.x||0)-.5),y=cell.y+width*((art?.y||0)-.5);
  const attrs=art?' data-arcane-coin="" crossorigin="anonymous"':'';
  const ring='<circle class="combat-token defeated combat-defeated-hit'+selected+'" cx="'+cell.x+'" cy="'+cell.y+'" r="'+(size*.52)+'"></circle>';
  return ring+'<image class="combat-defeated-art"'+attrs+' href="'+escAttr(combatDefeatedArtUrl)+'" x="'+x+'" y="'+y+'" width="'+width+'" height="'+width+'" preserveAspectRatio="xMidYMid meet"><title>Nedkämpad</title></image>'
 }
 return '<circle class="combat-token defeated'+selected+'" cx="'+cell.x+'" cy="'+cell.y+'" r="'+(size*.48)+'"></circle>'+
  '<g class="combat-defeated-marker" transform="translate('+cell.x+' '+cell.y+') scale('+(size/42)+')" pointer-events="none">'+
  '<path class="combat-defeated-sword" d="M-11 9 L-6 4 M-9 1 L-3 7 M-6 4 L9 -11 L12 -12 11 -9 -4 6"/>'+
  '<path class="combat-defeated-shield" d="M-8 -8 L-1 -11 7 -8 7 -2 C7 3 3 7 -1 9 -5 7 -8 3 -8 -2Z"/>'+
  '<path class="combat-defeated-crack" d="M1 -10 L-3 -3 1 -2 -3 4 0 8"/><title>Nedkämpad</title></g>'
}

// Stridsdeltagare bär sitt porträtts lagringssökväg i state. Den är
// läsbar för synliga kombatanter även när fiendens masterregister är SL-dolt.
const combatNpcPortraitRequests=new Map();
function combatNpcPortraitSrc(path){
 const key=String(path||'').trim();
 if(!key||typeof npcPortraitCachedUrl!=='function')return '';
 const cached=npcPortraitCachedUrl(key);
 if(cached)return cached;
 if(typeof getNpcPortraitUrl==='function')
  combatQueueImage(combatNpcPortraitRequests,key,getNpcPortraitUrl,'Kunde inte läsa SLP-/fiendeporträtt i strid');
 return '';
}

// Existing combat instances can lack actor image paths even after adding a
// portrait in the SLP register. Cache only the two required public paths.
const combatActorImageSources=new Map();
let combatImageRefresh;
function combatImageScope(){
 // A roster can be inspected before the campaign has an active battle.
 const fight=typeof activeCombat==='undefined'?null:activeCombat;
 return JSON.stringify([fight?.id,fight?.status,fight?.map_id,
  typeof centralCampaignId==='undefined'?fight?.campaign_id:centralCampaignId,
  typeof combatBoardViewer==='function'?combatBoardViewer():null,
  typeof combatCanManage==='function'&&combatCanManage()]);
}
// In a separate DEV encounter, the map's own figure can replace the
// portrait completely. Refresh only the matching sidebar portraits when
// no turn panel, duel or classic token also needs the new image. Reuse
// the same authorisation and roster checks as a local target selection.
function combatPatchPortraits(keys){
 if(!globalThis.aleaPrometheus||globalThis.ALEA_SUPABASE_CONFIG?.name!=='development'||
    typeof combatLocalBoard!=='function'||typeof combatActiveActor!=='function')return false;
 const actor=combatActiveActor(),board=combatLocalBoard(actor);
 if(!board?.gm||!board.body.gaia||board.body.prometheusMask||board.body.querySelector('#encounter-discovery'))return false;
 const {body,svg}=board;
 const duels=new Set(Array.from(body.querySelectorAll('.combat-duelist-card[data-gallery-combatant-id]'),
  el=>el.dataset.galleryCombatantId));
 const updates=[];
 for(const c of combatants){
  if(!combatIndicatorActorVisible(c,board.gm))continue;
  const id=String(c.id);
  if(c.source_type==='character'){
   // A character may request a custom hex icon from its own register.
   if(keys.icons.size&&!svg.querySelector('[data-token-id="'+CSS.escape(id)+'"] [data-face]'))return false;
   continue;
  }
  const source=combatActorImageRecord(c);
  if(!keys.portraits.has(String(source.portraitPath).trim())&&!keys.icons.has(String(source.iconPath).trim()))continue;
  if(id===String(actor.id)||duels.has(id)||!svg.querySelector('[data-token-id="'+CSS.escape(id)+'"] [data-face]'))return false;
  const slot=body.querySelector('.combat-participant-list .combatant-card[data-combatant-id="'+CSS.escape(id)+'"] .combat-row-portrait');
  if(!slot)return false;
  const url=combatRowPortraitUrl(c);
  if(!url)return false;
  if(slot.querySelector('img')?.getAttribute('src')!==url)updates.push({slot,url,alt:c.name_snapshot||'Kombatant'});
 }
 for(const {slot,url,alt} of updates){
  const img=body.ownerDocument.createElement('img');
  img.src=url;img.alt=alt;slot.replaceChildren(img);
 }
 return true;
}
// One update for all new icons and portraits resolved before the next
// paint. Resolve from the current roster and cache, never a saved URL.
function combatQueueImage(requests,key,load,message){
 if(typeof activeCombat==='undefined'||!activeCombat?.id)return;
 const scope=combatImageScope();
 if(!scope||requests.get(key)===scope)return;
 requests.set(key,scope);
 Promise.resolve().then(()=>scope===combatImageScope()&&load(key)).then(url=>{
  if(!url||scope!==combatImageScope())return;
  const existing=combatImageRefresh?.scope===scope;
  if(!existing)combatImageRefresh={scope,icons:new Set(),portraits:new Set()};
  const batch=combatImageRefresh;
  (requests===combatNpcIconRequests?batch.icons:batch.portraits).add(key);
  if(existing)return;
  const refresh=()=>{
   if(combatImageRefresh!==batch)return;
   combatImageRefresh=undefined;
   if(scope===combatImageScope()&&typeof renderCombat==='function'&&!combatPatchPortraits(batch))renderCombat();
  };
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(refresh);
  else Promise.resolve().then(refresh);
 }).catch(error=>console.warn(message,error))
   .finally(()=>{if(requests.get(key)===scope)requests.delete(key)});
}
function combatActorImageKey(type,id){return combatImageScope()+':'+String(type||'')+':'+String(id||'')}
async function combatLoadActorImageSources(){
 if(!centralCampaignId)return;
 const scope=combatImageScope();
 await Promise.all(['npc','monster'].map(async type=>{
  const ids=[...new Set((combatants||[]).filter(row=>row.source_type===type&&row.source_id)
   .map(row=>String(row.source_id)))].filter(id=>!combatActorImageSources.has(combatActorImageKey(type,id)));
  if(!ids.length)return;
  const table=type==='npc'?'campaign_npcs':'campaign_monsters';
  try{
   const rows=await dbJson(table+'?campaign_id=eq.'+encodeURIComponent(centralCampaignId)+
    '&id=in.('+ids.map(encodeURIComponent).join(',')+')&select=id,image_path,combat_icon_path');
   if(!scope||scope!==combatImageScope())return;
   ids.forEach(id=>combatActorImageSources.set(combatActorImageKey(type,id),{}));
   (Array.isArray(rows)?rows:[]).forEach(row=>
    combatActorImageSources.set(combatActorImageKey(type,row.id),row));
  }catch(error){
   // Player roles may not read hidden NPC masters. The battle's stored
   // portrait_image_path/combat_icon_path remains the fallback in that case.
   console.warn('Kunde inte läsa stridens SLP-bilder från registret',error);
  }
 }))
}
function combatActorImageRecord(combatant){
 const type=combatant?.source_type,id=combatant?.source_id;
 const list=type==='npc'?(typeof campaignNpcs!=='undefined'?campaignNpcs:[]):
  type==='monster'?(typeof campaignMonsters!=='undefined'?campaignMonsters:[]):[];
 const live=(list||[]).find(row=>String(row.id)===String(id))||{};
 const cached=combatActorImageSources.get(combatActorImageKey(type,id))||{};
 const data=live.data&&typeof live.data==='object'?live.data:live;
 return {
  portraitPath:live.image_path||data.image_path||cached.image_path||combatant?.state?.portrait_image_path||'',
  iconPath:live.combat_icon_path||data.combatIconPath||data.combat_icon_path||
   cached.combat_icon_path||combatant?.state?.combat_icon_path||'',
  portraitUrl:data.portrait||data.portrait_url||data.image_url||live.portrait_url||live.image_url||''
 }
}
const combatNpcIconRequests=new Map();
function combatNpcIconSrc(path){
 const key=String(path||'').trim();
 if(!key||typeof combatIconCachedUrl!=='function')return '';
 const cached=combatIconCachedUrl(key);
 if(cached)return cached;
 if(typeof getCombatIconUrl==='function')
  combatQueueImage(combatNpcIconRequests,key,getCombatIconUrl,'Kunde inte läsa stridens hexikon');
 return '';
}
function combatMiniatureVisual(combatant){
 if(!combatant)return {url:'',type:'none'};
 if(combatant.source_type==='character'){
  const source=typeof chars!=='undefined'?(chars||[]).find(row=>
   String(row?._dbId||row?.id||'')===String(combatant.source_id||'')):null;
  const iconPath=source?.combatIconPath||source?.combat_icon_path||
   combatant.state?.combat_icon_path||'';
  if(iconPath)return {url:combatNpcIconSrc(iconPath),type:'icon'};
  const portrait=combatPlayerPortraitSource(combatant)?.url||'';
  return {url:portrait,type:portrait?'portrait':'none'};
 }
 const source=combatActorImageRecord(combatant);
 if(source.iconPath)return {url:combatNpcIconSrc(source.iconPath),type:'icon'};
 const portrait=combatNpcPortraitSrc(source.portraitPath)||String(source.portraitUrl||'');
 return {url:portrait,type:portrait?'portrait':'none'}
}

function combatRowPortraitUrl(combatant,{allowCombatIcon=true}={}){
 if(!combatant)return '';
 if(combatant.source_type==='character'){
  const portrait=combatPlayerPortraitSource(combatant);
  return portrait?.url||'';
 }
 const source=combatActorImageRecord(combatant);
 return combatNpcPortraitSrc(source.portraitPath)||String(source.portraitUrl||'')||
  (allowCombatIcon?combatNpcIconSrc(source.iconPath):'')
}
// Read-only full portrait resolver for Arcane Gallery.
window.aleaCombatGalleryPortrait=function(id){
 const actor=combatants.find(row=>String(row.id)===String(id));
 return actor?{title:String(actor.name_snapshot||'Kombatant'),src:combatRowPortraitUrl(actor)}:null;
};
function combatRowPortraitHtml(combatant,roleClass){
 const url=combatRowPortraitUrl(combatant),initials=combatTokenInitials(combatant?.name_snapshot||'?');
 return '<span class="combat-row-portrait '+roleClass+'">'+
  (url?'<img src="'+escAttr(url)+'" alt="'+escAttr(combatant?.name_snapshot||'Kombatant')+'">':'<b>'+escAttr(initials)+'</b>')+
 '</span>'
}
function combatPublicVitals(actor){
 return !!actor&&actor.side!=='enemies'&&actor.source_type==='character'&&actor.visible_to_players!==false
}
function combatResultMayShowKp(targetId){
 if(typeof combatCanManage==='function'&&combatCanManage())return true;
 return typeof combatants!=='undefined'&&combatPublicVitals(combatants.find(row=>String(row.id)===String(targetId)))
}
function combatVisibleLogText(row,actors,gm){
 if(gm)return row.message;
 if(row.player_visible===false)return null;
 const lookup=id=>id==null?null:actors.find(c=>String(c.id)===String(id)&&c.visible_to_players!==false);
 if((row.actor_id!=null&&!lookup(row.actor_id))||(row.target_id!=null&&!lookup(row.target_id)))return null;
 const message=String(row.message||'');
 if(!row.target_id||combatPublicVitals(lookup(row.target_id)))return message;
 if(row.event_type==='spell_healing_applied')return message.replace(/\s*\(\d+ → \d+ \/ \d+\)$/,'');
 return row.phase==='damage'?message.replace(/ · KP \d+ → \d+(?= · |$)/,''):message
}
function combatantCard(c,index=0,initiativeDisplay=null){
 const roleClass=c.source_type==='character'?'player-row':c.source_type==='npc'?'npc-row':'enemy-row';
 const selected=combatSelectedTargetId===c.id?' selected':'',turn=!initiativeDisplay&&combatIsActiveTurn(c)?' active-turn':'',attack=combatCurrentAttackTargets().has(String(c.id))?' attack-target':'';
 const defeated=c.status==='dead',kp=(c.current_kp==null?'—':c.current_kp)+(c.max_kp==null?'':'/'+c.max_kp);
 const psy=(c.current_psy==null?'—':c.current_psy)+(c.max_psy==null?'':'/'+c.max_psy);
 const primary=combatChosenAction(c),spellData=primary?.source_data;
 const remaining=combatMovementBudget(c,primary),maximum=combatMovementMaximum(c);
 const initiative=initiativeDisplay||c.state;
 const rank=combatNumber(initiative?.initiative_rank,null),total=combatNumber(initiative?.initiative_total,null),die=combatNumber(initiative?.initiative_roll,null),smi=combatNumber(initiative?.smi,null);
 const order=rank!=null&&c.visible_to_players!==false?rank:'—';
 const initiativeLabel=c.visible_to_players===false?'Dold · ingen tur':'Nästa initiativ';
 const roleLabel=c.source_type==='character'?'Spelare':c.source_type==='npc'?'SLP':c.source_type==='monster'?'Monster':'Fiende';
 const spellNote=primary?.status==='planned'&&spellData?.casting_spell===true?
  (Number(activeCombat?.round_number)<Number(spellData.ready_round)?
   'Förbereder '+(spellData.spell_name||'magi')+' · mål i SR '+spellData.ready_round:
   (spellData.spell_name||'Magi')+' klar · mål väljs på egen tur'):'';
 const earth=globalThis.aleaJordvag?.enabled(c)?(combatJordvag(c)?' · Jordväg '+combatJordvagRemaining(c)+'/3'+(c.state?.jordvag?.inside?' · i väggen':''):' · I väggen – SL avgör'):'';
 const mental=combatMentalStatusLabel(c);
 const planning=combatIsMovementPlanning(c);
 const effectCount=combatActiveEffects.filter(e=>String(e.combatant_id)===String(c.id)&&combatEffectIsActive(e)).length;
 return'<div role="button" tabindex="0" title="Visa detaljer (eller välj mål vid attack/magi)" data-combatant-id="'+escAttr(c.id)+'" class="combatant-card '+roleClass+selected+turn+attack+(planning?' movement-planning':'')+(defeated?' defeated':'')+'" onclick="combatantRowClick(event,\''+escAttr(c.id)+'\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();combatantRowClick(event,\''+escAttr(c.id)+'\')}">'+
  (defeated?'<span class="combat-order-number combat-order-defeated" aria-hidden="true"></span>':'<span class="combat-order-number"><b>'+order+'</b></span>')+
  combatRowPortraitHtml(c,roleClass)+
  '<div class="combatant-card-copy">'+
   '<div class="name"><span class="combatant-name-text">'+escAttr(c.name_snapshot)+'</span>'+(turn?'<span class="combat-turn-now-label">PÅ TUR</span>':'')+'</div>'+
   '<div class="meta">'+roleLabel+(spellNote?' · '+escAttr(spellNote):'')+(c.state?.summoner_id?' · Styrs av '+escAttr(combatSummonerName(c)):'')+' · Förfl. '+remaining+'/'+maximum+earth+(combatFlightCapabilities(c,true).flying?' · Flyger':'')+(mental?' · '+escAttr(mental):'')+(effectCount?' · '+effectCount+' effekter':'')+(defeated?' · Nedkämpad':'')+'</div>'+
   ((combatPublicVitals(c)||(typeof combatCanManage==='function'&&combatCanManage()))?'<div class="combat-row-inline-vitals"><span>KP <b>'+kp+'</b></span><i></i><span>PSY <b>'+psy+'</b></span></div>':'')+
  '</div>'+
  (defeated?combatDefeatedInitiativeHtml():'<div class="combat-row-init"><b>'+(total!=null?total:'—')+'</b>'+(smi!=null&&die!=null?'<small>SMI '+smi+' + '+die+'</small>':'<small>'+initiativeLabel+'</small>')+'</div>')+
 '</div>'
}

// The normal render and the incremental duel render must use the same presentation.
function combatParticipantListHtml(gm){
 const actors=combatants.filter(c=>combatIndicatorActorVisible(c,gm));
 const presented=window.aleaInitiativeSidebar?.(activeCombat,actors);
 const rank=a=>a.visible_to_players===false?Infinity:(a.state?.initiative_rank??Infinity);
 const rows=presented?.rows||actors.sort((a,b)=>rank(a)-rank(b)).map(actor=>({actor}));
 const status=presented?.label?'<div class="combat-target-note">'+presented.label+'</div>':'';
 return status+(rows.length?rows.map(({actor,initiative},i)=>combatantCard(actor,i,initiative)).join(''):
  '<div class="combat-target-body"><div class="combat-target-note">Inga synliga deltagare ännu.</div></div>');
}
function combatRefreshInitiativeSidebar(){
 const list=document.querySelector('#combatBody .combat-shell-live .combat-participant-list');
 if(!list)return;
 const focused=list.contains(document.activeElement)?document.activeElement?.closest('[data-combatant-id]')?.dataset.combatantId:null;
 const stage=globalThis.aleaPrometheus?.measurement?.stage;
 const start=stage&&performance.now();
 list.innerHTML=combatWithTargetSnapshot(()=>combatParticipantListHtml(combatCanManage()));
 if(stage)stage('sidebar',start);
 if(focused)list.querySelector('[data-combatant-id="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
}

/* Kombatantdetaljer: klick öppnar popup när ingen attack/besvärjelse väntar på mål. */
let combatantDetailCombatantId=null;
function combatRowIsSelectingTarget(){
 const actor=combatActiveActor(),action=combatChosenAction(actor);
 if(!actor||action?.status!=='planned')return false;
 if(combatActionDefinition(action)?.type==='attack'||action.source_data?.test_fireball===true)return true;
 return action.source_data?.casting_spell===true&&['damage','status','heal'].includes(action.source_data?.magic_binding?.kind)
}
function combatantRowClick(event,id){
 event?.stopPropagation?.();
 if(combatRowIsSelectingTarget()){selectCombatTarget(id);return}
 const combatant=combatants.find(row=>String(row.id)===String(id));
 if(!combatant||(!combatCanManage()&&combatant.visible_to_players===false))return;
 // Only patch a recognised, unchanged DEV board. A pending action or
 // movement may change the left panel, so keep the full render there.
 const actor=combatActiveActor();
 const local=globalThis.aleaPrometheus&&globalThis.matchMedia?.('(min-width:1024px)').matches&&
  actor&&!combatMovementPlan&&combatChosenAction(actor)?.status!=='planned'&&
  combatant.status==='active'&&combatLocalBoard(actor);
 combatSelectedTargetId=combatant.id;
 combatantDetailCombatantId=String(combatant.id);
 if(local){
  const stage=globalThis.aleaPrometheus.measurement?.stage,start=stage&&performance.now();
  const {body,svg}=local;
  combatPaintSelection(body.querySelectorAll('.combat-participant-list .combatant-card[data-combatant-id]'),svg);
  body.insertAdjacentHTML('beforeend',combatantDetailsPopupHtml());
  window.aleaCombatArtViewer?.bind?.(body);
  if(stage)stage('details',start);
 }else renderCombat();
 requestAnimationFrame(()=>$('combatantDetailsClose')?.focus())
}
function combatCloseCombatantDetails(event){
 event?.stopPropagation?.();
 const id=combatantDetailCombatantId;
 combatantDetailCombatantId=null;
 const popup=globalThis.aleaPrometheus&&globalThis.matchMedia?.('(min-width:1024px)').matches&&$('combatBody')?.querySelector?.(':scope > .combat-detail-backdrop');
 if(popup)popup.remove();else renderCombat();
 if(id)requestAnimationFrame(()=>{
  const row=Array.from(document.querySelectorAll('.combatant-card[data-combatant-id]'))
   .find(el=>el.dataset.combatantId===String(id));
  row?.focus()
 })
}
// SL edits SLP/monsters in the current combat only; source registries are never modified.
function combatNpcEditAllowed(c){return combatCanManage()&&!!activeCombat&&['npc','monster'].includes(c?.source_type)}
function combatNpcEditWeaponRow(w={},index=-1){
 const input=(key,label,value,type='text')=>'<label><span>'+label+'</span><input data-w="'+key+'" type="'+type+'" value="'+escAttr(value??'')+'" '+(type==='number'?'min="0" max="100" step="1"':'maxlength="100"')+'></label>';
 const category=String(w.weaponCategory||w.category||'melee').toLowerCase();
 return '<div class="combat-npc-edit-weapon" data-original="'+index+'"><div class="combat-npc-edit-weapon-head"><b>Vapen</b><button type="button" onclick="this.closest(\'.combat-npc-edit-weapon\').remove()">Ta bort</button></div><div class="combat-npc-edit-fields">'+
  input('name','Vapen',w.name||'')+input('fv','FV',w.fv??'', 'number')+
  input('damage','Skada (1T6)',w.damage||'')+
  '<label><span>Typ</span><select data-w="category">'+
  [['melee','Närstrid'],['projectile','Projektil'],['thrown','Kastvapen']].map(([key,label])=>'<option value="'+key+'"'+(category===key?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
  input('range','Räckvidd',w.range||'')+
  '<label><span>Utrustad hand</span><select data-w="hand">'+
  [['none','Ej utrustat'],['right','Höger hand'],['left','Vänster hand'],['both','Två händer']].map(([value,label])=>
   '<option value="'+value+'"'+((w.hand||'none')===value?' selected':'')+'>'+label+'</option>').join('')+
  '</select></label></div></div>'
}
function combatNpcQuickEditorHtml(c){
 if(!combatNpcEditAllowed(c))return '';
 const attrs=c.state?.attributes||{},profile=combatAttackProfile(c),weapons=Array.isArray(profile.weapons)?profile.weapons:[];
 const field=(key,label,value,min=0,max=9999)=>'<label class="combat-npc-edit-field"><span>'+label+'</span><input type="number" name="'+key+'" required min="'+min+'" max="'+max+'" step="1" value="'+escAttr(value??0)+'"></label>';
 return '<section class="combat-detail-section combat-npc-editor"><h3>SL · Snabbredigering</h3>'+
  '<p class="combat-detail-empty">Gäller bara den här striden – original-SLP påverkas inte.</p>'+
  '<form id="combatNpcQuickForm" onsubmit="combatSaveNpcQuickEdit(event,\''+c.id+'\')">'+
  '<label class="combat-npc-edit-name"><span>Namn</span><input name="name" maxlength="100" required value="'+escAttr(c.name_snapshot)+'"></label>'+
  '<div class="combat-npc-edit-grid">'+
   field('current_kp','KP nu',c.current_kp)+field('max_kp','KP max',c.max_kp,1)+
   field('current_psy','PSY nu',c.current_psy)+field('max_psy','PSY max',c.max_psy)+
   field('movement_max','Förflyttning',c.movement_max)+field('movement_remaining','Kvar',c.movement_remaining)+
  '</div><div class="combat-npc-edit-adjust">'+
  ['current_kp','current_psy'].map(k=>'<span><b>'+(k==='current_kp'?'KP':'PSY')+'</b> '+
    [-5,-1,1,5].map(d=>'<button type="button" onclick="combatNpcEditAdjust(\''+k+'\','+d+')">'+(d>0?'+':'')+d+'</button>').join('')+'</span>').join('')+
  '</div><h4>Grundegenskaper</h4><div class="combat-npc-edit-attributes">'+
   ['STY','FYS','STO','SMI','INT','PSY','KAR'].map(k=>field('attr_'+k,k,combatBaseAttribute(c,k)??attrs[k]??10,1,100)).join('')+
  '</div><h4>Vapen och FV</h4><div id="combatNpcEditWeapons">'+weapons.map((w,i)=>combatNpcEditWeaponRow(w,i)).join('')+'</div>'+
  '<button type="button" class="combat-npc-edit-add" onclick="combatNpcEditAddWeapon()">+ Lägg till vapen</button>'+
  '<h4>Sköld och handutrustning</h4>'+
  '<div class="combat-npc-edit-fields">'+
   '<label><span>Sköld</span><input name="shield_name" maxlength="100" value="'+escAttr(profile.shields?.[0]?.name||'')+'"></label>'+
   '<label><span>Sköld FV</span><input type="number" name="shield_fv" min="0" max="100" value="'+escAttr(profile.shields?.[0]?.fv??10)+'"></label>'+
   '<label><span>Sköld BV</span><input type="number" name="shield_bv" min="0" max="999" value="'+escAttr(profile.shields?.[0]?.bv??0)+'"></label>'+
   '<label><span>Sköld i hand</span><select name="shield_hand">'+
    [['none','Ej utrustad'],['left','Vänster hand'],['right','Höger hand']].map(([key,label])=>
     '<option value="'+key+'"'+((profile.shields?.[0]?.hand||'none')===key?' selected':'')+'>'+label+'</option>').join('')+
   '</select></label>'+
  '</div>'+
  '<label class="combat-npc-edit-ambi"><input name="ambidextrous" type="checkbox" '+(profile.ambidextrous===true?'checked':'')+'> Ambidextriös: båda händerna kan använda sina vapen oberoende, en handling per SR</label>'+
  '<div class="combat-npc-edit-footer"><span id="combatNpcEditStatus" role="status" aria-live="polite">Initiativ räknas inte om.</span><button type="submit" class="combat-npc-edit-save">Spara i striden</button></div>'+
  '</form></section>'
}
function combatNpcEditAdjust(key,delta){
 const form=$('combatNpcQuickForm'),input=form?.elements?.namedItem(key),max=form?.elements?.namedItem(key==='current_kp'?'max_kp':'max_psy');
 if(!input)return;
 input.value=String(Math.max(0,Math.min(Number(max?.value)||0,(Number(input.value)||0)+delta)))
}
function combatNpcEditAddWeapon(){
 const list=$('combatNpcEditWeapons');if(!list)return;
 list.insertAdjacentHTML('beforeend',combatNpcEditWeaponRow());
 list.lastElementChild?.querySelector('[data-w="name"]')?.focus()
}
function combatNpcEditParse(form,c){
 const int=(key,min,max)=>{
  const text=String(form.elements.namedItem(key)?.value??'').trim(),value=Number(text);
  if(!/^\d+$/.test(text)||!Number.isSafeInteger(value)||value<min||value>max)throw Error('Ogiltigt värde: '+key);
  return value
 };
 const name=String(form.elements.namedItem('name')?.value||'').trim();
 if(!name||name.length>100)throw Error('Namn måste vara 1–100 tecken.');
 const max_kp=int('max_kp',1,9999),current_kp=int('current_kp',0,max_kp);
 const max_psy=int('max_psy',0,9999),current_psy=int('current_psy',0,max_psy);
 const movement_max=int('movement_max',0,9999),movement_remaining=int('movement_remaining',0,movement_max);
 const attributes={...(c.state?.attributes||{})};
 for(const key of ['STY','FYS','STO','SMI','INT','PSY','KAR'])attributes[key]=int('attr_'+key,1,100);
 const profile=combatAttackProfile(c),existing=Array.isArray(profile.weapons)?profile.weapons:[];
 const rows=[...form.querySelectorAll('.combat-npc-edit-weapon')];
 if(rows.length>30)throw Error('Högst 30 vapen.');
 const weapons=rows.map((row,index)=>{
  const val=k=>String(row.querySelector('[data-w="'+k+'"]')?.value??'').trim();
  const originalIndex=Number(row.dataset.original),base=originalIndex>=0?existing[originalIndex]:null;
  if(originalIndex>=0&&!base)throw Error('Vapenlistan ändrades; öppna popupen igen.');
  const weaponName=val('name'),fv=val('fv'),damage=val('damage'),category=val('category');
  if(!weaponName||weaponName.length>100)throw Error('Vapen '+(index+1)+' saknar namn.');
  if(!/^\d+$/.test(fv)||Number(fv)>100)throw Error('Ogiltigt FV för '+weaponName+'.');
  if(damage&&!combatParseDamageFormula(damage))throw Error('Ogiltig skadeformel för '+weaponName+'.');
  if(!['melee','projectile','thrown'].includes(category))throw Error('Ogiltig vapentyp.');
  const hand=val('hand')||base?.hand||'none';
  if(!['none','left','right','both'].includes(hand))throw Error('Ogiltig hand för '+weaponName+'.');
  if(String(base?.handling||'').toUpperCase()==='2H'&&hand!=='none'&&hand!=='both')
   throw Error(weaponName+' kräver båda händerna.');
  return {...(base||{}),equipId:base?.equipId||crypto.randomUUID(),name:weaponName,fv:Number(fv),
   damage,category,weaponCategory:category,range:val('range'),hand}
 });
 const oldShield=profile.shields?.[0]||null;
 const fieldValue=key=>form.elements.namedItem(key)?.value;
 const shieldName=String(fieldValue('shield_name')??oldShield?.name??'').trim();
 if(shieldName.length>100)throw Error('Sköldnamnet är för långt.');
 const shieldHand=String(fieldValue('shield_hand')??oldShield?.hand??'none');
 if(!['none','right','left'].includes(shieldHand))throw Error('Ogiltig sköldhand.');
 const shieldFv=Number(fieldValue('shield_fv')??oldShield?.fv??10);
 const shieldBv=Number(fieldValue('shield_bv')??oldShield?.bv??0);
 if(shieldName&&(!Number.isInteger(shieldFv)||shieldFv<0||shieldFv>100||
   !Number.isInteger(shieldBv)||shieldBv<0||shieldBv>999))throw Error('Ogiltigt FV eller BV för sköld.');
 const shields=shieldName?[{...(oldShield||{}),equipId:oldShield?.equipId||'npc-shield-0',
  name:shieldName,fv:shieldFv,bv:shieldBv,hand:shieldHand}]:[];
 const occupied=new Set();
 weapons.forEach(weapon=>{
  const h=weapon.hand;
  if(h==='none')return;
  const slots=h==='both'?['left','right']:[h];
  for(const slot of slots){if(occupied.has(slot))throw Error('Två föremål kan inte använda '+(slot==='left'?'vänster':'höger')+' hand.');occupied.add(slot)}
 });
 if(shields.length&&shieldHand!=='none'){
  if(occupied.has(shieldHand))throw Error('Sköld och vapen kan inte använda samma hand.');
  occupied.add(shieldHand)
 }
 const checked=form.elements.namedItem('ambidextrous');
 const ambidextrous=checked?.checked===undefined?profile.ambidextrous===true:checked.checked===true;
 attributes.ambidextrous=ambidextrous;
 const updatedProfile={...profile,weapons,shields,ambidextrous,currentEquipment:null,
  sty:attributes.STY,sto:attributes.STO,smi:attributes.SMI,
  damage_bonus:attributes.STY!==combatBaseAttribute(c,'STY')||attributes.STO!==combatBaseAttribute(c,'STO')?null:profile.damage_bonus};
 const state={...(c.state||{}),attributes,sty:attributes.STY,sto:attributes.STO,smi:attributes.SMI,
  attack_profile:typeof combatNpcNormalizeProfile==='function'?combatNpcNormalizeProfile(updatedProfile):updatedProfile};
 const status=c.status==='removed'?'removed':current_kp===0?'dead':c.status==='dead'?'active':c.status;
 return {name_snapshot:name,max_kp,current_kp,max_psy,current_psy,movement_max,movement_remaining,state,status}
}
async function combatSaveNpcQuickEdit(event,id){
 event?.preventDefault?.();event?.stopPropagation?.();
 const c=combatants.find(x=>String(x.id)===String(id)),form=$('combatNpcQuickForm');
 if(!combatNpcEditAllowed(c)||!form)return;
 const save=form.querySelector('button[type="submit"]'),feedback=$('combatNpcEditStatus');
 if(save?.disabled)return;
 try{
  const patch=combatNpcEditParse(form,c);
  if(save)save.disabled=true;
  if(feedback)feedback.textContent='Sparar…';
  const query='combatants?id=eq.'+encodeURIComponent(c.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+
   (c.updated_at?'&updated_at=eq.'+encodeURIComponent(c.updated_at):'')+'&select=id';
  const updated=await dbJson(query,{method:'PATCH',headers:{'Prefer':'return=representation'},
   body:JSON.stringify({...patch,updated_at:new Date().toISOString()})});
  if(!Array.isArray(updated)||updated.length!==1)throw Error('Kombatanten har ändrats under tiden; ladda om och försök igen.');
  await loadActiveCombat(null,{preserveSelectedTarget:true});
 }catch(e){
  if(save)save.disabled=false;
  if(feedback)feedback.textContent='Kunde inte spara: '+(e?.message||e)
 }
}

function combatantDetailsPopupHtml(){
 const c=combatants.find(row=>String(row.id)===String(combatantDetailCombatantId));
 if(!c||(!combatCanManage()&&c.visible_to_players===false))return '';
 const profile=combatAttackProfile(c),attrs=c.state?.attributes||{};
 const role=c.source_type==='character'?'Rollperson':c.source_type==='npc'?'SLP':c.source_type==='monster'?'Monster':'Fiende';
 const roleClass=c.source_type==='character'?'player-row':c.source_type==='npc'?'npc-row':'enemy-row';
 const effects=combatActiveEffects.filter(row=>String(row.combatant_id)===String(c.id)&&combatEffectIsActive(row));
 const stat=(name,value)=>'<div class="combat-detail-stat"><span>'+escAttr(name)+'</span><b>'+escAttr(value??'—')+'</b></div>';
 const amount=(current,max)=>(current==null?'—':current)+(max==null?'':' / '+max);
 const init=combatNumber(c.state?.initiative_total,null);
 const canViewAttributes=combatCanManage()||c.source_type==='character';
 const properties=canViewAttributes?['STY','FYS','STO','SMI','INT','PSY','KAR']
  .filter(k=>attrs[k]!=null||profile[k.toLowerCase()]!=null)
  .map(k=>stat(k,attrs[k]??profile[k.toLowerCase()])).join(''):'';
 const itemList=items=>{
  const names=(Array.isArray(items)?items:[]).map(item=>item?.name).filter(Boolean);
  return names.length?escAttr(names.join(' · ')):'Inga registrerade'
 };
 return '<div class="combat-detail-backdrop" onclick="combatCloseCombatantDetails(event)">'+
  '<section class="combat-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="combatantDetailsTitle" onclick="event.stopPropagation()" tabindex="-1">'+
   '<header class="combat-detail-header">'+combatRowPortraitHtml(c,roleClass)+
    '<div class="combat-detail-identity"><small>'+escAttr(role)+' · '+escAttr(combatSideLabel(c.side))+'</small>'+
     '<h2 id="combatantDetailsTitle">'+escAttr(c.name_snapshot)+'</h2>'+
     '<span>'+(c.status==='dead'?'Nedkämpad':c.status==='removed'?'Borttagen':'Aktiv')+(combatFlightCapabilities(c,true).flying?' · Flyger':'')+'</span></div>'+
    '<button id="combatantDetailsClose" type="button" class="combat-detail-close" aria-label="Stäng kombatantdetaljer" onclick="combatCloseCombatantDetails(event)">×</button>'+
   '</header>'+
   '<div class="combat-detail-content">'+combatNpcQuickEditorHtml(c)+
    '<div class="combat-detail-stat-grid">'+
      ((combatPublicVitals(c)||combatCanManage())?stat('Kroppspoäng',amount(c.current_kp,c.max_kp))+
       stat('Psykisk kraft',amount(c.current_psy,c.max_psy)):'')+
      stat('Förflyttning',combatMovementBudget(c,combatChosenAction(c))+' / '+combatMovementMaximum(c))+
      stat('Initiativ',init==null?'—':'#'+(c.state?.initiative_rank??'—')+' · '+init)+
      stat('Position','Hex '+c.q+', '+c.r)+
      stat('Stridsrunda',activeCombat?.round_number||1)+
    '</div>'+
    (properties?'<section class="combat-detail-section"><h3>Grundegenskaper</h3><div class="combat-detail-attributes">'+properties+'</div></section>':'')+
    '<section class="combat-detail-section"><h3>Aktiva effekter <span>'+effects.length+'</span></h3>'+
      '<div class="combat-detail-effects">'+(effects.length?combatantEffectsHtml(c)+combatEffectAttributeHtml(c):'<p class="combat-detail-empty">Inga aktiva effekter.</p>')+'</div>'+
    '</section>'+
    '<section class="combat-detail-section"><h3>Utrustning</h3>'+
      '<div class="combat-detail-equipment">'+combatTurnEquipmentHtml(c)+'</div>'+
      '<p><strong>Vapen:</strong> '+itemList(profile.weapons)+'</p>'+
      (['npc','monster'].includes(c.source_type)?'<p><strong>Ambidextri:</strong> '+(profile.ambidextrous?'Ja – självständiga vapen':'Nej')+'</p>':'')+
      (profile.spells?.length?'<p><strong>Besvärjelser:</strong> '+itemList(profile.spells)+'</p>':'')+
    '</section>'+
   '</div>'+
  '</section></div>'
}

function combatAttackTargetSummaryHtml(combatant){
 if(!combatant||!combatIsActiveTurn(combatant))return '';
 const action=combatChosenAction(combatant),def=combatActionDefinition(action);
 if(def?.type!=='attack')return '';
 const mode=def.mode||action?.source_data?.mode||'auto';
 const options=combatAttackWeaponOptions(combatant,mode);
 const weapon=combatActionWeapon(combatant,action,mode);
 if(options.length>1&&!weapon)return '<div class="combat-attack-summary empty"><b>Välj vapen</b><span>Mål markeras när aktivt vapen är valt.</span></div>';
 if(!weapon)return '<div class="combat-attack-summary empty"><b>Inga möjliga mål</b><span>Inget användbart aktivt vapen.</span></div>';
 const targets=combatPossibleAttackTargets(combatant,mode,weapon);
 return '<div class="combat-attack-summary"><b>'+targets.size+' möjliga mål</b><span>'+escAttr(weapon.name||'Obeväpnad')+' · '+escAttr(combatWeaponAttackHint(weapon,combatant))+' · fri LoS krävs</span></div>'
}
function combatAttackPanelWeaponHtml(actor,action,target){
 const def=combatActionDefinition(action);if(def?.type!=='attack')return '';
 const mode=def.mode||action?.source_data?.mode||'auto';
 const selected=combatActionWeapon(actor,action,mode);
 let options=combatAttackWeaponOptions(actor,mode);
 if(target)options=options.filter(weapon=>combatAttackTargetInfo(actor,target,weapon,mode));
 if(combatAmbidextrousDuelWeapons(actor,action,mode).length===2&&selected){
  return '<div class="combat-mini-weapons single combat-weapon-inline-info"><small>'+
   escAttr(combatWeaponAttackHint(selected,actor))+'</small></div>'
 }
 if(!options.length)return '<div class="combat-mini-weapons empty">Inget aktuellt vapen når valt mål.</div>';
 if(options.length===1&&selected&&combatWeaponKey(selected)===combatWeaponKey(options[0])){
  return '<div class="combat-mini-weapons single"><b>'+escAttr(selected.name||'Vapen')+'</b><small>'+escAttr(combatWeaponAttackHint(selected,actor))+'</small></div>'
 }
 return '<div class="combat-mini-weapons"><div>'+
  options.map(weapon=>{
   const active=selected&&combatWeaponKey(selected)===combatWeaponKey(weapon);
   return '<button type="button" class="combat-mini-weapon'+(active?' active':'')+'" onclick="chooseCombatAttackWeapon(\''+actor.id+'\',\''+escAttr(combatWeaponKey(weapon))+'\')">'+
    '<b>'+escAttr(weapon.name||'Vapen')+'</b><small>'+escAttr(combatWeaponAttackHint(weapon,actor))+'</small></button>'
  }).join('')+
 '</div></div>'
}
/* Shared illustrated participant card for pending parries and resolved/planned attacks.
 * Uses existing portrait registry; no combat state or attack calculations change. */
function combatMiniParticipantHtml(label,combatant,itemText='',targetPicker=false){
 const name=String(combatant?.name_snapshot||'—');
 const portrait=combatant?combatRowPortraitUrl(combatant):'';
 const initials=typeof combatTokenInitials==='function'?combatTokenInitials(name):name.slice(0,2);
 const portraitHtml=portrait?
  '<img src="'+escAttr(portrait)+'" alt="" loading="lazy" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false">'+
  '<span class="combat-duelist-initials" hidden>'+escAttr(initials)+'</span>':
  '<span class="combat-duelist-initials">'+escAttr(initials)+'</span>';
 const picker=targetPicker&&['FÖRSVARAR','MÅL'].includes(label);
 const magic=label==='MÅL',tag=picker?'button':'div';
 const attrs=picker?' type="button" onclick="'+(magic?'combatToggleMagicTargetPicker()':'combatTogglePortraitTargetPicker()')+'" aria-label="'+
  escAttr(magic?(combatant?'Byt magimål från '+name:'Välj magimål'):(combatant?'Byt mål från '+name:'Välj mål')+' i attackrutan')+
  '" aria-expanded="'+(((magic?(typeof combatMobileMagicTargetPickerOpen!=='undefined'&&combatMobileMagicTargetPickerOpen):(typeof combatMobileTargetPickerOpen!=='undefined'&&combatMobileTargetPickerOpen)))?'true':'false')+'" aria-controls="'+(magic?'combatMagicTargetMenu':'combatPortraitTargetMenu')+'"':' aria-hidden="true"';
 return '<div class="combat-mini-side combat-duelist-card '+(['FÖRSVARAR','MÅL'].includes(label)?'defender':'attacker')+(combatant?.status==='dead'?' is-defeated':'')+'" data-gallery-combatant-id="'+escAttr(combatant?.id||'')+'">'+
  '<'+tag+' class="combat-duelist-portrait'+(picker?' combat-portrait-target-button':'')+'"'+attrs+'>'+portraitHtml+
  (picker?'<span class="combat-portrait-pick-label">'+(combatant?'Byt mål':'Välj mål')+'</span>':'')+
  '</'+tag+'>'+
  '<div class="combat-duelist-copy">'+
   '<span class="combat-duelist-role">'+escAttr(label)+'</span>'+
   '<b class="combat-duelist-name" title="'+escAttr(name+(itemText?' · '+itemText:''))+'">'+
     (combatant?.status==='dead'?'☠ ':'')+escAttr(name)+'</b>'+
  '</div></div>'
}

/* v0.35.173 · illustrated middle tile; no change to combat logic. */
function combatDuelCenterHtml(kind,name,item=null,actor=null,action=null,spellHeading=null){
 const spell=kind==='spell',label=spell?'BESVÄRJELSE':'VAPEN';
 const title=String(name||(spell?'Besvärjelse':'Välj vapen'));
 let art='',crop='';
 const spellCutout=spell&&item?.cutout===true;
 const eldProjectile=spellCutout&&String(title).trim().toLocaleUpperCase('sv-SE')==='ELD (F)';
 if(spell){
  const path=typeof combatSpellArtPath==='function'?combatSpellArtPath(item?.path):'';
  if(path)art=spellCutout?
   '<span class="combat-duel-spell-cutout" data-spell-cutout-path="'+escAttr(path)+
    '" data-offset-x="'+escAttr(item?.x??50)+'" data-offset-y="'+escAttr(item?.y??90)+
    '" data-scale="'+escAttr(item?.zoom??160)+'"><img alt="" hidden></span>':
   '<span class="combat-duel-spell-art" data-spell-art-path="'+escAttr(path)+
    '" data-focus-x="'+escAttr(item?.x??50)+'" data-focus-y="'+escAttr(item?.y??50)+
    '" data-zoom="'+escAttr(item?.zoom??100)+'"><img alt="" hidden></span>';
 }else{
  const master=item&&typeof ruleWeaponForItem==='function'?ruleWeaponForItem(item):null;
  const path=item?.imageOverridePath||master?.image_path||item?.image_path||'';
  const url=path&&typeof window!=='undefined'?window.aleaEquipmentArt?.src(path)||'':'';
  const saved=master?.combat_crop_quadrant||item?.combat_crop_quadrant||'top-right';
  crop=' data-combat-crop="'+(['top-right','top-left','bottom-right','bottom-left','full'].includes(saved)?saved:'top-right')+'"';
  if(url)art='<span class="combat-duel-weapon-art"><img src="'+escAttr(url)+'" alt="" loading="lazy" decoding="async"></span>';
 }
 const mode=action?combatActionDefinition(action)?.mode||action?.source_data?.mode||'auto':'auto';
 const hands=!spell&&actor?combatAmbidextrousDuelWeapons(actor,action,mode):[];
 const switchable=hands.length===2;
 const other=switchable?hands.find(weapon=>combatWeaponKey(weapon)!==combatWeaponKey(item)):null;
 const tag=switchable?'button':'div';
 const attrs=switchable?' type="button" onclick="combatCycleDuelWeapon('+escAttr(JSON.stringify(String(actor.id)))+
  ')" title="Byt till '+escAttr(other?.name||'vapnet i andra handen')+
  '" aria-label="Byt vapen till '+escAttr(other?.name||'andra handen')+'"':
  ' role="group" aria-label="'+escAttr(label+': '+title)+'"';
 return '<'+tag+' class="combat-duel-center '+(spell?'is-spell':'is-weapon')+
  (spellCutout&&art?' has-spell-cutout':'')+
  (eldProjectile&&art?' is-eld-projectile':'')+
  (switchable?' combat-weapon-switch':'')+'"'+attrs+'>'+
  (spell&&!spellHeading?'<span class="combat-duel-center-role">'+label+'</span>':'')+
  '<span class="combat-duel-center-viewport"'+crop+'>'+
   (art||'<span class="combat-duel-center-empty" aria-hidden="true">'+(spell?'✦':'⚔')+'</span>')+
   (switchable?'<span class="combat-weapon-switch-mark" aria-hidden="true">⇄</span>':'')+
   (spellHeading?'<span class="combat-preparation-eg combat-spell-eg-corner" aria-label="'+escAttr(spellHeading.eg)+' effektgrader"><strong>'+escAttr(spellHeading.eg)+'</strong><small>EG</small></span>':'')+
  '</span><b class="combat-duel-center-name" title="'+escAttr(title)+'">'+escAttr(spellHeading?.name||title)+'</b></'+tag+'>';
}
// Spell feedback is presentation-only: Expert casting, PSY and effects are resolved elsewhere.
function combatLatestResolvedSpellAction(){
 const round=Number(activeCombat?.round_number)||1;
 return (combatActions||[]).filter(action=>
  action.status==='resolved'&&action.source_data?.action_key==='spell_cast'&&
  action.result?.outcome&&Number(action.round_number)>=round-1&&Number(action.round_number)<=round
 ).sort((a,b)=>String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||'')))[0]||null
}
function combatSpellResultHtml(action){
 if(!action?.result?.outcome)return '';
 const result=action.result,data=action.source_data||{},meta=combatOutcomeMeta(result.outcome);
 const artPath=combatSpellArtPath(data.spell_effect_image_path??data.spell_image_path);
 const artX=combatSpellArtNumber(data.spell_effect_focus_x??data.spell_image_focus_x,50);
 const artY=combatSpellArtNumber(data.spell_effect_focus_y??data.spell_image_focus_y,50);
 const artZoom=combatSpellArtNumber(data.spell_effect_zoom,100,100,300);
 const success=result.success===true,kind=data.magic_binding?.kind||'manual';
 let note;
 if(result.interrupted)note='Förberedelsen avbröts. Besvärjelsen får ingen effekt.';
 else if(result.outcome==='fumble')note=result.mishap?.text||'Ingen magisk effekt tilldelas automatiskt. SL slår på snedtändningstabellen.';
 else if(result.opening)note=result.opening.message+(result.opening.die?' · Motståndsslag T20 '+result.opening.die:'');
 else if(result.awaiting_antimagic)note='Kastet lyckades. Målet kan fortfarande reagera med Antimagi.';
 else if(result.antimagic?.reflected)note='Antimagi har reflekterat besvärjelsen. SL avgör eventuell återverkan.';
 else if(result.blocked_by_beskyddare)note='Beskyddares kub stoppade magin vid gränsen. Besvärjelsen trängde inte igenom.';
 else if(result.blocked_target_ids?.length)note='Beskyddare stoppade magin mot vissa mål. Övriga mål påverkas normalt.';
 else if(!success)note='Besvärjelsen misslyckades. Ingen magisk effekt tilldelas.';
 else if(result.resisted)note='Besvärjelsen lyckades, men målet stod emot effekten.';
 else if(result.healing_applied&&result.healing_target_id)note='HELA lyckades. Resultatet av läkningen visas nedan.';
 else if(result.healing_pending&&result.healing_target_id)note='HELA lyckades. SL anger antalet läkande KP nedan.';
 else if(result.gm_resolution_required||kind==='manual')note='Besvärjelsen lyckades. SL avgör effekten enligt regeltexten; ingen effekt tilldelas automatiskt i striden.';
 else if(result.effect_applied)note='Besvärjelsen lyckades och effekten har tilldelats målet.';
 else if(result.area_applied)note='Besvärjelsen lyckades och områdeseffekten har skapats.';
 else if(result.damage||result.target_results?.length)note='Besvärjelsen lyckades. Skadan visas nedan.';
 else note='Besvärjelsen lyckades. Eventuell ytterligare effekt avgörs enligt reglerna.';
 const info=String(data.magic_rule?.effect_per_eg||data.spell_description||'').trim();
 return '<div class="combat-attack-result combat-spell-result '+escAttr(result.outcome)+'">'+
  '<div class="combat-attack-result-main">'+
   '<div class="combat-attack-result-heading combat-spell-outcome-banner"><b><i class="combat-result-icon" aria-hidden="true">'+meta.icon+'</i>'+escAttr(meta.label)+'</b></div>'+
   '<div class="combat-spell-effect-surface">'+
    (artPath?'<div class="combat-spell-effect-artwork" data-spell-art-path="'+escAttr(artPath)+'"'+
      ' data-focus-x="'+artX+'" data-focus-y="'+artY+'" data-zoom="'+artZoom+'" aria-hidden="true"><img alt="" hidden></div>':'')+
    '<div class="combat-spell-effect-label"><span aria-hidden="true">✦</span> '+escAttr(result.mishap?.heading||'EFFEKT')+'</div>'+
   (result.mishap?.follow?'<div class="combat-spell-rule-note">'+escAttr(result.mishap.follow)+'</div>':'')+
   '<div class="combat-spell-outcome-note">'+escAttr(note)+'</div>'+
   (result.mishap&&result.mishap.kind!=='manual'?'<div class="combat-spell-rule-note">SL tillämpar följderna.</div>':'')+
   (Number.isSafeInteger(result.cast_round)?'<div class="combat-spell-rule-note" aria-label="Slag och PSY">'+escAttr(combatSpellRollDetail(action))+'</div>':'')+
   (result.healing_target_id?'<div class="combat-spell-heal-result"><b>HELA · '+escAttr(result.target_name||combatants.find(c=>String(c.id)===String(result.healing_target_id))?.name_snapshot||'—')+'</b>'+
    (result.healing_applied?'<div class="combat-heal-total">+'+escAttr(result.healing_restored??0)+' KP återställda</div>'+
      (combatResultMayShowKp(result.healing_target_id)?
       '<span>Läkningsvärde '+escAttr(result.healing_amount??'—')+' KP · '+escAttr(result.kp_before??'—')+' → '+escAttr(result.kp_after??'—')+' / '+escAttr(result.kp_max??'—')+' KP</span>':''):
     result.healing_pending&&combatCanManage()?'<label>Återställ KP (SL) <input id="combatHealAmount-'+escAttr(action.id)+'" type="number" inputmode="numeric" min="0" max="9999" step="1" placeholder="Antal KP"></label>'+
       '<button id="combatHealApply-'+escAttr(action.id)+'" type="button" onclick="combatApplySpellHealing(\''+escAttr(action.id)+'\')">Tillämpa läkning</button>':
     result.healing_pending?'<span>Väntar på att SL anger antal läkande KP.</span>':
     !success?'<span>Ingen läkning – kastet misslyckades.</span>':
     '<span>Ingen läkning – besvärjelsen stoppades.</span>')+'</div>':'')+
   (result.barrier?.checks?.length?'<div class="combat-spell-rule-note">Beskyddare: '+result.barrier.checks.map(c=>'EG '+c.incoming_eg+' mot '+c.barrier_eg+' · T20 '+c.roll+' / '+c.resistance.target+(c.blocked?' · stoppad':' · passerar')).join(' · ')+'</div>':'')+
   (result.barrier_checks?.length?'<div class="combat-spell-rule-note">Beskyddare per mål: '+result.barrier_checks.map(c=>escAttr(combatants.find(t=>String(t.id)===String(c.target_id))?.name_snapshot||c.target_id)+' · '+c.checks.map(v=>'T20 '+v.roll+' / '+v.resistance.target+(v.blocked?' stoppad':' passerar')).join(', ')).join(' · ')+'</div>':'')+
   (info?'<div class="combat-spell-rule-note"><b>Om besvärjelsen</b> '+escAttr(info.slice(0,240))+(info.length>240?'…':'')+'</div>':'')+
   (result.erf&&result.erf.awarded>0?'<div class="combat-erf-result gained"><b>+'+escAttr(result.erf.awarded)+' ERF</b></div>':'')+
   (result.target_results?.length
    ?result.target_results.map(entry=>combatDamageResultHtml(entry.damage,true,combatResultMayShowKp(entry.target_id))).join('')
    :combatDamageResultHtml(result.damage,true,combatResultMayShowKp(result.target_id||action.target_combatant_id)))+
   '</div>'+
  '</div></div>'
}
// Compact facts: keep FV, EG, CL, PSY and optional rule ranges readable on mobile.
function combatMagicFactHtml(label,value,wide=false){
 return '<div class="combat-magic-fact'+(wide?' wide':'')+'"><span>'+escAttr(label)+'</span><b>'+escAttr(value)+'</b></div>'
}
function combatMagicFactsHtml(data,action){
 const eg=Math.max(1,Number(data.effect_grade)||1),fv=Number(data.spell_fv);
 const total=globalThis.aleaGrades?.total(data)??eg;
 const cl=Number.isFinite(fv)&&fv>0?Math.max(1,fv-2*(total-1)):'—';
 const spent=action.status==='resolved'?action.result?.psy_cost:null;
 const actor=combatants.find(row=>String(row.id)===String(action.combatant_id));
 const canEdit=action.status==='planned'&&data.spell_prepared&&!data.item_magic&&
  !!actor&&typeof combatCanManage==='function'&&(combatCanManage()||globalThis.aleaPlayerTurns?.can(actor))&&
  typeof combatIsActiveTurn==='function'&&combatIsActiveTurn(actor);
 const egValue=canEdit?
  '<div class="combat-magic-fact combat-magic-eg-control"><span>'+(eg===total?'EG · Effektgrad':'Styrka · '+total+' EG totalt')+'</span>'+
   '<div class="combat-magic-eg-actions">'+
    '<button type="button" aria-label="Minska effektgrad" onclick="stepCombatSpellEffect(\''+escAttr(actor.id)+'\',-1)"'+(eg===1?' disabled':'')+'>−</button>'+
    '<b aria-live="polite">'+escAttr(eg)+'</b>'+
    '<button type="button" aria-label="Öka effektgrad" onclick="stepCombatSpellEffect(\''+escAttr(actor.id)+'\',1)">+</button>'+
   '</div></div>':combatMagicFactHtml('EG',total);
 return '<div class="combat-magic-facts" aria-label="Besvärjelsens värden">'+
  combatMagicFactHtml('FV',data.spell_fv??'—')+
  egValue+
  combatMagicFactHtml('CL',cl)+
  combatMagicFactHtml(action.status==='resolved'?'PSY använd':'PSY',spent??(data.item_magic&&data.item_magic.psy_source!=='wearer'?0:total))+
  (data.item_magic?combatMagicFactHtml('Föremål',data.item_magic.item_name||'Magiskt föremål',true)+combatMagicFactHtml('Upprepningar','×'+(data.item_magic.effect_multiplier||1)):'')+
  (data.range_text?combatMagicFactHtml('Räckvidd',data.range_eg?globalThis.aleaGrades.measure(data,'range'):data.range_text,true):'')+
  (data.duration_text?combatMagicFactHtml('Varaktighet',data.duration_eg?globalThis.aleaGrades.measure(data,'duration'):data.duration_text,true):'')+
 '</div>'
}
function combatMagicHeaderHtml(actor,target,data,canChooseTarget=false,artwork=null,preparing=false,cutout=null){
 const kind=data.magic_binding?.kind||'manual';
 const area=kind==='area',needsTarget=['damage','status','heal'].includes(kind);
 const placeholder=kind==='object'?'Kartföremål':area?(data.area_center?'Område valt':'Välj område'):
   needsTarget?'Välj mål':kind==='manual'?'Inget särskilt mål':'Själv / omgivning';
 const description=area?'Områdesbesvärjelse':kind==='heal'?'Läkning':
   kind==='status'?'Magisk effekt':kind==='damage'?'Besvärjelsens mål':'';
 const mobileChoice=!preparing&&canChooseTarget;
 // A normal spell has no target in preparation SR, even when another
 // combatant is selected elsewhere on the map.
 const currentSr=typeof activeCombat!=='undefined'?(Number(activeCombat?.round_number)||1):1;
 const savedReadySr=Number(data.ready_round);
 // Until preparation starts no ready_round is fixed. Afterwards keep the
 // saved ready round rather than shifting the timer on every render.
 const firstCastSr=data.casting_spell===true&&Number.isInteger(savedReadySr)&&savedReadySr>0
  ?savedReadySr:currentSr+1;
 const suffix=[1,2].includes(firstCastSr%10)&&![11,12].includes(firstCastSr%100)?'a':'e';
 const firstCastLabel=firstCastSr+':'+suffix+' SR';
 const eg=Math.max(1,Math.round(Number(data.effect_grade)||1));
 const rawName=String(data.spell_name||'Besvärjelse').replace(/\s*\([^)]{1,12}\)\s*$/,'').trim();
 const shortName=rawName==='ELD'?'Eld':rawName;
 const spellHeading=preparing&&data.spell_prepared?{name:shortName,eg}:null;
 const preparationCard='<div class="combat-mini-side combat-duelist-card defender combat-magic-preparation">'+
  '<div class="combat-duelist-portrait combat-preparation-portrait" role="img" aria-label="Timglas: 1 SR förberedelse. Första möjliga kast: '+escAttr(firstCastLabel)+'">'+
   '<span class="combat-preparation-hourglass" aria-hidden="true">'+
    '<img src="./assets/combat/frames/preparation-hourglass-1sr.webp" width="300" height="400" alt="" decoding="async">'+
   '</span>'+
  '</div><div class="combat-duelist-copy">'+
   '<b class="combat-duelist-name combat-preparation-caption">Förbered</b>'+
  '</div></div>';
 const emptyPortrait=mobileChoice?
  '<button type="button" class="combat-duelist-portrait combat-portrait-target-button" onclick="combatToggleMagicTargetPicker()" aria-expanded="'+((typeof combatMobileMagicTargetPickerOpen!=='undefined'&&combatMobileMagicTargetPickerOpen)?'true':'false')+'" aria-controls="combatMagicTargetMenu" aria-label="Välj besvärjelsens mål"><span class="combat-magic-target-glyph">✧</span><span class="combat-portrait-pick-label">Välj mål</span></button>':
  '<div class="combat-duelist-portrait" aria-hidden="true"><span class="combat-magic-target-glyph">✧</span></div>';
 const targetCard=preparing?preparationCard:kind!=='object'&&!area&&target?
  combatMiniParticipantHtml('MÅL',target,description,canChooseTarget):
  '<div class="combat-mini-side combat-duelist-card defender magic-empty-target">'+
    emptyPortrait+
    '<div class="combat-duelist-copy"><span class="combat-duelist-role">'+escAttr(area?'OMRÅDE':needsTarget?'MÅL':'EFFEKT')+'</span>'+
      '<b class="combat-duelist-name">'+escAttr(placeholder)+'</b>'+
      '<small class="combat-duelist-meta">'+escAttr(kind==='object'?'Beröring':area?'Markera centrum på kartan':needsTarget?(mobileChoice?'Tryck på porträttet för att välja mål':'Välj kombattant'):'Inget individuellt mål')+'</small>'+
    '</div></div>';
 return '<div class="combat-mini-title combat-magic-heading">'+
  '<span class="combat-magic-eyebrow">MAGI'+(data.item_magic?' · FÖREMÅL':'')+' · '+escAttr(data.spell_name||'Besvärjelse')+'</span></div>'+
  '<div class="combat-mini-duel combat-magic-duel combat-illustrated-duel'+(preparing?' is-preparing':'')+'">'+
   combatMiniParticipantHtml('',actor,data.item_magic?.item_name||'')+
   '<div class="combat-mini-arrow combat-magic-arrow" aria-hidden="true">→</div>'+
    combatDuelCenterHtml('spell',data.spell_name||'Besvärjelse',cutout||artwork,null,null,spellHeading)+
    '<div class="combat-mini-arrow combat-magic-arrow" aria-hidden="true">→</div>'+
    
   targetCard+
  '</div>'
}
function combatMagicTargetIsReady(actor,action){
 const data=action?.source_data||{};
 return !!actor&&action?.status==='planned'&&data.casting_spell===true&&
  ['damage','status','heal'].includes(data.magic_binding?.kind)&&
  (Number(activeCombat?.round_number)||1)>=(Number(data.ready_round)||1)&&
  combatIsActiveTurn(actor)&&!combatCannotAct(actor)
}
function combatMagicTargetCandidates(actor,action){
 const kind=action?.source_data?.magic_binding?.kind;
 if(!combatMagicTargetIsReady(actor,action))return new Map();
 if(kind==='damage')return combatFireballTargets(actor,action);
 return new Map(combatSpellEffectTargets(actor,action).map(target=>[
  String(target.id),{mode:'magic',distance:combatAxialDistance(actor,target)}
 ]))
}
function combatToggleMagicTargetPicker(){
 const actor=combatActiveActor(),action=combatChosenAction(actor);
 if(!combatMagicTargetIsReady(actor,action))return;
 combatMobileMagicTargetPickerOpen=!combatMobileMagicTargetPickerOpen;
 renderCombat()
}
function combatChooseMagicTarget(id){
 const actor=combatActiveActor(),action=combatChosenAction(actor);
 if(!combatMagicTargetCandidates(actor,action).has(String(id)))return;
 combatMobileMagicTargetPickerOpen=false;
 combatSelectedTargetId=String(id);
 combatCloseRowActionMenu();
 renderCombat()
}
function combatMagicTargetPickerHtml(actor,action){
 const data=action?.source_data||{},kind=data.magic_binding?.kind;
 if(!actor||action?.status!=='planned'||data.casting_spell!==true||
  !['damage','status','heal'].includes(kind))return '';
 const currentRound=Number(activeCombat?.round_number)||1,readyRound=Number(data.ready_round)||currentRound;
 // During preparation, keep the entire target picker hidden.
 if(currentRound<readyRound)return '';
 if(!combatIsActiveTurn(actor))
  return '<div class="combat-magic-target-wait" role="status">Mål väljs när '+escAttr(actor.name_snapshot)+' står på tur i SR '+currentRound+'.</div>';
 const candidates=combatMagicTargetCandidates(actor,action);
 const selected=String(combatSelectedTargetId||'');
 const buttons=[...candidates.keys()].map(id=>{
  const target=combatants.find(row=>String(row.id)===id);
  if(!target)return '';
  const active=selected===id;
  return '<button type="button" class="combat-magic-target-option'+(active?' selected':'')+
   '" aria-pressed="'+active+'" onclick="combatChooseMagicTarget(\''+escAttr(id)+'\')">'+
    escAttr(target.name_snapshot||'Kombattant')+(active?' ✓':'')+'</button>'
 }).join('');
 // The clickable target portrait opens the picker. Do not repeat the
 // selected-target notice in a separate row beneath the three magic frames.
 if(!(typeof combatMobileMagicTargetPickerOpen!=='undefined'&&combatMobileMagicTargetPickerOpen)&&buttons)
  return '';
 return '<div id="combatMagicTargetMenu" class="combat-magic-target-picker" role="group" aria-label="Välj mål för besvärjelse">'+
  '<strong>Mål i kast-SR '+currentRound+'</strong>'+
  (buttons?'<div class="combat-magic-target-options">'+buttons+'</div>':
    '<small>Inga giltiga mål inom räckvidd och fri sikt. Kontrollera avstånd, terräng och målets status.</small>')+
  '</div>'
}
function combatMagicStatusHtml(label,detail,state){
 return '<div class="combat-magic-status" data-state="'+escAttr(state)+'" role="status" aria-live="polite">'+
  '<strong>'+escAttr(label)+'</strong>'+(detail?'<span>'+escAttr(detail)+'</span>':'')+'</div>'
}
/* Casting/confirmation keeps the existing round-button mechanics, including
   PSY spending, ammunition-like effect allocations, and status resistance. */
function combatMagicConfirmHtml(actor,action,casting,readyRound,currentRound){
 if(action?.status!=='planned'||!combatIsActiveTurn(actor))return '';
 const data=action.source_data||{},kind=data.magic_binding?.kind||'manual';
 const waiting=casting&&currentRound<readyRound;
 const selected=String(combatSelectedTargetId||'');
 const candidates=casting&&!waiting?combatMagicTargetCandidates(actor,action):new Map();
 const validTarget=candidates.has(selected);
 const healing=kind==='heal'&&casting&&!waiting&&
  typeof combatHealingTarget==='function'&&!!combatHealingTarget(actor,action,selected);
 const area=kind==='area'&&!!data.area_center&&
  (data.magic_binding.code!=='area_stenvagg'||!combatStonePlan(actor,data).reason)&&
  (!data.magic_binding?.cube||data.beskyddare_ritual_confirmed===true);
 const opening=kind==='object'&&!!globalThis.aleaOpenSpell?.selected(actor,action);
 const ready=!waiting&&(!casting||kind==='manual'||area||healing||opening||
  (['damage','status'].includes(kind)&&validTarget));
 const caption=!casting?(data.magic_casting?.quick?'Starta kvick besvärjelse':'Förbered besvärjelse'):
  waiting?'Klar i SR '+readyRound:'✦ Bekräfta kast';
 return '<div class="combat-action-confirm">'+
  '<button type="button" class="btn combat-confirm-magic" onclick="combatMagicButton(event,\''+escAttr(actor.id)+'\')"'+
   (!ready?' disabled':'')+'>'+escAttr(caption)+'</button>'+
  (casting?'<button type="button" class="btn combat-action-cancel combat-cancel-spell" onclick="combatCancelPreparedSpell(\''+escAttr(actor.id)+'\')">Avbryt besvärjelse</button>':'')+
  '</div>';
}
function combatSpellRollDetail(action){
 const result=action.result||{},fv=Number(action.source_data?.spell_fv)||10,eg=Number(result.effect_grade);
 if(result.interrupted)return 'Avbruten · '+result.psy_cost+' PSY';
 if(!Number.isFinite(result.roll)||!Number.isFinite(result.fv)||!Number.isFinite(eg))return 'Färdighetsslag genomfört';
 const total=globalThis.aleaGrades?.total(action.source_data)??eg;
 const modifier=Math.max(0,2*(total-1));
 return 'T20 '+result.roll+' mot '+result.fv+' · FV '+fv+(modifier?' − '+modifier:'')+' (EG '+total+')'+
  (total>eg?' · styrka '+eg+' · '+[globalThis.aleaGrades.measure(action.source_data,'range'),globalThis.aleaGrades.measure(action.source_data,'duration')].filter(Boolean).join(' · '):'')+
  (Number.isFinite(result.psy_cost)?' · '+result.psy_cost+' PSY':'')+
  (result.resisted?' · Målet motstod':result.antimagic?.reflected?' · Reflekterad av Antimagi':
    result.blocked_by_beskyddare?' · Stoppad av Beskyddare':'');
}
function combatSpellCastPanelHtml(){
 const actor=combatActiveActor();
 if(!actor)return '';
 // A spell panel belongs only to the active combatant's own selected action.
 // Never reuse another caster's last result when a new turn has no action.
 // combatChosenAction already retains this actor's unfinished spell across SR.
 const action=combatSpellAttemptThisRound(actor)||combatChosenAction(actor);
 if(!action||String(action.combatant_id)!==String(actor.id)||
    combatActionDefinition(action)?.key!=='spell_cast'||
    !action.source_data?.spell_prepared)return '';
 const data=action.source_data||{},kind=data.magic_binding?.kind||'manual';
 const casting=data.casting_spell===true,resolved=action.status==='resolved';
 // Use snapshotted artwork, or recover the master image for older prepared casts.
 // Keep the spell artwork for the center frame, never as a full-panel background.
 const backdrop=combatSpellArtworkForAction(action);
 const cutout=typeof combatSpellCutoutForAction==='function'?combatSpellCutoutForAction(action):null;
 const currentRound=Number(activeCombat?.round_number)||1,readyRound=Number(data.ready_round)||currentRound;
 const isQuick=data.magic_casting?.quick===true;
 const preparing=!resolved&&action.status==='planned'&&!isQuick&&
  (!casting||currentRound<readyRound);
 const targetId=resolved?String(action.target_combatant_id||''):
  casting&&currentRound>=readyRound?String(combatSelectedTargetId||''):'';
 const selectedTarget=combatants.find(row=>String(row.id)===targetId)||null;
 // A damage spell cannot target its caster: the default active-combatant
 // selection must not be treated as a valid target.
 const target=kind==='damage'&&String(selectedTarget?.id||'')===String(actor.id)?null:selectedTarget;
 // Keep secondary rule controls closed by default, but reveal them when
 // resistance or a ritual is the necessary next step of confirmation.
 const autoOpenExtras=casting&&currentRound>=readyRound&&(
  (kind==='status'&&data.magic_binding?.requires_resistance&&!!target&&
   (data.resistance_target_id!==String(target.id)||
    !['resisted','affected'].includes(data.resistance_decision)))||
  kind==='object'||data.magic_binding?.code==='area_stenvagg'||
  (kind==='area'&&data.magic_binding?.cube&&data.beskyddare_ritual_confirmed!==true)||
  (typeof combatActionMenuKind!=='undefined'&&combatActionMenuKind==='magic'&&
   typeof combatActionMenuId!=='undefined'&&String(combatActionMenuId||'')===String(actor.id)));
 let label='Vald besvärjelse',detail='',state='selected',instruction='';
 if(resolved){
  const outcomes={success:'Lyckat',special:'Särskilt',perfect:'Perfekt',fail:'Misslyckat',fumble:'Fummel'};
  label=action.result?.interrupted?'Avbruten':outcomes[action.result?.outcome]||'Genomförd';
  detail=action.result?.interrupted?'Koncentrationen bröts':'Färdighetsslag genomfört';state=String(action.result?.outcome||'resolved');
 }else if(action.status==='resolving'||action.status==='pending'){
  label='Kastas';detail=action.result?.awaiting_antimagic?'Väntar på Antimagi':'Väntar på resultat';state='resolving';
 }else if(!casting){
  label=isQuick?'Kvick besvärjelse':'Förbered besvärjelse';
  detail=isQuick?'Kastas direkt i SR '+currentRound:'Klar att förbereda för SR '+(currentRound+1);
  state=isQuick?'selected':'preparing';
  instruction=isQuick?'Tryck ✦ för att påbörja kastet direkt i SR '+currentRound+'.':
   'Tryck ✦ för att förbereda besvärjelsen.';
 }else if(currentRound<readyRound){
  label='Förbereder besvärjelse';detail='Klar i SR '+readyRound;state='preparing';
  instruction='Vänta till SR '+readyRound+' innan du kastar.';
 }else if(kind==='object'){
  const obj=globalThis.aleaOpenSpell?.selected(actor,action);
  label=obj?'Klar att kasta':'Välj lås';detail=obj?.name||'Beröring';state=obj?'ready':'target';
  instruction=obj?'Tryck ✦ för att kasta på valt föremål.':'Välj en låst dörr, kista eller låda inom räckhåll.';
 }else if(kind==='area'&&data.magic_binding?.cube&&!data.beskyddare_ritual_confirmed){
  label='Väntar på SL';detail='Ritualen måste bekräftas';state='preparing';
  instruction='SL bekräftar ritualen innan besvärjelsen kastas.';
 }else if(kind==='area'&&!data.area_center){
  label='Välj område';detail='Välj centrum på kartan';state='target';
  instruction='Välj ett centrum på kartan.';
 }else if(['damage','status','heal'].includes(kind)&&!target){
  label='Välj mål';detail='Klar för färdighetsslag';state='target';
  instruction=kind==='heal'?'Välj mål. Om ingen annan är inom räckvidd helas du automatiskt.':'Välj ett mål på kartan eller i turordningen.';
 }else{
  label='Klar att kasta';detail=data.magic_casting?.quick?'Kvick besvärjelse':'Effekt enligt besvärjelsens regler';state='ready';
  instruction=kind==='manual'?'Tryck ✦ för att kasta. SL avgör effekten efter slaget.':
   kind==='area'?'Tryck ✦ för att kasta på det valda området.':
   'Målet är valt. Tryck ✦ igen för att kasta.';
 }
 if(!resolved&&globalThis.aleaElementals&&(combatCanManage()||globalThis.aleaPlayerTurns?.owns(actor))){
  const summon=globalThis.aleaElementals.duration(action);
  if(summon?.error){label='FV saknas';detail='Kontrollera besvärjelsens FV';instruction=summon.error}
  else if(summon){
   detail+=' · '+summon.rounds+' SR inklusive framkallningsronden';
   if(state==='ready')instruction='Tryck ✦ för att kasta. SL placerar elementaren efter ett lyckat slag.';
  }
 }
 const carousel=(!casting&&!resolved)?combatSpellCarouselHtml(actor,action):'';
 // HERMES: in preparation mode the bronze cryptex has its own real DOM layer
 // BEFORE the spell card. This is necessary because #combatActionPanel uses
 // display:contents on mobile, so z-index on that wrapper cannot work.
 return (carousel?'<div class="combat-magic-float-shell combat-mini-magic" data-cryptex-layer="floating">':'')+
  carousel+
  '<section class="combat-mini-attack combat-mini-magic '+(resolved?'resolved':'planning')+'">'+
  combatMagicHeaderHtml(actor,target,data,combatMagicTargetIsReady(actor,action),backdrop,preparing,cutout)+
  (preparing?'':combatMagicTargetPickerHtml(actor,action))+
  (resolved?
   combatSpellResultHtml(action):
   // Keep just the cast button below the gold-framed pictures. Optional
   // rule controls remain on the same compact footer row until opened.
   '<div class="combat-magic-footer">'+
    (globalThis.aleaGrades?.button(actor,action)||'')+
    (casting&&currentRound>=readyRound?
     '<details class="combat-magic-extra"'+(autoOpenExtras?' open':'')+'><summary>Fler magival</summary>'+
      (typeof combatMagicTargetChooserHtml==='function'?combatMagicTargetChooserHtml(actor,action):'')+'</details>':'')+
    combatMagicConfirmHtml(actor,action,casting,readyRound,currentRound)+
   '</div>')+
 '</section>'+(carousel?'</div>':'')
}
/* Compact reaction renderer: exactly three slots on all screens.
 * Each equipment category uses its strongest legal Expert FV option.
 * The rules still run exclusively through chooseCombatParry/declineCombatParry. */
function combatDefenseReactionHtml(pending){
 if(globalThis.aleaPlayerTurns?.gm===false&&!globalThis.aleaPlayerTurns.owns(pending.defender))
  return '<div class="combat-mini-title" role="status">Inväntar försvar</div>';
 const {attack,defender,options=[]}=pending;
 const safe=value=>escAttr(value);
 const argument=value=>safe(JSON.stringify(String(value)));
 const defenderArg=argument(defender.id),attackArg=argument(attack.id);
 const profile=typeof combatAttackProfile==='function'?combatAttackProfile(defender):{};
 const current=profile?.currentEquipment||{};
 const legal=kind=>options.filter(option=>option?.kind===kind&&Number(option.fv)>0);
 const best=kind=>legal(kind).sort((a,b)=>Number(b.fv)-Number(a.fv))[0]||null;
 // The displayed weapons must be the defender's held equipment, even when
 // a thrown weapon cannot legally parry. The legal options ONLY control rolls.
 const equippedWeapons=Array.isArray(profile.weapons)?profile.weapons:[];
 const heldIds=[current.leftHand,current.rightHand]
  .filter(ref=>ref?.kind==='weapon'&&ref.itemId)
  .map(ref=>String(ref.itemId))
  .filter((id,index,ids)=>ids.indexOf(id)===index);
 const heldWeapons=heldIds.map(id=>{
  const option=legal('weapon').find(entry=>
   String(entry.item?.equipId||entry.item?.id||'')===id)||null;
  const item=equippedWeapons.find(entry=>String(entry.equipId||entry.id||'')===id)||
   option?.item||null;
  return {id,item,option};
 });
 // Mirrors the Runda equipment artwork: personal override, master and crop.
 const equipmentArt=(option,kind,displayItem=undefined)=>{
  const item=displayItem===undefined?(option?.item||null):displayItem;
  const master=item?(kind==='shield'
   ?(typeof characterShieldRule==='function'?characterShieldRule(item):null)
   :(typeof ruleWeaponForItem==='function'?ruleWeaponForItem(item):null)):null;
  const quadrant=master?.combat_crop_quadrant||item?.combat_crop_quadrant||'top-right';
  const crop=['top-left','top-right','bottom-left','bottom-right','full'].includes(quadrant)?quadrant:'top-right';
  const path=item?.imageOverridePath||master?.image_path||item?.image_path||'';
  const url=path&&typeof window!=='undefined'?window.aleaEquipmentArt?.src(path)||'':'';
  const magical=!!item&&(typeof window!=='undefined'
   ?(window.aleaCharacterItemMagic?.magical?.(item)??(item.isMagical===true||item.magic?.enabled===true))
   :(item.isMagical===true||item.magic?.enabled===true));
  const ref=current.leftHand?.kind==='weapon'?current.leftHand:null;
  const other=current.rightHand?.kind==='weapon'?current.rightHand:null;
  const both=kind==='weapon'&&ref?.itemId&&String(ref.itemId)===String(other?.itemId)&&
   (Number(ref.hands)===2||Number(other.hands)===2);
  const fallback=kind==='shield'?'🛡':'⚔';
  const symbol=url?'<img class="combat-defense-art-img" src="'+safe(url)+'" alt="" loading="lazy">':
   '<span class="combat-defense-art-fallback" aria-hidden="true">'+fallback+'</span>';
  return '<span class="combat-defense-choice-art combat-defense-item-art'+(both?' twohand':'')+
   (magical?' magical':'')+'" data-defense-art="'+kind+'" data-combat-crop="'+crop+'" aria-hidden="true">'+
    symbol+(magical?'<span class="alea-magic-item-dot" aria-hidden="true"><img src="./features/character/assets/alea-magic-item-sigil.png" alt=""></span>':'')+
   '</span>'
 };
 const chooseAttr=option=>option?' onclick="combatSubmitDefenseChoice(this,&#39;parry&#39;,'+
  defenderArg+','+attackArg+','+argument(option.key)+')"':' disabled aria-disabled="true"';
 const defenseChoice=(kind)=>{
  const isShield=kind==='shield',label=isShield?'Sköld':'Vapen';
  const held=!isShield&&heldWeapons.length?heldWeapons[0]:null;
  const option=held?held.option:best(kind);
  const displayItem=held?held.item:option?.item||null;
  const description=displayItem?.name||option?.name||(isShield?'Ingen sköld':'Inget parervapen');
  const detail=option?'FV '+safe(option.fv):'—';
  const accessible=(isShield?'Sköldparering':'Vapenparering')+' · '+description+
   (option?' · FV '+option.fv:' · Ej tillgänglig');
  return '<button type="button" class="btn combat-parry-btn combat-defense-choice '+kind+
   (option?'':' is-disabled')+'" title="'+safe(accessible)+'" aria-label="'+safe(accessible)+'"'+
   chooseAttr(option)+'>'+
   equipmentArt(option,kind,displayItem)+
   '<span class="combat-defense-choice-text">'+(isShield?'<strong>'+label+'</strong>':'')+
     '<small>'+safe(description)+'</small></span>'+
   '<span class="combat-defense-choice-fv">'+detail+'</span>'+
   '</button>';
 };
 // Both hands always display their own item, even if only one can parry.
 // A two-handed weapon occupies both slots but appears only once.
 const dual=heldWeapons.length===2?heldWeapons:[];
 const weaponChoice=dual.length===2?'<div class="combat-defense-choice weapon combat-defense-multi" role="group" aria-label="Vapenparering · välj hand">'+
  '<div class="combat-defense-weapon-options">'+dual.map(({item,option})=>{
   const label=item?.name||option?.name||'Okänt vapen';
   const accessible='Vapen · '+label+(option?' · Parera med FV '+option.fv:' · Ej parerbart');
   return '<button type="button" class="combat-defense-weapon-option'+(option?'':' is-disabled')+'" title="'+safe(accessible)+
    '" aria-label="'+safe(accessible)+'"'+chooseAttr(option)+'>'+
     equipmentArt(option,'weapon',item)+
     '<span class="combat-defense-weapon-label">'+safe(label)+'</span>'+
     '<span class="combat-defense-choice-fv">'+(option?'FV '+safe(option.fv):'—')+'</span>'+
    '</button>'
  }).join('')+'</div></div>':defenseChoice('weapon');
 return '<aside class="combat-mini-parry combat-defense-drawer combat-defense-compact" role="group" aria-label="Försvarsreaktion för '+safe(defender.name_snapshot)+'">'+
  '<div class="combat-defense-drawer-head">'+
   '<span class="combat-defense-drawer-emblem" aria-hidden="true">🛡</span>'+
   '<div><small>FÖRSVAR</small><strong>'+safe(defender.name_snapshot)+'</strong></div>'+
   '<span class="combat-defense-drawer-alert">VÄLJ</span>'+
  '</div>'+
  '<div class="combat-defense-drawer-actions" role="group" aria-label="Välj försvar">'+
   defenseChoice('shield')+weaponChoice+
   '<button type="button" class="btn combat-take-hit-btn combat-defense-choice combat-defense-decline take-hit"'+
    ' title="Ta smällen utan parering" aria-label="Ta smällen utan parering"'+
    ' onclick="combatSubmitDefenseChoice(this,&#39;take-hit&#39;,'+defenderArg+','+attackArg+')">'+
    '<span class="combat-defense-choice-art" data-defense-art="take-hit" aria-hidden="true">💥</span>'+
    '<span class="combat-defense-choice-text"><strong>Ta smällen</strong><small>Ingen parering</small></span>'+
    '<span class="combat-defense-choice-fv" aria-hidden="true">→</span>'+
   '</button>'+
  '</div>'+
 '</aside>'
}
/* v0.35.156 – reactions retract before resolving, on mobile and desktop.
 * Existing dice/defense functions remain the sole rules authority. */
let combatDefenseChoiceBusy=false;
function combatSubmitDefenseChoice(button,kind,defenderId,attackActionId,parryKey=''){
 const pending=combatPendingParryOpportunity();
 if(globalThis.aleaPlayerTurns?.gm===false&&!globalThis.aleaPlayerTurns.owns(pending?.defender))return;
 if(combatDefenseChoiceBusy||(!combatCanManage()&&!globalThis.aleaPlayerTurns?.owns(pending?.defender))||!pending||
    String(pending.defender.id)!==String(defenderId)||
    String(pending.attack.id)!==String(attackActionId)||
    (kind!=='parry'&&kind!=='take-hit')||
    (kind==='parry'&&!pending.options.some(option=>String(option.key)===String(parryKey))))return;
 combatDefenseChoiceBusy=true;
 const drawer=button?.closest?.('.combat-defense-drawer')||null;
 // Retain the original disabled equipment slots if the roll fails.
 const originalDisabled=new Map();
 if(drawer){
  drawer.classList.add('is-retracting');
  drawer.setAttribute('aria-busy','true');
  drawer.querySelectorAll('button').forEach(choice=>{
   originalDisabled.set(choice,choice.disabled);
   choice.disabled=true
  });
 }
 const reduced=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 // Start the decision while the drawer retracts. Hold the lock through both.
 const delay=reduced?0:240;
 const overlap=typeof window!=='undefined'&&window.ALEA_SUPABASE_CONFIG?.name==='development';
 const sliding=delay&&typeof window!=='undefined'&&(window.aleaRouteFrame||overlap)?new Promise(r=>setTimeout(r,delay)):null;
 const submit=async()=>{
  try{
   if(kind==='parry')await chooseCombatParry(defenderId,attackActionId,parryKey);
   else await declineCombatParry(defenderId,attackActionId);
  }catch(error){
   console.error('Kunde inte genomföra försvarsreaktionen',error);
   alert('Försvarsreaktionen misslyckades: '+(error?.message||error));
  }finally{
   if(sliding)await sliding;
   combatDefenseChoiceBusy=false;
   // If the underlying roll failed the reaction remains pending; restore
   // this drawer so the GM can choose again without a forced page refresh.
   if(drawer?.isConnected){
    drawer.classList.remove('is-retracting');
    drawer.removeAttribute('aria-busy');
    drawer.querySelectorAll('button').forEach(choice=>{choice.disabled=originalDisabled.get(choice)===true});
   }
  }
 };
 if(overlap||(typeof window!=='undefined'&&window.aleaDuelFrame))void submit();
 else setTimeout(submit,sliding?0:delay);
}
function combatTogglePortraitTargetPicker(){
 const actor=combatActiveActor(),action=combatChosenAction(actor);
 if(combatActionDefinition(action)?.type!=='attack'||action?.status!=='planned')return;
 combatMobileTargetPickerOpen=!combatMobileTargetPickerOpen;
 if(!combatPaintTarget(actor,null,true))renderCombat()
}
function combatChoosePortraitTarget(id){
 if(!combatCurrentAttackTargets().has(String(id)))return;
 combatMobileTargetPickerOpen=false;
 if(String(combatSelectedTargetId||'')===String(id)){
  if(!combatPaintTarget(combatActiveActor(),id,true))renderCombat();
  return
 }
 selectCombatTarget(id)
}
function combatPortraitTargetPickerHtml(targets,target){
 if(!combatMobileTargetPickerOpen)return '';
 const choices=[...targets.entries()].map(([id,info])=>{
  const row=combatants.find(c=>String(c.id)===String(id));
  if(!row)return '';
  const chosen=String(target?.id||'')===String(id);
  return '<button type="button" class="combat-portrait-target-option'+(chosen?' selected':'')+
   '" aria-pressed="'+chosen+'" onclick="combatChoosePortraitTarget(\''+escAttr(id)+'\')">'+
   '<span>'+escAttr(row.name_snapshot||'Kombattant')+'</span>'+
   '<small>'+escAttr(info?.distance??'—')+' hex'+(chosen?' · VALD':'')+'</small></button>'
 }).join('');
 return '<div id="combatPortraitTargetMenu" class="combat-portrait-target-picker" role="group" aria-label="Välj mål till attacken">'+
  '<strong>Välj försvarare</strong>'+
  (choices?'<div class="combat-portrait-target-options">'+choices+'</div>':
   '<small>Inga giltiga mål inom räckvidd och sikt.</small>')+
 '</div>'
}
function combatMovementPanelHtml(){
 const actor=combatMovementPlanningActor(),plan=combatMovementPlan;
 if(!actor||!plan)return '';
 const cost=Math.max(0,Number(plan.cost)||0),remaining=combatMovementAllowance(actor);
 const destination=cost>0?'Hex '+plan.q+', '+plan.r+' · '+cost+' steg':'Välj destination på kartan';
 return '<section class="combat-mini-attack combat-action-placeholder combat-movement-panel" aria-label="Förflyttning">'+
  '<div class="combat-action-placeholder-label"><span aria-hidden="true">➜</span><b>Förflyttning</b></div>'+
  '<p class="combat-action-placeholder-copy">'+escAttr(destination)+' · kvar '+escAttr(remaining)+'</p>'+
  (globalThis.aleaAdventureTacticalReadability?.terrainKey(combatFlightCapabilities(actor,true).ignore_terrain)||'')+
  '<div class="combat-action-confirm">'+
   '<button type="button" class="btn combat-confirm-movement" onclick="combatMovementButton(event,\''+escAttr(actor.id)+'\')"'+
   (!cost?' disabled':'')+'>Bekräfta förflyttning</button>'+
   '<button type="button" class="btn combat-action-cancel" onclick="combatCancelMovementPanel()">Avbryt</button>'+
  '</div></section>';
}
function combatCancelMovementPanel(){
 combatMovementPlan=null;combatMovementLastClick=null;renderCombat();
}
function combatOtherPanelHtml(){
 const actor=combatActiveActor(),chosen=combatChosenAction(actor),def=combatActionDefinition(chosen);
 const open=!!actor&&((String(combatActionMenuId||'')===String(actor.id)&&combatActionMenuKind==='other')||def?.key==='other');
 if(!open||combatIsMovementPlanning(actor))return '';
 if(globalThis.aleaPlayerTurns){
  const done=def?.key==='other'&&chosen?.status==='resolved';
  const canAct=combatCanUseActionMenu(actor)&&!combatShieldReactionUsed(actor);
  return '<section class="combat-mini-attack combat-other-panel" aria-label="Annan handling">'+
   (done?'<b>Handling utförd</b><p>'+escAttr(chosen.result?.description||'Annan handling')+'</p>':
    canAct?'<label>Annan handling <input id="turnOtherNote" maxlength="160" placeholder="Vad gör du?"></label>'+
     '<p>Handlingen sparas i stridsloggen. SL avgör effekten.</p>'+
     '<button type="button" class="btn" onclick="aleaPlayerTurns.other(\''+actor.id+'\')">Utför handling</button>'+
     (actor.source_type==='character'?'<button type="button" class="btn" onclick="chooseCombatPrimaryAction(\''+actor.id+'\',\'weapon_switch\')">Byt eller dra vapen</button>':''):'')+
   '</section>';
 }
 const selected=def?.key==='other'&&chosen?.status==='planned';
 return '<section class="combat-mini-attack combat-action-placeholder combat-other-panel" aria-label="Annan handling">'+
  '<div class="combat-action-placeholder-label"><span aria-hidden="true">⚙</span><b>Annan handling</b></div>'+
  '<p class="combat-action-placeholder-copy">'+
    (selected?'Annan handling vald för denna SR.':'Välj annan handling för denna SR.')+
    ' Fler val och detaljer kommer senare.</p>'+
  (!selected?'<div class="combat-action-confirm"><button type="button" class="btn" onclick="chooseCombatPrimaryAction(\''+escAttr(actor.id)+'\',\'other\')">Välj annan handling</button></div>':'')+
 '</section>';
}
function combatAttackPanelHtml(){
 const antimagic=combatAntimagicPromptHtml();if(antimagic)return antimagic;
 if(globalThis.aleaPlayerTurns&&combatActionMenuKind==='other'&&combatActionMenuId===combatActiveActor()?.id&&!combatPendingParryOpportunity())return combatOtherPanelHtml();
 const magic=combatSpellCastPanelHtml();if(magic)return magic;
 const pending=combatPendingParryOpportunity();
 if(pending){
  const attack=pending.attack,result=attack.result||{};
  const attackWeapon=result.weapon_name||attack.source_data?.weapon_name||'Vapen';
  const optionText=pending.options.map(option=>option.name).join(' / ');
  return '<section class="combat-mini-attack reaction combat-defense-attack">'+
   '<div class="combat-mini-title"><b>Lyckat närstridsanfall</b></div>'+
   '<div class="combat-mini-duel combat-illustrated-duel">'+
    combatMiniParticipantHtml('ATTACKERAR',pending.attacker,'')+
    '<div class="combat-mini-arrow">→</div>'+
    combatDuelCenterHtml('weapon',attackWeapon,typeof combatActionWeapon==='function'?combatActionWeapon(pending.attacker,attack,'auto'):null)+
    '<div class="combat-mini-arrow" aria-hidden="true">→</div>'+
    combatMiniParticipantHtml('FÖRSVARAR',pending.defender,optionText)+
   '</div>'+
   combatAttackResultHtml(attack)+
   combatDefenseReactionHtml(pending)+
  '</section>'
 }
 const movement=combatMovementPanelHtml();if(movement)return movement;
 const actor=combatActiveActor(),action=combatChosenAction(actor),def=combatActionDefinition(action);
 if(actor&&def?.key==='spell_cast'&&action?.status==='planned'&&!action.source_data?.spell_prepared){
  return '<div class="combat-magic-float-shell combat-mini-magic" data-cryptex-layer="floating">'+
   combatSpellCarouselHtml(actor,action)+
   '<section class="combat-mini-attack combat-mini-magic combat-magic-select-panel planning" aria-label="Välj besvärjelse">'+
   combatMagicHeaderHtml(actor,null,{spell_name:'Välj besvärjelse',spell_prepared:false},false,null,true,null)+
   '<div class="combat-magic-footer"><div class="combat-action-confirm"><button class="btn combat-confirm-magic" type="button" disabled>Förbered besvärjelse</button></div></div></section></div>';
 }
 const other=combatOtherPanelHtml();if(other)return other;
 if(!actor||def?.type!=='attack')return '';
 const targets=combatCurrentAttackTargets();
 const resolvedTargetId=action.status==='resolved'&&action.target_combatant_id?String(action.target_combatant_id):'';
 const plannedTargetId=String(combatSelectedTargetId||'');
 const panelTargetId=resolvedTargetId||(plannedTargetId&&targets.has(plannedTargetId)?plannedTargetId:'');
 const target=combatants.find(row=>String(row.id)===String(panelTargetId||''))||null;
 const mode=def.mode||action?.source_data?.mode||'auto',selectedWeapon=combatActionWeapon(actor,action,mode);
 let instruction='';
 if(action.status==='planned'){
  if(!target)instruction='Välj mål via porträttet eller kartan.';
  else if(!selectedWeapon)instruction='Välj vapen för attacken.';
 }
 const targetInfo=target&&selectedWeapon?combatAttackTargetInfo(actor,target,selectedWeapon,mode):null;
 const availableWeapons=target?combatAttackWeaponOptions(actor,mode).filter(weapon=>
  combatAttackTargetInfo(actor,target,weapon,mode)):[];
 const canConfirm=action.status==='planned'&&!!target&&
  (!!targetInfo||(!selectedWeapon&&availableWeapons.length===1));
 return '<section class="combat-mini-attack '+(action.status==='resolved'?'resolved':'planning')+'">'+
  '<div class="combat-mini-duel combat-illustrated-duel">'+
   combatMiniParticipantHtml('ATTACKERAR',actor,'')+
   '<div class="combat-mini-arrow">→</div>'+
   combatDuelCenterHtml('weapon',selectedWeapon?.name||action.source_data?.weapon_name||'Välj vapen',selectedWeapon,actor,action)+
   '<div class="combat-mini-arrow" aria-hidden="true">→</div>'+
   combatMiniParticipantHtml('FÖRSVARAR',target,target?(targetInfo?(targetInfo.mode==='melee'?'Närstrid':'Avstånd')+' · '+targetInfo.distance+' hex':'Valt mål'):'—',action.status==='planned')+
  '</div>'+
  (action.status==='planned'?combatPortraitTargetPickerHtml(targets,target):'')+
  (action.status==='planned'?combatAttackPanelWeaponHtml(actor,action,target):'')+
  (instruction?'<div class="combat-mini-instruction">'+escAttr(instruction)+'</div>':'')+
  (action.status==='planned'?'<div class="combat-action-confirm">'+
   '<button type="button" class="btn combat-confirm-attack" onclick="combatAttackButton(event,\''+escAttr(actor.id)+'\')"'+
   (!canConfirm?' disabled':'')+'>⚔ Bekräfta attack</button></div>':'')+
  (action.status==='resolved'?combatAttackResultHtml(action):'')+
 '</section>'
}

function combatTurnPortraitHtml(combatant){
 if(!combatant)return '';
 const roleClass=combatant.source_type==='character'?'player-row':combatant.source_type==='npc'?'npc-row':'enemy-row';
 // The active card uses the regular portrait, never the map's framed hex token.
 const url=combatRowPortraitUrl(combatant,{allowCombatIcon:false}),initials=combatTokenInitials(combatant.name_snapshot||'?');
 return '<span class="combat-turn-portrait '+roleClass+'" role="img" aria-label="Porträtt: '+escAttr(combatant.name_snapshot||'Kombatant')+'">'+
  (url?'<img src="'+escAttr(url)+'" alt="">':'<b class="combat-turn-portrait-initials" aria-hidden="true">'+escAttr(initials)+'</b>')+
 '</span>'
}
function combatTurnActionState(combatant,action,def){
 if(!combatant)return{key:'none',label:'Ingen handling'};
 // A defense can still be in flight after the last local option disappears.
 const result=action?.result;
 if((result?.awaiting_parry===true&&!result.hit_resolved&&!result.parry_decision)||
    result?.awaiting_antimagic===true||combatPendingParryOpportunity()||combatPendingAntimagic()){
  return{key:'reaction',label:'Reaktion'}
 }
 if(combatIsMovementPlanning(combatant))return{key:'move',label:'Förflyttning'};
 if(def?.type==='attack'||def?.key==='attack')return{key:'attack',label:'Attack'};
 if(def?.key==='spell_cast'){
  const label=action.source_data?.spell_prepared?'Magi · '+(action.source_data.spell_name||'förberedd'):'Förbered magi';
  return{key:'spell',label:action.status==='resolved'?'Magi':label}
 }
 if(def?.type==='other')return{key:'other',label:'Övriga handlingar'};
 if(def)return{key:'none',label:def.automatic?'Förflyttning':def.label};
 return{key:'none',label:'Redo'}
}
/* Real master artwork for the active combatant: equipped weapons, shield,
   worn armor and the ammunition for currently equipped ranged weapons only. */
function combatTurnEquipmentHtml(combatant){
 const profile=combatAttackProfile(combatant),eq=profile.currentEquipment||{};
 const weapons=Array.isArray(profile.weapons)?profile.weapons:[];
 const shields=Array.isArray(profile.shields)?profile.shields:[];
 const armor=Array.isArray(profile.armor)?profile.armor:[];
 const equipment=Array.isArray(profile.equipment)?profile.equipment:[];
 const masterArt=path=>typeof window!=='undefined'?window.aleaEquipmentArt?.src(path)||'':'';
 const srcImg=(path,cls='')=>{
  const url=masterArt(path);
  return url?'<img class="'+cls+'" src="'+escAttr(url)+'" alt="" loading="lazy">':'';
 };
 const itemForRef=(ref,kind)=>ref?.itemId?
  (kind==='weapon'?weapons:kind==='shield'?shields:kind==='equipment'?equipment:armor).find(
   item=>String(item.equipId||item.id||'')===String(ref.itemId))||null:null;
 const weaponRule=item=>item?(typeof ruleWeaponForItem==='function'?ruleWeaponForItem(item):null):null;
 const shieldRule=item=>item?(typeof characterShieldRule==='function'?characterShieldRule(item):
  (typeof ruleShields!=='undefined'?ruleShields:[]).find(r=>String(r.id)===String(item.shieldTypeId||item.shield_id||''))):null;
 const magicalItem=item=>!!item&&(window.aleaCharacterItemMagic?.magical?.(item)??(item.isMagical===true||item.magic?.enabled===true));
 const cropValue=(master,item)=>{
  const quadrant=master?.combat_crop_quadrant||item?.combat_crop_quadrant||'top-right';
  return ['top-right','top-left','bottom-right','bottom-left','full'].includes(quadrant)?quadrant:'top-right';
 };
 const imageTile=(kind,label,item,path,wide=false,count=null,crop='top-right',description='')=>{
  const img=srcImg(path,'combat-turn-art');
  const magical=magicalItem(item);
  const magicBadge=magical?'<span class="alea-magic-item-dot" aria-hidden="true"><img src="./features/character/assets/alea-magic-item-sigil.png" alt="" loading="lazy"></span>':'';
  const name=item?.name||'Ingen';
  return '<div class="combat-turn-equip combat-turn-equip-art '+kind+(wide?' twohand':'')+(magical?' magical':'')+(magical&&!img?' magical-no-art':'')+'" data-combat-crop="'+crop+'">'+
   '<span>'+escAttr(label)+'</span>'+
   '<div class="combat-turn-art-frame">'+(img||'<b class="combat-turn-art-empty">—</b>')+
    (count===null?'':'<b class="combat-turn-ammo-count" title="'+count+' facklor kvar">'+count+'</b>')+magicBadge+'</div>'+
   '<small title="'+escAttr(description||name)+'">'+escAttr(name)+'</small></div>';
 };
 const left=eq.leftHand,right=eq.rightHand;
 const merged=!!(left?.kind==='weapon'&&right?.kind==='weapon'&&left.itemId&&
  String(left.itemId)===String(right.itemId)&&
  (Number(left.hands)===2||Number(right.hands)===2));
 const shownWeapons=[],seenKeys=new Set();
 const hand=(slot,label)=>{
  const ref=eq[slot],kind=ref?.kind,item=['weapon','shield','equipment'].includes(kind)?itemForRef(ref,kind):null;
  if(kind==='weapon'&&item){
   const rule=weaponRule(item),key=String(item.equipId||item.id||ref.itemId);
   if(!seenKeys.has(key)){shownWeapons.push({item,rule});seenKeys.add(key)}
   return imageTile('weapon',label,item,item.imageOverridePath||rule?.image_path||item.image_path,false,null,cropValue(rule,item));
  }
  if(kind==='shield'&&item&&combatShieldDestroyed(combatant,item)){
   return imageTile('empty',label,{name:(item.name||'Sköld')+' · totalförstörd'},null)
  }
  if(kind==='shield'&&item){const rule=shieldRule(item);return imageTile('shield',label,item,item.imageOverridePath||rule?.image_path||item.image_path,false,null,cropValue(rule,item));}
  if(kind==='equipment'&&item){
   const catalog=window.aleaEquipmentCatalog;
   const count=catalog?.torchCount({equipment},item)??null;
   return imageTile('carryable',label,item,catalog?.imagePath(item)||item.image_path,false,count)
  }
  return imageTile('empty',label,null,null)
 };
 const separateHands=()=>{
  const roles=combatant?.source_type==='character'&&globalThis.aleaArmRoles;
  if(!roles)return hand('rightHand','Höger hand')+hand('leftHand','Vänster hand');
  const main=profile.swordSlot||roles.resolve(profile),other=roles.opposite(main);
  return hand(main,roles.label(main,main))+hand(other,roles.label(main,other))
 };
 let hands;
 if(merged){
  const item=itemForRef(left,'weapon');
  if(item){
   const rule=weaponRule(item);
   shownWeapons.push({item,rule});
   // The upper-right source quadrant contains the weapon head in Narsil art.
   // Crop it consistently before the two-handed 45-degree presentation.
   hands=imageTile('weapon','Båda händerna',item,item.imageOverridePath||rule?.image_path||item.image_path,true,null,'top-right');
  }else hands=separateHands();
 }else hands=separateHands();
 const pieces=combatWornArmor(profile);
 const worn=pieces[0]?.item||(combatant?.source_type==='character'?null:
  armor.find(item=>['torso','body','chest'].includes(String(item.slot||item.zone||'').toLowerCase()))||armor[0]||null);
 const armorRule=worn?(typeof ruleArmorTypes!=='undefined'?ruleArmorTypes:[]).find(r=>
  String(r.id)===String(worn.armorTypeId||worn.armor_type_id||'')||
  (worn.armorTypeKey&&r.type_key===worn.armorTypeKey)||
  String(r.name||'').localeCompare(String(worn.name||''),'sv',{sensitivity:'base'})===0):null;
 const artField='image_'+(pieces[0]?.slot||'torso')+'_path';
 const armorArt=armorRule?.[artField]||worn?.[artField]||armorRule?.image_path||worn?.image_path;
 const coverage=pieces.map(p=>p.label+' · '+p.item.name).join(' / ');
 const armorHtml=imageTile('armor','Rustning',worn,armorArt,false,null,cropValue(armorRule,worn),coverage);
 const projectileEntries=[],projectileKeys=new Set();
 for(const {item,rule} of shownWeapons){
  const category=rule?.category||item.weaponCategory||item.category;
  if(category!=='projectile'&&category!=='thrown')continue;
  const key=String(rule?.projectile_key||item.projectileKey||item.projectile_key||
   (typeof canonicalWeaponProjectileKey==='function'?
    canonicalWeaponProjectileKey(category,rule?.name||item.name,rule?.icon_key||item.icon_key,rule?.tags||item.tags):''));
  if(!key||projectileKeys.has(key))continue;
  projectileKeys.add(key);
  const projectile=typeof ruleProjectileFromKey==='function'?ruleProjectileFromKey(key):null;
  const imagePath=category==='thrown'?(item.imageOverridePath||rule?.image_path||item.image_path||
   (typeof projectileMasterImagePath==='function'?projectileMasterImagePath(projectile):projectile?.image_path)):
   (typeof projectileMasterImagePath==='function'?projectileMasterImagePath(projectile):projectile?.image_path);
  const count=typeof combatAmmoStock==='function'?Math.max(0,combatAmmoStock(combatant,key)||0):0;
  projectileEntries.push({name:projectile?.name||key,count,imagePath,crop:cropValue(category==='thrown'?rule:projectile,item)});
 }
 const total=projectileEntries.map(row=>row.count).join(' / ');
 const description=projectileEntries.map(row=>row.name+': '+row.count+' kvar').join('; ');
 // Each projectile image gets an independent clipping viewport, so a
 // second ammo type remains separate when magnifying the upper-right detail.
 const ammoImages=projectileEntries.map(row=>
  '<span class="combat-turn-projectile-crop" data-combat-crop="'+row.crop+'">'+
   (srcImg(row.imagePath,'combat-turn-art')||
    '<b class="combat-turn-ammo-placeholder">'+escAttr(row.name)+'</b>')+
  '</span>').join('');
 const projectileHtml='<div class="combat-turn-equip combat-turn-equip-art projectile'+
  (projectileEntries.length>1?' dual':'')+'"><span>Projektiler</span>'+
  '<div class="combat-turn-art-frame">'+(projectileEntries.length?
   '<div class="combat-turn-ammo-images">'+ammoImages+'</div>'+
   '<b class="combat-turn-ammo-count'+(projectileEntries.some(row=>row.count===0)?' out':'')+
   '" title="'+escAttr(description)+'">'+total+'</b>':
   '<b class="combat-turn-art-empty">—</b>')+'</div>'+
  '<small title="'+escAttr(description||'Inga projektiler valda')+'">'+
  escAttr(projectileEntries.map(row=>row.name).join(' / ')||'Inga')+'</small></div>';
 return hands+armorHtml+projectileHtml;
}
function combatWornArmor(profile){
 const eq=profile.currentEquipment||{},armor=Array.isArray(profile.armor)?profile.armor:[];
 const pieces=[];
 for(const [slot,label] of Object.entries({torso:'Kropp',head:'Huvud',arms:'Armar',legs:'Ben'})){
  const ref=slot==='torso'&&!Object.hasOwn(eq,'torso')?eq.body:eq[slot];
  if(ref?.kind!=='armor'||!ref.itemId)continue;
  const item=armor.find(a=>String(a?.equipId||a?.id||'')===String(ref.itemId));
  if(item)pieces.push({slot,label,item})
 }
 return pieces
}
function combatTurnVitalPercent(current,maximum){
 const value=Number(current),max=Number(maximum);
 if(!Number.isFinite(value)||!Number.isFinite(max)||max<=0)return 0;
 return Math.round(Math.min(100,Math.max(0,value/max*100)));
}
const combatOrnateFrameCorners = '<span class="combat-ornate-corners" aria-hidden="true"><i class="combat-ornate-corner tl"></i><i class="combat-ornate-corner tr"></i><i class="combat-ornate-corner br"></i><i class="combat-ornate-corner bl"></i></span>';
const combatRoundArtLayer='<span class="combat-round-artwork" aria-hidden="true"><img class="combat-round-artwork-image" src="./assets/combat/round-hero-battle-pilot.avif" alt="" loading="eager" decoding="async" onerror="window.aleaRoundGallery?.fallbackImage?.(this)"></span>';
// Mounted mode UI pilot: independent of equipment and animal inventory.
function combatMountMode(actor){
 if(!actor)return 'walk';
 try{return localStorage.getItem('alea-combat-mount:'+String(activeCombat?.id||'')+':'+String(actor.id))==='mounted'?'mounted':'walk'}catch{return 'walk'}
}
function combatSetMountMode(actorId,mode){
 if(mode!=='walk'&&mode!=='mounted')return;
 const actor=combatActiveActor();
 if(!actor||String(actor.id)!==String(actorId))return;
 try{localStorage.setItem('alea-combat-mount:'+String(activeCombat?.id||'')+':'+String(actor.id),mode)}catch{}
 document.querySelectorAll('.arcane-mount-switch').forEach(toggle=>{
  toggle.classList.toggle('is-mounted',mode==='mounted');
  toggle.classList.toggle('is-walking',mode==='walk');
  toggle.querySelectorAll('[data-gem-slot]').forEach(gem=>{
   const lit=(gem.dataset.gemSlot==='upper')===(mode==='walk');
   gem.src='./assets/arcane-mounted-switch/gem-'+(lit?'on':'off')+'.webp';
  });
  toggle.querySelectorAll('[data-mount-mode]').forEach(button=>
   button.setAttribute('aria-pressed',String(button.dataset.mountMode===mode)));
  const drag=toggle.querySelector('.arcane-mount-drag');if(drag)drag.setAttribute('aria-valuenow',mode==='mounted'?'1':'0');
 });
}
window.combatSetMountMode=combatSetMountMode;
// V5: one immutable panel-space pivot, shared by both pointer angles.
const ARCANE_MOUNTED_SWITCH=Object.freeze({
 upper:{x:3.39,y:25.6,width:29},
 lower:{x:3.22,y:57.17,width:29},
 pointer:{width:37,pivotX:73.48,pivotY:49.04,hubX:83.8876,hubY:48.24},
 angles:{walk:43,mounted:-51}
});
function combatMountPointerStart(event,actorId){
 if(event.button!==undefined&&event.button!==0)return;
 const target=event.currentTarget;
 const switchEl=target.closest('.arcane-mount-switch');
 if(!switchEl)return;
 event.preventDefault();
 target.setPointerCapture?.(event.pointerId);
 target.dataset.dragActor=String(actorId);
 target.dataset.dragging='true';
}
function combatMountPointerMove(event){
 const target=event.currentTarget;
 if(target.dataset.dragging!=='true')return;
 const rect=target.closest('.arcane-mount-switch')?.getBoundingClientRect();
 if(!rect)return;
 const hubY=rect.top+rect.height*ARCANE_MOUNTED_SWITCH.pointer.hubY/100;
 const mode=event.clientY<hubY?'walk':'mounted';
 combatSetMountMode(target.dataset.dragActor,mode);
}
function combatMountPointerEnd(event){
 const target=event.currentTarget;
 target.dataset.dragging='false';
 if(target.hasPointerCapture?.(event.pointerId))target.releasePointerCapture(event.pointerId);
}
window.combatMountPointerStart=combatMountPointerStart;
window.combatMountPointerMove=combatMountPointerMove;
window.combatMountPointerEnd=combatMountPointerEnd;
function combatMountToggleHtml(actor){
 const mode=combatMountMode(actor),mounted=mode==='mounted';
 const path='./assets/arcane-mounted-switch/';
 const gem=(slot,lit)=>{
  const p=ARCANE_MOUNTED_SWITCH[slot];
  return '<img class="arcane-mount-gem" data-gem-slot="'+slot+'" src="'+path+'gem-'+(lit?'on':'off')+'.webp" alt="" aria-hidden="true" style="left:'+p.x+'%;top:'+p.y+'%;width:'+p.width+'%">';
 };
 const actorId=JSON.stringify(String(actor.id)).replace(/"/g,'&quot;');
 const action=(key)=>'combatSetMountMode('+actorId+','+JSON.stringify(key).replace(/"/g,'&quot;')+')';
 return '<div class="combat-mount-toggle arcane-mount-switch '+(mounted?'is-mounted':'is-walking')+'" role="group" aria-label="Förflyttningssätt">'+
  '<img class="arcane-mount-panel" src="'+path+'panel.webp" alt="" aria-hidden="true">'+
  gem('upper',!mounted)+gem('lower',mounted)+
  '<span class="arcane-mount-rotor" aria-hidden="true"><img class="arcane-mount-pointer" src="'+path+'pointer.webp" alt=""></span>'+
  '<button type="button" class="arcane-mount-choice upper" data-mount-mode="walk" aria-label="Gående" title="Gående" aria-pressed="'+(!mounted)+'" onclick="'+action('walk')+'"></button>'+
  '<button type="button" class="arcane-mount-choice lower" data-mount-mode="mounted" aria-label="Beriden" title="Beriden" aria-pressed="'+mounted+'" onclick="'+action('mounted')+'"></button>'+
  '<span class="arcane-mount-drag" role="slider" tabindex="0" aria-label="Vrid mounted-visaren" aria-valuemin="0" aria-valuemax="1" aria-valuenow="'+(mounted?'1':'0')+'" onpointerdown="combatMountPointerStart(event,'+actorId+')" onpointermove="combatMountPointerMove(event)" onpointerup="combatMountPointerEnd(event)" onpointercancel="combatMountPointerEnd(event)" onkeydown="if(event.key===&#39;ArrowUp&#39;||event.key===&#39;Home&#39;){combatSetMountMode('+actorId+',&#39;walk&#39;);event.preventDefault()}else if(event.key===&#39;ArrowDown&#39;||event.key===&#39;End&#39;){combatSetMountMode('+actorId+',&#39;mounted&#39;);event.preventDefault()}"></span>'+
 '</div>';
}
function combatTurnSealHtml(seal){
 if(!seal)return '';
 const glyph=seal==='done'?'<path d="m3.7 12.5 5.1 5.3L20.2 6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.5"/>':
  seal==='end'?'<path d="M3 12h17M13 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>':
  seal==='wait'?'<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M12 5.5V12l4 2" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.25"/>':
  '<path d="M6.6 10V7.5a5.4 5.4 0 1 1 10.8 0V10" fill="none" stroke="currentColor" stroke-width="2.7"/><path fill="currentColor" fill-rule="evenodd" d="M5 9h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zm7 3.5a1.8 1.8 0 0 0-1 3.3V19h2v-3.2a1.8 1.8 0 0 0-1-3.3z"/>';
 return '<span class="combat-turn-seal" aria-hidden="true">'+
  (seal==='half'?'½':'<svg viewBox="0 0 24 24" focusable="false">'+glyph+'</svg>')+'</span>'
}
function combatTurnToolHtml(actor,{key,label,title=label,command,icon,enabled,seal,note,active,chosen,controls='',menu=''}){
 const mark=seal||(enabled?'':'locked');
 const hint=note||({done:'Utförd',locked:'Låst',wait:'Inväntar besked',end:'Inga fler handlingar eller steg kvar'})[mark];
 const describe=text=>escAttr(hint?text+' · '+hint:text);
 const classes=(active?' active':'')+(chosen?' chosen':'');
 return '<div class="combat-row-tool combat-turn-action-tool '+key+'-tool"'+(mark?' data-turn-seal="'+mark+'"':'')+
  (!enabled?' title="'+describe(title)+'"':'')+'>'+
  '<button type="button" class="combat-row-tool-btn combat-row-'+key+classes+'" title="'+describe(title)+'" aria-label="'+describe(label)+'"'+controls+
  ' onclick="'+command+'(event,\''+actor.id+'\')"'+(enabled?'':' disabled')+'>'+
  (icon?'<img class="combat-row-tool-icon" src="'+icon+'" alt="" aria-hidden="true">':'<span class="combat-magic-glyph" aria-hidden="true">✦</span>')+
  '</button>'+combatTurnSealHtml(mark)+menu+'</div>'
}
function combatTurnPanelHtml(){
 const actor=combatActiveActor(),canManage=combatCanManage();
 const action=combatSpellAttemptThisRound(actor)||combatChosenAction(actor),def=combatActionDefinition(action);
 const state=combatTurnActionState(actor,action,def);
 const roundCharacter=actor?.source_type==='character'&&typeof chars!=='undefined'?
  (chars||[]).find(c=>String(c._dbId||'')===String(actor.source_id||'')):null;
 const canAdjustRound=!!actor&&(canManage||(!!roundCharacter&&typeof canEditCharacter==='function'&&canEditCharacter(roundCharacter)));
 // Background positioning remains available through the round gallery editor.
 const roundAdjustButton='';
 const lastUndo=activeCombat?.settings?.turn_undo_last;
 const undoButton=canManage
  ?'<button type="button" class="combat-turn-undo-btn" title="Ångra senaste drag" aria-label="Ångra senaste drag" onclick="window.undoLastCombatTurn?.(event)" '+(!lastUndo?'disabled':'')+'>↶</button>'
  :'';
 const head='<div class="combat-turn-head">'+
  '<span class="combat-round">Runda '+activeCombat.round_number+'</span>'+
  '<span class="combat-turn-action-status '+state.key+'">Handling: '+escAttr(state.label)+'</span>'+
  '<span class="combat-status">'+escAttr(combatStatusLabel(activeCombat.status))+' · Sparad strid'+(canManage?' · SL-läge':'')+'</span>'+
  undoButton+roundAdjustButton+
 '</div>';
 if(!actor){
  return '<div class="combat-topbar combat-turn-panel">'+combatOrnateFrameCorners+combatRoundArtLayer+head+
   '<div class="combat-turn-actor empty">'+(canManage&&!combatRoundClosePrompt&&combatRoundPending()
    ?'<button class="btn" type="button" onclick="combatResumeInitiative()">Fortsätt med initiativ</button>'
    :'<span>Inväntar aktiv kombatant…</span>')+'</div>'+
  '</div>'
 }
 const defeated=actor.status==='dead',planning=combatIsMovementPlanning(actor);
 const attackChosen=def?.type==='attack',magicChosen=def?.type==='spell',otherChosen=def?.type==='other';
 const otherOpen=String(combatActionMenuId||'')===String(actor.id)&&combatActionMenuKind==='other';
 const waiting=state.key==='reaction'||['reserved','pending','resolving'].includes(action?.status);
 const resolved=action?.status==='resolved'&&!waiting;
 const actionSeal=chosen=>!chosen?'':waiting?'wait':resolved?'done':'';
 const casting=magicChosen&&action.status==='planned'&&action.source_data?.casting_spell;
 const prepared=magicChosen&&action.status==='planned'&&action.source_data?.spell_prepared;
 const canAction=!defeated&&!waiting&&combatCanUseActionMenu(actor);
 const canOtherAction=canAction&&!combatShieldReactionUsed(actor);
 const canMagic=canOtherAction&&(casting||prepared||combatHasTurnMagic(actor));
 const canEnd=!defeated&&combatCanEndTurn(actor);
 const moveTitle=planning?((Number(combatMovementPlan?.cost)||0)>0?'Lås förflyttning':'Avbryt förflyttning'):'Planera förflyttning';
 const maximum=combatMovementMaximum(actor),remaining=combatMovementBudget(actor,action),spent=Math.max(0,maximum-remaining);
 // An automatic move_full row can exist before the last step.
 const half=combatHalfMoveLimit(actor);
 const canMove=!defeated&&!waiting&&combatCanPlanMovement(actor);
 const moveDone=spent>0&&(remaining===0||(resolved&&combatMovementAllowance(actor)===0));
 const moveSeal=moveDone?'done':half>0&&spent>=half?'half':'';
 const moveNote=moveDone?(remaining===0?'Hel förflyttning klar':'Halv förflyttning klar · inga fler steg kvar'):
  moveSeal==='half'?'Halv förflyttning klar':'';
 const suggestEnd=canEnd&&!canMove&&!canAction&&!planning&&!waiting&&action?.status!=='planned';
 const kpCurrent=actor.current_kp==null?'—':actor.current_kp,kpMax=actor.max_kp==null?'—':actor.max_kp;
 const showVitals=canManage||combatPublicVitals(actor);
 const psyCurrent=actor.current_psy==null?'—':actor.current_psy,psyMax=actor.max_psy==null?'—':actor.max_psy;
 return '<div class="combat-topbar combat-turn-panel">'+combatOrnateFrameCorners+combatRoundArtLayer+head+
  '<div class="combat-turn-actor">'+
   '<div class="combat-mount-portrait-group">'+combatTurnPortraitHtml(actor)+'</div>'+
   '<div class="combat-turn-identity"><span>AKTIV KOMBATTANT</span><b>'+escAttr(actor.name_snapshot)+'</b>'+(actor.state?.summoning_action_id?'<small>SLP · Styrs av '+escAttr(combatSummonerName(actor))+'</small>':'')+(combatMentalStatusLabel(actor)?'<small>'+escAttr(combatMentalStatusLabel(actor))+'</small>':'')+'</div>'+
   '<div class="combat-turn-vitals">'+
    '<div><span>Förflyttning</span><b>'+spent+'/'+maximum+'</b><div class="combat-vital-meter"><i class="combat-vital-fill move" style="width:'+combatTurnVitalPercent(remaining,maximum)+'%"></i></div></div>'+
    (showVitals?'<div><span>KP</span><b>'+kpCurrent+'/'+kpMax+'</b><div class="combat-vital-meter"><i class="combat-vital-fill kp" style="width:'+combatTurnVitalPercent(kpCurrent,kpMax)+'%"></i></div></div>'+
    '<div><span>PSY</span><b>'+psyCurrent+'/'+psyMax+'</b><div class="combat-vital-meter"><i class="combat-vital-fill psy" style="width:'+combatTurnVitalPercent(psyCurrent,psyMax)+'%"></i></div></div>':'')+
   '</div>'+
   '<div class="combat-turn-actions">'+
    combatTurnToolHtml(actor,{key:'move',label:moveTitle,command:'combatMovementButton',
     icon:'./assets/combat-actions/movement.svg?v=0.33.79',enabled:canMove,active:planning,seal:moveSeal,note:moveNote})+
    combatTurnToolHtml(actor,{key:'attack',label:'Attack',command:'combatAttackButton',
     icon:'./assets/combat-actions/attack.svg?v=0.33.79',enabled:canAction&&!casting,active:state.key==='attack',
     chosen:attackChosen,seal:actionSeal(attackChosen),menu:combatRowAttackMenuHtml(actor)})+
    combatTurnToolHtml(actor,{key:'magic',label:'Magi',title:!canMagic?'Magi':prepared?'Slunga besvärjelse':'Förbered besvärjelse',
     command:'combatMagicButton',enabled:canMagic,active:state.key==='spell',chosen:magicChosen,seal:actionSeal(magicChosen),
     note:canOtherAction&&!canMagic?'Inga tillgängliga besvärjelser':'',
     controls:' aria-controls="combatActionPanel" aria-expanded="'+(magicChosen?'true':'false')+'"'})+
    combatTurnToolHtml(actor,{key:'action',label:'Andra handlingar',command:'toggleCombatOtherActionsMenu',
     icon:'./assets/combat-actions/other-actions.svg?v=0.33.79',enabled:canOtherAction&&!casting,active:state.key==='other'||otherOpen,
     chosen:otherChosen,seal:actionSeal(otherChosen),
     controls:' aria-controls="combatActionPanel" aria-expanded="'+(otherOpen||otherChosen?'true':'false')+'"'})+
    combatTurnToolHtml(actor,{key:'end',label:'Avsluta drag',command:'endCombatTurn',
     icon:'./assets/combat-actions/end-round.svg?v=0.33.79',enabled:canEnd,seal:suggestEnd?'end':''})+
   '</div>'+
  '</div>'+
  '<div class="combat-turn-stats">'+combatTurnEquipmentHtml(actor)+'</div>'+
 '</div>'
}
// KROKODIL: strongest matching ward protects from matching damage kind.
function combatProtectionValue(combatant,damageKind='physical'){
 const matches=combatActiveEffects.filter(effect=>{
  if(String(effect.combatant_id)!==String(combatant?.id)||!combatEffectIsActive(effect))return false;
  const def=combatEffectDefinition(effect),kind=def?.modifiers?.damage_kind;
  return !!def?.active&&def.modifiers?.type==='protection'&&(kind==='all'||kind===damageKind)
 }).map(effect=>({definition:combatEffectDefinition(effect),points:Number(effect.parameters?.protection_points)}))
  .filter(x=>Number.isInteger(x.points)&&x.points>=0&&x.points<=9999);
 const points=matches.reduce((max,row)=>Math.max(max,row.points),0);
 return {points,names:matches.filter(x=>x.points===points&&points>0).map(x=>x.definition.name)}
}
async function combatTickOngoingEffects(combatant,round){
 if(!combatant||!combatCanManage()||!activeCombat)return [];
 const due=combatActiveEffects.filter(effect=>{
  const def=combatEffectDefinition(effect);
  return String(effect.combatant_id)===String(combatant.id)&&def?.active&&
   def.modifiers?.type==='damage_over_time'&&combatEffectIsActive(effect,round)
 });
 const results=[];
 for(const effect of due){
  // The server locks the effect and target, then atomically records each SR.
  const result=await dbJson('rpc/resolve_combat_dot',{
   method:'POST',headers:{'Prefer':'return=representation'},
   body:JSON.stringify({p_effect_id:effect.id,p_round:round})
  });
  results.push({effect_id:effect.id,...result})
 }
 return results
}
let combatEffectRegistry=[],combatActiveEffects=[],combatAreaEffects=[];
let combatAreaPlacementActive=false,combatAreaDraftCenter=null;
function combatAreaActive(row,round=Number(activeCombat?.round_number)||1){
 if(!row||row.status!=='active'||Number(row.applied_round)>round||
  (row.expires_round!=null&&Number(row.expires_round)<round))return false;
 const def=combatEffectDefinition({effect_id:row.effect_id});
 return !!def?.active&&['area','hex'].includes(def.target_type)
}
function combatAreasForHex(q,r,round=Number(activeCombat?.round_number)||1){
 const cell={q:Number(q),r:Number(r)};
 return combatAreaEffects.filter(area=>combatAreaActive(area,round)&&
  (typeof combatIsBeskyddareArea==='function'&&combatIsBeskyddareArea(area)?combatBeskyddareContains(area,cell):
   combatAxialDistance(cell,{q:area.center_q,r:area.center_r})<=Number(area.radius)))
}
function combatAreaTerrainForHex(q,r){
 const areas=combatAreasForHex(q,r);
 let movement='free',sight='clear',stone=false;
 for(const area of areas){
  const def=combatEffectDefinition({effect_id:area.effect_id}),mod=def?.modifiers||{};
  if(mod.type!=='area_terrain')continue;
  if(def.code==='area_stenvagg')stone=true;
  if(mod.movement_mode==='blocked')movement='blocked';
  else if(mod.movement_mode==='difficult'&&movement==='free')movement='difficult';
  if(mod.sight_mode==='blocked')sight='blocked';
  else if(mod.sight_mode==='obscuring'&&sight==='clear')sight='obscuring'
 }
 return stone?{movement,sight,stone}:{movement,sight}
}
async function combatTickAreaStay(combatant,round){
 if(!combatant||!combatCanManage()||!activeCombat)return [];
 if(!combatFootprintCells(combatant).some(c=>combatAreasForHex(c.q,c.r,round).length))return [];
 return await dbJson('rpc/resolve_combat_area_stay',{
  method:'POST',headers:{'Prefer':'return=representation'},
  body:JSON.stringify({p_combatant_id:combatant.id,p_round:round})
 })
}
async function combatLoadEffects(){
 const fight=activeCombat,cid=fight&&encodeURIComponent(fight.id);
 const [registry,assigned,areas]=await Promise.all([
  dbJson('rule_effects?select=*&order=name.asc'),
  fight?dbJson('combatant_effects?combat_id=eq.'+cid+'&select=*&order=created_at.asc'):[],
  fight?dbJson('combat_area_effects?combat_id=eq.'+cid+'&select=*&order=created_at.asc'):[]
 ]);
 if(fight!==activeCombat)return;
 combatEffectRegistry=Array.isArray(registry)?registry:[];
 combatActiveEffects=Array.isArray(assigned)?assigned:[];
 combatAreaEffects=Array.isArray(areas)?areas:[]
}
function combatEffectDefinition(row){return combatEffectRegistry.find(def=>def.id===row.effect_id)}
function combatEffectIsActive(row,round=Number(activeCombat?.round_number)||1,now=Date.now()){
 if(!row||row.status!=='active')return false;
 if(Number(row.applied_round||1)>round)return false;
 if(row.expires_round!=null&&round>Number(row.expires_round))return false;
 if(row.expires_at&&new Date(row.expires_at).getTime()<=now)return false;
 return true
}
function combatEffectExpiry(def,round,strength=1){
 const unit=def?.duration_unit||'round',ending=def?.expiration_condition||'duration';
 const count=['skip_turns','incapacitated'].includes(def?.modifiers?.type)?strength:def?.default_duration_rounds;
 if(count==null||unit==='permanent')return {expires_round:null,expires_at:null};
 if(unit==='instant')return {expires_round:round,expires_at:null};
 if(unit==='round')return {expires_round:round+Math.max(1,Number(count))-1,expires_at:null};
 const ms=unit==='minute'?60000:unit==='hour'?3600000:0;
 return {expires_round:null,expires_at:ms?new Date(Date.now()+Math.max(0,Number(count))*ms).toISOString():null}
}
async function combatExpireElapsedEffects(){
 if(!activeCombat||!combatCanManage())return;
 const round=Number(activeCombat.round_number)||1,now=Date.now();
 const expired=combatActiveEffects.filter(row=>row.status==='active'&&!combatEffectIsActive(row,round,now));
 if(!expired.length)return;
 await Promise.all(expired.map(row=>dbJson('combatant_effects?id=eq.'+encodeURIComponent(row.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&status=eq.active',{
  method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'expired',updated_at:new Date().toISOString()})
 })));
 expired.forEach(row=>row.status='expired')
}
async function combatEndEffectByCondition(id,condition){
 if(!combatCanManage()||!activeCombat||!COMBAT_EFFECT_ENDINGS.includes(condition))return;
 const row=combatActiveEffects.find(e=>e.id===id),def=row&&combatEffectDefinition(row);
 if(!row||!def||!combatEffectIsActive(row))return;
 if(condition!=='manual'&&def.expiration_condition!==condition)return alert('Denna effekt kan inte avslutas med det villkoret.');
 try{
  await dbJson('combatant_effects?id=eq.'+encodeURIComponent(id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'removed',notes:[row.notes,condition].filter(Boolean).join(' · '),updated_at:new Date().toISOString()})
  });
  await combatLoadEffects();renderCombat()
 }catch(e){alert('Kunde inte avsluta effekten: '+e.message)}
}
// TIGER: runtime-only interpretations of GM-assigned conditions; Expert resistance is not guessed.
function combatMentalEffects(combatant,types=null,round=Number(activeCombat?.round_number)||1){
 if(!combatant)return [];
 return combatActiveEffects.filter(effect=>{
  if(String(effect.combatant_id)!==String(combatant.id)||!combatEffectIsActive(effect,round))return false;
  const def=combatEffectDefinition(effect);
  return def?.active&&['fear','panic','confusion','control'].includes(def.modifiers?.type)&&(!types||types.includes(def.modifiers.type))
 }).map(effect=>({effect,definition:combatEffectDefinition(effect)}))
}
function combatMentalSource(effect){
 const id=String(effect?.source_combatant_id||'');
 return id&&Array.isArray(combatants)?combatants.find(c=>String(c.id)===id&&!['dead','removed'].includes(c.status))||null:null
}
function combatControlSource(combatant){
 for(const {effect} of combatMentalEffects(combatant,['control']).reverse()){
  const source=combatMentalSource(effect);
  if(source&&String(source.id)!==String(combatant.id))return source
 }
 return null
}
function combatEffectiveSide(combatant,visited=new Set()){
 if(!combatant)return null;
 const key=String(combatant.id);
 if(visited.has(key))return combatant.side;
 visited.add(key);
 const source=combatControlSource(combatant);
 return source?combatEffectiveSide(source,visited):combatant.side
}
function combatCanTargetHostile(actor,target){
 if(!actor||!target||String(actor.id)===String(target.id)||target.visible_to_players===false||['dead','removed'].includes(target.status))return false;
 // NPCs, including summoned elemental NPCs, can deliberately attack other
 // NPCs, enemies, monsters or heroes even when they share a nominal side.
 // A side is used for initiative/team display, not an NPC attack immunity.
 // Preserve existing same-side attack restrictions for player/monster actors.
 if(actor.source_type!=='npc'&&combatEffectiveSide(actor)===combatEffectiveSide(target))return false;
 return !combatMentalEffects(actor,['fear','panic']).some(({effect})=>String(effect.source_combatant_id)===String(target.id))
}
function combatMentalMovementAllowed(combatant,from,to){
 if(!combatant||!from||!to)return false;
 for(const {effect,definition} of combatMentalEffects(combatant,['fear','panic'])){
  const source=combatMentalSource(effect);
  if(!source)continue;
  const previous=combatAxialDistance(from,source),next=combatAxialDistance(to,source);
  if(definition.modifiers.type==='fear'&&next<previous)return false;
  if(definition.modifiers.type==='panic'&&next<=previous)return false
 }
 return true
}
function combatMentalStatusLabel(combatant){
 return combatMentalEffects(combatant).map(({effect,definition})=>{
  const source=combatMentalSource(effect),type=definition.modifiers.type;
  const name={fear:'Rädd',panic:'Panik',confusion:'Förvirrad',control:'Kontrollerad'}[type]||definition.name;
  return name+(source?' · '+(type==='control'?'styrd av ':'källa ')+source.name_snapshot:'')
 }).join(' · ')
}
const COMBAT_EFFECT_ATTRIBUTES=['STY','FYS','STO','SMI','INT','PSY','KAR'];
// Magiboken s. 9 excludes INT and PSY from ÖKA/MINSKA.
const COMBAT_ATTRIBUTE_SPELL_ATTRIBUTES=['STY','FYS','STO','SMI','KAR'];
// BJÖRN: interpret per-effect restrictions separately, never infer attack immunity.
function combatRestrictionFlags(combatant,round=Number(activeCombat?.round_number)||1){
 const flags={actions:false,movement:false,reactions:false};
 if(!combatant)return flags;
 for(const effect of combatActiveEffects){
  if(String(effect.combatant_id)!==String(combatant.id)||!combatEffectIsActive(effect,round))continue;
  const def=combatEffectDefinition(effect);
  if(!def?.active)continue;
  const modifiers=def.modifiers||{};
  const incapacitated=modifiers.type==='incapacitated',skip=modifiers.type==='skip_turns';
  flags.actions ||= incapacitated||skip||modifiers.disable_actions===true;
  flags.movement ||= incapacitated||skip||modifiers.disable_movement===true;
  flags.reactions ||= incapacitated||modifiers.disable_reactions===true;
 }
 return flags
}
function combatIncapacitation(combatant,round=Number(activeCombat?.round_number)||1){
 if(!combatant)return null;
 for(const effect of combatActiveEffects){
  if(String(effect.combatant_id)!==String(combatant.id)||!combatEffectIsActive(effect,round))continue;
  const def=combatEffectDefinition(effect);
  if(def?.active&&def.modifiers?.type==='incapacitated')return {effect,definition:def,state:def.modifiers.state||'unconscious'}
 }
 return null
}
function combatCannotAct(combatant){return combatRestrictionFlags(combatant).actions}
function combatCannotMove(combatant){return combatRestrictionFlags(combatant).movement}
function combatCannotReact(combatant){return combatRestrictionFlags(combatant).reactions}
function combatMustSkipTurn(combatant,round=Number(activeCombat?.round_number)||1){
 const flags=combatRestrictionFlags(combatant,round);
 return flags.actions&&flags.movement
}
function combatEffectAttributeDelta(combatant,attribute){
 if(!COMBAT_EFFECT_ATTRIBUTES.includes(attribute))return 0;
 const delta=combatActiveEffects.filter(e=>String(e.combatant_id)===String(combatant?.id)&&combatEffectIsActive(e)).reduce((sum,e)=>{
  const def=combatEffectDefinition(e),p=e.parameters||{};
  if(!def?.active||def.modifiers?.type!=='attribute_delta'||p.attribute!==attribute)return sum;
  const strength=Number(e.strength),perGrade=Number(p.points_per_eg),direction=Number(def.modifiers.direction);
  // Never infer an Expert scaling rule when a magnitude is not configured.
  if(!Number.isFinite(strength)||strength<1||!Number.isFinite(perGrade)||perGrade<1||![-1,1].includes(direction))return sum;
  return sum+direction*strength*perGrade
 },0);
 const base=combatBaseAttribute(combatant,attribute);
 // Never lower a basic attribute below one, even with concurrent effects.
 return Number.isFinite(base)?Math.max(1-base,delta):delta
}
function combatBaseAttribute(combatant,attribute){
 if(!combatant||!COMBAT_EFFECT_ATTRIBUTES.includes(attribute))return null;
 const names={STY:'Styrka',FYS:'Fysik',STO:'Storlek',SMI:'Smidighet',INT:'Intelligens',PSY:'Psykisk kraft',KAR:'Karisma'};
 const source=combatCharacterSource(combatant),base=source?.base??source?.data?.base??{};
 const stored=combatant.state?.attributes||{};
 const fallback={STY:combatant.state?.sty,STO:combatant.state?.sto,SMI:combatant.state?.smi};
 const value=base[names[attribute]]?.v??base[attribute]?.v??base[names[attribute]]??base[attribute]??stored[attribute]??fallback[attribute];
 return combatNumber(value,null)
}
function combatEffectiveAttribute(combatant,attribute){
 const base=combatBaseAttribute(combatant,attribute);
 return base==null?null:base+combatEffectAttributeDelta(combatant,attribute)
}
function combatEffectAttributeHtml(combatant){
 const active=COMBAT_EFFECT_ATTRIBUTES.map(attr=>({attr,delta:combatEffectAttributeDelta(combatant,attr),base:combatBaseAttribute(combatant,attr)})).filter(x=>x.delta!==0);
 return active.length?'<div class="combat-effect-tags">'+active.map(x=>'<span title="Aktuellt egenskapsvärde">'+x.attr+' '+(x.delta>0?'+':'')+x.delta+(x.base!=null?' ('+x.base+' → '+(x.base+x.delta)+')':'')+'</span>').join('')+'</div>':''
}
function combatEffectLabel(row){
 const def=combatEffectRegistry.find(e=>e.id===row.effect_id);
 const source=row.source_combatant_id&&combatants.find(c=>String(c.id)===String(row.source_combatant_id));
 const type=def?.modifiers?.type,detail=type==='damage_over_time'?' · '+(row.parameters?.damage_per_round??'?')+' KP/SR':type==='protection'?' · Skydd '+(row.parameters?.protection_points??'?'):'';
 return (def?.polarity==='positive'?'✦ ':def?.polarity==='negative'?'⚠ ':'◈ ')+(def?.name||'Effekt')+(row.strength>1?' '+row.strength:'')+detail+
  (source&&['fear','panic','control'].includes(def?.modifiers?.type)?' · '+(def.modifiers.type==='control'?'styrs av ':'källa: ')+source.name_snapshot:'')
}
function combatantEffectsHtml(combatant){
 const rows=combatActiveEffects.filter(e=>e.combatant_id===combatant.id&&combatEffectIsActive(e));
 return rows.length?'<div class="combat-effect-tags">'+rows.map(e=>{
  const remaining=e.expires_round!=null?' · '+Math.max(0,Number(e.expires_round)-(Number(activeCombat?.round_number)||1)+1)+' SR':e.expires_at?' · till '+escAttr(new Date(e.expires_at).toLocaleTimeString('sv-SE',{hour:'2-digit',minute:'2-digit'})):'';
  const ending=combatEffectDefinition(e)?.expiration_condition||'duration';
  const conditionLabel={woken:'Väck',cured:'Bota',dispelled:'Skingra',concentration:'Bryt koncentration'}[ending]||ending;
  return '<span title="'+escAttr(e.notes||'')+'">'+escAttr(combatEffectLabel(e))+remaining+
   (combatCanManage()?'<button type="button" title="Avsluta effekt" onclick="event.stopPropagation();combatRemoveEffect(\''+e.id+'\')">×</button>':'')+
   (combatCanManage()&&['woken','cured','dispelled','concentration'].includes(ending)?'<button type="button" title="'+escAttr(ending)+'" onclick="event.stopPropagation();combatEndEffectByCondition(\''+e.id+'\',\''+ending+'\')">'+escAttr(conditionLabel)+'</button>':'')+'</span>'
 }).join('')+'</div>':''
}
const COMBAT_EFFECT_TYPES=['attribute_delta','skip_turns','flight','vision','control','damage_over_time','protection','terrain','incapacitated','custom'];
const COMBAT_EFFECT_TARGETS=['combatant','hex','area','item','self'];
const COMBAT_EFFECT_DURATIONS=['round','minute','hour','instant','permanent'];
const COMBAT_EFFECT_ENDINGS=['duration','manual','woken','cured','dispelled','concentration','special'];
function combatEffectSelect(id,values,selected){
 return '<select id="'+id+'">'+values.map(v=>'<option value="'+v+'" '+(v===selected?'selected':'')+'>'+v+'</option>').join('')+'</select>'
}
// HAJ: GM-created areas are independent of a combatant's personal effects.
function combatStonePlan(actor,data,cells=combatRuntimeHexCells()){
 const occupied=new Set();
 for(const c of combatants){
  if(c.status==='removed'||c.state?.in_reserve)continue;
  for(const p of combatFootprintCells(c))occupied.add(p.q+','+p.r);
 }
 const check=globalThis.aleaStoneWall.plan(data,cells,occupied,p=>combatFootprintDistance(actor,p),combatRuntimeGeometry());
 if(globalThis.aleaAdventureCombatTerrain?.unavailable)check.reason='Kan inte kontrollera marken. Läs in kartan igen.';
 if(!check.reason&&!combatHasLineOfSight(actor,data.area_center))check.reason='Mitthexen är utom synhåll.';
 if(!combatEffectRegistry.some(e=>e.active&&e.code==='area_stenvagg'))check.reason='Stenvägg saknas i effektregistret. Ladda om striden.';
 return check;
}
function combatStoneChooser(actor,action,durationHtml){
 const data=action.source_data,n=2*data.effect_grade+1,axis=data.wall_axis||0;
 const {reason}=combatStonePlan(actor,data);
 const metrics=globalThis.aleaStoneWall.metrics(data);
 const buttons=['Vågrätt','Nordväst till sydost','Sydväst till nordost'].map((direction,i)=>{
  const delta=(i-axis+3)%3;
  const icon='<svg width="40" height="34" viewBox="-20 -17 40 34" aria-hidden="true" fill="none" stroke="currentColor">'+
   [-1,0,1].map(j=>'<polygon points="'+combatHexPoints(11*j*Math.cos(i*Math.PI/3),11*j*Math.sin(i*Math.PI/3),5.7)+
    '" fill="currentColor" fill-opacity="'+(j===0?1:.27)+'"/>').join('')+'</svg>';
  return '<button type="button" class="btn" aria-label="'+direction+'" title="'+direction+
   '" aria-pressed="'+(i===axis)+'" style="padding:2px 6px;min-height:44px;'+(i===axis?'opacity:1;color:#ffdd97;outline:1px solid #e6b369;':'')+
   '" '+(i===axis?'disabled':'onclick="combatSetMagicAreaRadius(\''+actor.id+'\','+(delta===1?1:-1)+')"')+'>'+icon+'</button>';
 });
 return '<div class="combat-spell-choice"><b>Stenvägg · '+n+' hexar · '+n*45+' KP</b>'+
  '<div class="combat-spell-effect">'+buttons.join(' ')+'</div>'+
  '<small>'+escAttr(reason||'Mitthex vald. Kontrollera att underlaget är mark eller stengolv.')+'</small>'+
  (metrics?'<div class="combat-spell-effect">FV '+metrics.fv+' · '+metrics.range+' hex · '+
   String(metrics.seconds/60).replace('.',',')+' min</div>':'')+
  '<small>SL avslutar när tiden gått ut eller väljer antal SR.</small>'+durationHtml+'</div>';
}
function combatStoneAdmin(rows){
 if(!rows.some(a=>a.parameters?.shape==='stenvagg'))return '';
 return [...globalThis.aleaStoneWall.groups(rows).values()].map(group=>{
  const first=group[0],p=first.parameters;
  const time=first.expires_round==null?String(p.seconds/60).replace('.',',')+' min · SL avslutar':'till SR '+first.expires_round;
  return '<div><b>Stenvägg · '+group.length+' hexar · '+escAttr(time)+'</b> '+
   group.map(a=>'<button type="button" title="Ge skada" onclick="combatStoneChange(\''+a.id+'\')">'+
    a.center_q+','+a.center_r+' · '+Number(a.parameters.hp)+' KP</button>').join(' ')+
   ' <button type="button" onclick="combatStoneChange(\''+first.id+'\',true)">Låt muren sjunka</button></div>';
 }).join('');
}
async function combatStoneChange(id,end=false){
 if(!combatCanManage()||!activeCombat)return;
 const row=combatAreaEffects.find(a=>a.id===id&&a.combat_id===activeCombat.id&&combatAreaActive(a)&&a.parameters?.shape==='stenvagg');
 if(!row)return;
 const {hp,source_action_id}=row.parameters;
 let change,filter;
 if(end){
  if(!confirm('Låt hela stenväggen sjunka tillbaka i marken?'))return;
  change={status:'removed'};filter='effect_id=eq.'+row.effect_id+'&parameters->>source_action_id=eq.'+encodeURIComponent(source_action_id);
 }else{
  const loss=Number(prompt('Stenvägg på '+row.center_q+','+row.center_r+' · '+hp+' av 45 KP. Ange skada.'));
  if(!loss)return;
  if(!Number.isSafeInteger(loss)||loss<1)return alert('Ange ett positivt heltal.');
  change=globalThis.aleaStoneWall.damage(row,loss);
  filter='id=eq.'+row.id+'&parameters->>hp=eq.'+hp;
 }
 try{
  await window.combatUndoBeforeActorAction?.();
  const result=await dbJson('combat_area_effects?combat_id=eq.'+row.combat_id+'&status=eq.active&'+filter+'&select=id',{
   method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...change,updated_at:new Date().toISOString()})
  });
  if(!result?.length)throw Error('Muren har redan ändrats. Kontrollera den nya hållfastheten.');
  await dbJson('combat_log',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({
   combat_id:row.combat_id,campaign_id:row.campaign_id,round_number:activeCombat.round_number,phase:'magic',
   actor_id:row.source_combatant_id,event_type:'spell_area',player_visible:true,details:{source_action_id},
   message:end?'Stenväggen sjunker tillbaka.':'Stenvägg på '+row.center_q+','+row.center_r+' · '+change.parameters.hp+' KP kvar.'
  })});
 }catch(e){alert('Stenvägg · '+e.message)}
 finally{await loadActiveCombat(null,{preserveSelectedTarget:true})}
}

function combatAreasAdminHtml(){
 if(!combatCanManage()||!activeCombat)return '';
 const center=combatAreaDraftCenter,defs=combatEffectRegistry.filter(d=>d.active&&d.code!=='area_stenvagg'&&['area','hex'].includes(d.target_type));
 const rows=combatAreaEffects.filter(row=>combatAreaActive(row));
 return '<details class="combat-effects-admin"><summary>Områden i striden ('+rows.length+')</summary>'+
  '<div><b>Skapa område</b> <select id="combatAreaRule">'+defs.map(d=>
   '<option value="'+escAttr(d.id)+'">'+escAttr(d.name)+'</option>').join('')+'</select>'+
  '<button type="button" onclick="combatToggleAreaPlacement()" aria-pressed="'+(combatAreaPlacementActive?'true':'false')+'">'+
   (combatAreaPlacementActive?'Klicka på centrumhex…':'Välj centrum på kartan')+'</button>'+
  '<span>Centrum: '+(center?center.q+','+center.r:'välj på kartan')+'</span>'+
  '<label>Radie (hex) <input id="combatAreaRadius" type="number" min="0" max="15" step="1" value="0"></label>'+
  '<label>Varaktighet (SR, valfri) <input id="combatAreaDuration" type="number" min="1" step="1" placeholder="Tills SL avslutar"></label>'+
  '<label>Inträde (KP) <input id="combatAreaEnter" type="number" min="0" max="9999" step="1" value="0"></label>'+
  '<label>Vistelse (KP/SR) <input id="combatAreaStay" type="number" min="0" max="9999" step="1" value="0"></label>'+
  '<label>Utträde (KP) <input id="combatAreaExit" type="number" min="0" max="9999" step="1" value="0"></label>'+
  '<select id="combatAreaSource" title="Valfri orsakande kombatant"><option value="">Ingen känd källa</option>'+
   combatants.filter(c=>!['dead','removed'].includes(c.status)).map(c=>
    '<option value="'+escAttr(c.id)+'">'+escAttr(c.name_snapshot)+'</option>').join('')+'</select>'+
  '<button type="button" '+(!center||!defs.length?'disabled':'')+' onclick="combatCreateAreaEffect()">Placera område</button></div>'+
  '<div class="combat-action-note">Skadevärdena anges av SL. Dimma och svår terräng har ingen automatisk skada. Effekter räknas vid in- och utträde samt vid slutet av kombatantens drag.</div>'+
  combatStoneAdmin(rows)+'<div>'+rows.filter(a=>a.parameters?.shape!=='stenvagg').map(a=>{
   const d=combatEffectDefinition({effect_id:a.effect_id}),end=a.expires_round!=null?' · till SR '+a.expires_round:' · tills vidare';
   const params=a.parameters||{};
   const shape=combatIsBeskyddareArea(a)?('kub '+Array(3).fill(combatBeskyddareStoredSideCells(params)).join('×')+' rutor'):'radie '+a.radius;
   return '<span><b>'+escAttr(d?.name||'Område')+'</b> ('+a.center_q+','+a.center_r+', '+shape+
    end+') · in '+(params.damage_on_enter||0)+' / kvar '+(params.damage_on_stay||0)+
    ' / ut '+(params.damage_on_exit||0)+
    ' <button type="button" onclick="combatRemoveAreaEffect(\''+a.id+'\')">Ta bort</button></span>'
  }).join(' · ')+'</div></details>'
}
function combatToggleAreaPlacement(){
 if(!combatCanManage()||!activeCombat)return;
 combatAreaPlacementActive=!combatAreaPlacementActive;
 if(combatAreaPlacementActive){combatMovementPlan=null;combatGmPlacementId=null}
 renderCombat()
}
function combatChooseAreaCenter(event,q,r){
 event?.stopPropagation?.();
 if(!combatCanManage()||!combatAreaPlacementActive)return;
 if(!Number.isInteger(q)||!Number.isInteger(r)||!combatRuntimeHexCells().some(c=>c.q===q&&c.r===r))return;
 combatAreaDraftCenter={q,r};
 combatAreaPlacementActive=false;
 renderCombat()
}
async function combatCreateAreaEffect(){
 if(!combatCanManage()||!activeCombat||!combatAreaDraftCenter)return;
 const id=$('combatAreaRule')?.value,def=combatEffectRegistry.find(d=>d.id===id);
 if(!def?.active||!['area','hex'].includes(def.target_type))return alert('Välj en områdeseffekt.');
 const integer=(field,min,max)=>{
  const raw=String($(field)?.value??'').trim();
  if(!/^[0-9]+$/.test(raw))throw new Error('Ogiltigt heltal: '+field);
  const value=Number(raw);
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error('Värdet måste ligga mellan '+min+' och '+max+': '+field);
  return value
 };
 try{
  const radius=integer('combatAreaRadius',0,15);
  const entered=integer('combatAreaEnter',0,9999),stayed=integer('combatAreaStay',0,9999),exited=integer('combatAreaExit',0,9999);
  const rawDuration=String($('combatAreaDuration')?.value||'').trim(),duration=rawDuration?integer('combatAreaDuration',1,9999):null;
  const sourceId=$('combatAreaSource')?.value||null;
  if(sourceId&&!combatants.some(c=>c.id===sourceId))throw new Error('Områdets källa finns inte i striden.');
  const kind=def.modifiers?.type;
  if(kind!=='area_damage'&&(entered||stayed||exited))throw new Error('Den valda terrängeffekten kan inte orsaka KP-skada.');
  if(kind!=='area_damage'&&kind!=='area_terrain')throw new Error('Områdets regeltyp saknar stöd i strid.');
  const round=Number(activeCombat.round_number)||1,center=combatAreaDraftCenter;
  if(!combatRuntimeHexCells().some(c=>c.q===center.q&&c.r===center.r))throw new Error('Centrum ligger utanför stridskartan.');
  await window.combatUndoBeforeActorAction?.();
  await dbJson('combat_area_effects',{
   method:'POST',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({combat_id:activeCombat.id,campaign_id:centralCampaignId,effect_id:id,
    source_combatant_id:sourceId,center_q:center.q,center_r:center.r,radius,applied_round:round,
    expires_round:duration==null?null:round+duration-1,
    parameters:{damage_on_enter:entered,damage_on_stay:stayed,damage_on_exit:exited}})
  });
  combatAreaDraftCenter=null;combatAreaPlacementActive=false;
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){alert('Kunde inte placera området: '+error.message)}
}
async function combatRemoveAreaEffect(areaId){
 if(!combatCanManage()||!activeCombat)return;
 try{
  await window.combatUndoBeforeActorAction?.();
  await dbJson('combat_area_effects?id=eq.'+encodeURIComponent(areaId)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{
   method:'PATCH',headers:{'Prefer':'return=minimal'},
   body:JSON.stringify({status:'removed',updated_at:new Date().toISOString()})
  });
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){alert('Kunde inte ta bort området: '+error.message)}
}
function combatEffectsAdminHtml(){
 if(!combatCanManage()||!activeCombat)return '';
 return '<details class="combat-effects-admin"><summary>Manuell effekttilldelning</summary>'+
 '<div><b>Tilldela effekt</b> <select id="combatEffectCombatant">'+combatants.map(c=>'<option value="'+escAttr(c.id)+'">'+escAttr(c.name_snapshot)+'</option>').join('')+'</select><select id="combatEffectDefinition">'+combatEffectRegistry.filter(e=>e.active&&(!e.target_type||['combatant','self'].includes(e.target_type))).map(e=>'<option value="'+escAttr(e.id)+'">'+escAttr(e.name)+'</option>').join('')+'</select><select id="combatEffectSource" title="Källa till rädsla/panik eller styrande kombatant"><option value="">Källa / styrande (välj vid behov)</option>'+combatants.filter(c=>!['dead','removed'].includes(c.status)).map(c=>'<option value="'+escAttr(c.id)+'">'+escAttr(c.name_snapshot)+'</option>').join('')+'</select><input id="combatEffectRounds" type="number" min="1" step="1" placeholder="Varaktighet SR (valfri)" title="Antal SR. Tomt innebär manuell avslutning om registret saknar varaktighet."><input id="combatEffectDamagePerRound" type="number" min="1" max="9999" step="1" placeholder="KP/SR" title="Fortlöpande skada per SR, anges av SL"><input id="combatEffectProtectionPoints" type="number" min="0" max="9999" step="1" placeholder="Skyddspoäng" title="Skyddspoäng från skyddseffekter"><select id="combatEffectAttribute" title="Egenskap">'+COMBAT_EFFECT_ATTRIBUTES.map(a=>'<option value="'+a+'">'+a+'</option>').join('')+'</select><input id="combatEffectStrength" type="number" min="1" value="1" title="Effektgrad"><input id="combatEffectPointsPerEg" type="number" min="1" value="1" title="Egenskapspoäng per EG"><button type="button" onclick="combatApplyEffect()">Applicera</button></div>'+
 '</details>'
}
async function combatApplyEffect(){
 if(!combatCanManage()||!activeCombat)return;
 const combatantId=$('combatEffectCombatant')?.value,effectId=$('combatEffectDefinition')?.value,strength=Number($('combatEffectStrength')?.value||1);
 const def=combatEffectRegistry.find(e=>e.id===effectId),attribute=$('combatEffectAttribute')?.value,pointsPerEg=Number($('combatEffectPointsPerEg')?.value);
 const sourceId=String($('combatEffectSource')?.value||''),durationRaw=String($('combatEffectRounds')?.value||'').trim();
 const type=def?.modifiers?.type,needsSource=['fear','panic','control'].includes(type);
 const dotRaw=String($('combatEffectDamagePerRound')?.value||'').trim();
 const wardRaw=String($('combatEffectProtectionPoints')?.value||'').trim();
 if(type==='damage_over_time'&&(!/^[0-9]{1,4}$/.test(dotRaw)||Number(dotRaw)<1))return alert('Ange fast KP-skada per SR (1–9999).');
 if(type==='protection'&&!/^[0-9]{1,4}$/.test(wardRaw))return alert('Ange skyddspoäng (0–9999).');
 if(type==='damage_over_time'&&sourceId&&!combatants.some(c=>String(c.id)===sourceId))return alert('Välj en giltig källa eller lämna källan tom.');
 if(needsSource&&(!sourceId||sourceId===combatantId||!combatants.some(c=>String(c.id)===sourceId&&!['dead','removed'].includes(c.status))))return alert('Välj en annan aktiv kombatant som källa eller styrande.');
 if(durationRaw&&(!/^\d+$/.test(durationRaw)||Number(durationRaw)<1||!Number.isSafeInteger(Number(durationRaw))))return alert('Ange ett giltigt helt antal SR.');
 if(def?.modifiers?.type==='attribute_delta'&&(!COMBAT_EFFECT_ATTRIBUTES.includes(attribute)||!Number.isInteger(pointsPerEg)||pointsPerEg<1))return alert('Välj egenskap och giltig förändring per EG.');
 if(!combatants.some(c=>c.id===combatantId)||!def||!def.active||!Number.isInteger(strength)||strength<1)return alert('Välj giltig kombatant, effekt och styrka.');
 const round=Number(activeCombat.round_number)||1,expiry=durationRaw?{expires_round:round+Number(durationRaw)-1,expires_at:null}:combatEffectExpiry(def,round,strength);
 try{
  const params=type==='attribute_delta'?{attribute,points_per_eg:pointsPerEg}:
   type==='damage_over_time'?{damage_per_round:Number(dotRaw)}:
   type==='protection'?{protection_points:Number(wardRaw)}:{};
  const payload={strength,applied_round:round,...expiry,expiration_condition:def.expiration_condition||'duration',
   parameters:params,source_combatant_id:(needsSource||type==='damage_over_time')&&sourceId?sourceId:null,updated_at:new Date().toISOString()};
  const existing=def.stacking==='refresh'?combatActiveEffects.find(e=>e.status==='active'&&e.combatant_id===combatantId&&e.effect_id===effectId&&
   (def.modifiers?.type!=='attribute_delta'||e.parameters?.attribute===attribute)&&(!needsSource||String(e.source_combatant_id)===sourceId)):null;
  // A refresh must not erase the server's already-processed SR marker.
  if(existing&&type==='damage_over_time'){
   const last=Number(existing.parameters?.last_tick_round);
   if(existing.parameters?.last_tick_round!=null&&Number.isSafeInteger(last)&&last>=0)params.last_tick_round=last
  }
  if(existing)await dbJson('combatant_effects?id=eq.'+encodeURIComponent(existing.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify(payload)});
  else await dbJson('combatant_effects',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({combat_id:activeCombat.id,campaign_id:centralCampaignId,combatant_id:combatantId,effect_id:effectId,...payload})});
  await combatLoadEffects();renderCombat()
 }catch(e){alert('Kunde inte tilldela effekt: '+e.message)}
}
async function combatRemoveEffect(id){
 if(!combatCanManage())return;
 try{await dbJson('combatant_effects?id=eq.'+encodeURIComponent(id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'removed',updated_at:new Date().toISOString()})});await combatLoadEffects();renderCombat()}catch(e){alert(e.message)}
}
function combatGmIsReserve(c){return c?.state?.in_reserve===true}
function combatGmPlacementHtml(){
 if(!combatCanManage()||!activeCombat)return '';
 const reserve=combatants.filter(combatGmIsReserve),canReturn=activeCombat.status==='setup';
 const entries=combatants.filter(c=>c.status!=='dead'&&(c.status!=='removed'||combatGmIsReserve(c)));
 return '<details class="combat-effects-admin"'+(combatGmPlacementId?' open':'')+'><summary>Uppställning och reserver ('+reserve.length+' i reserv)</summary>'+
  '<p class="combat-action-note">Välj en kombatant och klicka sedan på en ledig hex. Oplacerade reserver syns bara här. Förstärkningar får initiativ nästa stridsrunda.</p>'+
  '<div class="combat-gm-placements">'+entries.map(c=>{
   const isReserve=combatGmIsReserve(c),selected=String(combatGmPlacementId||'')===String(c.id);
   return '<div class="combat-gm-placement-row"><span><b>'+escAttr(c.name_snapshot)+'</b><small>'+(isReserve?'Reserv':'Hex '+c.q+', '+c.r)+' · '+COMBAT_FOOTPRINT_LABELS[combatFootprintShape(c)]+' · riktning '+(combatFootprintFacing(c)+1)+'/6</small></span>'+
    '<button type="button" class="smallbtn'+(selected?' active':'')+'" onclick="combatSelectGmPlacement(\''+escAttr(c.id)+'\')">'+(selected?'Avbryt':isReserve?'Sätt ut':'Flytta')+'</button>'+
    (!isReserve&&combatFootprintShape(c)!=='single'?'<button type="button" class="smallbtn" title="Vrid vänster" onclick="combatRotateFootprint(\''+c.id+'\',-1)">↶</button><button type="button" class="smallbtn" title="Vrid höger" onclick="combatRotateFootprint(\''+c.id+'\',1)">↷</button>':'')+
     (canReturn&&!isReserve?'<button type="button" class="smallbtn" onclick="combatReturnToReserve(\''+escAttr(c.id)+'\')">Till reserv</button>':'')+'</div>'
  }).join('')+'</div></details>'
}
function combatGmPlacementHintHtml(){
 if(!combatCanManage()||!combatGmPlacementId)return '';
 const row=combatants.find(c=>String(c.id)===String(combatGmPlacementId));
 if(!row)return '';
 return '<div class="combat-gm-placement-hint"><span>SL placerar <b>'+escAttr(row.name_snapshot)+'</b> · välj en ledig hex på kartan</span>'+
  '<button type="button" class="smallbtn" onclick="combatSelectGmPlacement(\''+escAttr(row.id)+'\')">Avbryt</button></div>'
}
function combatShowGmToolbox(){
 if(!combatCanManage()||!activeCombat)return;
 combatSlBoardOpen=true;combatSlBoardTab='combatants';renderCombat()
}
function combatSlBoardToggle(){
 if(!combatCanManage())return;
 combatSlBoardOpen=!combatSlBoardOpen;renderCombat()
}
function combatSlBoardNavigate(tab){
 if(!combatCanManage())return;
 combatSlBoardTab=String(tab||'overview');renderCombat()
}
async function combatToggleCombatantVisibility(id){
 if(!combatCanManage()||!activeCombat?.id)return;
 const row=combatants.find(candidate=>String(candidate.id)===String(id));
 if(!row)return;
 const visible=row.visible_to_players===false;
 try{
  const rows=await dbJson('combatants?id=eq.'+encodeURIComponent(row.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&select=id',{method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({visible_to_players:visible,updated_at:new Date().toISOString()})});
  if(!Array.isArray(rows)||!rows.some(candidate=>String(candidate.id)===String(row.id)))throw new Error('Kombattanten kunde inte uppdateras.');
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte ändra synlighet för kombattant',error);alert('Kunde inte ändra vad spelarna ser: '+(error?.message||error))}
}
let combatPrivateNoteBusy=false;
async function combatAddPrivateNote(){
 if(!combatCanManage()||!activeCombat?.id||combatPrivateNoteBusy)return;
 const field=$('combatPrivateNote'),message=String(field?.value||'').trim();
 if(!message)return;
 combatPrivateNoteBusy=true;
 try{
  await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
   combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,
   phase:activeCombat.phase||'initiative',event_type:'gm_note',message,details:{scope:'gm'},player_visible:false
  })});
  combatPrivateNoteBusy=false;
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte spara SL-anteckning',error);alert('Kunde inte spara SL-anteckningen: '+(error?.message||error))}
 finally{combatPrivateNoteBusy=false}
}
let combatQueuedEventBusy=false,combatQueuedEventBusyId='';
function combatQueuedEventsHtml(){
 const round=Number(activeCombat?.round_number)||1;
 const queued=combatLogRows.filter(row=>row.event_type==='gm_event_pending'&&row.details?.queue_status==='pending')
  .sort((a,b)=>(Number(a.details?.due_round)||Number(a.round_number)||1)-(Number(b.details?.due_round)||Number(b.round_number)||1)||Number(a.id)-Number(b.id));
 const rows=queued.length?queued.map(row=>{
  const dueRound=Number(row.details?.due_round)||Number(row.round_number)||1,ready=dueRound<=round;
  const triggerInfo=row.details?.source==='hex_trigger'?'Utlöst på hex '+combatHexTriggerCellsLabel(row.details?.entered_hexes)+' av '+String(row.details?.triggered_by_name||'stridande')+' · ':'';
  return '<div class="slcb-event-row"><span><b>Runda '+dueRound+(ready?' · redo för godkännande':' · väntar')+'</b><small>'+escAttr(triggerInfo+(row.message||'Händelse'))+'</small></span><div class="slcb-event-actions"><button type="button" class="btn" '+(!ready||combatQueuedEventBusy?'disabled':'')+' onclick="combatApproveQueuedEvent(\''+escAttr(row.id)+'\')">'+(combatQueuedEventBusyId===String(row.id)?'Publicerar…':'Godkänn och visa')+'</button><button type="button" class="smallbtn" '+(combatQueuedEventBusy?'disabled':'')+' onclick="combatCancelQueuedEvent(\''+escAttr(row.id)+'\')">Ta bort</button></div></div>'
 }).join(''):'<p class="combat-action-note">Inga väntande händelser.</p>';
 return '<div class="slcb-event-queue-list">'+rows+'</div>'
}
async function combatQueueManualEvent(){
 if(!combatCanManage()||!activeCombat?.id||combatQueuedEventBusy)return;
 const field=$('combatQueuedEventMessage'),message=String(field?.value||'').trim();
 const roundField=$('combatQueuedEventRound'),dueRound=Number(roundField?.value);
 if(!message)return alert('Skriv händelsetexten först.');
 if(!Number.isSafeInteger(dueRound)||dueRound<(Number(activeCombat.round_number)||1))return alert('Välj en giltig runda som inte redan har passerat.');
 combatQueuedEventBusy=true;
 try{
  await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=minimal'},body:JSON.stringify({
   combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:dueRound,
   phase:activeCombat.phase||'initiative',event_type:'gm_event_pending',message,
   details:{scope:'gm',queue_status:'pending',due_round:dueRound},player_visible:false
  })});
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte lägga händelsen i kö',error);alert('Kunde inte lägga händelsen i kö: '+(error?.message||error))}
 finally{combatQueuedEventBusy=false;renderCombat()}
}
async function combatApproveQueuedEvent(id){
 if(!combatCanManage()||!activeCombat?.id||combatQueuedEventBusy)return;
 const row=combatLogRows.find(item=>String(item.id)===String(id)&&item.event_type==='gm_event_pending'&&item.details?.queue_status==='pending');
 if(!row)return alert('Händelsen är inte längre väntande. Läs in striden på nytt.');
 const dueRound=Number(row.details?.due_round)||Number(row.round_number)||1;
 if(dueRound>(Number(activeCombat.round_number)||1))return alert('Händelsen är kopplad till en senare runda.');
 if(!confirm('Godkänna och visa den här händelsen för spelarna?\n\n'+String(row.message||'')))return;
 combatQueuedEventBusy=true;combatQueuedEventBusyId=String(row.id);renderCombat();
 try{
  const saved=await dbJson('combat_log?id=eq.'+encodeURIComponent(row.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&event_type=eq.gm_event_pending&details->>queue_status=eq.pending&select=id',{method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({event_type:'gm_event',player_visible:true,created_at:new Date().toISOString(),details:{scope:'public',approved:true}})});
  if(!Array.isArray(saved)||!saved.some(item=>String(item.id)===String(row.id)))throw new Error('Händelsen hann ändras i en annan vy. Läs in striden på nytt.');
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte godkänna händelsen',error);alert('Kunde inte godkänna händelsen: '+(error?.message||error));await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true}).catch(()=>{})}
 finally{combatQueuedEventBusy=false;combatQueuedEventBusyId='';renderCombat()}
}
async function combatCancelQueuedEvent(id){
 if(!combatCanManage()||!activeCombat?.id||combatQueuedEventBusy)return;
 combatQueuedEventBusy=true;combatQueuedEventBusyId=String(id);renderCombat();
 try{
  const saved=await dbJson('combat_log?id=eq.'+encodeURIComponent(id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&event_type=eq.gm_event_pending&details->>queue_status=eq.pending&select=id',{method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({details:{scope:'gm',queue_status:'cancelled'}})});
  if(!Array.isArray(saved)||!saved.some(item=>String(item.id)===String(id)))throw new Error('Händelsen hann ändras i en annan vy. Läs in striden på nytt.');
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte ta bort händelsen',error);alert('Kunde inte ta bort händelsen: '+(error?.message||error));await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true}).catch(()=>{})}
 finally{combatQueuedEventBusy=false;combatQueuedEventBusyId='';renderCombat()}
}
function combatHexTriggerCellsLabel(cells){
 return (Array.isArray(cells)?cells:[]).map(cell=>Number(cell.q)+','+Number(cell.r)).join(' · ')
}
function combatHexTriggerListHtml(){
 const rows=combatHexTriggers.filter(row=>row.event_type==='gm_hex_trigger'&&row.details?.trigger_status==='armed');
 if(!rows.length)return '<p class="combat-action-note">Inga aktiva hexutlösare.</p>';
 return rows.map(row=>'<div class="slcb-event-row"><span><b>Hex '+escAttr(combatHexTriggerCellsLabel(row.details?.trigger_hexes))+'</b><small>'+escAttr(row.message||'Händelse')+'</small></span><div class="slcb-event-actions"><button type="button" class="smallbtn" '+(combatHexTriggerBusy?'disabled':'')+' onclick="combatDisarmHexTrigger(\''+escAttr(row.id)+'\')">Avväpna</button></div></div>').join('')
}
function combatHexTriggerPlacementToggle(){
 if(!combatCanManage()||!activeCombat?.id)return;
 combatHexTriggerPlacement=!combatHexTriggerPlacement;
 if(combatHexTriggerPlacement){
  combatGmPlacementId=null;combatBattlefieldBrushKey=null;combatBattlefieldObjectPlacementKey=null;
  combatAreaPlacementActive=false;combatAreaDraftCenter=null;combatMovementPlan=null
 }
 renderCombat()
}
function combatHexTriggerPick(event,q,r){
 event?.stopPropagation?.();
 if(!combatCanManage()||!combatHexTriggerPlacement)return;
 const key=Number(q)+','+Number(r),index=combatHexTriggerSelected.indexOf(key);
 if(index>=0)combatHexTriggerSelected.splice(index,1);else combatHexTriggerSelected.push(key);
 combatHexTriggerSelected.sort((a,b)=>{const aa=a.split(',').map(Number),bb=b.split(',').map(Number);return aa[1]-bb[1]||aa[0]-bb[0]});
 renderCombat()
}
async function combatSaveHexTrigger(){
 if(!combatCanManage()||!activeCombat?.id||combatHexTriggerBusy)return;
 const field=$('combatHexTriggerMessage'),message=String(field?.value||combatHexTriggerMessageDraft||'').trim();
 if(!message)return alert('Beskriv händelsen som hexarna ska utlösa.');
 const triggerHexes=combatHexTriggerSelected.map(key=>{const [q,r]=key.split(',').map(Number);return {q,r}});
 if(!triggerHexes.length)return alert('Välj minst en hex på kartan.');
 combatHexTriggerBusy=true;
 try{
  const rows=await dbJson('combat_log',{method:'POST',headers:{'Prefer':'return=representation'},body:JSON.stringify({
   combat_id:activeCombat.id,campaign_id:centralCampaignId,round_number:Number(activeCombat.round_number)||1,
   phase:activeCombat.phase||'movement',event_type:'gm_hex_trigger',message,
   details:{scope:'gm',trigger_status:'armed',trigger_kind:'on_enter',trigger_hexes:triggerHexes},player_visible:false
  })});
  if(!Array.isArray(rows)||!rows.length)throw new Error('Hexutlösaren kunde inte sparas.');
  combatHexTriggerPlacement=false;combatHexTriggerSelected=[];combatHexTriggerMessageDraft='';
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true})
 }catch(error){console.error('Kunde inte spara hexutlösaren',error);alert('Kunde inte spara hexutlösaren: '+(error?.message||error))}
 finally{combatHexTriggerBusy=false;renderCombat()}
}
async function combatDisarmHexTrigger(id){
 if(!combatCanManage()||!activeCombat?.id||combatHexTriggerBusy)return;
 const row=combatHexTriggers.find(item=>String(item.id)===String(id)&&item.event_type==='gm_hex_trigger'&&item.details?.trigger_status==='armed');
 if(!row)return;
 combatHexTriggerBusy=true;renderCombat();
 try{
  const saved=await dbJson('combat_log?id=eq.'+encodeURIComponent(row.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&event_type=eq.gm_hex_trigger&details->>trigger_status=eq.armed&select=id',{method:'PATCH',headers:{'Prefer':'return=representation'},body:JSON.stringify({details:{...(row.details||{}),trigger_status:'disarmed'}})});
  if(!Array.isArray(saved)||!saved.some(item=>String(item.id)===String(row.id)))throw new Error('Hexutlösaren har redan ändrats. Läs in striden på nytt.');
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true})
 }catch(error){console.error('Kunde inte avväpna hexutlösaren',error);alert('Kunde inte avväpna hexutlösaren: '+(error?.message||error))}
 finally{combatHexTriggerBusy=false;renderCombat()}
}
function combatHexTriggerPanelHtml(){
 const selected=combatHexTriggerSelected.map(key=>'<span class="slcb-trigger-hex">'+escAttr(key)+'</span>').join('');
 return '<section class="slcb-hex-trigger"><h4>Hexutlösare</h4><p>Välj en eller flera hexar. När en stridande går in på någon av dem hamnar händelsen privat i SL:s godkännandekö.</p>'+combatHexTriggerListHtml()+
  '<label class="slcb-private-note-label" for="combatHexTriggerMessage">Händelse som ska utlösas</label><textarea id="combatHexTriggerMessage" rows="2" maxlength="2000" oninput="combatHexTriggerMessageDraft=this.value" placeholder="Till exempel: Fällan utlöses…">'+escAttr(combatHexTriggerMessageDraft)+'</textarea>'+
  '<div class="slcb-event-compose"><button type="button" class="btn" '+(combatHexTriggerBusy?'disabled':'')+' onclick="combatHexTriggerPlacementToggle()">'+(combatHexTriggerPlacement?'Klar med hexval':'Välj hexar på kartan')+'</button><button type="button" class="btn" '+(!combatHexTriggerSelected.length||combatHexTriggerBusy?'disabled':'')+' onclick="combatSaveHexTrigger()">'+(combatHexTriggerBusy?'Sparar…':'Armera händelse')+'</button></div>'+
  '<div class="slcb-trigger-selection" aria-live="polite">'+(combatHexTriggerPlacement?'Klicka på hexar för att lägga till eller ta bort dem. ':'Valda hexar: ')+(selected||'Inga valda')+'</div></section>'
}
async function combatLoadBattlefieldArt(){
 if(combatBattlefieldArtLoadState!=='idle')return;
 combatBattlefieldArtLoadState='loading';
 try{
  try{
   const rows=await dbJson('arcane_battlefield_library?active=eq.true&select=*&order=category.asc,name.asc');
   combatBattlefieldCatalog=Array.isArray(rows)?rows:[];
   window.aleaBattlefieldLibrary?.registerExternal(combatBattlefieldCatalog);
  }catch(error){console.warn('Kunde inte läsa Battlefield Library-objekten',error)}
  const keys=(window.aleaBattlefieldLibrary?.entries()||[]).map(item=>item.assetKey).filter(Boolean);
  if(keys.length){
   const rows=await dbJson('arcane_system_assets?asset_key=in.('+keys.map(encodeURIComponent).join(',')+')&select=asset_key,asset_path');
   (Array.isArray(rows)?rows:[]).forEach(row=>{if(/^arcane-battlefield-[a-z0-9-]+$/.test(row.asset_key||'')&&/^hermes\/system-asset\/arcane-battlefield-[a-z0-9-]+\/[a-f0-9]{64}\.webp$/.test(row.asset_path||''))combatBattlefieldArtPaths.set(String(row.asset_key),String(row.asset_path))});
  }
 }catch(error){console.warn('Kunde inte läsa publicerade HERMES CORE-systembilder för Battlefield Library',error)}
 finally{combatBattlefieldArtLoadState='loaded';if(activeCombat)renderCombat()}
}
window.aleaBattlefieldLibraryReload=async function(){
 combatBattlefieldArtLoadState='idle';combatBattlefieldArtPaths.clear();
 await combatLoadBattlefieldArt();
};
function combatBattlefieldLibraryHtml(sceneId,scene){
 const library=typeof window!=='undefined'?window.aleaBattlefieldLibrary:null;
 if(!library)return '<div class="slcb-module"><h3>Battlefield Library</h3><p>Biblioteket kunde inte läsas in.</p></div>';
 if(combatBattlefieldArtLoadState==='idle')void combatLoadBattlefieldArt();
 const entries=library.entries(),categories=[...new Set(entries.map(item=>item.category))];
 const cards=categories.map(category=>'<section class="slcb-bf-category"><h4>'+escAttr(category)+'</h4><div class="slcb-bf-grid">'+entries.filter(item=>item.category===category).map(item=>
  '<button type="button" class="slcb-bf-card'+((combatBattlefieldBrushKey===item.key||combatBattlefieldObjectPlacementKey===item.key)?' selected':'')+'" aria-pressed="'+((combatBattlefieldBrushKey===item.key||combatBattlefieldObjectPlacementKey===item.key)?'true':'false')+'" onclick="combatBattlefieldSelectPreset(\''+item.key+'\')">'+combatBattlefieldCardArt(item)+'<span><b>'+escAttr(item.name)+'</b><small>'+escAttr(item.description)+'</small><small class="slcb-bf-core">'+(item.assetKey?'HERMES CORE · '+escAttr(item.assetKey):'Inget bildobjekt')+'</small>'+(item.placement_mode==='object'?'<small>Avtryck: '+(item.footprint?.length||1)+' hex · anslutning: '+(item.connector_edges||[]).map(edge=>(edge+1)).join(', ')+'</small>':'')+'</span></button>'
 ).join('')+'</div></section>').join('');
 return '<div class="slcb-module"><h3>Battlefield Library</h3><p>Välj terräng eller ett återanvändbart objekt. Objekt placeras på den aktiva stridens befintliga hexkarta; deras avtryck styr rörelse och sikt i samma stridsmotor. Skapa och redigera objekt i Administration → Battlefield-verkstaden.</p>'+cards+
  '<div class="slcb-bf-status">'+(combatBattlefieldBrushKey||combatBattlefieldObjectPlacementKey?'<b>Aktivt verktyg:</b> '+escAttr(library.get(combatBattlefieldBrushKey||combatBattlefieldObjectPlacementKey)?.name||'Terräng')+' · klicka hexar på kartan.':'Välj en terrängtyp eller ett bibliotekobjekt för att börja placera.')+
  (combatBattlefieldBrushKey||combatBattlefieldObjectPlacementKey?'<button type="button" class="smallbtn" onclick="combatBattlefieldSelectPreset(\'\')">Avsluta placering</button>':'')+
  (combatBattlefieldObjectPlacementKey?'<label class="slcb-object-placement-settings">Rotation <select onchange="combatBattlefieldObjectRotation=Number(this.value);renderCombat()">'+[0,1,2,3,4,5].map(n=>'<option value="'+n+'" '+(combatBattlefieldObjectRotation===n?'selected':'')+'>'+n*60+'°</option>').join('')+'</select><span>Visa för spelare <input type="checkbox" '+(combatBattlefieldObjectVisible?'checked':'')+' onchange="combatBattlefieldObjectVisible=this.checked"></span></label>':'')+
  (combatBattlefieldBusy?'<span aria-live="polite">Sparar…</span>':'')+'</div>'+
  combatBattlefieldPlacedObjectsHtml()+
  '<div class="slcb-bf-scene"><span><b>Scen:</b> '+escAttr(scene?.name||activeCombat?.name||'Aktiv strid')+' · <b>Strid:</b> '+escAttr(activeCombat?.status||'')+'</span><button type="button" class="btn" onclick="openCampaignCombatSceneEditor(\''+escAttr(sceneId)+'\')" '+(!scene?'disabled':'')+'>Öppna sceneditorn</button></div>'+combatAreasAdminHtml()+'</div>'
}
function combatBattlefieldPlacedObjectsHtml(){
 if(!combatCanManage()||!combatBattlefieldObjects.length)return '';
 const rows=combatBattlefieldObjects.map(row=>'<div class="slcb-bf-object-row"><span><b>'+escAttr(row.name_snapshot||'Kartobjekt')+'</b><small>Hex '+Number(row.q)+','+Number(row.r)+' · '+Number(row.rotation||0)*60+'°'+(row.max_damage!=null?' · skada '+Number(row.damage||0)+'/'+Number(row.max_damage):'')+(row.visible_to_players===false?' · dold för spelare':'')+'</small></span><div class="slcb-bf-object-actions">'+(row.max_damage!=null?'<button class="smallbtn" type="button" aria-label="Minska skada" onclick="combatBattlefieldAdjustDamage(\''+escAttr(row.id)+'\',-1)">− skada</button><button class="smallbtn" type="button" aria-label="Öka skada" onclick="combatBattlefieldAdjustDamage(\''+escAttr(row.id)+'\',1)">+ skada</button>':'')+'<button class="smallbtn" type="button" onclick="combatBattlefieldRotate(\''+escAttr(row.id)+'\',1)">↻</button><button class="smallbtn" type="button" onclick="combatBattlefieldToggleVisibility(\''+escAttr(row.id)+'\')">'+(row.visible_to_players===false?'Visa':'Dölj')+'</button><button class="smallbtn" type="button" onclick="combatBattlefieldDeleteObject(\''+escAttr(row.id)+'\')">Ta bort</button></div></div>').join('');
 return '<section class="slcb-bf-placed"><h4>Placerade objekt</h4>'+rows+'</section>'
}
async function combatBattlefieldPatchObject(id,patch){
 if(!combatCanManage()||!activeCombat?.id||combatBattlefieldBusy)return;
 combatBattlefieldBusy=true;
 try{const rows=await dbJson('combat_battlefield_objects?id=eq.'+encodeURIComponent(id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...patch,updated_at:new Date().toISOString()})});if(!Array.isArray(rows)||!rows.length)throw new Error('Objektet hann ändras eller togs bort.');await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true})}
 catch(error){alert('Kartobjektet kunde inte uppdateras: '+(error?.message||error))}finally{combatBattlefieldBusy=false;renderCombat()}
}
function combatBattlefieldRotate(id,step){const row=combatBattlefieldObjects.find(item=>String(item.id)===String(id));if(row)void combatBattlefieldPatchObject(id,{rotation:((Number(row.rotation||0)+step)%6+6)%6})}
function combatBattlefieldAdjustDamage(id,step){const row=combatBattlefieldObjects.find(item=>String(item.id)===String(id));if(row)void combatBattlefieldPatchObject(id,{damage:Math.max(0,Math.min(Number(row.max_damage)||1,Number(row.damage||0)+step))})}
function combatBattlefieldToggleVisibility(id){const row=combatBattlefieldObjects.find(item=>String(item.id)===String(id));if(row)void combatBattlefieldPatchObject(id,{visible_to_players:row.visible_to_players===false})}
async function combatBattlefieldDeleteObject(id){
 if(!combatCanManage()||!activeCombat?.id||combatBattlefieldBusy)return;
 if(!confirm('Ta bort kartobjektet från den här stridsinstansen?'))return;
 combatBattlefieldBusy=true;
 try{await dbJson('combat_battlefield_objects?id=eq.'+encodeURIComponent(id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{method:'DELETE',headers:{Prefer:'return=minimal'}});await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true})}
 catch(error){alert('Kartobjektet kunde inte tas bort: '+(error?.message||error))}finally{combatBattlefieldBusy=false;renderCombat()}
}
function combatBattlefieldCardArt(item){
 const path=item?.assetKey?combatBattlefieldArtPaths.get(item.assetKey):'';
 const base=typeof SUPABASE_URL==='string'?SUPABASE_URL:'';
 if(path&&base){const encoded=path.split('/').map(part=>encodeURIComponent(part)).join('/');return '<span class="slcb-bf-icon has-art"><img src="'+escAttr(base+'/storage/v1/object/public/alea-hermes-public/'+encoded)+'" alt=""></span>'}
 return '<span class="slcb-bf-icon" aria-hidden="true">'+escAttr(item?.icon||'⬡')+'</span>'
}
function combatBattlefieldSelectPreset(key){
 if(!combatCanManage()||!activeCombat)return;
 const item=window.aleaBattlefieldLibrary?.get(key);
 if(key&&!item)return;
 combatBattlefieldBrushKey=key&&item.placement_mode!=='object'?key:null;
 combatBattlefieldObjectPlacementKey=key&&item.placement_mode==='object'?key:null;
 combatGmPlacementId=null;combatAreaPlacementActive=false;combatAreaDraftCenter=null;combatMovementPlan=null;
 renderCombat()
}
async function combatPlaceBattlefieldObject(event,q,r){
 event?.stopPropagation?.();
 if(!combatCanManage()||!activeCombat?.id||!combatBattlefieldObjectPlacementKey||combatBattlefieldBusy)return;
 const item=window.aleaBattlefieldLibrary?.get(combatBattlefieldObjectPlacementKey);
 if(!item)return;
 if((combatBattlefieldObjects||[]).some(row=>Number(row.q)===q&&Number(row.r)===r))return alert('Hexen har redan ett kartobjekt.');
 if(combatants.some(actor=>actor.status!=='removed'&&actor.status!=='dead'&&combatFootprintCells(actor).some(cell=>cell.q===q&&cell.r===r)))return alert('Flytta stridande från hexen innan du placerar objektet.');
 combatBattlefieldBusy=true;renderCombat();
 try{
  const payload=window.aleaBattlefieldLibrary.objectPayload(item,{q,r,rotation:combatBattlefieldObjectRotation,visible_to_players:combatBattlefieldObjectVisible});
  const saved=await dbJson('combat_battlefield_objects',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({...payload,combat_id:activeCombat.id,campaign_id:centralCampaignId})});
  if(!Array.isArray(saved)||!saved.length)throw new Error('Objektet kunde inte placeras på kartan.');
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte placera kartobjekt',error);alert('Kunde inte placera objektet: '+(error?.message||error))}
 finally{combatBattlefieldBusy=false;renderCombat()}
}
async function combatApplyBattlefieldPreset(event,q,r){
 event?.stopPropagation?.();
 if(!combatCanManage()||!activeCombat?.id||!combatBattlefieldBrushKey||combatBattlefieldBusy)return;
 const library=window.aleaBattlefieldLibrary,item=library?.get(combatBattlefieldBrushKey);
 if(!item)return;
 if(item.movement_mode==='blocked'&&combatants.some(actor=>actor.status!=='removed'&&actor.status!=='dead'&&combatFootprintCells(actor).some(cell=>cell.q===q&&cell.r===r)))
  return alert('Flytta stridande från hexen innan du placerar ett hinder.');
 combatBattlefieldBusy=true;renderCombat();
 try{
  const base='combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&q=eq.'+encodeURIComponent(q)+'&r=eq.'+encodeURIComponent(r);
  const found=await dbJson('combat_hexes?'+base+'&select=id,notes&limit=1');
  const existing=Array.isArray(found)?found[0]:null,payload=library.terrainPayload(item,existing||{});
  if(existing){
   const saved=await dbJson('combat_hexes?id=eq.'+encodeURIComponent(existing.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id)+'&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...payload,updated_at:new Date().toISOString()})});
   if(!Array.isArray(saved)||!saved.some(row=>String(row.id)===String(existing.id)))throw new Error('Hexen kunde inte uppdateras.');
  }else{
   const saved=await dbJson('combat_hexes',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({...payload,combat_id:activeCombat.id,campaign_id:centralCampaignId,q,r})});
   if(!Array.isArray(saved)||!saved.length)throw new Error('Hexen kunde inte sparas.');
  }
  await loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
 }catch(error){console.error('Kunde inte placera biblioteksterräng',error);alert('Kunde inte placera terrängen: '+(error?.message||error))}
 finally{combatBattlefieldBusy=false;renderCombat()}
}
function combatSlBoardModuleHtml(logHtml){
 const sceneId=activeCombat?.settings?.scene_id||'',scene=combatSceneFromId(sceneId);
 const tab=combatSlBoardTab;
 if(tab==='combatants')return '<div class="slcb-module"><h3>Stridande</h3><p>Placering och reserver använder den aktiva stridens kombattanter. Klicka på en ledig hex på kartan för att sätta ut eller flytta vald figur.</p>'+combatGmPlacementHtml()+combatSummonPanelHtml()+'</div>';
 if(tab==='battlefield')return combatBattlefieldLibraryHtml(sceneId,scene);
 if(tab==='events')return '<div class="slcb-module"><h3>Effekter och händelser</h3><p>Manuella effekter och områden sparas på den här stridsinstansen.</p>'+combatHexTriggerPanelHtml()+'<section class="slcb-event-queue"><h4>Händelsekö</h4><p>Händelsetexten är privat tills SL godkänner publicering. Spelarna ser den därefter i den befintliga stridsloggen.</p>'+combatQueuedEventsHtml()+'<label class="slcb-private-note-label" for="combatQueuedEventMessage">Spelarsynlig händelsetext</label><textarea id="combatQueuedEventMessage" rows="2" maxlength="2000" placeholder="Vad ska visas för spelarna när händelsen godkänns?"></textarea><div class="slcb-event-compose"><label>Runda<input id="combatQueuedEventRound" type="number" min="'+(Number(activeCombat.round_number)||1)+'" value="'+(Number(activeCombat.round_number)||1)+'"></label><button type="button" class="btn" '+(combatQueuedEventBusy?'disabled':'')+' onclick="combatQueueManualEvent()">Lägg i händelsekön</button></div></section>'+combatEffectsAdminHtml()+combatAmmoSummaryHtml()+'</div>';
 if(tab==='secrets'){
  const actors=combatants.filter(row=>row.status!=='removed');
  const rows=actors.length?actors.map(row=>'<div class="slcb-visibility-row"><span><b>'+escAttr(row.name_snapshot||'Stridande')+'</b><small>'+(row.visible_to_players===false?'Dold för spelarna':'Synlig för spelarna')+'</small></span><button type="button" class="btn" onclick="combatToggleCombatantVisibility(\''+escAttr(row.id)+'\')">'+(row.visible_to_players===false?'Visa för spelarna':'Dölj för spelarna')+'</button></div>').join(''):'<p>Inga stridande att visa.</p>';
  return '<div class="slcb-module"><h3>SL-info och delad vy</h3><p>Anteckningar här sparas i stridens logg med befintlig SL-behörighet och är markerade som dolda för spelarna. Synlighetsändringar använder samma kombattanter som spelarvyn läser.</p><label class="slcb-private-note-label" for="combatPrivateNote">Hemlig SL-anteckning</label><textarea id="combatPrivateNote" rows="3" maxlength="2000" placeholder="Skriv en anteckning som bara SL kan läsa"></textarea><button type="button" class="btn" onclick="combatAddPrivateNote()">Spara SL-anteckning</button><h4>Delad presentation · stridande</h4><div class="slcb-visibility-list">'+rows+'</div></div>';
 }
 if(tab==='log')return '<div class="slcb-module"><h3>Stridslogg</h3><p>Händelserna visas i den befintliga stridsloggen nedanför kartan.</p><button type="button" class="btn" onclick="document.querySelector(\'#combatPage .combat-log\')?.scrollIntoView({behavior:\'smooth\',block:\'nearest\'})">Visa stridslogg</button><div class="slcb-log-preview">'+logHtml+'</div></div>';
 const status=activeCombat?.status||'setup';
 return '<div class="slcb-module"><h3>Scen och stridsläge</h3><p><b>'+escAttr(scene?.name||activeCombat?.name||'Aktiv strid')+'</b> · '+escAttr(combatPhaseLabel(activeCombat?.phase))+' · runda '+(Number(activeCombat?.round_number)||1)+' · '+escAttr(status)+'</p><p>Förbered, starta, återställ och avsluta med befintlig scenstyrning. Samma stridsinstans fortsätter vara källa för karta, deltagare, turordning och logg.</p></div>'
}
function combatSlControlBoardHtml(logHtml){
 if(!combatCanManage()||!activeCombat)return '';
 const tabs=[['overview','Översikt'],['combatants','Stridande'],['battlefield','Battlefield Library'],['events','Effekter'],['secrets','SL-info'],['log','Händelselogg']];
 const panel=combatSlBoardOpen?'<div id="combatGmControls" class="combat-gm-controls hidden"></div><nav class="slcb-tabs" aria-label="SL-verktyg">'+tabs.map(([key,label])=>'<button type="button" class="slcb-tab'+(combatSlBoardTab===key?' active':'')+'" aria-pressed="'+(combatSlBoardTab===key?'true':'false')+'" onclick="combatSlBoardNavigate(\''+key+'\')">'+label+'</button>').join('')+'</nav>'+combatSlBoardModuleHtml(logHtml):'';
 return slControlBoardHtml({open:combatSlBoardOpen,panelId:'slControlBoardPanel',toggle:'combatSlBoardToggle()',
  context:(activeCombat?.name||'Aktiv strid')+' · runda '+(Number(activeCombat?.round_number)||1),panel});
}
// Shared shell. Each map mode supplies its own tools and open state.
function slControlBoardHtml({open,panelId,toggle,context,panel}){
 return '<section class="sl-control-board'+(open?' is-open':'')+'" aria-label="SL Control Board">'+
  '<button type="button" class="slcb-toggle" aria-expanded="'+open+'" aria-controls="'+panelId+'" onclick="'+toggle+'"><span class="slcb-mark" aria-hidden="true">⬡</span><span><b>SL CONTROL BOARD</b><small>'+escAttr(context)+' · '+(open?'panelen öppen':'öppna spelledarverktyg')+'</small></span><span class="slcb-chevron" aria-hidden="true">'+(open?'⌃':'⌄')+'</span></button>'+
  (open?'<div id="'+panelId+'" class="slcb-panel">'+panel+'</div>':'')+'</section>'
}
function combatSelectGmPlacement(id){
 if(!combatCanManage()||!activeCombat)return;
 const row=combatants.find(c=>String(c.id)===String(id));
 if(!row||row.status==='dead'||(row.status==='removed'&&!combatGmIsReserve(row)))return;
 combatGmPlacementId=String(combatGmPlacementId||'')===String(id)?null:String(id);
 if(combatGmPlacementId){combatAreaPlacementActive=false;combatAreaDraftCenter=null;combatMovementPlan=null}
 renderCombat();
 if(combatGmPlacementId)requestAnimationFrame(()=>$('combatBody')?.querySelector('.combat-board-wrap')?.scrollIntoView({behavior:'smooth',block:'center'}))
}
async function combatRotateFootprint(id,delta){
 if(!combatCanManage()||!activeCombat)return;
 const actor=combatants.find(c=>String(c.id)===String(id));
 if(!actor||actor.status==='removed'||actor.status==='dead')return;
 const facing=(combatFootprintFacing(actor)+Number(delta)+6)%6;
 if(!combatFootprintCanStand(actor,actor.q,actor.r,facing))return alert('Riktningen får inte plats på kartan.');
 try{
  await dbJson('rpc/alea_rotate_multhex',{method:'POST',headers:{Prefer:'return=representation'},
   body:JSON.stringify({p_combatant_id:actor.id,p_facing:facing})});
  await loadActiveCombat(null,{preserveSelectedTarget:true});
 }catch(error){alert('Kunde inte vrida varelsen: '+(error?.message||error))}
}
async function combatChooseGmHex(event,q,r){
 event?.stopPropagation?.();
 if(!combatCanManage()||!activeCombat||!combatGmPlacementId)return;
 const row=combatants.find(c=>String(c.id)===String(combatGmPlacementId));
 const hex=combatRuntimeHexCells().find(c=>c.q===q&&c.r===r);
 if(row?.state?.summon_dismissed)return;
 if(!row||!hex||hex.movement_mode==='blocked'||combatTerrainIsWall(hex))return alert('Välj en tillgänglig, passerbar hex.');
 if(!combatFootprintCanStand(row,q,r))return alert('Hela varelsens hexavtryck måste rymmas på fri mark utan andra kombatanter.');
 try{
  if(row.state?.jordvag?.inside){
   if(combatJordvag(row))return alert('Jordväg pågår. Använd förflyttning eller avsluta effekten först.');
   if(!confirm('Jordväg har upphört. Placera '+row.name_snapshot+' på vald fri hex enligt SL:s beslut?'))return;
   await dbJson('rpc/resolve_jordvag',{method:'POST',body:JSON.stringify({p_actor:row.id,p_q:q,p_r:r})});
  }else await dbJson('combatants?id=eq.'+encodeURIComponent(row.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({q,r,status:'active',
   ...(combatGmIsReserve(row)&&row.state?.summon_first_round<activeCombat.round_number?{movement_remaining:row.movement_max}:{}),
   state:{...Object.fromEntries(Object.entries(row.state||{}).filter(([k])=>!combatGmIsReserve(row)||!['initiative_rank','initiative_roll','initiative_total'].includes(k))),in_reserve:false},updated_at:new Date().toISOString()})});
  combatGmPlacementId=null;
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(e){alert('Kunde inte placera kombatanten: '+e.message)}
}
async function combatReturnToReserve(id){
 if(!combatCanManage()||activeCombat?.status!=='setup')return;
 const row=combatants.find(c=>String(c.id)===String(id));
 if(!row||row.status==='removed'||row.status==='dead')return;
 try{
  await dbJson('combatants?id=eq.'+encodeURIComponent(row.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{method:'PATCH',headers:{'Prefer':'return=minimal'},body:JSON.stringify({status:'removed',state:{...Object.fromEntries(Object.entries(row.state||{}).filter(([k])=>!['initiative_rank','initiative_roll','initiative_total'].includes(k))),in_reserve:true},updated_at:new Date().toISOString()})});
  if(String(combatGmPlacementId)===String(id))combatGmPlacementId=null;
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(e){alert('Kunde inte sätta kombatanten i reserv: '+e.message)}
}
// Mage-owned elementals: each successful casting creates an instance of its fixed NPC.
const ELEMENTAL_SUMMON_TEMPLATES={
 ELD:{name:'Eldsalamander',key:'eldsalamander_frammanad',element:'eld'},
 LUFT:{name:'Sylf',key:'sylf_frammanad',element:'luft'},
 JORD:{name:'Gnom',key:'gnom_frammanad',element:'jord'},
 VATTEN:{name:'Undin',key:'undin_frammanad',element:'vatten'}
};
function combatElementalSummonDefinition(name){
 const value=String(name||'').trim().toLocaleUpperCase('sv-SE');
 const match=/^FRAMMANA\/SKICKA BORT ELEMENTAR\s*[–—-]\s*(ELD|LUFT|JORD|VATTEN)\s*\(F\)$/.exec(value);
 return match?ELEMENTAL_SUMMON_TEMPLATES[match[1]]:
  value==='FRAMMANA/SKICKA BORT ELEMENTAR (F)'?ELEMENTAL_SUMMON_TEMPLATES.ELD:null
}
function combatIsFireElementalSummonName(name){
 return combatElementalSummonDefinition(name)?.element==='eld'
}
function combatSummonerName(c){
 return (combatants||[]).find(mage=>String(mage.id)===String(c?.state?.summoner_id))?.name_snapshot||
  c?.state?.summoner_name||'Magikern'
}
let combatSummonBusy=false;
function combatSummonActionCandidates(){
 return (Array.isArray(combatActions)?combatActions:[]).filter(action=>
  action.status==='resolved'&&action.result?.success===true&&!action.result?.blocked_by_beskyddare&&
  !!combatElementalSummonDefinition(action.source_data?.spell_name||action.result?.spell_name)&&
  combatants.some(c=>String(c.id)===String(action.combatant_id)))
}
function combatSummonPanelHtml(){
 if(!combatCanManage()||!activeCombat)return '';
 const candidates=combatSummonActionCandidates();
 const spawned=combatants.filter(c=>c.state?.summoning_action_id&&
  Object.values(ELEMENTAL_SUMMON_TEMPLATES).some(template=>template.key===c.state?.summon_template_key));
 return '<details class="combat-effects-admin combat-summon-admin"><summary>Framkallade elementarer ('+
  spawned.filter(c=>!c.state?.summon_dismissed).length+')</summary>'+
  '<p class="combat-action-note">Varje framkallad SLP får en egen figur i reserv. SL sätter ut den på en ledig hex. '+(globalThis.aleaElementals?'Elementaren agerar sist i framkallningsronden med en halvrörelse förbrukad. Därefter slår den eget initiativ.':'Elementaren tillhör och styrs av magikern och får eget initiativ nästa stridsrunda.')+' Återstående tid följer med till utforskningen.</p>'+
  (candidates.length?candidates.map(action=>{
   const def=combatElementalSummonDefinition(action.source_data?.spell_name||action.result?.spell_name);
   const actor=combatants.find(c=>String(c.id)===String(action.combatant_id));
   const total=combatItemMagicMultiplier(action);
   const existingCount=combatants.filter(c=>String(c.source_instance_key)==='summon:'+action.id||
    String(c.source_instance_key||'').startsWith('summon:'+action.id+':')).length;
   const existing=existingCount>=total;
   return '<div class="combat-gm-placement-row"><span><b>'+escAttr(actor?.name_snapshot||'Magiker')+' → '+escAttr(def.name)+
    '</b><small>Lyckad frammaning · EG '+escAttr(action.result.effect_grade||1)+' · '+existingCount+'/'+total+' skapade · SR '+escAttr(action.round_number||'?')+'</small></span>'+
    '<button type="button" class="smallbtn" '+(existing||combatSummonBusy?'disabled':'')+
    ' onclick="combatCreateElementalFromSpell(\''+escAttr(action.id)+'\')">'+
    (existing?'Redan skapade':'Skapa '+(total>1?total+' × ':'')+def.name.toLocaleLowerCase('sv-SE'))+'</button></div>'
  }).join(''):'<p class="combat-action-note">Inga lyckade elementarframbesvärjelser under de senast inlästa rundorna.</p>')+
  (spawned.length?'<h4>Frammanade elementarer</h4>'+spawned.map(c=>
   '<div class="combat-gm-placement-row"><span><b>'+escAttr(c.name_snapshot)+'</b><small>Styrs av '+
   escAttr(combatSummonerName(c))+(c.state?.summon_last_round?' · t.o.m. SR '+Number(c.state.summon_last_round):'')+' · '+
   (c.state?.summon_dismissed?'Bortskickad':combatGmIsReserve(c)?'Reserv – sätt ut via Uppställning':'Finns i striden')+
   '</small></span>'+(c.state?.summon_dismissed?'':'<button type="button" class="smallbtn" onclick="combatDismissElemental(\''+
   escAttr(c.id)+'\')">Skicka bort</button>')+'</div>').join(''):'')+'</details>'
}
async function combatCreateElementalFromSpell(actionId,{skipReload=false,silent=false}={}){
 if(!combatCanManage()||!activeCombat||combatSummonBusy)return false;
 const action=combatSummonActionCandidates().find(row=>String(row.id)===String(actionId));
 const def=combatElementalSummonDefinition(action?.source_data?.spell_name||action?.result?.spell_name);
 if(!action||!def){if(!silent)alert('Saknar giltigt lyckat elementarkast.');return false}
 const multiplier=combatItemMagicAutomatedCount(action);
 if(combatants.filter(c=>String(c.source_instance_key)==='summon:'+action.id||
  String(c.source_instance_key||'').startsWith('summon:'+action.id+':')).length>=multiplier){
  if(!silent)alert('Frambesvärjelsen har redan skapat alla sina varelser.');return false
 }
 const caster=combatants.find(c=>String(c.id)===String(action.combatant_id));
 if(!caster)return false;
 combatSummonBusy=true;
 try{
  const templates=await dbJson('campaign_npcs?campaign_id=eq.'+encodeURIComponent(centralCampaignId)+
   '&npc_key=eq.'+encodeURIComponent(def.key)+'&select=*&limit=1');
  const template=templates?.[0];
  if(!template||template.active===false)throw Error('SLP-mallen '+def.name+' saknas eller är inaktiv.');
  const stats=combatSourceStats({source_type:'npc',source_id:template.id,state:{}},{
   npcs:new Map([[template.id,template]]),characters:new Map(),monsters:new Map()});
  if(!Number.isFinite(stats.max_kp)||stats.max_kp<1)throw Error(def.name+' saknar giltiga KP.');
  let lastId=null,createdCount=0;
  const names=new Set(combatants.map(c=>c.name_snapshot));
  const summon=globalThis.aleaElementals?.duration(action);
  if(summon?.error)throw Error(summon.error);
  const duration=summon?.rounds??(typeof combatSpellDurationRounds==='function'?combatSpellDurationRounds(action):null);
  const castRound=Number(action.result?.cast_round||action.round_number||activeCombat.round_number);
  const lastRound=castRound+duration-(summon?1:0);
  if(duration&&lastRound<Number(activeCombat.round_number))throw Error('Framkallningen har redan löpt ut.');
  for(let instanceIndex=1;instanceIndex<=multiplier;instanceIndex++){
  const sourceKey='summon:'+action.id+(instanceIndex>1?':'+instanceIndex:'');
  if(combatants.some(c=>String(c.source_instance_key)===sourceKey))continue;
  const nextId=crypto.randomUUID(),baseName=template.name||def.name;
  let name=baseName;
  for(let n=2;names.has(name);n++)name=baseName+' '+n;
  names.add(name);
  const row={id:nextId,combat_id:activeCombat.id,campaign_id:centralCampaignId,
   source_type:'npc',source_id:template.id,source_instance_key:sourceKey,
   name_snapshot:name,side:caster.side||'neutral',
   controller_user_id:caster.controller_user_id||null,q:Number(caster.q)||0,r:Number(caster.r)||0,
   flying:stats.flying===true,visible_to_players:true,
   current_kp:stats.current_kp,max_kp:stats.max_kp,current_psy:stats.current_psy,max_psy:stats.max_psy,
   movement_max:stats.movement_max,movement_remaining:summon&&castRound===activeCombat.round_number?
    stats.movement_max-Math.floor(stats.movement_max/2):stats.movement_remaining,
   status:'removed',action_plan:[],
   state:{in_reserve:true,smi:stats.smi,sty:stats.sty,sto:stats.sto,race_name:stats.race_name,gender:stats.gender,
    attributes:stats.attributes,attack_profile:stats.attack_profile,
    portrait_image_path:stats.portrait_image_path||null,combat_icon_path:stats.combat_icon_path||null,
    ...(def.element==='eld'?{footprint:{
     shape:Number(action.result.effect_grade)>=4?'diamond4':Number(action.result.effect_grade)>=3?'triangle3':'single',facing:0
    }}:{}),
    summon_template_key:def.key,summon_element:def.element,summoning_action_id:action.id,
    summoner_id:caster.id,summoner_name:caster.name_snapshot,summon_controller:'summoner',
    summon_instance_index:instanceIndex,effect_multiplier:multiplier,
    effect_grade:Number(action.result.effect_grade)||1,
    ...(summon?{summon_first_round:castRound}:{}),
    ...(duration?{summon_last_round:lastRound}:{}),
    summon_duration_note:'SL anger förfluten speltid under fri utforskning.'},
   sort_order:Math.max(0,...combatants.map(c=>Number(c.sort_order)||0))+1};
  const saved=await dbJson('combatants?select=id',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(row)});
  if(!Array.isArray(saved)||saved.length!==1)throw Error('Kunde inte skapa '+def.name+' i striden.');
  await dbJson('combat_log',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({
   combat_id:activeCombat.id,campaign_id:centralCampaignId,
   round_number:Number(activeCombat.round_number)||1,phase:'magic',
   actor_id:caster.id,target_id:nextId,event_type:'summon_elemental',
   message:caster.name_snapshot+' frammanar '+name+' · SL placerar varelsen',
   details:{action_id:action.id,effect_grade:row.state.effect_grade,element:def.element,
    summoner_id:caster.id,controller_user_id:row.controller_user_id,source_id:template.id,source_key:sourceKey},
   player_visible:true})}).catch(error=>console.warn('Elementar skapad men loggningen misslyckades',error));
  lastId=nextId;createdCount++;
  }
  combatGmPlacementId=lastId;
  if(!skipReload){await loadActiveCombat(null,{preserveSelectedTarget:true});renderCombat()}
  return createdCount>0
 }catch(error){
  if(silent)console.warn('Kunde inte automatiskt skapa elementar',error);
  else alert('Kunde inte skapa elementar: '+(error?.message||error));
  return false
 }finally{combatSummonBusy=false}
}
async function combatCreateEldsalamanderFromSpell(actionId){return combatCreateElementalFromSpell(actionId)}
async function combatDismissElemental(id){
 if(!combatCanManage()||!activeCombat)return;
 const row=combatants.find(c=>String(c.id)===String(id)&&
  Object.values(ELEMENTAL_SUMMON_TEMPLATES).some(def=>def.key===c.state?.summon_template_key)&&!c.state?.summon_dismissed);
 if(!row)return;
 if(!confirm('Skicka bort '+row.name_snapshot+' från striden?'))return;
 try{
  await dbJson('combatants?id=eq.'+encodeURIComponent(row.id)+'&combat_id=eq.'+encodeURIComponent(activeCombat.id),{
   method:'PATCH',headers:{Prefer:'return=minimal'},
   body:JSON.stringify({status:'removed',state:{...row.state,in_reserve:false,summon_dismissed:true},updated_at:new Date().toISOString()})});
  if(String(combatGmPlacementId||'')===String(row.id))combatGmPlacementId=null;
  await loadActiveCombat(null,{preserveSelectedTarget:true})
 }catch(error){alert('Kunde inte skicka bort elementaren: '+(error?.message||error))}
}
async function combatDismissEldsalamander(id){return combatDismissElemental(id)}

function combatGmToolboxHtml(){
 if(!combatCanManage()||!activeCombat)return '';
 return '<section id="combatGmToolbox" class="combat-gm-toolbox"><h3>SL · Stridskontroll</h3><p class="combat-action-note">Skapa områden och tilldela effekter i striden. Regeldefinitioner finns i Administration → Effekter.</p>'+combatGmPlacementHtml()+combatSummonPanelHtml()+combatAreasAdminHtml()+combatEffectsAdminHtml()+combatAmmoSummaryHtml()+'</section>'
}
// An optional renderer must never block the SL controls or the completion
// notification for a successful read, even if its own cleanup also fails.
function combatUpdatePrometheus(method){
 try{globalThis.aleaPrometheus?.[method]?.()}
 catch(error){
  try{globalThis.aleaPrometheus?.stop?.()}catch{}
  console.warn('Kunde inte uppdatera 3D-scenen',error);
 }
}
function renderCombat(){
 let body=$('combatBody'),sub=$('combatSubtitle');if(!body)return;
 const magicScrollTop=body.querySelector('.combat-spell-catalog')?.scrollTop||0;
 if(combatSceneSelectionIsPreview()){
  globalThis.aleaEld?.clear();
  const scene=combatSceneFromId(combatSelectedSceneId);
  if(!combatScenePreviewLoading&&combatScenePreviewSceneId!==String(scene.id))void loadCombatScenePreview(scene);
  renderCombatScenePreview(scene);return
 }
 if(!activeCombat){
  globalThis.aleaEld?.clear();
  if(sub)sub.textContent='Ingen aktiv strid';
  combatantDetailCombatantId=null;
  body.innerHTML='<div class="combat-shell combat-shell-idle"><aside class="combat-panel combat-participants"><h3>Turordning</h3><div class="combat-participant-list"><div class="combat-target-note">Ingen aktiv strid.</div></div><div id="combatGmControls" class="combat-gm-controls hidden"></div></aside><div class="combat-empty"><h3>Ingen aktiv strid</h3><div class="combat-foundation-note">Välj en stridsscen. Tryck <b>Förbered</b> för att justera positioner och reserver före <b>Play</b>, som sedan slår initiativ.</div><div class="combat-quick-note"><b>Reset</b> återställer den aktiva striden till stridsscenens sparade startpositioner, terräng och grundvärden.</div></div></div>';
  renderCombatGmControls();return
 }
 const title=activeCombat.name||'Aktiv strid';
 if(sub&&sub.textContent!==title)sub.textContent=title;
 if(activeCombat.status==='completed'){
  globalThis.aleaEld?.clear();
  const returnToAdventure=typeof window.aleaCloseEncounterReport==='function';
  const closeLabel=returnToAdventure?'Tillbaka till utforskning':'Stäng stridsvyn';
  const closeAction=returnToAdventure?'aleaCloseEncounterReport()':'closeCombat()';
  body.innerHTML='<div class="combat-finished-shell"><div class="combat-finished-actions"><button class="btn" type="button" data-combat-close-report onclick="'+closeAction+'">'+closeLabel+'</button></div><div id="combatGmControls" class="combat-gm-controls hidden"></div>'+
   (window.combatCompletedSummaryHtml?.(activeCombat)||'<p>Striden är avslutad.</p>')+'</div>';
  renderCombatGmControls();return;
 }
 const gm=combatCanManage();
 if(globalThis.aleaPrometheus?.coinArt||combatants.some(c=>c.status==='dead'&&combatIndicatorActorVisible(c,gm)))combatLoadDefeatedArt();
 // This synchronous work happens outside Pixi's animation callback.
 const recordBoard=globalThis.aleaPrometheus?.measurement?.board;
 const stage=globalThis.aleaPrometheus?.measurement?.stage;
 const started=(recordBoard||stage)&&performance.now();
 const snapshot={grid:combatHexLayer(body,gm)};
 const html=combatWithTargetSnapshot(()=>combatLiveShellHtml(gm),snapshot);
 const built=stage&&performance.now();
 if(stage)stage('shell',started,built);
 const restoreViewer=window.aleaCombatArtViewer?.retain?.(body);
 if(snapshot.grid)combatReplaceShell(body,html,snapshot.grid);
 else body.innerHTML=html;
 restoreViewer?.();
 if(stage)stage('dom',built);
 combatRememberBoard(body,gm,snapshot.road);
 if(recordBoard)try{recordBoard(performance.now()-started)}catch{}
 let mark=stage&&performance.now();
 if(stage)stage('boardHtml',started,mark);
 if(magicScrollTop){
  const nextSpellList=body.querySelector('.combat-spell-catalog');
  if(nextSpellList)nextSpellList.scrollTop=magicScrollTop;
 }
 window.aleaLiveBoardRendered?.(combatants);
 const synced=stage&&performance.now();
 if(stage)stage('live',mark,synced);
 combatUpdatePrometheus('redraw');
 if(stage)stage('prometheus',synced);
 if(stage){stage('boardSync',mark);mark=performance.now();}
 let effectStart=mark;
 globalThis.aleaEncounterFire?.(body);
 if(stage){const end=performance.now();stage('effectFire',effectStart,end);effectStart=end;}
 globalThis.aleaJordvag?.sync(body,combatants);
 if(stage){const end=performance.now();stage('effectEarth',effectStart,end);effectStart=end;}
 globalThis.aleaOpenSpell?.sync(body,activeCombat,combatActions,combatRuntimeGeometry());
 if(stage){const end=performance.now();stage('effectDoor',effectStart,end);effectStart=end;}
 globalThis.aleaStoneWall?.sync(body,activeCombat.id,combatAreaEffects.filter(row=>combatAreaActive(row)),combatRuntimeGeometry());
 if(stage){const end=performance.now();stage('effectWall',effectStart,end);effectStart=end;}
 globalThis.aleaIcarus?.sync(body,activeCombat.id,combatActiveEffects,()=>renderCombat(),globalThis.aleaAdventureTacticalReadability?.still,combatActions);
 if(stage){const end=performance.now();stage('effectFlight',effectStart,end);effectStart=end;}
 globalThis.aleaEld?.sync(body,activeCombat,combatants,combatLogRows,gm);
 if(stage){const end=performance.now();stage('effectSpell',effectStart,end);effectStart=end;}
 if(stage){stage('boardEffects',mark);mark=performance.now();}
 const layoutOwner=snapshot.grid?body.lastChild:body.firstElementChild;
 renderCombatGmControls();
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  // A later repaint has its own layout request. Don't run the map and
  // committed movement callbacks twice against the replacement board.
  if(globalThis.aleaPrometheus&&layoutOwner&&layoutOwner.parentNode!==body)return;
  const layout=stage&&performance.now();
  combatMapApplyView();
  const placed=stage&&performance.now();
  if(stage)stage('mapView',layout,placed);
  combatPositionDiceLayer();
  if(stage)stage('rollLayout',placed);
  combatAnimateCommittedMovement();
  if(stage)stage('boardLayout',layout);
 }))
 if(stage)stage('gmPanel',mark);
 void window.aleaRoundGallery?.activate?.(activeCombat,combatActiveActor());
 window.aleaCombatArtViewer?.prepare?.(body);
 void window.aleaHitFigures?.hydrate?.(body);
 void window.aleaSpellArt?.hydrateCombat?.(body);
 combatBindSpellCarousel(body);
 window.aleaCombatArtViewer?.render?.();
 window.aleaCombatArtViewer?.bind?.(body);
 void combatSyncActiveSpellArtwork();
 if(stage)stage('boardArt',mark);
}
function combatLiveShellHtml(gm){
 const participantHtml=combatParticipantListHtml(gm);
 let logHtml=combatLogRows.map(x=>{
  const message=combatVisibleLogText(x,combatants,gm);
  return message==null?'':'<div class="combat-log-row"><span class="combat-log-phase">'+escAttr(combatPhaseLabel(x.phase))+'</span>'+escAttr(message)+'</div>'
 }).join('')||'<div class="combat-log-row">Ingen stridshändelse loggad ännu.</div>';
 if(combatantDetailCombatantId&&!combatants.some(c=>String(c.id)===String(combatantDetailCombatantId)))combatantDetailCombatantId=null;
 return '<div class="combat-shell combat-shell-live">'+
  '<div class="combat-left-column">'+combatTurnPanelHtml()+'<div id="combatActionPanel">'+combatAttackPanelHtml()+'</div></div>'+
  '<div class="combat-center-column">'+
   '<div class="combat-board-wrap">'+combatGmPlacementHintHtml()+
    '<div class="combat-board" style="'+combatMapFrameStyle()+'">'+renderCombatMap()+combatMapPresetsHtml()+'</div>'+combatMapFooterHtml()+
   '</div>'+
   '<div class="combat-below-map">'+combatSlControlBoardHtml(logHtml)+
    '<section class="combat-log"><h3>Stridslogg</h3><div class="combat-log-list">'+logHtml+'</div></section>'+
   '</div>'+
  '</div>'+
  '<aside class="combat-panel combat-participants">'+(window.aleaCombatArtViewer?.html?.(activeCombat.id)||'')+
   '<h3>Turordning</h3><div class="combat-participant-list">'+participantHtml+'</div></aside>'+
 '</div>'+combatantDetailsPopupHtml();
}

/* Update the artwork while a player remains on the battle screen. */
if(typeof window!=='undefined'&&typeof window.setInterval==='function')
 window.setInterval(()=>{void combatSyncActiveSpellArtwork()},12000);
if(typeof window!=='undefined'&&typeof window.addEventListener==='function')
 window.addEventListener('focus',()=>{void combatSyncActiveSpellArtwork(true)});

document.addEventListener('keydown',event=>{if(event.key==='Escape'&&combatantDetailCombatantId&&!$('combatPage')?.classList.contains('hidden')){event.preventDefault();combatCloseCombatantDetails(event)}});
// Mobile viewports can resize before the legacy DOM helper has loaded.
function repositionVisibleCombatDice(){
 const page=document.getElementById('combatPage');
 if(page&&!page.classList.contains('hidden'))combatPositionDiceLayer();
}
window.addEventListener('resize',repositionVisibleCombatDice);
window.visualViewport?.addEventListener('resize',repositionVisibleCombatDice);
window.addEventListener('scroll',repositionVisibleCombatDice,{passive:true});

/* v0.33.82 — never allow the active combatant to be an attack target */


// A player requests a specific map object. As with other actions, only the GM
// document claims the action, runs the dice engine and writes the receipt.
async function combatCastOpening(actor,action){
 const progress=globalThis.aleaCombatFeedback?.current;
 if(!combatCanManage()||!globalThis.aleaOpenSpell||combatCannotAct(actor))return;
 const fight=activeCombat.id,data=action.source_data,eg=Number(data.effect_grade);
 const fv=Math.max(1,(Number(data.spell_fv)||10)-2*((globalThis.aleaGrades?.total(action.source_data)??eg)-1)),spell=data.spell_name;
 const path='combat_actions?id=eq.'+encodeURIComponent(action.id)+'&combat_id=eq.'+encodeURIComponent(fight);
 const patch=(from,to)=>dbJson(path+'&status=eq.'+from+'&select=id',{
  method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status:to,updated_at:new Date().toISOString()})
 });
 let claimed=false,paying=false;
 try{
  const object=await globalThis.aleaOpenSpell.verify(actor,action);
  if(!object||activeCombat?.id!==fight||!combatIsActiveTurn(actor))throw Error('Välj ett synligt lås inom beröringsavstånd.');
  if((await patch('planned','resolving'))?.length!==1)throw Error('Handlingen hanteras redan.');
  claimed=true;action.status='resolving';
  window.aleaAudio?.play('magic.cast');
  const attempt=await combatExpertRoll(spell+' · '+actor.name_snapshot,fv,{kind:'magic',roller:actor});
  const result={...attempt,fv,spell_name:spell,psy_cost:combatSpellActualPsyCost(action,attempt.outcome,eg)};
  let die=null;
  if(attempt.success){
   result.barrier=await combatResolveBeskyddarePassage(actor,object,eg);
   result.blocked_by_beskyddare=result.barrier.blocked;
   if(object.sealed&&!result.barrier.blocked){
    const roll=await combatRollDice([{qty:1,sides:20}],'Öppna mot Försegla',{kind:'resist',roller:actor});
    die=Number(roll?.rolls?.[0]?.value);
    if(!Number.isInteger(die)||die<1||die>20)throw Error('Ogiltigt motståndsslag.');
   }
  }
  if(actor.current_psy!=null&&Number(actor.current_psy)<result.psy_cost)throw Error('Otillräcklig PSY för kastet.');
  paying=true;
  await combatPayForSpell(actor,result.psy_cost,action);
  const erf=await combatAwardSpellErf(actor,action,attempt.outcome);
  if(erf)result.erf=erf;
  if(result.outcome==='fumble')await globalThis.aleaMishaps?.resolve(actor,action.source_data,result);
  const receipt=()=>dbJson('rpc/resolve_open_spell',{method:'POST',body:JSON.stringify({
   p_action:action.id,p_object:object.id,p_version:object.version,p_result:result,p_die:die
  })});
  // The RPC recognises the original action on retry. Never reroll or charge twice.
  const resolved=await receipt().catch(()=>receipt());
  action.status='resolved';action.result=resolved;
  if(!attempt.success||result.blocked_by_beskyddare)window.aleaAudio?.spellResult(spell,attempt.outcome);
  progress?.clear();
  renderCombat();
 }catch(e){
  progress?.clear();
  if(claimed&&!paying)await patch('resolving','planned').catch(()=>{});
  alert('Öppna · '+e.message+(paying?' Kontrollera PSY och stridsloggen innan du fortsätter.':''));
 }finally{
  if(activeCombat?.id===fight)await loadActiveCombat(fight,{preserveSelectedTarget:true});
 }
}
