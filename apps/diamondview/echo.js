// Display times are on the broadcast clock. Do not call either out before the catch.
const cues = [
  [0, 3.65, 'Två lika. Karlskoga med löpare på ettan.'],
  [5.26, 6.95, 'Markboll till shortstop!'],
  [7.99, 8.86, 'En …'],
  [9.4, 10.64, 'Dubbelspel!'],
  [10.85, 15, 'Snabb vändning på tvåan. Nu är baserna tomma.', 'Expert'],
];

export function caption(t) {
  const cue = cues.find(([start, end]) => t >= start && t < end);
  return cue ? {role: cue[3] || 'Referat', text: cue[2]} : null;
}

// A single stereo buffer keeps contact sounds frame-independent, including in slow motion.
// Generate it on the first user gesture. No sampled tracks or background music.
function stadium(ctx) {
  const hz = 16000;
  const buffer = ctx.createBuffer(2, 15 * hz, hz);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    // A diffuse crowd made from overlapping bands of filtered noise.
    for (const frequency of [240, 370, 490, 650, 860, 1100, 1540]) {
      const damp = 0.988, angle = 2 * Math.PI * frequency / hz;
      const feedback = 2 * damp * Math.cos(angle), gain = 0.002 * Math.sin(angle);
      let y = 0, prev = 0;
      for (let i = 0; i < data.length; i++) {
        const next = feedback * y - damp * damp * prev + (Math.random() - 0.5) * gain;
        data[i] += next;
        prev = y;
        y = next;
      }
    }
    function swell(t) { return t < 0 ? 0 : Math.min(1, t * 5) * Math.exp(-t / 1.4); }
    let amp = 0, target = 0;
    for (let i = 0; i < data.length; i++) {
      if (i % 80 === 0) {
        const t = i / hz;
        const crowd = 0.52 + 0.08 * Math.sin(2.6*t + channel) + 0.06 * Math.sin(5.3*t);
        const cheer = 0.9*swell(t-5.38) + 1.1*swell(t-8.08) + 2.45*swell(t-9.54);
        target = (crowd + cheer) * Math.min(1, t*10, (15-t)*4);
      }
      amp += (target - amp) * 0.02;
      data[i] *= amp;
    }
    function hit(at, frequency, volume, decay) {
      const offset = Math.round(at*hz);
      for (let i = 0; i < decay*hz*7; i++) {
        const t = i/hz, phase = t*2*Math.PI*frequency;
        const thud = Math.sin(phase) + 0.46*Math.sin(phase*2.7);
        const crack = (Math.random()-0.5) * 2.3 * Math.exp(-t*145);
        data[offset+i] += volume * Math.exp(-t/decay) * (thud + crack);
      }
    }
    hit(5.2, 505, 0.34, 0.021);
    hit(5.26 + 0.018*channel, 340, 0.048, 0.04);
    hit(6.72, 152, 0.09, 0.013);
    hit(7.99, 178, 0.18, 0.018);
    hit(9.4, 172, 0.21, 0.019);
  }
  return buffer;
}

export function createEcho() {
  const speech = globalThis.speechSynthesis;
  let enabled = false, ctx, track, source, started, speed, previous, line;
  // Browsers often populate this list only after first use.
  function voices() {
    return (speech?.getVoices() || [])
      .filter(v => /^sv(?:[-_]|$)/i.test(v.lang))
      .sort((a,b) => Number(b.localService) - Number(a.localService));
  }
  voices();

  function silence() {
    if (line) {
      line = null;
      speech.cancel();
    }
  }

  function stop() {
    silence();
    source?.stop();
    source = null;
    previous = undefined;
  }

  function enable(on) {
    enabled = Boolean(on);
    if (!enabled) {
      stop();
      ctx?.suspend().catch(() => {});
      return;
    }
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (Audio) {
      try {
        ctx ??= new Audio();
        ctx.resume().catch(() => {});
        track ??= stadium(ctx);
      } catch {
        // Captions and any available speech still work without Web Audio.
      }
    }
  }

  function status() {
    if (!enabled) return 'Ljud av';
    const count = voices().length;
    const voice = count > 1 ? 'Två svenska röster' : 'En svensk röst';
    if (!track) return count ? voice : 'Ljud saknas · välj textning';
    return count ? voice + ' och arenaljud' : 'Endast arenaljud · svensk röst saknas';
  }

  function update(t, playing, rate) {
    if (!enabled) return;
    if (!playing || t >= 15) return stop();
    if (rate !== speed || t < previous || t-previous > 0.65) stop();
    speed = rate;
    if (track && (!source || Math.abs((ctx.currentTime-started)*rate-t) > 0.16)) {
      source?.stop();
      source = ctx.createBufferSource();
      source.buffer = track;
      source.playbackRate.value = rate;
      source.connect(ctx.destination);
      started = ctx.currentTime-t/rate;
      source.start(0, t);
    }
    if (line && t >= line.end) silence();
    if (rate === 1) {
      const cue = cues.find(([at]) => t >= at && (previous === undefined || previous < at)
        && t-at < (at === 0 ? 0.85 : 0.32));
      if (cue && globalThis.SpeechSynthesisUtterance) {
        const available = voices();
        if (available.length) {
          silence();
          const utterance = new SpeechSynthesisUtterance(cue[2]);
          const expert = cue[3] === 'Expert';
          utterance.voice = available[expert ? 1 : 0] || available[0];
          utterance.lang = utterance.voice.lang;
          utterance.rate = expert ? 1.03 : 1.15;
          utterance.pitch = expert ? 0.94 : 1.05;
          line = {utterance, end: cue[1]};
          utterance.onend = utterance.onerror = () => {
            if (line?.utterance === utterance) line = null;
          };
          speech.speak(utterance);
        }
      }
    }
    previous = t;
  }
  return {enable, update, stop, status};
}
