import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {boardDelivery,artDue,refreshCoverage} from '../features/map/encounter-delivery.js';
import {encounterStream} from '../features/map/adventure-live.js';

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
it('keeps the fallback cadence and call signature',async()=>{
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
