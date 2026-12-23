// Motion presets: one CSS @keyframes per preset. Every preset starts and ends at the
// icon's resting pose, so an interrupted or finished animation never leaves the icon
// in a different state. Per-part tuning comes from CSS custom properties:
//   --ani-o   transform-origin            --ani-tb  transform-box (fill-box | view-box)
//   --ani-dx  / --ani-dy  direction (-1..1) --ani-deg rotation for spins
//   --ani-s   scale for zoom               --ani-amp amplitude multiplier
//   --ani-i   stagger index                --ani-delay extra delay (ms)
//   --ani-at  start, as a share of the icon's duration (accents)
//
// The motions are drawn the way an animator would draw them: a small move the other way
// before the main one (a spin winds up, an arrow pulls back), a little too far at the end
// and a settle back, and soft shapes that squash when they land and stretch when they leap.
// The life is in the shape of a move, not its size: how far a part travels is what the
// rules in motion.mjs are tuned for (a nudge is 3px, so an arrow stops short of its tray).

const ease = {
  inOut: 'cubic-bezier(.65,0,.35,1)',
  out: 'cubic-bezier(.22,1,.36,1)',
  soft: 'cubic-bezier(.45,0,.55,1)',
};
// Easing for one stretch of a keyframe set: leave fast, or arrive fast.
const leave = 'animation-timing-function:cubic-bezier(.5,0,.9,.4)';
const arrive = `animation-timing-function:${ease.out}`;
const amp = (n) => `calc(${n} * var(--ani-amp,1))`;
// A share of the part's turn (--ani-deg), and a step along its direction (--ani-dx, --ani-dy).
const turn = (n, whole = '360deg') => `calc(var(--ani-deg,${whole}) * ${n})`;
const along = (px, dx = 0) => `translate(calc(var(--ani-dx,${dx}) * ${px}),calc(var(--ani-dy,0) * ${px}))`;
// Squash and stretch: wider and shorter, or narrower and taller.
const squash = (x, y) => `scale(calc(1 + ${x} * var(--ani-amp,1)),calc(1 + ${y} * var(--ani-amp,1)))`;

