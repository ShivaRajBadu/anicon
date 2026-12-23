// Motion analysis: decide how every icon animates.
//
// Each icon is analysed in three passes:
//   1. Composite icons (file-plus, bell-off, circle-check …) are split into the base
//      icon and the small "accent" badge that was added to it, using the icon set's own
//      `$extends` metadata or a shared name prefix plus element-level diffing. The base
//      keeps its motion even where its outline was cut to make room for the badge, and
//      neither runs into the other (see "Room").
//   2. Name semantics: ~150 word rules (bell → ring, trash → lid lifts, wifi →
//      signal waves, clock → hands sweep, arrows → nudge in their direction …) that
//      pick parts of the icon by geometry (lids, hands, bars, waves, knobs).
//   3. Structural/category fallbacks: container + inner content, charts, text lines,
//      and a per-category motion so that every one of the icons gets a motion.
//
// The result is a list of disjoint parts: { els, anim, each, vars }, and for a few icons
// accents (`fx`): short lines around the artwork that show only while it plays.
import { along, apart, describe, near, trace, union } from './geometry.mjs';
import { originPx } from './compile.mjs';
import { PRESETS } from './presets.mjs';
import { place, poses } from './reach.mjs';

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const CONTAINERS = new Set(['circle', 'square', 'octagon', 'hexagon', 'diamond', 'triangle', 'badge', 'shield', 'pentagon', 'squircle', 'rectangle', 'cloud', 'message', 'file', 'folder', 'monitor', 'smartphone', 'tablet', 'calendar', 'book', 'clipboard', 'panel', 'app', 'window', 'tv', 'laptop', 'map', 'database', 'server', 'sticky', 'notebook', 'receipt', 'ticket', 'card', 'wallet', 'house', 'store', 'package', 'box', 'archive', 'globe', 'brain', 'bot', 'user', 'users', 'heart', 'star', 'bookmark', 'tag', 'image', 'camera', 'mail', 'cog', 'clock', 'shopping', 'lock']);
const round = (v) => Math.round(v * 100) / 100;

const part = (els, anim, vars = {}, each = false) => (els.length ? { els: [...els], anim, each, vars } : null);
const each = (els, anim, vars = {}) => part(els, anim, vars, true);

function dirFrom(words, which = 'first') {
  const found = words.filter((w) => DIRS[w]);
  if (!found.length) return null;
  if (which === 'last') return DIRS[found[found.length - 1]];
  // "up-right" style diagonals combine the first two direction words when adjacent.
  const i = words.findIndex((w) => DIRS[w]);
  const a = DIRS[words[i]];
  const b = DIRS[words[i + 1]];
  if (b && (a[0] === 0) !== (b[0] === 0)) return [a[0] + b[0], a[1] + b[1]];
  return a;
}

class Icon {
  constructor(name, data, all) {
    this.name = name;
    this.data = data;
    this.all = all;
    this.words = name.split('-');
    this.E = describe(data.nodes);
    this.ids = this.E.map((e) => e.i);
  }
  sel(T, pred) { return T.filter((i) => pred(this.E[i])); }
  rest(T, sub) { const s = new Set(sub); return T.filter((i) => !s.has(i)); }
  largest(T) { return T.reduce((best, i) => (best === -1 || this.E[i].area > this.E[best].area ? i : best), -1); }
  box(T) { return union(T.map((i) => this.E[i])); }
  sortBy(T, key) { return [...T].sort((a, b) => key(this.E[a]) - key(this.E[b])); }
  /** A container is a large shape enclosing the centres of the other elements. */
  container(T) {
    if (T.length < 2) return -1;
    const c = this.largest(T);
    const e = this.E[c];
    if (e.w < 13 || e.h < 11 || e.straight) return -1;
    const inside = this.inside(c, T);
    return inside.length ? c : -1;
  }
  inside(c, T) {
    const b = this.E[c];
    return T.filter((i) => i !== c && (() => {
      const e = this.E[i];
      return e.cx > b.x1 + 0.5 && e.cx < b.x2 - 0.5 && e.cy > b.y1 + 0.5 && e.cy < b.y2 - 0.5 && e.area < b.area * 0.8;
    })());
  }
  /** Diagonal "off" slash (m2 2 20 20). */
  slash(T) {
    return this.sel(T, (e) => e.straight && e.w >= 15 && e.h >= 15);
  }
  /** The centre line of an element's stroke, as traced points. */
  line(i) {
    this.traces ||= new Map();
    return this.traces.get(i) || this.traces.set(i, trace(this.data.nodes[i])).get(i);
  }
  /**
   * The pieces the artwork is made of: elements whose strokes touch belong to one piece.
   * Two 2px strokes touch when their centre lines are within 2 of each other.
   */
  pieces(T, reach = 2.25) {
    const piece = new Map(T.map((i) => [i, i]));
    const find = (i) => (piece.get(i) === i ? i : find(piece.get(i)));
    for (let a = 0; a < T.length; a++) {
      for (let b = a + 1; b < T.length; b++) {
        const [p, q] = [this.E[T[a]], this.E[T[b]]];
        if (find(T[a]) === find(T[b])) continue;
        if (p.x1 - q.x2 > reach || q.x1 - p.x2 > reach || p.y1 - q.y2 > reach || q.y1 - p.y2 > reach) continue;
        if (near(this.line(T[a]), this.line(T[b]), reach)) piece.set(find(T[b]), find(T[a]));
      }
    }
    const out = new Map();
    for (const i of T) out.set(find(i), [...(out.get(find(i)) || []), i]);
    return [...out.values()];
  }
}

// ---------------------------------------------------------------------------
// Semantic word rules. Each rule: [words, handler(T, ic, words) => parts|null]
// T is the set of element indices the motion applies to.
// ---------------------------------------------------------------------------

const whole = (anim, vars) => (T) => [part(T, anim, vars)];
const drawAll = (T) => [each(T, 'draw')];

function spinAround(ic, els, center, deg = '360deg') {
  return part(els, 'spin', { tb: 'view-box', o: `${round(center.cx)}px ${round(center.cy)}px`, deg });
}

/** Clock-like: a round face with hands meeting near its centre. */
function clock(T, ic, words) {
  const faces = ic.sel(T, (e) => (e.round || (e.w > 10 && Math.abs(e.w - e.h) < 3)) && e.w >= 10);
  const face = faces.length ? ic.largest(faces) : -1;
  if (face === -1) return null;
  const f = ic.E[face];
  const center = f.tag === 'circle' ? { cx: ic.data.nodes[face][1].cx, cy: ic.data.nodes[face][1].cy } : f;
  const hands = ic.sel(ic.inside(face, T), (e) =>
    e.x1 - 0.6 <= center.cx && e.x2 + 0.6 >= center.cx && e.y1 - 0.6 <= center.cy && e.y2 + 0.6 >= center.cy && e.area < f.area * 0.5);
  if (!hands.length) return null;
  const deg = words.includes('history') || words.includes('ccw') ? '-360deg' : '360deg';
  const others = ic.rest(T, [face, ...hands]);
  const parts = [spinAround(ic, hands, center, deg)];
  if (words.includes('alarm')) parts.push(part([face, ...others], 'shake', { amp: 0.6 }));
  return parts;
}

/** Lid / top band (trash, archive, gift, box). */
function lid(T, ic, deg = '-10deg') {
  const b = ic.box(T);
  const top = ic.sel(T, (e) => e.y2 <= b.y1 + 5.2 && e.w >= 4);
  if (!top.length || top.length === T.length) return null;
  return [part(top, 'lift', { deg, o: '0% 100%' })];
}

function arrows(T, ic, words) {
  const d = dirFrom(words, words.includes('corner') ? 'last' : 'first');
  if (!d) return null;
  const has = (w) => words.includes(w);
  const opposite = (has('left') && has('right')) || (has('up') && has('down'));
  if (opposite) {
    const horizontal = has('left') && has('right');
    const out = T.map((i) => {
      const e = ic.E[i];
      const s = horizontal ? Math.sign(round(e.cx - 12)) : Math.sign(round(e.cy - 12));
      return { i, s };
    });
    if (words[0] === 'chevrons' || words[0] === 'move' || words.includes('chevrons')) {
      return out.filter((o) => o.s).map((o) => part([o.i], 'burst', horizontal ? { dx: o.s } : { dy: o.s }));
    }
    return [part(T, horizontal ? 'shake' : 'bounce', { amp: 0.8 })];
  }
  const vertical = d[0] === 0;
  // Static guides: the line in "-to-line" / "-from-line", dots in "-to-dot".
  const guide = ic.sel(T, (e) => e.dot || (e.straight && (vertical ? e.h < 0.5 && e.w >= 9 : e.w < 0.5 && e.h >= 9) && (has('line') || has('to') || has('from'))));
  let moving = ic.rest(T, guide);
  const extra = [];
  // Sorting variants (arrow-down-a-z, arrow-up-wide-narrow): the arrow is on the left.
  if (['a', 'z', '0', '1', '9', 'wide', 'narrow', 'small', 'large', 'clock', 'calendar'].some(has) && moving.length > 2) {
    const arrow = ic.sel(moving, (e) => e.cx < 11.5);
    const glyphs = ic.rest(moving, arrow);
    if (arrow.length && glyphs.length) {
      moving = arrow;
      extra.push(each(ic.sortBy(glyphs, (e) => e.cy), 'draw', { delay: '80ms' }));
    }
  }
  const amp = words.includes('big') ? 1 : words.includes('chevron') || words.includes('chevrons') ? 0.8 : 1;
  return [part(moving, 'nudge', { dx: d[0], dy: d[1], amp }), ...extra];
}

