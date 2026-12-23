// Tell whether two icons are the same drawing, so that an icon set added to the library
// does not bring a second copy of an icon under another name.
//
// Each icon is sketched into a small bitmap: the centre line of every stroke and the inside
// of every filled area, scaled so that the icon's longer side fills the bitmap. Two icons
// are the same drawing when they are about the same size, sit in about the same place, and
// every line of one runs within a small distance of a line of the other.
import svgpath from 'svgpath';

const GRID = 96; // the bitmap is GRID × GRID cells
const SPAN = 72; // an icon's longer side, strokes included, covers this many cells
const NEAR = 0.3; // lines this far apart, in icon units, still count as the same line
const STRAY = 3; // cells allowed to miss, for bitmap rounding
const SIZE = 2.5; // sizes may differ by this much, in icon units (a 16px and an 18px frame match)
const SHIFT = 1.5; // centres may differ by this much, in icon units
const WORDS = (GRID * GRID) / 32;

/** Any element as path data. */
function pathData([tag, a]) {
  switch (tag) {
    case 'path':
      return a.d;
    case 'line':
      return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
    case 'polyline':
    case 'polygon':
      return `M${a.points.trim().split(/[\s,]+/).join(' ')}${tag === 'polygon' ? 'Z' : ''}`;
    case 'circle':
    case 'ellipse': {
      const rx = a.rx ?? a.r;
      const ry = a.ry ?? a.r;
      return `M${a.cx - rx} ${a.cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
    }
    case 'rect': {
      const x = a.x ?? 0;
      const y = a.y ?? 0;
      const rx = Math.min(a.rx ?? a.ry ?? 0, a.width / 2);
      const ry = Math.min(a.ry ?? a.rx ?? 0, a.height / 2);
      if (!rx || !ry) return `M${x} ${y}h${a.width}v${a.height}h${-a.width}Z`;
      const w = a.width - 2 * rx;
      const h = a.height - 2 * ry;
      return `M${x + rx} ${y}h${w}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h}a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${-w}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}v${-h}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z`;
    }
    default:
      throw new Error(`cannot sketch <${tag}>`);
  }
}

/** Path data as polylines: one flat [x0, y0, x1, y1, …] list per subpath. */
function polylines(d) {
  const lines = [];
  let line = null;
  let startX = 0;
  let startY = 0;
  const to = (x, y) => {
    if (!line) lines.push(line = [startX, startY]); // drawing resumes after a closed subpath
    line.push(x, y);
  };
  svgpath(d).abs().unarc().unshort().iterate((seg, _, x, y) => {
    const [cmd, a, b, c, e, f, g] = seg;
    if (cmd === 'M') {
      lines.push(line = [a, b]);
      startX = a;
      startY = b;
    } else if (cmd === 'L') to(a, b);
    else if (cmd === 'H') to(a, y);
    else if (cmd === 'V') to(x, a);
    else if (cmd === 'C') {
      for (let i = 1; i <= 12; i++) {
        const t = i / 12;
        const u = 1 - t;
        to(u * u * u * x + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * f, u * u * u * y + 3 * u * u * t * b + 3 * u * t * t * e + t * t * t * g);
      }
    } else if (cmd === 'Q') {
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const u = 1 - t;
        to(u * u * x + 2 * u * t * a + t * t * c, u * u * y + 2 * u * t * b + t * t * e);
      }
    } else if (cmd === 'Z') {
      to(startX, startY);
      line = null;
    }
  });
  return lines;
}

const discs = new Map();
/** Cell offsets within `radius` of a point. */
function disc(radius) {
  const key = Math.round(radius * 8);
  if (!discs.has(key)) {
    const r = key / 8;
    const cells = [];
    for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) for (let x = -Math.ceil(r); x <= Math.ceil(r); x++) if (x * x + y * y <= r * r) cells.push(x, y);
    discs.set(key, cells);
  }
  return discs.get(key);
}

function stamp(cells, x, y, offsets) {
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let i = 0; i < offsets.length; i += 2) {
    const px = cx + offsets[i];
    const py = cy + offsets[i + 1];
    if (px >= 0 && py >= 0 && px < GRID && py < GRID) cells[py * GRID + px] = 1;
  }
}

/** Mark the cells whose centre lies inside the polylines (even-odd). */
function fill(cells, lines) {
  for (let row = 0; row < GRID; row++) {
    const crossings = [];
    for (const l of lines) {
      for (let i = 0, n = l.length; i < n; i += 2) {
        const x1 = l[i];
        const y1 = l[i + 1];
        const x2 = l[(i + 2) % n];
        const y2 = l[(i + 3) % n];
        if ((y1 <= row) !== (y2 <= row)) crossings.push(x1 + ((row - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      for (let x = Math.max(0, Math.ceil(crossings[i])); x <= Math.min(GRID - 1, Math.floor(crossings[i + 1])); x++) cells[row * GRID + x] = 1;
    }
  }
}

function pack(cells) {
  const words = new Uint32Array(WORDS);
  for (let i = 0; i < cells.length; i++) if (cells[i]) words[i >> 5] |= 1 << (i & 31);
  return words;
}

/** Sketch an icon for comparing: its size and position, its lines, and the area near them. */
export function sketch(nodes) {
  const shapes = nodes.map((node) => ({ lines: polylines(pathData(node)), filled: !!node[1].fill && node[1].fill !== 'none' }));
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const { lines } of shapes) {
    for (const l of lines) {
      for (let i = 0; i < l.length; i += 2) {
        x1 = Math.min(x1, l[i]);
        x2 = Math.max(x2, l[i]);
        y1 = Math.min(y1, l[i + 1]);
        y2 = Math.max(y2, l[i + 1]);
      }
    }
  }
  const w = x2 - x1;
  const h = y2 - y1;
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  // Cells per icon unit. Tiny icons (a dot) are not blown up to fill the bitmap.
  const scale = SPAN / (Math.max(w, h, 4) + 2);
  const ink = new Uint8Array(GRID * GRID);
  const near = new Uint8Array(GRID * GRID);
  for (const { lines, filled } of shapes) {
    const scaled = lines.map((l) => l.map((v, i) => GRID / 2 + (v - (i % 2 ? cy : cx)) * scale));
    if (filled) {
      fill(ink, scaled);
      fill(near, scaled);
    }
    for (const l of scaled) {
      let length = 0;
      for (let i = 2; i < l.length; i += 2) length += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]);
      // A line too short to see is a dot: the round cap draws it one unit wide. Sketch it at
      // that size, or it would weigh less than the bitmap rounding allowance.
      const blob = length < scale / 2 ? scale / 2 : 0.75;
      const pen = disc(blob);
      const reach = disc(blob + NEAR * scale);
      for (let i = 0; i + 3 < l.length || i === 0; i += 2) {
        const ax = l[i];
        const ay = l[i + 1];
        const bx = l[i + 2] ?? ax;
        const by = l[i + 3] ?? ay;
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
        for (let s = 0; s <= steps; s++) {
          const x = ax + ((bx - ax) * s) / steps;
          const y = ay + ((by - ay) * s) / steps;
          stamp(ink, x, y, pen);
          stamp(near, x, y, reach);
        }
      }
    }
  }
  return { w, h, cx, cy, ink: pack(ink), near: pack(near) };
}

/** Count the cells of `ink` that are not in `near`, giving up once past the allowance. */
function stray(ink, near) {
  let n = 0;
  for (let i = 0; i < WORDS && n <= STRAY; i++) {
    let v = ink[i] & ~near[i];
    while (v) {
      v &= v - 1;
      n++;
    }
  }
  return n;
}

/** Are two sketches the same drawing? */
export function sameDrawing(a, b) {
  if (Math.abs(a.w - b.w) > SIZE || Math.abs(a.h - b.h) > SIZE || Math.abs(a.cx - b.cx) > SHIFT || Math.abs(a.cy - b.cy) > SHIFT) return false;
  return stray(a.ink, b.near) <= STRAY && stray(b.ink, a.near) <= STRAY;
}