export const PRESETS = {
  draw: {
    k: 1.1, ease: ease.inOut,
    // --ani-from is the end the stroke is drawn from: 1 is its start, -1 its end.
    frames: '0%{stroke-dasharray:1;stroke-dashoffset:var(--ani-from,1);opacity:0}6%{opacity:1}99%{stroke-dasharray:1;stroke-dashoffset:0}100%{stroke-dasharray:none;stroke-dashoffset:0}',
  },
  pop: {
    k: 1, ease: ease.soft,
    frames: `0%,100%{transform:scale(1)}18%{transform:scale(calc(1 - .18 * var(--ani-amp,1)))}45%{transform:scale(calc(1 + .12 * var(--ani-amp,1)))}64%{transform:scale(calc(1 - .05 * var(--ani-amp,1)))}82%{transform:scale(calc(1 + .02 * var(--ani-amp,1)))}`,
  },
  appear: {
    k: 0.9, ease: ease.soft,
    frames: `0%{transform:scale(0);opacity:0;${arrive}}45%{transform:scale(calc(1 + .2 * var(--ani-amp,1)));opacity:1}68%{transform:scale(calc(1 - .06 * var(--ani-amp,1)))}86%{transform:scale(calc(1 + .03 * var(--ani-amp,1)))}100%{transform:scale(1)}`,
  },
  beat: {
    k: 1.3, ease: ease.soft,
    frames: '0%,100%{transform:scale(1)}12%{transform:scale(1.2)}26%{transform:scale(.95)}40%{transform:scale(1.13)}56%{transform:scale(.98)}72%{transform:scale(1.02)}',
  },
  zoom: {
    k: 1, ease: ease.soft,
    frames: '0%,100%{transform:scale(1)}40%{transform:scale(var(--ani-s,1.18))}68%{transform:scale(calc(1 - (var(--ani-s,1.18) - 1) * .25))}86%{transform:scale(calc(1 + (var(--ani-s,1.18) - 1) * .08))}',
  },
  wiggle: {
    k: 1.1, ease: ease.soft,
    frames: `0%,100%{transform:rotate(0)}15%{transform:rotate(${amp('-12deg')})}32%{transform:rotate(${amp('10deg')})}50%{transform:rotate(${amp('-7deg')})}68%{transform:rotate(${amp('4deg')})}84%{transform:rotate(${amp('-1.5deg')})}`,
  },
  ring: {
    k: 1.4, ease: ease.soft, origin: '50% 0%',
    frames: `0%,100%{transform:rotate(0)}10%{transform:rotate(${amp('17deg')})}24%{transform:rotate(${amp('-15deg')})}38%{transform:rotate(${amp('11deg')})}52%{transform:rotate(${amp('-8deg')})}66%{transform:rotate(${amp('5deg')})}80%{transform:rotate(${amp('-2.5deg')})}92%{transform:rotate(${amp('1deg')})}`,
  },
  swing: {
    k: 1.3, ease: ease.soft, origin: '50% 0%',
    frames: `0%,100%{transform:rotate(0)}18%{transform:rotate(${amp('12deg')})}40%{transform:rotate(${amp('-10deg')})}60%{transform:rotate(${amp('7deg')})}78%{transform:rotate(${amp('-4deg')})}92%{transform:rotate(${amp('1.5deg')})}`,
  },
  sway: {
    k: 1.4, ease: ease.soft, origin: '50% 100%',
    frames: `0%,100%{transform:rotate(0)}22%{transform:rotate(${amp('-8deg')})}48%{transform:rotate(${amp('7deg')})}70%{transform:rotate(${amp('-4.5deg')})}88%{transform:rotate(${amp('2deg')})}`,
  },
  spin: {
    k: 1.3, ease: ease.soft,
    frames: `0%{transform:rotate(0)}14%{transform:rotate(${turn('-.05')})}78%{transform:rotate(${turn('1.04')})}100%{transform:rotate(var(--ani-deg,360deg))}`,
    // Looping, a spinner turns at one speed with no wind-up between rounds.
    extra: '.ani[data-ani-trigger=loop] .ani-spin{--ani-a:ani-turn;--ani-e:linear}@keyframes ani-turn{0%{transform:rotate(0)}100%{transform:rotate(var(--ani-deg,360deg))}}',
  },
  'spin-pop': {
    k: 1.1, ease: ease.soft,
    frames: `0%{transform:rotate(0) scale(1)}15%{transform:rotate(${turn('-.06', '90deg')}) scale(.88)}60%{transform:rotate(${turn('1.05', '90deg')}) scale(1.1)}80%{transform:rotate(var(--ani-deg,90deg)) scale(.97)}100%{transform:rotate(var(--ani-deg,90deg)) scale(1)}`,
  },
  roll: {
    k: 1.3, ease: ease.soft,
    frames: '0%{transform:translateY(0) rotate(0)}12%{transform:translateY(.5px) rotate(-14deg)}46%{transform:translateY(-3.5px) rotate(200deg)}78%{transform:translateY(0) rotate(368deg)}90%{transform:translateY(-.5px) rotate(358deg)}100%{transform:translateY(0) rotate(360deg)}',
  },
  flip: {
    k: 1.2, ease: ease.inOut,
    frames: `0%,100%{transform:translateY(0) scaleX(1)}50%{transform:translateY(${amp('-1.5px')}) scaleX(-1)}`,
  },
  'flip-y': {
    k: 1.2, ease: ease.inOut,
    frames: '0%,100%{transform:scaleY(1)}50%{transform:scaleY(-1)}',
  },
  nudge: {
    k: 1, ease: ease.soft,
    frames: `0%,100%{transform:translate(0,0)}16%{transform:${along(amp('-1px'))}}48%{transform:${along(amp('3px'))}}68%{transform:${along(amp('-.8px'))}}84%{transform:${along(amp('.3px'))}}`,
  },
  through: {
    k: 1.2, ease: ease.soft,
    frames: `0%,100%{transform:translate(0,0) scale(1);opacity:1}14%{transform:${along('-2px', 1)} scale(1.05);opacity:1;${leave}}46%{transform:${along('10px', 1)} scale(.6);opacity:0}47%{transform:${along('-10px', 1)} scale(.6);opacity:0;${arrive}}82%{transform:${along('1.2px', 1)} scale(1.04);opacity:1}`,
  },
  slide: {
    k: 1, ease: ease.soft,
    frames: `0%{transform:${along('-1 * var(--ani-dist,6px)')};opacity:var(--ani-fade,1);${arrive}}62%{transform:${along('.16 * var(--ani-dist,6px)')};opacity:1}82%{transform:${along('-.05 * var(--ani-dist,6px)')}}100%{transform:translate(0,0);opacity:1}`,
  },
  burst: {
    k: 1, ease: ease.soft,
    frames: `0%,100%{transform:translate(0,0)}14%{transform:${along(amp('-.4px'))}}44%{transform:${along(amp('2px'))}}68%{transform:${along(amp('-.5px'))}}86%{transform:${along(amp('.2px'))}}`,
  },
  shake: {
    k: 0.9, ease: ease.soft,
    frames: `0%,100%{transform:translateX(0)}12%{transform:translateX(${amp('-2px')})}28%{transform:translateX(${amp('1.8px')})}44%{transform:translateX(${amp('-1.4px')})}60%{transform:translateX(${amp('1px')})}76%{transform:translateX(${amp('-.6px')})}90%{transform:translateX(${amp('.2px')})}`,
  },
  bounce: {
    k: 1.15, ease: ease.soft, origin: '50% 100%',
    frames: `0%,100%{transform:translateY(0) scale(1,1)}12%{transform:translateY(0) ${squash('.08', '-.1')}}36%{transform:translateY(${amp('-4px')}) ${squash('-.05', '.07')}}52%{transform:translateY(0) ${squash('.07', '-.08')}}68%{transform:translateY(${amp('-1.5px')}) ${squash('-.02', '.02')}}84%{transform:translateY(0) ${squash('.02', '-.02')}}`,
  },
  jelly: {
    k: 1.2, ease: ease.soft, origin: '50% 100%',
    frames: `0%,100%{transform:scale(1,1)}18%{transform:${squash('.17', '-.16')}}38%{transform:${squash('-.1', '.12')}}56%{transform:${squash('.06', '-.05')}}72%{transform:${squash('-.03', '.03')}}88%{transform:${squash('.015', '-.01')}}`,
  },
  float: {
    k: 1.6, ease: ease.soft,
    frames: `0%,100%{transform:translateY(0) rotate(0)}30%{transform:translateY(${amp('-2.5px')}) rotate(-2deg)}65%{transform:translateY(${amp('-1.2px')}) rotate(2deg)}`,
  },
  drift: {
    k: 1.6, ease: ease.soft,
    frames: `0%,100%{transform:translateX(0)}30%{transform:translateX(${amp('2px')})}65%{transform:translateX(${amp('-1.5px')})}86%{transform:translateX(${amp('.5px')})}`,
  },
  blink: {
    k: 1.1, ease: ease.soft,
    frames: '0%,36%,72%,100%{transform:scaleY(1)}18%,54%{transform:scaleY(calc(1 - .92 * var(--ani-amp,1)))}',
  },
  flash: {
    k: 1.1, ease: ease.soft,
    frames: '0%,100%{opacity:1;transform:scale(1)}15%{opacity:.15;transform:scale(.94)}30%{opacity:1;transform:scale(1.06)}45%{opacity:.25;transform:scale(.98)}60%{opacity:1;transform:scale(1.03)}80%{transform:scale(1)}',
  },
  fade: {
    k: 0.8, ease: ease.out,
    frames: '0%{opacity:0}100%{opacity:1}',
  },
  fall: {
    k: 1, ease: ease.soft,
    frames: `0%{transform:translateY(-5px);opacity:0;${arrive}}55%{transform:translateY(.8px);opacity:1}78%{transform:translateY(-.4px)}100%{transform:translateY(0)}`,
  },
  rise: {
    k: 1, ease: ease.soft,
    frames: `0%{transform:translateY(5px);opacity:0;${arrive}}55%{transform:translateY(-.8px);opacity:1}78%{transform:translateY(.4px)}100%{transform:translateY(0)}`,
  },
  'grow-y': {
    k: 1, ease: ease.soft, origin: '50% 100%',
    frames: `0%{transform:scaleY(0);${arrive}}55%{transform:scaleY(1.12)}76%{transform:scaleY(.96)}90%{transform:scaleY(1.02)}100%{transform:scaleY(1)}`,
  },
  'grow-x': {
    k: 1, ease: ease.soft, origin: '0% 50%',
    frames: `0%{transform:scaleX(0);${arrive}}55%{transform:scaleX(1.07)}76%{transform:scaleX(.98)}100%{transform:scaleX(1)}`,
  },
  squeeze: {
    k: 1, ease: ease.soft,
    frames: '0%,100%{transform:scaleY(1)}30%{transform:scaleY(.6)}58%{transform:scaleY(1.08)}80%{transform:scaleY(.98)}',
  },
  lift: {
    k: 1.2, ease: ease.soft, origin: '0% 100%',
    frames: '0%,100%{transform:translateY(0) rotate(0)}12%{transform:translateY(.3px) rotate(calc(var(--ani-deg,-10deg) * -.15))}42%{transform:translateY(-3px) rotate(var(--ani-deg,-10deg))}64%{transform:translateY(-2.4px) rotate(calc(var(--ani-deg,-10deg) * .8))}86%{transform:translateY(0) rotate(calc(var(--ani-deg,-10deg) * -.1))}',
  },
  write: {
    k: 1.3, ease: ease.soft, origin: '0% 100%',
    frames: `0%,100%{transform:translate(0,0) rotate(0)}18%{transform:translate(${amp('-1px')},0) rotate(${amp('-8deg')})}38%{transform:translate(${amp('1px')},0) rotate(${amp('5deg')})}58%{transform:translate(${amp('-1px')},0) rotate(${amp('-6deg')})}78%{transform:translate(${amp('.8px')},0) rotate(${amp('3deg')})}`,
  },
  search: {
    k: 1.4, ease: ease.soft,
    frames: `0%,100%{transform:translate(0,0)}22%{transform:translate(${amp('-1.5px')},${amp('-1px')})}46%{transform:translate(${amp('1px')},${amp('-1.5px')})}70%{transform:translate(${amp('1.5px')},${amp('1px')})}88%{transform:translate(${amp('-.3px')},${amp('.2px')})}`,
  },
  drive: {
    k: 1.2, ease: ease.soft, origin: '50% 100%',
    frames: `0%,100%{transform:translate(0,0) rotate(0)}14%{transform:translate(${amp('-1.2px')},0) rotate(${amp('-2.5deg')})}46%{transform:translate(${amp('3.5px')},0) rotate(${amp('2deg')})}60%{transform:translate(${amp('3px')},${amp('-.6px')}) rotate(${amp('-.8deg')})}78%{transform:translate(${amp('-.6px')},0) rotate(${amp('.6deg')})}90%{transform:translate(${amp('.15px')},0) rotate(0)}`,
  },
  flicker: {
    k: 1.3, ease: ease.soft, origin: '50% 100%',
    frames: '0%,100%{transform:scale(1,1) rotate(0)}20%{transform:scale(.93,1.1) rotate(-3deg)}42%{transform:scale(1.05,.93) rotate(2.5deg)}62%{transform:scale(.96,1.06) rotate(-2deg)}82%{transform:scale(1.02,.98) rotate(1deg)}',
  },
  twinkle: {
    k: 1.1, ease: ease.soft,
    frames: '0%,100%{transform:scale(1) rotate(0);opacity:1}30%{transform:scale(.35) rotate(40deg);opacity:.4}62%{transform:scale(1.18) rotate(-6deg);opacity:1}82%{transform:scale(.96) rotate(0)}',
  },
  tap: {
    k: 0.8, ease: ease.soft,
    frames: '0%,100%{transform:scale(1)}30%{transform:scale(.85)}62%{transform:scale(1.05)}82%{transform:scale(.99)}',
  },
  press: {
    k: 0.8, ease: ease.soft,
    frames: '0%,100%{transform:translateY(0)}30%{transform:translateY(1.5px)}62%{transform:translateY(-.4px)}82%{transform:translateY(.1px)}',
  },
  // The accent: a line that is not part of the artwork. It is invisible at rest and shoots
  // out while the icon plays: it grows from its near end, then its tail catches up with
  // its tip (see "Accents" in src/motion.mjs).
  shoot: {
    k: 0.75, ease: ease.out,
    frames: '0%{stroke-dasharray:0 2;stroke-dashoffset:0;opacity:0}8%{opacity:1}45%{stroke-dasharray:1 2;stroke-dashoffset:0}85%{opacity:1}100%{stroke-dasharray:0 2;stroke-dashoffset:-1;opacity:0}',
  },
};

