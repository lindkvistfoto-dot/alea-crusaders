import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';
import {coinArt} from '../features/map/prometheus/coin.js';

const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const range=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const key='arcane-combat-defeated-bronze-shield-v1';
const path='hermes/system-asset/'+key+'/'+'a'.repeat(64)+'.webp';
const coinKey='arcane-nedkampad-skull-coin-v1';
const coinPath='hermes/system-asset/'+coinKey+'/'+'b'.repeat(64)+'.webp';
const supabase='https://test.example';
function harness({assetPath=path,decode=true}={}){
 const calls=[],renders=[];
 const c={id:'guard',name_snapshot:'Skelettvakt',source_type:'monster',state:{initiative_rank:2,initiative_total:17,initiative_roll:6,smi:11}};
 const actor={...c,status:'dead'};
 const ctx={SUPABASE_URL:supabase,activeCombat:{id:'test'},combatants:[actor],
  renderCombat:()=>renders.push(true),combatIndicatorActorVisible:()=>true,
  dbJson:async key=>{calls.push(key);return [{asset_key:'arcane-combat-defeated-bronze-shield-v1',asset_path:assetPath}]},
  Image:class{set src(_){this.naturalWidth=decode?1254:0;queueMicrotask(()=>decode?this.onload():this.onerror());}},
  setTimeout,clearTimeout,escAttr:String,combatSelectedTargetId:'',combatIsActiveTurn:()=>false,
  combatCurrentAttackTargets:()=>new Set(),combatMovementBudget:()=>3,combatMovementMaximum:()=>6,
  combatNumber:(v,f)=>v??f,combatChosenAction:()=>null,combatMentalStatusLabel:()=>'',combatIsMovementPlanning:()=>false,
  combatActiveEffects:[],combatIsFlying:()=>false,combatFlightCapabilities:()=>({flying:false}),combatPreparing:()=>false,combatRowPortraitHtml:()=>'',combatPublicVitals:()=>false,
  combatCanManage:()=>false};
 runInNewContext(range('function combatMapTokenHtml(', '/* Presentation only.')+
  range('const COMBAT_DEFEATED_ART_KEY=', '// Stridsdeltagare bär')+
  range('function combatantCard(', '/* Kombatantdetaljer'),ctx);
 return {ctx,c,actor,calls,renders};
}
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));

it('loads one decoded CORE asset for the map and defeated rows, with no stale initiative value',async()=>{
 const {ctx,c,actor,calls,renders}=harness();
 expect(ctx.combatDefeatedMarker({x:0,y:0},42,'')).toContain('combat-defeated-shield');
 ctx.combatLoadDefeatedArt();ctx.combatLoadDefeatedArt();
 await flush();
 expect(calls).toHaveLength(1);
 expect(renders).toEqual([true]);
 expect(ctx.combatDefeatedMarker({x:0,y:0},42,'')).toContain('class="combat-defeated-art"');
 expect(ctx.combatDefeatedMarker({x:0,y:0},42,'')).toContain(supabase+'/storage/v1/object/public/alea-hermes-public/'+path);
 const lost=ctx.combatantCard(actor),live=ctx.combatantCard(c);
 expect(lost).toContain('combat-row-defeated-icon');
 expect(lost).toContain('aria-label="Nedkämpad"');
 expect(lost).toContain('· Nedkämpad');
 expect(lost).not.toMatch(/<b>(2|17)<\/b>|SMI|💀/);
 expect(live).toContain('<span class="combat-order-number"><b>2</b></span>');
 expect(live).toContain('<b>17</b><small>SMI 11 + 6</small>');
 expect(live).not.toContain('combat-row-defeated-icon');
});

function encounter({name='development',desktop=true,badCoin=false,badPath=false,gm=false}={}){
 const result=harness();
 const {ctx,calls,actor}=result;
 const images=[];
 Object.assign(actor,{side:'enemies',visible_to_players:true});
 Object.assign(ctx,{
  ALEA_SUPABASE_CONFIG:{name},aleaPrometheus:{coinArt:desktop?coinArt:null},
  matchMedia:query=>({matches:query.includes('reduced-motion')}),
  combatCanManage:()=>gm,combatIndicatorActorVisible:(a,manage)=>manage||a.visible_to_players===true,
  combatPlayerMiniatureSvg:()=>'<g class="living"/>',combatIndicatorStatusMarkup:()=>'',
  dbJson:async query=>{
   calls.push(query);
   return [{asset_key:key,asset_path:path},{asset_key:coinKey,asset_path:badPath?path:coinPath}];
  },
  Image:class{
   set src(url){this.url=url;this.naturalWidth=1254;images.push(this);queueMicrotask(()=>this.onload());}
   async decode(){if(badCoin)throw Error('bad WebP');this.decoded=true;}
  }
 });
 const cell={x:100,y:150};
 const tile=a=>ctx.combatMapTokenHtml({c:a,cell,footprint:[cell],points:[cell]},{size:42},gm,null,null,new Map());
 return {...result,images,tile,image:()=>runInNewContext('combatDefeatedImage',ctx)};
}

