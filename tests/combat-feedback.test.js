import {afterEach,expect,it,vi} from 'vitest';
import {combatFeedback} from '../features/map/combat-feedback.js';
import {installPlayerTurns} from '../features/map/adventure-player-turns.js';

function setup(options){
  const controls=[{inert:false},{inert:true}],turn={inert:false};
  const action={id:'a',status:'planned'},fight={status:'active',active_actor_id:'a',round_number:3};
  let node;
  const panel={isConnected:true,children:controls,prepend(n){node=n;},
    ownerDocument:{querySelector:()=>turn,createElement:()=>({
      setAttribute(){},append(a,b){this.firstChild=a;this.lastChild=b;},remove(){node=null;}
    })}};
  const live={actions:[action],panel,fight,owner:'gm'};
  const feedback=combatFeedback(()=>live,options);
  const op=feedback.begin(action);
  return {feedback,op,live,action,controls,turn,text:()=>node?node.firstChild.textContent+' '+node.lastChild.textContent:''};
}
it.each([['attack','Anfall'],['magic','Magi'],['antimagic','Antimagi'],['parry','Parering'],['shield','Sköldparering']])(
  'shows only the rolled %s outcome and restores previous input state', (kind,label)=>{
    const t=setup();
    t.op.roll({kind},'success',7,11,null);
    expect(t.text()).toContain('Preliminärt · '+label+' · Lyckat slag');
    expect(t.text()).toContain('T20 7 mot FV 11');
    expect(t.text()).not.toMatch(/effekten|död|stoppas|sparade|KP|PSY/i);
    expect(t.feedback.begin(t.action)).toBeUndefined();
    expect(t.feedback.locked&&t.turn.inert&&t.controls[0].inert).toBe(true);
    expect(t.action).toEqual({id:'a',status:'planned'});
    t.op.finish();
    expect(t.text()).toBe('');
    expect(t.controls.map(b=>b.inert)).toEqual([false,true]);
    expect(t.turn.inert).toBe(false);
  });
