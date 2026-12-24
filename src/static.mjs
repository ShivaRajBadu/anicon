// A static copy of an icon: its artwork as it rests, with nothing of the animation left
// in it. For design tools, which draw an SVG but do not play it.
//
// This file imports nothing, so the Figma plugin's panel can carry it as it is
// (scripts/build.mjs).

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * The artwork inside an animated element tree. Accents are left out, because they show
 * only while an icon plays. So are the parts a toggle shows only when it is on: a toggle
 * comes out as it looks switched off.
 */
export function staticTree(tree) {
  const out = [];
  for (const [tag, attrs, kids] of tree) {
    const cls = ` ${attrs.class || ''} `;
    if (cls.includes(' ani-fx ') || cls.includes(' ani-show-on ')) continue;
    // A toggle that plays as a whole wraps its artwork in one group: keep the artwork.
    if (tag === 'g' && cls.includes(' ani-x ')) {
      out.push(...staticTree(kids || []));
      continue;
    }
    const { class: _class, style: _style, pathLength: _pathLength, ...rest } = attrs;
    out.push(kids ? [tag, rest, staticTree(kids)] : [tag, rest]);
  }
  return out;
}

// A part that takes the icon's colour (a filled dot, say) asks for "currentColor". A
// design tool has no current colour, so the part is given the colour itself.
const nodeToString = ([tag, attrs, kids], color) => {
  const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v === 'currentColor' ? color : v)}"`).join('');
  return kids ? `<${tag}${a}>${kids.map((kid) => nodeToString(kid, color)).join('')}</${tag}>` : `<${tag}${a}/>`;
};

/**
 * A static SVG string for an icon (its data as the library ships it).
 * opts: size (px, default 24), color (default currentColor), strokeWidth (default 2, in
 * units of the 24px grid, as in the library). A filled glyph (a brand logo) takes the
 * colour as its fill and has no stroke.
 */
export function staticSvg(icon, opts = {}) {
  const size = opts.size ?? 24;
  const color = opts.color ?? 'currentColor';
  const filled = icon.root?.fill === 'currentColor';
  const root = {
    xmlns: 'http://www.w3.org/2000/svg',
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    ...(filled
      ? { fill: color, stroke: 'none' }
      : { fill: 'none', stroke: color, 'stroke-width': opts.strokeWidth ?? 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  };
  const a = Object.entries(root).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  return `<svg${a}>${staticTree(icon.tree).map((node) => nodeToString(node, color)).join('')}</svg>`;
}
