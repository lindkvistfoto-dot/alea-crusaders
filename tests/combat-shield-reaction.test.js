import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
const source=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const range=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
function harness({primary,extra=[],hasWeapon=true,shield=true,moved=false,confirmed=false,durability=null,rolls=[],parrySuccess=true,fullDamage=false}={}){
 const defender={id:'astrid',name_snapshot:'Astrid',state:{}};
 const attacker={id:'skeleton',name_snapshot:'Skelettvakt',state:{}};
 const activeCombat={id:'battle',round_number:4,status:'active',active_actor_id:'astrid'};
 const options=[...(shield?[{key:'shield:medium',kind:'shield',fv:13,name:'Medelstor sköld',abs:durability?.abs}]:[]),
  ...(hasWeapon?[{key:'weapon:sword',kind:'weapon',fv:15,name:'Dödsbringaren'}]:[])];
 const incoming={id:'incoming',round_number:4,combatant_id:attacker.id,target_combatant_id:defender.id,action_type:'attack',status:'resolved',
  result:{attack_mode:'melee',success:true,awaiting_parry:true,full_damage:fullDamage}};
 const combatActions=[...(primary?[primary]:[]),...extra,incoming];
 const calls=[],prompts=[],dice=[];
 const ctx={defender,activeCombat,combatants:[defender,attacker],combatActions,crypto,console,
  combatCannotReact:()=>false,combatCannotAct:()=>false,combatCanManage:()=>true,combatMovementHasUsedMoreThanHalf:()=>moved,
  combatAvailableWeapons:()=>hasWeapon?[{id:'sword'}]:[],combatAttackWeaponOptions:()=>hasWeapon?[{id:'sword',name:'Dödsbringaren'}]:[],
  combatWeaponKey:item=>item.id,combatParryOptions:()=>options,combatIsOnBattlefield:()=>true,
  combatHideMagicResultPopup:()=>{},loadActiveCombat:async()=>{},window:{location:{origin:'https://development.alea-crusaders.pages.dev',search:'?atomic-kp-fixture=1'}},centralCampaignId:'campaign',
  combatNumber:(v,d)=>v??d,activeUser:()=>({id:'sl'}),combatExpertRoll:async()=>({roll:8,outcome:parrySuccess?'success':'fail',success:parrySuccess}),
  combatActionWeapon:()=>durability?.weapon,
  combatDamageBonusSpec:()=>durability?.bonus||{qty:0,sides:0,modifier:0,formula:'Ingen'},
  combatRollDice:async(specs,label)=>{dice.push({specs,label});return {rolls:[{value:rolls.shift()}]}},
  combatResolveHitLocation:async()=>({label:'Bröst'}),combatResolveDamage:async()=>({net_damage:2}),
  combatOutcomeLabel:v=>v,alert:m=>{throw Error(m)},askConfirm:async(...a)=>{prompts.push(a);return confirmed},
  dbJson:async(path,opts)=>{const body=JSON.parse(opts.body);calls.push({path,body});
    if(path==='combat_actions')combatActions.push(body);
    if(path.startsWith('combat_actions?id=eq.'))Object.assign(combatActions.find(row=>row.id===path.split('eq.').at(-1)),body);
    return [];
  }
 };
 runInNewContext(range('const COMBAT_PRIMARY_ACTIONS=', 'let combatWeaponSwitchCommitBusy=')+
  range('function combatPrimaryActionIsSpent(', '/* Alea reaction variant')+
  range('function combatLocalAtomicFixtureRequested(', 'async function combatRunLocalAtomicFixture(')+
  range('let combatParryConfirmBusy=', 'async function declineCombatParry')+
  range('function combatParseDamageFormula(', 'function combatDamageBonusSpec(')+
  range('async function combatRollGrossDamage(', 'function combatDamageResultHtml('),ctx);
 return {ctx,calls,prompts,dice,defender,incoming};
}
const row=(values={})=>({id:'primary',combatant_id:'astrid',round_number:4,slot_key:'primary',status:'resolved',
 action_type:'attack',source_data:{weapon_key:'sword'},...values});

