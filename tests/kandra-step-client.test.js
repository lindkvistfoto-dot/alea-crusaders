import {it,expect,vi} from 'vitest';
import {adjacentPlan,submitStep,stepTrial,gmStepViewer} from '../features/map/kandra-step.js';
const actor={id:'a',q:3,r:4},cmd={q:4,r:4,path:[[4,4]],cost:1,overflight:false};

it('defaults to the ordinary route and needs both DEV and this exact fight',()=>{
  expect(stepTrial('f')).toBe(false);
  const config={name:'live'};
  vi.stubGlobal('window',{ALEA_SUPABASE_CONFIG:config,sessionStorage:{getItem:()=>'f'}});
  try{
    expect(stepTrial('f')).toBe(false);
    config.name='development';
    expect(stepTrial('g')).toBe(false);
    expect(stepTrial('f')).toBe(true);
  }finally{vi.unstubAllGlobals();}
});
it('sends one matching step and never retries a lost reply as a second command',async()=>{
  const rpc=vi.fn(async(_,p)=>({id:p.request_id}));
  await submitStep(rpc,'f',actor,'v',cmd);
  expect(rpc).toHaveBeenCalledWith('kandra_step',{f:'f',actor:'a',version:'v',request_id:expect.any(String),
    origin_q:3,origin_r:4,destination_q:4,destination_r:4,expected_cost:1});
  rpc.mockRejectedValueOnce(Error('timeout'));
  await expect(submitStep(rpc,'f',actor,'v',cmd)).rejects.toThrow('timeout');
  await expect(submitStep(rpc,'f',actor,'v',{...cmd,overflight:true})).rejects.toThrow();
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(actor.q).toBe(3);
});
it('animates one GM cue once, defers reload and checks again after push loss',async()=>{
  vi.useFakeTimers();
  try{
    const travel={move:vi.fn(),clear:vi.fn()},load=vi.fn();
    const viewer=gmStepViewer({travel,load,available:()=>true,changed:async()=>true});
    const event={kind:'move',revision:4,data:[[3,4],[4,4]],actor:'a'};
    viewer.cue(event);viewer.cue(event);viewer.cue({...event,revision:3});
    expect(travel.move).toHaveBeenCalledTimes(1);
    await viewer.check();
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(276);
    expect(load).toHaveBeenCalledTimes(1);
    await viewer.check();
    expect(load).toHaveBeenCalledTimes(2);
    viewer.cue({...event,revision:5});viewer.stop();
    await vi.advanceTimersByTimeAsync(300);
    expect(load).toHaveBeenCalledTimes(2);
  }finally{vi.useRealTimers();}
});

it('reuses only a one-hex preview from the current origin',()=>{
  const plan={...cmd,startQ:3,startR:4};
  expect(adjacentPlan(actor,plan)).toEqual({cost:1,path:[{q:4,r:4}]});
  for(const change of [{startQ:2},{r:5},{q:5},{overflight:true},{q:3}]){
    expect(adjacentPlan(actor,{...plan,...change})).toBeNull();
  }
});
