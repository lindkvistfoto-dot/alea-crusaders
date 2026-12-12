import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {encounterStream} from '../features/map/adventure-live.js';
const setup=vi.hoisted(()=>({}));
vi.mock('../features/map/realtime.js',()=>({
  createMapRealtime(options){setup.signal=options.onRevision;setup.reconnect=options.onRefresh;return {start(){},stop(){}};}
}));
vi.mock('../features/map/adventure-direct.js',async original=>({
  ...await original(),
  directChannel(options){setup.push=options.receive;return ()=>{};}
}));
beforeEach(()=>vi.useFakeTimers());
afterEach(()=>vi.useRealTimers());

async function fixture(fastSignals=true,earlyMove){
  const read=vi.fn().mockResolvedValueOnce({state:2,revision:10,events:[]})
    .mockResolvedValue({state:3,revision:12,events:[]});
  const stream=encounterStream({read,deliver:()=>true,reload:vi.fn(),available:()=>true,
    token:()=>1,user:()=>1,round:vi.fn(),fastSignals,earlyMove});
  await stream.start();
  return {read,stop:stream.stop};
}

it('coalesces a board-first notification burst into a single early authorised read',async()=>{
  const {read,stop}=await fixture();
  setup.signal({state:3,revision:11});
  await vi.advanceTimersByTimeAsync(30);
  setup.signal({state:3,revision:12});
  await vi.advanceTimersByTimeAsync(17);
  expect(read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(read.mock.calls).toEqual([[null],[10]]);
  await vi.advanceTimersByTimeAsync(300);
  expect(read).toHaveBeenCalledTimes(2);
  stop();
});

it('keeps ordinary rounds and already-painted moves on the existing background cadence',async()=>{
  for(const fast of [false,true]){
    const {read,stop}=await fixture(fast);
    if(fast)setup.push({kind:'move',revision:11,previous:10});
    setup.signal({state:3,revision:11});
    await vi.advanceTimersByTimeAsync(219);
    expect(read).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
  }
});

it('keeps the safety timer and reconnect even after skipping a painted die',async()=>{
  for(const reconnect of [false,true]){
    const {read,stop}=await fixture();
    setup.push({kind:'dice',revision:11,previous:10});
    setup.signal({state:2,revision:11});
    if(reconnect)setup.reconnect();
    await vi.advanceTimersByTimeAsync(reconnect?219:5219);
    expect(read).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(read.mock.calls).toEqual([[null],[10]]);
    stop();
  }
});

it('starts the combined read after 48 ms and absorbs the later row change',async()=>{
  const {read,stop}=await fixture(true,()=>true);
  setup.push({kind:'move',revision:11,previous:10});
  await vi.advanceTimersByTimeAsync(47);
  expect(read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(read.mock.calls).toEqual([[null],[10]]);
  setup.signal({state:3,revision:12});
  await vi.advanceTimersByTimeAsync(300);
  expect(read).toHaveBeenCalledTimes(2);
  stop();
});
