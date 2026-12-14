import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {liveReader,liveTravel,encounterStream} from '../features/map/adventure-live.js';
const setup=vi.hoisted(()=>({}));
vi.mock('../features/map/realtime.js',()=>({createMapRealtime:()=>({start(){},stop(){},connected:()=>false})}));
vi.mock('../features/map/adventure-direct.js',async original=>({...await original(),directChannel:options=>{
 setup.channel=options;return ()=>{};
}}));
beforeEach(()=>vi.useFakeTimers());
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
const base={revision:1,state:1,events:[]};
const move={kind:'move',revision:2,actor:'a',data:[[0,0],[1,0]]};
it.each(['exact','hidden','other','newer','wrong-kind','no-change','leave'])('overlaps a read only for a matching visible move: %s',async reason=>{
 const early=vi.fn(),prepareMove=vi.fn(()=>early),deliver=vi.fn(()=>reason!=='hidden'),reload=vi.fn();
 const wait=Promise.withResolvers(),read=vi.fn().mockResolvedValueOnce(base).mockReturnValueOnce(wait.promise);
 const reader=liveReader({read,deliver,reload,available:()=>true,prepareMove});
 await reader.start();
 reader.push(move);
 expect(prepareMove).toHaveBeenCalledTimes(reason==='hidden'?0:1);
 expect(read).toHaveBeenCalledTimes(2);
 expect(reload).not.toHaveBeenCalled();
 if(reason==='leave')reader.stop();
 wait.resolve({revision:reason==='newer'?3:2,state:reason==='no-change'?1:2,
  events:reason==='other'?[]:[reason==='wrong-kind'?{...move,kind:'dice'}:move]});
 await vi.advanceTimersByTimeAsync(0);
 if(['no-change','leave'].includes(reason))expect(reload).not.toHaveBeenCalled();
 else if(reason==='exact')expect(reload).toHaveBeenCalledWith(early);
 else expect(reload).toHaveBeenCalledWith();
 expect(early).not.toHaveBeenCalled();
 reader.stop();
});
it.each(['503','timeout','network','denied','logout','stop'])('bounds recovery after %s',async reason=>{
 vi.spyOn(console,'warn').mockImplementation(()=>{});
 const err=reason==='network'?new TypeError():{status:reason==='denied'?403:503,name:reason==='timeout'?'TimeoutError':'Error'};
 const read=vi.fn().mockResolvedValueOnce(base).mockRejectedValue(err);
 const reader=liveReader({read,deliver:vi.fn(),reload:vi.fn(),available:()=>true,canRetry:()=>reason!=='logout'});
 await reader.start();await reader.refresh();
 if(reason==='stop')reader.stop();
 await vi.advanceTimersByTimeAsync(349);expect(read).toHaveBeenCalledTimes(2);
 await vi.advanceTimersByTimeAsync(3000);
 expect(read.mock.calls.map(x=>x[0])).toEqual(['logout','denied','stop'].includes(reason)?[null,1]:[null,1,1]);
 reader.stop();
});
it.each([true,false])('bridges a real outage until subscription resumes, changed owner=%s',async changed=>{
 let user='a';
 const read=vi.fn(async()=>base);
 const stream=encounterStream({read,deliver:vi.fn(),reload:vi.fn(),available:()=>true,token:()=>1,user:()=>user});
 await stream.start();stream.offline();stream.online();
 if(changed)user='b';
 await vi.advanceTimersByTimeAsync(350);
 setup.channel.status('SUBSCRIBED');
 await vi.advanceTimersByTimeAsync(1500);
 expect(read).toHaveBeenCalledTimes(changed?1:2);
 stream.stop();
});
it('anchors short movement to cue receipt and honors reduced motion',()=>{
 const timeline={currentTime:20};
 const token={ownerDocument:{timeline},animate:vi.fn(()=>({timeline,finished:new Promise(()=>{}),cancel:vi.fn()}))};
 let reduced=false;
 const travel=liveTravel({now:()=>24,motion:()=>80,alignToCue:true,reduced:()=>reduced});
 travel.render([{id:'a',cell:[0,0],token}],{xPitch:20,rowPitch:16});
 expect(travel.move('a',move.data)).toBe(true);
 expect(token.animate.mock.results[0].value.startTime).toBe(24);
 expect(token.animate.mock.calls[0][0][0].easing).toBe('ease-out');
 reduced=true;expect(travel.move('a',[[1,0],[2,0]])).toBe(false);
 travel.clear();
});
