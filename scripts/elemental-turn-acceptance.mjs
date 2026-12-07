// Browser acceptance of the mounted adventure combat view, using an in-memory
// authenticated transport contract. Server authorization has separate SQL tests.
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {chromium} from 'playwright';
const origin=process.argv[2];
assert.equal(new URL(origin).hostname,'127.0.0.1');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const owner=uid(),other=uid(),gm=uid(),session=uid(),campaign=uid();
const map={id:uid(),name:'Bystrid',width:1160,height:840,image_url:''};
const fight={id:uid(),name:'Bystrid',campaign_id:campaign,map_id:map.id,session_id:session,
 status:'active',round_number:4,phase:'movement',settings:{origin:'adventure',position_scope:'battle',rows:18}};
const base={combat_id:fight.id,campaign_id:campaign,status:'active',visible_to_players:true,current_kp:10,max_kp:10,
 movement_max:8,movement_remaining:8,r:2};
const caster={...base,id:uid(),source_id:uid(),source_instance_key:uid(),source_type:'character',q:1,name_snapshot:'Lyra',side:'heroes',controller_user_id:owner,state:{initiative_rank:2}};
const summon={...base,id:uid(),source_id:uid(),source_instance_key:'summon:'+uid(),source_type:'npc',q:4,name_snapshot:'Eldsalamander',side:'heroes',controller_user_id:owner,state:{
 initiative_rank:1,summoner_id:caster.id,summon_controller:'summoner',summon_template_key:'eldsalamander_frammanad',
 attack_profile:{weapons:[{name:'Bett',equipId:'bite',fv:12,weapon_length:1}]}
}};
const enemy={...base,id:uid(),source_id:uid(),source_instance_key:uid(),source_type:'monster',q:6,name_snapshot:'Skelettvakt',side:'enemies',state:{initiative_rank:3}};
const actors=[summon,caster,enemy];
const moves=[],logs=[],actions=[],requests=[];
fight.active_actor_id=summon.id;fight.initiative={order:actors.map(a=>a.id)};
function transport(user,key,options={}){
 const cmd=JSON.parse(options.body??'null');const manage=user===gm;
 if(key==='rpc/read_owned_elemental_actors')return user===owner?[summon]:[];
 if(key==='rpc/request_elemental_turn'){
  assert.equal(user,owner);assert.equal(cmd.p_actor,summon.id);assert.equal(cmd.p_round,fight.round_number);
  const x={id:cmd.p_id,actor_id:cmd.p_actor,round_number:cmd.p_round,q:cmd.p_q,r:cmd.p_r,remaining:cmd.p_remaining,command:cmd.p_command,status:'pending'};
  requests.push(x);return {id:x.id,status:x.status};
 }
 if(key==='rpc/read_elemental_turn')return requests.find(x=>x.id===cmd.p_id)?.status??null;
 if(key==='rpc/claim_elemental_turn'){
  assert.equal(manage,true);const x=requests.find(x=>x.status==='pending');
  if(!x)return null;x.status='claimed';return x;
 }
 if(key==='rpc/finish_elemental_turn'){
  assert.equal(manage,true);requests.find(x=>x.id===cmd.p_id).status=cmd.p_status;return true;
 }
 if(key==='rpc/move_adventure_combatant'){
  assert.equal(manage,true);assert.equal(cmd.p_combatant_id,summon.id);
  const last=cmd.p_path.at(-1);moves.push(last);Object.assign(summon,last,{movement_remaining:summon.movement_remaining-cmd.p_path.length});return summon;
 }
 if(key.startsWith('combat_instances?')){
  if(options.method==='PATCH'){assert.equal(manage,true);Object.assign(fight,cmd);}
  return [{...fight,rows:18}];
 }
 if(key.startsWith('combatants?'))return manage?actors:[caster,enemy];
 if(key.startsWith('combat_actions?')||key==='combat_actions'){
  if(options.method==='POST'){assert.equal(manage,true);actions.push({...cmd,id:uid()});}
  if(options.method==='PATCH'){assert.equal(manage,true);const id=new URLSearchParams(key.split('?')[1]).get('id').slice(3);
   Object.assign(actions.find(x=>x.id===id),cmd);}
  return actions;
 }
 if(key==='combat_log'||key.startsWith('combat_log?')){
  if(options.method==='POST'){assert.equal(manage,true);logs.push(cmd);}
  return logs;
 }
 return [];
}
async function mount(user){
 const ctx=await browser.newContext({viewport:{width:1366,height:850}});
 await ctx.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname.includes('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
  return url.origin===origin?route.continue():route.abort();
 });
 await ctx.exposeFunction('fixtureTransport',(key,options)=>transport(user,key,options));
 const page=await ctx.newPage();page.setDefaultTimeout(18000);
 page.on('dialog',d=>{console.error('Dialog',user===gm?'SL':'player',d.message());return d.dismiss()});
 await page.goto(origin);await page.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
 await page.evaluate(({fight,map,visible,userIsGm})=>{
  const iframe=document.createElement('iframe');iframe.id='fixture';
  iframe.style='position:fixed;inset:0;width:100vw;height:100vh;background:#15110c;z-index:9999';
  window.aleaAdventureEncounterContext=child=>child===iframe.contentWindow?{
   id:fight.id,gm:userIsGm,map,active:true,presented:true,
   scope:'campaign_id=eq.'+fight.campaign_id+'&session_id=eq.'+fight.session_id+'&map_id=eq.'+map.id,
   visibleFigures:()=>visible,refresh:async()=>{},height:()=>{}
  }:null;
  document.body.append(iframe);iframe.src='?view=adventure-encounter';
 },{fight,map,visible:[caster.source_instance_key,enemy.source_instance_key],userIsGm:user===gm});
 await page.waitForFunction(()=>document.querySelector('#fixture')?.contentWindow?.aleaEnterEmbeddedEncounter);
 const frame=page.frames().find(f=>f.url().endsWith('?view=adventure-encounter'));
 await frame.locator('#loginScreen').waitFor({state:'visible'});
 await frame.evaluate(async({fight,user,userIsGm})=>{
  centralCampaignId=fight.campaign_id;centralCampaignRole=userIsGm?'gm':'player';
  window.activeUser=()=>({id:user,admin:false});
  document.querySelector('#loginScreen').classList.add('hidden');
  document.querySelector('main').classList.remove('hidden');
  document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));
  window.dbJson=window.fixtureTransport;
  window.combatExpertRoll=async()=>({roll:18,outcome:'failure',success:false});
  await window.aleaEnterEmbeddedEncounter();
 },{fight,user,userIsGm:user===gm});
 await frame.locator('.combat-map-svg').waitFor({state:'visible'});
 return frame;
}
try{
 const sl=await mount(gm),mine=await mount(owner),otherPlayer=await mount(other);
 assert.equal(await mine.locator('[data-elemental-player]').count(),1);
 assert.equal(await otherPlayer.locator('[data-elemental-player]').count(),0);
 assert.equal(await otherPlayer.locator('[data-token-id="'+summon.id+'"]').count(),0);
 await sl.getByRole('button',{name:'Tillåt spelarstyrning'}).click();
 await mine.locator('.combat-turn-actions').getByRole('button',{name:'Planera förflyttning'}).click();
 await mine.locator('.combat-movement-hit[data-q="5"][data-r="2"]').click({force:true});
 await mine.locator('.combat-turn-actions').getByRole('button',{name:'Lås förflyttning'}).click();
 await mine.getByText('Draget sparat.',{exact:true}).waitFor();
 assert.deepEqual(moves,[{q:5,r:2}]);assert.equal(summon.q,5);
 await mine.getByRole('button',{name:'Slå attack',exact:true}).click();
 await mine.waitForFunction(()=>combatActions.some(row=>row.action_type==='attack'&&row.status==='resolved'));
 assert.equal(actions.find(x=>x.action_type==='attack').result.roll,18);
 await mine.locator('.combat-turn-actions').getByRole('button',{name:'Avsluta drag'}).click();
 await mine.waitForFunction(id=>activeCombat?.active_actor_id===id,caster.id);
 assert.deepEqual(requests.map(x=>[x.command.kind,x.status]),[['move','done'],['attack','done'],['end','done']]);
 assert.equal(logs.filter(x=>x.event_type==='attack').length,1);
 assert.equal(logs.filter(x=>x.event_type==='turn_end').length,1);
 console.log('Mounted encounter: owner moved, attacked and ended turn; SL used native flow; other player had no controls.');
}finally{await browser.close()}
