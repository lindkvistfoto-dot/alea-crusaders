// Exercise the built application using ordinary forms and navigation. No remote transport.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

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
 const context=await browser.newContext({serviceWorkers:'block'});
 if(scenario==='rotation-indexeddb')await context.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
 const main=await context.newPage(),old=await context.newPage();
 for(const page of [main,old])page.setDefaultTimeout(15000);
 const received=deferred(),release=deferred(),delivered=deferred();
 const bearer=new Map(),refresh=new Map();
 const now=Date.now(),expiredOn=new Set();
 let oldRequests=0,hold=false,refreshError=0,profileError=0,serial=0;
 const loggedOut=deferred();
 function issue(user,base,kind){
  const n=++serial,exp=Math.floor(now/1000)+(kind==='login'?3600:28800);
  const access='local.'+Buffer.from(JSON.stringify({iss:base+'/auth/v1',exp,sub:user.id,sequence:n})).toString('base64url')+'.fixture';
  const session={access_token:access,refresh_token:'local-'+n,expires_at:exp,user:{id:user.id,email:user.email}};
  bearer.set(access,user);refresh.set(session.refresh_token,user);
  return session;
 }
 await context.route('**/*',async route=>{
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
   const user=refresh.get(body.refresh_token);assert.ok(user);
   if(hold&&req.frame().page()===old){
    oldRequests++;received.resolve();
    const result=await release.promise;
    await reply(result===200?200:400,result===200?issue(user,url.origin,'late'):{error_code:'refresh_token_not_found'});
    delivered.resolve();return;
   }
   return refreshError?reply(refreshError,refreshError===400?{error_code:'refresh_token_not_found'}:{}):reply(200,issue(user,url.origin,'rotation'));
  }
  if(url.pathname==='/auth/v1/logout'){loggedOut.resolve();return reply(200,{})}
  if(url.pathname==='/rest/v1/profiles'){
   if(expiredOn.delete(req.frame().page()))return reply(401,{});
   if(profileError)return reply(profileError,{});
   const user=bearer.get(req.headers().authorization?.slice(7));
   return reply(200,user?[{...user,is_admin:false}]:[]);
  }
  if(url.pathname.startsWith('/rest/v1/'))return reply(200,[]);
  return route.abort();
 });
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
  if(scenario==='outage'||scenario==='rejected'||scenario==='profile-outage'){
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
 }finally{release.resolve(200);await context.close()}
}
try{
 for(const s of scenarios.length?scenarios:['logout','switch','rotation','rotation-rejected','rotation-indexeddb','outage','profile-outage','rejected'])await exercise(s);
}finally{await browser.close()}
