import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';

const source=readFileSync('legacy/app.js','utf8');
const tray=source.slice(source.indexOf('const DICE_SIDES='),source.indexOf('// Session restoration can finish'));
function setup(...draws){
 const elements=new Map();
 function element(){
  const classes=new Set(['hidden']);
  return {classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),
   contains:k=>classes.has(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k)},
   dataset:{},remove(){elements.delete(this.id)},closest(){return this},removeAttribute(){},querySelector:()=>({})};
 }
 function $(id){
  if(id==='trayPlate')return elements.get(id);
  if(!elements.has(id))elements.set(id,element());
  return elements.get(id);
 }
 $('view').classList.remove('hidden');
 $('diceTypes').children=Array.from({length:8},element);
 $('diceStage').parentElement={append:plate=>elements.set(plate.id,plate)};
 const actor={_dbId:'A',identity:{namn:'Astrid'},skills:[{name:'Klättra',fv:12}],
  live:{PSY:3},spells:[{name:'Eld',fv:10}]};
 const journal=vi.fn(),roll=vi.fn(),rng=vi.fn(bytes=>{
  if(!draws.length)throw Error('Unexpected reroll');
  bytes[0]=draws.shift()-1;
 });
 const env={document:{createElement:element},$,console:{warn:vi.fn()},crypto:{getRandomValues:rng},
  current:actor,chars:[actor],centralCampaignId:'campaign',activeUser:()=>({name:'SL'}),
  aleaJournalRecord:journal,aleaDiceMax:{open:vi.fn(),close:vi.fn(),selection:vi.fn(),roll},
  escAttr:String,findRuleSkill:()=>null,findRuleSpell:()=>({spell_key:'eld'}),
  dbJson:vi.fn(async()=>[{awarded:1,new_erf:4}]),erfItemKey:()=> 'climb',rememberCurrentErfAward:vi.fn(),
  localStorage:{setItem:vi.fn()},save:vi.fn(),renderQuickOnly:vi.fn(),askConfirm:vi.fn()};
 env.window=env;
 runInNewContext(tray,env);
 return {env,$,actor,journal,roll,rng}
}

it('journals one mixed throw before animation and never rerolls on a failed renderer',async()=>{
 const {env,$,journal,roll,rng}=setup(2,5,4,6,8,7,12,17,100);
 env.openDice();env.clearDiceSelection();
 for(const s of [3,3,4,6,8,10,12,20,100])env.changeDieCount(s,1);
 let reject;
 roll.mockImplementationOnce(()=>new Promise((_,fail)=>{reject=fail}));
 const pending=env.rollSelectedDice();
 expect(journal).toHaveBeenCalledBefore(roll);
 const {details,chronicle}=journal.mock.calls[0][0];
 expect(chronicle).toMatchObject({character_id:'A',campaign_id:'campaign'});
 expect(details.rolls.map(r=>r.value)).toEqual([1,3,4,6,8,7,12,17,100]);
 expect(details.rolls[1]).toMatchObject({sides:3,sourceSides:6,sourceValue:5});
 expect(details.total).toBe(158);
 expect(roll).toHaveBeenCalledWith(details.rolls);
 expect($('diceResult').hidden).toBe(true);
 await env.rollSelectedDice();
 reject(Error('Lost GPU'));
 await pending;
 expect($('diceResult').hidden).toBe(false);
 expect($('diceResult').innerHTML).toContain('data-roll-index="8"');
 expect($('diceResult').innerHTML).toContain('Totalt: 158');
 expect($('rollDiceBtn').disabled).toBe(false);
 expect(journal).toHaveBeenCalledOnce();
 expect(rng).toHaveBeenCalledTimes(9);
});

it('preserves free selection during quick rolls and rejects real rolls during inspection',async()=>{
 const {env,$,journal,rng}=setup(11,5,1);
 env.openDice();env.clearDiceSelection();env.changeDieCount(6,2);
 env.aleaDiceMax.inspecting=true;
 await env.quickRollSingleDie(12);await env.rollSelectedDice();
 expect(rng).not.toHaveBeenCalled();
 env.aleaDiceMax.inspecting=false;
 await env.quickRollSingleDie(12);
 expect(journal.mock.calls[0][0].details.total).toBe(11);
 expect($('diceSelectionSummary').textContent).toBe('2 × T6');
 delete env.aleaDiceMax;
 await env.rollSelectedDice();
 expect(journal.mock.calls[1][0].details.total).toBe(6);
 env.closeDice();
 expect($('view').classList.contains('hidden')).toBe(false);
});

