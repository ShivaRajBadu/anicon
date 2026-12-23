// anicon runtime: render animated icons as SVG strings or DOM nodes,
// inject the shared stylesheet, replay animations on click, switch toggle icons
// and play optional click sounds.
// Works in browsers and in Node (string rendering only).

const CSS = '__ANI_CSS__';
const STYLE_ID = 'anicon-styles';
const SVG_NS = 'http://www.w3.org/2000/svg';

export const defaultAttributes = {
  xmlns: SVG_NS,
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};

export const css = CSS;

/** Insert the shared stylesheet once (no-op outside the browser). */
export function injectStyles(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// The click sound that suits each motion; a motion that is not listed pops.
const SOUND_MOTIONS = {
  ding: 'ring twinkle',
  whoosh: 'spin roll flip flip-y through drive slide drift flicker',
  rattle: 'shake wiggle',
  tick: 'draw nudge write grow-x grow-y press tap zoom fall blink flash',
};

/**
 * The sound an icon makes when rendered with `sound: true`: a sound name, or 'toggle'
 * for toggle icons (up when switching on, down when switching off).
 */
export const soundFor = (icon) => (icon.toggle ? 'toggle' : Object.keys(SOUND_MOTIONS).find((s) => SOUND_MOTIONS[s].split(' ').includes(icon.motion)) || 'pop');

/** Root <svg> attributes for an icon and render options. */
export function rootAttributes(icon, opts = {}) {
  const size = opts.size ?? 24;
  const strokeWidth = opts.strokeWidth ?? 2;
  const attrs = {
    ...defaultAttributes,
    width: size,
    height: size,
    stroke: opts.color ?? 'currentColor',
    'stroke-width': opts.absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth,
    class: ['ani', `ani-icon-${icon.name}`, opts.class].filter(Boolean).join(' '),
    'aria-hidden': 'true',
    ...icon.root,
  };
  // Filled glyphs (brand logos) take the colour as fill.
  if (icon.root?.fill === 'currentColor' && opts.color) attrs.fill = opts.color;
  if (icon.toggle && opts.state !== undefined) attrs['data-state'] = opts.state === true || opts.state === 'on' ? 'on' : 'off';
  if (opts.trigger && opts.trigger !== 'hover') attrs['data-ani-trigger'] = opts.trigger;
  if (opts.sound) attrs['data-ani-sound'] = opts.sound === true ? soundFor(icon) : opts.sound;
  if (opts.duration) attrs.style = `--ani-duration:${typeof opts.duration === 'number' ? `${opts.duration}ms` : opts.duration}`;
  return attrs;
}

function nodeToString([tag, attrs, children]) {
  const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  return children ? `<${tag}${a}>${children.map(nodeToString).join('')}</${tag}>` : `<${tag}${a}/>`;
}

/**
 * Render an icon to an SVG string.
 * opts: size, color, strokeWidth, absoluteStrokeWidth, trigger ('hover'|'click'|'loop'|'none'),
 *       duration (ms or CSS time), class, state (toggle icons: 'on' | 'off'),
 *       sound (true for the icon's own click sound, or a sound name),
 *       standalone (embed the stylesheet).
 */
export function toSvg(icon, opts = {}) {
  const attrs = rootAttributes(icon, opts);
  const style = opts.standalone ? `<style>${opts.standaloneCss || CSS}</style>` : '';
  const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  return `<svg${a}>${style}${icon.tree.map(nodeToString).join('')}</svg>`;
}

function build(doc, [tag, attrs, children]) {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (children) for (const c of children) el.appendChild(build(doc, c));
  return el;
}

/** Restart the icon's animation (used for click and programmatic triggers). */
export function play(svg) {
  if (!svg || !svg.classList) return Promise.resolve();
  svg.classList.remove('ani-playing');
  svg.classList.add('ani-resetting');
  // Force a style flush so the animation restarts even if it already ran on hover.
  void svg.getBoundingClientRect();
  svg.classList.remove('ani-resetting');
  svg.classList.add('ani-playing');
  const token = (svg.__aniPlay = (svg.__aniPlay || 0) + 1);
  const anims = typeof svg.getAnimations === 'function' ? svg.getAnimations({ subtree: true }) : [];
  return Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => {
    if (svg.__aniPlay === token) svg.classList.remove('ani-playing');
  });
}

