<div align="center">

# Animated SVG Icons

**2,306 free animated SVG icons for React and the web, with hover, click and toggle micro-animations.**<br>
Pure SVG + CSS. No animation library. About 1 kB per icon.

[**Browse all icons →**](https://shivarajbadu.github.io/animated-svg-icons/)

[![npm version](https://img.shields.io/npm/v/animated-svg-icons?color=ff4d2e)](https://www.npmjs.com/package/animated-svg-icons)
[![npm downloads](https://img.shields.io/npm/dm/animated-svg-icons)](https://www.npmjs.com/package/animated-svg-icons)
[![MIT license](https://img.shields.io/badge/license-MIT-black)](LICENSE)
[![2,306 icons](https://img.shields.io/badge/icons-2%2C306-ff4d2e)](https://shivarajbadu.github.io/animated-svg-icons/)
[![zero dependencies](https://img.shields.io/badge/dependencies-0-black)](package.json)
[![verified in Chromium](https://github.com/ShivaRajBadu/animated-svg-icons/actions/workflows/verify.yml/badge.svg)](https://github.com/ShivaRajBadu/animated-svg-icons/actions/workflows/verify.yml)

<img src="assets/preview.gif" alt="Animated icons: a bell rings, a menu turns into a close button, a trash lid lifts, Wi-Fi waves fill in, a heart fills, clock hands sweep and chart bars grow" width="760">

</div>

## Why this icon set

- **One of the largest free, MIT-licensed animated icon sets.** It has 2,199 outline icons, 89 brand logos and 18 two-state toggles, and every icon has its own animation.
- **Animations that fit the icon.** Bells ring, trash lids lift, locks click open, clock hands sweep, Wi-Fi waves fill in, chart bars grow, paper planes fly off and come back, and arrows nudge the way they point.
- **Toggle icons** switch between two states: menu ↔ close, play ↔ pause, light ↔ dark, copy ↔ copied, like, save, mute and more.
- **Tiny and fast.** It is plain SVG with CSS keyframes, with no Lottie, no Motion/Framer and no runtime. A standalone icon is about 1 kB gzipped and the shared runtime is about 4.7 kB. Only `transform`, `opacity` and `stroke-dashoffset` are animated, so there is no layout work.
- **Works everywhere.** React, plain JavaScript, a no-build web component, or SVG pasted straight into HTML, Webflow or WordPress.
- **Looks like a normal icon at rest.** Every icon renders pixel-identically to its static artwork until it animates, and always returns to that pose afterwards.
- **Accessible.** Icons are `aria-hidden` by default. Inside an `ani-trigger` button or link they also play on keyboard focus, and they respect `prefers-reduced-motion`.
- **Free for commercial use** under the MIT license.

## Contents

[Install](#install) · [React](#react) · [Toggle icons](#toggle-icons) · [Brand icons](#brand-icons) · [Vanilla JS](#vanilla-js) · [Web component](#web-component-no-build-step) · [Plain SVG](#plain-svg) · [API](#api) · [Customise](#customise) · [How it works](#how-the-animations-are-made) · [FAQ](#faq) · [Development](#development) · [License](#license)

## Install

```bash
npm i animated-svg-icons
# or: pnpm add animated-svg-icons · yarn add animated-svg-icons · bun add animated-svg-icons
```

Zero runtime dependencies and TypeScript types included. Every icon is its own ES module, so bundlers ship only the icons you import (one React icon plus the shared runtime is about 13 kB minified, before gzip). React is an optional peer dependency.

| Import | What you get |
| --- | --- |
| `animated-svg-icons/react` | React components (`Bell`, `MenuToggle`, `BrandGithub` …) |
| `animated-svg-icons/react/icons/bell` | one React component as a default export |
| `animated-svg-icons` | icon data + vanilla renderer (`createElement`, `toSvg`, `createIcons`) |
| `animated-svg-icons/icons/bell` | one icon's data as a default export |
| `animated-svg-icons/element` | the `<animated-icon>` web component |
| `animated-svg-icons/all` | `{ icons }` map of every icon by name (large; for CDN or dynamic use) |
| `animated-svg-icons/css` | the shared stylesheet, if you'd rather link it than inject it |
| `animated-svg-icons/svg/bell.svg` | the standalone animated SVG file |
| `animated-svg-icons/manifest.json` | names, categories, tags, aliases and motion of every icon |

The package is ESM-only and works with Vite, Next.js, Remix, Astro, webpack 5, esbuild, Bun and Node 18+.

## React

```jsx
import { Bell, Trash, Loader } from 'animated-svg-icons/react';

export function Toolbar() {
  return (
    <>
      <Bell />                                {/* plays on hover, replays on click */}
      <Trash size={32} strokeWidth={1.5} />
      <Loader trigger="loop" />               {/* runs continuously */}
      <button className="ani-trigger">        {/* plays when the button is hovered */}
        <Bell /> Notifications
      </button>
    </>
  );
}
```

Components accept `size`, `color`, `strokeWidth`, `absoluteStrokeWidth`, `trigger`, `duration` and any SVG prop. The `ref` points to the `<svg>`, and `play(ref.current)` replays the animation from code. The components are marked `'use client'`, so they work in Next.js App Router server components as is.

In Next.js, add the package to `optimizePackageImports` so development builds only compile the icons you use:

```js
// next.config.js
export default { experimental: { optimizePackageImports: ['animated-svg-icons'] } };
```

## Toggle icons

Toggle icons switch between two states with a smooth morph. They are useful for nav menus, media players, theme switchers, like buttons and copy buttons.

| Icon | States | Icon | States |
| --- | --- | --- | --- |
| `menu-toggle` | menu ↔ close | `heart-toggle` | like (fills and beats) |
| `play-toggle` | play ↔ pause | `bookmark-toggle` | save |
| `plus-toggle` | plus ↔ close | `star-toggle` | favourite |
| `search-toggle` | search ↔ close | `thumbs-up-toggle` | upvote |
| `eye-toggle` | show ↔ hide password | `checkbox-toggle` | unchecked ↔ checked |
| `theme-toggle` | light ↔ dark mode | `switch-toggle` | off ↔ on switch |
| `volume-toggle` | sound ↔ mute | `mic-toggle` | mic on ↔ off |
| `copy-toggle` | copy ↔ copied | `bell-toggle` | notifications on ↔ off |
| `expand-toggle` | expand ↔ collapse | `lock-toggle` | locked ↔ unlocked |

```jsx
import { useState } from 'react';
import { MenuToggle, HeartToggle } from 'animated-svg-icons/react';

function Nav() {
  const [open, setOpen] = useState(false);
  return (
    <button aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      <MenuToggle on={open} />
    </button>
  );
}

<HeartToggle defaultOn={false} onToggle={(liked) => save(liked)} />  // uncontrolled
```

Outside React, clicking a toggle switches it and fires a bubbling `ani-toggle` event with `detail.on`. You can also set it yourself with `setState(svg, true)`.

## Brand icons

There are 89 animated brand logos, all named `brand-*`. They cover social, messaging, developer, design, AI and payment brands:

> X/Twitter · Facebook · Instagram · YouTube · TikTok · Threads · Bluesky · Reddit · Pinterest · Discord · WhatsApp · Telegram · GitHub · GitLab · Figma · Notion · Vercel · React · Next.js · Vue · Svelte · Tailwind · TypeScript · Python · Docker · Stripe · PayPal · Shopify · Spotify · Google · Apple · Chrome · Anthropic · Claude and more.

```jsx
import { BrandGithub, BrandX, BrandYoutube } from 'animated-svg-icons/react';

<BrandGithub color="#181717" />
```

## Vanilla JS

```js
import { createElement, toSvg, Bell, MenuToggle } from 'animated-svg-icons';

document.body.append(createElement(Bell, { size: 32 }));
document.body.append(createElement(MenuToggle, { state: 'off' }));

const markup = toSvg(Bell, { standalone: true }); // SVG string with its CSS embedded
```

To replace placeholders on a page:

```html
<i data-animated-icon="bell"></i>
<i data-animated-icon="refresh-cw" data-trigger="loop"></i>

<script type="module">
  import { createIcons } from 'animated-svg-icons';
  import { icons } from 'animated-svg-icons/all';
  createIcons({ icons });
</script>
```

## Web component (no build step)

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/animated-svg-icons@1/dist/element.js"></script>

<animated-icon name="bell"></animated-icon>
<animated-icon name="loader" trigger="loop" size="32" stroke-width="1.5"></animated-icon>
<animated-icon name="menu-toggle" state="off"></animated-icon>
```

On a toggle, the element's `state` attribute follows clicks. You can also call `el.play()` and `el.toggle()`.

With a bundler, `import 'animated-svg-icons/element';` registers the same element. It loads every icon so any `name` works; for a small bundle, prefer the React or vanilla imports.

## Plain SVG

Every file in [`icons/`](icons) is a standalone SVG with its animation embedded in a `<style>` tag. Paste it inline into HTML, Webflow, Framer or WordPress and it animates on hover. Toggle SVGs switch on click through a one-line `onclick` attribute, so you don't need a script file.

Keep the SVG inline. An SVG inside an `<img>` tag can't respond to the mouse.

## API

| Prop / option | Values | Default |
| --- | --- | --- |
| `size` | number or CSS length | `24` |
| `color` | any CSS colour (outline icons: stroke, brand logos: fill) | `currentColor` |
| `strokeWidth` | number | `2` |
| `absoluteStrokeWidth` | keep the stroke width constant when scaling | `false` |
| `trigger` | `hover` (also replays on click) · `click` · `loop` · `none` | `hover` |
| `duration` | ms number or CSS time, the base duration | `600ms` |
| `on` / `defaultOn` / `onToggle` | toggle icons (React) | |
| `state` | toggle icons: `'on'` / `'off'` (vanilla, web component) | `off` |

Runtime helpers: `play(svg)`, `stop(svg)`, `setState(svg, on)`, `getState(svg)`, `toSvg(icon, opts)`, `createElement(icon, opts)`, `createIcons({ icons })`.

## Customise

Everything is CSS custom properties and classes:

```css
.ani { --ani-duration: 800ms; }   /* base animation duration */
.ani { --ani-stagger: 40ms; }     /* gap between sequenced strokes */
.ani { --ani-toggle: 250ms; }     /* toggle morph speed */
```

```html
<a class="ani-trigger" href="/inbox"><svg class="ani …">…</svg> Inbox</a>  <!-- play on parent hover -->
<svg class="ani" data-ani-trigger="none">…</svg>                         <!-- static -->
<svg class="ani" data-ani-motion="always">…</svg>                        <!-- ignore reduced motion -->
```

## How the animations are made

Each icon's animation was chosen automatically by analysing the icon's own SVG geometry ([`src/motion.mjs`](src/motion.mjs)). The analysis has three steps:

1. **Badges.** Derived icons such as `file-plus` or `bell-off` are compared with their base icon, element by element, to find the small badge that was added. The base keeps its own motion and the badge gets one that fits its meaning: a plus spins, a check draws itself, a heart beats, an "off" slash draws across.
2. **Name semantics.** About 150 rules map names to motions, then pick parts of the icon by geometry:
   - lids are the top band of the icon,
   - clock hands are the strokes that meet at the face's centre,
   - chart bars are the vertical strokes that aren't axes,
   - signal waves light up from the smallest arc outwards,
   - slider knobs slide along their tracks.
3. **Structure and category fallbacks.** Icons with a frame (a file, a square, a circle) animate their inner content. Everything else gets a motion suited to its category, so no icon is left static.

All motion comes from 39 keyframe presets ([`src/presets.mjs`](src/presets.mjs)), tuned per element with CSS variables (pivot, direction, amplitude, stagger). New artwork picks up motions from the same rules automatically.

## Verified in a real browser

`npm test` renders every icon in headless Chromium and checks that:

- each outline and brand icon at rest is **pixel-identical** to its static artwork,
- each one **returns exactly to rest** after its animation (checked numerically on transform, opacity and dash offset),
- each one **visibly moves** partway through its animation,
- each toggle **switches on and back** cleanly, and click fires `ani-toggle`,
- the string renderer, the DOM renderer, the web component and React SSR all produce the same markup.

## FAQ

**Are these icons free for commercial use?**<br>
Yes. The library is MIT licensed, and the icon artwork comes under permissive open-source licenses (see [licenses/](licenses/ARTWORK.txt)). Brand logos are trademarks of their owners, so follow each brand's guidelines.

**Do I need Lottie, Framer Motion or GSAP?**<br>
No. The animations are CSS keyframes inside the SVG, and the optional JavaScript only adds click replay and toggling.

**Does it work with Next.js, Vite, Astro, Vue or Svelte?**<br>
Yes. Use the React components in React frameworks. Anywhere else, use the `<animated-icon>` web component, the vanilla `createElement`, or pasted SVG.

**Can I use them in Figma or PowerPoint?**<br>
The SVGs import as static icons. Animation needs a browser.

**How do I change the speed?**<br>
Set `--ani-duration` in CSS or pass `duration={900}`.

## Development

```bash
npm install
npm run build            # icons/, dist/ and the demo site in _site/
npm test                 # React SSR + headless Chromium checks (npx playwright install chromium-headless-shell)
npm run test:package     # pack the tarball, install it in a fresh project, check imports, types and tree-shaking
npm run filmstrip -- out.png bell trash lock   # frame-by-frame PNG of chosen icons
node tests/preview.mjs   # regenerate assets/preview.gif (needs ffmpeg)
npm run sync:brands      # refresh brand logos
npm run sync -- <git-url> <tag>   # refresh the outline artwork snapshot
```

Contributions are welcome. To change how an icon moves, edit or add a rule in `src/motion.mjs`, run `npm run build && npm test`, and check the result with `npm run filmstrip`.

## License

[MIT](LICENSE) for the animations, tooling, runtime and site. The outline icon artwork and the brand logos are redistributed under their own permissive licenses, reproduced in [licenses/ARTWORK.txt](licenses/ARTWORK.txt).
