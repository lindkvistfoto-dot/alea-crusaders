import {it,expect,vi} from 'vitest';
import {createRoundTransition} from '../features/map/round-transition.js';

const context={id:'fight',active:true,gm:true};
const fight={id:'fight',round_number:3,phase:'movement',active_actor_id:'last',updated_at:'now'};
const missing=Object.assign(new Error('Could not find the function public.dev_round_transition(p_actor, p_fight)'),{status:404});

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
