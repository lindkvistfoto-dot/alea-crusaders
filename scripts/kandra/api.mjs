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
async function api(endpoint,token=null,body,expected=[200]){
 const res=await fetch(origin+endpoint,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(30000),
  headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});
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
  assert.deepEqual(rows,[{id:c}]);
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
 const rpc='/rest/v1/rpc/read_arcane_gallery_image';
 assert.equal(await api(rpc,player,{p_campaign:c,p_source:'library',p_picture:id('link-brev')}),null);
 assert.equal((await api(rpc,player,{p_campaign:c,p_source:'library',p_picture:id('link-bud')})).id,id('link-bud'));
 report.checks.push('shared and private gallery');
 await api('/rest/v1/rpc/kandra_set_perspective',player,{p_campaign:c,p_role:'gm'},[403]);
 await api('/rest/v1/rpc/kandra_set_perspective',null,{p_campaign:c,p_role:'gm'},[401,403]);
 report.checks.push('player and anonymous perspective changes denied');
 report.ok=true;
}catch(e){report.ok=false;report.failure=e.message;process.exitCode=1;}
finally{
 for(const token of Object.values(sessions))await fetch(origin+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token}}).catch(()=>{});
 await writeFile(join(out,'api.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
