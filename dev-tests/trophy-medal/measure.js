// One outstanding pair at most. A WebGL fence gives an upper bound on
// submission-to-receipt latency, not a GPU timestamp or a display timestamp.
const busy = new WeakSet();
const step = 1000 / 60;
const now = () => performance.now();

function rendererKind(gl) {
  // Classify locally. Do not retain the driver string in the result.
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    if (/swiftshader|llvmpipe|lavapipe|softpipe|software|basic render|gdi generic|\bwarp\b|\bcpu\b/i.test(name)) return 'software';
    if (/nvidia|geforce|radeon|\bamd\b|\bintel\b|apple (gpu|[am]\d)|adreno|mali|powervr|xclipse/i.test(name)) return 'hardware';
  } catch { /* The browser may withhold renderer information. */ }
  return 'unknown';
}

function distribution(values) {
  const sorted = values.sort((a, b) => a - b);
  return {p95: sorted[Math.ceil(sorted.length * .95) - 1], max: sorted.at(-1)};
}

// Use the PROMETHEUS 158/161 conventions for inclusive ranks, elapsed time
// between receipts and the latency budget. Each view shares the pair start.
function timing(rows, end) {
  const stamps = rows.map(end);
  const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
  const latency = stamps.map((t, i) => t - rows[i].start);
  const span = stamps.at(-1) - stamps[0];
  if (!(span > 0) || gaps.some(ms => !(ms > 0)) || latency.some(ms => !(ms >= 0))) {
    throw Error('Ogiltiga tidsstämplar för bildparet');
  }
  const {p95: latency95, max: latencyMax} = distribution(latency);
  return {
    fps: 1000 * gaps.length / span, ...distribution(gaps),
    long: gaps.filter(ms => ms > 50).length, latency95, latencyMax,
    reserve: step - latency95
  };
}

function result(rows, sizes, reason) {
  const cameras = sizes.map((size, i) => ({...size, ...timing(rows, row => row.answers[i])}));
  const pair = timing(rows, row => Math.max(...row.answers));
  const elapsedMs = Math.max(...rows.at(-1).answers) - rows[0].start;
  if (elapsedMs < (rows.length - 2) * step) reason ||= 'För kort mättid';
  const goal = reason ? null : [pair, ...cameras].every(view =>
    view.fps >= 59.5 && !view.long && view.latency95 <= 11 && view.latencyMax <= 50);
  return {...pair, cameras, frames: rows.length, elapsedMs, goal,
    reason: reason || (goal ? '60/60 uppnått' : '60/60 återstår')};
}