function bars(T, ic) {
  const axes = ic.sel(T, (e) => (e.w >= 14 && e.h >= 14 && !e.straight) || (e.straight && (e.w >= 16 || e.h >= 16)));
  const rest = ic.rest(T, axes);
  const straight = ic.sel(rest, (e) => e.straight && !e.dot);
  const vertical = ic.sel(straight, (e) => e.h > e.w);
  const horizontal = ic.sel(straight, (e) => e.w > e.h);
  const parts = [];
  if (vertical.length >= 2 && vertical.length >= horizontal.length) parts.push(each(ic.sortBy(vertical, (e) => e.cx), 'grow-y'));
  else if (horizontal.length >= 2) parts.push(each(ic.sortBy(horizontal, (e) => e.cy), 'grow-x'));
  const used = new Set(parts.flatMap((p) => p.els));
  const curves = ic.rest(rest, [...used]);
  if (curves.length) parts.push(each(curves, 'draw', { delay: '60ms' }));
  return parts.length ? parts : null;
}

/** Waves / signal: draw from the smallest arc outwards. */
const waves = (T, ic) => [each(ic.sortBy(T, (e) => e.area), 'fade')];

function speakerWaves(T, ic) {
  const body = ic.largest(T);
  const w = ic.rest(T, [body]);
  const x = ic.sel(w, (e) => e.straight && e.w > 0.5 && e.h > 0.5);
  if (x.length >= 2) return [each(x, 'draw')];
  return w.length ? [each(ic.sortBy(w, (e) => e.cx), 'fade', { delay: '60ms' }), part([body], 'pop', { amp: 0.4 })] : null;
}

function textLines(T, ic, words) {
  const lines = ic.sel(T, (e) => e.straight && e.h < 0.5 && e.w >= 2);
  if (!lines.length) return null;
  const o = words.includes('right') || words.includes('end') ? '100% 50%' : words.includes('center') ? '50% 50%' : '0% 50%';
  const rest = ic.rest(T, lines);
  const parts = [each(ic.sortBy(lines, (e) => e.cy * 10 + e.cx), 'grow-x', { o })];
  if (rest.length) parts.push(each(rest, rest.every((i) => ic.E[i].dot) ? 'appear' : 'draw'));
  return parts;
}

function burstOut(T, ic, sign = 1) {
  const b = ic.box(T);
  return T.map((i) => {
    const e = ic.E[i];
    const dx = Math.abs(e.cx - b.cx) > 1.5 ? Math.sign(e.cx - b.cx) * sign : 0;
    const dy = Math.abs(e.cy - b.cy) > 1.5 ? Math.sign(e.cy - b.cy) * sign : 0;
    return dx || dy ? part([i], 'burst', { dx, dy }) : null;
  }).filter(Boolean);
}

function heads(T, ic) {
  const h = ic.sel(T, (e) => e.round && !e.dot);
  if (!h.length) return [part(T, 'bounce', { amp: 0.7 })];
  return [each(ic.sortBy(h, (e) => e.cx), 'nudge', { dy: -1, amp: 0.6 })];
}

/** Is this a check mark that is stored long stroke first? */
function longStrokeFirst(node) {
  const p = trace(node, Infinity); // with an endless step, only the corners are left
  return p.length === 6 && Math.hypot(p[2] - p[0], p[3] - p[1]) > Math.hypot(p[4] - p[2], p[5] - p[3]) * 1.2;
}

/** Elements to animate when an object sits inside a container (square-pen → pen). */
function subject(T, ic) {
  if (!CONTAINERS.has(ic.words[0]) || T.length < 2) return T;
  const c = ic.container(T);
  if (c === -1) return T;
  const s = ic.rest(T, [c]);
  return s.length ? s : T;
}

function sunRays(T, ic) {
  const core = ic.sel(T, (e) => e.round && e.w >= 5);
  const c = core.length ? ic.largest(core) : -1;
  if (c === -1) return null;
  const rays = ic.sel(T, (e) => e.straight && e.w + e.h < 5);
  if (rays.length < 4) {
    // A quarter turn suits an icon that is a sun, not a scene with a sun in one corner.
    const b = ic.box(T);
    const sun = ic.E[c];
    if (Math.abs(sun.cx - b.cx) > 1.5 || Math.abs(sun.cy - b.cy) > 1.5) return null;
    return [part(T, 'spin', { deg: '90deg' })];
  }
  const n = ic.E[c].tag === 'circle' ? ic.data.nodes[c][1] : ic.E[c];
  const full = rays.length >= 8;
  return [
    full ? spinAround(ic, rays, { cx: n.cx, cy: n.cy }, '90deg') : each(ic.sortBy(rays, (e) => e.cx), 'fade'),
    part([c], 'pop', { amp: 0.6 }),
  ];
}

function cloudWeather(T, ic, words) {
  const body = ic.largest(T);
  const rest = ic.rest(T, [body]);
  if (!rest.length) return [part(T, 'drift')];
  const has = (w) => words.includes(w);
  if (has('lightning') || has('zap')) return [part([body], 'drift'), part(rest, 'flash')];
  if (has('rain') || has('drizzle') || has('snow') || has('hail') || has('rain-wind')) {
    const drops = ic.sel(rest, (e) => e.cy > ic.E[body].cy);
    if (drops.length) {
      return [part([body], 'drift', { amp: 0.6 }), each(ic.sortBy(drops, (e) => e.cx), 'fall'), part(ic.rest(rest, drops), 'drift')];
    }
  }
  if (has('sun') || has('moon')) return [part([body], 'drift'), part(rest, 'wiggle', { amp: 0.8 })];
  return [part(T, 'drift')];
}

