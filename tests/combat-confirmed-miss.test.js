import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const attack=part('const combatSavingMisses=', 'function combatCanChoosePrimaryAction(')+part('const combatRollingAttacks=', 'function combatAttackExecutionHtml(');
const reads=part('async function combatLoadEffects(', 'function combatEffectDefinition(')+
 part('async function combatLoadAmmoSpends(', 'function combatAmmoSummaryHtml(');
function trial(){
 const actor={id:'a'},target={id:'b'},card={querySelector:()=>true,innerHTML:'planning'};
 const action={id:'action',combat_id:'fight',campaign_id:'game',round_number:2,status:'planned',action_type:'attack'};
 const patch=Promise.withResolvers(),log=Promise.withResolvers(),sent=Promise.withResolvers(),logging=Promise.withResolvers();
 const context={
  combatDiceBusy:false,combatants:[actor,target],combatCanManage:()=>true,combatChosenAction:()=>action,
  combatCannotAct:()=>false,combatIsActiveTurn:()=>true,combatActionDefinition:()=>({type:'attack'}),
  combatActionWeapon:()=>({name:'Test'}),combatPossibleAttackTargets:()=>new Map([['b',{mode:'melee'}]]),
  window:{},crypto,console:{warn:vi.fn(),error:vi.fn()},alert:vi.fn(),activeCombat:{id:'fight',campaign_id:'game',status:'active',round_number:2},
  centralCampaignId:'game',combatSelectedTargetId:'b',combatAttackFv:()=>12,combatStartMeleeFx:()=>null,
  combatDevelopmentWeaponSwing:()=>false,combatExpertRoll:vi.fn(async()=>({outcome:'fail',success:false,roll:15})),
  combatWeaponKey:()=>'',combatWeaponCategory:()=>'',combatAwardAttackErf:()=>null,
  combatOutcomeLabel:()=>'',combatHideMagicResultPopup:()=>{},loadActiveCombat:vi.fn(),$:()=>card,
  combatAttackPanelHtml:()=>action.result.outcome,
  dbJson:vi.fn((path,opts)=>{
   const body=JSON.parse(opts.body);
   if(path==='combat_log'){logging.resolve(body);return log.promise}
   sent.resolve({id:action.id,...body});return patch.promise;
  })
 };
 runInNewContext(attack+reads,context);
 return {context,card,action,patch,log,sent,logging,go:()=>context.rollCombatAttack('a','b')};
}
describe('GM confirmed attack and board refresh',()=>{
 it('shows a confirmed miss before the log resolves, without a second roll or an early reload',async()=>{
  const t=trial(),done=t.go(),row=await t.sent.promise;
  expect(t.card.innerHTML).toBe('planning');
  expect(t.context.dbJson.mock.calls[0][1].headers.Prefer).toBe('return=representation');
  await t.go(); expect(t.context.combatExpertRoll).toHaveBeenCalledTimes(1);
  t.patch.resolve([row]);const entry=await t.logging.promise;
  expect(entry.details).toMatchObject({roll:15,fv:12,success:false,awaiting_parry:false});
  expect(t.card.innerHTML).toBe('fail');expect(t.context.loadActiveCombat).not.toHaveBeenCalled();
  t.log.resolve();await done;expect(t.context.loadActiveCombat).toHaveBeenCalledOnce();
  expect(t.context.dbJson).toHaveBeenCalledTimes(2);
 });
 it.each(['combat','target','actor','access','resolution'])('never previews a stale %s',async kind=>{
  const t=trial(),done=t.go(),row=await t.sent.promise;
  if(kind==='combat')t.context.activeCombat={...t.context.activeCombat,id:'other'};
  if(kind==='target')t.context.combatSelectedTargetId='other';
  if(kind==='actor')t.context.combatIsActiveTurn=()=>false;
  if(kind==='access')t.context.combatCanManage=()=>false;
  if(kind==='resolution')row.result.resolution_id='other';
  t.patch.resolve([row]);t.log.resolve();await done;
  expect(t.card.innerHTML).toBe('planning');expect(t.action.status).toBe('planned');
 });
 it('refreshes without a duplicate log if a competing request already resolved the attack',async()=>{
  const t=trial(),done=t.go();await t.sent.promise;t.patch.resolve([]);await done;
  expect(t.context.dbJson.mock.calls[0][0]).toContain('&status=eq.planned');
  expect(t.card.innerHTML).toBe('planning');expect(t.context.dbJson).toHaveBeenCalledOnce();
  expect(t.context.loadActiveCombat).toHaveBeenCalledOnce();
 });
 it('does not present a rejected update or record a phantom attack',async()=>{
  const t=trial(),done=t.go();await t.sent.promise;t.patch.reject(Error('denied'));await done;
  expect(t.card.innerHTML).toBe('planning');expect(t.context.dbJson).toHaveBeenCalledOnce();
 });
 it('keeps a confirmed miss if the log fails and never rerolls it',async()=>{
  const t=trial(),done=t.go();t.patch.resolve([await t.sent.promise]);await t.logging.promise;
  t.log.reject(Error('offline'));await done;await t.go();
  expect(t.context.alert).toHaveBeenCalledWith(expect.stringContaining('sparat'));
  expect(t.context.combatExpertRoll).toHaveBeenCalledOnce();
 });
 it('loads four independent resources together and discards late results from another battle',async()=>{
  const {context:c}=trial(),gate=Promise.withResolvers();
  c.dbJson=vi.fn(()=>gate.promise);c.combatAmmoSpends=[];c.combatActiveEffects=[];
  const done=Promise.all([c.combatLoadEffects(),c.combatLoadAmmoSpends()]);
  expect(c.dbJson.mock.calls.map(([url])=>url.split('?')[0])).toEqual(['rule_effects','combatant_effects','combat_area_effects','combat_ammunition_spends']);
  c.activeCombat={id:'other'};gate.resolve(['obsolete']);await done;
  expect(c.combatAmmoSpends).toEqual([]);expect(c.combatActiveEffects).toEqual([]);
 });
 it('keeps the ammunition read GM-only',async()=>{
  const {context:c}=trial();c.combatCanManage=()=>false;c.dbJson=vi.fn(async url=>[url.split('?')[0]]);
  await Promise.all([c.combatLoadEffects(),c.combatLoadAmmoSpends()]);
  expect(c.dbJson).toHaveBeenCalledTimes(3);expect(c.combatActiveEffects).toEqual(['combatant_effects']);
  expect(c.combatAreaEffects).toEqual(['combat_area_effects']);expect(c.combatAmmoSpends).toEqual([]);
 });
});