/** Stop a running animation and return the icon to rest. */
export function stop(svg) {
  if (!svg || !svg.classList) return;
  svg.__aniPlay = (svg.__aniPlay || 0) + 1;
  svg.classList.remove('ani-playing');
}

/** Is this a two-state toggle icon? */
export const isToggle = (svg) => !!svg && svg.hasAttribute && svg.hasAttribute('data-ani-toggle');

/** Read a toggle icon's state: true when on. */
export const getState = (svg) => !!svg && svg.getAttribute('data-state') === 'on';

/**
 * Switch a toggle icon on/off (default: flip it). Fires a bubbling `ani-toggle`
 * event with `detail.on`.
 */
export function setState(svg, on = !getState(svg)) {
  if (!isToggle(svg)) return false;
  if (getState(svg) === on) return on;
  svg.setAttribute('data-state', on ? 'on' : 'off');
  if (on) play(svg);
  svg.dispatchEvent(new CustomEvent('ani-toggle', { bubbles: true, detail: { on } }));
  return on;
}

// ---- click sounds --------------------------------------------------------
// Off by default: an icon makes a sound on click only when it is rendered with `sound`.
// The sounds are synthesised with Web Audio, so there are no audio files to load.
// A voice is [wave, start Hz, end Hz, seconds, peak gain, delay, attack]; 'noise' is
// white noise through a band-pass filter that sweeps between the two pitches.
const SOUNDS = {
  __proto__: null,
  pop: [['sine', 600, 250, 0.12, 0.22]],
  tick: [['triangle', 1500, 1100, 0.03, 0.12]],
  ding: [['sine', 1320, 1320, 0.6, 0.13], ['sine', 2640, 2640, 0.25, 0.05], ['sine', 3960, 3960, 0.12, 0.025]],
  whoosh: [['noise', 500, 4000, 0.26, 0.45, 0, 0.06]],
  rattle: [['triangle', 720, 720, 0.04, 0.12], ['triangle', 600, 600, 0.04, 0.12, 0.045], ['triangle', 720, 720, 0.04, 0.12, 0.09], ['triangle', 600, 600, 0.04, 0.12, 0.135]],
  up: [['sine', 520, 520, 0.09, 0.16], ['sine', 780, 780, 0.13, 0.16, 0.075]],
  down: [['sine', 780, 780, 0.09, 0.16], ['sine', 520, 520, 0.13, 0.16, 0.075]],
};
const MUTE_KEY = 'anicon-muted';
let muted; // read from storage the first time it is needed
let audio; // one shared AudioContext, created by the first sound

/** Has the visitor muted the icon sounds? The choice is remembered in localStorage. */
export function isMuted() {
  if (muted === undefined) {
    try {
      muted = window.localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      muted = false; // no window (Node), or storage is blocked
    }
  }
  return muted;
}

/**
 * Mute or unmute every icon sound (default: flip it). The choice is remembered across
 * visits and announced with an `ani-mute` event on `document` (`detail.muted`).
 */
export function setMuted(on = !isMuted()) {
  muted = !!on;
  try {
    if (muted) window.localStorage.setItem(MUTE_KEY, '1');
    else window.localStorage.removeItem(MUTE_KEY);
  } catch {
    // Storage is unavailable: the choice still holds for this page.
  }
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('ani-mute', { detail: { muted } }));
  return muted;
}

