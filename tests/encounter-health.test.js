import {describe,it,expect} from 'vitest';
import {frameReports,healthMonitor,mergeIndicators} from '../features/map/encounter-health.js';
describe('encounter health',()=>{
 it('calibrates skew, retains failed batches and never consumes newer receipts',()=>{
   let t=20000;const r=frameReports(()=>t);
   const first=r.prepare();t+=40;first.finish({accepted:true,clock:1020});
   r.frame({revision:2});const send=r.prepare();
   expect(send.report.frames).toEqual([{key:'r2',at:1040}]);
   send.finish({accepted:false,clock:1040});
   expect(r.prepare().report.frames).toHaveLength(1);
   r.frame({logId:5});send.finish({accepted:true,clock:1040});
   expect(r.prepare().report.frames[0].key).toBe('l5');
   t+=16001;expect(r.healthy).toBe(false);
 });
 it('detects missed, slow, recovered and disconnected viewers without counting history before join',()=>{
   let t=0;const m=healthMonitor(()=>t),player=()=>m.snapshot().players[0];
   const beat=frames=>m.receipt({user:'u',connected:true,frames});
   m.status('SUBSCRIBED');m.cue({revision:1});beat([]);
   t++;m.cue({revision:2,sentAt:t});t+=7100;
   expect(player()).toMatchObject({problem:true,missing:1});
   beat([{key:'r2',at:402}]);expect(player().late).toBe(1);
   m.cue({cueId:'turn',sentAt:t});beat([{key:'turn',at:t+100}]);
   expect(player()).toMatchObject({problem:false,ms:100,missing:0});
   t+=17000;expect(player().stale).toBe(true);
   m.clear();expect(m.snapshot().players).toEqual([]);
 });
 it('reconciles older commits, edits and removals in ID order',()=>{
   expect(mergeIndicators([{id:9},{id:7},{id:3}],{tags:{2:'a',3:'b',7:'c'},
     changed:[{id:2},{id:7,undo:true}]})).toEqual([{id:2},{id:3},{id:7,undo:true}]);
   expect(()=>mergeIndicators([],{tags:{1:'x'},changed:[]})).toThrow();
 });
});
it('limits empty broadcasts but sends state changes, frames and heartbeats',()=>{
  let t=1000;const r=frameReports(()=>t);
  const accept=()=>{const out=r.prepare();out.finish({accepted:true,clock:t});return out.report;};
  expect(accept()).toBeTruthy();
  t+=5000;expect(accept()).toBeNull();
  t+=5000;expect(accept()).toBeTruthy();
  r.status('SUBSCRIBED');r.board(true);expect(accept().connected).toBe(true);
  r.frame({revision:37});expect(accept().frames[0].key).toBe('r37');
  r.board(false);expect(accept().connected).toBe(false);
  r.fail();expect(accept()).toBeTruthy();
});

it('records a calibrated server estimate only after a clock sample',()=>{
  let t=1000;const r=frameReports(()=>t);
  expect(r.serverTime(t)).toBeNull();
  const first=r.prepare();t+=40;first.finish({accepted:true,clock:2020});
  expect(r.serverTime(1050)).toBe(2050);
});

it('requires calibrated times from the same viewers for the same cue, including a late viewer',()=>{
  let t=1000;
  const m=healthMonitor(()=>t,true);
  const send=(user,frames=[])=>m.receipt({user,connected:true,frames});
  m.cue({kind:'dice',revision:1,sentAt:t});
  expect(m.snapshot().delivery).toEqual({});
  send('a');send('b');
  m.cue({kind:'dice',revision:2,sentAt:t});
  m.cue({kind:'dice',revision:2,sentAt:t});
  m.cue({kind:'loss',logId:1,sentAt:t});
  send('a',[{key:'r2',at:t+100},{key:'l1',at:t+300}]);
  send('b',[{key:'l1',at:t+105}]);send('c');
  expect(m.snapshot().delivery).toEqual({dice:{complete:0,total:1,late:0,max:null},
    loss:{complete:1,total:1,late:0,max:300}});
  t+=17000;
  for(const at of [null,999]){
    send('b',[{key:'r2',at}]);
    expect(m.snapshot().delivery.dice.complete).toBe(0);
  }
  send('b',[{key:'r2',at:1420}]);
  expect(m.snapshot().delivery.dice).toEqual({complete:1,total:1,late:1,max:420});
  t+=44000;expect(m.snapshot().delivery).toEqual({});
});

it('keeps GM queue, request and damage timings separate, local and bounded',()=>{
  let t=1;
  const m=healthMonitor(()=>t,true);
  m.timing('roll',300);m.timing('queue',32);m.timing('damage',1900);m.timing('roll',542);
  m.timing('damage',NaN);m.timing('queue',-2);m.timing('unexpected',1);
  expect(m.snapshot().local).toEqual({roll:{count:2,max:542,late:1},
    queue:{count:1,max:32,late:0},damage:{count:1,max:1900,late:1}});
  t+=60001;expect(m.snapshot().local).toEqual({});
  m.timing('roll',52);m.clear();expect(m.snapshot().local).toEqual({});
  expect(healthMonitor().snapshot()).not.toHaveProperty('local');
});
