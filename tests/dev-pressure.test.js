import {it,expect,vi,afterEach} from 'vitest';
import {kandraReads} from '../features/map/kandra-reads.js';
import {retryWake} from '../features/map/dev-pressure.js';

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals()});
const make=()=>kandraReads(()=>1,{adaptive:true});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Two clients, offset and observed origin time in ms. Distinct fake queries:
// the trace doesn't establish whether two GETs requested the same projection.
const burst=[
 [0,0,1703,"campaign_audio_state"],
 [1,5,982,"rpc/read_gather_session"],
 [1,13,1681,"campaign_material_presentations"],
 [1,13,945,"campaign_audio_state"],
 [0,14,1828,"campaign_audio_events"],
 [1,15,3095,"rpc/adventure_player_turn"],
 [1,16,940,"campaign_day_state"],
 [1,17,3387,"campaign_material_presentation_history"],
 [1,25,1925,"campaign_members"],
 [0,27,3082,"campaign_audio_events"],
 [1,273,2442,"rpc/adventure_player_turn"],
 [0,317,2623,"campaign_day_state"],
 [0,372,1478,"campaign_material_presentations"],
 [0,373,1812,"campaign_material_presentation_history"],
 [1,428,6612,"characters"],
 [0,464,1480,"campaign_members"],
 [0,464,2358,"rpc/read_gather_session"],
 [1,704,1684,"combat_instances"],
 [1,705,1491,"combat_instances"],
 [1,970,1218,"campaign_audio_state"],
 [1,970,1662,"campaign_day_state"]
];

it('replays the 970 ms DEV burst with no added combat wait',async()=>{
 vi.useFakeTimers();
 const clients=[make(),make()];
 let active=0,peak=0,completed=0;
 const waits=[];
 const jobs=burst.map(async([client,at,ms,path],i)=>{
  await pause(at);
  const began=performance.now();
  await clients[client](path+'?sample='+i,path.startsWith('rpc/')?{method:'POST'}:{},async()=>{
   if(/adventure_player_turn|combat_instances/.test(path))waits.push(performance.now()-began);
   peak=Math.max(peak,++active);
   await pause(ms);
   active--;completed++;
   return new Response('[]');
  });
 });
 await vi.runAllTimersAsync();
 await Promise.all(jobs);
 expect(completed).toBe(21);
 expect(peak).toBe(13);
 expect(waits).toEqual([0,0,0,0]);
});

it('slows to one after a slow read, lets writes bypass and restores capacity',async()=>{
 vi.useFakeTimers();
 const read=make(),start=vi.fn(async()=>{await pause(900);return new Response('[]')});
 const jobs=Array.from({length:6},(_,i)=>read('campaign_audio_events?i='+i,{},start));
 expect(start).toHaveBeenCalledTimes(3);
 await vi.advanceTimersByTimeAsync(901);
 expect(start).toHaveBeenCalledTimes(4);
 for(const path of ['campaign_audio_events','rpc/share_adventure_roll','rpc/encounter_sync','rpc/dev_melee_decision','combatants']){
  expect(await read(path,{method:path==='combatants'?'PATCH':'POST'},()=>1)).toBe(1);
 }
 await vi.runAllTimersAsync();await Promise.all(jobs);
 await vi.advanceTimersByTimeAsync(5100);
 const more=Array.from({length:3},()=>read('campaign_day_state',{},start));
 expect(start).toHaveBeenCalledTimes(9);
 await vi.runAllTimersAsync();await Promise.all(more);
});

it('shares only pending plain GETs and gives readers independent bodies',async()=>{
 const read=make(),gate=Promise.withResolvers();
 const busy=Array.from({length:3},()=>read('campaign_day_state',{},()=>gate.promise));
 const start=vi.fn(()=>new Response('[]'));
 const jobs=[{},{},{headers:{Range:'0-1'}},{signal:new AbortController().signal}].map(o=>read('campaign_audio_state',o,start));
 gate.resolve(new Response('[]'));await Promise.all(busy);
 for(const r of await Promise.all(jobs))expect(await r.json()).toEqual([]);
 expect(start).toHaveBeenCalledTimes(3);
});
it('rejects queued and dispatched reads when the user changes',async()=>{
 let owner='a';
 const read=kandraReads(()=>owner,{adaptive:true}),gate=Promise.withResolvers();
 const jobs=Array.from({length:5},()=>read('campaign_day_state',{},()=>gate.promise));
 owner='b';gate.resolve(new Response('[]'));
 for(const r of await Promise.allSettled(jobs))expect(r.reason.name).toBe('AbortError');
});
it('staggers DEV wakes between ticks and cancels stopped services',()=>{
 vi.useFakeTimers();
 vi.stubGlobal('ALEA_SUPABASE_CONFIG',{name:'development'});
 vi.spyOn(Math,'random').mockReturnValueOnce(0).mockReturnValue(.5);
 const tick=vi.fn(),wake=()=>retryWake({nextAttempt:1000,retryMs:1000},tick);
 const a=wake(),b=wake(),c=wake();
 a.schedule();b.schedule();c.schedule();c.cancel();
 vi.advanceTimersByTime(1100);expect(tick).toHaveBeenCalledTimes(1);
 vi.advanceTimersByTime(500);expect(tick).toHaveBeenCalledTimes(2);
});
it('does not reschedule production retries',()=>{
 vi.useFakeTimers();vi.stubGlobal('ALEA_SUPABASE_CONFIG',{name:'production'});
 const tick=vi.fn(),state={nextAttempt:1000,retryMs:1000};
 retryWake(state,tick).schedule();vi.runAllTimers();
 expect(state.nextAttempt).toBe(1000);expect(tick).not.toHaveBeenCalled();
});
it('propagates failed shared reads and frees capacity',async()=>{
 const read=make(),gate=Promise.withResolvers();
 const busy=Array.from({length:3},()=>read('campaign_audio_state',{},()=>gate.promise));
 const fail=vi.fn(()=>{throw Error('offline')});
 const jobs=[1,2].map(()=>read('campaign_day_state',{},fail));
 gate.resolve(new Response('[]'));
 const results=await Promise.allSettled(jobs);
 await Promise.all(busy);
 expect(fail).toHaveBeenCalledOnce();
 expect(results.map(x=>x.reason.message)).toEqual(['offline','offline']);
 expect(await read('campaign_day_state',{},()=>42)).toBe(42);
});
