import {afterEach,expect,it,vi} from 'vitest';
import {submissionGate,queuePressure} from '../features/map/prometheus/pixi-timing.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {roomStage} from '../features/map/prometheus/room-stage.js';

afterEach(()=>vi.useRealTimers());
function setup(){
  vi.useFakeTimers();
  const meter=frameMeter();
  meter.start();
  const calls=[],failed=vi.fn();
  const queue={onSubmittedWorkDone:vi.fn(()=>{
    const next=Promise.withResolvers();
    calls.push(next);
    return next.promise;
  })};
  const gate=submissionGate({queue},null,failed);
  const pressure=queuePressure(meter);
  return {meter,gate,calls,failed,queue,pressure};
}

it('limits WebGPU to two in flight and counts a burst once through its first completed callback',async()=>{
  const {meter,gate,calls,queue,pressure}=setup();
  expect(pressure.ready(gate,0)).toBe(true);
  gate.submitted();
  expect(pressure.ready(gate,1)).toBe(true);
  gate.submitted();
  await vi.advanceTimersByTimeAsync(18);
  expect(pressure.ready(gate,18)).toBe(false);
  await vi.advanceTimersByTimeAsync(16);
  expect(pressure.ready(gate,34)).toBe(false);
  // A direct draw check must not overwrite the observer.
  expect(gate.canDraw()).toBe(false);
  expect(queue.onSubmittedWorkDone).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(4);
  calls[0].resolve();
  await vi.advanceTimersByTimeAsync(16);
  expect(pressure.ready(gate,54)).toBe(true);
  gate.submitted();
  expect(pressure.ready(gate,55)).toBe(false);
  await vi.advanceTimersByTimeAsync(9);
  calls[1].resolve();
  calls[2].resolve();
  await vi.advanceTimersByTimeAsync(15);
  expect(meter.stop()).toMatchObject({events:{queue:3},queue:{count:2,total:29,max:20,approximate:0}});
  gate.destroy();
});

it('does not count a hidden tab or an old measurement in the active wait and keeps the watchdog',async()=>{
  const {meter,gate,calls,pressure}=setup();
  gate.submitted();gate.submitted();
  expect(pressure.ready(gate,0)).toBe(false);
  meter.interrupt('hidden');pressure.reset();
  await vi.advanceTimersByTimeAsync(20000);
  expect(pressure.ready(gate,20000)).toBe(false);
  meter.stop();meter.start();
  await vi.advanceTimersByTimeAsync(8);
  calls[0].resolve();
  await vi.advanceTimersByTimeAsync(8);
  expect(meter.snapshot().queue.count).toBe(0);
  gate.submitted();
  expect(pressure.ready(gate,21000)).toBe(false);
  expect(()=>pressure.ready(gate,36001)).toThrow('GPU timeout');
  gate.destroy();calls[1].resolve();calls[2].resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(meter.stop().queue.count).toBe(0);
});

it('polls WebGL fences without blocking and marks the wait as an upper bound',async()=>{
  const {meter,pressure}=setup();
  const gl={isContextLost:()=>false,SYNC_GPU_COMMANDS_COMPLETE:0x9117,TIMEOUT_EXPIRED:1,WAIT_FAILED:2,
    fenceSync:vi.fn(()=>({})),flush:vi.fn(),deleteSync:vi.fn(),clientWaitSync:vi.fn(()=>1)};
  const gate=submissionGate(null,gl,vi.fn());
  gate.submitted();
  expect(pressure.ready(gate,0)).toBe(false);
  expect(gl.clientWaitSync).toHaveBeenCalledWith(gl.fenceSync.mock.results[0].value,0,0);
  await vi.advanceTimersByTimeAsync(17);
  gl.clientWaitSync.mockReturnValueOnce(3);
  expect(pressure.ready(gate,17)).toBe(true);
  expect(gate.canDraw()).toBe(true);
  expect(gl.clientWaitSync).toHaveBeenCalledTimes(2);
  expect(gl.deleteSync).toHaveBeenCalledOnce();
  expect(meter.stop().queue).toEqual({count:1,total:17,max:17,approximate:1});
  gate.submitted();gl.clientWaitSync.mockReturnValueOnce(2);
  expect(()=>gate.canDraw()).toThrow('WebGL frame failed');
  gate.submitted();gate.destroy();
  expect(gl.deleteSync).toHaveBeenCalledTimes(3);
});

it('does not notify a previous owner after room handoff',async()=>{
  const {gate,calls}=setup();
  const old=vi.fn(),next=vi.fn();
  const stage=roomStage(async()=>({canvas:{remove(){}},canDraw:gate.canDraw,empty:gate.detach,destroy:gate.destroy}));
  const acquire=()=>stage.acquire({backend:'webgpu',profile:{},signal:new AbortController().signal});
  const first=await acquire();
  gate.submitted();gate.submitted();
  expect(first.canDraw(old)).toBe(false);
  const second=await acquire();
  expect(second.canDraw(next)).toBe(false);
  first.canDraw(old);
  calls[0].resolve();calls[1].resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(next).toHaveBeenCalledOnce();
  expect(old).not.toHaveBeenCalled();
  stage.dispose();
});
