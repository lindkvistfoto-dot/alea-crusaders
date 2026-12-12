// Local two-view smoke using the mounted adventure combat UI and exact cutout.
// CHROMIUM_PATH=... node scripts/eldsalamander-pose-acceptance.mjs http://127.0.0.1:4189 pose.webp
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const [origin,assetFile]=process.argv.slice(2);
assert.equal(new URL(origin).hostname,'127.0.0.1');
const asset=readFileSync(assetFile);
const path='hermes/battle-pose-cutout/'+randomUUID()+'/'+createHash('sha256').update(asset).digest('hex')+'.webp';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader']});
const session=randomUUID(),campaign=randomUUID();
const map={id:randomUUID(),name:'Bystrid · Eldsalamander',width:1160,height:840,image_url:''};
const fight={id:randomUUID(),name:map.name,campaign_id:campaign,map_id:map.id,session_id:session,
 status:'active',round_number:1,phase:'movement',settings:{origin:'adventure',rows:12},rows:12};
const makeActor=(name,type,q,state={})=>({id:randomUUID(),combat_id:fight.id,campaign_id:campaign,source_id:randomUUID(),
 source_instance_key:type==='npc'?'summon:'+randomUUID():randomUUID(),name_snapshot:name,side:'heroes',source_type:type,
 visible_to_players:true,status:'active',q,r:2,current_kp:7,max_kp:7,current_psy:4,max_psy:4,movement_max:8,movement_remaining:8,
 state:{smi:10,initiative_rank:q,...state},sort_order:q});
