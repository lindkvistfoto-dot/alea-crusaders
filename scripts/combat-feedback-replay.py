"""Offline GM feedback checks. Set CHROMIUM to a local binary. No live sessions."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re

src = Path('features/combat/runtime.js').read_text()
ui = Path('features/map/combat-feedback.js').read_text().replace('export function ', 'function ')
html = """<!doctype html><meta charset="utf-8"><section id="combatPage">
<div id="combatBody"><div class="combat-shell-live"><div class="combat-left-column" style="width:min(360px,100%)">
<div class="combat-turn-panel"><div class="combat-turn-actions">Tur</div></div>
<div id="combatActionPanel"><button class="btn">Välj</button></div></div></div></div></section>"""
fixture = r"""
const $=id=>document.getElementById(id),escAttr=String,activeUser=()=>({admin:true});
const centralCampaignId='local',activeCombat={id:'fight',campaign_id:'local',status:'active',round_number:2,active_actor_id:'a'};
const actor={id:'a',name_snapshot:'A',state:{}},target={id:'b',name_snapshot:'B',current_kp:9,state:{}};
const combatants=[actor,target],panel=$('combatActionPanel');
let combatActions=[],combatSelectedTargetId='b';
const weapon={name:'Test',fv:12}, option={kind:'weapon',key:'test',fv:10,name:'Test',slot:'primary'};
const wait=t=>new Promise(r=>setTimeout(r,t));
const timings=[];
const frame=()=>new Promise(r=>requestAnimationFrame(r));
Object.assign(window,{
 ALEA_SUPABASE_CONFIG:{name:'development'},
 aleaCombatFeedback:combatFeedback(()=>({owner:'local',fight:activeCombat,actions:combatActions,panel}),{timing:(name,ms)=>timings.push({name,ms})}),
 combatCanManage:()=>true,combatCanUseActionMenu:()=>true,combatIsActiveTurn:()=>true,
 combatChosenAction:a=>a===actor?combatActions[0]:null,combatCannotAct:()=>false,combatShieldReactionUsed:()=>false,
 combatActionDefinition:a=>a.action_type==='attack'?{type:'attack'}:{key:'spell_cast'},
 combatActionWeapon:()=>weapon,combatPossibleAttackTargets:()=>new Map([['b',{mode:'melee'}]]),
 combatWeaponKey:()=>'',combatWeaponCategory:()=>'',combatDevelopmentWeaponSwing:()=>false,
 combatStartMeleeFx:()=>null,combatAttackFv:()=>12,combatAwardAttackErf:()=>null,combatCanParryAttack:()=>true,
 combatPendingParryOpportunity:()=>({attacker:actor,defender:target,attack:combatActions[0],options:[option]}),
 combatBreakKey:()=>null,combatSpellOptions:()=>[{name:'Test'}],combatSpellKey:()=>'spell',
 combatSupportedStatusSpell:()=>false,combatSpellActualPsyCost:()=>1,combatAwardSpellErf:()=>null,
 combatElementalSummonDefinition:()=>null,combatArmorAbsorption:()=>({absorption:2,names:[]}),
 combatProtectionValue:()=>({points:1,names:[]}),combatRollGrossDamage:async()=>({gross:6,damageRolls:[],weaponSpec:{},bonusSpec:{}}),
 combatHitLocationProfile:()=>'humanoid',combatHitLocationTableKey:()=>'A',
 loadActiveCombat:async()=>{},combatHideMagicResultPopup:()=>{}
});
window.run=async ([kind,fast])=>{
 let started,first,errors=0,rolls=0,writes=0,paid=0,seen=new Set(),paidAt,confirmedAt;
 const attack={id:'action',combat_id:'fight',combatant_id:'a',round_number:2,status:'planned',action_type:'attack',source_data:{}};
 if(kind==='magic')Object.assign(attack,{action_type:'spell',source_data:{spell_prepared:true,casting_spell:true,
   spell_key:'spell',spell_name:'Test',spell_fv:12,magic_binding:{kind:'manual'}}});
 if(fast&&kind!=='attack')Object.assign(attack,{status:'resolved',result:{resolution_id:'r',attack_mode:'melee',awaiting_parry:true}});
 activeCombat.phase='movement';
 window.aleaMeleeDecision=fast?createMeleeDecision({active:true,id:'fight'},async(name,body)=>{
   writes++;await wait(180);
   const result=body.p_result;
   if(name!=='dev_melee_decision'||body.p_action!=='action'||!result.resolution_id)throw Error('Incorrect action');
   if(kind==='conflict')throw Error('Conflict');
   if(result.damage)confirmedAt=performance.now();
   return {id:'b',status:'active',current_kp:result.damage?.kp_after??9,result};
 },()=>activeCombat):null;
 target.current_kp=9;combatActions=[attack];timings.length=0;
 let warmed=0;
 window.aleaHitFigures={warm:location=>{
   if(!location.key||confirmedAt)throw Error('Incorrect or late location');
   warmed++;
   return new Promise(()=>{}); // Image delivery cannot block completion.
 }};
 window.alert=()=>{errors++;if(panel.querySelector('[role=status]'))throw Error('Stale status on error')};
 window.combatRollDice=async(spec,label,d)=>{
   rolls++;started??=performance.now();return {rolls:[{value:d.kind==='body'?4:kind==='failed'?15:7}]};
 };
 window.combatPayForSpell=async()=>{paid++;await wait(190);paidAt=performance.now();};
 window.dbJson=async(path,o)=>{
   writes++;const body=JSON.parse(o.body);
   if(path.startsWith('combatants?')){
     await wait(180);
     if(kind==='conflict')return [];
     confirmedAt=performance.now();
     return [{id:'b',current_kp:body.current_kp,status:'active'}];
   }
   if(path.startsWith('combat_actions?')&&body.status==='resolving')return [{id:'action'}];
   if(path.startsWith('combat_actions?'))await wait(180);
   if(path==='combat_log')await wait(50);
 };
 const invoke=()=>kind==='attack'?rollCombatAttack('a','b'):kind==='magic'?combatMagicButton(null,'a'):
   ['parry','failed'].includes(kind)?chooseCombatParry('b','action','test'):declineCombatParry('b','action');
 let done=false;
 const task=Promise.all([invoke(),invoke()]).finally(()=>done=true);
 for(let i=0;i<130&&!done;i++){
   await frame();
   const note=panel.querySelector('[role=status]');
   if(!note)continue;
   const box=note.getBoundingClientRect();
   if(!note.checkVisibility()||!box.width||!box.height||box.top<0||box.left<0||box.right>innerWidth+1||
      box.bottom>innerHeight||!panel.querySelector('button').inert||!aleaCombatFeedback.locked)throw Error('Panel or lock '+kind+' '+JSON.stringify(box));
   if(!confirmedAt&&target.current_kp!==9)throw Error('Early HP');
   if(note.innerText.includes('KP sparade')&&!confirmedAt)throw Error('Early save');
   if(first==null){first=Math.round(performance.now()-started);if(paidAt||confirmedAt)throw Error('Late feedback');}
   seen.add(note.firstChild.textContent);
 }
 await task;
 if(panel.querySelector('[role=status]')||panel.querySelector('button').inert||aleaCombatFeedback.current)throw Error('Cleanup');
 const expected={attack:[1,2],magic:[1,3],parry:[1,4],failed:[2,6],damage:[1,3],conflict:[1,1]}[kind];
 if(fast)expected[1]={attack:1,parry:3,failed:3,damage:1,conflict:1}[kind];
 if(warmed!==Number(['conflict','failed','damage'].includes(kind))||
    timings.length!==Number(!!confirmedAt)||timings.some(t=>t.name!=='damage'||t.ms<(fast?170:390)))
   throw Error(JSON.stringify({kind,warmed,timings}));
 if(first==null||rolls!==expected[0]||writes!==expected[1]||paid!==Number(kind==='magic')||
    errors!==Number(kind==='conflict')||Boolean(confirmedAt)!==['damage','failed'].includes(kind))
    throw Error(JSON.stringify({kind,first,errors,rolls,writes,paid,seen:[...seen]}));
 if(kind==='failed'&&![...seen].some(x=>x.includes('Misslyckat')))throw Error('Missing parry outcome');
 return {kind,fast,writes,first,timings,seen:[...seen]};
};
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    for width,height in [(1440,920),(390,844)]:
        context=browser.new_context(offline=True,service_workers='block',viewport={'width':width,'height':height})
        context.route('**/*',lambda route:route.abort())
        page=context.new_page()
        page.route('https://offline.invalid/',lambda route:route.fulfill(content_type='text/html',body=html))
        page.goto('https://offline.invalid/')
        for css in ['src/styles/app.css']+['features/combat/'+k+'.css' for k in ['attack-participants','desktop-tight','duel-frames']]:
            page.add_style_tag(content=re.sub(r'url\([^)]*\)','none',Path(css).read_text()))
        page.add_script_tag(content=src)
        page.add_script_tag(content=Path('features/map/melee-decision.js').read_text().replace('export function ', 'function '))
        page.add_script_tag(content=ui+'\n'+fixture)
        for kind in ['attack','parry','failed','damage','magic','conflict']:
            for fast in ([False] if kind=='magic' else [False, True]):
                print(width,page.evaluate('k=>window.run(k)',[kind,fast]),flush=True)
        context.close()
    browser.close()
