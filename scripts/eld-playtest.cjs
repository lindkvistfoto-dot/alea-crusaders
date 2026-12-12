// CHROMIUM_PATH=... node scripts/adventure-player-turns.cjs http://127.0.0.1:5187 --eld
// Use the existing transport fixture and both embedded clients. No credentials.
const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=({tables,spell,id})=>{
 const a=id(2),c=id(4),f=id(1);
 const map=fs.readFileSync(require.resolve('../dev-tests/party-panel/scene/kryptan.webp'));
 Object.assign(spell,{name:'ELD (F)',spell_key:'eld',range_text:'Sx10 rutor',damage_text:'1T6 per EG'});
 const [hero,other,target]=tables.combatants;
 Object.assign(hero,{name_snapshot:'Lyra Gråväv',q:5,r:6});
 Object.assign(other,{visible_to_players:false});
 Object.assign(target,{name_snapshot:'Skelettvakt',q:2,r:6});
 tables.arcane_system_assets=[];
 tables.combat_actions.push({id:id(500),combat_id:f,combatant_id:a,action_type:'spell',player_visible:true,
   round_number:1,slot_key:'primary',status:'planned',source_data:{
    casting_spell:true,ready_round:1,spell_name:spell.name,spell_key:'eld',spell_fv:10,effect_grade:2,
    damage_text:spell.damage_text,range_text:spell.range_text,magic_binding:{kind:'damage',supported:true}}});
 const fx='.combat-map-svg .combat-eld canvas';
 return {
   options:role=>role==='gm'?{viewport:{width:1440,height:940}}:{viewport:{width:412,height:850},isMobile:true,hasTouch:true},
   asset:url=>url.endsWith('kryptan.webp')?{body:map,contentType:'image/webp'}:null,
   edges:()=>[],
   async run({gm,p}){
     for(const frame of [gm,p]){
       assert.equal(await frame.evaluate(()=>typeof window.aleaEld?.play),'function');
       assert.equal(await frame.locator(fx).count(),0);
     }
     await gm.evaluate(async c=>{
       // Retain real eligibility, claiming, result persistence and reload.
       window.combatPayForSpell=async()=>{};
       window.combatResolveDamage=async()=>({total:3});
       const actor=combatActiveActor();
       if(!combatFireballTargets().has(c))throw Error('Missing eligible ELD target');
       await rollCombatTestFireball(actor.id,c);
     },c);
     const log=tables.combat_log.find(x=>x.event_type==='spell_attack');
     assert.equal(log.details.spell_name,'ELD (F)');
     assert.equal(log.details.target_results.length,1);
     log.id=101; // production uses numeric log ids
     async function verify(frame){
       await frame.locator(fx).waitFor({state:'attached',timeout:4500});
       await frame.evaluate(()=>{combatMapView.zoom=1.5;renderCombat();});
       await frame.locator(fx).waitFor({state:'attached',timeout:1800});
       assert.equal(await frame.locator(fx).count(),1);
       assert.equal(await frame.locator('.combat-eld').getAttribute('pointer-events'),'none');
     }
     await Promise.all([verify(gm),p.evaluate(()=>loadActiveCombat(activeCombat.id)).then(()=>verify(p))]);
     await p.locator(fx).waitFor({state:'detached',timeout:4000});
     await p.evaluate(()=>{renderCombat();renderCombat()});
     await p.waitForTimeout(120);
     assert.equal(await p.locator(fx).count(),0);
     const replay=async(mode,n)=>{
       const item={target_id:c,effect_grade:2};
       if(mode==='reflect')Object.assign(item,{target_id:a,original_target_id:c,reflected:true});
       if(mode==='block')item.blocked_by_beskyddare=true;
       tables.combat_log.push({...log,id:n,event_type:mode==='reflect'?'spell_after_antimagic':'spell_attack',
         details:{...log.details,success:mode!=='fail',target_results:[item]}});
       await p.evaluate(()=>loadActiveCombat(activeCombat.id));
     };
     await replay('reflect',102);
     await p.locator(fx).waitFor({state:'attached',timeout:1000});
     target.visible_to_players=false;
     await replay('hit',103);
     await p.waitForTimeout(120);
     assert.equal(await p.locator(fx).count(),0);
     target.visible_to_players=true;
     await p.evaluate(()=>loadActiveCombat(activeCombat.id));
     await p.waitForTimeout(100);
     assert.equal(await p.locator(fx).count(),0);
     await replay('block',104);
     await p.locator(fx).waitFor({state:'attached',timeout:1500});
     await p.page().emulateMedia({reducedMotion:'reduce'});
     await replay('hit',105);
     await p.waitForTimeout(100);
     assert.equal(await p.locator(fx).count(),0);
     await p.page().emulateMedia({reducedMotion:'no-preference'});
     await replay('fail',106);
     await p.locator(fx).waitFor({state:'attached',timeout:1200});
     await p.locator(fx).waitFor({state:'detached',timeout:1800});
     console.log('ELD OK: GM claim, hit, player log, zoom/redraw, no repeat, reflection, hidden, block, reduced motion, failure');
   }
 };
};