const RULES = [
  // spinning things
  [['loader', 'refresh', 'reload', 'rotate', 'iteration', 'recycle', 'repeat', 'sync', 'fan', 'atom', 'orbit', 'aperture', 'ferris', 'life', 'pinwheel', 'disc', 'vinyl', 'dharmachakra', 'radiation', 'biohazard', 'loader-circle', 'cog', 'settings', 'dashed', 'blend', 'asterisk', 'circle-dashed'],
    (T, ic, w) => {
      if (w.includes('settings') && ic.words.includes('2')) return null;
      if (w.includes('dashed')) {
        if (ic.name.startsWith('circle-dashed') || ic.name === 'loader-circle') {
          // The ring turns. What it holds (a number, a sign) stays upright.
          const b = ic.box(T);
          const held = ic.sel(T, (e) => e.x1 >= b.x1 + 4 && e.x2 <= b.x2 - 4 && e.y1 >= b.y1 + 4 && e.y2 <= b.y2 - 4);
          if (!held.length) return [part(T, 'spin')];
          return [part(ic.rest(T, held), 'spin'), part(held, 'pop', { amp: 0.6 })];
        }
        return null;
      }
      const ccw = w.includes('ccw') || w.includes('undo');
      const s = subject(T, ic);
      return [part(s, 'spin', { deg: ccw ? '-360deg' : '360deg' })];
    }],
  [['clock', 'timer', 'alarm', 'history', 'watch', 'stopwatch'], (T, ic, w) => clock(T, ic, w) || [part(T, 'wiggle')]],
  [['hourglass'], whole('flip-y')],
  [['bell', 'concierge'], (T, ic) => {
    const b = ic.box(T);
    const clapper = ic.sel(T, (e) => e.cy > b.y2 - 4 && e.w < 6 && e.h < 4);
    const ringWaves = ic.sel(T, (e) => e.y1 < 4 && e.w <= 3.5 && e.h >= 4);
    const body = ic.rest(T, [...clapper, ...ringWaves]);
    const top = ic.box(body);
    return [part(body, 'ring'), part(clapper, 'swing', { delay: '70ms', tb: 'view-box', o: `${round(top.cx)}px ${round(top.y1)}px`, amp: 1.3 }), each(ringWaves, 'fade', { delay: '120ms' })];
  }],
  [['heart', 'hearts'], (T, ic) => [part(subject(T, ic), 'beat')]],
  [['sparkles', 'sparkle', 'stars', 'wand', 'magic'], (T, ic, w) => {
    if (w.includes('wand')) {
      const small = ic.sel(T, (e) => e.w <= 4.5 && e.h <= 4.5);
      const wand = ic.rest(T, small);
      return [part(wand, 'wiggle', { o: '0% 100%' }), each(small, 'twinkle', { delay: '80ms' })];
    }
    return [each(ic.sortBy(T, (e) => -e.area), 'twinkle')];
  }],
  [['star'], (T, ic) => [part(subject(T, ic), 'spin-pop', { deg: '360deg' })]],
  [['sun', 'sunrise', 'sunset'], (T, ic, w) => (w.includes('sunrise') ? [part(T, 'rise')] : w.includes('sunset') ? [part(T, 'fall')] : sunRays(T, ic))],
  [['moon'], whole('wiggle', { amp: 1.2 })],
  [['download', 'upload', 'import', 'hard-drive-download', 'hard-drive-upload'], (T, ic, w) => {
    const up = w.includes('upload');
    const tray = ic.sel(T, (e) => !e.straight && e.w >= 14 && (up ? e.y1 >= 8 : e.y1 >= 8));
    const moving = ic.rest(T, tray);
    return [part(moving, 'nudge', { dy: up ? -1 : 1, amp: 1 })];
  }],
  [['cloud', 'cloudy'], cloudWeather],
  [['snowflake'], (T, ic) => [part(T, 'spin', { deg: ic.name === 'snowflake' ? '180deg' : '360deg' })]],
  // `bolt` on its own is the hex bolt, which turns. Everywhere else a bolt is lightning.
  [['zap', 'bolt', 'lightning'], (T, ic) => [part(T, ic.name === 'bolt' ? 'spin' : 'flash')]],
  [['flame', 'fire', 'candle', 'flame-kindling'], whole('flicker')],
  [['droplet', 'droplets', 'drop'], (T, ic) => (T.length > 1 ? [each(ic.sortBy(T, (e) => e.cx), 'fall')] : [part(T, 'jelly')])],
  [['wind', 'waves', 'tornado', 'rainbow'], (T, ic) => [each(ic.sortBy(T, (e) => e.cy), 'draw')]],
  [['umbrella'], whole('swing', { amp: 0.8, o: '50% 100%' })],
  [['eye', 'eyes'], (T, ic) => [part(subject(T, ic), 'blink')]],
  [['search', 'zoom', 'scan-search', 'binoculars', 'telescope', 'microscope'], (T, ic, w) => {
    if (w.includes('zoom')) return [part(T, 'zoom', { s: w.includes('out') ? '.82' : '1.2' })];
    return [part(subject(T, ic), 'search')];
  }],
  [['trash', 'archive', 'gift', 'box', 'package', 'toolbox', 'container'], (T, ic, w) => {
    if (w.includes('package') || w.includes('box') || w.includes('container')) return [part(T, 'jelly')];
    return lid(T, ic) || [part(T, 'bounce')];
  }],
  [['lock', 'unlock', 'padlock'], (T, ic, w) => {
    const bodies = ic.sel(T, (e) => e.box);
    const body = bodies.length ? ic.largest(bodies) : -1;
    if (body === -1) return [part(T, 'shake')];
    const shackle = ic.sel(T, (e) => e.y2 <= ic.E[body].y1 + 0.6 && e.i !== body);
    const keyhole = ic.inside(body, T);
    const open = w.includes('open') || w.includes('unlock');
    return [
      part(shackle, open ? 'lift' : 'nudge', open ? { deg: '-12deg', o: '100% 100%' } : { dy: -1, amp: 0.6 }),
      part(keyhole, 'pop', { delay: '120ms' }),
    ];
  }],
  [['key', 'keyhole'], whole('wiggle', { amp: 1.3 })],
  [['mail', 'mails', 'envelope', 'mailbox', 'inbox'], (T, ic) => {
    const body = ic.largest(T);
    const flap = ic.rest(T, [body]);
    if (!flap.length) return [part(T, 'bounce')];
    return [part([body], 'pop', { amp: 0.3 }), each(flap, 'draw')];
  }],
  [['send', 'plane', 'rocket', 'paper'], (T, ic, w) => {
    const s = subject(T, ic);
    if (w.includes('horizontal')) return [part(s, 'through', { dx: 1, dy: 0 })];
    if (w.includes('landing')) return [part(s, 'through', { dx: 1, dy: 0.6 })];
    if (w.includes('takeoff')) return [part(s, 'through', { dx: 1, dy: -0.6 })];
    return [part(s, 'through', { dx: 1, dy: -1 })];
  }],
  [['navigation', 'locate', 'crosshair', 'compass', 'target', 'radar'], (T, ic, w) => {
    if (w.includes('navigation')) return [part(T, 'nudge', { dx: w.includes('2') ? 0 : 1, dy: -1, amp: 0.8 })];
    const c = ic.container(T);
    if (c === -1) return [part(T, 'zoom', { s: '.85' })];
    const inner = ic.inside(c, T);
    if (w.includes('compass') || w.includes('radar')) return [part(inner, 'spin', { tb: 'view-box', o: '12px 12px' })];
    return [part(inner, 'zoom', { s: '1.4' }), ...burstOut(ic.rest(T, [c, ...inner]), ic)];
  }],
  [['copy', 'clipboard-copy', 'files', 'layers', 'stack', 'gallery'], (T, ic, w) => {
    if (w.includes('layers') || w.includes('stack')) return [each(ic.sortBy(T, (e) => -e.cy), 'nudge', { dy: -1, amp: 0.7 })];
    const front = ic.largest(T);
    return [part([front], 'slide', { dx: 1, dy: 1, dist: '4px' })];
  }],
  [['check', 'checks', 'tick'], (T, ic) => {
    const s = subject(T, ic);
    // A hand writes the short stroke of a check first. One that is stored the other way
    // round is drawn from its end.
    const back = s.filter((i) => longStrokeFirst(ic.data.nodes[i]));
    return [each(ic.rest(s, back), 'draw'), each(back, 'draw', { from: -1 })];
  }],
  [['x', 'cross', 'close', 'xmark'], (T, ic) => [each(subject(T, ic), 'draw')]],
  [['plus'], (T, ic) => {
    const s = subject(T, ic);
    // A quarter turn only reads as "the same plus" when both arms are equal and centred.
    const [a, b] = s.map((i) => ic.E[i]);
    const square = s.length === 2 && a.straight && b.straight && Math.abs(a.w + a.h - (b.w + b.h)) < 0.05 &&
      Math.abs(a.cx - b.cx) < 0.05 && Math.abs(a.cy - b.cy) < 0.05;
    return [part(s, 'spin-pop', { deg: square ? '90deg' : '360deg' })];
  }],
  [['minus', 'dash', 'equal', 'divide'], (T, ic) => {
    const s = subject(T, ic);
    const bars = ic.sel(s, (e) => e.straight && e.h < 0.5 && e.w > 0.5);
    const dots = ic.sel(s, (e) => e.dot);
    if (!bars.length) return null;
    return [each(bars, 'grow-x', { o: '50% 50%' }), each(dots, 'appear', { delay: '120ms' })];
  }],
  [['ban', 'slash', 'circle-slash'], (T, ic) => {
    const s = ic.slash(T).length ? ic.slash(T) : ic.sel(T, (e) => e.straight && e.w > 5 && e.h > 5);
    return s.length ? [each(s, 'draw'), part(ic.rest(T, s), 'pop', { amp: 0.4 })] : null;
  }],
  [['menu', 'align', 'text', 'list', 'heading', 'wrap', 'indent', 'outdent', 'baseline', 'pilcrow', 'notebook-text', 'letter-text', 'whole', 'rows', 'logs', 'scroll-text', 'captions', 'subtitles'], textLines],
  [['play'], (T, ic) => [part(subject(T, ic), 'nudge', { dx: 1, amp: 0.7 })]],
  [['pause'], (T, ic) => [each(ic.sortBy(subject(T, ic), (e) => e.cx), 'squeeze')]],
  [['skip', 'fast', 'rewind', 'forward', 'reply', 'undo', 'redo', 'log', 'door', 'exit', 'enter'], (T, ic, w) => {
    const back = w.includes('back') || w.includes('rewind') || w.includes('reply') || w.includes('undo') || w.includes('left');
    const s = subject(T, ic);
    if (w.includes('door') && !w.includes('open')) return [part(s, 'jelly')];
    return [part(s, 'nudge', { dx: back ? -1 : 1, amp: 0.8 })];
  }],
  [['volume', 'speaker', 'megaphone', 'speech', 'announce'], (T, ic, w) => (w.includes('volume') ? speakerWaves(T, ic) : [part(T, 'wiggle', { amp: 0.7, o: '0% 50%' })])],
  [['wifi', 'rss', 'radio', 'podcast', 'cast', 'nfc', 'satellite', 'antenna', 'radio-tower', 'tower', 'contactless'], (T, ic) => waves(subject(T, ic), ic)],
  [['signal'], (T, ic) => [each(ic.sortBy(T, (e) => e.cx), 'grow-y')]],
  [['bluetooth'], whole('flash')],
  [['battery'], (T, ic, w) => {
    const body = ic.sel(T, (e) => e.tag === 'rect' || e.w >= 12);
    const b = body.length ? ic.largest(body) : -1;
    const inner = b === -1 ? [] : ic.sel(ic.inside(b, T), (e) => e.straight);
    const bolt = ic.sel(T, (e) => !e.straight && e.i !== b && e.h > 4);
    const parts = [];
    if (inner.length) parts.push(each(ic.sortBy(inner, (e) => e.cx), 'fade'));
    if (w.includes('charging') && bolt.length) parts.push(part(bolt, 'flash'));
    return parts.length ? parts : [part(T, 'pop')];
  }],
  [['chart', 'kanban', 'gantt', 'trending', 'activity', 'audio-lines', 'audio-waveform', 'equalizer', 'tally', 'chart-spline'], (T, ic, w) => {
    if (w.includes('pie')) {
      const slice = ic.sel(T, (e) => e.w <= 12 && e.h <= 12 && !e.straight);
      return slice.length ? [part(slice, 'nudge', { dx: 0.7, dy: -0.7 })] : [part(T, 'spin')];
    }
    if (w.includes('audio') || w.includes('tally')) return [each(ic.sortBy(T, (e) => e.cx), 'squeeze')];
    return bars(T, ic) || drawAll(T);
  }],
  [['calendar', 'calendars'], (T, ic) => {
    const c = ic.container(T);
    if (c === -1) return [part(T, 'pop')];
    const rings = ic.sel(T, (e) => e.straight && e.h > 0.5 && e.w < 0.5 && e.y1 < ic.E[c].y1);
    const inner = ic.rest(ic.inside(c, T), rings);
    return [each(rings, 'nudge', { dy: -1, amp: 0.6 }), each(ic.sortBy(inner, (e) => e.cy * 10 + e.cx), 'appear', { delay: '80ms' })];
  }],
  [['user', 'users', 'person', 'contact', 'baby', 'accessibility', 'standing', 'person-standing'], (T, ic) => heads(T, ic)],
  [['smile', 'frown', 'laugh', 'meh', 'angry', 'annoyed', 'face', 'mood', 'smile-plus'], (T, ic) => {
    const c = ic.container(T);
    const features = c === -1 ? T : ic.inside(c, T);
    return [each(ic.sortBy(features, (e) => e.cy), 'bounce', { amp: 0.5 })];
  }],
  [['thumbs'], (T, ic, w) => [part(T, 'sway', { o: w.includes('down') ? '0% 0%' : '0% 100%', amp: 1.3 })]],
  [['hand', 'hands', 'grab', 'handshake', 'waving'], whole('sway', { amp: 1.2 })],
  [['flag', 'flags'], (T, ic) => {
    const pole = ic.sel(T, (e) => e.straight && e.h >= 8 && e.w < 1);
    const cloth = ic.rest(T, pole);
    return [part(cloth.length ? cloth : T, 'swing', { o: '0% 50%', amp: 0.7 })];
  }],
  [['bookmark', 'bookmarks'], (T, ic) => [part(subject(T, ic), 'bounce', { amp: 0.8 })]],
  [['tag', 'tags', 'ticket', 'tickets', 'badge', 'label'], whole('swing', { o: '0% 0%', amp: 0.8 })],
  [['award', 'medal', 'ribbon'], whole('swing')],
  [['trophy', 'crown', 'gem', 'diamond'], whole('bounce')],
  [['cart', 'truck', 'car', 'bus', 'bike', 'bicycle', 'train', 'tram', 'tractor', 'forklift', 'ambulance', 'caravan', 'van', 'motorbike', 'scooter', 'taxi', 'shopping-cart', 'cable-car', 'tram-front', 'train-front'], whole('drive')],
  [['ship', 'sailboat', 'boat', 'anchor', 'kayak'], (T, ic, w) => [part(T, w.includes('anchor') ? 'swing' : 'sway', { amp: 0.8, o: w.includes('anchor') ? '50% 0%' : '50% 100%' })]],
  [['coins', 'coin', 'dollar', 'euro', 'pound', 'yen', 'rupee', 'ruble', 'bitcoin', 'currency', 'cent', 'franc', 'lira', 'peso', 'won', 'shekel', 'piggy'], (T, ic, w) => {
    if (w.includes('piggy')) return [part(T, 'jelly')];
    if (w.includes('coins')) return [each(ic.sortBy(T, (e) => -e.cy), 'bounce', { amp: 0.6 })];
    return [part(subject(T, ic), 'flip')];
  }],
  [['credit', 'wallet', 'banknote', 'cash', 'receipt', 'hand-coins', 'landmark'], (T, ic, w) => [part(T, w.includes('credit') ? 'slide' : w.includes('banknote') || w.includes('cash') ? 'wiggle' : 'bounce', { dx: 1, dist: '4px', amp: 0.7 })]],
  [['pin', 'map-pin', 'pin-off', 'location'], whole('bounce')],
  [['globe', 'earth', 'world'], (T, ic) => {
    const c = ic.container(T);
    if (c === -1) return [part(T, 'wiggle')];
    return [part(ic.inside(c, T), 'flip')];
  }],
  [['map', 'route', 'signpost', 'milestone', 'waypoints', 'spline', 'git', 'workflow', 'network', 'merge', 'split', 'fingerprint', 'infinity', 'signature', 'squiggle', 'tangent', 'spiral', 'brush-cleaning', 'cable', 'lasso', 'logic'], (T, ic) => [each(T, 'draw')]],
  [['image', 'images', 'photo', 'gallery-horizontal', 'wallpaper', 'frame'], (T, ic) => {
    const c = ic.container(T);
    if (c === -1) return [part(T, 'pop')];
    const inner = ic.inside(c, T);
    const sun = ic.sel(inner, (e) => e.round);
    return [part(sun, 'rise'), each(ic.rest(inner, sun), 'draw', { delay: '80ms' })];
  }],
  [['camera', 'webcam', 'cctv', 'video', 'camcorder', 'projector', 'film', 'clapperboard'], (T, ic, w) => {
    const lens = ic.sel(T, (e) => e.round && !e.dot);
    if (w.includes('clapperboard')) return lid(T, ic, '-14deg') || [part(T, 'pop')];
    if (lens.length) return [part(lens, 'zoom', { s: '.75' }), part(ic.rest(T, lens), 'pop', { amp: 0.3 })];
    return [part(T, 'pop')];
  }],
  [['scan', 'focus', 'maximize', 'expand', 'fullscreen', 'move', 'grip'], (T, ic, w) => {
    if (w.includes('move') && w.length > 1) return null; // move-up etc. are arrows
    if (w.includes('grip')) return [each(T, 'fade')];
    const corners = ic.sel(T, (e) => Math.abs(e.cx - 12) > 4 && Math.abs(e.cy - 12) > 4);
    const outer = w.includes('scan') || w.includes('focus') ? corners : T;
    const inner = ic.rest(T, outer);
    return [...burstOut(outer.length ? outer : T, ic), part(inner, 'pop', { delay: '80ms' })];
  }],
  [['minimize', 'shrink', 'collapse'], (T, ic) => burstOut(T, ic, -1)],
  [['pen', 'pencil', 'brush', 'paintbrush', 'highlighter', 'feather', 'edit', 'eraser', 'pen-tool', 'pipette', 'quill', 'notebook-pen', 'square-pen', 'signature'], (T, ic) => [part(subject(T, ic), 'write')]],
  [['scissors', 'slice', 'cut'], whole('wiggle', { amp: 0.7 })],
  [['link', 'unlink', 'chain', 'link-2'], (T, ic) => burstOut(T, ic)],
  [['paperclip'], drawAll],
  [['folder', 'folders'], (T, ic, w) => [part(subject(T, ic), w.includes('open') ? 'lift' : 'jelly', { deg: '-6deg' })]],
  [['printer'], (T, ic) => {
    const paper = ic.sel(T, (e) => e.y1 >= 12 && e.w >= 6);
    return paper.length ? [part(paper, 'slide', { dy: 1, dist: '3px' })] : [part(T, 'press')];
  }],
  [['monitor', 'laptop', 'tv', 'computer', 'tablet', 'pc'], (T, ic) => {
    const c = ic.container(T);
    if (c === -1) return [part(T, 'pop')];
    const inner = ic.inside(c, T);
    return inner.length ? [each(inner, 'draw')] : [part(T, 'pop', { amp: 0.6 })];
  }],
  [['smartphone', 'mobile', 'phone', 'phone-call'], (T, ic, w) => {
    if (w.includes('smartphone') || w.includes('mobile')) return [part(T, 'wiggle', { amp: 0.6 })];
    const handset = ic.largest(T);
    const rest = ic.rest(T, [handset]);
    return [part([handset], 'wiggle', { amp: 1.2 }), each(ic.sortBy(rest, (e) => e.area), 'fade', { delay: '80ms' })];
  }],
  [['server', 'database', 'hard', 'cpu', 'memory', 'router', 'ethernet', 'hdmi', 'usb', 'cable', 'microchip'], (T, ic, w) => {
    const dots = ic.sel(T, (e) => e.dot);
    if (dots.length) return [each(dots, 'flash'), part(ic.rest(T, dots), 'pop', { amp: 0.3 })];
    if (w.includes('cpu') || w.includes('microchip')) {
      const pins = ic.sel(T, (e) => e.straight && e.w + e.h <= 3);
      return [each(pins, 'fade'), part(ic.rest(T, pins), 'pop', { amp: 0.3 })];
    }
    return [each(ic.sortBy(T, (e) => e.cy), 'nudge', { dy: -1, amp: 0.5 })];
  }],
  [['keyboard', 'calculator', 'dial', 'grid-3x3', 'keypad'], (T, ic) => {
    const keys = ic.sel(T, (e) => e.dot || (e.straight && e.w + e.h < 10));
    return keys.length ? [each(keys, 'press')] : [part(T, 'press')];
  }],
  [['mouse', 'pointer', 'cursor', 'click', 'touchpad', 'hand-pointer'], (T, ic, w) => {
    if (w.includes('mouse') && !w.includes('pointer')) {
      const wheel = ic.sel(T, (e) => e.straight && e.h < 5);
      if (wheel.length) return [part(wheel, 'nudge', { dy: 1, amp: 0.6 })];
    }
    return [part(T, 'tap', { o: '25% 15%' })];
  }],
  [['code', 'braces', 'brackets', 'parentheses', 'chevrons-left-right', 'code-xml', 'variable', 'regex', 'binary', 'brackets-angle'], (T, ic) => burstOut(T, ic)],
  [['terminal', 'square-terminal', 'command'], (T, ic) => {
    const cursor = ic.sel(T, (e) => e.straight && e.h < 0.5 && e.w <= 9);
    const prompt = ic.sel(ic.rest(T, cursor), (e) => !e.straight && e.w < 8);
    return [part(prompt, 'nudge', { dx: 1, amp: 0.6 }), part(cursor, 'flash')];
  }],
  [['share', 'external', 'arrow-up-from-square', 'screen-share'], (T, ic) => {
    const frame = ic.sel(T, (e) => !e.straight && e.w >= 12);
    const arrow = ic.rest(T, frame);
    return [part(arrow, 'nudge', { dx: ic.name.includes('external') ? 1 : 0, dy: -1 })];
  }],
  [['shield', 'shield-half', 'shields'], (T, ic) => [part(T, 'pop')]],
  [['alert', 'exclamation', 'info', 'help', 'question', 'circle-help', 'octagon-alert', 'triangle-alert', 'badge-alert', 'siren', 'message-circle-warning'], (T, ic) => {
    const c = ic.container(T);
    if (c === -1) return [part(T, 'wiggle')];
    return [part(T, 'shake', { amp: 0.8 })];
  }],
  [['toggle'], (T, ic, w) => {
    const knob = ic.sel(T, (e) => e.round);
    return [part(knob, 'slide', { dx: w.includes('right') ? 1 : -1, dist: '6px' })];
  }],
  [['sliders', 'settings', 'equalizer', 'adjustments'], (T, ic) => {
    // A knob, round or square, sits on its track: the straight strokes in line with its
    // centre. The track ends at the knob, so the two slide together, or the knob would
    // leave a gap behind and run over the track ahead.
    const tracks = new Set();
    const sliders = ic.sel(T, (e) => e.round || (e.box && Math.max(e.w, e.h) <= 6.5)).map((i) => {
      const k = ic.E[i];
      // A track may be drawn in pieces, or as one stroke with a gap: all that counts is
      // that it is a thin line through the knob's centre.
      const free = (e) => !tracks.has(e.i) && e.i !== i;
      const upright = ic.sel(T, (e) => free(e) && e.w < 0.5 && e.h >= 0.5 && Math.abs(e.cx - k.cx) < 0.6);
      const level = ic.sel(T, (e) => free(e) && e.h < 0.5 && e.w >= 0.5 && Math.abs(e.cy - k.cy) < 0.6);
      const s = upright.length > level.length ? { els: [i, ...upright], along: 'dy' } : { els: [i, ...level], along: 'dx' };
      for (const el of s.els) tracks.add(el);
      return s;
    });
    // A short stroke across a track is a knob too, and slides along the track it crosses.
    const ticks = ic.sel(T, (e) => e.straight && e.w + e.h <= 4.5 && !tracks.has(e.i))
      .map((i) => ({ els: [i], along: ic.E[i].h > ic.E[i].w ? 'dx' : 'dy' }));
    const knobs = [...sliders, ...ticks];
    if (!knobs.length) return null;
    return knobs.map((k, n) => part(k.els, 'nudge', { [k.along]: n % 2 ? -1 : 1, amp: k.els.length > 1 ? 0.6 : 0.8 }));
  }],
  [['grid', 'layout', 'columns', 'panel', 'panels', 'table', 'app', 'blocks', 'boxes', 'squares', 'layout-grid', 'gallery-vertical', 'dashboard', 'component', 'border'], (T, ic) => {
    const c = ic.container(T);
    const cells = c === -1 ? T : ic.inside(c, T);
    if (!cells.length) return [part(T, 'pop')];
    return [each(ic.sortBy(cells, (e) => e.cy * 10 + e.cx), 'appear')];
  }],
  [['filter', 'funnel'], whole('jelly', { o: '50% 0%' })],
  [['coffee', 'cup', 'soup', 'mug', 'tea', 'teapot', 'cooking', 'pot', 'kettle'], (T, ic) => {
    const body = ic.largest(T);
    const steam = ic.sel(T, (e) => e.y2 <= ic.E[body].y1 + 0.5);
    return steam.length ? [each(ic.sortBy(steam, (e) => e.cx), 'float', { amp: 1 }), part([body], 'pop', { amp: 0.2 })] : [part(T, 'jelly')];
  }],
  [['wine', 'beer', 'martini', 'glass', 'cocktail', 'champagne', 'milk', 'bottle', 'can'], whole('sway', { amp: 1.1 })],
  [['music', 'note', 'headphones', 'headset', 'piano', 'guitar', 'drum', 'drumstick', 'mic', 'microphone', 'radio-receiver', 'boombox', 'speaker'], (T, ic, w) => {
    const mic = w.includes('mic') || w.includes('microphone');
    return [part(T, mic ? 'wiggle' : 'bounce', { amp: mic ? 0.6 : 0.8 })];
  }],
  [['message', 'messages', 'quote', 'speech', 'chat'], (T, ic) => {
    const c = ic.container(T);
    const inner = c === -1 ? [] : ic.inside(c, T);
    if (inner.length && inner.every((i) => ic.E[i].dot)) return [each(ic.sortBy(inner, (e) => e.cx), 'bounce', { amp: 0.5 })];
    if (inner.length) return [each(inner, 'draw')];
    return [part(T, 'pop', { o: '0% 100%' })];
  }],
  [['lightbulb', 'bulb', 'lamp', 'flashlight', 'lantern', 'lamp-ceiling', 'lamp-desk'], (T, ic, w) => [part(T, w.includes('ceiling') ? 'swing' : w.includes('lightbulb') || w.includes('bulb') ? 'flash' : 'sway', { amp: 0.7 })]],
  [['power', 'plug', 'unplug', 'cable', 'zap-off'], drawAll],
  [['dice', 'dices', 'die'], whole('roll')],
  [['gamepad', 'joystick', 'controller', 'swords', 'sword', 'drill', 'vibrate', 'magnet'], whole('shake')],
  [['puzzle', 'brain', 'bot', 'ghost', 'skull', 'alien', 'balloon', 'kite', 'feather', 'cloud-fog', 'parachute', 'blimp'], (T, ic, w) => {
    if (w.includes('bot') || w.includes('robot')) {
      const eyes = ic.sel(T, (e) => e.straight && e.w < 0.5 && e.h <= 2.5);
      return [part(ic.rest(T, eyes), 'bounce', { amp: 0.5 }), part(eyes, 'blink')];
    }
    return [part(T, w.includes('puzzle') || w.includes('brain') ? 'wiggle' : 'float', { amp: 1 })];
  }],
  [['ball', 'volleyball', 'football', 'basketball', 'tennis', 'baseball', 'globe-lock'], whole('roll')],
  [['dumbbell', 'weight', 'trophy', 'graduation', 'school'], whole('bounce')],
  [['hammer', 'axe', 'pickaxe', 'shovel', 'wrench', 'screwdriver', 'construction', 'gavel', 'pick'], (T, ic, w) => [part(T, 'wiggle', { o: w.includes('wrench') ? '50% 50%' : '100% 100%', amp: 1.3 })]],
  [['leaf', 'leaves', 'tree', 'trees', 'flower', 'sprout', 'clover', 'shrub', 'plant', 'palmtree', 'wheat', 'vegan', 'cannabis', 'tree-palm', 'tree-pine', 'tree-deciduous', 'rose', 'tulip', 'cactus', 'seedling', 'grass'], whole('sway')],
  [['fish', 'shrimp', 'squid', 'whale', 'dolphin'], whole('drift', { amp: 1.3 })],
  [['bird', 'dove', 'egg', 'cat', 'dog', 'rabbit', 'squirrel', 'turtle', 'snail', 'worm', 'rat', 'panda', 'bone', 'paw', 'bug', 'beetle', 'spider', 'bee', 'butterfly', 'origami', 'turkey', 'chicken', 'cow', 'pig', 'bat', 'mouse-pointer-ban'], (T, ic, w) => {
    if (w.includes('paw')) return [each(ic.sortBy(T, (e) => e.cx), 'appear')];
    if (w.includes('bug') || w.includes('spider')) return [part(T, 'shake')];
    if (w.includes('bird') || w.includes('dove') || w.includes('butterfly') || w.includes('bat')) return [part(T, 'float')];
    return [part(T, 'jelly')];
  }],
  [['pizza', 'apple', 'cherry', 'banana', 'carrot', 'cookie', 'croissant', 'sandwich', 'ice', 'cake', 'candy', 'lollipop', 'popcorn', 'grape', 'citrus', 'dessert', 'donut', 'hamburger', 'burger', 'salad', 'nut', 'bean', 'beef', 'ham', 'drumstick', 'egg-fried', 'cake-slice', 'cupcake', 'utensils', 'chef'], whole('jelly')],
  [['house', 'home', 'building', 'castle', 'church', 'hotel', 'store', 'warehouse', 'factory', 'tent', 'hospital', 'university', 'school', 'landmark', 'fence', 'hut'], whole('jelly')],
  [['thermometer', 'temperature', 'gauge', 'speed', 'heater', 'air-vent'], whole('wiggle')],
  [['syringe', 'pill', 'pills', 'tablets', 'bandage', 'stethoscope', 'hospital', 'ambulance', 'cross', 'heart-pulse', 'hand-heart', 'dna', 'microscope', 'test-tube', 'flask', 'beaker', 'atom', 'virus', 'bacteria', 'germ', 'tooth', 'bone', 'brain-circuit'], (T, ic, w) => {
    if (w.includes('dna')) return [part(T, 'flip')];
    if (w.includes('flask') || w.includes('test') || w.includes('beaker')) return [part(T, 'sway')];
    if (w.includes('virus') || w.includes('germ') || w.includes('bacteria')) return [part(T, 'spin')];
    return [part(T, 'beat')];
  }],
  [['qr', 'barcode', 'scan-barcode', 'scan-line', 'scan-qr-code'], (T, ic) => [each(ic.sortBy(T, (e) => e.cx + e.cy), 'appear')]],
  [['palette', 'swatch', 'paint', 'paintbucket', 'paint-bucket', 'spray', 'roller'], (T, ic) => {
    const dots = ic.sel(T, (e) => e.dot || (e.round && e.w < 4));
    return dots.length ? [each(dots, 'appear')] : [part(T, 'sway')];
  }],
  [['save', 'floppy'], whole('press')],
  [['hash', 'at', 'percent', 'ampersand', 'sigma', 'pi', 'omega', 'type', 'bold', 'italic', 'underline', 'strikethrough', 'letter', 'letters', 'a-large-small', 'case', 'spell', 'languages', 'superscript', 'subscript', 'whole-word', 'remove-formatting', 'radical', 'diff'], (T, ic) => [each(T, 'draw')]],
  [['ellipsis', 'dots', 'more'], (T, ic) => [each(ic.sortBy(T, (e) => e.cx + e.cy), 'bounce', { amp: 0.6 })]],
  [['dot', 'circle-dot', 'record'], (T, ic) => {
    const c = ic.container(T);
    const inner = c === -1 ? [] : ic.inside(c, T);
    return inner.length ? [part(inner, 'zoom', { s: '1.5' })] : [part(T, 'pop')];
  }],
  [['circle', 'square', 'squircle', 'rectangle', 'triangle', 'hexagon', 'octagon', 'pentagon', 'diamond', 'cone', 'cylinder', 'cuboid', 'pyramid', 'torus', 'shapes', 'cube', 'heptagon', 'spade', 'club'], (T, ic, w) => {
    if (T.length === 1 && (ic.name === 'square' || ic.name === 'squircle')) return [part(T, 'spin-pop', { deg: '90deg' })];
    if (T.length === 1 && ic.name === 'circle') return [part(T, 'pop')];
    return null;
  }],
];

