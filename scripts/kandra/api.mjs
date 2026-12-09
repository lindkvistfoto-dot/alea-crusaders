import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const c='573a14eb-6ffe-4060-967f-f55354ce0495';
const config=await readFile(new URL('../../legacy/supabase-environment.js',import.meta.url),'utf8');
const [,origin,key]=config.match(/development:\{name:"development",url:"([^"]+)",key:"([^"]+)"/);
assert.equal(origin,'https://wkiuyklzzroavclnsxna.supabase.co');
const secrets=JSON.parse(await readFile(process.env.KANDRA_AUTH_FILE,'utf8'));
const report={campaign:c,started:new Date().toISOString(),identities:{},checks:[]};
const out=process.argv[2];
await mkdir(out,{recursive:true});
function id(name){
 const hex=createHash('md5').update('kandra:v1:'+name).digest('hex');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
async function api(endpoint,token=null,body,expected=[200],headers={}){
 const res=await fetch(origin+endpoint,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(30000),
  headers:{...headers,apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});
 assert.ok(expected.includes(res.status),endpoint.split('?')[0]+' HTTP '+res.status);
 const data=await res.text();return data?JSON.parse(data):null;
}
const sessions={};
try{
 for(const role of ['sl','magiker','tjuv','anka']){
  const start=performance.now();
  const s=await api('/auth/v1/token?grant_type=password',null,{email:'kandra-'+role+'@alea-crusaders.test',password:secrets[role]});
  assert.equal(s.user.id,id('user-'+role)); sessions[role]=s.access_token;
  const rows=await api('/rest/v1/campaigns?select=id',s.access_token);
  const memberships=await api('/rest/v1/campaign_members?user_id=eq.'+s.user.id+'&select=campaign_id',s.access_token);
  assert.ok(rows.some(row=>row.id===c));
  assert.deepEqual(rows.map(row=>row.id).sort(),memberships.map(row=>row.campaign_id).sort());
  const [profile]=await api('/rest/v1/profiles?id=eq.'+s.user.id+'&select=is_admin',s.access_token);
  assert.equal(profile.is_admin,false);
  const [member]=await api('/rest/v1/campaign_members?campaign_id=eq.'+c+'&user_id=eq.'+s.user.id+'&select=role',s.access_token);
  assert.equal(member.role,role==='sl'?'gm':'player');
  report.identities[role]={role:member.role,loginAndScopeMs:Math.round(performance.now()-start)};
 }
 const gm=sessions.sl,player=sessions.magiker;
 const notes='/rest/v1/campaign_location_gm_notes?campaign_id=eq.'+c+'&select=location_id';
 assert.equal((await api(notes,gm)).length,6);assert.deepEqual(await api(notes,player),[]);
 report.checks.push('SL-only information');
 const roster=await api('/rest/v1/characters?campaign_id=eq.'+c+'&select=id,name,owner_id',player);
 assert.equal(roster.length,4);assert.equal(roster.find(x=>x.id===id('char-magiker')).owner_id,id('user-magiker'));
 const [camp]=await api('/rest/v1/campaigns?id=eq.'+c+'&select=created_by',gm);
 assert.equal(roster.find(x=>x.id===id('char-krigare')).owner_id,camp.created_by);
 report.checks.push('owner and player characters');
 for(const peer of [sessions.tjuv,sessions.sl]){
  const history=await api('/rest/v1/messenger_history_view?request_id=eq.'+id('letter-private')+'&select=seq',peer);
  assert.equal(history.length,peer===sessions.tjuv?1:0);
 }
 report.checks.push('private fixture conversation visible only to participants');
 const [mage]=await api('/rest/v1/characters?id=eq.'+id('char-magiker')+'&campaign_id=eq.'+c+'&select=data',player);
 const spellRules=await api('/rest/v1/rule_spells?spell_key=in.(eld,hela)&select=id,spell_key',player);
 assert.equal(spellRules.length,2);
 assert.deepEqual(mage.data.spells.map(spell=>spell.rule_id).sort(),spellRules.map(rule=>rule.id).sort());
 assert.ok(mage.data.weapons.some(w=>w.equipId===mage.data.currentEquipment.rightHand.itemId));
 assert.equal(mage.data.heroClassProfile,'lyra');
 report.checks.push('Mira: spells, equipped weapon and Hero Class profile');
 const objects=await api('/rest/v1/campaign_map_objects?campaign_id=eq.'+c+'&live=eq.false&select=id,map_id,movement_blocking,light_blocking',gm);
 const door=objects.find(row=>row.id===id('object-Enkel trädörr'));
 assert.equal(door?.map_id,id('map-vardshus'));
 assert.equal(door.movement_blocking,true);
 assert.equal(door.light_blocking,true);
 assert.ok(objects.some(row=>row.id===id('object-Lykta') && row.map_id===id('map-krypta')));
 const [academy]=await api('/rest/v1/campaign_map_academy?campaign_id=eq.'+c+'&map_id=eq.'+id('map-gata')+'&select=configuration',gm);
 assert.ok(academy.configuration.lights.some(light=>light.type==='fackla' && light.on));
 report.checks.push('door collision, lantern object and burning street torch');
 const encounterHeaders={'x-client-info':'alea-adventure-combat'};
 const [fight]=await api('/rest/v1/combat_instances?campaign_id=eq.'+c+'&map_id=eq.'+id('map-krypta')+'&status=eq.active&select=id,initiative',gm,null,[200],encounterHeaders);
 assert.ok(fight,'Expected a prepared active encounter in Katakomberna');
 assert.deepEqual(fight.initiative.order,[id('crypt-actor-vakt'),id('crypt-actor-skytt')]);
 const actors=await api('/rest/v1/combatants?campaign_id=eq.'+c+'&combat_id=eq.'+fight.id+'&select=id,state',gm,null,[200],encounterHeaders);
 for (const key of ['crypt-actor-vakt','crypt-actor-skytt']) {
  const actor=actors.find(row=>row.id===id(key));
  assert.equal(actor.state.initiative_total,actor.state.smi+actor.state.initiative_roll);
 }
 report.checks.push('prepared encounter: both opponents and initiative order');
 const awards=await api('/rest/v1/honor_grants?character_id=eq.'+id('char-krigare')+'&select=honor_id,earned_gold_stars',gm);
 for (const key of ['badge','brons','silver','guld','medalj']) assert.ok(awards.some(row=>row.honor_id===id('honor-'+key)));
 const badge=await api('/rest/v1/honor_grants?honor_id=eq.'+id('honor-badge')+'&select=earned_gold_stars',gm);
 assert.deepEqual(badge.map(row=>row.earned_gold_stars).sort(),[1,2,3]);
 report.checks.push('badge stars 1–3, bronze/silver/gold awards and medal');
 const rpc='/rest/v1/rpc/read_arcane_gallery_image';
 assert.equal(await api(rpc,player,{p_campaign:c,p_source:'library',p_picture:id('link-brev')}),null);
 assert.equal((await api(rpc,player,{p_campaign:c,p_source:'library',p_picture:id('link-bud')})).id,id('link-bud'));
 report.checks.push('shared and private gallery');
 await api('/rest/v1/rpc/kandra_set_perspective',player,{p_campaign:c,p_role:'gm'},[403]);
 await api('/rest/v1/rpc/kandra_set_perspective',null,{p_campaign:c,p_role:'gm'},[401,403]);
 report.checks.push('player and anonymous perspective changes denied');
 const positions=await api('/rest/v1/adventure_map_figures?map_id=eq.'+id('map-gata')+'&session_id=eq.'+id('session-active')+'&select=id,q,r&order=id',gm);
 assert.equal(positions.length,6);
 report.startHash=createHash('sha256').update(JSON.stringify({positions,initiative:fight.initiative.order,
   weapon:mage.data.currentEquipment.rightHand.itemId,spells:spellRules.map(r=>r.id).sort(),door:door.id,
   stars:badge.map(r=>r.earned_gold_stars).sort(),roster:roster.map(r=>r.id).sort()})).digest('hex');
 report.ok=true;
}catch(e){report.ok=false;report.failure=e.message;process.exitCode=1;}
finally{
 for(const token of Object.values(sessions))await fetch(origin+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token}}).catch(()=>{});
 await writeFile(join(out,'api.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