test('one shield parry after a completed weapon attack leaves the attack untouched',async()=>{
 const primary=row();
 const {ctx,calls,defender,incoming}=harness({primary});
 expect(ctx.combatParryChoices(defender)).toMatchObject([{kind:'shield',slot:'shield_parry',fv:13}]);
 await ctx.chooseCombatParry(defender.id,incoming.id,'shield:medium');
 expect(calls[0]).toMatchObject({path:'combat_actions',body:{slot_key:'shield_parry',round_number:4,
  result:{reaction_to_action_id:'incoming'}}});
 expect(calls.every(call=>!call.path.includes('eq.primary'))).toBe(true);
 expect(primary).toEqual(row());
 expect(ctx.combatParryChoices(defender)).toEqual([]);
 ctx.activeCombat.round_number=5;
 expect(ctx.combatParryChoices(defender)).toMatchObject([{kind:'shield',slot:'shield_parry'},{kind:'weapon',slot:'primary'}]);
});
test('a shield parry before the attack reserves only its shield slot',async()=>{
 const {ctx,calls,defender,incoming}=harness();
 await ctx.chooseCombatParry(defender.id,incoming.id,'shield:medium');
 expect(calls[0].body.slot_key).toBe('shield_parry');
 expect(ctx.combatHasUnusedAction(defender)).toBe(true);
 expect(ctx.combatShieldReactionUsed(defender)).toBe(true);
 expect(ctx.combatParryChoices(defender)).toEqual([]);
 const count=calls.length;
 await ctx.chooseCombatPrimaryAction('astrid','spell_cast');
 expect(calls).toHaveLength(count);
 await ctx.chooseCombatPrimaryAction('astrid','attack');
 expect(calls.at(-1)).toMatchObject({path:'combat_actions',body:{slot_key:'primary',action_type:'attack'}});
});
test('no exception with a spell, bare fists, used weapon parry, no shield, or more than half movement',()=>{
 for(const args of [
  {primary:row({action_type:'spell'})},{primary:row({source_data:{weapon_key:'unarmed'}})},
  {primary:row({action_type:'parry'})},{primary:row(),shield:false},{primary:row(),moved:true}
 ]){
  const {ctx,defender}=harness(args);
  expect(ctx.combatParryChoices(defender)).toEqual([]);
 }
});
test('a different-round prepared spell requires confirmation before parry can replace it',async()=>{
 const planned=row({round_number:3,status:'planned',action_type:'spell',source_data:{casting_spell:true,spell_prepared:true,spell_name:'Eld'}});
 const cancelled=harness({primary:planned});
 await cancelled.ctx.chooseCombatParry('astrid','incoming','shield:medium');
 expect(cancelled.prompts[0][0]).toContain('Eld');
 expect(cancelled.calls).toEqual([]);
 expect(planned.status).toBe('planned');
 const approved=harness({primary:planned,confirmed:true});
 await approved.ctx.chooseCombatParry('astrid','incoming','shield:medium');
 expect(approved.calls[0]).toMatchObject({path:'combat_actions?id=eq.primary',body:{slot_key:'primary',action_type:'parry'}});
});
test('the owner confirms a specific preparation once and a stale reply cannot break its replacement',async()=>{
 const planned=row({round_number:3,status:'planned',action_type:'spell',source_data:{casting_spell:true,spell_key:'eld'}});
 const {ctx,calls,prompts}=harness({primary:planned});
 const consent=ctx.combatBreakKey(planned);
 planned.updated_at='new revision';
 await expect(ctx.chooseCombatParry('astrid','incoming','shield:medium',consent)).rejects.toThrow(/ändrats/);
 expect(calls).toEqual([]);
 await ctx.chooseCombatParry('astrid','incoming','shield:medium',ctx.combatBreakKey(planned));
 expect(prompts).toEqual([]);
 expect(calls[0].body.action_type).toBe('parry');
});
test.each(['success','fail'])('a %s spell cast in this round cannot be replaced by an attack',async(outcome)=>{
 const cast=row({round_number:2,action_type:'spell',result:{outcome,cast_round:4}});
 const {ctx,calls,defender}=harness({primary:cast});
 expect(ctx.combatChosenAction(defender)).toBeNull();
 expect(ctx.combatHasUnusedAction(defender)).toBe(false);
 await ctx.chooseCombatPrimaryAction('astrid','attack');
 expect(calls).toEqual([]);
 expect(cast.result).toEqual({outcome,cast_round:4});
});

