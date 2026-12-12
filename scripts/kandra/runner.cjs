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
const report = { kind:'browser-play', campaign, origin:target.origin, revision:process.env.KANDRA_SHA || null, started:new Date().toISOString(), runs:[] };

async function main() {
  await fs.mkdir(output,{recursive:true});
  const passwords = JSON.parse(await fs.readFile(process.env.KANDRA_AUTH_FILE,'utf8'));
  // Only sign in to the immutable build selected by the operator.
  if (target.protocol === 'https:') {
    assert.match(target.hostname, /^[0-9a-f]{8}\.alea-crusaders\.pages\.dev$/);
    const response = await fetch(new URL('/deployment-manifest.json', target), {redirect:'error'});
    assert.equal(response.status, 200);
    const manifest = await response.json();
    const branch = process.env.KANDRA_PREVIEW_BRANCH || 'development';
    assert.notEqual(branch, 'main');
    assert.equal(manifest.branch, branch);
    assert.equal(manifest.environment, branch === 'development' ? 'development' : 'preview');
    assert.equal(new URL(manifest.deployment_url).origin, target.origin);
    assert.match(process.env.KANDRA_SHA || '', /^[0-9a-f]{40}$/);
    assert.equal(manifest.source_sha, process.env.KANDRA_SHA);
  }
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined, proxy:process.env.KANDRA_PROXY ? {server:process.env.KANDRA_PROXY,bypass:'localhost,127.0.0.1'} : undefined,args:['--enable-unsafe-swiftshader']});
  report.browser = browser.version();
  try {
    for(const role of ['sl','magiker']) {
      const context = await browser.newContext({viewport:{width:1440,height:960},reducedMotion:'reduce', locale:'sv-SE'});
      const page = await context.newPage();
      page.setDefaultTimeout(45000);
      const run = {role, metrics:{}, captures:[], assertions:[], errors:[]};
      report.runs.push(run);
      let apiCount=0,channels=0;
      const checkStartup=process.env.ALEA_PROBE_STARTUP==='1';
      const startup={host:0,embedded:0,loginRules:0,separateRules:0,extraReads:0};
      if(checkStartup)page.on('request',req=>{
        if(!req.url().startsWith(backend+'/rest/v1/'))return;
        const endpoint=new URL(req.url()).pathname.slice('/rest/v1/'.length);
        if(req.frame()===page.mainFrame()){
          startup.host++;
          if(endpoint==='rpc/kandra_login_rules')startup.loginRules++;
          if(['rule_skills','rule_spells','rule_weapons','rule_combat_fumbles'].includes(endpoint))startup.separateRules++;
        }else{
          startup.embedded++;
          if(endpoint==='rpc/read_gather_session'||(req.method()==='GET'&&[
            'campaign_audio_state','campaign_audio_events','campaign_journal_entries','campaign_day_state',
            'campaign_material_presentations','campaign_material_presentation_history','campaign_admin_archive'
          ].includes(endpoint)))startup.extraReads++;
        }
      });
      page.on('request',r=>{if(r.url().startsWith(backend+'/rest/v1/'))apiCount++;});
      page.on('websocket',s=>{if(s.url().includes('/realtime/'))channels++;});
      page.on('requestfailed',req=>{const url=new URL(req.url());if(url.origin===backend&&run.errors.length<10&&req.failure()?.errorText!=='net::ERR_ABORTED')run.errors.push(url.pathname+' '+req.failure()?.errorText);});
      page.on('dialog',async dialog=>{
        if(dialog.message().startsWith('Kunde inte läsa central data'))run.errors.push(dialog.message());
        await dialog.dismiss();
      });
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
        if (role === 'sl') {
          const board = page.locator('[aria-controls="adventureFigurePanel"]');
          await board.click();
          await page.locator('#adventureFigurePanel [data-objects-toggle]').click();
          await page.locator('#adventureFigurePanel [data-object-panel]:visible').waitFor();
          await page.locator('#adventureFigurePanel [data-objects-toggle]').click();
          await board.click();
          run.assertions.push('SL Control Board opens the map object editor');
        }
        const preset = page.locator('#adventureZoomPreset');
        await preset.selectOption('all');
        const overview = await page.locator('#mapCanvas').evaluate(el=>el.style.transform);
        await preset.selectOption('group');
        assert.notEqual(await page.locator('#mapCanvas').evaluate(el=>el.style.transform), overview);
        await preset.selectOption('all');
        assert.equal(await page.locator('#mapCanvas').evaluate(el=>el.style.transform), overview);
        run.assertions.push('player controls: group camera and return to overview');
        await page.evaluate(()=>openMapLocationInfoByArea(campaignMapAreas.find(a=>a.status==='explored').id));
        // Opening a room no longer selects a photo. Count only the photo
        // buttons, not the GM's additional share and fullscreen controls.
        const photos=page.locator('#explorerGallery .eg-room-thumbs .eg-photo-open');
        await photos.first().waitFor({state:'visible'});
        assert.equal(await photos.count(),role==='sl'?2:1);
        await photos.first().click();
        await page.locator('#explorerGallery .eg-stage img:visible').waitFor();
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
        await page.getByLabel('Välj delad karta eller struktur').selectOption({label:'Katakomberna'});
        const frame=page.frameLocator('iframe.adventure-encounter-frame');
        await frame.locator('.combat-token-group').first().waitFor({timeout:90000});
        const encounter = await frame.locator('body').evaluate(()=>({
          id:activeCombat.id, map:activeCombat.map_id, campaign:centralCampaignId,
          role:centralCampaignRole, status:activeCombat.status,
          effects:ruleEffectsLoaded && ruleEffects.length>0
        }));
        assert.equal(encounter.id,await page.evaluate(()=>window.aleaAdventureEncounterContext(document.querySelector('iframe.adventure-encounter-frame').contentWindow).id));
        assert.equal(encounter.map,await page.evaluate(()=>activeCampaignMap.id));
        assert.equal(encounter.campaign,campaign);
        assert.equal(encounter.role,role==='sl'?'gm':'player');
        assert.equal(encounter.status,'active');
        assert.ok(encounter.effects,'the resumed encounter has the Supabase effect registry');
        run.metrics.explorationToPreparedCombatMs=Date.now()-combatStart;
        for(const [layout,[width,height]] of Object.entries(sizes)){
          await page.setViewportSize({width,height});
          await capture(page,role+'-'+layout+'-strid',run);
        }
        run.assertions.push('prepared combat opened from the map picker');
        if(checkStartup){
          run.metrics.startup={...startup};
          assert.equal(await frame.locator('body').evaluate(()=>window.aleaKandraCombatFrame),true);
          assert.equal(startup.loginRules,1);
          assert.equal(startup.separateRules,0);
          assert.ok(startup.embedded>0);
          assert.equal(startup.extraReads,0);
          run.assertions.push('one rules request and host-owned campaign reads');
        }
        // The combat layout hides the gallery picker. Leave the prepared encounter locally.
        await page.evaluate(()=>selectAdventureMap(campaignMaps.find(m=>m.name==='Barrikadgatan').id,{free:true}));
        await page.waitForFunction(()=>!document.querySelector('.adventure-encounter-frame')&&!adventureLoading);
        await page.setViewportSize({width:390,height:844});
        const rail=page.locator('#partyRail');
        if(await rail.locator('.drawer').getAttribute('data-state')==='0')await rail.locator('#grip').click();
        await rail.locator('.member .face').first().waitFor();
        await capture(page,role+'-party',run);
        await rail.locator('.member .face').last().click();
        await rail.locator('.party-details:not([inert])').waitFor();
        await rail.getByText('Meddelanden',{exact:true}).last().click();
        await rail.locator('.party-channels:visible').waitFor();
        await rail.getByRole('button',{name:/^Följet/}).click();
        await rail.locator('.party-letter').filter({hasText:'Barrikaden är rest.'}).waitFor();
        await capture(page,role+'-messenger',run);
        run.assertions.push('mobile party portraits, Messenger and the seeded group letter');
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
        const trophy = page.locator('#trophyRoomViewport');
        await trophy.scrollIntoViewIfNeeded();
        await page.locator('#trophyRoomImage').evaluate(img=>img.decode());
        await trophy.screenshot({path:path.join(output,role+'-trofer.png'), animations:'disabled'});
        run.captures.push(role+'-trofer.png');
        run.metrics.restRequests=apiCount;
        run.metrics.realtimeSockets=channels;
        run.metrics.jsHeapBytes=await page.evaluate(()=>performance.memory?.usedJSHeapSize || null);
        assert.deepEqual(run.errors, [], 'browser or DEV network errors');
        run.assertions.push('character roster and trophy room rendered');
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
