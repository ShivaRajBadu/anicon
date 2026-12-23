// anicon runtime: render animated icons as SVG strings or DOM nodes,
// inject the shared stylesheet, replay animations on click, switch toggle icons
// and play optional click sounds (the sounds themselves load on demand from sounds.js).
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

/**
 * The sound an icon makes when rendered with `sound: true`: a sound name, or 'toggle'
 * for toggle icons (up when switching on, down when switching off).
 */
export const soundFor = (icon) => (icon.toggle ? 'toggle' : icon.sound || 'pop');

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
// The sounds are synthesised with Web Audio, so there are no audio files to load. The
// synthesiser and the sounds live in sounds.js, which is fetched the first time an icon
// asks for sound, so a page without sound never loads it.
const MUTE_KEY = 'anicon-muted';
let muted; // read from storage the first time it is needed
let sounds; // the sounds module, once it has loaded
let loading; // its import, while that is under way

/**
 * Fetch the sounds ahead of the first click. Icons rendered with `sound` do this
 * themselves; call it when you only use playSound() and want the first one on time.
 */
export function loadSounds() {
  if (!loading) {
    loading = (typeof window === 'undefined' ? Promise.resolve() : import('./sounds.js')).then(
      (module) => { sounds = module; },
      () => { loading = undefined; }, // offline or blocked: stay silent and try again next time
    );
  }
  return loading;
}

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

/**
 * Play a sound by name ('pop', 'ding', 'whoosh', 'coin' …), or the sound of an icon
 * element that was rendered with `sound`. For a toggle icon `on` picks up or down
 * (default: the icon's current state). Silent when muted, and it never throws.
 */
export function playSound(target = 'pop', on) {
  const el = target && target.getAttribute ? target : null;
  let name = el ? el.getAttribute('data-ani-sound') : target;
  if (name === 'toggle') name = (on ?? (el ? getState(el) : true)) ? 'up' : 'down';
  if (!name || isMuted() || typeof window === 'undefined') return;
  if (sounds) return void sounds.play(name);
  // The sounds are still on their way. Play when they arrive, unless that is so late
  // the sound would come from nowhere.
  const asked = Date.now();
  loadSounds().then(() => sounds && Date.now() - asked < 500 && sounds.play(name));
}

/**
 * Click behaviour: toggle icons switch state; other icons replay when their trigger
 * is hover (default) or click. Icons rendered with `sound` also play it.
 * Set `managed` when a framework owns the state.
 */
export function bindClick(svg, { managed = false } = {}) {
  if (svg.__aniBound) return svg;
  svg.__aniBound = true;
  if (svg.hasAttribute('data-ani-sound')) loadSounds();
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
  if (opts.sound) loadSounds();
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