test.each([
 ['3',4,[],0,null,false],['4',4,[],0,null,false],['7',4,[3],3,3,true],
 ['7',4,[4],3,4,false],['27',4,[20],23,20,true]
])('shield durability from raw damage %s vs ABS %s does not change KP',async(damage,abs,rolls,excess,roll,destroyed)=>{
 const {ctx,calls,dice,incoming}=harness({durability:{abs,weapon:{damage}},rolls});
 await ctx.chooseCombatParry('astrid','incoming','shield:medium');
 const durability={gross:Number(damage),abs,excess,threshold:Math.min(20,excess),roll,destroyed};
 expect(ctx.combatActions.find(row=>row.action_type==='parry').result.shield_durability).toMatchObject(durability);
 expect(incoming.result.parry.shield_durability).toMatchObject(durability);
 expect(incoming.result.damage).toBeUndefined();
 expect(calls.some(({path})=>path.startsWith('combatants')||path.startsWith('characters'))).toBe(false);
 expect(dice).toHaveLength(roll===null?0:1);
 expect(calls.find(c=>c.path==='combat_log').body.message.includes('totalförstörs')).toBe(destroyed);
 await ctx.chooseCombatParry('astrid','incoming','shield:medium');
 expect(dice).toHaveLength(roll===null?0:1);
});
test('maximum damage and SB count for shield durability, without an extra damage roll',async()=>{
 const {ctx,dice,incoming}=harness({durability:{abs:4,weapon:{damage:'1T6+1'},
  bonus:{qty:1,sides:4,modifier:0,formula:'1T4'}},fullDamage:true,rolls:[1]});
 await ctx.chooseCombatParry('astrid','incoming','shield:medium');
 expect(incoming.result.parry.shield_durability).toMatchObject({gross:11,threshold:7,destroyed:true});
 expect(dice.map(d=>d.label)).toEqual(['Sköldens tålighet · Medelstor sköld']);
});
test('no durability roll for failed shield parry or successful weapon parry',async()=>{
 for(const [key,parrySuccess] of [['shield:medium',false],['weapon:sword',true]]){
  const {ctx,dice,incoming}=harness({durability:{abs:4,weapon:{damage:'8'}},parrySuccess});
  await ctx.chooseCombatParry('astrid','incoming',key);
  expect(incoming.result.parry.shield_durability).toBeUndefined();
  expect(dice).toEqual([]);
  expect(incoming.result.damage?.net_damage).toBe(parrySuccess?undefined:2);
 }
});
test('database refuses a second shield reserve but allows the one primary attack and a new round',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create table combat_actions(combat_id text,combatant_id text,round_number int,slot_key text,status text)`);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261207112000_combat_shield_reaction_slot.sql',import.meta.url),'utf8'));
  const insert=(round,slot)=>db.query(`insert into combat_actions values ('fight','astrid',$1,$2,'resolved')`,[round,slot]);
  await insert(4,'primary');await insert(4,'shield_parry');
  await expect(insert(4,'shield_parry')).rejects.toThrow('combat_actions_one_shield_parry_per_round');
  await insert(5,'shield_parry');
 }finally{await db.close()}
},30000);
