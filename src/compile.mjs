// Turn analysed motion parts into an SVG element tree: [tag, attrs, children?].
//
// No wrapper groups are added: every animated element keeps its original position in
// the source paint order, so a resting icon renders pixel-identically to the static icon. A part
// that moves several elements together gives each of them the same transform and a
// shared pivot expressed in viewBox units (transform-box: view-box).
//
// Accents (`fx`) are the one thing added to the artwork: short lines that show only
// while the icon plays. They come after the artwork and carry display="none", so at
// rest, and without the stylesheet, they are not drawn at all and the icon paints
// exactly as its static artwork does. Playing switches them on; opacity="0" then keeps
// them unseen until their keyframes show them, and all along under reduced motion.
import { describe, union } from './geometry.mjs';
import { PRESETS } from './presets.mjs';

export const VAR = { o: '--ani-o', tb: '--ani-tb', dx: '--ani-dx', dy: '--ani-dy', deg: '--ani-deg', s: '--ani-s', amp: '--ani-amp', delay: '--ani-delay', at: '--ani-at', from: '--ani-from', dist: '--ani-dist', fade: '--ani-fade' };
// Presets that draw along the stroke need its length normalised to 1.
const ALONG_STROKE = new Set(['draw', 'shoot']);
const r = (v) => Math.round(v * 100) / 100;

function style(vars, index) {
  const out = [];
  if (index) out.push(`--ani-i:${index}`);
  for (const [k, v] of Object.entries(vars || {})) {
    if (v === undefined || v === null || (k === 'delay' && v === '0ms')) continue;
    if (!VAR[k]) throw new Error(`unknown motion var ${k}`);
    out.push(`${VAR[k]}:${v}`);
  }
  return out.join(';');
}

/** Resolve a percentage/keyword origin against a box into viewBox pixels. */
export function originPx(origin, box) {
  const words = (origin || 'center').trim().split(/\s+/);
  const kw = { left: '0%', right: '100%', top: '0%', bottom: '100%', center: '50%' };
  const [ox, oy = '50%'] = words.map((w) => kw[w] || w);
  const resolve = (v, start, size) => (v.endsWith('%') ? start + (parseFloat(v) / 100) * size : start + parseFloat(v));
  return `${r(resolve(ox, box.x1, box.w))}px ${r(resolve(oy, box.y1, box.h))}px`;
}

const motionAttrs = (anim, st, accent) => ({
  class: `ani-x ani-${anim}${accent ? ' ani-fx' : ''}`,
  ...(accent ? { display: 'none', opacity: 0 } : {}),
  ...(st ? { style: st } : {}),
  ...(ALONG_STROKE.has(anim) ? { pathLength: 1 } : {}),
});

/**
 * `parts` move elements of the artwork: { els, anim, each, vars }.
 * `fx` are accents added after it: { tag, attrs, anim, vars }.
 */
export function compile(nodes, parts, fx = []) {
  const E = describe(nodes);
  const attrsFor = new Map();
  for (const p of parts) {
    const shared = !p.each && p.els.length > 1 && p.vars?.tb !== 'view-box';
    let vars = p.vars || {};
    if (shared) {
      const box = union(p.els.map((i) => E[i]));
      vars = { ...vars, tb: 'view-box', o: originPx(vars.o || PRESETS[p.anim].origin, box) };
    }
    p.els.forEach((i, pos) => attrsFor.set(i, motionAttrs(p.anim, style(vars, p.each ? pos : 0))));
  }
  return [
    ...nodes.map(([tag, attrs], i) => [tag, { ...attrs, ...(attrsFor.get(i) || {}) }]),
    ...fx.map((f) => [f.tag, { ...f.attrs, ...motionAttrs(f.anim, style(f.vars), true) }]),
  ];
}

export function usedPresets(tree, out = new Set()) {
  for (const [, attrs, kids] of tree) {
    const m = attrs.class && attrs.class.match(/ani-x ani-([\w-]+)/);
    if (m) out.add(m[1]);
    if (kids) usedPresets(kids, out);
  }
  return out;
}
