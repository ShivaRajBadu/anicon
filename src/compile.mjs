// Turn analysed motion parts into an SVG element tree: [tag, attrs, children?].
//
// No wrapper groups are added: every animated element keeps its original position in
// the source paint order, so a resting icon renders pixel-identically to the static icon. A part
// that moves several elements together gives each of them the same transform and a
// shared pivot expressed in viewBox units (transform-box: view-box).
import { describe, union } from './geometry.mjs';
import { PRESETS } from './presets.mjs';

const VAR = { o: '--ani-o', tb: '--ani-tb', dx: '--ani-dx', dy: '--ani-dy', deg: '--ani-deg', s: '--ani-s', amp: '--ani-amp', delay: '--ani-delay', dist: '--ani-dist', fade: '--ani-fade' };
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
function originPx(origin, box) {
  const words = (origin || 'center').trim().split(/\s+/);
  const kw = { left: '0%', right: '100%', top: '0%', bottom: '100%', center: '50%' };
  const [ox, oy = '50%'] = words.map((w) => kw[w] || w);
  const resolve = (v, start, size) => (v.endsWith('%') ? start + (parseFloat(v) / 100) * size : start + parseFloat(v));
  return `${r(resolve(ox, box.x1, box.w))}px ${r(resolve(oy, box.y1, box.h))}px`;
}

export function compile(nodes, parts) {
  const E = describe(nodes);
  const attrsFor = new Map();
  for (const p of parts) {
    const shared = !p.each && p.els.length > 1 && p.vars?.tb !== 'view-box';
    let vars = p.vars || {};
    if (shared) {
      const box = union(p.els.map((i) => E[i]));
      vars = { ...vars, tb: 'view-box', o: originPx(vars.o || PRESETS[p.anim].origin, box) };
    }
    p.els.forEach((i, pos) => {
      const st = style(vars, p.each ? pos : 0);
      attrsFor.set(i, {
        class: `ani-x ani-${p.anim}`,
        ...(st ? { style: st } : {}),
        ...(p.anim === 'draw' ? { pathLength: 1 } : {}),
      });
    });
  }
  return nodes.map(([tag, attrs], i) => [tag, { ...attrs, ...(attrsFor.get(i) || {}) }]);
}

export function usedPresets(tree, out = new Set()) {
  for (const [, attrs, kids] of tree) {
    const m = attrs.class && attrs.class.match(/ani-x ani-([\w-]+)/);
    if (m) out.add(m[1]);
    if (kids) usedPresets(kids, out);
  }
  return out;
}