function development(){
 const t=trial(),button={hidden:false,isConnected:true,before:vi.fn()};
 const note={setAttribute:vi.fn(),remove:vi.fn()};
 t.context.window.ALEA_SUPABASE_CONFIG={name:'development'};
 t.context.document={createElement:()=>note};
 t.card.querySelector=()=>button;
 return {...t,button,note}
}
describe('tentative local miss in DEV',()=>{
 it('keeps the original action planned and input locked until the exact PATCH response',async()=>{
  const t=development(),done=t.go(),row=await t.sent.promise;
  expect(t.button.before).toHaveBeenCalledWith(t.note);
  expect(t.note.textContent).toContain('Preliminärt · Misslyckat slag · T20 15 mot FV 12');
  expect(t.button.hidden).toBe(true);
  expect(t.context.combatMissPending(t.context.combatants[0])).toBe(true);
  expect(t.action.status).toBe('planned');expect(t.action.result).toBeUndefined();
  t.patch.resolve([row]);await t.logging.promise;
  expect(t.note.remove).toHaveBeenCalledOnce();expect(t.card.innerHTML).toBe('fail');
  t.log.resolve();await done;
 });
 it('restores input without a result or log on access denial',async()=>{
  const t=development(),done=t.go();await t.sent.promise;
  t.patch.reject(Object.assign(Error('forbidden'),{status:403}));await done;
  expect(t.button.hidden).toBe(false);expect(t.note.remove).toHaveBeenCalledOnce();
  expect(t.context.combatMissPending(t.context.combatants[0])).toBe(false);
  expect(t.action.status).toBe('planned');expect(t.context.dbJson).toHaveBeenCalledOnce();
 });
 it('recovers the exact acknowledged row after a lost response without writing twice',async()=>{
  const t=development(),done=t.go(),row=await t.sent.promise;
  t.context.dbJson.mockResolvedValueOnce([row]);
  t.patch.reject(Object.assign(Error('timeout'),{status:504}));
  await t.logging.promise;t.log.resolve();await done;
  expect(t.context.dbJson.mock.calls.map(([,opt])=>opt?.method)).toEqual(['PATCH',undefined,'POST']);
  expect(t.context.combatExpertRoll).toHaveBeenCalledOnce();expect(t.action.result.roll).toBe(15);
 });
 it('can retry the same uncommitted payload with consent, without a new roll',async()=>{
  const t=development(),done=t.go(),row=await t.sent.promise;
  t.context.askConfirm=vi.fn(async()=>true);
  t.context.dbJson.mockResolvedValueOnce([t.action]).mockResolvedValueOnce([row]);
  t.patch.reject(Object.assign(Error('timeout'),{name:'TimeoutError'}));
  await t.logging.promise;t.log.resolve();await done;
  expect(t.context.dbJson.mock.calls[2]).toEqual(t.context.dbJson.mock.calls[0]);
  expect(t.context.askConfirm).toHaveBeenCalledOnce();expect(t.context.combatExpertRoll).toHaveBeenCalledOnce();
 });
 it('does not retry after a turn change or log a conflicting outcome',async()=>{
  const t=development(),done=t.go();await t.sent.promise;
  t.context.askConfirm=async()=>{t.context.combatIsActiveTurn=()=>false;return true};
  t.context.dbJson.mockResolvedValueOnce([t.action]);
  t.patch.reject(Object.assign(Error('timeout'),{status:504}));await done;
  expect(t.context.dbJson).toHaveBeenCalledTimes(2);expect(t.button.hidden).toBe(false);
 });
 it('skips the local preview outside development',async()=>{
  const t=development();t.context.window.ALEA_SUPABASE_CONFIG.name='live';
  const done=t.go(),row=await t.sent.promise;
  expect(t.button.before).not.toHaveBeenCalled();t.patch.resolve([row]);t.log.resolve();await done;
 });
});
