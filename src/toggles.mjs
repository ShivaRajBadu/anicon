// Two-state toggle icons (click switches state, like menu ↔ close or play ↔ pause).
// Built from the outline artwork so they match the rest of the set. Each element has
// a role:
//   both              always visible
//   off / on          visible only in that state; hidden with `hide` (default scale(.5))
//   morph             always visible, transformed by `on` in the on state
//   draw              stroke draws in when switching on
//   fill              filled in the on state
// `play` is a keyframe preset that plays on the whole icon on every switch.
const SLASH = ['path', { d: 'm2 2 20 20' }];
const C = { tb: 'view-box', o: '12px 12px' };

export const TOGGLES = [
  { name: 'menu-toggle', title: 'Menu / close', tags: ['hamburger', 'nav', 'close', 'x', 'open'], parts: [
    { from: 'menu', match: 'M4 5h16', role: 'morph', on: 'translateY(7px) rotate(45deg)' },
    { from: 'menu', match: 'M4 12h16', role: 'off', hide: 'scaleX(0)' },
    { from: 'menu', match: 'M4 19h16', role: 'morph', on: 'translateY(-7px) rotate(-45deg)' },
  ] },
  { name: 'play-toggle', title: 'Play / pause', tags: ['media', 'pause', 'start', 'stop'], parts: [
    { from: 'play', role: 'off', hide: 'rotate(-90deg) scale(.4)', ...C },
    { from: 'pause', role: 'on', hide: 'rotate(90deg) scale(.4)', ...C },
  ] },
  { name: 'plus-toggle', title: 'Plus / close', tags: ['add', 'close', 'x', 'expand', 'fab'], parts: [
    { from: 'plus', role: 'morph', on: 'rotate(135deg)', ...C },
  ] },
  { name: 'search-toggle', title: 'Search / close', tags: ['find', 'close', 'clear'], parts: [
    { from: 'search', role: 'off', hide: 'rotate(-45deg) scale(.5)', ...C },
    { from: 'x', role: 'draw' },
  ] },
  { name: 'eye-toggle', title: 'Show / hide', tags: ['visibility', 'password', 'reveal', 'hide'], parts: [
    { from: 'eye', role: 'both' },
    { node: SLASH, role: 'draw' },
  ] },
  { name: 'theme-toggle', title: 'Light / dark mode', tags: ['sun', 'moon', 'dark mode', 'light mode', 'theme'], parts: [
    { from: 'sun', role: 'off', hide: 'rotate(-90deg) scale(.4)', ...C },
    { from: 'moon', role: 'on', hide: 'rotate(90deg) scale(.4)', ...C },
  ] },
  { name: 'volume-toggle', title: 'Sound / mute', tags: ['audio', 'mute', 'unmute', 'speaker'], parts: [
    { from: 'volume-2', match: (n) => n[1].d?.startsWith('M11 4.702'), role: 'both' },
    { from: 'volume-2', match: (n) => !n[1].d?.startsWith('M11 4.702'), role: 'off', hide: 'scale(.2)', tb: 'view-box', o: '11px 12px' },
    { from: 'volume-x', match: (n) => !n[1].d?.startsWith('M11 4.702'), role: 'draw' },
  ] },
  { name: 'copy-toggle', title: 'Copy / copied', tags: ['clipboard', 'copied', 'done', 'duplicate'], parts: [
    { from: 'copy', role: 'off', hide: 'scale(.6)', ...C },
    { from: 'check', role: 'draw' },
  ] },
  { name: 'heart-toggle', title: 'Like', tags: ['favorite', 'love', 'like'], play: 'beat', parts: [
    { from: 'heart', role: 'fill' },
  ] },
  { name: 'bookmark-toggle', title: 'Save', tags: ['bookmark', 'save', 'saved'], play: 'bounce', parts: [
    { from: 'bookmark', role: 'fill' },
  ] },
  { name: 'star-toggle', title: 'Favourite', tags: ['star', 'favorite', 'rate'], play: 'spin-pop', playVars: { deg: '360deg' }, parts: [
    { from: 'star', role: 'fill' },
  ] },
  { name: 'thumbs-up-toggle', title: 'Upvote', tags: ['like', 'thumbs up', 'approve', 'vote'], play: 'sway', playVars: { o: '0% 100%', amp: 1.3 }, parts: [
    { from: 'thumbs-up', match: (n) => n[1].d?.startsWith('M7 10v12'), role: 'both' },
    { from: 'thumbs-up', match: (n) => !n[1].d?.startsWith('M7 10v12'), role: 'fill' },
  ] },
  { name: 'checkbox-toggle', title: 'Checkbox', tags: ['check', 'tick', 'done', 'todo', 'form'], parts: [
    { from: 'square', role: 'both' },
    { node: ['path', { d: 'm8 12 3 3 5-6' }], role: 'draw' },
  ] },
  { name: 'mic-toggle', title: 'Microphone on / off', tags: ['mute', 'audio', 'record', 'voice'], parts: [
    { from: 'mic', role: 'both' },
    { node: SLASH, role: 'draw' },
  ] },
  { name: 'bell-toggle', title: 'Notifications on / off', tags: ['mute', 'alert', 'notification'], play: 'ring', parts: [
    { from: 'bell', role: 'both' },
    { node: SLASH, role: 'draw' },
  ] },
  { name: 'lock-toggle', title: 'Lock / unlock', tags: ['security', 'unlock', 'open', 'password'], parts: [
    { from: 'lock', match: (n) => n[0] === 'rect', role: 'both' },
    { from: 'lock', match: (n) => n[0] !== 'rect', role: 'morph', on: 'translateY(-3px)' },
  ] },
  { name: 'expand-toggle', title: 'Expand / collapse', tags: ['chevron', 'accordion', 'collapse', 'dropdown', 'more'], parts: [
    { from: 'chevron-down', role: 'morph', on: 'rotate(180deg)', ...C },
  ] },
  { name: 'switch-toggle', title: 'Switch', tags: ['toggle', 'on', 'off', 'setting'], parts: [
    { from: 'toggle-left', match: (n) => n[0] === 'rect', role: 'both' },
    { from: 'toggle-left', match: (n) => n[0] === 'circle', role: 'morph', on: 'translateX(6px)', fill: true },
  ] },
];

