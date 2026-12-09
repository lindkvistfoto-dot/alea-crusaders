import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {createServer} from 'node:http';
import {randomUUID as uuid,createHash} from 'node:crypto';
// Supply the two catalogue WebPs in the order below. Every browser request stays in this fixture.
const [bastardSword,shortSword]=process.argv.slice(2);
if(!bastardSword||!shortSword)throw Error('Usage: node scripts/combat-weapon-motion-acceptance.mjs <Bastardsvärd.webp> <Kortsvärd.webp>');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=path.resolve(process.cwd(),'dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.avif':'image/avif','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const catalog=[
 {id:'8f352926-fc88-4f09-be96-c920bf813765',name:'Bastardsvärd',file:'c000389b-68f2-4148-b1c5-577571941666.webp',local:bastardSword,sha256:'17409d69cd29acb10d0b2238b607d30424f52e2a5edd1d0bda3f90a944893772'},
 {id:'392eecf3-0bec-4f5a-8467-e67e322a96bd',name:'Kortsvärd',file:'c227ddb4-478f-401e-84eb-fe00ec8ff5cb.webp',local:shortSword,sha256:'dc25f3edb84571bf1443ea2c72ccf1ad9c7459a088ca4c436f80259979172c75'}
].map(w=>({...w,category:'melee',image_path:'weapon/'+w.id+'/'+w.file}));
for(const weapon of catalog)assert.equal(createHash('sha256').update(await fs.readFile(weapon.local)).digest('hex'),weapon.sha256,weapon.name);
const server=createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=path.resolve(base,'.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(base+'/')){res.writeHead(404);return res.end()}
 try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes)}
 catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
