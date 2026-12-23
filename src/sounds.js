// anicon sounds: the click sounds. The runtime fetches this file the first time an icon
// asks for a sound, so pages that never use sound do not load it.
// Every sound is made in the browser with Web Audio; there are no audio files.
//
// A sound is [level, ...voices]. A voice is [wave, pitch, seconds, gain, at, options]:
//   wave     'sine' | 'triangle' | 'square' | 'sawtooth', or 'noise' (white noise through
//            a band-pass filter tuned to the pitch)
//   pitch    Hz, or [from, to] for a glide
//   seconds  how long the voice takes to die away
//   gain     how loud it is at its peak
//   at       seconds after the click that it starts (default 0)
//   options  a: attack seconds · h: seconds held at the peak before it dies away ·
//            q: filter sharpness · f: [type, from, to] filter for a pitched wave ·
//            lfo: [Hz, depth, 'pitch' | 'gain'] a wobble in pitch (depth in Hz) or loudness

// A struck note, like a small mallet on a bar: the note, and two overtones that fade first.
const struck = (hz, seconds, gain, at = 0) => [
  ['sine', hz, seconds, gain, at],
  ['sine', hz * 2, seconds * 0.5, gain * 0.25, at],
  ['sine', hz * 4, seconds * 0.22, gain * 0.1, at],
];
// A small mechanical tap: a burst of noise with a short falling tone under it.
const tap = (hz, gain, at = 0, seconds = 0.02) => [
  ['noise', hz * 2, 0.008, gain, at],
  ['triangle', [hz, hz * 0.7], seconds, gain * 0.7, at],
];
// The same voices again, later.
const again = (voices, at, scale = 1) => voices.map(([wave, pitch, seconds, gain, start = 0, options]) => [wave, pitch, seconds, gain * scale, start + at, options]);

const trill = { h: 0.16, lfo: [24, 1, 'gain'] };
const horn = { h: 0.09, f: ['lowpass', 2200] };
const chip = { f: ['lowpass', 3800] };
const strum = { f: ['lowpass', 5000, 500] };
const knock = [['sine', [430, 230], 0.07, 0.6], ['noise', 900, 0.018, 0.7, 0, { q: 2 }], ['triangle', [860, 600], 0.035, 0.2]];
const thump = [['triangle', [360, 150], 0.13, 0.6], ['sine', [180, 80], 0.15, 0.4], ['noise', 900, 0.02, 0.8, 0, { q: 1.2 }]];
const ringing = [['sine', 1568, 0.09, 0.3, 0, trill], ['sine', 1976, 0.09, 0.2, 0, trill], ['sine', 3136, 0.06, 0.06, 0, trill]];
const honk = [['square', 392, 0.05, 0.14, 0, horn], ['square', 494, 0.05, 0.14, 0, horn]];

