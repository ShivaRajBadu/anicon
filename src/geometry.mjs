// Geometry helpers: bounding boxes for the flat SVG elements of a 24px stroke icon.
import { svgPathBbox } from 'svg-path-bbox';
import svgpath from 'svgpath';

/**
 * Some icon sets write circles and rectangles as paths. Recognise a path that is one full
 * circle ('circle') or a closed frame of horizontal and vertical lines with optional
 * rounded corners ('box'), so the motion rules treat it like <circle> or <rect>.
 */
function pathShape(d, w, h) {
  if (!/^[Mm][^a-zA-Z]*(?:[MmHhVvLlAaZz][^a-zA-Z]*)+$/.test(d)) return null; // moves, lines and arcs only
  let start = null;
  let end = null;
  let lines = 0;
  let plain = true;
  const radii = [];
  svgpath(d).abs().iterate(([cmd, a, b, , , , x2, y2], _, x, y) => {
    if (cmd === 'M') {
      if (lines || radii.length) plain = false; // a second subpath
      start = end = [a, b];
    } else if (cmd === 'H') end = [a, y];
    else if (cmd === 'V') end = [x, a];
    else if (cmd === 'L') {
      if (a !== x && b !== y) plain = false; // a slanted line
      end = [a, b];
    } else if (cmd === 'A') {
      if (a !== b) plain = false; // an elliptical arc
      radii.push(a);
      end = [x2, y2];
    } else if (cmd === 'Z') end = start;
    if (cmd === 'H' || cmd === 'V' || cmd === 'L') lines++;
  });
  if (!plain || !start || Math.hypot(end[0] - start[0], end[1] - start[1]) > 0.05) return null;
  const r = Math.max(0, ...radii);
  if (!lines && radii.length >= 2 && radii.every((v) => v === r) && Math.abs(w - h) < 0.05 && Math.abs(2 * r - w) < 0.05) return 'circle';
  if (lines >= 4 && w >= 3 && h >= 3 && r <= Math.min(w, h) / 2 + 0.01) return 'box';
  return null;
}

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
    const shape = tag === 'path' ? pathShape(d, w, h) : null;
    return {
      i,
      tag,
      x1, y1, x2, y2, w, h,
      cx: (x1 + x2) / 2,
      cy: (y1 + y2) / 2,
      area: Math.max(w, 1) * Math.max(h, 1),
      filled: attrs.fill && attrs.fill !== 'none',
      // A circle or a rectangle, whether it is written as that element or as a path.
      round: tag === 'circle' || shape === 'circle',
      box: tag === 'rect' || shape === 'box',
      // The icon set draws dots as zero-length paths ("M12 20h.01").
      dot: w < 0.5 && h < 0.5 || (tag === 'circle' && attrs.r <= 1.2) || (shape === 'circle' && w <= 2.41),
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

/** Points along the centre line of an element's stroke, at most `step` apart: [x, y, x, y, …]. */
export function trace([tag, a], step = 0.5) {
  const out = [];
  const lineTo = (x1, y1, x2, y2) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let k = 1; k <= n; k++) out.push(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n);
  };
  // A Bézier curve given by its control points; it is never longer than its control polygon.
  const curveTo = (p) => {
    let reach = 0;
    for (let k = 2; k < p.length; k += 2) reach += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
    const n = Math.max(1, Math.ceil(reach / step));
    for (let k = 1; k <= n; k++) {
      let q = p;
      while (q.length > 2) q = q.slice(2).map((v, j) => q[j] + (v - q[j]) * (k / n)); // de Casteljau
      out.push(q[0], q[1]);
    }
  };
  const ring = (cx, cy, rx, ry) => {
    const n = Math.max(8, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / step));
    for (let k = 0; k < n; k++) out.push(cx + rx * Math.cos((2 * Math.PI * k) / n), cy + ry * Math.sin((2 * Math.PI * k) / n));
  };
  const corners = (pts, closed) => {
    out.push(pts[0], pts[1]);
    for (let k = 2; k < pts.length; k += 2) lineTo(pts[k - 2], pts[k - 1], pts[k], pts[k + 1]);
    if (closed) lineTo(pts[pts.length - 2], pts[pts.length - 1], pts[0], pts[1]);
  };
  if (tag === 'circle') ring(a.cx, a.cy, a.r, a.r);
  else if (tag === 'ellipse') ring(a.cx, a.cy, a.rx, a.ry);
  else if (tag === 'line') corners([a.x1, a.y1, a.x2, a.y2]);
  else if (tag === 'rect') {
    const [x, y] = [a.x ?? 0, a.y ?? 0];
    corners([x, y, x + a.width, y, x + a.width, y + a.height, x, y + a.height], true); // rounded corners are within reach
  } else if (tag === 'polyline' || tag === 'polygon') corners(a.points.trim().split(/[\s,]+/).map(Number), tag === 'polygon');
  else if (tag === 'path') {
    let start = [0, 0];
    svgpath(a.d).abs().unarc().unshort().iterate(([cmd, ...v], _, x, y) => {
      if (cmd === 'M') { start = v; out.push(v[0], v[1]); }
      else if (cmd === 'L') lineTo(x, y, v[0], v[1]);
      else if (cmd === 'H') lineTo(x, y, v[0], y);
      else if (cmd === 'V') lineTo(x, y, x, v[0]);
      else if (cmd === 'C' || cmd === 'Q') curveTo([x, y, ...v]);
      else if (cmd === 'Z') lineTo(x, y, start[0], start[1]);
    });
  } else throw new Error(`no outline for <${tag}>`);
  return out;
}

/** Do two traced strokes come within `reach` of each other? */
export function near(a, b, reach) {
  const limit = reach * reach;
  for (let i = 0; i < a.length; i += 2) {
    for (let j = 0; j < b.length; j += 2) {
      const dx = a[i] - b[j];
      const dy = a[i + 1] - b[j + 1];
      if (dx * dx + dy * dy <= limit) return true;
    }
  }
  return false;
}

/** The share of traced stroke `a` (0 to 1) that runs along traced stroke `b`, no further than `reach` from it. */
export function along(a, b, reach) {
  let on = 0;
  for (let i = 0; i < a.length; i += 2) if (near([a[i], a[i + 1]], b, reach)) on++;
  return a.length ? on / (a.length / 2) : 0;
}

/** The smallest distance between two traced strokes. */
export function apart(a, b) {
  let least = Infinity;
  for (let i = 0; i < a.length; i += 2) {
    for (let j = 0; j < b.length; j += 2) {
      const dx = a[i] - b[j];
      const dy = a[i + 1] - b[j + 1];
      if (dx * dx + dy * dy < least) least = dx * dx + dy * dy;
    }
  }
  return Math.sqrt(least);
}