it('keeps the existing miss and fumble presentations, and preserves confirmation dice',()=>{
  const t=setup();
  for(const name of ['fail','fumble'])t.op.roll({kind:'attack',attackMode:'melee'},name,18,11);
  expect(t.text()).toBe('');
  t.op.roll({kind:'attack'},'perfect',1,11,2);
  expect(t.text()).toContain('Kontroll 2');
});
it('does not announce an HP change before a matching response for the correct target',()=>{
  const t=setup(),target={id:'b',current_kp:3,name_snapshot:'Test'};
  t.op.location('Höger arm');expect(t.text()).toContain('Höger arm');
  t.op.damage(target,5);
  expect(t.text()).toContain('Preliminärt · 5');
  for(const row of [undefined,{id:'x',current_kp:0},{id:'b',current_kp:1}]){
    t.op.saved(target,row,3,0);
    expect(t.text()).not.toMatch(/→|sparade/i);
  }
  t.op.saved(target,{id:'b',current_kp:0},3,0);
  expect(t.text()).toContain('3 → 0 KP');
  expect(target.current_kp).toBe(3);
  t.op.clear();expect(t.text()).toBe('');
});
it.each(['owner','actor','round','fight','status','action','panel'])('discards late feedback after a changed %s',change=>{
  const t=setup(),v=t.live;
  t.op.location('Huvud');
  if(change==='owner')v.owner='different';
  if(change==='actor')v.fight.active_actor_id='b';
  if(change==='round')v.fight.round_number++;
  if(change==='fight')v.fight={...v.fight};
  if(change==='status')v.fight.status='completed';
  if(change==='action')v.actions=[{...t.action}];
  if(change==='panel')v.panel.isConnected=false;
  t.op.damage({name_snapshot:'B'},2);
  expect(t.text()).toBe('');expect(t.feedback.locked).toBe(false);
});
it('keeps a superseded callback from changing the next action',()=>{
  const t=setup();
  t.feedback.stop();const newer=t.feedback.begin(t.action);
  newer.roll({kind:'parry'},'fail',16,9);
  t.op.location('Huvud');t.op.finish();
  expect(t.text()).toContain('Misslyckat slag');
  expect(t.feedback.current).toBe(newer);
});
it('leaves the game usable after a failed presentation',()=>{
  const t=setup();
  t.live.panel.prepend=()=>{throw Error('Detached');};
  t.op.location('Arm');expect(t.turn.inert).toBe(false);
  expect(t.feedback.locked).toBe(false);
});

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
async function viewer(quickFeedback=true){
  vi.useFakeTimers();
  const win={addEventListener(){}},actor={id:'a',name_snapshot:'A'},label={};
  const globals={window:win,document:{hidden:false,querySelector:()=>({
    querySelector:q=>q==='[data-turn-status]'?label:null}),getElementById:()=>null},
    combatPendingParryOpportunity:()=>null,combatPendingAntimagic:()=>null,combatActiveActor:()=>actor,
    activeCombat:{id:'f',round_number:1},combatants:[actor],combatChosenAction:()=>({id:'action'}),
    renderCombat:vi.fn(),combatCloseRowActionMenu:vi.fn(),combatPlayerSyncBusy:false,combatPollPlayerView:vi.fn()};
  for(const [k,v] of Object.entries(globals))vi.stubGlobal(k,v);
  let sent=0,done=false,stateReads=0;
  const state=()=>({version:'v',owned:['a'],active:'a',round:1,summons:[],ticket:sent?'mine':null,
    busy:!!sent&&!done,board:done?'after':'before',result:done?'done':null});
  const turns=installPlayerTurns({id:'f',active:true,gm:false},async(name,p)=>{
    if(p.operation==='state'){stateReads++;return state();}
    if(p.operation==='send'){sent++;return {ticket:'mine'};}
    throw Error('Unexpected call');
  },{quickFeedback});
  await turns.start();
  let finished=false;
  const action=win.rollCombatAttack('a','b').then(ok=>{finished=ok;});
  await vi.advanceTimersByTimeAsync(1);
  return {label,action,turns,win,actor,finish(){done=true;},state,
    finished:()=>finished,reads:()=>stateReads,sent:()=>sent};
}
it('ends the player wait on an authorised decision without another 400 ms pause',async()=>{
  const v=await viewer();
  expect(v.turns.camera).toEqual({id:'action',phase:'attack',target:'b'});
  expect(v.label.textContent).toContain('Anfall');
  expect(v.turns.can(v.actor)).toBe(false);
  await v.win.rollCombatAttack('a','b');expect(v.sent()).toBe(1);
  v.finish();await v.turns.refresh();await vi.advanceTimersByTimeAsync(1);
  expect(v.finished()).toBe(true);expect(v.reads()).toBe(3);
  expect(v.turns.camera).toBeNull();
  expect(v.label.textContent).not.toContain('Inväntar');
  v.turns.stop();
});
it('never accepts a supplied or unrelated ticket as final',async()=>{
  const v=await viewer();
  await v.turns.accept({...v.state(),ticket:'other',busy:false,result:'done'});
  await vi.advanceTimersByTimeAsync(1);expect(v.reads()).toBe(2);
  await v.turns.accept({...v.state(),busy:false,result:'done'});
  await vi.advanceTimersByTimeAsync(1);
  expect(v.reads()).toBe(3);expect(v.finished()).toBe(false);
  expect(v.turns.can(v.actor)).toBe(false);v.turns.stop();await v.action;
});
it.each([false,true])('retains the polling fallback and a single submission, quick=%s',async quick=>{
  const v=await viewer(quick);v.finish();
  await vi.advanceTimersByTimeAsync(398);expect(v.finished()).toBe(false);
  await vi.advanceTimersByTimeAsync(2);
  expect(v.finished()).toBe(true);expect(v.sent()).toBe(1);
  expect(v.reads()).toBe(3);v.turns.stop();
});

it('backs off on a long player ticket and wakes immediately on a confirmed reply',async()=>{
  const v=await viewer();
  await vi.advanceTimersByTimeAsync(26000);
  expect(v.finished()).toBe(false);
  expect(v.sent()).toBe(1);
  // Includes startup, initial state and periodic connection checks.
  expect(v.reads()).toBeLessThanOrEqual(20);
  v.finish();
  await v.turns.refresh();
  await vi.advanceTimersByTimeAsync(1);
  expect(v.finished()).toBe(true);
  expect(v.sent()).toBe(1);
  v.turns.stop();
  await v.action;
});

it('keeps the input lock without giving away queued results',()=>{
  const t=setup({independentDice:true});
  t.op.roll({kind:'attack'},'success',7,11,null);
  t.op.location('Höger arm');
  t.op.damage({name_snapshot:'Målet'},5);
  expect(t.text()).toBe('Handling pågår Inväntar bekräftelse');
  expect(t.turn.inert).toBe(true);
  t.op.finish();
  expect(t.turn.inert).toBe(false);
});
