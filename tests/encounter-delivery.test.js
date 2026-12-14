import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {boardDelivery,artDue,refreshCoverage,playerTurnPreview} from '../features/map/encounter-delivery.js';
import {encounterStream} from '../features/map/adventure-live.js';
import {summarizeDelivery} from '../scripts/encounter-delivery-probe.mjs';

const wire=vi.hoisted(()=>({}));
vi.mock('../features/map/realtime.js',()=>({
  createMapRealtime(o){wire.signal=o.onRevision;wire.reconnect=o.onRefresh;return {start(){},stop(){}};}
}));
vi.mock('../features/map/adventure-direct.js',async original=>({
  ...await original(),
  directChannel(o){wire.push=o.receive;return ()=>{};}
}));
beforeEach(()=>vi.useFakeTimers());
afterEach(()=>vi.useRealTimers());
async function fixture(deliver=vi.fn(()=>true),responsive=true){
  const read=vi.fn().mockResolvedValueOnce({revision:2,state:1,events:[]})
    .mockResolvedValue({revision:5,state:3,events:[]});
  const reload=vi.fn();
  const stream=encounterStream({read,deliver,reload,available:()=>true,token:()=>1,user:()=>1,responsive});
  await stream.start();
  return {read,deliver,reload,stop:stream.stop};
}
it('collects sibling signals after a private cue and reads one authorised board',async()=>{
  const f=await fixture();
  wire.push({kind:'turn',cueId:'a',sentAt:3});
  wire.signal({revision:3,state:2});
  await vi.advanceTimersByTimeAsync(28);
  wire.signal({revision:5,state:3});
  expect(f.read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(4);
  expect(f.read.mock.calls).toEqual([[null,null],[2,3]]);
  expect(f.reload).toHaveBeenCalledOnce();
  f.stop();
});
it('shortens a pending safety window without dropping the unconditional read',async()=>{
  const f=await fixture();wire.reconnect();
  await vi.advanceTimersByTimeAsync(12);
  wire.signal({revision:4,state:3});
  await vi.advanceTimersByTimeAsync(32);
  expect(f.read).toHaveBeenCalledTimes(2);f.stop();
});
it('keeps the normal non-DEV cadence and call signature',async()=>{
  const f=await fixture(vi.fn(),false);
  expect(wire.signal).toBeUndefined();
  wire.reconnect();await vi.advanceTimersByTimeAsync(219);
  expect(f.read.mock.calls).toEqual([[null]]);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.read.mock.calls[1]).toEqual([2]);f.stop();
});
it('skips contiguous displayed dice only and retains safety catch-up',async()=>{
  const f=await fixture();
  for(let n=3;n<=5;n++){
    wire.push({kind:'dice',revision:n,previous:n-1});wire.signal({state:1,revision:n});
  }
  await vi.advanceTimersByTimeAsync(5219);
  expect(f.read).toHaveBeenCalledOnce();expect(f.deliver).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  expect(f.read.mock.calls[1]).toEqual([2,null]);f.stop();
});
it('does not skip a rejected or missing cue',async()=>{
  const f=await fixture(()=>false);
  wire.push({kind:'dice',revision:3,previous:2});wire.signal({revision:3,state:1});
  await vi.advanceTimersByTimeAsync(0);
  expect(f.read).toHaveBeenCalledTimes(2);f.stop();
});
it('recovers gaps even when the last revision painted',async()=>{
  const f=await fixture();
  wire.push({kind:'dice',revision:4,previous:2});wire.signal({revision:4,state:1});
  await vi.advanceTimersByTimeAsync(220);
  expect(f.read).toHaveBeenCalledTimes(2);f.stop();
});
it('never runs a pending board read after leaving',async()=>{
  const f=await fixture();wire.signal({revision:4,state:2});f.stop();
  await vi.advanceTimersByTimeAsync(6000);expect(f.read).toHaveBeenCalledOnce();
});
const batch={state:3,turns:{}};
const view=()=>({key:'same',params:{figures:['visible']}});
const roster=new Set(['a','b','c']);
const turn=Object.freeze({kind:'turn',actor:'b',data:1});
const original=Object.freeze({status:'active',active_actor_id:'a'});
it('keeps the visual handoff through a slow read without granting the next turn',async()=>{
  const check=vi.fn(),preview=playerTurnPreview(true,check),wait=Promise.withResolvers();
  preview.show(turn,7);
  const response=preview.read(()=>wait.promise);
  await vi.advanceTimersByTimeAsync(1499);
  expect(check).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(7501);
  expect(check.mock.calls).toEqual([[7]]);
  expect(preview.current.until).toBeNull();
  expect(preview.rendered(original,1,roster,7)).toBe(turn);
  expect(original.active_actor_id).toBe('a');
  wait.resolve({fight:{...original,active_actor_id:'b'}});
  const board=await response;
  expect(preview.rendered(original,1,roster,7)).toBe(turn);
  expect(preview.rendered(board.fight,1,roster,7)).toBeUndefined();
  expect(preview.current).toBeNull();
});
it('rejects a pre-cue projection taken after the cue and accepts a fresh correction',async()=>{
  const preview=playerTurnPreview(true,vi.fn()),wait=Promise.withResolvers();
  const d=boardDelivery(view,()=>preview.read(()=>wait.promise));
  d.begin(3);
  preview.show(turn,7);
  let response;
  expect(d.use(batch,()=>{response=d.take();})).toBe(true);
  wait.resolve({fight:original});
  expect(preview.rendered((await response).fight,1,roster,7)).toBe(turn);
  const board=await preview.read(async()=>({fight:{...original,active_actor_id:'c'}}));
  expect(preview.rendered({...board.fight},1,roster,7)).toBe(turn);
  expect(preview.rendered(board.fight,1,roster,7)).toBeUndefined();
  expect(board.fight.active_actor_id).toBe('c');
});
it('isolates successive handoffs and retains the latest through a failed read',async()=>{
  const check=vi.fn(),preview=playerTurnPreview(true,check),wait=Promise.withResolvers();
  preview.show(turn,7);
  const old=preview.read(()=>wait.promise),next={...turn,actor:'c'};
  await vi.advanceTimersByTimeAsync(1000);
  preview.show(next,7);
  wait.resolve({fight:{...original,active_actor_id:'b'}});
  expect(preview.rendered((await old).fight,1,roster,7)).toBe(next);
  await expect(preview.read(async()=>{throw Error('503');})).rejects.toThrow('503');
  await vi.advanceTimersByTimeAsync(600);
  expect(check).not.toHaveBeenCalled();
  expect(preview.rendered(original,1,roster,7)).toBe(next);
  const board=await preview.read(async()=>({fight:{...original}}));
  expect(preview.rendered(board.fight,1,roster,7)).toBeUndefined();
  await vi.advanceTimersByTimeAsync(2000);
  expect(check).not.toHaveBeenCalled();
});
it.each(['hidden','round','closed','epoch','fallback','leave'])('retires the preview on %s',async reason=>{
  const check=vi.fn(),preview=playerTurnPreview(true,check);
  preview.show(turn,7);
  if(reason==='leave')preview.clear();
  const fight=reason==='closed'?{...original,status:'completed'}:original;
  expect(preview.rendered(fight,reason==='round'?2:1,reason==='hidden'?new Set():roster,
    reason==='epoch'?8:7,reason==='fallback')).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1500);
  expect(check).not.toHaveBeenCalled();
  expect(preview.current).toBeNull();
});
it('preserves the timed preview outside the DEV paths',async()=>{
  const check=vi.fn(),preview=playerTurnPreview(false,check);
  preview.show(turn,7);
  expect(preview.current.until).toBe(performance.now()+1500);
  await vi.advanceTimersByTimeAsync(1500);
  expect(preview.rendered(original,1,roster,7)).toBeUndefined();
  expect(check).not.toHaveBeenCalled();
});
it('uses the same in-flight projection exactly once after ordered sync',async()=>{
  const wait=Promise.withResolvers(),read=vi.fn(()=>wait.promise);
  const d=boardDelivery(view,read);d.begin(3);let result;
  expect(read).toHaveBeenCalledWith({figures:['visible']});
  expect(d.take()).toBeNull();
  expect(d.use(batch,()=>{result=d.take();})).toBe(true);
  expect(d.take()).toBeNull();wait.resolve({actors:[]});
  expect(await result).toEqual({actors:[]});expect(read).toHaveBeenCalledOnce();
});
it.each(['owner','state','legacy','unavailable','stop','busy'])('discards an invalid projection on %s',async mode=>{
  let scope=view();const d=boardDelivery(()=>scope,async()=>({}));
  d.begin(3);
  if(mode==='owner')scope={key:'new'};
  if(mode==='unavailable')scope=null;
  if(mode==='stop')d.reset();
  const response=mode==='legacy'?{state:3}:mode==='state'?{...batch,state:4}:batch;
  expect(d.use(response,()=>{})).toBe(false);expect(d.take()).toBeNull();
});
it('passes a rejected read to the normal handler once without an automatic retry',async()=>{
  const error=Object.assign(Error('no access'),{status:403}),read=vi.fn(async()=>{throw error;});
  const d=boardDelivery(view,read);d.begin(3);let result;
  d.use(batch,()=>{result=d.take();});
  await expect(result).rejects.toBe(error);
  expect(read).toHaveBeenCalledOnce();
});
it('does not overlap speculative reads after a failed sync',async()=>{
  const read=vi.fn(()=>new Promise(()=>{})),d=boardDelivery(view,read);
  d.begin(null);d.begin(3);d.begin(4);expect(read).toHaveBeenCalledOnce();
  expect(d.use({...batch,state:4},()=>{})).toBe(false);
});
it('preserves the independent art check when no recent full read exists',()=>{
  expect(artDue(4000,29001)).toBe(true);expect(artDue(29000,29001)).toBe(false);
});
it('uses the slowest correct frame and refuses a partial or stale success',()=>{
  expect(summarizeDelivery(100,[120,400,130])).toEqual({clients:3,missing:0,firstMs:20,lastMs:300,within300:true});
  expect(summarizeDelivery(100,[401,110]).within300).toBe(false);
  expect(summarizeDelivery(100,[99,120,null,6800])).toMatchObject({missing:3,lastMs:null,within300:false});
  expect(()=>summarizeDelivery(null,[200])).toThrow();
});
it('discharges only requests that precede a successful render of this exact fight object',()=>{
  const q=refreshCoverage(),fight={id:'a'};
  q.request();const ticket=q.begin();q.loaded(fight,ticket);
  expect(q.rendered({...fight})).toBe(false);
  expect(q.rendered(fight)).toBe(true);
  expect(q.rendered(fight)).toBe(false);
  q.loaded(fight,q.begin());q.request();
  expect(q.rendered(fight)).toBe(false);
});

