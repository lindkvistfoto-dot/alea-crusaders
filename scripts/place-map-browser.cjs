// Run against the local DEV build. Network responses are fixtures. The real
// editor, SVG hit testing, mobile layout and reload handlers run in Chromium.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.argv[2]||'http://127.0.0.1:5187';
assert.equal(new URL(origin).hostname,'127.0.0.1');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function run(browser,width){
 const page=await browser.newPage({viewport:{width,height:860},hasTouch:width<600});
 const errors=[],dialogs=[];
 page.setDefaultTimeout(6000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',async d=>{dialogs.push(d.message());await d.accept();});
 await page.route('**/*',r=>r.request().url().includes('dice-box.es.min.js')?
  r.fulfill({contentType:'text/javascript',body:'export default class DiceBox {async init(){} show(){} hide(){} clear(){}}'}):
  r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.aleaPlaces&&typeof renderQuickOnly==='function');
 await page.evaluate(([c,m,l,src])=>{
  centralCampaignId=c;centralCampaignRole='gm';
  supabaseSession={user:{id:c},access_token:'fixture'};
  campaignMaps=[{id:m,campaign_id:c,name:'Valvet',width:1000,height:800,pixels_per_meter:40}];
  campaignLocations=[{id:l,campaign_id:c,name:'Testplats'}];
  getMapImageUrl=async()=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="800"><rect width="100%" height="100%" fill="#564b34"/></svg>');
  window.sample={revision:0,enabled:false,draft:{figures:[],links:[],terrain:[]},scenes:[],errors:[],previous:[],current:[],preparations:[]};
  dbJson=async(path,opt={})=>{
   if(path.startsWith('campaign_monsters?'))return [{id:src,campaign_id:c,active:true,name:'Vakt'}];
   if(path!=='rpc/place_map_editor')return [];
   const {p_action:op,p_data:d}=JSON.parse(opt.body),b=window.sample;
   if(op==='list')return b.revision?[{map:m,revision:b.revision,enabled:b.enabled,draft:b.draft.links,live:b.draft.links}]:[];
   if(op==='save'){b.draft=d.draft;b.revision++;}
   if(op==='enable'){b.enabled=true;b.revision++;}
   return structuredClone(b);
  };
  void window.aleaPlaces.cards(l);
 },[1,2,3,4].map(id));
 const op=name=>page.locator('dialog[open]').last().locator('[data-pm="'+name+'"]').first();
 const pick=(key,v)=>page.locator('.place-large [data-key="'+key+'"]').selectOption(v);
 async function hex(q,r){
  const svg=page.locator('.place-large svg');
  const box=await svg.boundingBox();
  await svg.click({position:{x:box.width*Math.sqrt(3)*40*(q+r/2)/1000,y:box.height*60*r/800}});
 }
 await op('setup').click();
 await op('entry').click();await hex(1,2);await hex(2,2);
 await op('add').click();for(let i=1;i<=5;i++)await hex(i,5);
 await pick('shape','triangle3');await op('rotate').click();
 await page.locator('.place-large [data-key=name]').fill('Dold gäst');
 await op('save').click();await op('enable').click();
 assert.ok(await page.evaluate(()=>sample.enabled));
 await op('close').click();
 await page.locator('article[data-map] [data-pm=setup]').click();
 await page.locator('.place-large').waitFor();
 const b=await page.evaluate(()=>sample.draft);
 assert.deepEqual(b.links[0].cells,[[1,2],[2,2]]);
 assert.equal(new Set(b.figures.map(x=>x.id)).size,5);
 assert.deepEqual(b.figures[4].footprint,{shape:'triangle3',facing:1});
 assert.equal(b.figures[4].player_visible,false);
 assert.equal(b.figures[4].name,'Dold gäst');
 assert.equal(await page.locator('.place-large .pm-hidden').count(),7);
 assert.equal(await page.locator('.place-large').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
 assert.equal(dialogs.length,1,dialogs.join(' | '));assert.deepEqual(errors,[]);
 console.log('PASS',width,'place links, entrances, five individuals, rotation, visibility and reload');
 await page.close();
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{for(const width of [412,1440])await run(browser,width);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