const SOUNDS = {
  __proto__: null,
  // Everyday feedback
  pop: [0.71, ['sine', [700, 140], 0.14, 0.6], ['triangle', [1400, 380], 0.06, 0.14], ['noise', 2600, 0.012, 0.5]],
  tick: [1.39, ['triangle', [2100, 1500], 0.028, 0.3], ['noise', 4200, 0.014, 0.22], ['sine', [520, 400], 0.03, 0.12]],
  click: [1.2, ...tap(1500, 0.5), ...tap(1100, 0.22, 0.07)],
  whoosh: [1.86, ['noise', [450, 6500], 0.34, 0.5, 0, { a: 0.1, q: 1.1 }], ['noise', [300, 2400], 0.34, 0.25, 0, { a: 0.13, q: 0.7 }]],
  swoop: [1.11, ['noise', [5600, 380], 0.3, 0.5, 0, { a: 0.04, q: 1.1 }], ['sine', [1000, 200], 0.26, 0.12, 0, { a: 0.03 }]],
  rattle: [0.84, ...[0, 0.045, 0.085, 0.13, 0.17].flatMap((at, i) => [['noise', 4500, 0.025, i % 2 ? 0.75 : 1.1, at, { q: 1.2 }], ['triangle', i % 2 ? 560 : 700, 0.02, 0.1, at]])],
  wobble: [0.87, ['sine', [440, 310], 0.3, 0.45, 0, { a: 0.01, lfo: [13, 55, 'pitch'] }], ['triangle', [880, 620], 0.22, 0.18, 0, { lfo: [13, 110, 'pitch'] }]],
  up: [0.67, ...struck(587.33, 0.16, 0.4), ...struck(880, 0.3, 0.45, 0.085)],
  down: [0.72, ...struck(880, 0.16, 0.4), ...struck(587.33, 0.3, 0.45, 0.085)],
  // Bells and notes
  ding: [0.43, ['sine', 1318.5, 0.8, 0.42], ['sine', 2637, 0.4, 0.12], ['sine', 3633, 0.3, 0.1], ['sine', 7125, 0.12, 0.05], ['noise', 5000, 0.01, 0.15]],
  ring: [0.44, ...ringing, ...again(ringing, 0.3)],
  success: [0.59, ...struck(1046.5, 0.14, 0.34), ...struck(1318.5, 0.14, 0.34, 0.07), ...struck(1568, 0.36, 0.4, 0.14)],
  message: [0.6, ['sine', 784, 0.2, 0.4, 0, { a: 0.008 }], ['sine', 1046.5, 0.34, 0.45, 0.11, { a: 0.008 }], ['triangle', 1046.5, 0.12, 0.08, 0.11]],
  alert: [0.44, ['triangle', 988, 0.06, 0.4, 0, { h: 0.06 }], ['sine', 1976, 0.05, 0.1, 0, { h: 0.06 }], ['triangle', 988, 0.07, 0.4, 0.16, { h: 0.06 }], ['sine', 1976, 0.05, 0.1, 0.16, { h: 0.06 }]],
  sparkle: [1.05, ['sine', 2093, 0.16, 0.2], ['sine', 2637, 0.16, 0.18, 0.05], ['sine', 3136, 0.16, 0.2, 0.1], ['sine', 3951, 0.18, 0.16, 0.15], ['sine', 4699, 0.26, 0.14, 0.2], ['sine', 6272, 0.1, 0.05, 0.1], ['sine', 8372, 0.1, 0.04, 0.2]],
  coin: [0.37, ['square', 987.8, 0.07, 0.16, 0, { f: ['lowpass', 4500] }], ['sine', 987.8, 0.07, 0.25], ['square', 1318.5, 0.38, 0.16, 0.075, { h: 0.04, f: ['lowpass', 4500] }], ['sine', 1318.5, 0.42, 0.28, 0.075, { h: 0.04 }]],
  clink: [0.55, ['sine', 2349, 0.6, 0.3], ['sine', 5450, 0.3, 0.1], ['sine', 9980, 0.12, 0.04], ['noise', 6000, 0.008, 0.2], ['sine', 2794, 0.5, 0.22, 0.07], ['sine', 6480, 0.25, 0.07, 0.07], ['noise', 7000, 0.008, 0.15, 0.07]],
  pluck: [0.7, ...[440, 554.37, 659.25].flatMap((hz, i) => [['sawtooth', hz, 0.45, 0.28, i * 0.07, strum], ['triangle', hz, 0.3, 0.2, i * 0.07]])],
  beep: [0.27, ['square', 1900, 0.04, 0.12, 0, { h: 0.08, f: ['lowpass', 5000] }], ['sine', 1900, 0.04, 0.3, 0, { h: 0.08 }]],
  blip: [1.53, ['square', 660, 0.06, 0.16, 0, chip], ['square', 990, 0.06, 0.16, 0.065, chip], ['square', 1320, 0.12, 0.16, 0.13, chip]],
  horn: [0.74, ...honk, ...again(honk, 0.17)],
  chirp: [1.2, ['sine', [2500, 5200], 0.09, 0.3], ['sine', [3600, 2400], 0.07, 0.25, 0.075], ['sine', [2700, 5600], 0.1, 0.3, 0.17]],
  // Things
  shutter: [1, ['noise', 1800, 0.02, 1.2, 0, { q: 1.2 }], ['triangle', [500, 250], 0.03, 0.2], ['noise', 3400, 0.025, 1.1, 0.085, { q: 1.5 }], ['noise', 1000, 0.06, 0.6, 0.09]],
  zap: [1.82, ['sawtooth', [2400, 110], 0.16, 0.3, 0, { f: ['bandpass', 1800, 600] }], ['noise', [6000, 1500], 0.12, 0.25], ['square', [140, 60], 0.1, 0.12, 0.02, { f: ['lowpass', 900] }]],
  drop: [1.02, ['sine', [450, 2600], 0.14, 0.5], ['sine', [800, 3600], 0.1, 0.18, 0.1]],
  beat: [0.77, ...thump, ...again(thump, 0.17, 0.8)],
  scribble: [2.48, ['noise', [2500, 4400], 0.1, 0.35, 0, { a: 0.015, q: 1.6 }], ['noise', [4200, 2400], 0.09, 0.3, 0.09, { a: 0.012, q: 1.6 }], ['noise', [2600, 5000], 0.13, 0.35, 0.17, { a: 0.02, q: 1.6 }]],
  paper: [2.02, ['noise', [2200, 6000], 0.14, 0.32, 0, { a: 0.03, q: 0.6 }], ['noise', [5200, 2600], 0.12, 0.2, 0.07, { a: 0.02, q: 0.6 }]],
  trash: [1.24, ['noise', 2400, 0.03, 0.9, 0, { q: 1.4 }], ['noise', 1700, 0.03, 0.66, 0.035], ['noise', 3100, 0.03, 0.84, 0.06], ['noise', 2000, 0.03, 0.6, 0.1], ['noise', 2700, 0.03, 0.75, 0.13], ['triangle', [260, 90], 0.14, 0.4, 0.17], ['noise', 500, 0.05, 0.5, 0.17, { q: 0.8 }]],
  lock: [1.09, ...tap(2000, 0.5), ['noise', 1300, 0.03, 0.9, 0.075, { q: 1.5 }], ['triangle', [420, 240], 0.06, 0.3, 0.075], ['triangle', [1100, 800], 0.035, 0.2, 0.075]],
  unlock: [1.23, ['noise', 1300, 0.03, 0.9, 0, { q: 1.5 }], ['triangle', [330, 240], 0.05, 0.3], ...tap(1700, 0.45, 0.08), ['sine', [1300, 2600], 0.12, 0.25, 0.085]],
  knock: [0.84, ...knock, ...again(knock, 0.13, 0.8)],
  ratchet: [1.6, ...[0, 0.05, 0.095, 0.135, 0.17].flatMap((at, i) => tap(1200 + i * 110, 0.34, at, 0.014))],
  ticktock: [1.25, ...tap(1900, 0.4, 0, 0.028), ['sine', 620, 0.035, 0.2], ...tap(1400, 0.4, 0.2, 0.032), ['sine', 460, 0.04, 0.22, 0.2]],
  boing: [0.99, ['sine', [260, 700], 0.45, 0.45, 0, { lfo: [27, 110, 'pitch'] }], ['triangle', [520, 1400], 0.32, 0.2, 0, { lfo: [27, 220, 'pitch'] }]],
};

