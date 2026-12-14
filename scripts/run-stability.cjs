// Run against a trusted local production build only. Keep the test
// passwords outside the checkout, in Kandra's standard operator format.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');

async function run(){
  const {profile,isolatedChecks}=await import('./encounter-control.mjs');
  const mode=profile(process.argv.includes('--step26'),readFileSync(resolve(__dirname,'../ops/latency/endurance-run.txt'),'utf8'));
  const matrix=mode==='matrix'||mode==='europe40';
  if(mode==='europe40')assert.equal(process.env.KANDRA_EUROPE,'1','European route required');
  if(mode==='matrix')assert.equal(process.env.KANDRA_STAGES,'1','Staged DEV profile required');
  const control=matrix||mode==='control';
  const checks=control?isolatedChecks():undefined;
  const url='https://wkiuyklzzroavclnsxna.supabase.co';
  const config=readFileSync(resolve(__dirname,'../legacy/supabase-environment.js'),'utf8');
  const [,host,apikey]=config.match(/development:\{name:"development",url:"([^"]+)",key:"([^"]+)"/);
  assert.equal(host,url);
  const credentials=JSON.parse(readFileSync(process.env.KANDRA_AUTH_FILE,'utf8'));
  const sessions={},refresh=new Map();
  const players=process.env.ALEA_PROBE_CLIENTS||'6';
  assert.ok(['3','6'].includes(players),'Expected 3 or 6 players');
  const roles=['sl','magiker','tjuv','anka'];
  if(players==='6')roles.push('probe4','probe5','probe6');
  for(const role of roles){
    console.error("login",role);
    const response=await fetch(url+'/auth/v1/token?grant_type=password',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{apikey,'Content-Type':'application/json'},
      body:JSON.stringify({email:'kandra-'+role+'@alea-crusaders.test',password:credentials[role]})
    });
    assert.equal(response.status,200,'DEV login '+role);
    const auth=await response.json();
    refresh.set(role,auth.refresh_token);
    sessions[role]={uid:auth.user.id,token:auth.access_token};
  }
  async function renew(role){
    const response=await fetch(url+'/auth/v1/token?grant_type=refresh_token',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{apikey,'Content-Type':'application/json'},
      body:JSON.stringify({refresh_token:refresh.get(role)})
    });
    assert.equal(response.status,200,'DEV refresh '+role);
    const auth=await response.json();
    assert.equal(auth.user.id,sessions[role].uid);
    refresh.set(role,auth.refresh_token);
    return auth.access_token;
  }
  assert.equal(new Set(Object.values(sessions).map(s=>s.uid)).size,roles.length);
  const fixture={sessions,renew,fight:'c6204268-7835-4775-b539-1037a198482d',
    actor:'990d295d-a7d2-f19e-d391-6c48a46048f8',target:'bd38404f-a6a3-001c-a44a-47e4242c89d8'};
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:[...(process.env.HTTPS_PROXY?['--proxy-server='+process.env.HTTPS_PROXY,'--proxy-bypass-list=127.0.0.1;localhost']:[]),'--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
  try{

    const test=mode==='comparison'?await import('./step26.mjs'):await import('./stability.mjs');
    await test.verifyLiveEncounter(browser,'http://127.0.0.1:4173',{...fixture,control,matrix,checks});
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