const RULE_INDEX = new Map();
RULES.forEach(([words], i) => words.forEach((w) => { if (!RULE_INDEX.has(w)) RULE_INDEX.set(w, []); RULE_INDEX.get(w).push(i); }));

// A rule's word can sit in a name that means something else: a baseball hat is not a ball
// and toilet paper is not a paper plane. Next to one of these words, the word starts no rule.
const NOT_WITH = {
  ball: ['christmas', 'crystal', 'wrecking'],
  baseball: ['hat'],
  football: ['goal'],
  tennis: ['racket'],
  life: ['jacket'],
  fan: ['handheld'],
  disc: ['slot', 'golf'],
  bus: ['topology'],
  drop: ['drag'],
  paper: ['toilet'],
};

/** Try the semantic rules for a word list on element set T. */
function semantic(words, T, ic) {
  const compounds = [];
  for (let i = 0; i < words.length - 1; i++) compounds.push(`${words[i]}-${words[i + 1]}`);
  const candidates = new Set();
  for (const w of [...compounds, ...words]) {
    if (NOT_WITH[w]?.some((other) => ic.words.includes(other))) continue;
    for (const r of RULE_INDEX.get(w) || []) candidates.add(r);
  }
  for (const r of [...candidates].sort((a, b) => a - b)) {
    const out = RULES[r][1](T, ic, words);
    const parts = out && out.filter(Boolean).filter((p) => p.els.length);
    if (parts && parts.length) return { parts, rule: RULES[r][0][0] };
  }
  // Arrows & directional icons.
  if (words.some((w) => DIRS[w]) && words.some((w) => ['arrow', 'arrows', 'chevron', 'chevrons', 'move', 'corner', 'caret', 'carets', 'triangle', 'navigation', 'square', 'circle', 'redo', 'undo', 'step', 'skip', 'big', 'fold', 'unfold', 'panel', 'pointer', 'hand', 'iteration', 'between', 'distribute', 'from', 'to'].includes(w))) {
    const parts = arrows(T, ic, words);
    if (parts && parts.filter(Boolean).length) return { parts: parts.filter(Boolean), rule: 'arrow' };
  }
  return null;
}

