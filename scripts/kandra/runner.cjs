const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const campaign = '573a14eb-6ffe-4060-967f-f55354ce0495';
const backend = 'https://wkiuyklzzroavclnsxna.supabase.co';
const target = new URL(process.argv[2]);
assert.ok(/^https:\/\/[a-z0-9-]+\.alea-crusaders\.pages\.dev\/$/.test(target.href) ||
  target.href === 'http://127.0.0.1:4173/', 'Expected a DEV preview or the local build');
const output = path.resolve(process.argv[3]);
const sizes = { desktop:[1440,960], portrait:[390,844], landscape:[844,390] };
const report = { campaign, origin:target.origin, revision:process.env.KANDRA_SHA || null, started:new Date().toISOString(), runs:[] };

async function main() {
  await fs.mkdir(output,{recursive:true});
  const passwords = JSON.parse(await fs.readFile(process.env.KANDRA_AUTH_FILE,'utf8'));
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined, proxy:process.env.KANDRA_PROXY ? {server:process.env.KANDRA_PROXY,bypass:'localhost,127.0.0.1'} : undefined,args:['--enable-unsafe-swiftshader']});
  try {
    for(const role of ['sl','magiker']) {
      const context = await browser.newContext({viewport:{width:1440,height:960},reducedMotion:'reduce', locale:'sv-SE'});
      const page = await context.newPage();
      page.setDefaultTimeout(45000);
      const run = {role, metrics:{}, captures:[], assertions:[], errors:[]};
      report.runs.push(run);
      let apiCount=0,channels=0;
      page.on('request',r=>{if(r.url().startsWith(backend+'/rest/v1/'))apiCount++;});
      page.on('websocket',s=>{if(s.url().includes('/realtime/'))channels++;});
      page.on('requestfailed',req=>{const url=new URL(req.url());if(url.origin===backend&&run.errors.length<10&&req.failure()?.errorText!=='net::ERR_ABORTED')run.errors.push(url.pathname+' '+req.failure()?.errorText);});
      page.on('pageerror',e=>run.errors.push(e.name+': '+e.message.slice(0,140)));
      try {
        const start=Date.now();
        await page.goto(target.origin+'/?campaign='+campaign,{waitUntil:'domcontentloaded'});
        assert.equal(new URL(page.url()).origin,target.origin);
        assert.equal(await page.evaluate(()=>window.ALEA_SUPABASE_CONFIG?.url),backend);
        await page.locator('#loginEmail').fill('kandra-'+role+'@alea-crusaders.test');
        await page.locator('#loginPassword').fill(passwords[role]);
        await page.locator('#loginForm').evaluate(f=>f.requestSubmit());
        await page.waitForFunction(c=>typeof centralReady!=='undefined'&&centralReady&&centralCampaignId===c&&chars.length===4,campaign,{timeout:90000});
        assert.equal(await page.evaluate(()=>centralCampaignRole),role==='sl'?'gm':'player');
        assert.equal(await page.evaluate(()=>activeUser().admin),false);
        run.metrics.loginAndRosterMs=Date.now()-start;
        run.assertions.push('normal login, scoped roster and role');
        const time=Date.now();
        await page.locator('#mapNavBtn').evaluate(b=>b.click());
        await page.waitForFunction(()=>activeCampaignMap?.name==='Barrikadgatan'&&!adventureLoading&&document.querySelector('#mapImage')?.naturalWidth===1100&&document.querySelectorAll('[data-figure-id]').length>=4,null,{timeout:90000});
        run.metrics.mapMs=Date.now()-time;
        const managers=await page.evaluate(()=>adventureCanManage());
        assert.equal(managers,role==='sl');
        const areas=await page.evaluate(()=>campaignMapAreas.length);
        assert.equal(areas,role==='sl'?2:1);
        run.assertions.push('map image decoded, SL/player area projection');
        await page.evaluate(()=>openMapLocationInfoByArea(campaignMapAreas.find(a=>a.status==='explored').id));
        await page.locator('#explorerGallery .eg-stage img:visible').waitFor();
        assert.equal(await page.locator('#explorerGallery .eg-location .eg-thumbs button').count(),role==='sl'?2:1);
        await page.locator('#explorerGallery [data-do=full]').click();
        await page.locator('.explorer-image-viewer[open] img').waitFor();
        await capture(page,role+'-gallery',run);
        await page.locator('.explorer-image-viewer button').click();
        run.assertions.push('visible gallery audience and fullscreen');
        for(const [layout,[width,height]] of Object.entries(sizes)){
          await page.setViewportSize({width,height});
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          await capture(page,role+'-'+layout+'-utforskning',run);
        }
        const combatStart=Date.now();
        await page.evaluate(()=>selectAdventureMap(campaignMaps.find(m=>m.name==='Katakomberna').id,{free:true}));
        const frame=page.frameLocator('iframe.adventure-encounter-frame');
        await frame.locator('.combat-token-group').first().waitFor({timeout:90000});
        run.metrics.explorationToPreparedCombatMs=Date.now()-combatStart;
        for(const [layout,[width,height]] of Object.entries(sizes)){
          await page.setViewportSize({width,height});
          await capture(page,role+'-'+layout+'-strid',run);
        }
        await page.evaluate(()=>selectAdventureMap(campaignMaps.find(m=>m.name==='Barrikadgatan').id,{free:true}));
        await page.waitForFunction(()=>!document.querySelector('.adventure-encounter-frame')&&!adventureLoading);
        await page.setViewportSize({width:390,height:844});
        const rail=page.locator('#partyRail');
        await rail.locator('#grip').click();
        await rail.locator('.member .face').first().waitFor();
        await capture(page,role+'-party',run);
        await rail.locator('.member .face').last().click();
        await rail.locator('.party-details:not([inert])').waitFor();
        await rail.getByText('Meddelanden',{exact:true}).last().click();
        await rail.locator('.party-channels:visible').waitFor();
        await capture(page,role+'-messenger',run);
        await rail.locator('#grip').click();
        await rail.locator('#grip').click();
        await page.setViewportSize({width:1440,height:960});
        const characters=Date.now();
        await page.locator('#landingCharactersNavBtn').evaluate(b=>b.click());
        await page.locator('#cards').getByText('Mira Glöd',{exact:true}).first().waitFor();
        run.metrics.characterListMs=Date.now()-characters;
        await capture(page,role+'-rollpersoner',run);
        await page.locator('#trophyRoomNavBtn').evaluate(b=>b.click());
        await page.locator('#trophyRoomPage:visible, #trophyRoom:visible, #trophyPage:visible').first().waitFor();
        if(role==='magiker')await page.locator('#trophyRoomCharacter').selectOption('kandra-magiker');
        await page.waitForFunction(()=>document.querySelector('#trophyRoomViewport')?.dataset.ready==='true'&&document.querySelector('#trophyRoomImage')?.naturalWidth>0);
        await capture(page,role+'-trofer',run);
        run.metrics.restRequests=apiCount;
        run.metrics.realtimeSockets=channels;
        run.metrics.jsHeapBytes=await page.evaluate(()=>performance.memory?.usedJSHeapSize || null);
        run.ok=true;
      } catch(e) {
        run.stage=await page.evaluate(()=>({login:document.querySelector('#loginError')?.textContent?.slice(0,120),ready:typeof centralReady!=='undefined'&&centralReady,role:typeof centralCampaignRole==='string'?centralCampaignRole:null,characters:typeof chars==='undefined'?null:chars.length,map:typeof activeCampaignMap==='undefined'?null:activeCampaignMap?.name})).catch(()=>null);
        run.failure=String(e.message).split('\n').slice(0,3).join(' ').slice(0,400);
        if(await page.locator('#loginScreen').isHidden().catch(()=>false))await capture(page,role+'-avvikelse',run).catch(()=>{});
        run.ok=false;
      } finally {
        await context.close();
        await fs.writeFile(path.join(output,'result.json'),JSON.stringify(report,null,2));
      }
    }
  } finally {await browser.close();}
  if(report.runs.some(r=>!r.ok))process.exitCode=1;
  console.log(JSON.stringify(report));
}
async function capture(page,name,run){
  await page.screenshot({timeout:30000,path:path.join(output,name+'.png'),animations:'disabled',mask:[page.locator('#sessionUser:visible'),page.locator('#loginPassword:visible')]});
  run.captures.push(name+'.png');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
