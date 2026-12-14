// Run against a local Vite server. The real embedded game and turn handlers
// run in three browser contexts. Only transport and random rolls are fixtures.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.argv.slice(2).find(arg=>!arg.startsWith('--'))||'http://127.0.0.1:5187';
assert.equal(new URL(origin).hostname,'127.0.0.1');
const errors=[];
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
(async()=>{
const air=process.argv.includes('--icarus');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox',...(air?['--enable-unsafe-swiftshader','--disable-gpu']:['--disable-gpu'])]});
try{
const f=id(1),a=id(2),b=id(3),c=id(4),spell={id:id(8),name:'FRAMMANA/SKICKA BORT ELEMENTAR – LUFT (F)',duration_text:'Sx1 SR',kvick:true,fv:12};
const tables={combat_instances:[{id:f,campaign_id:f,active_actor_id:a,status:'active',round_number:1,phase:'movement',map_id:f,session_id:f,rows:12,settings:{origin:'adventure',rows:12},initiative:{order:[a,b,c],status:'resolved'}}],combatants:[a,b,c].map((id,i)=>({id,combat_id:f,campaign_id:f,name_snapshot:['Magikern','Sylfen','Fienden'][i],source_type:i?'npc':'character',source_id:id,source_instance_key:i===1?'summon:existing':id,side:i===2?'enemies':'heroes',status:'active',visible_to_players:true,q:[3,5,6][i],r:3,current_kp:12,max_kp:12,current_psy:14,max_psy:14,movement_max:8,movement_remaining:8,state:{initiative_rank:i+1,smi:10,attack_profile:{spells:[spell],weapons:i===1?[{name:'Vind',fv:12,damage:'1T4'}]:[]},...(i===1?{summoner_id:a,summoner_name:'Magikern'}:{})}})),campaign_npcs:[{id:id(70),npc_key:'sylf_frammanad',active:true,name:'Sylf',attributes:{KP:10,SMI:12,PSY:7,STO:9,FYS:10,FORFLYTTNING:8}}],
combat_actions:[],combat_log:[]};
const airTest=air?await require('./icarus-playtest.cjs')({tables,spell,id}):null;
let mail={},rev=0,num=100,gm;
const server=process.argv.includes('--server')?await (await import('./player-server-acceptance.mjs')).serverGame(tables):null;

function db(path,opt={}){
 const [table,query]=path.replace(/^adventure_player_encounters\?/, 'combat_instances?').split('?'),params=new URLSearchParams(query),body=opt.body&&JSON.parse(opt.body),rows=tables[table]||[];
 if(!opt.method||opt.method==='GET')return rows;
 if(table==='rpc/read_adventure_live')return {revision:0,state:0,events:[]};
 if(table.startsWith('rpc/')&&table!=='rpc/move_adventure_combatant')return [];
 console.log(opt.method,path.slice(0,55));
 rev++;
 if(table==='rpc/move_adventure_combatant'){
  const row=tables.combatants.find(r=>r.id===body.p_combatant_id);
  Object.assign(row,body.p_path.at(-1),{movement_remaining:row.movement_remaining-body.p_path.length});return row;
 }
 if(opt.method==='PATCH'){
  const changed=rows.filter(r=>!params.get('id')||r.id===params.get('id').slice(3));changed.forEach(r=>Object.assign(r,body));return changed;
 }
 if(opt.method==='POST'){const row={id:id(++num),...(table==='combatant_effects'?{status:'active'}:{}),...body};rows.push(row);return [row];}
 if(opt.method==='DELETE'){tables[table]=rows.filter(r=>r.id!==params.get('id').slice(3));return [];}
 throw Error(path);
}
async function page(role){
 const page=await browser.newPage(airTest?.options(role)||{viewport:{width:412,height:850},reducedMotion:'reduce'});
 page.on('pageerror',e=>{errors.push(role+' '+e.message);console.error(e.message)});
 page.on('console',m=>{if(/Spelarens|Kunde inte|Error:/.test(m.text()))console.log('console',role,m.text().slice(0,250));});
 page.on('dialog',async d=>{console.log('dialog',d.message());await d.dismiss();});
 await page.route('**/*',r=>{
   const url=r.request().url();
   if(air&&airTest.asset(url))return r.fulfill(airTest.asset(url));
   if(url.includes('dice-box.es.min.js'))return r.fulfill({contentType:'text/javascript',body:'export default class DiceBox {async init(){} show(){} hide(){} clear(){}}'});
   return url.startsWith(origin+'/')?r.continue():r.abort();
 });
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.aleaAdventureInitializer);
 await page.evaluate(async campaign=>{
  window.aleaReadAdventureCapability=async()=>({version:1,campaign_id:campaign,prepared_raster:true});
  window.aleaAdventureScopeCurrent=()=>true;
  await window.aleaAdventureInitializer({authenticated:true,campaign,userId:'fixture'});
 },f);
 await page.waitForFunction(()=>typeof window.aleaEnterEmbeddedEncounter==='function');

 await page.evaluate(({f,role,a,c,air})=>{
   const frame=document.createElement('iframe');
   frame.style='position:fixed;inset:0;width:100vw;height:100vh;z-index:9999';
   window.aleaAdventureEncounterContext=child=>child===frame.contentWindow?{
     id:f,active:true,presented:true,gm:role==='gm',map:{id:f,name:'Test',width:900,height:600,pixels_per_meter:33.333,image_url:air?location.origin+'/dev-tests/party-panel/scene/kryptan.webp':''},
     scope:'campaign_id=eq.'+f+'&session_id=eq.'+f+'&map_id=eq.'+f,visibleFigures:()=>[a,c],drawFigure:air?undefined:()=>'',refresh:()=>{},height:()=>{},finishing:()=>{}
   }:null;
   document.body.append(frame);frame.src='?view=adventure-encounter';
 },{f,role,a,c,air});
 await page.frameLocator('iframe[src="?view=adventure-encounter"]').locator('#loginScreen').waitFor({state:'attached'});
 const p=page.frames().find(frame=>frame.url().endsWith('?view=adventure-encounter'));
 await p.waitForFunction(()=>window.aleaAdventureInitializer);
 await p.evaluate(async campaign=>{
  window.aleaReadAdventureCapability=async()=>({version:1,campaign_id:campaign,prepared_raster:true});
  window.aleaAdventureScopeCurrent=()=>true;
  await window.aleaAdventureInitializer({authenticated:true,campaign,userId:'fixture'});
 },f);
 await p.waitForFunction(()=>typeof window.aleaEnterEmbeddedEncounter==='function');
  await page.exposeFunction('mockDB',async(path,opt={})=>{
   if(path==='rpc/adventure_movement_edges')return air?airTest.edges():server?[[3,5,4,5]]:[[3,3,4,3]];
   if(air&&path==='rpc/move_adventure_combatant'){
     assert.equal(role,'gm');
     const moved=await airTest.move(JSON.parse(opt.body));rev++;return moved;
   }
   if(air&&role!=='gm'&&path.startsWith('combatants?'))return tables.combatants.filter(x=>x.visible_to_players);
   if(path==='rpc/encounter_sync'){
     const state={operation:'state',args:{}};
     const turns=server?await server.rpc(role,state):transport(null,state);
     return {revision:rev,state:rev,events:[],clock:Date.now(),turns,accepted:true};
   }
   if(path==='rpc/encounter_board'){
     const params=JSON.parse(opt.body);
     assert.equal(role==='gm',false);
     for(const key of ['f','campaign','board_map','game'])assert.equal(params[key],f);
     return {fight:{...tables.combat_instances[0],map_id:f,session_id:f,campaign_id:f},
       actors:tables.combatants.filter(x=>x.visible_to_players!==false),hexes:tables.combat_hexes||[],objects:tables.combat_battlefield_objects||[],
       actions:tables.combat_actions,log:tables.combat_log,areas:tables.combat_area_effects||[],effects:tables.combatant_effects||[],poses:[],tags:{},changed:[]};
   }
   if(path==='rpc/adventure_player_turn')return server?server.rpc(role,JSON.parse(opt.body)):transport(null,JSON.parse(opt.body));
   if(role!=='gm'&&opt.method&&opt.method!=='GET'&&!path.startsWith('rpc/read_'))throw Error('player write '+path);
   return db(path,opt);
 });
 function transport(_, {operation:op,args}){
   if(op==='state')return {version:String(rev),board:String(rev),round:tables.combat_instances[0].round_number,active:tables.combat_instances[0].active_actor_id,owned:role==='player'?[a,b]:[c],summons:[b],ticket:mail.ticket,result:mail.result,busy:['queued','running'].includes(mail.result)};
   if(op==='watch')return {ticket:mail.result==='queued'?mail.ticket:null};
   if(op==='send'){assert.equal(role,'player');console.log('SEND',args.command.kind);mail={...args,ticket:id(++num),result:'queued',start:rev};setTimeout(()=>gm.evaluate(()=>aleaPlayerTurns.refresh()),1);return {ticket:mail.ticket};}
   if(op==='claim'){mail.result='running';return {...mail,visible:[a,b,c],owned:[a,b]};}
   if(op==='finish'){mail.result=args.ok&&rev>mail.start?'done':'failed';console.log('ACK',mail.result);return {};}
 }
 await p.evaluate(async ({f,role,spell,air})=>{
   const reveal=()=>{document.querySelector('#loginScreen').classList.add('hidden');document.querySelector('main').classList.remove('hidden');};
   reveal();
   new MutationObserver(()=>{if(document.querySelector('main').classList.contains('hidden'))reveal();}).observe(document.querySelector('main'),{attributes:true,attributeFilter:['class']});
   supabaseSession={user:{id:f}};centralCampaignId=f;centralCampaignRole=role==='gm'?'gm':'player';chars=air?[{id:'lyra',_dbId:'00000000-0000-4000-8000-000000000002',name:'Lyra Gråväv',heroClassProfile:'lyra'}]:[];ruleSpells=[spell];
   window.dbJson=window.mockDB;window.activeUser=()=>({id:f,admin:role==='gm'});
   window.combatUndoBeforeActorAction=undefined;window.combatUndoAfterTurnAdvanced=undefined;
   window.combatExpertRoll=async(label,fv,d)=>d.kind==='magic'?{success:true,outcome:'success',roll:5}:{success:false,outcome:'fail',roll:18};
   window.combatAwardSpellErf=async()=>null;
   if(air)await window.aleaCombatPaperDollMap.load();
   await window.aleaEnterEmbeddedEncounter();
 },{f,role,spell,air});
 console.log(role,await p.locator('[data-turn-status]').allTextContents());
 return p;
}
if(server){await server.run(page);assert.deepEqual(errors,[]);return;}
gm=await page('gm');const p=await page('player');
if(air){await airTest.run({gm,p,page,done,advance:()=>rev++});assert.deepEqual(errors,[]);return;}
const o=await page('other');
assert.equal(await o.locator('.combat-row-end').isDisabled(),true);
assert.equal(await p.locator('.combat-row-end').isEnabled(),true);
const click=selector=>p.locator(selector).first().click({timeout:4000});
async function done(kind){
 await p.waitForFunction(()=>document.querySelector('[data-turn-status]')?.textContent?.startsWith('Din tur'),null,{timeout:8500}).catch(async e=>{console.log(await p.locator('[data-turn-status]').allTextContents(),mail);throw e;});
 assert.equal(mail.command.kind,kind);assert.equal(mail.result,'done');
}
await click('.combat-row-move');await p.evaluate(()=>combatSetMovementPreview(4,3));await click('.combat-row-move');await done('move');assert.equal(tables.combatants[0].q,4);
await click('.combat-row-attack');await done('select');assert.equal(tables.combat_actions[0].action_type,'attack');
await click('.combat-row-magic');await done('select');
await p.evaluate(()=>selectCombatPreparedSpell(combatActiveActor().id,combatSpellKey(combatSpellOptions(combatActiveActor())[0])));await done('spell');
await click('.combat-confirm-magic');await done('prepare');
await click('.combat-cancel-spell');await click('#appConfirmOk');await done('cancelSpell');
await click('.combat-row-action');await p.locator('#turnOtherNote').fill('Öppnar dörren',{timeout:3000});await click('[onclick^="aleaPlayerTurns.other"]');await done('select');
assert.equal(tables.combat_actions.at(-1).result.description,'Öppnar dörren');
await click('.combat-row-end');await done('end');assert.equal(tables.combat_instances[0].active_actor_id,b);
await click('.combat-row-attack');await done('select');
await p.evaluate(target=>selectCombatTarget(target),c);
await click('.combat-confirm-attack');await done('attack');
assert.equal(tables.combat_actions.at(-1).status,'resolved');
await click('.combat-row-end');await p.waitForFunction(()=>document.querySelector('.combat-row-end')?.disabled&&combatActiveActor()?.name_snapshot==='Fienden');assert.equal(tables.combat_instances[0].active_actor_id,c);assert.equal(await p.locator('.combat-row-end').isDisabled(),true);
// Advance the fixture to another caster turn and complete a successful summon.
tables.combat_instances[0].active_actor_id=a;tables.combat_instances[0].round_number=2;rev++;
await p.evaluate(()=>aleaPlayerTurns.refresh());
await click('.combat-row-magic');await done('select');
await p.evaluate(()=>selectCombatPreparedSpell(combatActiveActor().id,combatSpellKey(combatSpellOptions(combatActiveActor())[0])));await done('spell');
if(process.argv.includes('--grades')){
 await click('.spell-split');
 await click('[data-stat="duration_eg"] button:last-child');
 assert.match(await p.locator('.spell-allocation output').textContent(),/Totalt 2 EG · CL 10 · 2 PSY/);
 await click('.spell-allocation footer button:last-child');
 await done('grade');
 assert.equal(tables.combat_actions.at(-1).source_data.duration_eg,1);
}
await click('.combat-confirm-magic');await done('prepare');
await click('.combat-confirm-magic');await done('cast');
assert.equal(tables.combatants.length,4);
const fresh=tables.combatants.at(-1);
assert.equal(fresh.state.summon_first_round,2);
assert.equal(fresh.state.summon_last_round,process.argv.includes('--grades')?25:13);
if(process.argv.includes('--grades'))assert.equal(tables.combat_actions.at(-1).result.psy_cost,2);
assert.equal(fresh.source_type,'npc');assert.equal(fresh.state.summoner_id,a);assert.equal(fresh.current_kp,10);assert.notEqual(fresh.id,b);
assert.deepEqual(errors,[]);
console.log('PASS');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
