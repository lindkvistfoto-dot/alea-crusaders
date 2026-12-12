import {it,expect,vi} from 'vitest';
import {adjacentPlan,submitStep,stepTrial,gmStepViewer} from '../features/map/kandra-step.js';
import {liveTravel} from '../features/map/adventure-live.js';
const actor={id:'a',q:3,r:4},cmd={q:4,r:4,path:[[4,4]],cost:1,overflight:false};

it('starts at cue receipt, keeps the full step duration and survives SVG replacement',()=>{
  let time=113;
  const timeline={currentTime:100};
  function token(){
    return {ownerDocument:{timeline},animate:vi.fn(()=>({timeline,finished:new Promise(()=>{}),cancel:vi.fn()}))};
  }
  const a=token(),b=token(),grid={xPitch:20,rowPitch:16};
  const travel=liveTravel({now:()=>time,motion:()=>80,alignToCue:true});
  travel.render([{id:'a',cell:[3,4],token:a}],grid);
  expect(a.animate).not.toHaveBeenCalled();
  travel.move('a',[[3,4],[4,4]]);
  time=156;
  travel.render([{id:'a',cell:[4,4],token:b}],grid);
  for(const t of [a,b]){
    const [frames,options]=t.animate.mock.calls[0];
    expect(t.animate.mock.results[0].value.startTime).toBe(113);
    expect(frames[0].easing).toBe('ease-out');
    expect(options.duration).toBe(240);
  }
  expect(b.animate.mock.calls[0][0][1].transform).toBe('translate(0px,0px)');
});

it('keeps the normal timeline outside the pilot and honours reduced motion',()=>{
  for(const reduced of [true,false]){
    const token={animate:vi.fn(()=>({finished:new Promise(()=>{})}))};
    const travel=liveTravel({now:()=>100,motion:()=>80,alignToCue:reduced,reduced:()=>reduced});
    travel.render([{id:'a',cell:[3,4],token}],{xPitch:20,rowPitch:16});
    expect(travel.move('a',[[3,4],[4,4]])).toBe(!reduced);
    if(reduced)expect(token.animate).not.toHaveBeenCalled();
    else expect(token.animate.mock.calls[0][0][0].easing).toBeUndefined();
  }
});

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