const hero=makeActor('Lyra Gråväv','character',1),summon=makeActor('Eldsalamander','npc',2,{in_reserve:true,summoning_action_id:randomUUID(),summon_template_key:'eldsalamander_frammanad',effect_grade:2});
const hidden=makeActor('Dold skelettvakt','monster',3);
hidden.visible_to_players=false;hidden.side='enemies';
summon.status='removed';fight.active_actor_id=hero.id;
const actors=[hero,summon,hidden];
const film=process.argv[4];
let demo;
if(film)demo=await import('./salamander-preview.mjs').then(m=>m.fixture({actors,hero,fight,map,path,origin,makeActor,film}));
const token='[data-token-id="'+summon.id+'"]';
async function open(gm,viewport){
 const recordVideo=demo&&!gm&&process.env.RECORD?{dir:film,size:viewport}:undefined;
 const mobile=viewport.width<600;
 const context=await browser.newContext({viewport,recordVideo,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2.625:1});
 await context.routeWebSocket('**/*',socket=>socket.close());
 let cutoutRequests=0;
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.pathname.endsWith('/'+path)){cutoutRequests++;return route.fulfill({contentType:'image/webp',body:asset,headers:{'access-control-allow-origin':'*','timing-allow-origin':'*'}});}
  if(u.pathname.includes('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
  return u.origin===origin?route.continue():route.abort();
 });
 await context.exposeFunction('fixtureTransport',(query,options={})=>{
  const [table,q]=query.split('?'),params=new URLSearchParams(q);
  const response=demo?.request(table,params,options,gm);
  if(response!==undefined)return response;
  if(table==='rpc/read_adventure_live')return {revision:0,state:'fixture',events:[]};
  if(table==='combat_instances'){
   assert.equal(params.get('id'),'eq.'+fight.id);
   return [{...fight,updated_at:'2026-12-07T10:00:00Z'}];
  }
  if(table==='rpc/read_adventure_eldsalamander_poses'){
   assert.equal(JSON.parse(options.body).p_encounter,fight.id);
   return (gm||summon.visible_to_players)&&summon.status==='active'?
    [{combatant_id:summon.id,image_path:path}]:[];
  }
  if(table==='combat_log'&&params.get('id')?.startsWith('gt.'))return [{id:1,actor_id:hero.id,round_number:fight.round_number,phase:'movement',event_type:'turn_end',details:{}}];
  if(table==='combatants'){
   assert.equal(params.get('combat_id'),'eq.'+fight.id);
   if(gm)return actors;
   assert.equal(params.get('visible_to_players'),'eq.true');
   const keys=(params.get('or')||params.get('source_instance_key')||'')+ (params.get('id')||'');
   return actors.filter(a=>a.visible_to_players&&(keys.includes(a.source_instance_key)||keys.includes(a.id)));
  }
  return [];
 });
 const page=await context.newPage();
 if(demo){
  const png=await page.evaluate(async svg=>{
   const img=new Image();img.src='data:image/svg+xml,'+encodeURIComponent(svg);await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
   c.getContext('2d').drawImage(img,0,0);return c.toDataURL().split(',')[1];
  },demo.floor);
  await page.route('**/floor.png',r=>r.fulfill({contentType:'image/png',body:Buffer.from(png,'base64')}));
  page.on('pageerror',e=>console.warn(e.message));
  page.on('console',m=>{if(/ljus|elementar/.test(m.text()))console.warn(m.text())});
  page.on('dialog',async d=>{console.log(d.message());await d.accept()});
 }
 await page.goto(origin);
 async function mount(){
  await page.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
  await page.evaluate(({map,fight,hero,gm,extra})=>{
   const iframe=document.createElement('iframe');
   iframe.id='pose-fixture';iframe.style='position:fixed;inset:0;width:100vw;height:100vh;z-index:9999';
   window.aleaAdventureEncounterContext=child=>child===iframe.contentWindow?{
    id:fight.id,gm,map,active:true,separateBattle:Boolean(extra),scope:'campaign_id=eq.'+fight.campaign_id+'&session_id=eq.'+fight.session_id+'&map_id=eq.'+map.id,
    visibleFigures:()=>[hero.source_instance_key,...extra||[]],
    height:()=>{},drawFigure:()=>'',finishing:()=>{},refresh:()=>{}
   }:null;
   document.body.append(iframe);iframe.src='?view=adventure-encounter';
  },{map,fight,hero,gm,extra:demo?.extra});
  const locator=page.frameLocator('#pose-fixture');
  await locator.locator('#loginScreen').waitFor({state:'visible'});
  const frame=page.frames().find(f=>f.url().endsWith('?view=adventure-encounter'));
  await frame.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
  await frame.evaluate(async({fight,gm})=>{
   supabaseSession={user:{id:'fixture-player'}};
   centralCampaignId=fight.campaign_id;centralCampaignRole=gm?'gm':'player';
   // This smoke substitutes the app transport, not sign-in. Keep the fixture
   // mounted if late unauthenticated startup tries to show the login screen.
   const login=document.querySelector('#loginScreen'),main=document.querySelector('main');
   const reveal=()=>{login.classList.add('hidden');main.classList.remove('hidden');};
   new MutationObserver(()=>{if(main.classList.contains('hidden'))reveal();})
    .observe(main,{attributes:true,attributeFilter:['class']});
   reveal();
   document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));
   window.dbJson=window.fixtureTransport;
   await window.aleaEnterEmbeddedEncounter();
  },{fight,gm});
  await frame.locator('.combat-map-svg').waitFor({state:'attached'});
  return frame;
 }
 return {context,page,mount,cutoutRequests:()=>cutoutRequests};
}
async function pollPlayer(frame){
 await frame.waitForFunction(()=>!combatPlayerSyncBusy);
 await frame.evaluate(async()=>{
  supabaseSession={user:{id:'fixture-player'}};
  combatStopPlayerSync();
  await combatPollPlayerView();
 });
}
async function art(frame){
 const figure=frame.locator(token+' [data-summon-pose] image');
 await figure.waitFor({state:'attached'});
 const src=await figure.getAttribute('href');
 assert.ok(src.endsWith(path));
 await frame.waitForFunction(src=>performance.getEntriesByName(src).some(e=>e.responseEnd>0),src);
 await figure.waitFor({state:'visible',timeout:5000});
}
// Sample both the rendered token and its atlas. A ticking but empty shader
// or a nested SVG stretched to the whole combat board must fail this check.
async function checkFire(frame,count){
 await frame.waitForFunction(n=>document.querySelectorAll('[data-living-fire]').length===n,count,{timeout:10000});
 if(!count)return;
 const first=await frame.evaluate(async()=>{
  const layers=[...document.querySelectorAll('[data-living-fire]')];
  const atlas=new Image();atlas.src=layers[0].querySelector('image').getAttribute('href');
  await atlas.decode();
  const c=document.createElement('canvas');c.width=128;c.height=144;
  const ctx=c.getContext('2d');ctx.drawImage(atlas,0,0,c.width,c.height);
  const lit=ctx.getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3&&x>60);
  const aligned=layers.every(layer=>{
   const pose=layer.parentNode.querySelector('[data-summon-pose] image').getBoundingClientRect();
   const matrix=layer.getScreenCTM(),{x,y}=layer.viewBox.baseVal;
   const start=new DOMPoint(x,y).matrixTransform(matrix),end=new DOMPoint(x+1,y+1).matrixTransform(matrix);
   // The atlas has .51 pose widths of headroom above the square cutout.
   const centerY=start.y+(end.y-start.y)*(.51+.5)/1.6;
   return Math.abs(start.x-pose.x)<1&&Math.abs(end.x-pose.right)<1&&Math.abs((end.y-start.y)/pose.height-1.6*.84/1.06)<.01&&
     Math.abs(centerY-(pose.y+pose.height/2))<1&&
     getComputedStyle(layer).pointerEvents==='none'&&layer.querySelector('image').getAttribute('href')===atlas.src;
  });
  return {lit,aligned,frame:layers[0].getAttribute('viewBox')};
 });
 assert.ok(first.lit&&first.aligned,'visible, aligned Pixi flames with a shared atlas');
 await frame.waitForFunction(prev=>{const box=document.querySelector('[data-living-fire]')?.getAttribute('viewBox');return box&&box!==prev;},first.frame);
}
try{
 if(demo)await demo.run(open,checkFire);else{
 const sl=await open(true,{width:1366,height:850}),player=await open(false,{width:390,height:844});
 const [s,p]=await Promise.all([sl.mount(),player.mount()]);
 for(const f of [s,p])assert.equal(await f.locator(token).count(),0);
 // Exercise both embedded layouts with exactly the same disclosed terrain.
 for(const frame of [s,p]){
  const result=await frame.evaluate(()=>{
   combatHexes=[{q:4,r:2,movement_mode:'blocked',sight_mode:'clear'},
    {q:4,r:3,movement_mode:'blocked',sight_mode:'clear'},
    {q:2,r:2,movement_mode:'difficult',sight_mode:'clear'}];
   const actor=combatActiveActor();
   renderCombat();
   const surface=()=>document.querySelector('.combat-map-svg .terrain-fields');
   const ambient=surface().classList.contains('terrain-ambient');
   const sheen=surface().querySelector('.terrain-sheen');
   const animated=getComputedStyle(sheen).animationName;
   const idleFill=getComputedStyle(document.querySelector('.combat-hex.difficult')).fill;
   const noMarks=!surface().querySelector('.terrain-marks');
   if(combatCanManage())document.querySelector('.combat-row-move').click();
   else {
    // The viewer fixture has no account ownership. Exercise the same projection
    // with an existing plan without granting it permission to commit a move.
    combatMovementPlan={combatantId:actor.id,startQ:actor.q,startR:actor.r,q:actor.q,r:actor.r,cost:0};
    renderCombat();
   }
   const hex=document.querySelector('.combat-map-svg .adventure-show-blocked[data-q="4"][data-r="2"]');
   const marks=surface().querySelector('.terrain-marks');
   const plan={fill:getComputedStyle(hex).fill,line:getComputedStyle(hex).strokeDasharray,
    reachable:combatReachableHexes(actor).has('4,2'),cost:combatReachableHexes(actor).get('2,2'),
    labels:[...surface().querySelectorAll('tspan')].map(n=>n.textContent).sort().join(''),
    passive:getComputedStyle(marks).pointerEvents,still:!surface().querySelector('.terrain-sheen'),
    key:!!document.querySelector('.terrain-key')};
   if(combatCanManage())document.querySelector('.combat-action-cancel').click();
   else combatCancelMovementPanel();
   return {ambient,animated,idleFill,noMarks,...plan,restored:surface().classList.contains('terrain-ambient')};
  });
  if(frame===s)assert.equal(result.key,true);
  assert.equal(result.ambient,true);
  assert.equal(result.animated,'terrain-sweep');
  assert.equal(result.idleFill,'rgba(0, 0, 0, 0)');
  assert.equal(result.noMarks,true);
  assert.equal(result.fill,'rgba(0, 0, 0, 0)');
  assert.notEqual(result.line,'none');
  assert.equal(result.reachable,false);
  assert.equal(result.cost,2);
  assert.match(result.labels,/^2×{2,}$/);
  if(frame===p)assert.equal(result.labels,'2××');
  assert.equal(result.passive,'none');
  assert.equal(result.still,true);
  assert.equal(result.restored,true);
 }
 console.log('Terräng på dator och mobil. Skimmer, tydliga hinder, dubbel kostnad och återgång efter Avbryt.');

 // Record the transient ritual before the cold Pixi atlas finishes baking.
 for(const frame of [s,p])await frame.evaluate(()=>{
  window.sawArrival=false;
  const observer=new MutationObserver(()=>{
   const seal=document.querySelector('[data-summon-arrival]');
   if(!seal)return;
   const body=seal.parentNode.querySelector('[data-summon-pose]');
   window.sawArrival=body.hasAttribute('mask')&&getComputedStyle(seal).pointerEvents==='none';
   observer.disconnect();
  });
  observer.observe(document.querySelector('#combatBody'),{childList:true,subtree:true});
 });
 summon.status='active';summon.state.in_reserve=false;
 await Promise.all([s.evaluate(id=>loadActiveCombat(id),fight.id),pollPlayer(p)]);
 await Promise.all([art(s),art(p)]);
 assert.ok(sl.cutoutRequests()&&player.cutoutRequests());
 for(const frame of [s,p])assert.ok(await frame.evaluate(()=>window.sawArrival),'one-shot arrival mounted');
 await Promise.all([checkFire(s,1),checkFire(p,1)]);
 await player.page.emulateMedia({reducedMotion:'reduce'});
 await checkFire(p,0);await art(p);
 assert.equal(await p.locator('[data-summon-arrival],[data-summon-pose][mask]').count(),0);
 await player.page.emulateMedia({reducedMotion:'no-preference'});
 await checkFire(p,1);
 await s.waitForFunction(()=>!document.querySelector('[data-summon-arrival],[data-summon-pose][mask]'));
 assert.equal(await p.locator('[data-summon-arrival]').count(),0);
 // A nested SVG must retain its own viewport even without CSS dimensions.
 await p.evaluate(()=>{
  const fire=document.querySelector('[data-living-fire]');
  for(const key of ['width','height','min-width','min-height'])fire.style.removeProperty(key);
 });
 for(const preset of ['large','near','medium','large']){
  await p.evaluate(mode=>combatMapSetPreset(mode),preset);
  await checkFire(p,1);
 }
 assert.equal(await p.locator('[data-token-id="'+hidden.id+'"]').count(),0);
 fight.round_number=2;fight.active_actor_id=summon.id;
 await Promise.all([s,p].map(f=>f.evaluate(id=>loadActiveCombat(id),fight.id)));
 await Promise.all([art(s),art(p)]);
 const done=p.locator('[data-token-id="'+hero.id+'"] .combat-indicator-turn.complete path.combat-indicator-turn-rhombus');
 assert.equal(await done.getAttribute('d'),'M0 -6 L6 0 0 6 -6 0 Z');
 await Promise.all([sl.page.reload(),player.page.reload()]);
 const [s2,p2]=await Promise.all([sl.mount(),player.mount()]);
 await Promise.all([art(s2),art(p2)]);
 for(const frame of [s2,p2])assert.equal(await frame.locator('[data-summon-arrival]').count(),0);
 console.log('Framkallning på SL- och spelarkarta, avbrott vid minskad rörelse, ingen repris efter omladdning.');
 summon.visible_to_players=false;
 await pollPlayer(p2);
 assert.equal(await p2.locator(token).count(),0);
 await art(s2);
 await Promise.all([checkFire(s2,1),checkFire(p2,0)]);
 console.log('SL desktop / spelare mobil: reserv dold, placering synlig, samma cutout i runda 2 och efter omladdning, Dölj respekteras.');
 // Mount the exploration projection with the same cutout after leaving combat.
 await player.page.evaluate(async({map,session,campaign,path,id})=>{
  document.getElementById('pose-fixture').remove();
  document.querySelector('#loginScreen').classList.add('hidden');
  document.querySelector('main').classList.remove('hidden');
  document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='mapPage'));
  centralCampaignId=campaign;centralCampaignRole='player';
  window.aleaReadAdventureSession=async()=>({status:'active',id:session});
  window.fixtureMotion=80;
  window.dbJson=async query=>{
   if(query==='rpc/adventure_companions')return [{id,here:true,pose:path,grade:2,template:'eldsalamander_frammanad'}];
   if(query==='rpc/read_adventure_player_figures')return [{id,q:3,r:4,name:'Eldsalamander',player_visible:true}];
   if(query==='rpc/read_adventure_hex')return {epoch:1,prefs:{motion:window.fixtureMotion},gridPixelsPerMeter:46};
   return [];
  };
  map.image_url='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="840"/>');
  activeCampaignMap=map;
  mapView.scale=1;mapView.fitted=false;mapView.x=-380;mapView.y=-275;
  window.aleaAdventureFigures.sync(map);
 },{map,campaign,session,path,id:summon.id});
 await checkFire(player.page,1);
 await player.page.evaluate(async()=>{window.fixtureMotion=0;await window.aleaAdventureFigures.refresh()});
 await checkFire(player.page,0);
 assert.equal(await player.page.locator('[data-summon-pose]').count(),1);
 await player.page.evaluate(()=>window.aleaAdventureFigures.close());
 console.log('Utforskning: följeslagarens eld visad, stilla pose vid noll rörelse.');
}}finally{await browser.close();}