for(const width of [1400,390])for(const embedded of [false,true]){
 const context=await browser.newContext({viewport:{width,height:850},deviceScaleFactor:1,serviceWorkers:'block'});
 const map={id:uuid(),name:'Provkarta',width:680,height:460,image_url:''};
 const fight={id:uuid(),campaign_id:uuid(),session_id:uuid(),map_id:map.id,name:'Fiktiv strid',status:'active',phase:'attack',round_number:1,settings:{rows:10}};
 const actors=['Astrid','Skelettvakt','Dold figur'].map((name,i)=>{
  const kind=i%2, item={equipId:'hand-'+i,name:i===0?'Dödsbringaren':'Kortsvärd',fv:14,weaponTypeId:catalog[kind].id,category:'melee'};
  const hand=i===0?'leftHand':'rightHand';
  return {id:uuid(),combat_id:fight.id,source_id:uuid(),source_instance_key:uuid(),name_snapshot:name,source_type:i?'monster':'character',side:i?'enemies':'heroes',visible_to_players:i<2,status:'active',current_kp:12,max_kp:12,current_psy:0,max_psy:0,sort_order:i,q:2+i,r:3,movement_remaining:0,
   state:{initiative_rank:i+1,smi:12,attack_profile:{weapons:[item],currentEquipment:{[hand]:{kind:'weapon',itemId:item.equipId}}}}};
 });
 fight.active_actor_id=actors[0].id;
 let gm=true,events=[],revision=0;
 const fixture=async(raw,opts={})=>{
  const table=raw.split('?')[0];if(['combat_instances','adventure_player_encounters'].includes(table))return [fight];
  if(table==='combatants')return actors.filter(a=>gm||a.visible_to_players);
  if(table==='rpc/read_adventure_live')return {revision,state:0,events:JSON.parse(opts.body).p_after==null?[]:events.filter(e=>e.revision>JSON.parse(opts.body).p_after)};
  return [];
 };
 // Sample the real framebuffer on its first nontransparent draw. Headless WebGL
 // may clear it after composition, so taking a later canvas snapshot is unreliable.
 await context.addInitScript(()=>{
  const sampled=new WeakSet();
  window.swingFrames=0;
  for(const api of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){
   if(!api)continue;
   for(const method of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
    const original=api.prototype[method];if(!original)continue;
    api.prototype[method]=function(...args){
     const result=original.apply(this,args);
     if(!sampled.has(this.canvas)&&this.canvas.closest?.('.combat-weapon-motion')&&!this.getParameter(this.FRAMEBUFFER_BINDING)){
      const pixels=new Uint8Array(this.drawingBufferWidth*this.drawingBufferHeight*4);
      this.readPixels(0,0,this.drawingBufferWidth,this.drawingBufferHeight,this.RGBA,this.UNSIGNED_BYTE,pixels);
      if(pixels.some((v,i)=>i%4===3&&v>0)){sampled.add(this.canvas);window.swingFrames++;}
     }
     return result;
    };
   }
  }
 });
 await context.exposeFunction('fixtureRead',fixture);
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.pathname.includes('dice-box.es.min.js'))return r.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
  const art=catalog.find(w=>u.pathname==='/storage/v1/object/public/alea-equipment-art/'+w.image_path);
  if(art)return r.fulfill({path:art.local,contentType:'image/webp',headers:{'Access-Control-Allow-Origin':'*'}});
  if(u.origin===origin)return r.continue();return r.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(5000);page.on('dialog',d=>d.dismiss());
 async function prepare(asGm){
  gm=asGm;await page.goto(origin);await page.waitForFunction(()=>window.aleaAdventureInitializer&&window.aleaBattleWeaponMotion);
  let f=page.mainFrame();
  if(embedded){
   await page.evaluate(({gm,map,fight,actors})=>{
    const el=document.createElement('iframe');el.style='position:fixed;inset:0;width:100%;height:100%;z-index:9999';
    window.aleaAdventureEncounterContext=()=>({id:fight.id,active:true,presented:true,height(){},gm,map,scope:'campaign_id=eq.'+fight.campaign_id+'&session_id=eq.'+fight.session_id+'&map_id=eq.'+map.id,
     loadFigureArt:async()=>{},visibleFigures:()=>actors.filter(a=>gm||a.visible_to_players).map(a=>a.source_instance_key),refresh(){},fail:e=>{throw e;}});
    document.body.append(el);el.src='?view=adventure-encounter';
   },{gm,map,fight,actors:actors.filter(a=>gm||a.visible_to_players)});
   await page.waitForFunction(()=>document.querySelector('iframe[src="?view=adventure-encounter"]')?.contentWindow?.aleaBattleWeaponMotion);
   f=page.frames().find(x=>x!==page.mainFrame()&&x.url().endsWith('?view=adventure-encounter'));
  }
  await f.evaluate(async({gm,embedded,map,fight,actors,catalog})=>{
   centralCampaignId=fight.campaign_id;centralCampaignRole=gm?'gm':'player';const id=crypto.randomUUID();supabaseProfile={id,is_admin:false};supabaseSession={user:{id},access_token:'synthetic'};
   document.querySelectorAll('#loginScreen,#landing').forEach(n=>n.classList.add('hidden'));document.querySelector('main').classList.remove('hidden');
   document.querySelectorAll('main > section').forEach(n=>n.classList.toggle('hidden',n.id!=='combatPage'));
   window.dbJson=window.fixtureRead;
   window.WebSocket=class{
    readyState=1;constructor(){queueMicrotask(()=>this.onopen?.());}close(){}
    send(raw){const {event,topic,ref,payload}=JSON.parse(raw);if(event!=='phx_join'||payload?.config?.postgres_changes?.[0]?.table!=='adventure_live_signals')return;
     const emit=(event,payload)=>this.onmessage({data:JSON.stringify({event,topic,ref,payload})});
     window.fixtureSignal=revision=>emit('postgres_changes',{data:{schema:'public',table:'adventure_live_signals',type:'UPDATE',record:{encounter_id:fight.id,revision}}});
     queueMicrotask(()=>emit('phx_reply',{status:'ok',response:{postgres_changes:[{id:1}]}}));}
   };
   if(embedded){
    window.aleaAdventureScopeCurrent=()=>true;window.aleaReadAdventureCapability=async()=>({version:1,campaign_id:fight.campaign_id,prepared_raster:true});
    await window.aleaAdventureInitializer({authenticated:true,campaign:fight.campaign_id,userId:id});await window.aleaEnterEmbeddedEncounter();
   }
   activeCombat=fight;combatants=actors;combatRuntimeMapMeta=map;ruleWeapons=catalog;
   window.aleaEquipmentArt.configure(location.origin);window.aleaWeaponCalls=[];
   const engine=window.aleaBattleWeaponMotion,play=engine.play;
   engine.play=options=>{window.aleaWeaponCalls.push({reference:options.reference,hand:options.hand,a:options.a,b:options.b});return play(options)};
   window.physicalRolls=0;window.combatExpertRoll=()=>{window.physicalRolls++;return new Promise(resolve=>{window.completeFixtureRoll=()=>resolve({outcome:'fail',success:false,roll:96});});};
   renderCombat();
  },{gm,embedded,map,fight,actors:actors.filter(a=>gm||a.visible_to_players),catalog:catalog.map(({id,name,image_path,category})=>({id,name,image_path,category}))});
  return f;
 }
 let f=await prepare(true);
 for(const [i,fallback] of [[0,false],[1,false],[0,true]]){
  const actor=actors[i],target=actors[1-i];
  await f.evaluate(({actor,target,fallback})=>{
   activeCombat.active_actor_id=actor.id;
   const a=combatants.find(x=>x.id===actor.id);const weapon=a.state.attack_profile.weapons[0];
   if(fallback)weapon.imageOverridePath='unavailable.webp';else delete weapon.imageOverridePath;
   combatActions=[{id:crypto.randomUUID(),combatant_id:a.id,round_number:1,action_type:'attack',slot_key:'primary',status:'planned',source_data:{action_key:'attack',weapon_key:weapon.equipId}}];combatSelectedTargetId=target.id;
   renderCombat();
  },{actor,target,fallback});
  const token=f.locator('.combat-token-group[data-token-id="'+actor.id+'"]');
  await token.waitFor({state:'attached'});const before=await token.evaluate(n=>({matrix:n.getAttribute('transform'),moves:n.getAnimations().length}));
  const frames=await f.evaluate(()=>window.swingFrames);
  const count=await f.evaluate(()=>window.physicalRolls),prev=await f.evaluate(()=>window.aleaWeaponCalls.length);
  const btn=f.locator('.combat-row-attack[onclick*="'+actor.id+'"], .combat-confirm-attack[onclick*="'+actor.id+'"]').filter({visible:true}).first();
  await btn.click();
  await f.waitForFunction(n=>window.physicalRolls===n+1,count);
  const effect=fallback?'.combat-melee-direction-cue':'.combat-weapon-motion canvas';
  await f.locator(effect).waitFor({state:'attached',timeout:3500});
  if(!fallback){
   await f.waitForFunction(n=>window.swingFrames>n,frames);
   const chosen=await f.evaluate(()=>window.aleaWeaponCalls.at(-1));assert.equal(chosen.reference,catalog[i].image_path);assert.equal(chosen.hand,i===0?'left':'right');
   assert.ok((chosen.b.x-chosen.a.x)*(i===0?1:-1)>0);
  }else assert.equal(await f.evaluate(()=>window.aleaWeaponCalls.length),prev);
  assert.deepEqual(await token.evaluate(n=>({matrix:n.getAttribute('transform'),moves:n.getAnimations().length})),before);
  await f.locator(effect).waitFor({state:'detached',timeout:3200});
  // All effect resources should vanish while a slow synthetic die is still pending.
  console.log('PASS',width,embedded?'Äventyrsvy':'Stridskarta',actor.name_snapshot,fallback?'reserve':'Pixi', 'one roll, stationary token');
 }
 f=await prepare(false);
 assert.equal(await f.locator('[data-token-id="'+actors[2].id+'"]').count(),0);
 if(embedded){
  await f.waitForFunction(()=>typeof window.fixtureSignal==='function');
  for(const [target,show] of [[actors[1].id,true],[actors[2].id,false]]){
   events.push({kind:'dice',actor:actors[0].id,target,revision:++revision,data:{kind:'melee',stage:'rolling',faces:[]}});
   await f.evaluate(n=>window.fixtureSignal(n),revision);
   if(show){
    await f.locator('.combat-melee-direction-cue').waitFor({state:'attached'});
    assert.equal(await f.locator('.combat-melee-target-cue').count(),0);
    events.push({kind:'dice',actor:actors[0].id,target,revision:++revision,data:{kind:'melee',stage:'outcome',faces:[],outcome:'success'}});
    await f.evaluate(n=>window.fixtureSignal(n),revision);
    await f.locator('.combat-melee-target-cue').waitFor({state:'attached'});
    await f.locator('.combat-melee-target-cue').waitFor({state:'detached'});
   }
   else {await f.waitForTimeout(250);assert.equal(await f.locator('.combat-melee-direction-cue,.combat-weapon-motion').count(),0);}
  }
 }
 assert.equal(await f.evaluate(()=>window.aleaWeaponCalls.length),0);
 console.log('PASS',width,embedded?'Äventyrsvy':'Stridskarta','player projection; hidden actor absent');
 await context.close();
}
}finally{await browser.close();await new Promise(r=>server.close(r));}