function voice(ctx, [wave, from, to, seconds, peak, delay = 0, attack = 0.004], now) {
  const t = now + delay;
  const end = t + seconds;
  // Quick rise, natural decay, then down to true silence so the source can stop cleanly.
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, end);
  gain.gain.linearRampToValueAtTime(0, end + 0.01);
  gain.connect(ctx.destination);
  let source;
  if (wave === 'noise') {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * (seconds + 0.05)), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(to, end);
    source.connect(band);
    band.connect(gain);
  } else {
    source = ctx.createOscillator();
    source.type = wave;
    source.frequency.setValueAtTime(from, t);
    if (to !== from) source.frequency.exponentialRampToValueAtTime(to, end);
    source.connect(gain);
  }
  source.start(t);
  source.stop(end + 0.02);
}

/**
 * Play a sound by name ('pop', 'tick', 'ding', 'whoosh', 'rattle', 'up', 'down'), or the
 * sound of an icon element that was rendered with `sound`. For a toggle icon `on` picks
 * up or down (default: the icon's current state). Silent when muted, and it never throws.
 */
export function playSound(target = 'pop', on) {
  const el = target && target.getAttribute ? target : null;
  let name = el ? el.getAttribute('data-ani-sound') : target;
  if (name === 'toggle') name = (on ?? (el ? getState(el) : true)) ? 'up' : 'down';
  const voices = SOUNDS[name];
  if (!voices || isMuted()) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!audio || audio.state === 'closed') audio = new AudioCtx();
    const ctx = audio;
    const start = () => voices.forEach((v) => voice(ctx, v, ctx.currentTime));
    if (ctx.state === 'running') start();
    else {
      // Browsers hold audio back until the visitor has interacted with the page. Start
      // when the context wakes up, unless that is so late the sound would come from nowhere.
      const asked = Date.now();
      ctx.resume().then(() => Date.now() - asked < 500 && start()).catch(() => {});
    }
  } catch {
    // No Web Audio here (Node, a very old browser, no audio device): stay silent.
  }
}

/**
 * Click behaviour: toggle icons switch state; other icons replay when their trigger
 * is hover (default) or click. Icons rendered with `sound` also play it.
 * Set `managed` when a framework owns the state.
 */
export function bindClick(svg, { managed = false } = {}) {
  if (svg.__aniBound) return svg;
  svg.__aniBound = true;
  svg.addEventListener('click', () => {
    const t = svg.getAttribute('data-ani-trigger');
    if (t === 'none') return;
    // A toggle sounds for the state this click switches it to.
    const on = isToggle(svg) ? !getState(svg) : undefined;
    if (on !== undefined) {
      if (!managed) setState(svg, on);
    } else if (!t || t === 'hover' || t === 'click') play(svg);
    playSound(svg, on);
  });
  return svg;
}

/** Create a live SVG element (browser). */
export function createElement(icon, opts = {}) {
  const doc = opts.document || document;
  injectStyles(doc);
  const svg = build(doc, ['svg', rootAttributes(icon, opts), icon.tree]);
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) svg.setAttribute(k, v);
  return opts.click === false ? svg : bindClick(svg);
}

const toPascal = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
export const componentName = toPascal;

/**
 * Replace placeholders like <i data-anicon="bell" data-trigger="loop"></i>
 * with animated SVGs. `icons` maps names (kebab or Pascal case) to icon data.
 */
export function createIcons({ icons, root = typeof document !== 'undefined' ? document : null, attr = 'data-anicon', ...opts } = {}) {
  if (!root || !icons) throw new Error('createIcons needs { icons } in a browser');
  const lookup = (n) => icons[n] || icons[toPascal(n)];
  for (const el of root.querySelectorAll(`[${attr}]`)) {
    const icon = lookup(el.getAttribute(attr));
    if (!icon) continue;
    const svg = createElement(icon, {
      ...opts,
      size: el.getAttribute('data-size') || opts.size,
      trigger: el.getAttribute('data-trigger') || opts.trigger,
      strokeWidth: el.getAttribute('data-stroke-width') || opts.strokeWidth,
      sound: el.hasAttribute('data-sound') ? el.getAttribute('data-sound') || true : opts.sound,
      class: [el.getAttribute('class'), opts.class].filter(Boolean).join(' '),
    });
    el.replaceWith(svg);
  }
}
