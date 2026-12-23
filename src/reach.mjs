// Where a preset takes a part. The poses a part passes through are read from the
// preset's own keyframes, so a rule can ask whether the part would run into something
// on its way, and the answer stays true when a preset is retuned.
import { PRESETS } from './presets.mjs';
import { VAR } from './compile.mjs';

const KEY = Object.fromEntries(Object.entries(VAR).map(([key, name]) => [name, key]));
const RAD = Math.PI / 180;
// One step between two poses: a pixel, ten degrees or a tenth in scale.
const STEP = { rotate: 10, translate: 1, translateX: 1, translateY: 1, scale: 0.1, scaleX: 0.1, scaleY: 0.1 };

/** The value of a CSS number, length or angle: a number with a unit, calc(), var() and + - * /. */
function value(src, vars) {
  let at = 0;
  const skip = () => { while (src[at] === ' ') at++; };
  const close = () => {
    skip();
    if (src[at] !== ')') throw new Error(`cannot read "${src}"`);
    at++;
  };
  const atom = () => {
    skip();
    if (src.startsWith('calc(', at) || src[at] === '(') {
      at = src.indexOf('(', at) + 1;
      const v = sum();
      close();
      return v;
    }
    if (src.startsWith('var(', at)) {
      const name = /^var\(\s*(--[\w-]+)\s*/.exec(src.slice(at));
      at += name[0].length;
      let v;
      if (src[at] === ',') {
        at++;
        v = sum();
      }
      close();
      const own = vars[KEY[name[1]]];
      return own === undefined ? v : parseFloat(own);
    }
    const number = /^-?(?:\d*\.\d+|\d+)[a-z%]*/.exec(src.slice(at));
    if (!number) throw new Error(`cannot read "${src}"`);
    at += number[0].length;
    return parseFloat(number[0]);
  };
  const product = () => {
    let v = atom();
    for (;;) {
      skip();
      if (src[at] === '*') { at++; v *= atom(); }
      else if (src[at] === '/') { at++; v /= atom(); }
      else return v;
    }
  };
  // In calc() a plus or minus between two values has a space on both sides.
  const sum = () => {
    let v = product();
    for (;;) {
      skip();
      if (src[at] === '+' && src[at + 1] === ' ') { at++; v += product(); }
      else if (src[at] === '-' && src[at + 1] === ' ') { at++; v -= product(); }
      else return v;
    }
  };
  const v = sum();
  skip();
  if (at !== src.length || Number.isNaN(v)) throw new Error(`cannot read "${src}"`);
  return v;
}

/** A transform list as [[function, ...numbers], …]. */
function transform(src, vars) {
  const out = [];
  let at = 0;
  for (let open = src.indexOf('(', at); open !== -1; open = src.indexOf('(', at)) {
    const args = [];
    let depth = 1;
    let start = open + 1;
    let k = start;
    for (; depth; k++) {
      if (src[k] === '(') depth++;
      else if (src[k] === ')') depth--;
      if (!depth || (src[k] === ',' && depth === 1)) {
        args.push(value(src.slice(start, k).trim(), vars));
        start = k + 1;
      }
    }
    const fn = src.slice(at, open).trim();
    if (!STEP[fn]) throw new Error(`unknown transform "${fn}"`);
    out.push([fn, ...args]);
    at = k;
  }
  return out;
}

/** The keyframes of a preset that move a part, in order: [[percent, transform list], …]. */
export function frames(anim, vars = {}) {
  const out = [];
  for (const [, stops, body] of PRESETS[anim].frames.matchAll(/([\d.%,\s]+)\{([^}]*)\}/g)) {
    const moves = /(?:^|;)transform:([^;]+)/.exec(body);
    if (moves) for (const stop of stops.split(',')) out.push([parseFloat(stop), transform(moves[1], vars)]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

const CACHE = new Map();

/**
 * The poses a part passes through under a preset, a small step apart. A pose is a
 * transform list. `vars` are the part's motion variables (amp, deg, dx …).
 */
export function poses(anim, vars = {}) {
  const used = Object.keys(KEY).filter((name) => PRESETS[anim].frames.includes(name)).map((name) => vars[KEY[name]] ?? '');
  const id = `${anim} ${used.join(' ')}`;
  if (CACHE.has(id)) return CACHE.get(id);
  const keys = frames(anim, vars);
  const out = [];
  keys.forEach(([, to], k) => {
    const from = k ? keys[k - 1][1] : null;
    // Between two keyframes with the same functions, each number changes evenly.
    const even = from && from.length === to.length && from.every((f, i) => f[0] === to[i][0] && f.length === to[i].length);
    const far = even ? Math.max(...to.flatMap((f, i) => f.slice(1).map((v, j) => Math.abs(v - from[i][j + 1]) / STEP[f[0]]))) : 0;
    const steps = Math.min(40, Math.max(1, Math.ceil(far)));
    for (let s = 1; s <= steps; s++) {
      out.push(even ? to.map((f, i) => [f[0], ...f.slice(1).map((v, j) => from[i][j + 1] + ((v - from[i][j + 1]) * s) / steps)]) : to);
    }
  });
  CACHE.set(id, out);
  return out;
}

/** Traced points [x, y, x, y, …] as they lie in a pose, turned and scaled about the pivot (ox, oy). */
export function place(points, pose, ox, oy) {
  const out = new Array(points.length);
  for (let k = 0; k < points.length; k += 2) {
    let x = points[k] - ox;
    let y = points[k + 1] - oy;
    // The last function of a transform list is the first to act on a point.
    for (let f = pose.length - 1; f >= 0; f--) {
      const [fn, a, b] = pose[f];
      if (fn === 'rotate') [x, y] = [x * Math.cos(a * RAD) - y * Math.sin(a * RAD), x * Math.sin(a * RAD) + y * Math.cos(a * RAD)];
      else if (fn === 'scale') [x, y] = [x * a, y * (b ?? a)];
      else if (fn === 'scaleX') x *= a;
      else if (fn === 'scaleY') y *= a;
      else if (fn === 'translate') [x, y] = [x + a, y + (b ?? 0)];
      else if (fn === 'translateX') x += a;
      else y += a;
    }
    out[k] = x + ox;
    out[k + 1] = y + oy;
  }
  return out;
}
