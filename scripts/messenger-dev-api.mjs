// Run with a fresh, disposable DEV fixture. The file is local and contains four synthetic logins.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const fixture=JSON.parse(await readFile(process.argv[2],'utf8'));
const {campaign,users,award,grant,char}=fixture;
assert.equal(users.length,4);
assert.ok(users.every(u=>/^arcane-qa-[a-f0-9]+@example\.invalid$/.test(u.email)));
const config=await readFile(new URL('../legacy/supabase-environment.js',import.meta.url),'utf8');
const [,origin,key]=config.match(/development:\{name:"development",url:"([^"]+)",key:"([^"]+)"/);
assert.equal(origin,'https://wkiuyklzzroavclnsxna.supabase.co');
async function api(path,token,data,{method,expected=[200,201,204]}={}) {
  const res=await fetch(origin+path,{
    method:method || (data?'POST':'GET'),
    headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:data?JSON.stringify(data):undefined
  });
  assert.ok(expected.includes(res.status),path.split('?')[0]+' returned '+res.status);
  const text=await res.text();
  return text?JSON.parse(text):null;
}
async function login(u){
  const session=await api('/auth/v1/token?grant_type=password',null,{email:u.email,password:u.password});
  assert.equal(session.user.id,u.id);
  return session.access_token;
}
const tokens=await Promise.all(users.map(login));
const [a,b,gm]=users.map(u=>u.id);
const roster=await api('/rest/v1/campaign_members?select=user_id&campaign_id=eq.'+campaign,tokens[2]);
assert.deepEqual(roster.map(m=>m.user_id).sort(),[a,b,gm].sort());
const rpc=(i,name,args)=>api('/rest/v1/rpc/messenger_'+name,tokens[i],{c:campaign,...args});
const send=(i,peer,body_text,request=randomUUID())=>rpc(i,'send',{peer,body_text,request});
const rows=(i,filter)=>api('/rest/v1/messenger_history_view?'+filter,tokens[i]);
const ack=(i,n,seen)=>rpc(i,'ack',{ids:[n],seen});
const request=randomUUID();
const attempts=await Promise.all(Array.from({length:4},()=>send(0,b,'Vi möts vid porten.',request)));
assert.equal(new Set(attempts).size,1);
const n=attempts[0],history=i=>rows(i,'seq=eq.'+n);
assert.equal((await history(0))[0].delivered,0);
for(const i of [2,3])assert.deepEqual(await history(i),[]);
await ack(2,n,true);
assert.equal((await history(0))[0].seen,0);
assert.ok((await rpc(1,'incoming',{})).some(m=>m.seq===n));
await ack(1,n,false);
assert.equal((await history(0))[0].delivered,1);
assert.equal((await history(0))[0].seen,0);
await ack(1,n,true);
assert.equal((await history(0))[0].seen,1);
const group=await send(2,null,'Samling vid Silverporten.');
await ack(0,group,true);
const [letter]=await rows(2,'seq=eq.'+group);
assert.equal(letter.recipients,2);assert.equal(letter.seen,1);
assert.deepEqual(await rows(3,'seq=eq.'+group),[]);
await api('/rest/v1/messenger_messages',tokens[0],{thread_id:letter.thread_id,sender_id:gm,body:'Test'},{expected:[403]});
await api('/rest/v1/messenger_receipts?msg=eq.'+n,tokens[1],{recipient:a},{method:'PATCH',expected:[403]});
await api('/rest/v1/rpc/messenger_notify',tokens[0],{c:campaign},{expected:[404]});
await api('/rest/v1/rpc/messenger_send',tokens[3],{c:campaign,peer:a,body_text:'Test',request:randomUUID()},{expected:[403]});
await api('/rest/v1/honor_grants',tokens[2],{id:grant,honor_id:award,character_id:char,granted_by:gm});
const [reward]=await rows(1,'event_ref=eq.'+grant);
assert.equal(reward.destination,'trophy-room');
assert.deepEqual(await rows(2,'event_ref=eq.'+grant),[]);
await ack(1,reward.seq,true);
assert.equal((await rows(1,'event_ref=eq.'+grant))[0].seen,1);
const again=await login(users[1]);
assert.equal((await api('/rest/v1/messenger_history_view?seq=eq.'+n,again)).length,1);
console.log('PASS · DM, concurrent retry, audience isolation, individual receipts, fresh login and actual award grant');
