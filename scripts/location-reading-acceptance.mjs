import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Exercise the shipping renderer with delayed reads. Use real browser layout:
// a loading placeholder collapses scrollTop even without an explicit scroll.
export async function verifyReading(browser,source=readFileSync('legacy/app.js','utf8')){
 const code=source.slice(source.indexOf('async function openMapLocationInfoByArea('),source.indexOf('const DICE_SIDES'));
 for(const mode of ['outer','inner','page']){
  const page=await browser.newPage({viewport:{width:mode==='page'?390:1400,height:700}});
  try{
   await page.setContent('<aside class="map-location-panel"><div id="mapLocationPanel"></div></aside>');
   await page.addScriptTag({content:`
    const $=id=>document.getElementById(id),centralCampaignId='campaign',activeCampaignMap={id:'map'};
    let mapLocationInfoToken=0,mapSelectedAreaId,gm=true,delay=0,revision=1;
    const campaignMapAreas=['one','two'].map(id=>({id,location_id:id,name:id,status:'explored'}));
    function activeUser(){return {id:'reader'}}
    function adventureCanManage(){return gm}
    function renderMapPanel(){}
    function statusLabel(v){return v}
    function escAttr(v){return v}
    function mapLocationEventsHtml(){return ''}
    function mapLocationStatusButtons(){return ''}
    function mapLocationTextHtml(v){return '<div>'+v+'</div>'}
    async function renderMapLocationPhotos(){}
    async function dbJson(path){
      await new Promise(resolve=>setTimeout(resolve,delay));
      if(path.includes('player_texts'))return [{player_description:'<p>Text</p>'.repeat(120)+revision}];
      if(path.includes('gm_notes'))return [{gm_description:'Privat'}];
      return [];
    }
    `+code});
   const result=await page.evaluate(async mode=>{
    const panel=$('mapLocationPanel'),host=mode==='inner'?panel:mode==='outer'?panel.parentElement:document.scrollingElement;
    if(mode!=='page')host.style.cssText='max-height:300px;overflow:auto';
    await openMapLocationInfoByArea('one');
    host.scrollTop=510;const initial=host.scrollTop,node=panel.firstElementChild;
    delay=45;
    const pending=openMapLocationInfoByArea('one',true);
    await new Promise(r=>setTimeout(r,15));
    const during=host.scrollTop;host.scrollTop=690;
    await pending;
    const after=host.scrollTop,unchanged=node===panel.firstElementChild;
    revision++;await openMapLocationInfoByArea('one',true);
    const changed=host.scrollTop,updated=panel.textContent.includes('2');
    gm=false;const preview=openMapLocationInfoByArea('one',true);
    const privateGone=!panel.textContent.includes('Privat');await preview;
    host.scrollTop=490;await openMapLocationInfoByArea('two');
    return {initial,during,after,unchanged,changed,updated,privateGone,switched:host.scrollTop};
   },mode);
   assert.deepEqual(result,{initial:510,during:510,after:690,unchanged:true,changed:690,updated:true,privateGone:true,switched:0},mode+JSON.stringify(result));
  }finally{await page.close();}
 }
 return 'Reading position preserved in both panels and on mobile';
}