it.each(['match','newer','missing','dice','owner'])('checks a private move against ordered sync (%s)',async mode=>{
  const read=vi.fn(async()=>({actors:[]}));
  let current=view();
  const d=boardDelivery(()=>current,read);
  d.begin(null,10);
  expect(read).toHaveBeenCalledOnce();
  const event={revision:10,kind:mode==='dice'?'dice':'move'};
  if(mode==='owner')current={key:'other'};
  const sync={...batch,revision:mode==='newer'?11:10,events:mode==='missing'?[]:[event]};
  let board;
  expect(d.use(sync,()=>{board=d.take();})).toBe(mode==='match');
  if(mode==='match')expect(await board).toEqual({actors:[]});
  else expect(board).toBeUndefined();
  expect(d.take()).toBeNull();
});
it.each(['recover','persist','deny','leave','overtaken'])('bounds retries of transient sync failures (%s)',async mode=>{
  const f=await fixture(),err=Object.assign(Error('failed'),{status:mode==='deny'?403:503});
  f.read.mockRejectedValueOnce(err);
  if(mode==='persist')f.read.mockRejectedValueOnce(err);
  wire.signal({revision:3,state:2});
  await vi.advanceTimersByTimeAsync(32);
  if(mode==='leave')f.stop();
  if(mode==='overtaken')wire.signal({revision:4,state:3});
  await vi.advanceTimersByTimeAsync(1100);
  expect(f.read).toHaveBeenCalledTimes(['leave','deny'].includes(mode)?2:3);
  expect(f.reload).toHaveBeenCalledTimes(['recover','overtaken'].includes(mode)?1:0);
  if(mode==='recover')expect(f.read.mock.calls[2]).toEqual([2,null]);
  f.stop();
});
