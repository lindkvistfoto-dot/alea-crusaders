// Run against a trusted local production build only. Keep the four test
// passwords outside the checkout, in Kandra's standard operator format.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');

async function run(){
  const url='https://wkiuyklzzroavclnsxna.supabase.co';
  const config=readFileSync(resolve(__dirname,'../legacy/supabase-environment.js'),'utf8');
  const [,host,apikey]=config.match(/development:\{name:"development",url:"([^"]+)",key:"([^"]+)"/);
  assert.equal(host,url);
  const credentials=JSON.parse(readFileSync(process.env.KANDRA_AUTH_FILE,'utf8'));
  const sessions={};
  for(const role of ['sl','magiker','tjuv','anka']){
    const response=await fetch(url+'/auth/v1/token?grant_type=password',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{apikey,'Content-Type':'application/json'},
      body:JSON.stringify({email:'kandra-'+role+'@alea-crusaders.test',password:credentials[role]})
    });
    assert.equal(response.status,200,'DEV login '+role);
    const auth=await response.json();
    sessions[role]={uid:auth.user.id,token:auth.access_token};
  }
  const fixture={sessions,fight:'c9bdb0d2-986d-439d-067a-0cb3fd666f27',
    actor:'990d295d-a7d2-f19e-d391-6c48a46048f8',target:'bd38404f-a6a3-001c-a44a-47e4242c89d8'};
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
  try{
    const tests=process.env.ALEA_PROBE_KIND?['encounter-board-latency']:process.env.ALEA_PROBE_DROP_CUES==='1'?['encounter-latency']:['encounter-latency','encounter-board-latency'];
    for(const name of tests){
      const test=await import('./'+name+'.mjs');
      await test.verifyLiveEncounter(browser,'http://127.0.0.1:4173',fixture);
    }
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
