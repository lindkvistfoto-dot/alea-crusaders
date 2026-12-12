import {it,expect,vi} from 'vitest';
import {liveReader} from '../features/map/adventure-live.js';
import {directChannel} from '../features/map/adventure-direct.js';

const cue=(revision,previous=null)=>({revision,previous,kind:'dice'});
it('paints before a pending read, ignores duplicates and still reloads changed state',async()=>{
  let finish;
  const deliver=vi.fn(),reload=vi.fn(),read=vi.fn().mockResolvedValueOnce({revision:1,state:0,events:[]})
    .mockImplementationOnce(()=>new Promise(r=>finish=r));
  const reader=liveReader({read,deliver,reload,available:()=>true});
  await reader.start();
  const pending=reader.refresh();
  reader.push(cue(3,1));reader.push(cue(3,1));
  expect(deliver).toHaveBeenCalledTimes(1);
  finish({revision:3,state:1,events:[cue(3)]});await pending;
  reader.push(cue(3));expect(deliver).toHaveBeenCalledTimes(1);
  expect(reload).toHaveBeenCalledTimes(1);
  reader.stop();reader.push(cue(4));expect(deliver).toHaveBeenCalledTimes(1);
});
it('recovers missing predecessors in order, even during initial board setup',async()=>{
  let ready=false;
  const seen=[],read=vi.fn().mockResolvedValueOnce({revision:1,state:0,events:[]})
    .mockResolvedValue({revision:5,state:0,events:[cue(2),cue(5,2)]});
  const reader=liveReader({read,deliver:e=>seen.push(e.revision),reload:vi.fn(),available:()=>true,ready:()=>ready});
  await reader.start();await reader.refresh();expect(seen).toEqual([]);
  ready=true;reader.push(cue(5,2));await Promise.resolve();
  expect(seen).toEqual([2,5]);expect(read.mock.calls.at(-1)).toEqual([1]);
});
it('scopes the private channel to the current account and encounter and drops late messages',()=>{
  let handler,user='a';
  class Client{
    channel(topic,options){
      expect(topic).toBe('alea-cues:f:a');expect(options.config.private).toBe(true);
      return {on:(type,opts,fn)=>{handler=fn;},subscribe:()=>{}};
    }
    async setAuth(){}
    async removeChannel(){}
    disconnect(){}
  }
  const receive=vi.fn();
  const close=directChannel({url:'https://test',token:()=>'token',user:()=>user,id:'f',receive,Client});
  const send=fight=>handler({payload:{fight}});
  send('other');send('f');user='b';send('f');user='a';close();send('f');
  expect(receive).toHaveBeenCalledTimes(1);
});
it('authenticates before joining, refreshes the token and closes on logout',async()=>{
  vi.useFakeTimers();
  let token='first';
  const calls=[];
  class Client{
    channel(){return {on(){},subscribe(fn){calls.push('join');fn('SUBSCRIBED');}};}
    async setAuth(t){calls.push(t);}
    async removeChannel(){calls.push('leave');}
    disconnect(){calls.push('end');}
  }
  const close=directChannel({url:'https://test',token:()=>token,user:()=>'a',id:'f',
    receive:vi.fn(),reconcile:()=>calls.push('read'),Client});
  try{
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(['first','join','read']);
    token='second';await vi.advanceTimersByTimeAsync(5000);
    token='';await vi.advanceTimersByTimeAsync(5000);
    expect(calls.slice(3)).toEqual(['second','leave','end']);
  }finally{close();vi.useRealTimers();}
});
it('ignores repeated damage IDs and delayed older turn markers',async()=>{
  const deliver=vi.fn(),reader=liveReader({deliver,available:()=>true,reload:vi.fn(),wake:vi.fn(),
    read:async()=>({revision:0,state:0,events:[]})});
  await reader.start();
  reader.push({kind:'loss',cueId:'a'});
  reader.push({kind:'loss',cueId:'a'});
  reader.push({kind:'turn',cueId:'b',sentAt:200});
  reader.push({kind:'turn',cueId:'c',sentAt:100});
  expect(deliver.mock.calls.map(([e])=>e.cueId)).toEqual(['a','b']);
});

it('subscribes only on demand to the scoped signal row and ignores other users, fights and late revisions',async()=>{
  const topics=[],removeChannel=vi.fn(async()=>{});
  let user='a',token='jwt',receive;
  class Client{
    channel(topic){
      topics.push(topic);
      return {on:(type,opts,fn)=>{
        if(type==='postgres_changes'){
          expect(opts).toEqual({event:'UPDATE',schema:'public',table:'adventure_live_signals',filter:'encounter_id=eq.f'});
          receive=fn;
        }
      },subscribe:()=>{}};
    }
    async setAuth(){}
    removeChannel=removeChannel;
    disconnect(){}
  }
  const cue=vi.fn(),signal=vi.fn();
  const close=directChannel({url:'https://test',token:()=>token,user:()=>user,id:'f',receive:cue,Client});
  try{
    expect(topics).toEqual(['alea-cues:f:a']);
    close.watchState(signal);close.watchState(signal);
    await Promise.resolve();
    expect(topics).toEqual(['alea-cues:f:a','encounter-state:f']);
    const send=(n,id='f')=>receive({new:{encounter_id:id,state_revision:n}});
    send('1');send(1,'other');send(2);
    user='b';send(3);user='a';token='';send(4);token='jwt';
    close();send(5);
    expect(signal.mock.calls).toEqual([[2]]);
    expect(cue).not.toHaveBeenCalled();
    expect(removeChannel).toHaveBeenCalledTimes(2);
  }finally{close();}
});

it('defers only the next painted event while preserving the ordered cursor across missed events',async()=>{
  const read=vi.fn().mockResolvedValueOnce({revision:2,state:1,events:[]})
    .mockResolvedValueOnce({revision:5,state:1,events:[cue(3),cue(4),cue(5)]});
  const deliver=vi.fn();
  const reader=liveReader({read,deliver,reload:vi.fn(),available:()=>true});
  await reader.start();
  expect(reader.alreadyShown({revision:3,state:1})).toBe(false);
  reader.push(cue(3,2));
  expect(reader.alreadyShown({revision:3,state:1})).toBe(true);
  expect(reader.alreadyShown({revision:3,state:2})).toBe(false);
  expect(reader.alreadyShown({revision:3})).toBe(false);
  expect(reader.alreadyShown({revision:5,state:1})).toBe(false);
  reader.push(cue(5,4));
  await Promise.resolve();
  expect(read.mock.calls.map(args=>args[0])).toEqual([null,2]);
  expect(deliver.mock.calls.map(([e])=>e.revision)).toEqual([3,4,5]);
  reader.stop();
});
it('does not defer an event that could not be painted',async()=>{
  const reader=liveReader({read:async()=>({revision:10,state:7,events:[]}),
    deliver:()=>false,reload:vi.fn(),available:()=>true});
  await reader.start();
  reader.push(cue(11,10));
  expect(reader.alreadyShown({revision:11,state:7})).toBe(false);
  expect(reader.missingCue({revision:11,state:7})).toBe(true);
  reader.stop();
});