const CATEGORY_MOTION = {
  arrows: 'nudge', navigation: 'bounce', cursors: 'tap', text: 'draw', 'letters-digits': 'draw', math: 'draw',
  development: 'draw', layout: 'appear', design: 'write', charts: 'bars', weather: 'float', shapes: 'jelly',
  animals: 'jelly', nature: 'sway', sustainability: 'sway', 'food-beverage': 'jelly', transportation: 'drive',
  logistics: 'drive', travel: 'bounce', devices: 'pop', multimedia: 'pop', photography: 'pop', connectivity: 'waves',
  medical: 'beat', finance: 'bounce', shopping: 'bounce', security: 'pop', gaming: 'wiggle', sports: 'bounce',
  tools: 'wiggle', home: 'jelly', buildings: 'jelly', files: 'pop', mail: 'pop', communication: 'wiggle',
  social: 'wiggle', notifications: 'ring', time: 'wiggle', science: 'wiggle', account: 'bounce', people: 'bounce',
  emoji: 'bounce', education: 'bounce', accessibility: 'pop', ai: 'twinkle', gaming2: 'wiggle',
};

function categoryMotion(T, ic, cats) {
  // Container with inner content (file-text, square-library …): animate the content.
  const c = ic.container(T);
  if (c !== -1) {
    const inner = ic.inside(c, T);
    if (inner.length && inner.length < T.length) {
      const lines = inner.every((i) => ic.E[i].straight);
      return [each(ic.sortBy(inner, (e) => e.cy * 10 + e.cx), lines ? 'draw' : 'appear')];
    }
  }
  for (const cat of cats) {
    const m = CATEGORY_MOTION[cat];
    if (!m) continue;
    if (m === 'draw') return [each(T, 'draw')];
    if (m === 'appear') return [each(ic.sortBy(T, (e) => e.cy * 10 + e.cx), 'appear')];
    if (m === 'bars') return bars(T, ic) || [each(T, 'draw')];
    if (m === 'waves') return waves(T, ic);
    if (m === 'twinkle') return [each(T, 'twinkle')];
    if (m === 'write') return [part(T, 'write')];
    if (m === 'nudge') return [part(T, 'nudge', { dx: 1, amp: 0.8 })];
    return [part(T, m)];
  }
  return [each(T, 'draw')];
}