/** The name of every sound. */
export const names = Object.keys(SOUNDS);

let audio; // { ctx, out, noise }: one AudioContext and its output chain, made by the first sound

function output(ctx) {
  // Loud moments, such as several sounds at once, are rounded off here, not clipped.
  // A single sound stays under the bend, so it passes through unchanged.
  const mix = ctx.createGain();
  mix.gain.value = 0.5;
  const soft = ctx.createWaveShaper();
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) {
    const level = (i / 512 - 1) * 2;
    const over = Math.abs(level) - 0.6;
    curve[i] = over < 0 ? level : Math.sign(level) * (0.6 + 0.4 * Math.tanh(over / 0.4));
  }
  soft.curve = curve;
  mix.connect(soft);
  soft.connect(ctx.destination);
  // A little of every sound also passes through a short room, so none of them feels dry.
  const out = ctx.createGain();
  const room = ctx.createConvolver();
  const echo = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.22), ctx.sampleRate);
  const tail = echo.getChannelData(0);
  let smooth = 0;
  for (let i = 0; i < tail.length; i++) {
    smooth += (Math.random() * 2 - 1 - smooth) * 0.4;
    tail[i] = smooth * (1 - i / tail.length) ** 4;
  }
  room.buffer = echo;
  const wet = ctx.createGain();
  wet.gain.value = 0.16;
  out.connect(mix);
  out.connect(room);
  room.connect(wet);
  wet.connect(mix);
  // One second of white noise, shared by every noise voice.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const hiss = noise.getChannelData(0);
  for (let i = 0; i < hiss.length; i++) hiss[i] = Math.random() * 2 - 1;
  return { ctx, out, noise };
}

