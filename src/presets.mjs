// Motion presets: one CSS @keyframes per preset. Every preset starts and ends at the
// icon's resting pose, so an interrupted or finished animation never leaves the icon
// in a different state. Per-part tuning comes from CSS custom properties:
//   --ani-o   transform-origin            --ani-tb  transform-box (fill-box | view-box)
//   --ani-dx  / --ani-dy  direction (-1..1) --ani-deg rotation for spins
//   --ani-s   scale for zoom               --ani-amp amplitude multiplier
//   --ani-i   stagger index                --ani-delay extra delay (ms)

const ease = {
  inOut: 'cubic-bezier(.65,0,.35,1)',
  out: 'cubic-bezier(.22,1,.36,1)',
  soft: 'cubic-bezier(.45,0,.55,1)',
};

export const PRESETS = {
  draw: {
    k: 1.1, ease: ease.inOut,
    frames: '0%{stroke-dasharray:1;stroke-dashoffset:1;opacity:0}6%{opacity:1}99%{stroke-dasharray:1;stroke-dashoffset:0}100%{stroke-dasharray:none;stroke-dashoffset:0}',
  },
  pop: {
    k: 0.9, ease: ease.soft,
    frames: '0%,100%{transform:scale(1)}35%{transform:scale(calc(1 - .18 * var(--ani-amp,1)))}70%{transform:scale(calc(1 + .1 * var(--ani-amp,1)))}',
  },
  appear: {
    k: 0.8, ease: ease.out,
    frames: '0%{transform:scale(0);opacity:0}60%{transform:scale(1.18);opacity:1}100%{transform:scale(1)}',
  },
  beat: {
    k: 1.3, ease: ease.soft,
    frames: '0%,65%,100%{transform:scale(1)}15%{transform:scale(1.2)}30%{transform:scale(.95)}45%{transform:scale(1.12)}',
  },
  zoom: {
    k: 0.9, ease: ease.soft,
    frames: '0%,100%{transform:scale(1)}45%{transform:scale(var(--ani-s,1.18))}',
  },
  wiggle: {
    k: 1, ease: ease.soft,
    frames: '0%,100%{transform:rotate(0)}20%{transform:rotate(calc(-12deg * var(--ani-amp,1)))}40%{transform:rotate(calc(10deg * var(--ani-amp,1)))}60%{transform:rotate(calc(-6deg * var(--ani-amp,1)))}80%{transform:rotate(calc(3deg * var(--ani-amp,1)))}',
  },
  ring: {
    k: 1.3, ease: ease.soft, origin: '50% 0%',
    frames: '0%,100%{transform:rotate(0)}12%{transform:rotate(16deg)}28%{transform:rotate(-14deg)}44%{transform:rotate(10deg)}60%{transform:rotate(-6deg)}76%{transform:rotate(3deg)}',
  },
  swing: {
    k: 1.2, ease: ease.soft, origin: '50% 0%',
    frames: '0%,100%{transform:rotate(0)}20%{transform:rotate(calc(12deg * var(--ani-amp,1)))}45%{transform:rotate(calc(-9deg * var(--ani-amp,1)))}70%{transform:rotate(calc(5deg * var(--ani-amp,1)))}88%{transform:rotate(calc(-2deg * var(--ani-amp,1)))}',
  },
  sway: {
    k: 1.4, ease: ease.soft, origin: '50% 100%',
    frames: '0%,100%{transform:rotate(0)}25%{transform:rotate(calc(-8deg * var(--ani-amp,1)))}55%{transform:rotate(calc(6deg * var(--ani-amp,1)))}80%{transform:rotate(calc(-3deg * var(--ani-amp,1)))}',
  },
  spin: {
    k: 1.3, ease: ease.inOut,
    frames: '0%{transform:rotate(0)}100%{transform:rotate(var(--ani-deg,360deg))}',
  },
  'spin-pop': {
    k: 1, ease: ease.inOut,
    frames: '0%{transform:rotate(0) scale(1)}50%{transform:rotate(calc(var(--ani-deg,90deg) / 2)) scale(.8)}100%{transform:rotate(var(--ani-deg,90deg)) scale(1)}',
  },
  roll: {
    k: 1.2, ease: ease.inOut,
    frames: '0%{transform:translateY(0) rotate(0)}40%{transform:translateY(-3px) rotate(180deg)}100%{transform:translateY(0) rotate(360deg)}',
  },
  flip: {
    k: 1.1, ease: ease.inOut,
    frames: '0%,100%{transform:scaleX(1)}50%{transform:scaleX(-1)}',
  },
  'flip-y': {
    k: 1.1, ease: ease.inOut,
    frames: '0%,100%{transform:scaleY(1)}50%{transform:scaleY(-1)}',
  },
  nudge: {
    k: 0.9, ease: ease.soft,
    frames: '0%,100%{transform:translate(0,0)}40%{transform:translate(calc(var(--ani-dx,0) * 3px * var(--ani-amp,1)),calc(var(--ani-dy,0) * 3px * var(--ani-amp,1)))}70%{transform:translate(calc(var(--ani-dx,0) * -.6px),calc(var(--ani-dy,0) * -.6px))}',
  },
  through: {
    k: 1, ease: ease.inOut,
    frames: '0%,100%{transform:translate(0,0);opacity:1}45%{transform:translate(calc(var(--ani-dx,1) * 9px),calc(var(--ani-dy,0) * 9px));opacity:0}46%{transform:translate(calc(var(--ani-dx,1) * -9px),calc(var(--ani-dy,0) * -9px));opacity:0}',
  },
  slide: {
    k: 0.9, ease: ease.out,
    frames: '0%{transform:translate(calc(var(--ani-dx,0) * -1 * var(--ani-dist,6px)),calc(var(--ani-dy,0) * -1 * var(--ani-dist,6px)));opacity:var(--ani-fade,1)}100%{transform:translate(0,0);opacity:1}',
  },
  burst: {
    k: 0.9, ease: ease.soft,
    frames: '0%,100%{transform:translate(0,0)}45%{transform:translate(calc(var(--ani-dx,0) * 2px * var(--ani-amp,1)),calc(var(--ani-dy,0) * 2px * var(--ani-amp,1)))}',
  },
  shake: {
    k: 0.8, ease: 'linear',
    frames: '0%,100%{transform:translateX(0)}15%,55%{transform:translateX(calc(-1.5px * var(--ani-amp,1)))}35%,75%{transform:translateX(calc(1.5px * var(--ani-amp,1)))}90%{transform:translateX(-.5px)}',
  },
  bounce: {
    k: 1, ease: ease.soft,
    frames: '0%,55%,100%{transform:translateY(0)}30%{transform:translateY(calc(-4px * var(--ani-amp,1)))}75%{transform:translateY(calc(-1.5px * var(--ani-amp,1)))}',
  },
  jelly: {
    k: 1.1, ease: ease.soft, origin: '50% 100%',
    frames: '0%,100%{transform:scale(1,1)}25%{transform:scale(1.15,.85)}50%{transform:scale(.9,1.1)}75%{transform:scale(1.05,.95)}',
  },
  float: {
    k: 1.6, ease: ease.soft,
    frames: '0%,100%{transform:translateY(0)}50%{transform:translateY(calc(-2.5px * var(--ani-amp,1)))}',
  },
  drift: {
    k: 1.6, ease: ease.soft,
    frames: '0%,100%{transform:translateX(0)}35%{transform:translateX(calc(2px * var(--ani-amp,1)))}70%{transform:translateX(calc(-1.5px * var(--ani-amp,1)))}',
  },
  blink: {
    k: 0.9, ease: ease.soft,
    frames: '0%,45%,100%{transform:scaleY(1)}20%{transform:scaleY(.1)}',
  },
  flash: {
    k: 1, ease: 'linear',
    frames: '0%,40%,100%{opacity:1}20%,60%{opacity:.2}',
  },
  fade: {
    k: 0.8, ease: ease.out,
    frames: '0%{opacity:0}100%{opacity:1}',
  },
  fall: {
    k: 0.9, ease: ease.out,
    frames: '0%{transform:translateY(-5px);opacity:0}60%{opacity:1}100%{transform:translateY(0)}',
  },
  rise: {
    k: 0.9, ease: ease.out,
    frames: '0%{transform:translateY(5px);opacity:0}60%{opacity:1}100%{transform:translateY(0)}',
  },
  'grow-y': {
    k: 0.9, ease: ease.out, origin: '50% 100%',
    frames: '0%{transform:scaleY(0)}70%{transform:scaleY(1.1)}100%{transform:scaleY(1)}',
  },
  'grow-x': {
    k: 0.9, ease: ease.out, origin: '0% 50%',
    frames: '0%{transform:scaleX(0)}70%{transform:scaleX(1.06)}100%{transform:scaleX(1)}',
  },
  squeeze: {
    k: 0.9, ease: ease.soft,
    frames: '0%,100%{transform:scaleY(1)}40%{transform:scaleY(.65)}',
  },
  lift: {
    k: 1.1, ease: ease.soft, origin: '0% 100%',
    frames: '0%,100%{transform:translateY(0) rotate(0)}40%{transform:translateY(-3px) rotate(var(--ani-deg,-10deg))}70%{transform:translateY(-1px) rotate(0)}',
  },
  write: {
    k: 1.3, ease: ease.soft, origin: '0% 100%',
    frames: '0%,100%{transform:translate(0,0) rotate(0)}20%{transform:translate(-1px,0) rotate(-8deg)}40%{transform:translate(1px,0) rotate(4deg)}60%{transform:translate(-1px,0) rotate(-6deg)}80%{transform:translate(1px,0) rotate(2deg)}',
  },
  search: {
    k: 1.4, ease: ease.soft,
    frames: '0%,100%{transform:translate(0,0)}25%{transform:translate(-1.5px,-1px)}50%{transform:translate(1px,-1.5px)}75%{transform:translate(1.5px,1px)}',
  },
  drive: {
    k: 1.1, ease: ease.soft,
    frames: '0%,100%{transform:translate(0,0)}20%{transform:translate(-1px,0)}50%{transform:translate(3px,-.5px)}75%{transform:translate(-.5px,0)}',
  },
  flicker: {
    k: 1.2, ease: ease.soft, origin: '50% 100%',
    frames: '0%,100%{transform:scale(1,1)}25%{transform:scale(.94,1.08)}50%{transform:scale(1.04,.94)}75%{transform:scale(.97,1.05)}',
  },
  twinkle: {
    k: 1, ease: ease.soft,
    frames: '0%,100%{transform:scale(1) rotate(0)}40%{transform:scale(.4) rotate(30deg);opacity:.5}70%{transform:scale(1.15) rotate(0);opacity:1}',
  },
  tap: {
    k: 0.7, ease: ease.soft,
    frames: '0%,100%{transform:scale(1)}40%{transform:scale(.85)}',
  },
  press: {
    k: 0.7, ease: ease.soft,
    frames: '0%,100%{transform:translateY(0)}40%{transform:translateY(1.5px)}',
  },
};

export const PLAYING = ':is(.ani:not([data-ani-trigger]):hover,.ani[data-ani-trigger=hover]:hover,.ani.ani-playing,.ani[data-ani-trigger=loop],.ani-trigger:hover .ani:not([data-ani-trigger=click],[data-ani-trigger=none]),.ani-trigger:focus-visible .ani:not([data-ani-trigger=click],[data-ani-trigger=none]))';

export const CORE_CSS = `
.ani .ani-x{transform-box:var(--ani-tb,fill-box);transform-origin:var(--ani-o,var(--ani-o0,center))}
${PLAYING}{overflow:visible}
${PLAYING} .ani-x{animation:var(--ani-a) calc(var(--ani-duration,600ms) * var(--ani-k,1)) var(--ani-e,ease) calc(var(--ani-delay,0ms) + var(--ani-i,0) * var(--ani-stagger,70ms)) var(--ani-iter,1) both}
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
  return `.ani-${name}{${vars.join(';')}}@keyframes ani-${name}{${p.frames}}`;
}

export function fullCss() {
  return `${CORE_CSS}\n${Object.keys(PRESETS).map(presetCss).join('\n')}\n`;
}