/** Find the base icon (for composites) and the modifier words. */
function baseOf(ic) {
  const { name, all } = ic;
  const ext = (ic.data.extends || []).find((b) => all[b] && b !== name);
  if (ext) return ext;
  const w = ic.words;
  for (let n = w.length - 1; n >= 1; n--) {
    const cand = w.slice(0, n).join('-');
    if (all[cand]) return cand;
  }
  return null;
}

function categories(ic) {
  if (ic.data.categories.length) return ic.data.categories;
  for (const b of ic.data.extends || []) if (ic.all[b]?.categories.length) return ic.all[b].categories;
  return [];
}

/**
 * Is this stroke what is left of a base stroke that was cut? Then nearly all of it runs
 * along the stroke that is gone. A badge often sits where the outline was, so a badge
 * stroke can share a good half of its length with it; what is left of a cut never
 * shares less than four fifths.
 */
const leftover = (stroke, gone) => along(stroke, gone, 0.45) >= 0.8;

/**
 * Reuse the base icon's own motion for what the composite kept of it. A stroke that was
 * cut or redrawn to make room for the badge still moves with the part it belonged to,
 * about the pivot that part had, so the base stays whole: a flag with a badge waves
 * like a flag.
 */
function baseMotion(ic, base, rest) {
  const b = analyze(base, ic.all[base], ic.all);
  if (b.source === 'category') return semantic([base.split('-')[0]], rest, ic);
  const baseNodes = ic.all[base].nodes;
  const baseE = describe(baseNodes);
  const byKey = new Map(rest.map((i) => [ic.E[i].key, i]));
  const gone = baseE.map((e) => e.i).filter((j) => !byKey.has(baseE[j].key));
  const keep = (p) => ({ ...p, els: p.els.map((j) => byKey.get(baseE[j].key)).filter((i) => i !== undefined) });
  // The base is intact: every part moves as it did.
  if (!gone.length) return { parts: b.parts.map(keep) };

  // A part that has lost or changed an element keeps the pivot it had in the base.
  const pinned = (p) => (p.each || p.vars.tb === 'view-box' ? p.vars
    : { ...p.vars, tb: 'view-box', o: originPx(p.vars.o || PRESETS[p.anim].origin, union(p.els.map((j) => baseE[j]))) });
  // A turn that stops short of a full one ends on a pose that looks like rest only while
  // the shape is whole: a square turned a quarter is a square, a cut square is not. So a
  // changed shape swells in place.
  const short = (p) => (p.anim === 'spin' || p.anim === 'spin-pop') && parseFloat(p.vars.deg ?? (p.anim === 'spin' ? 360 : 90)) % 360 !== 0;
  const moved = (p, els) => (short(p) ? part(els, 'pop', { amp: 0.5 }) : { ...p, els, vars: pinned(p) });

  // The base moved as one block: so does everything the composite kept or redrew of it.
  // That holds while the base is still in there: most of what is drawn beside the badge
  // runs along it. A goal that has "football" in its name is not a football.
  const blocks = [...new Set(b.parts.map((p) => p.block || p))];
  if (blocks.length === 1 && !blocks[0].each && blocks[0].els.length === baseE.length) {
    const drawn = rest.flatMap((i) => ic.line(i));
    if (along(drawn, baseNodes.flatMap((node) => trace(node)), 0.45) >= 0.5) return { parts: [moved(blocks[0], rest)] };
  }

  // Otherwise what is left of a cut stroke joins the part that stroke was in.
  const lines = new Map(gone.map((j) => [j, trace(baseNodes[j])]));
  const cut = gone.flatMap((j) => lines.get(j));
  const known = new Set(baseE.map((e) => e.key));
  const leftOf = new Map(gone.map((j) => [j, []]));
  let redrawn = false;
  for (const i of rest) {
    if (known.has(ic.E[i].key)) continue;
    const own = ic.line(i);
    // What is left of a cut stroke is that stroke; so is a stroke the base had cut and
    // this icon has whole again (a calendar with its corner back).
    const was = leftover(own, cut)
      ? gone.reduce((best, j) => (along(own, lines.get(j), 0.45) > along(own, lines.get(best), 0.45) ? j : best))
      : gone.find((j) => along(lines.get(j), own, 0.45) >= 0.8);
    if (was === undefined) redrawn = true;
    else leftOf.get(was).push(i);
  }
  // A base that was redrawn, not just cut: its rule looks at the strokes that are there now.
  const again = redrawn && semantic(base.split('-').filter((w) => !/^\d+$/.test(w)), rest, ic);
  if (again) return again;
  const mapped = b.parts
    .map((p) => (p.els.some((j) => leftOf.has(j))
      ? moved(p, p.els.flatMap((j) => leftOf.get(j) || [byKey.get(baseE[j].key)]))
      : keep(p)))
    .filter((p) => p && p.els.length);
  if (mapped.length) return { parts: mapped };
  return semantic([base.split('-')[0]], rest, ic);
}

// ---------------------------------------------------------------------------
// Room: a base and its badge stand close together, and neither runs into the other.
// Where a part passes is read from the keyframes of its preset (src/reach.mjs).
// ---------------------------------------------------------------------------

/** The bodies of a part, each a set of strokes that moves as one about a pivot: [points, ox, oy]. */
const bodies = (p, ic) => (p.each ? p.els.map((i) => [i]) : [p.els]).map((els) => {
  const pivot = p.vars.tb === 'view-box' ? p.vars.o : originPx(p.vars.o || PRESETS[p.anim].origin, ic.box(els));
  return [els.flatMap((i) => ic.line(i)), ...pivot.split(' ').map(parseFloat)];
});

