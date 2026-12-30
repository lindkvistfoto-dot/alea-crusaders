import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {measurePair} from '../dev-tests/trophy-medal/measure.js';

function refresh(hz) {
  const period = 1000 / hz;
  vi.stubGlobal('requestAnimationFrame', callback => {
    const now = performance.now();
    const stamp = Math.ceil((now + 1) / period) * period;
    return setTimeout(() => callback(stamp), Math.round(stamp - now));
  });
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
}

beforeEach(() => {
  vi.useFakeTimers({loopLimit: 30000});
  vi.stubGlobal('document', Object.assign(new EventTarget(), {hidden: false}));
  refresh(60);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function context(latency, renderer = 'ANGLE (NVIDIA, GeForce)') {
  let pending;
  return {
    issued: 0, deleted: 0, flushed: 0, drawingBufferWidth: 1024, drawingBufferHeight: 768,
    ALREADY_SIGNALED: 1, CONDITION_SATISFIED: 2, TIMEOUT_EXPIRED: 3, WAIT_FAILED: 4,
    SYNC_GPU_COMMANDS_COMPLETE: 5, NO_ERROR: 0,
    isContextLost: () => false, getError: () => 0,
    getExtension: () => renderer && {UNMASKED_RENDERER_WEBGL: 6}, getParameter: () => renderer,
    fenceSync(kind, flags) {
      if (pending || flags || kind !== 5) throw Error('Invalid submission');
      this.issued++;
      pending = {start: performance.now(), ms: typeof latency === 'function' ? latency(this.issued) : latency};
      return pending;
    },
    flush() { this.flushed++; },
    clientWaitSync(fence, flags, timeout) {
      if (pending !== fence || flags !== 0 || timeout !== 0 || performance.now() <= fence.start) {
        throw Error('Stale or synchronous poll');
      }
      if (performance.now() - fence.start < fence.ms) return this.TIMEOUT_EXPIRED;
      return this.issued % 2 ? this.ALREADY_SIGNALED : this.CONDITION_SATISFIED;
    },
    deleteSync(fence) {
      if (pending !== fence) throw Error('Wrong context or duplicate delete');
      pending = null;
      this.deleted++;
    }
  };
}

async function run(contexts, options = {}) {
  const result = measurePair({contexts, draw: () => {}, ...options});
  await vi.runAllTimersAsync();
  expect(vi.getTimerCount()).toBe(0);
  return result;
}

it('paces each pair at 60 Hz with independent async receipts, excluding warm-up and including the last fence', async () => {
  refresh(144);
  const contexts = [context(n => n <= 30 ? 18 : 2), context(4)];
  const draw = vi.fn(), onProgress = vi.fn();
  const result = await run(contexts, {draw, onProgress});
  expect(result).toMatchObject({goal: true, frames: 720, latency95: 4, latencyMax: 4});
  expect(result.fps).toBeCloseTo(60, 1);
  expect(result.elapsedMs).toBeGreaterThan(11970);
  expect(result.cameras.map(c => c.latency95)).toEqual([2, 4]);
  expect(result.cameras[0]).toMatchObject({width: 1024, height: 768, long: 0});
  for (const gl of contexts) expect(gl).toMatchObject({issued: 750, deleted: 750, flushed: 750});
  expect(draw).toHaveBeenCalledTimes(1500);
  expect(draw.mock.calls.at(-1)).toEqual([1, draw.mock.calls.at(-2)[1]]);
  expect(onProgress).toHaveBeenLastCalledWith(720, 720);
  expect(onProgress.mock.calls.length).toBeLessThan(25);
  expect(JSON.stringify(result)).not.toMatch(/NVIDIA|GeForce|ANGLE/);
});

it('fails a single delayed final receipt even if the 95th percentile and mean rate look good', async () => {
  const result = await run([context(2), context(n => n === 750 ? 55 : 3)]);
  expect(result.fps).toBeGreaterThan(59.5);
  expect(result).toMatchObject({goal: false, latency95: 3, latencyMax: 55, long: 1});
  expect(result.cameras.map(c => c.long)).toEqual([0, 1]);
});

it('requires the latency reserve even when both cameras report 60 FPS', async () => {
  const result = await run([context(12), context(1)]);
  expect(result.fps).toBeCloseTo(60, 1);
  expect(result).toMatchObject({goal: false, long: 0, latency95: 12});
});

it('uses elapsed time on a slow display', async () => {
  refresh(30);
  const result = await run([context(1), context(2)]);
  expect(result.fps).toBeCloseTo(30, 1);
  expect(result.goal).toBe(false);
});

it('never certifies software, unrecognised graphics, small buffers or a short run', async () => {
  const small = context(1);
  small.drawingBufferHeight = 240;
  for (const [gl, frames, count, reason] of [
    [context(1, 'ANGLE (Google, Vulkan SwiftShader)'), 720, 60, /Mjukvarurendering/],
    [context(1, null), 720, 720, /Okänd/],
    [context(1, 'WebGL'), 720, 720, /Okänd/],
    [small, 720, 60, /Liten/],
    [context(1), 719, 719, /720/]
  ]) {
    const result = await run([context(1), gl], {frames});
    expect(result).toMatchObject({goal: null, frames: count});
    expect(result.reason).toMatch(reason);
  }
});

it('rejects shared and overlapping runs and aborts even during a queued frame', async () => {
  const a = context(1), b = context(1);
  await expect(measurePair({contexts: [a, a]})).rejects.toThrow(/separata/);
  const controller = new AbortController();
  const measure = measurePair({contexts: [a, b], signal: controller.signal});
  await expect(measurePair({contexts: [context(1), b]})).rejects.toThrow(/pågår/);
  controller.abort();
  await expect(measure).rejects.toMatchObject({name: 'AbortError'});
  expect(vi.getTimerCount()).toBe(0);
  expect((await run([a, b], {frames: 2})).frames).toBe(2);
});

it.each(['hidden', 'resize', 'lost', 'abort', 'failed', 'missing', 'draw', 'empty', 'timeout'])(
  'releases all live fences and stops without a score on %s', async mode => {
    const a = context(1), b = context(Infinity);
    const controller = new AbortController();
    if (mode === 'failed') b.clientWaitSync = () => b.WAIT_FAILED;
    if (mode === 'missing') b.fenceSync = () => null;
    const promise = measurePair({contexts: [a, b], signal: controller.signal,
      draw(i) {
        if (mode === 'draw' && i === 1) throw Error('broken');
        return mode === 'empty' && i === 1 ? 0 : 128;
      }});
    const assertion = expect(promise).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(20);
    if (mode === 'hidden') {
      document.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      document.hidden = false;
    }
    if (mode === 'resize') b.drawingBufferWidth++;
    if (mode === 'lost') a.isContextLost = () => true;
    if (mode === 'abort') controller.abort();
    await vi.runAllTimersAsync();
    await assertion;
    expect(a.deleted).toBe(1);
    expect(b.deleted).toBe(b.issued);
    expect(vi.getTimerCount()).toBe(0);
  }
);

it('bounds a stalled animation frame even without an external signal', async () => {
  vi.stubGlobal('requestAnimationFrame', () => 123);
  const assertion = expect(measurePair({contexts: [context(1), context(1)]})).rejects.toThrow(/Tidsgräns/);
  await vi.advanceTimersByTimeAsync(11000);
  await assertion;
  expect(vi.getTimerCount()).toBe(0);
});

it('separates the idle room cadence from completed pairs and skips busy ticks',async()=>{
  refresh(60);
  const a=context(1), b=context(24);
  const measured=await run([a,b],{calibrate:true,frames:40});
  expect(measured.baseline).toBeCloseTo(60,1);
  expect(measured.fps).toBeCloseTo(30,0);
  expect(b.deleted).toBe(44);
});

it('cancels the frame request during baseline sampling before submitting any work',async()=>{
  const controller=new AbortController(),a=context(2),b=context(1);
  const wait=measurePair({contexts:[a,b],draw:()=>{},signal:controller.signal,calibrate:true});
  await vi.advanceTimersByTimeAsync(200);
  controller.abort();
  await expect(wait).rejects.toMatchObject({name:'AbortError'});
  expect(a.issued+b.issued).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});
