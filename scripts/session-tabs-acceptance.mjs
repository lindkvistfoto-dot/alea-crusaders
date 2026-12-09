// Exercise the built application using ordinary forms and navigation. No remote transport.
import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
import {randomUUID} from 'node:crypto';

const origin=process.argv[2]||'http://127.0.0.1:4793';
assert.equal(new URL(origin).hostname,'127.0.0.1');
const scenarios=process.argv.slice(3);
const people={
 A:{id:'00000000-0000-4000-8000-000000000001',email:'a@example.invalid',display_name:'Prov A'},
 B:{id:'00000000-0000-4000-8000-000000000002',email:'b@example.invalid',display_name:'Prov B'}
};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
 args:['--no-sandbox','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
async function within(promise,label){
 let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),15000)})])}
 finally{clearTimeout(timer)}
}
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};
async function exercise(scenario){
 const mobile=process.env.ALEA_TEST_ANDROID==='1'?devices['Pixel 7']:{};
 const context=await browser.newContext({...mobile,serviceWorkers:'block'});
 let otherDevice;
 if(scenario==='rotation-indexeddb'||scenario.startsWith('lock-'))await context.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
 const main=await context.newPage(),old=await context.newPage();
 for(const page of [main,old])page.setDefaultTimeout(15000);
 const received=deferred(),release=deferred(),delivered=deferred();
 const bearer=new Map(),refresh=new Map(),sessions=new Set(),logouts=[];
 const now=Date.now(),expiredOn=new Set();
 let oldRequests=0,hold=false,refreshError=0,profileError=0,serial=0;
 const loggedOut=deferred(),logoutComplete=deferred();
 function issue(user,base,kind,sessionId=randomUUID()){
  const n=++serial,exp=Math.floor(now/1000)+(kind==='login'?3600:28800);
  const access='local.'+Buffer.from(JSON.stringify({iss:base+'/auth/v1',exp,sub:user.id,session_id:scenario==='legacy-logout'?undefined:sessionId,sequence:n})).toString('base64url')+'.fixture';
  const session={access_token:access,refresh_token:'local-'+n,expires_at:exp,user:{id:user.id,email:user.email}};
  const identity={user,sessionId};
  if(kind==='login')sessions.add(sessionId);
  bearer.set(access,identity);refresh.set(session.refresh_token,identity);
  return session;
 }
 const transport=async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin)return route.continue();
  const reply=(status,json)=>route.fulfill({status,json,headers:{'Access-Control-Allow-Origin':'*'}});
  if(url.pathname.endsWith('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
  if(url.pathname==='/auth/v1/token'){
   const body=req.postDataJSON();
   if(url.searchParams.get('grant_type')==='password'){
    const user=Object.values(people).find(p=>p.email===body.email);
    assert.ok(user);return reply(200,issue(user,url.origin,'login'));
   }
   const identity=refresh.get(body.refresh_token);
   if(!identity||!sessions.has(identity.sessionId))return reply(400,{error_code:'session_not_found'});
   const {user,sessionId}=identity;
   if(hold&&req.frame().page()===old){
    oldRequests++;received.resolve();
    const result=await release.promise;
    await reply(result===200?200:400,result===200?issue(user,url.origin,'late',sessionId):{error_code:'refresh_token_not_found'});
    delivered.resolve();return;
   }
   return refreshError?reply(refreshError,refreshError===400?{error_code:'refresh_token_not_found'}:{}):reply(200,issue(user,url.origin,'rotation',sessionId));
  }
  if(url.pathname==='/auth/v1/logout'){
   const token=req.headers().authorization?.slice(7),identity=bearer.get(token);assert.ok(identity);
   const scope=url.searchParams.get('scope')||'global';
   logouts.push({token,scope});loggedOut.resolve();
   if(scenario==='same-account')await release.promise;
   if(scope==='local')sessions.delete(identity.sessionId);
   else for(const session of bearer.values()){
    if(session.user.id===identity.user.id)sessions.delete(session.sessionId);
   }
   await reply(200,{});logoutComplete.resolve();return;
  }
  if(url.pathname==='/rest/v1/profiles'){
   if(expiredOn.delete(req.frame().page()))return reply(401,{});
   if(profileError)return reply(profileError,{});
   const user=bearer.get(req.headers().authorization?.slice(7))?.user;
   return reply(200,user?[{...user,is_admin:scenario==='olympia-bridge'}]:[]);
  }
  if(url.pathname.startsWith('/rest/v1/'))return reply(200,[]);
  return route.abort();
 };
 await context.route('**/*',transport);
 const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem(ALEA_SUPABASE_CONFIG.sessionKey)||'null'));
 async function signIn(page,user){
  await page.locator('#loginEmail').fill(user.email);
  await page.locator('#loginPassword').fill('local-fixture');
  await page.locator('#loginForm [type=submit]').click();
  await page.waitForFunction(name=>!document.querySelector('main').classList.contains('hidden')&&document.querySelector('#sessionUser').textContent===name,user.display_name);
 }
 function reload(page){return page.reload({waitUntil:'domcontentloaded'})}
 try{
  await main.goto(origin);await signIn(main,people.A);
  const first=await stored(main);
  assert.equal(await main.evaluate(()=>ALEA_SUPABASE_CONFIG.sessionKey),'alea_supabase_session_dev');
  if(scenario==='legacy-storage'){
   await main.evaluate(()=>{
    const key=ALEA_SUPABASE_CONFIG.sessionKey;
    const legacy=JSON.parse(localStorage.getItem(key));
    delete legacy.user;delete legacy.aleaLoginId;
    localStorage.setItem('alea_supabase_session',JSON.stringify(legacy));
    localStorage.removeItem(key);
   });
   await reload(main);
   await main.waitForFunction(id=>centralReady&&supabaseProfile?.id===id,people.A.id);
   const restored=await stored(main);
   assert.notEqual(restored.refresh_token,first.refresh_token);
   assert.equal(restored.user.id,people.A.id);
   assert.ok(restored.aleaLoginId);
   assert.equal(await main.evaluate(()=>localStorage.getItem('alea_supabase_session')),null);
   const foreign=JSON.stringify({access_token:'local.'+Buffer.from(JSON.stringify({iss:'https://other.example.invalid/auth/v1'})).toString('base64url')+'.fixture'});
   await main.evaluate(value=>localStorage.setItem('alea_supabase_session',value),foreign);
   await main.locator('#playerLogoutBtn').click();
   await within(logoutComplete.promise,'Missing local logout after legacy restore');
   assert.deepEqual(logouts,[{token:restored.access_token,scope:'local'}]);
   await reload(main);
   await main.locator('#loginForm').waitFor({state:'visible'});
   assert.equal(await stored(main),null);
   assert.equal(await main.evaluate(()=>localStorage.getItem('alea_supabase_session')),foreign);
  }else if(scenario==='olympia-bridge'){
   await main.locator('#adminNavBtn').click();
   await main.locator('button[data-dev-only-tool="olympia"]').click();
   const frame=await (await main.locator('.admin-olympia-frame').elementHandle()).contentFrame();
   await frame.waitForFunction(()=>!!window.aleaOlympiaSessionClient);
   const bridged=await frame.evaluate(()=>window.aleaOlympiaSessionClient.getSession());
   assert.deepEqual(bridged,{access_token:first.access_token});
  }else if(scenario==='same-account'){
   otherDevice=await browser.newContext({serviceWorkers:'block'});
   await otherDevice.route('**/*',transport);
   const separate=await otherDevice.newPage();
   await separate.goto(origin);await signIn(separate,people.A);
   const independentlySaved=await stored(separate);
   await main.locator('#playerLogoutBtn').click();
   await within(loggedOut.promise,'Missing captured logout');
   await signIn(main,people.A);
   const next=await stored(main);
   const firstId=bearer.get(first.access_token).sessionId,nextId=bearer.get(next.access_token).sessionId;
   const independentId=bearer.get(independentlySaved.access_token).sessionId;
   assert.equal(new Set([firstId,nextId,independentId]).size,3);
   release.resolve();await within(logoutComplete.promise,'Missing delayed logout completion');
   assert.deepEqual(logouts,[{token:first.access_token,scope:'local'}]);
   assert.deepEqual(sessions,new Set([nextId,independentId]));
   for(const [page,id] of [[main,nextId],[separate,independentId]]){
    expiredOn.add(page);await reload(page);
    await page.waitForFunction(()=>!!supabaseProfile&&!document.querySelector('main').classList.contains('hidden'));
    assert.equal(bearer.get((await stored(page)).access_token).sessionId,id);
   }
  }else if(scenario==='open-tabs'||scenario==='legacy-logout'){
   await old.goto(origin);await old.waitForFunction(()=>!!supabaseProfile);
   assert.deepEqual(await stored(old),first);
   await old.locator('#playerLogoutBtn').click();
   for(const page of [old,main]){
    await page.waitForFunction(()=>typeof supabaseSession!=='undefined'&&!supabaseProfile&&!supabaseSession&&document.querySelector('#loginScreen')?.classList.contains('hidden')===false);
    assert.equal(await stored(page),null);
   }
   if(scenario==='open-tabs'){
    await within(logoutComplete.promise,'Missing shared-session logout');
    assert.deepEqual(logouts,[{token:first.access_token,scope:'local'}]);assert.equal(sessions.size,0);
   }else assert.deepEqual(logouts,[]);
  }else if(scenario.startsWith('lock-')){
   await main.evaluate(fault=>{
    const real=IDBFactory.prototype.open,transaction=IDBDatabase.prototype.transaction;
    window.repairLock=()=>{IDBFactory.prototype.open=real;IDBDatabase.prototype.transaction=transaction};
    if(fault==='lock-transaction'){
     IDBDatabase.prototype.transaction=function(){throw new DOMException('Unavailable','InvalidStateError')};
    }else{
     IDBFactory.prototype.open=function(...args){
      const held={};
      if(fault==='lock-blocked')setTimeout(()=>held.onblocked(),0);
      window.deliverLateOpen=()=>new Promise(resolve=>{
       const actual=real.apply(this,args);
       actual.onsuccess=()=>{held.result=actual.result;held.onsuccess();resolve()};
      });
      return held;
     };
    }
   },scenario);
   await main.locator('#playerLogoutBtn').click();
   await main.waitForFunction(()=>document.querySelector('#saveToast').textContent.includes('Kunde inte logga ut'));
   assert.deepEqual(await stored(main),first);assert.deepEqual(logouts,[]);
   assert.ok(await main.locator('#playerLogoutBtn').isEnabled());
   await main.evaluate(()=>window.repairLock());
   await main.locator('#playerLogoutBtn').click();await within(logoutComplete.promise,'Retry logout failed');
   await signIn(main,people.A);const next=await stored(main);
   await main.evaluate(()=>window.deliverLateOpen?.());
   assert.deepEqual(await stored(main),next);
   assert.deepEqual(logouts,[{token:first.access_token,scope:'local'}]);
  }else if(scenario==='outage'||scenario==='rejected'||scenario==='profile-outage'){
   expiredOn.add(main);
   refreshError=scenario==='outage'?504:scenario==='rejected'?400:0;
   profileError=scenario==='profile-outage'?504:0;
   await reload(main);
   if(scenario==='rejected')await main.waitForFunction(()=>!localStorage.getItem(ALEA_SUPABASE_CONFIG.sessionKey));
   else await main.waitForFunction(()=>document.querySelector('#loginError').textContent.includes('Ladda om'));
   await main.locator('#loginForm').waitFor({state:'visible'});
   const saved=await stored(main);
   if(scenario==='rejected'){
    assert.equal(saved,null);await signIn(main,people.B);
   }else{
    assert.equal(saved.user.id,people.A.id);
    if(profileError)assert.notEqual(saved.refresh_token,first.refresh_token);
    else assert.equal(saved.refresh_token,first.refresh_token);
    refreshError=0;profileError=0;await reload(main);
    await main.waitForFunction(()=>document.querySelector('#sessionUser').textContent==='Prov A'&&!document.querySelector('main').classList.contains('hidden'));
   }
  }else{
   expiredOn.add(old);hold=true;
   await old.goto(origin,{waitUntil:'domcontentloaded'});
   await old.waitForFunction(()=>!!supabaseRefreshPromise);
   await within(received.promise,'Missing held refresh');
   assert.equal(oldRequests,1,'The restoring tab must enter its held refresh');

   if(scenario==='logout'||scenario==='switch'){
    await main.locator('#playerLogoutBtn').click();
    await main.waitForFunction(()=>!localStorage.getItem(ALEA_SUPABASE_CONFIG.sessionKey));
    if(scenario==='switch')await signIn(main,people.B);
    await within(loggedOut.promise,'Missing normal logout request');
   }else{
    expiredOn.add(main);await reload(main);
    await main.waitForFunction(id=>supabaseProfile?.id===id&&centralReady,people.A.id);
   }
   const winner=await stored(main);
   if(scenario.startsWith('rotation'))assert.notEqual(winner.refresh_token,first.refresh_token);
   release.resolve(scenario==='rotation-rejected'?400:200);
   await within(delivered.promise,'Old response was not delivered');
   await old.waitForFunction(()=>!supabaseRefreshPromise);
   // Compare the complete stored session after the old JS continuation has settled.
   assert.deepEqual(await stored(main),winner);
   assert.deepEqual(await stored(old),winner);
   assert.equal(oldRequests,1);
   if(scenario==='logout')assert.equal(winner,null);
   else assert.equal(winner.user.id,scenario==='switch'?people.B.id:people.A.id);
   if(scenario.startsWith('rotation')){
    await old.waitForFunction(()=>document.querySelector('#sessionUser').textContent==='Prov A'&&!document.querySelector('main').classList.contains('hidden'));
   }else{
    await old.locator('#loginForm').waitFor({state:'visible'});
    assert.equal(await old.evaluate(()=>supabaseProfile?.id||null),null);
   }
  }
  console.log('PASS',scenario);
 }finally{release.resolve(200);await otherDevice?.close();await context.close()}
}
try{
 for(const s of scenarios.length?scenarios:['legacy-storage','olympia-bridge','same-account','open-tabs','legacy-logout','lock-blocked','lock-timeout','lock-transaction','logout','switch','rotation','rotation-rejected','rotation-indexeddb','outage','profile-outage','rejected'])await exercise(s);
}finally{await browser.close()}