/** Everywhere the strokes `els` are while `parts` play: where they rest and every pose on the way, as points half a pixel apart. */
function sweep(parts, els, ic) {
  const seen = new Set();
  const out = [];
  const add = (points) => {
    for (let k = 0; k < points.length; k += 2) {
      const cell = Math.round(points[k] * 2) * 1000 + Math.round(points[k + 1] * 2);
      if (!seen.has(cell)) out.push(points[k], points[k + 1]);
      seen.add(cell);
    }
  };
  add(els.flatMap((i) => ic.line(i)));
  for (const p of parts) {
    for (const [own, ox, oy] of bodies(p, ic)) for (const pose of poses(p.anim, p.vars)) add(place(own, pose, ox, oy));
  }
  return out;
}

/**
 * The course of a part: whether it runs into the points `theirs` while it plays, and how
 * far it travels (the furthest any point of it gets from where it rests). Two 2px strokes
 * touch when their centre lines are 2 apart. A part may come up to touching (to 1.75:
 * strokes drawn on the grid often pass at exactly 2), and half a pixel closer than it
 * stands at rest when it stands that close already: a graze is not seen, a stroke
 * passing through another is.
 */
function course(p, theirs, ic) {
  let [hit, reach] = [false, 0];
  for (const [own, ox, oy] of bodies(p, ic)) {
    const limit = Math.min(1.75, apart(own, theirs) - 0.5); // none when the two cross at rest
    for (const pose of poses(p.anim, p.vars)) {
      const now = place(own, pose, ox, oy);
      for (let k = 0; k < own.length; k += 2) reach = Math.max(reach, Math.hypot(now[k] - own[k], now[k + 1] - own[k + 1]));
      hit ||= limit > 0 && near(now, theirs, limit);
    }
  }
  return { hit, reach };
}

// Where it has no room to turn, a thing that turns can still rock.
const TURNS = new Set(['spin', 'spin-pop', 'roll', 'ring', 'swing', 'sway']);

/**
 * A part that would run into the points `theirs` makes way. It tries, in this order: the
 * same motion at half the size, a rock (if it turns), the same motion at a quarter, and
 * a swell in place, which is smaller for a big part so that nothing is pushed out of
 * its frame. It takes the first that keeps clear and can still be seen.
 */
function clear(p, theirs, ic) {
  if (!theirs.length || !course(p, theirs, ic).hit) return p;
  const where = p.vars.tb === 'view-box' ? { tb: 'view-box', o: p.vars.o } : { o: p.vars.o || PRESETS[p.anim].origin };
  const less = (share) => (PRESETS[p.anim].frames.includes('--ani-amp') ? [{ ...p, vars: { ...p.vars, amp: round((p.vars.amp ?? 1) * share) } }] : []);
  const calm = (anim, amp) => ({ ...p, anim, vars: { ...where, delay: p.vars.delay, amp } });
  const rock = (amp) => (TURNS.has(p.anim) ? [calm('wiggle', amp)] : []);
  const small = Math.max(ic.box(p.els).w, ic.box(p.els).h) <= 8;
  const ways = [...less(0.5), ...rock(2), ...rock(1), ...less(0.25), ...rock(0.5), ...(small ? [calm('pop', 1)] : []), calm('pop', 0.5)]
    .map((way) => ({ way, ...course(way, theirs, ic) }));
  return (ways.find((w) => !w.hit && w.reach >= 0.6) || ways.find((w) => !w.hit) || ways[ways.length - 1]).way;
}

// ---------------------------------------------------------------------------
// Accents: a few short lines drawn around the artwork that show only while the icon
// plays. A heart throws sparks when it beats, a truck leaves speed lines, a pin lands
// with a thud. Each is { tag, attrs, anim, vars }.
// ---------------------------------------------------------------------------

const line = (x1, y1, x2, y2) => ({ tag: 'path', attrs: { d: `M${round(x1)} ${round(y1)} ${round(x2)} ${round(y2)}` }, anim: 'shoot' });
const unit = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

/** Sparks that fly out from around the box, one per angle (0 is right, -90 is up). */
const sparks = (box, angles, gap = 4, reach = 2) => angles.map((deg) => {
  const [ux, uy] = unit(deg);
  const [x, y] = [box.cx + (box.w / 2 + gap) * ux, box.cy + (box.h / 2 + gap) * uy];
  return line(x, y, x + reach * ux, y + reach * uy);
});

/** Lines that shoot away from a point, one per angle. */
const rays = (x, y, angles, gap = 4, reach = 2) => angles.map((deg) => {
  const [ux, uy] = unit(deg);
  return line(x + gap * ux, y + gap * uy, x + (gap + reach) * ux, y + (gap + reach) * uy);
});

/** Speed lines left behind by something that moves in direction (dx, dy). They start `gap` behind its box. */
function streaks(box, dx, dy, gap) {
  const [ux, uy] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
  const across = (Math.abs(uy) * box.w + Math.abs(ux) * box.h) / 2; // half the width, seen from behind
  const edge = (p, u, lo, hi) => (u > 0 ? (p - lo) / u : u < 0 ? (p - hi) / u : Infinity); // how far back the box ends
  return [[-0.55, 2.5], [0, 3.5], [0.55, 2.5]].map(([side, reach]) => {
    const [px, py] = [box.cx - side * across * uy, box.cy + side * across * ux];
    const t = Math.min(edge(px, ux, box.x1 - gap, box.x2 + gap), edge(py, uy, box.y1 - gap, box.y2 + gap));
    return line(px - t * ux, py - t * uy, px - (t + reach) * ux, py - (t + reach) * uy);
  });
}

/** Lines along the ground, either side of where something lands. */
const thud = (box) => [line(box.cx - 3.5, box.y2, box.cx - 6.5, box.y2 - 0.8), line(box.cx + 3.5, box.y2, box.cx + 6.5, box.y2 - 0.8)];

const ABOVE = [-125, -90, -55];

// The icons that carry an accent: [names, when it starts, its lines]. The start is a
// share of the icon's duration, so it stays on the beat at any speed: a heart bursts as
// it swells, a trophy shines once it has landed, and speed lines fill the room a truck
// leaves behind. The lines keep a stroke's width of air from the artwork, or they would
// read as part of the drawing. The icons are named one by one, because an accent says
// something about the icon ("this heart is loved", "this truck is moving") and a word in
// a name cannot tell whether it fits: a cracked heart throws no sparks, a parked car
// leaves no lines, and sparks around a circled check would turn it into a sun.
const ACCENTS = [
  ['heart hearts', 0.13, (box) => sparks(box, [-157.5, -112.5, -67.5, -22.5, 22.5, 67.5, 112.5, 157.5])],
  ['check checks', 0.7, (box) => sparks(box, [-120, -60, 0, 60, 120, 180])],
  ['star', 0.75, (box) => sparks(box, [-54, 18, 90, 162, 234])],
  ['bell concierge-bell', 0.1, (box) => sparks(box, [-150, -125, -55, -30])],
  ['zap', 0.28, (box) => sparks(box, [-45, 45, 135, 225])],
  ['lightbulb', 0.28, (box) => sparks(box, [-150, -120, -90, -60, -30])],
  ['trophy crown gem coins coin', 0.9, (box) => sparks(box, ABOVE)],
  ['thumbs-up', 0.5, (box) => sparks(box, ABOVE)],
  ['camera', 0.6, (box) => sparks(box, [-70, -48, -26])],
  ['megaphone', 0.15, (box) => sparks(box, [-30, 0, 30])],
  ['mouse-pointer mouse-pointer-2', 0.24, (box) => rays(box.x1 + 0.5, box.y1 + 0.5, [-180, -135, -90], 3.5)],
  ['map-pin', 0.6, thud],
  ['send send-2 send-horizontal plane rocket', 0.36, (box, [p]) => streaks(box, Number(p.vars.dx ?? 1), Number(p.vars.dy ?? 0), 2.5)],
  ['truck truck-delivery car bus van ambulance motorbike scooter shopping-cart tractor', 0.42, (box) => streaks(box, 1, 0, 0.5)],
];
const ACCENT_OF = new Map(ACCENTS.flatMap(([names, at, lines]) => names.split(' ').map((name) => [name, { at, lines }])));

// Overlapping action: when a whole icon moves as one block, its loose pieces follow the
// body a moment later, the way a leaf follows the apple and the eyes follow the face.
// Strokes that touch stay together, so no line ever comes apart.
//
// The lag is in ms, sized so that a follower is never more than about a pixel behind.
// Where the block turns or swells about a pivot, the lag is for a piece a third of the
// icon away from it: further out a piece moves faster, so it waits less.
const LAG_TURNING = { jelly: 40, sway: 50, swing: 50, wiggle: 20, pop: 30, beat: 30 };
const LAG_MOVING = { bounce: 20, shake: 15 };

function followThrough(parts, ic) {
  if (parts.length !== 1) return parts;
  const [p] = parts;
  const turning = LAG_TURNING[p.anim];
  const lag = turning || LAG_MOVING[p.anim];
  if (!lag || p.each || p.els.length < 2 || p.vars.delay) return parts;
  const pieces = ic.pieces(p.els);
  if (pieces.length < 2) return parts;
  // Every piece keeps the pivot the whole part had.
  const origin = p.vars.tb === 'view-box' ? p.vars.o : originPx(p.vars.o || PRESETS[p.anim].origin, ic.box(p.els));
  const [ox, oy] = origin.split(' ').map(parseFloat);
  const size = (els) => Math.max(ic.box(els).w, 1) * Math.max(ic.box(els).h, 1);
  const far = (els) => Math.hypot(ic.box(els).cx - ox, ic.box(els).cy - oy);
  const [body, ...loose] = [...pieces].sort((a, b) => size(b) - size(a));
  const vars = { ...p.vars, tb: 'view-box', o: origin };
  const wait = (els) => `${Math.round(turning ? lag * Math.min(1, 8 / far(els)) : lag)}ms`;
  // `block` marks the pieces of one part, which still counts as one when the icon's motion is named.
  return [{ ...p, els: body, block: p, vars }, ...loose.map((els) => ({ ...p, els, block: p, vars: { ...vars, delay: wait(els) } }))];
}