const VARS = { hide: '--ani-hide', on: '--ani-on', tb: '--ani-tb', o: '--ani-o' };

/** Build the element tree for each toggle from the outline icon data. */
export function buildToggles(icons) {
  const out = {};
  for (const t of TOGGLES) {
    const children = [];
    for (const p of t.parts) {
      let nodes;
      if (p.node) nodes = [p.node];
      else {
        const src = icons[p.from];
        if (!src) throw new Error(`${t.name}: no source icon ${p.from}`);
        nodes = src.nodes.filter((n) => (typeof p.match === 'function' ? p.match(n) : p.match ? n[1].d === p.match : true));
        if (!nodes.length) throw new Error(`${t.name}: ${p.from} matched nothing`);
      }
      const cls = ['ani-t', {
        both: '', off: 'ani-show-off', on: 'ani-show-on', morph: 'ani-morph', draw: 'ani-show-on ani-draw-on', fill: 'ani-fill-on',
      }[p.role]];
      if (p.fill) cls.push('ani-fill-on');
      const style = Object.entries(VARS)
        .filter(([k]) => p[k] !== undefined)
        .map(([k, v]) => `${v}:${p[k]}`);
      if (p.role === 'draw') style.push('--ani-hide:none');
      for (const [tag, attrs] of nodes) {
        children.push([tag, {
          ...attrs,
          class: cls.filter(Boolean).join(' '),
          ...(style.length ? { style: style.join(';') } : {}),
          ...(p.role === 'draw' ? { pathLength: 1 } : {}),
        }]);
      }
    }
    const tree = t.play
      ? [['g', { class: `ani-x ani-${t.play}`, ...(t.playVars ? { style: Object.entries(t.playVars).map(([k, v]) => `--ani-${k}:${v}`).join(';') } : {}) }, children]]
      : children;
    out[t.name] = { name: t.name, motion: 'toggle', toggle: true, root: { 'data-ani-toggle': '', 'data-state': 'off' }, tree };
  }
  return out;
}
