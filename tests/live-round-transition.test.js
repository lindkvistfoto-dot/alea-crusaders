import {it,expect,vi} from 'vitest';
import {createRoundTransition} from '../features/map/round-transition.js';

const context={id:'fight',active:true,gm:true};
const fight={id:'fight',round_number:3,phase:'movement',active_actor_id:'last',updated_at:'now'};
const missing=Object.assign(new Error('Could not find the function public.round_transition(p_actor, p_fight)'),{status:404});

it('uses the previous route only when the first RPC is absent',async()=>{
 const rpc=vi.fn().mockRejectedValue(missing);
 const bridge=createRoundTransition(context,rpc);
 expect(await bridge.begin(fight,'last')).toBe(false);
 expect(await bridge.begin(fight,'last')).toBe(false);
 expect(rpc).toHaveBeenCalledTimes(1);
});

it('does not replay a failed request or accept an ambiguous receipt',async()=>{
 const rpc=vi.fn().mockRejectedValueOnce(new Error('timeout'))
   .mockRejectedValueOnce(Object.assign(new Error('proxy'),{status:404}))
   .mockResolvedValueOnce({id:'another',round:4,phase:'initiative',actor:null,order:[]})
   .mockResolvedValueOnce({id:'fight',round:4,phase:'initiative',actor:null,order:[]})
   .mockRejectedValueOnce(missing)
   .mockResolvedValueOnce({id:'fight',round:4,phase:'movement',actor:'a',order:['a','c']});
 const bridge=createRoundTransition(context,rpc);
 await expect(bridge.begin(fight,'last')).rejects.toThrow('timeout');
 await expect(bridge.begin(fight,'last')).rejects.toThrow('proxy');
 await expect(bridge.begin(fight,'last')).rejects.toThrow('kvitto');
 expect(await bridge.begin(fight,'last')).toBe(true);
 const finish=()=>bridge.finish(4,[{id:'a',updated_at:'today'},{id:'b',updated_at:'today'}],{order:['a','b']});
 await expect(finish()).rejects.toBe(missing);
 await expect(finish()).rejects.toThrow('kvitto');
 expect(rpc).toHaveBeenCalledTimes(6);
});

for(const [scenario,description] of [
 ['journey','persists failed parry damage to the character, keeps ERF once and skips unplaced figures'],
 ['compare','preserves initiative, logs and movement with 3 instead of 18 writes and rejects stale or invalid rolls']
])it(description,async()=>{
 const {prepareRounds}=await import('./fixtures/live-round-journey.mjs');
 const {turnDatabase,id}=await import('./fixtures/player-server.mjs');
 const {readFileSync}=await import('node:fs');
 const sql=name=>readFileSync(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
 const db=await turnDatabase();
 try{
  await db.exec('begin');
  const tests=await prepareRounds({db,sql,id,fight:id(1),player:id(2),gm:id(3),hero:id(5),pet:id(6),enemy:id(7)});
  await tests[scenario]();
 }finally{await db.close()}
},30000);

it('preserves the missing-RPC status only for a confirmed schema-cache miss',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const src=readFileSync('legacy/app.js','utf8');
 const message='Could not find the function public.round_transition(...)';
 for(const [status,code,allow] of [[404,'PGRST202',true],[404,'proxy',false],[503,'PGRST202',false]]){
  const env={dbHeaders:()=>({}),authFetch:async()=>({ok:false,status,text:async()=>JSON.stringify({code,message})})};
  runInNewContext(src.slice(src.indexOf('async function dbJson('),src.indexOf('const RULE_REGISTRY_DEFS=')),env);
  const bridge=createRoundTransition(context,()=>env.dbJson('rpc/round_transition'));
  if(allow)expect(await bridge.begin(fight,'last')).toBe(false);
  else await expect(bridge.begin(fight,'last')).rejects.toThrow(message);
 }
});