function voice({ ctx, out, noise }, [wave, pitch, seconds, gain, at = 0, o = {}], level, now, tune) {
  const [from, to = from] = [].concat(pitch).map((hz) => hz * tune);
  const { a = 0.003, h = 0 } = o;
  const t = now + at;
  const end = t + a + h + seconds;
  // Quick rise, natural decay, then down to true silence so the source can stop cleanly.
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(gain * level, t + a);
  amp.gain.setValueAtTime(gain * level, t + a + h);
  amp.gain.exponentialRampToValueAtTime(0.001, end);
  amp.gain.linearRampToValueAtTime(0, end + 0.01);
  let source;
  let filter = o.f;
  if (wave === 'noise') {
    source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    filter = ['bandpass', from, to];
  } else {
    source = ctx.createOscillator();
    source.type = wave;
    source.frequency.setValueAtTime(from, t);
    if (to !== from) source.frequency.exponentialRampToValueAtTime(to, end);
  }
  let last = source;
  if (filter) {
    const [type, f0, f1 = f0] = filter;
    const band = ctx.createBiquadFilter();
    band.type = type;
    band.Q.value = o.q ?? 1;
    band.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) band.frequency.exponentialRampToValueAtTime(f1, end);
    last.connect(band);
    last = band;
  }
  last.connect(amp);
  last = amp;
  if (o.lfo) {
    const [rate, depth, what] = o.lfo;
    const lfo = ctx.createOscillator();
    const swing = ctx.createGain();
    lfo.frequency.value = rate;
    lfo.connect(swing);
    if (what === 'gain') {
      const tremolo = ctx.createGain();
      tremolo.gain.value = 1 - depth / 2;
      swing.gain.value = depth / 2;
      swing.connect(tremolo.gain);
      amp.connect(tremolo);
      last = tremolo;
    } else {
      // The wobble in pitch settles as the voice dies away.
      swing.gain.setValueAtTime(depth, t);
      swing.gain.exponentialRampToValueAtTime(depth / 20, end);
      swing.connect(source.frequency);
    }
    lfo.start(t);
    lfo.stop(end + 0.02);
  }
  last.connect(out);
  if (wave === 'noise') source.start(t, Math.random() * 0.9);
  else source.start(t);
  source.stop(end + 0.02);
}

/** Play a sound by name. Unknown names are silent, and it never throws. */
export function play(name) {
  const sound = SOUNDS[name];
  if (!sound) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!audio || audio.ctx.state === 'closed') audio = output(new AudioCtx());
    const { ctx } = audio;
    const chain = audio;
    const start = () => {
      // No two clicks sound exactly alike: each one is tuned a touch up or down.
      const tune = 0.985 + Math.random() * 0.03;
      const now = ctx.currentTime;
      for (const v of sound.slice(1)) voice(chain, v, sound[0], now, tune);
    };
    if (ctx.state === 'running') start();
    else {
      // Browsers hold audio back until the visitor has interacted with the page. Start
      // when the context wakes up, unless that is so late the sound would come from nowhere.
      const asked = Date.now();
      ctx.resume().then(() => Date.now() - asked < 500 && start()).catch(() => {});
    }
  } catch {
    // No Web Audio here (a very old browser, no audio device): stay silent.
  }
}
