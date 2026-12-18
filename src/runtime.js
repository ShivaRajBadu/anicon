// animated-svg-icons runtime: render animated icons as SVG strings or DOM nodes,
// inject the shared stylesheet, replay animations on click and switch toggle icons.
// Works in browsers and in Node (string rendering only).

const CSS = '__ANI_CSS__';
const STYLE_ID = 'animated-svg-icons-styles';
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

/**
 * Click behaviour: toggle icons switch state; other icons replay when their trigger
 * is hover (default) or click. Set `managed` when a framework owns the state.
 */
export function bindClick(svg, { managed = false } = {}) {
  if (svg.__aniBound) return svg;
  svg.__aniBound = true;
  svg.addEventListener('click', () => {
    const t = svg.getAttribute('data-ani-trigger');
    if (t === 'none') return;
    if (isToggle(svg)) {
      if (!managed) setState(svg);
    } else if (!t || t === 'hover' || t === 'click') play(svg);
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
 * Replace placeholders like <i data-animated-icon="bell" data-trigger="loop"></i>
 * with animated SVGs. `icons` maps names (kebab or Pascal case) to icon data.
 */
export function createIcons({ icons, root = typeof document !== 'undefined' ? document : null, attr = 'data-animated-icon', ...opts } = {}) {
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
      class: [el.getAttribute('class'), opts.class].filter(Boolean).join(' '),
    });
    el.replaceWith(svg);
  }
}
