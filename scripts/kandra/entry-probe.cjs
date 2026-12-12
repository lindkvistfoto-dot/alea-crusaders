// Operator-only. Trusted local DEV build. Use the existing isolated latency
// fixture, never an actual campaign for writes. The extra browser only visits
// maps as a player. Keep credentials and session objects out of the report.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const origin='http://127.0.0.1:4175', app='http://127.0.0.1:4173';
const backend='https://wkiuyklzzroavclnsxna.supabase.co';
const campaign='573a14eb-6ffe-4060-967f-f55354ce0495';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function verified(page,url){
  await page.goto(url,{waitUntil:'domcontentloaded'});
  assert.equal(new URL(page.url()).origin,new URL(url).origin);
  await page.waitForFunction(()=>window.ALEA_SUPABASE_CONFIG?.name==='development');
  assert.equal(await page.evaluate(()=>window.ALEA_SUPABASE_CONFIG.url),backend);
}
async function visits(browser,role,password,signal){
  const ctx=await browser.newContext({viewport:{width:1440,height:960},reducedMotion:'reduce',locale:'sv-SE'});
  const p=await ctx.newPage();
  let closing;
  const stop=()=>closing??=p.evaluate(async()=>{
    window.stop();
    if(supabaseSession?.access_token)await fetch(SUPABASE_URL+'/auth/v1/logout?scope=local',{
      signal:AbortSignal.timeout(4000),method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+supabaseSession.access_token}});
  }).catch(()=>{}).finally(()=>p.close().catch(()=>{}));
  if(signal.aborted){await ctx.close();return;}
  signal.addEventListener('abort',stop,{once:true});
  let requests=0,sockets=0;
  const timing=new Map();
  p.on('request',r=>{if(r.url().startsWith(backend+'/rest/v1/')&&r.method()!=='OPTIONS')requests++;});
  p.on('websocket',s=>{if(s.url().includes('/realtime/'))sockets++;});
  p.on('request',req=>{
    const u=new URL(req.url());
    if(u.origin!==backend||req.method()==='OPTIONS')return;
    const endpoint=u.pathname.match(/^\/rest\/v1\/(?:rpc\/)?([a-z_]+)$/)?.[1]||u.pathname.split('/')[1];
    timing.set(req,{endpoint,at:Date.now(),frame:req.frame()===p.mainFrame()?'host':'combat'});
  });
  p.on('requestfinished',req=>{
    const entry=timing.get(req);
    if(entry)entry.ms=Date.now()-entry.at;
  });
  const mark=label=>console.log('Stage',role,label,Date.now(),requests,sockets);
  try{
    await verified(p,app+'/?campaign='+campaign);
    await p.locator('#loginEmail').fill('kandra-'+role+'@alea-crusaders.test');
    await p.locator('#loginPassword').fill(password);
    mark('login');
    await p.locator('#loginForm').evaluate(f=>f.requestSubmit());
    await p.waitForFunction(id=>centralReady&&centralCampaignId===id&&chars.length===4,campaign,{timeout:45000});
    assert.equal(await p.evaluate(()=>centralCampaignRole),'player');
    mark('roster');
    await sleep(2500);
    signal.throwIfAborted();
    mark('explore');
    await p.locator('#mapNavBtn').evaluate(b=>b.click());
    const street=()=>p.waitForFunction(()=>activeCampaignMap?.name==='Barrikadgatan'&&!adventureLoading&&
      !document.querySelector('.adventure-encounter-frame')&&document.querySelector('#mapImage')?.naturalWidth>0);
    await street();
    mark('map');
    await sleep(3500);
    for(let i=1;i<=3;i++){
      signal.throwIfAborted();
      mark('enter'+i);
      await p.getByLabel('Välj delad karta eller struktur').selectOption({label:'Katakomberna'});
      const frame=p.frameLocator('iframe.adventure-encounter-frame');
      await frame.locator('.combat-token-group').first().waitFor({timeout:45000});
      assert.equal(await frame.locator('body').evaluate(()=>centralCampaignId),campaign);
      mark('visible'+i);
      await sleep(4500);
      signal.throwIfAborted();
      mark('exit'+i);
      await p.evaluate(()=>selectAdventureMap(campaignMaps.find(m=>m.name==='Barrikadgatan').id,{free:true}));
      await street();
      mark('back'+i);
      await sleep(2500);
    }
  }finally{
    signal.removeEventListener('abort',stop);
    await stop();
    await ctx.close();
    mark('closed');
    console.log('Network',role,JSON.stringify([...timing.values()]));
  }
}
async function run(){
  const auth=JSON.parse(fs.readFileSync(process.env.KANDRA_AUTH_FILE,'utf8'));
  const sessions={};
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    proxy:process.env.KANDRA_PROXY?{server:process.env.KANDRA_PROXY,bypass:'127.0.0.1,localhost'}:undefined,
    args:['--disable-backgrounding-occluded-windows','--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-unsafe-swiftshader']});
  let extra,error;
  const abort=new AbortController();
  const page=await browser.newPage();
  try{
    await verified(page,origin);
    for(const role of ['sl','magiker','tjuv','anka']){
      sessions[role]=await page.evaluate(async({role,password,backend})=>{
        const r=await fetch(backend+'/auth/v1/token?grant_type=password',{method:'POST',redirect:'error',
          headers:{apikey:window.ALEA_SUPABASE_CONFIG.key,'Content-Type':'application/json'},
          body:JSON.stringify({email:'kandra-'+role+'@alea-crusaders.test',password})});
        if(!r.ok)throw Error('DEV login '+r.status);
        const s=await r.json();return {uid:s.user.id,token:s.access_token};
      },{role,password:auth[role],backend});
    }
    assert.equal(new Set(Object.values(sessions).map(s=>s.uid)).size,4);
    console.log('Signed in',Date.now());
    Object.assign(process.env,{ALEA_PROBE_KIND:'move',ALEA_PROBE_CLIENTS:'3',ALEA_PROBE_FAST_SIGNALS:'1',
      ALEA_PROBE_VERIFY_MOVE:'1',ALEA_PROBE_TRACE:'1',ALEA_PROBE_DROP_CUES:'0',ALEA_PROBE_COMPARE_MOVE:'0',ALEA_PROBE_PAUSE_MS:'1120',ALEA_PROBE_COUNT:'64'});
    const fixture={sessions,fight:'c6204268-7835-4775-b539-1037a198482d',
      actor:'990d295d-a7d2-f19e-d391-6c48a46048f8',target:'bd38404f-a6a3-001c-a44a-47e4242c89d8'};
    const suite=await import('../encounter-board-latency.mjs');
    await suite.verifyLiveEncounter(browser,origin,fixture,{
      beforeStep(i){
        if(error)throw error;
        if(i===5)extra=visits(browser,'magiker',auth.magiker,abort.signal)
          .catch(e=>{if(!abort.signal.aborted)error=e;});
      },
      measured({step,requestMs,timesForEvent,observed}){
        if(requestMs>1500||timesForEvent.some(t=>t===null||t>1500)||observed.some(t=>t===null||t>3000)){
          abort.abort();
          throw Error('Stopped at step '+step+' due to delayed delivery');
        }
      }
    });
  }finally{
    abort.abort();
    await extra;
    for(const s of Object.values(sessions))console.log('Logout',await page.evaluate(async({s,backend})=>
      (await fetch(backend+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:window.ALEA_SUPABASE_CONFIG.key,Authorization:'Bearer '+s.token}})).status,{s,backend}).catch(()=>0));
    await browser.close();
    if(error)throw error;
  }
}
run().catch(e=>{console.error(e.name,e.message.split('\n')[0].slice(0,120),e.stack.split('\n').find(x=>x.includes('entry-probe.cjs:')));process.exitCode=1;});
