// Geometry helpers: bounding boxes for the flat SVG elements of a 24px stroke icon.
import { svgPathBbox } from 'svg-path-bbox';

export function bbox([tag, a]) {
  switch (tag) {
    case 'path':
      return svgPathBbox(a.d);
    case 'circle':
      return [a.cx - a.r, a.cy - a.r, a.cx + a.r, a.cy + a.r];
    case 'ellipse':
      return [a.cx - a.rx, a.cy - a.ry, a.cx + a.rx, a.cy + a.ry];
    case 'rect':
      return [a.x ?? 0, a.y ?? 0, (a.x ?? 0) + a.width, (a.y ?? 0) + a.height];
    case 'line':
      return [Math.min(a.x1, a.x2), Math.min(a.y1, a.y2), Math.max(a.x1, a.x2), Math.max(a.y1, a.y2)];
    case 'polyline':
    case 'polygon': {
      const n = a.points.trim().split(/[\s,]+/).map(Number);
      const xs = n.filter((_, i) => i % 2 === 0);
      const ys = n.filter((_, i) => i % 2 === 1);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    default:
      throw new Error(`no bbox for <${tag}>`);
  }
}

/** Describe each element of an icon: index, box, size, centre, and a few shape flags. */
export function describe(nodes) {
  return nodes.map((node, i) => {
    const [x1, y1, x2, y2] = bbox(node).map((v) => Math.round(v * 1000) / 1000);
    const w = x2 - x1;
    const h = y2 - y1;
    const [tag, attrs] = node;
    const d = tag === 'path' ? attrs.d.trim() : '';
    // A single straight segment: "M2 2l20 20", "m2 2 20 20", "M12 2v4", <line>.
    const nums = d.match(/-?(?:\d*\.\d+|\d+)/g) || [];
    const straight =
      tag === 'line' ||
      (/^[Mm][^a-zA-Z]+[HhVv][^a-zA-Z]+$/.test(d) && nums.length === 3) ||
      (/^[Mm][^a-zA-Z]+[Ll]?[^a-zA-Z]+$/.test(d) && nums.length === 4);
    // Straight segments get a geometric key so <line> and "M..v.." variants compare equal.
    let key = JSON.stringify(node);
    if (straight) {
      let slope = 0;
      if (tag === 'line') slope = Math.sign((attrs.x2 - attrs.x1) * (attrs.y2 - attrs.y1));
      else if (nums.length === 4) {
        const [a, b, c, e] = nums.map(Number);
        const rel = /^m/.test(d) || /[a-z]/.test(d.slice(1).replace(/[^a-zA-Z]/g, '')) && !/[A-Z]/.test(d.slice(1).replace(/[^a-zA-Z]/g, ''));
        const [dx, dy] = rel ? [c, e] : [c - a, e - b];
        slope = Math.sign(dx * dy);
      }
      key = `S${x1},${y1},${x2},${y2},${slope}`;
    }
    return {
      i,
      tag,
      x1, y1, x2, y2, w, h,
      cx: (x1 + x2) / 2,
      cy: (y1 + y2) / 2,
      area: Math.max(w, 1) * Math.max(h, 1),
      filled: attrs.fill && attrs.fill !== 'none',
      // The icon set draws dots as zero-length paths ("M12 20h.01").
      dot: w < 0.5 && h < 0.5 || (tag === 'circle' && attrs.r <= 1.2),
      straight,
      key,
    };
  });
}

export function union(els) {
  const b = els.reduce(
    (acc, e) => [Math.min(acc[0], e.x1), Math.min(acc[1], e.y1), Math.max(acc[2], e.x2), Math.max(acc[3], e.y2)],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  return { x1: b[0], y1: b[1], x2: b[2], y2: b[3], w: b[2] - b[0], h: b[3] - b[1], cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2 };
}