it('resolves and submits skill checks and ERF once, then plays the two T20s in order',async()=>{
 const {env,$,journal,roll,rng}=setup(1,8,3);
 let release;
 roll.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}));
 const pending=env.rollSkill(0);
 expect(journal.mock.calls[0][0]).toMatchObject({event_type:'skill',outcome:'perfect',details:{first:1,confirmation:8}});
 expect(env.dbJson).toHaveBeenCalledBefore(roll);
 expect(JSON.parse(env.dbJson.mock.calls[0][1].body)).toMatchObject({p_character_id:'A',p_amount:4});
 expect(roll).toHaveBeenCalledOnce();
 expect($('trayPlate').textContent).toBe('Klättra · FV 12');
 await env.quickRollSingleDie(6);await env.rollSelectedDice();
 release();await pending;
 expect(roll.mock.calls.map(([r])=>r[0].value)).toEqual([1,8]);
 expect($('trayPlate').textContent).toContain('Kontrollslag');
 expect($('trayPlate').dataset.outcome).toBe('perfect');
 expect($('diceResult').innerHTML).toContain('PERFEKT SLAG');
 expect(rng).toHaveBeenCalledTimes(3);
 expect(journal).toHaveBeenCalledOnce();
 expect(env.dbJson).toHaveBeenCalledOnce();
});

it('deducts PSY and records a spell before playback, protecting the final point from double spending',async()=>{
 const {env,actor,journal,roll}=setup(11,8);
 await env.rollSpell(0,2);
 expect(actor.live.PSY).toBe(1);
 expect(env.save).toHaveBeenCalledBefore(roll);
 expect(journal).toHaveBeenCalledBefore(roll);
 expect(journal.mock.calls[0][0]).toMatchObject({event_type:'spell',outcome:'fail',details:{psy_before:3,psy_after:1,roll:11}});
 let answer;
 env.askConfirm.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve}));
 const pending=env.rollSpell(0,1);
 await env.rollSelectedDice();await env.rollSpell(0,1);
 expect(env.askConfirm).toHaveBeenCalledOnce();
 answer(false);await pending;
 expect(actor.live.PSY).toBe(1);
 expect(journal).toHaveBeenCalledOnce();
 env.askConfirm.mockResolvedValueOnce(true);
 await env.rollSelectedDice();
 expect(actor.live.PSY).toBe(0);
 expect(journal.mock.calls[1][0]).toMatchObject({outcome:'success',details:{psy_before:1,psy_after:0}});
 await env.rollSelectedDice();
 expect(journal).toHaveBeenCalledTimes(2);
});

it('drops stale spell approvals and stale playback callbacks on return to a new tray',async()=>{
 const {env,$,actor,journal,roll}=setup(20,19,7);
 let answer,release;
 env.askConfirm.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve}));
 const spell=env.rollSpell(0,3);
 env.closeDice();env.openDice();
 answer(true);await spell;
 expect(actor.live.PSY).toBe(3);
 expect(journal).not.toHaveBeenCalled();
 roll.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}));
 const first=env.rollSkill(0);
 env.closeDice();env.openDice();
 await env.quickRollSingleDie(10);
 release();await first;
 expect(roll.mock.calls.map(([r])=>r[0].value)).toEqual([20,7]);
 expect($('diceResult').innerHTML).toContain('T10 · 7');
});

it('borrows a T20 for a skill without resetting the player’s free dice or charging a different character',async()=>{
 const {env,$,journal}=setup(13);
 env.openDice();env.clearDiceSelection();env.changeDieCount(12,2);env.closeDice();
 await env.rollSkill(0);
 expect($('diceSelectionSummary').textContent).toBe('1 × T20');
 expect(journal.mock.calls[0][0]).toMatchObject({event_type:'skill',outcome:'fail',details:{first:13,confirmation:null}});
 env.current={_dbId:'B'};
 await env.rollSelectedDice();
 expect(journal).toHaveBeenCalledOnce();
 env.closeDice();env.openDice();
 expect($('diceSelectionSummary').textContent).toBe('2 × T12');
});
