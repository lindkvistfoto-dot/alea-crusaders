import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';

const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const range=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const key='arcane-combat-defeated-bronze-shield-v1';
const path='hermes/system-asset/'+key+'/'+'a'.repeat(64)+'.webp';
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
 runInNewContext(range('const COMBAT_DEFEATED_ART_KEY=', '// Stridsdeltagare bär')+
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
