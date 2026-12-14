// Run against the local LIVE build. Both browsers use the shipped client.
// PostgreSQL permissions and transaction behavior are tested separately.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.argv[2]||'http://127.0.0.1:5187';
assert.equal(new URL(origin).hostname,'127.0.0.1');
const campaign='10000000-0000-4000-8000-000000000001',id='20000000-0000-4000-8000-000000000001';
let live={KP:11,KPmax:11,PSY:13,PSYmax:13,vitalRevision:1},conflicts=0;
const sockets=new Set(),errors=[];
function notify(){
 for(const send of sockets)send();
}
async function open(browser,width){
 const page=await browser.newPage({viewport:{width,height:890}});
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.route('**/*',r=>r.request().url().includes('dice-box.es.min.js')?
  r.fulfill({contentType:'text/javascript',body:'export default class DiceBox {async init(){} show(){} hide(){} clear(){}}'}):
  r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await page.routeWebSocket('**/*',ws=>{
  let v2=false,join=null;
  const reply=m=>ws.send(JSON.stringify(v2?[m.join_ref??join,m.ref,m.topic,m.event,m.payload]:m));
  const send=()=>reply({topic:'realtime:vitals:'+campaign,event:'postgres_changes',ref:null,
   payload:{ids:[9],data:{type:'UPDATE',schema:'public',table:'character_vital_signals',columns:[],
     record:{character_id:id,campaign_id:campaign,revision:live.vitalRevision},old_record:{}}}});
  ws.onClose(()=>sockets.delete(send));
  ws.onMessage(raw=>{
   const frame=JSON.parse(String(raw));
   v2=Array.isArray(frame);
   const m=v2?{join_ref:frame[0],ref:frame[1],topic:frame[2],event:frame[3],payload:frame[4]}:frame;
   if(m.event!=='phx_join'||m.topic!=='realtime:vitals:'+campaign)return;
   assert.equal(m.payload.config.postgres_changes[0].filter,'campaign_id=eq.'+campaign);
   join=m.join_ref;sockets.add(send);
   reply({topic:m.topic,event:'phx_reply',ref:m.ref,join_ref:m.join_ref,
    payload:{status:'ok',response:{postgres_changes:[{...m.payload.config.postgres_changes[0],id:9}]}}});
  });
 });
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.aleaVitals&&typeof renderQuickOnly==='function',null,{timeout:8000});
 await page.exposeFunction('fixtureRead',(path,body)=>{
  if(!path.startsWith('characters?'))return [];
  if(body){
   const data=JSON.parse(body).data;
   if(data.live.vitalRevision!==live.vitalRevision){conflicts++;return {conflict:true};}
   const changed=['KP','PSY','KPmax','PSYmax'].some(k=>data.live[k]!==live[k]);
   live={...data.live,vitalRevision:live.vitalRevision+Number(changed)};
   if(changed)notify();
   return [{id,data:{...data,live}}];
  }
  return [{id,kp:live.KP,kpm:live.KPmax,psy:live.PSY,pm:live.PSYmax,rev:live.vitalRevision}];
 });
 await page.evaluate(({campaign,id,live})=>{
  window.dbJson=async(path,opt={})=>{
   const rows=await window.fixtureRead(path,opt.body);
   if(rows.conflict)throw Error('ALEA_VITAL_CONFLICT');
   return rows;
  };
  supabaseSession={user:{id},access_token:'fixture'};
  centralCampaignId=campaign;centralCampaignRole='player';centralReady=true;
  current={_dbId:id,id,ownerId:id,_persistedOwnerId:id,identity:{namn:'Test'},live};
  chars=[current];centralCharacterSnapshots=new Map([[id,characterSyncFingerprint(current)]]);
  renderQuickOnly();
  const quick=document.getElementById('quick');
  document.body.append(quick);
  quick.style='display:grid;position:fixed;inset:0 auto auto 0;z-index:99999;background:black';
  // A real open combat row and the standard health rendering path.
  activeCombat={id:'fight',campaign_id:campaign,status:'active',round_number:1,settings:{},initiative:{order:[]}};
  combatants=[{id:'actor',source_type:'character',source_id:id,current_kp:11,current_psy:13,max_kp:11,max_psy:13,status:'active'}];
  window.vitalPaints=0;
  window.renderCombat=()=>{window.vitalPaints++};
 },{campaign,id,live});
 return page;
}
async function check(p,kp,psy){
 await p.waitForFunction(([hp,mp])=>current.live.KP===hp&&current.live.PSY===mp&&
  combatants[0].current_kp===hp&&combatants[0].current_psy===mp&&window.vitalPaints>0&&
  document.querySelector('#quick').textContent.includes(hp+' / 11')&&
  document.querySelector('#quick').textContent.includes(mp+' / 13'),[kp,psy],{timeout:5000});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
  const mobile=await open(browser,412),desktop=await open(browser,1366);
  for(let n=0;n<50&&sockets.size<2;n++)await new Promise(r=>setTimeout(r,100));
  assert.equal(sockets.size,2);
  live={...live,KP:6,PSY:12,vitalRevision:2};notify();
  await Promise.all([check(mobile,6,12),check(desktop,6,12)]);
  await mobile.evaluate(async()=>{current.live.KP=7;renderQuickOnly();await syncCharacterToCentral(current)});
  await Promise.all([check(mobile,7,12),check(desktop,7,12)]);
  // Miss a signal and save another field from the stale tab.
  live={...live,KP:3,vitalRevision:4};
  await desktop.evaluate(async()=>{current.lifeGoal='Keep this edit';await syncCharacterToCentral(current)});
  assert.equal(conflicts,1);assert.equal(live.KP,3);
  assert.equal(await desktop.evaluate(()=>JSON.parse(centralCharacterSnapshots.get(current._dbId)).data.lifeGoal),'Keep this edit');
  await desktop.evaluate(()=>{activeCombat.status='completed'});
  live={...live,KP:8,vitalRevision:5};notify();
  await desktop.waitForFunction(()=>current.live.KP===8,null,{timeout:5000});
  assert.equal(await desktop.evaluate(()=>combatants[0].current_kp),3);
  await check(mobile,8,12);
  assert.deepEqual(errors,[]);
  console.log('PASS · Realtime, KP/PSY, sheet save, stale writer, archived fight');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