it.each([true,false])('prewarms the CORE coin once, also for still frames, and shares it with Camera 2 (gm=%s)',async gm=>{
 const {ctx,calls,renders,actor,images,tile,image}=encounter({gm});
 actor.status='active';
 ctx.combatLoadDefeatedArt();ctx.combatLoadDefeatedArt();
 await flush();
 expect(calls).toHaveLength(1);
 expect(calls[0]).toContain('asset_key=in.('+coinKey+','+key+')');
 expect(images).toHaveLength(1);
 expect(images[0]).toMatchObject({crossOrigin:'anonymous',decoded:true});
 expect(image()).toBe(images[0]);
 expect(renders).toEqual([]);
 for(const side of ['enemies','heroes']){
  Object.assign(actor,{side,status:'dead'});
  const marker=tile(actor);
  expect(marker.match(/combat-defeated-hit/g)).toHaveLength(1);
  expect(marker.match(/combat-defeated-art/g)).toHaveLength(1);
  expect(marker).toContain('width="'+42*coinArt.width+'"');
  expect(marker).toContain('x="'+(100+42*coinArt.width*(coinArt.x-.5))+'"');
  expect(marker).toContain('y="'+(150+42*coinArt.width*(coinArt.y-.5))+'"');
  expect(marker).toContain('data-arcane-coin=""');
  expect(marker).toContain('href="'+images[0].url+'"');
  expect(marker).not.toContain('combat-token-skull');
  expect(tile(actor)).toBe(marker);
  expect(ctx.combatantCard(actor)).toContain('src="'+images[0].url+'"');
  actor.status='active';
  expect(tile(actor)).not.toContain('data-arcane-coin');
  expect(ctx.combatantCard(actor)).not.toContain(coinPath);
  ctx.combatLoadDefeatedArt();
 }
 await flush();
 expect(calls).toHaveLength(1);
});

it.each([{badPath:true},{badCoin:true}])('falls back to the existing shield when the coin is invalid (%o)',async options=>{
 const {ctx,calls,renders,actor,tile,image}=encounter(options);
 ctx.combatLoadDefeatedArt();await flush();
 expect(calls).toHaveLength(1);
 expect(renders).toEqual([true]);
 expect(tile(actor)).toContain(path);
 expect(tile(actor)).not.toContain('data-arcane-coin');
 expect(image()).toBeNull();
 expect(tile({...actor,side:'heroes'})).toContain('combat-token-skull');
});

it.each([{name:'live'},{desktop:false}])('keeps the existing image lookup outside desktop DEV (%o)',async options=>{
 const {ctx,calls,actor,images,tile,image}=encounter(options);
 ctx.combatLoadDefeatedArt();await flush();
 expect(calls).toHaveLength(1);
 expect(calls[0]).toContain('asset_key=eq.'+key);
 expect(images).toHaveLength(1);
 expect(tile(actor)).toContain(path);
 expect(image()).toBeNull();
});

it('does not request redraws for undiscovered guards or overwrite a later mobile response',async()=>{
 const {ctx,actor,renders,tile,image}=encounter();
 actor.visible_to_players=false;
 const read=ctx.dbJson;
 let resolve;
 ctx.dbJson=()=>new Promise(done=>{resolve=done;});
 ctx.combatLoadDefeatedArt();await flush();
 ctx.aleaPrometheus.coinArt=null;
 ctx.dbJson=read;
 ctx.combatLoadDefeatedArt();await flush();
 resolve(await read('desktop'));await flush();
 expect(image()).toBeNull();
 expect(renders).toEqual([]);
 expect(tile(actor)).toContain(path);
});

it('keeps the existing status fallback if CORE is missing, invalid or fails to decode',async()=>{
 for(const failure of [{assetPath:'https://example.test/unexpected.webp'},{decode:false}]){
  const {ctx,calls,renders}=harness(failure);
  ctx.combatLoadDefeatedArt();await flush();
  ctx.combatLoadDefeatedArt();await flush();
  expect(calls).toHaveLength(1);
  expect(renders).toHaveLength(0);
  expect(ctx.combatDefeatedInitiativeHtml()).toContain('combat-row-defeated-fallback');
 }
});