export const PLAYING = ':is(.ani:not([data-ani-trigger]):hover,.ani[data-ani-trigger=hover]:hover,.ani.ani-playing,.ani[data-ani-trigger=loop],.ani-trigger:hover .ani:not([data-ani-trigger=click],[data-ani-trigger=none]),.ani-trigger:focus-visible .ani:not([data-ani-trigger=click],[data-ani-trigger=none]))';

export const CORE_CSS = `
.ani .ani-x{transform-box:var(--ani-tb,fill-box);transform-origin:var(--ani-o,var(--ani-o0,center))}
${PLAYING}{overflow:visible}
${PLAYING} .ani-fx{display:var(--ani-accents,inline)}
.ani[data-ani-trigger=loop] .ani-fx{display:none!important}
${PLAYING} .ani-x{animation:var(--ani-a) calc(var(--ani-duration,600ms) * var(--ani-k,1)) var(--ani-e,ease) calc(var(--ani-delay,0ms) + var(--ani-i,0) * var(--ani-stagger,70ms) + var(--ani-at,0) * var(--ani-duration,600ms)) var(--ani-iter,1) both}
.ani[data-ani-trigger=loop]{--ani-iter:infinite}
.ani.ani-resetting .ani-x{animation:none!important}
.ani{transition:scale .15s ease}
.ani:active:not([data-ani-trigger=none]){scale:.9}
.ani .ani-t{transform-box:var(--ani-tb,fill-box);transform-origin:var(--ani-o,center);transition:transform var(--ani-toggle,.38s) cubic-bezier(.65,0,.35,1),opacity calc(var(--ani-toggle,.38s) * .7) ease,fill .2s ease,stroke-dashoffset var(--ani-toggle,.38s) cubic-bezier(.65,0,.35,1)}
.ani .ani-show-on,.ani[data-state=on] .ani-show-off{opacity:0;transform:var(--ani-hide,scale(.5))}
.ani[data-state=on] .ani-show-on{opacity:1;transform:none}
.ani[data-state=on] .ani-morph{transform:var(--ani-on)}
.ani .ani-draw-on{stroke-dasharray:1;stroke-dashoffset:1}
.ani[data-state=on] .ani-draw-on{stroke-dashoffset:0;transition-delay:.08s}
.ani .ani-fill-on{fill:transparent}
.ani[data-state=on] .ani-fill-on{fill:currentColor}
@media (prefers-reduced-motion:reduce){.ani:not([data-ani-motion=always]) .ani-x{animation:none!important}.ani:not([data-ani-motion=always]) .ani-t{transition:none!important}}
`.trim();

export function presetCss(name) {
  const p = PRESETS[name];
  if (!p) throw new Error(`unknown preset ${name}`);
  const vars = [`--ani-a:ani-${name}`, `--ani-k:${p.k}`, `--ani-e:${p.ease}`];
  if (p.origin) vars.push(`--ani-o0:${p.origin}`);
  return `.ani-${name}{${vars.join(';')}}@keyframes ani-${name}{${p.frames}}${p.extra || ''}`;
}

export function fullCss() {
  return `${CORE_CSS}\n${Object.keys(PRESETS).map(presetCss).join('\n')}\n`;
}
