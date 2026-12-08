import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=process.argv[2]||'http://127.0.0.1:4728';
assert.equal(new URL(origin).hostname,'127.0.0.1');
const campaign='11111111-1111-1111-1111-111111111111';
const user='22222222-2222-2222-2222-222222222222';
const payload={version:1,campaign_id:campaign,prepared_raster:true};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try{
 for(const trial of ['missing','gm','player','foreign']){
  const page=await browser.newPage();
  const calls=[];
  const authenticated=trial==='gm'||trial==='player';
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname.endsWith('/dice-box.es.min.js'))return route.fulfill({
    contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},
    body:'export default class DiceBox {}'
   });
   return url.origin===origin?route.continue():route.abort();
  });
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&m.text().includes('Kartvyn kunde'))errors.push(m.text());});
  await page.exposeFunction('entryFixtureRead',async(p,opts={})=>{
   calls.push([p,opts.method||'GET',opts.body||null]);
   if(p==='rpc/read_prepared_adventure_capability'){
    if(trial==='missing')throw Error('missing RPC');
    return trial==='foreign'?{...payload,campaign_id:user}:payload;
   }
   return [];
  });
  await page.goto(origin,{waitUntil:'load'});
  const actual=await page.evaluate(async({campaign,user,trial})=>{
   window.dbJson=window.entryFixtureRead;
   centralCampaignId=campaign;
   centralCampaignRole=trial==='gm'?'gm':'player';
   centralReady=true;
   supabaseProfile={id:user,display_name:'Rehearsal',is_admin:trial==='gm'};
   const mode=await setupAdventureRuntime();
   const again=await setupAdventureRuntime();
   await loadCampaignMaps(false);
   return {mode,again,modern:!!document.querySelector('#adventureModeSwitch'),
    classicMap:!!document.getElementById('mapViewport'),embedded:typeof window.aleaEnterEmbeddedEncounter==='function'};
  },{campaign,user,trial});
  const expected=authenticated?'prepared':'classic';
  if(actual.mode!==expected)console.error({trial,calls,errors,actual});
  assert.deepEqual(actual,{mode:expected,again:expected,modern:authenticated,classicMap:true,embedded:authenticated});
  assert.equal(calls.filter(x=>x[0]==='rpc/read_prepared_adventure_capability').length,1);
  assert(calls.filter(x=>x[1]==='POST').every(x=>x[0]==='rpc/read_prepared_adventure_capability'));
  const mapRead=calls.find(x=>x[0].startsWith('campaign_maps?'))?.[0];
  assert.equal(mapRead?.includes('fully_revealed'),authenticated);
  assert.equal(mapRead?.includes('image_path'),trial!=='player');
  if(trial==='player')assert(mapRead.includes('player_visible=eq.true'));
  // A manually opened child URL without a parent-issued scope must not
  // fall through to the general campaign/authenticated roster loader.
  if(trial==='player'){
   await page.evaluate(()=>{
    const iframe=document.createElement('iframe');
    iframe.id='unboundFixture';iframe.src='?view=adventure-encounter';
    document.body.append(iframe);
   });
   await page.frameLocator('#unboundFixture').locator('#loginScreen').waitFor({state:'visible'});
   const child=page.frames().find(frame=>frame.url().endsWith('?view=adventure-encounter'));
   await child.waitForFunction(()=>typeof window.enterApp==='function');
   const prior=calls.length;
   const result=await child.evaluate(async(user)=>{
    window.dbJson=window.entryFixtureRead;
    supabaseProfile={id:user,display_name:'Fixture',is_admin:false};
    await enterApp();
    return {centralCampaignId,centralReady,loginVisible:!document.getElementById('loginScreen').classList.contains('hidden')};
   },user);
   assert.deepEqual(result,{centralCampaignId:null,centralReady:false,loginVisible:true});
   assert.equal(calls.length,prior);
  }
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('Production build in Chromium: classic fallback and GM/player prepared binding; stale campaign denied, one read only, no writes.');
}finally{await browser.close()}
