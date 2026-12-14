import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {encounterStream} from '../features/map/adventure-live.js';
const setup=vi.hoisted(()=>({}));
vi.mock('../features/map/realtime.js',()=>({
  createMapRealtime(options){setup.signal=options.onRevision;setup.reconnect=options.onRefresh;return setup.socket={start(){},stop(){},connected:()=>false};}
}));
vi.mock('../features/map/adventure-direct.js',async original=>({
  ...await original(),
  directChannel(options){setup.push=options.receive;setup.status=options.status;return ()=>{};}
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

it('covers the interval before rejoin with the existing cursor and deduplicates replay',async()=>{
  const deliver=vi.fn(()=>true);
  const event={revision:11,previous:10,kind:'move'};
  const read=vi.fn().mockResolvedValueOnce({state:2,revision:10,events:[]})
    .mockResolvedValue({state:3,revision:11,events:[event]});
  const stream=encounterStream({read,deliver,reload:vi.fn(),available:()=>true,
    token:()=>'token',user:()=>'a',fastSignals:true});
  await stream.start();
  stream.offline();stream.offline();
  stream.online();stream.online();
  await vi.advanceTimersByTimeAsync(349);
  expect(read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(read.mock.calls).toEqual([[null],[10]]);
  setup.status('SUBSCRIBED');
  setup.push(event);
  expect(deliver).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(200);
  expect(read).toHaveBeenCalledTimes(2);
  stream.stop();
});

it('bounds recovery checks and stops on a healthy channel, hidden view, changed identity or shutdown',async()=>{
  for(const mode of ['ordinary','feed','joined','changed','hidden','stop','outage','limit']){
    let owner='a',visible=true;
    const read=vi.fn(async()=>({revision:1,state:1,events:[]}));
    const stream=encounterStream({read,deliver:vi.fn(),reload:vi.fn(),available:()=>visible,
      token:()=>1,user:()=>owner,fastSignals:mode!=='ordinary'});
    await stream.start();
    stream.online();
    await vi.advanceTimersByTimeAsync(400);
    expect(read).toHaveBeenCalledOnce();
    stream.offline();stream.online();
    if(mode==='feed')setup.socket.connected=()=>true;
    if(mode==='joined')setup.status('SUBSCRIBED');
    if(mode==='changed')owner='b';
    if(mode==='hidden')visible=false;
    if(mode==='stop')stream.stop();
    if(mode==='outage')stream.offline();
    await vi.advanceTimersByTimeAsync(4200);
    expect(read).toHaveBeenCalledTimes(mode==='limit'?13:1);
    stream.stop();
  }
});

it('never overlaps a slow sync or resumes after a stop during recovery',async()=>{
  let done;
  const read=vi.fn().mockResolvedValueOnce({revision:1,state:1,events:[]})
    .mockImplementation(()=>new Promise(resolve=>{done=resolve;}));
  const stream=encounterStream({read,deliver:vi.fn(),reload:vi.fn(),available:()=>true,
    token:()=>1,user:()=>1,fastSignals:true});
  await stream.start();
  stream.offline();stream.online();
  await vi.advanceTimersByTimeAsync(1500);
  expect(read).toHaveBeenCalledTimes(2);
  stream.stop();
  done({revision:2,state:2,events:[]});
  await vi.advanceTimersByTimeAsync(6000);
  expect(read).toHaveBeenCalledTimes(2);
});

it.each([[true,20,48],[true,200,20],[false,20,200]])(
  'keeps one unconditional read for a push during reconnect (fast=%s, elapsed=%i)',
  async(fast,elapsed,remaining)=>{
    let move=false;
    const {read,stop}=await fixture(fast,()=>move);
    setup.reconnect();
    await vi.advanceTimersByTimeAsync(elapsed);
    move=true;
    setup.push({kind:'move',revision:11,previous:10});
    await vi.advanceTimersByTimeAsync(remaining-1);
    expect(read).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(read.mock.calls).toEqual([[null],[10]]);
    await vi.advanceTimersByTimeAsync(240);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
  }
);

it('bridges an ordinary DEV outage without reading for another player',async()=>{
  for(const changed of [false,true]){
    let owner='a';
    const read=vi.fn(async()=>({revision:1,state:1,events:[]}));
    const stream=encounterStream({read,deliver:vi.fn(),reload:vi.fn(),available:()=>true,
      token:()=>1,user:()=>owner,responsive:true});
    await stream.start();
    stream.offline();stream.online();
    if(changed)owner='b';
    await vi.advanceTimersByTimeAsync(350);
    setup.status('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(1000);
    expect(read).toHaveBeenCalledTimes(changed?1:2);
    stream.stop();
  }
});