// Results are kept per icon pool: two sets can each have an icon of the same name.
const CACHE = new WeakMap();

export function analyze(name, data, all) {
  let cache = CACHE.get(all);
  if (!cache) CACHE.set(all, cache = new Map());
  if (cache.has(name)) return cache.get(name);
  const result = analyzeUncached(name, data, all);
  cache.set(name, result);
  return result;
}

function analyzeUncached(name, data, all) {
  const ic = new Icon(name, data, all);
  const T = ic.ids;
  const words = ic.words.filter((w) => !/^\d+$/.test(w));
  const cats = categories(ic);
  let parts = [];
  let source = 'semantic';

  // 1. "-off" icons: draw the slash, animate the remainder with the base motion.
  const slash = ic.slash(T);
  const isOff = words.includes('off') && slash.length === 1;

  // 2. Composite: base icon + small accent badge.
  const base = baseOf(ic);
  let accent = [];
  let modifier = [];
  if (base && !isOff) {
    const baseEls = describe(all[base].nodes);
    const baseKeys = new Set(baseEls.map((e) => e.key));
    const diff = ic.sel(T, (e) => !baseKeys.has(e.key));
    const shared = T.length - diff.length;
    let found = [];
    if (shared === baseEls.length && diff.length && diff.length < T.length) {
      // Base kept intact: everything that was added is the accent.
      found = diff;
    }
    if (!found.length && diff.length && diff.length < T.length && shared >= Math.ceil(baseEls.length / 2)) {
      // Most of the base survived: the added elements form the accent if they are compact.
      const added = ic.sel(diff, (e) => e.w <= 12.5 && e.h <= 12.5);
      const b = added.length && ic.box(added);
      if (added.length === diff.length && b.w <= 12.5 && b.h <= 12.5) found = added;
    }
    if (!found.length) {
      // Base outline was cut to make room for a corner badge: take the small added
      // elements that cluster in one corner and are not part of the outline. A stroke is
      // part of the outline when it is what is left of a cut stroke, or when it was
      // redrawn and still reaches an edge of the box the outline had. Strokes that cross
      // and are no bigger than a badge are judged together: one arm of a plus can lie
      // right where the outline ran, the plus as a whole does not.
      const curKeys = new Set(ic.E.map((e) => e.key));
      const removed = baseEls.filter((e) => !curKeys.has(e.key));
      const cut = removed.flatMap((e) => trace(all[base].nodes[e.i]));
      const close = (a, b) => Math.abs(a - b) < 0.6;
      const redrawn = (i) => removed.some((r) => {
        const e = ic.E[i];
        return e.x1 >= r.x1 - 0.6 && e.x2 <= r.x2 + 0.6 && e.y1 >= r.y1 - 0.6 && e.y2 <= r.y2 + 0.6 &&
          (close(e.x1, r.x1) || close(e.x2, r.x2) || close(e.y1, r.y1) || close(e.y2, r.y2));
      });
      const added = ic.pieces(diff, 1.2).flatMap((els) => {
        if (leftover(els.flatMap((i) => ic.line(i)), cut)) return [];
        const b = ic.box(els);
        if (b.w <= 12.5 && b.h <= 12.5) return els.every(redrawn) ? [] : els;
        return els.filter((i) => !redrawn(i));
      }).sort((a, b) => a - b);
      const small = ic.sel(added, (e) => e.w <= 12.5 && e.h <= 12.5);
      const corner = (els) => {
        const b = ic.box(els);
        return els.length && b.w <= 12.5 && b.h <= 12.5 && (b.x1 >= 10 || b.x2 <= 14) && (b.y1 >= 10 || b.y2 <= 14);
      };
      for (const q of [(e) => e.cx >= 12 && e.cy >= 12, (e) => e.cx >= 12 && e.cy < 12, (e) => e.cx < 12 && e.cy >= 12, (e) => e.cx < 12 && e.cy < 12]) {
        const els = ic.sel(small, q);
        if (corner(els) && els.length > found.length) found = els;
      }
      // A stroke that was taken for outline but floats free of it, right next to the
      // badge, is part of the badge: the line of an exclamation mark can stand exactly
      // where the outline ran, with only its dot off the outline.
      const reaches = (i, els, reach) => els.some((k) => near(ic.line(i), ic.line(k), reach));
      const loose = ic.rest(diff, found).filter((i) => found.length && ic.E[i].w <= 12.5 && ic.E[i].h <= 12.5 &&
        reaches(i, found, 3.2) && !reaches(i, ic.rest(T, [...found, i]), 2.25));
      if (loose.length && corner([...found, ...loose])) found = [...found, ...loose].sort((a, b) => a - b);
    }
    if (found.length && found.length < T.length) {
      accent = found;
      const bw = base.split('-');
      modifier = ic.words.filter((w) => !bw.includes(w) && !/^\d+$/.test(w));
      if (!modifier.length) modifier = ic.words.filter((w) => w !== bw[0] && !/^\d+$/.test(w));
    }
  }

  if (isOff) {
    const rest = ic.rest(T, slash);
    const s = semantic(words.filter((w) => w !== 'off'), rest, ic);
    parts = [each(slash, 'draw'), ...(s ? s.parts : [part(rest, 'shake', { amp: 0.5 })])];
    source = 'off';
  } else if (accent.length) {
    const rest = ic.rest(T, accent);
    const mod = modifier.length && semantic(modifier, accent, ic);
    const whole = !mod && semantic(words, T, ic);
    if (whole) {
      parts = whole.parts;
    } else {
      const a = mod || { parts: [part(accent, 'appear')] };
      const b = baseMotion(ic, base, rest);
      const delay = b ? '100ms' : '0ms';
      // The badge keeps clear of the base as it stands, and the base of everywhere the badge passes.
      const badge = a.parts.map((p) => clear({ ...p, vars: { delay, ...p.vars } }, rest.flatMap((i) => ic.line(i)), ic));
      const passes = b ? sweep(badge, accent, ic) : [];
      parts = [...(b ? b.parts.map((p) => clear(p, passes, ic)) : []), ...badge];
      source = 'composite';
    }
  } else {
    const s = semantic(words, T, ic);
    if (s) parts = s.parts;
    else {
      parts = categoryMotion(T, ic, cats);
      source = 'category';
    }
  }

  // Polish: one-axis scaling cannot show on a dot, and spinning round shapes is invisible.
  if (T.every((i) => ic.E[i].dot)) parts = [part(T, 'bounce')];
  for (const p of [...parts]) {
    if (!p) continue;
    const els = p.els.map((i) => ic.E[i]);
    if (['grow-x', 'grow-y', 'squeeze', 'blink', 'flip', 'flip-y'].includes(p.anim) && els.some((e) => e.dot)) {
      if (els.every((e) => e.dot)) p.anim = 'appear';
      else {
        const dots = p.els.filter((i) => ic.E[i].dot);
        p.els = p.els.filter((i) => !ic.E[i].dot);
        parts.push(each(dots, 'appear', { delay: p.vars.delay }));
      }
    }
    if (p.anim === 'spin' && els.every((e) => e.dot || e.round || (e.tag === 'ellipse' && Math.abs(e.w - e.h) < 0.1))) {
      p.anim = 'pop';
      p.vars = {};
    }
  }
  // Too little moves (a dot or a short line on a static icon): let the rest react too.
  const moving = parts.filter(Boolean).flatMap((p) => p.els);
  const extent = moving.reduce((sum, i) => sum + Math.max(ic.E[i].w, ic.E[i].h), 0);
  const tiny = moving.every((i) => Math.max(ic.E[i].w, ic.E[i].h) <= 2.5);
  if (moving.length && (extent < 10 || tiny)) {
    const rest = ic.rest(T, moving);
    if (rest.length) parts.push(part(rest, 'pop', { amp: 0.5 }));
  }

  // Validate: disjoint, non-empty, at least one animated part.
  parts = parts.filter((p) => p && p.els.length);
  const seen = new Set();
  parts = parts.map((p) => ({ ...p, els: p.els.filter((i) => (seen.has(i) ? false : (seen.add(i), true))) })).filter((p) => p.els.length);
  if (!parts.length) {
    parts = [each(T, 'draw')];
    source = 'fallback';
  }
  // Something that pops into place goes a little too far: by half a pixel, whatever its
  // size. A fifth too big suits a dot, and would push a long line out of its frame.
  parts = parts.map((p) => {
    if (p.anim !== 'appear' || p.vars.amp !== undefined) return p;
    const size = Math.max(...(p.each ? p.els.map((i) => [i]) : [p.els]).map((els) => Math.max(ic.box(els).w, ic.box(els).h)));
    return size > 5 ? { ...p, vars: { ...p.vars, amp: round(5 / size) } } : p;
  });
  // The icon is named after the motion of its largest part.
  const blocks = new Map();
  for (const p of parts) {
    const b = blocks.get(p.block || p) || { anim: p.anim, size: 0 };
    b.size += p.els.length;
    blocks.set(p.block || p, b);
  }
  const main = [...blocks.values()].reduce((a, b) => (b.size > a.size ? b : a)).anim;
  const extra = ACCENT_OF.get(name);
  const fx = extra ? extra.lines(ic.box(T), parts).map((f) => ({ ...f, vars: { at: extra.at } })) : [];
  parts = followThrough(parts, ic);
  return { name, base: accent.length ? base : null, source, motion: main, parts, fx };
}
