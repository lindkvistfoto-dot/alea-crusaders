const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');

async function exercise(browser,url,output,desktop){
  const viewport=desktop?{width:1366,height:864}:{width:390,height:740};
  const context=await browser.newContext({viewport,isMobile:!desktop,hasTouch:!desktop,locale:'sv-SE',timezoneId:'Europe/Stockholm'});
  try{
    if(url.startsWith('file:'))await context.setOffline(true);
    const p=await context.newPage();
    p.setDefaultTimeout(7000);
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);
    const drawer=p.locator('.drawer'),rail=drawer.locator('.face');
    const pane=desktop?p.locator('.desktop-party-details'):drawer.locator('.party-details');
    const history=pane.locator('.party-page'),go=key=>pane.locator('[data-mode="'+key+'"]').click();
    const mode=()=>pane.locator('[data-mode][aria-pressed="true"]').getAttribute('data-mode');
    const field=pane.getByRole('textbox');
    async function shot(name){
      await pane.evaluate(async el=>{
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        await Promise.all(el.ownerDocument.getAnimations().map(a=>a.finished.catch(()=>{})));
      });
      await p.screenshot({path:path.join(output,(desktop?'desktop-':'mobil-')+name+'.png')});
    }
    await rail.first().waitFor({state:'attached'});
    assert.equal(await rail.count(),4);
    assert.deepEqual(await rail.evaluateAll(els=>els.map(e=>e.getAttribute('aria-label'))),['Visa SL','Visa Astrid','Visa Lyra','Visa Evalin']);
    await drawer.locator('.party-shared-unread').click();
    if(!desktop)assert.equal(await drawer.getAttribute('data-state'),'2');
    const old=history.locator('[data-section="demo-0/meeting/s7"]');
    await old.waitFor({state:'attached'});
    assert.equal(await mode(),'inbox');
    assert.equal(await field.isVisible(),false);
    const sections=await history.locator('[data-section]').evaluateAll(nodes=>nodes.map(n=>n.dataset.section));
    assert.equal(new Set(sections).size,sections.length);
    assert.deepEqual(await history.locator('h3').allTextContents(),['Spelmöte 8 · 28 november 2026','Mellan spelmöte 7 och 8','Spelmöte 7 · 21 november 2026']);
    await shot('01-inkorg');
    await old.scrollIntoViewIfNeeded();
    const scroll=await history.evaluate(el=>el.scrollTop);
    await old.click();
    await history.getByText('Kartan visar en igenmurad port i norr.').waitFor();
    assert.equal(await mode(),'private');
    assert.ok(await history.getByText('Ni hör steg från kryptan.').count());
    await shot('05-historiskt');
    await pane.locator('.party-back').click();
    await old.waitFor({state:'attached'});
    assert.ok(Math.abs(await history.evaluate(el=>el.scrollTop)-scroll)<2);
    await rail.nth(1).click();
    assert.equal(await mode(),'private');
    await history.getByText('Jag tar den östra trappan.').waitFor();
    await field.fill('Jag tar lyktan.');
    await shot('02-privat');
    await go('GROUP');await history.getByText('Jag tar med lyktan.').waitFor();
    assert.equal(await field.inputValue(),'');
    await field.fill('Vi möts vid bron.');
    await shot('03-foljet');
    await go('SYSTEM');await history.getByText(/Väktare av Silverporten/).waitFor();
    assert.equal(await field.isVisible(),false);
    await shot('04-system');
    await rail.nth(2).click();
    assert.equal(await mode(),'private');assert.equal(await field.inputValue(),'');
    await rail.nth(1).click();assert.equal(await field.inputValue(),'Jag tar lyktan.');
    await go('GROUP');assert.equal(await field.inputValue(),'Vi möts vid bron.');
    await go('inbox');
    const recent=history.locator('[data-section="demo-0/meeting/s8"]');
    await recent.waitFor({state:'attached'});
    const before=await history.locator('[data-section]').count();
    await p.locator('#send').click();
    await recent.getByText('2 brev').waitFor({state:'attached'});
    assert.equal(await history.locator('[data-section]').count(),before);
    await pane.getByRole('tab',{name:'Färdigheter'}).click();
    await rail.nth(0).click();
    assert.equal(await mode(),'private');
    await history.getByText('Första olästa',{exact:true}).waitFor();
    await history.getByText('Jag väntar vid kryptans port.').first().waitFor();
    await shot('06-portrattbyte');
    assert.deepEqual(errors,[]);
  }finally{await context.close()}
}
(async()=>{
  const [url,output='chronicle-results']=process.argv.slice(2);
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'});
  try{for(const desktop of [false,true])await exercise(browser,url,output,desktop)}
  finally{await browser.close()}
  console.log('Mobil och desktop godkända. Fyra meddelandevyer, historik, utkast, inkorgsuppdatering och porträttbyte.');
})().catch(error=>{console.error(error);process.exitCode=1});