export async function measurePair({contexts: supplied, draw, signal, onProgress, frames = 720, calibrate = false}) {
  // Keep the original fence owners even if the caller tears down the view list.
  const contexts = Array.from(supplied ?? []);
  if (contexts.length !== 2 || contexts[0] === contexts[1] ||
      !contexts.every(gl => gl?.fenceSync && gl.clientWaitSync && gl.deleteSync)) {
    throw Error('Två separata WebGL 2-kontexter krävs');
  }
  if (!Number.isSafeInteger(frames) || frames < 2) throw Error('Minst två bildpar krävs');
  if (contexts.some(gl => busy.has(gl))) throw Error('Mätning pågår redan');
  signal?.throwIfAborted();
  const sizes = contexts.map(gl => ({width: gl.drawingBufferWidth, height: gl.drawingBufferHeight}));
  const devices = contexts.map(rendererKind);
  const software = devices.includes('software');
  const small = sizes.some(({width, height}) => Math.min(width, height) < 512);
  const total = software || small ? Math.min(frames, 60) : frames;
  const reason = software ? 'Mjukvarurendering' : devices.includes('unknown') ? 'Okänd grafikhårdvara'
    : small ? 'Liten bildyta' : total < 720 ? 'Färre än 720 bildpar' : '';
  const warmup = total <= 60 ? 4 : 30;
  const rows = [], fences = [null, null];
  const started = now();
  let lastPair = started, due = 0, origin, interrupt, fault;
  let frameId, wake, timer, baseline;

  function invalidate(error) {
    fault ??= error;
    interrupt?.(fault);
  }
  const abort = () => invalidate(signal.reason);
  const hidden = () => { if (document.hidden) invalidate(Error('Fliken doldes under mätningen')); };
  function check() {
    if (fault) throw fault;
    signal?.throwIfAborted();
    if (document.hidden) throw Error('Mätningen kräver en synlig flik');
    if (now() - lastPair > 10000 || now() - started > 240000) throw Error('Tidsgräns för mätningen');
    contexts.forEach((gl, i) => {
      if (gl.isContextLost()) throw Error('Grafikkontexten förlorades');
      if (!sizes[i].width || !sizes[i].height || sizes[i].width !== gl.drawingBufferWidth ||
          sizes[i].height !== gl.drawingBufferHeight) throw Error('Bildytans storlek ändrades');
    });
  }
  // Keep the frame request alive while we wait for the GPU. Asking only after
  // the last receipt risks missing the compositor deadline on every frame.
  function pulse(tick) {
    frameId = requestAnimationFrame(pulse);
    wake?.(tick);
  }
  // A pulse can also wake a pending timer poll. If both fences have completed,
  // use this same pulse for the next pair. Never queue stale frame timestamps.
  function pause(frame) {
    check();
    return new Promise((resolve, reject) => {
      wake = tick => {
        clearTimeout(timer);
        wake = interrupt = null;
        resolve(tick);
      };
      if (!frame) timer = setTimeout(wake, 1);
      interrupt = error => {
        clearTimeout(timer);
        wake = interrupt = null;
        reject(error);
      };
    });
  }
  function release(gl, i) {
    if (fences[i]) gl.deleteSync(fences[i]);
    fences[i] = null;
  }
  function verify() {
    check();
    if (contexts.some(gl => gl.getError() !== gl.NO_ERROR)) throw Error('WebGL-fel under mätningen');
  }

  contexts.forEach(gl => busy.add(gl));
  signal?.addEventListener('abort', abort);
  document.addEventListener('visibilitychange', hidden);
  const watchdog = setInterval(() => {
    try { check(); } catch (error) { invalidate(error); }
  }, 1000);
  try {
    verify();
    frameId = requestAnimationFrame(pulse);
    if (calibrate) {
      // Same room and effects, with the medal stationary. This measures the
      // browser's animation cadence, not the physical refresh rate of a panel.
      for (let i=0; i<5; i++) await pause(true);
      const idle = [];
      for (let i=0; i<=42; i++) idle.push(await pause(true));
      const dt = idle.at(-1)-idle[0];
      if (dt > 0) baseline = (idle.length-1)*1000/dt;
      lastPair = now();
    }
    onProgress?.(0, total);
    let tick;
    for (let n = -warmup; n < total; n++) {
      while (tick == null || tick + .8 < due) tick = await pause(true);
      check();
      // Same phase as the board's pair clock, including on 75/120/144 Hz.
      due = due && Math.abs(tick - due) < step ? due + step : tick + step;
      const start = now(), answers = [null, null];
      origin ??= start;
      for (const [i, gl] of contexts.entries()) {
        const sent = draw(i, (start - origin) / 1000);
        // The medal stage returns a triangle count. A plain submit callback
        // can also return void, or explicitly decline a frame with false.
        if (sent === false || sent?.then || (typeof sent === 'number' && !(sent > 0))) {
          throw Error('Ofullständig kamerabild');
        }
        check();
        fences[i] = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!fences[i]) throw Error('Kunde inte skapa grafikkvittens');
        gl.flush();
      }
      do {
        // Poll both independently in the same event-loop turn, after yielding.
        tick = await pause(false);
        check();
        for (const [i, gl] of contexts.entries()) {
          if (!fences[i]) continue;
          const status = gl.clientWaitSync(fences[i], 0, 0);
          if (status === gl.TIMEOUT_EXPIRED) continue;
          if (status !== gl.ALREADY_SIGNALED && status !== gl.CONDITION_SATISFIED) {
            throw Error('Grafikkvittensen misslyckades');
          }
          answers[i] = now();
          release(gl, i);
        }
      } while (fences.some(Boolean));
      lastPair = now();
      if (n === -1) { verify(); due = 0; }
      if (n < 0) continue;
      rows.push({start, answers});
      if (rows.length === total || rows.length % Math.ceil(total / 20) === 0) {
        onProgress?.(rows.length, total);
      }
    }
    verify();
    return {...result(rows, sizes, reason), baseline};
  } finally {
    cancelAnimationFrame(frameId);
    clearTimeout(timer);
    clearInterval(watchdog);
    document.removeEventListener('visibilitychange', hidden);
    signal?.removeEventListener('abort', abort);
    contexts.forEach(gl => busy.delete(gl));
    contexts.forEach(release);
  }
}
