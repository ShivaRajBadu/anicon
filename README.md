<div align="center">

# Anicon

**7,007 free animated SVG icons for React and the web, with hover, click and toggle micro-animations.**<br>
Pure SVG + CSS. No animation library. About 1 kB per icon.

[**Browse all icons →**](https://shivarajbadu.github.io/anicon/)

[![npm version](https://img.shields.io/npm/v/anicon?color=ff4d2e)](https://www.npmjs.com/package/anicon)
[![npm downloads](https://img.shields.io/npm/dm/anicon)](https://www.npmjs.com/package/anicon)
[![MIT license](https://img.shields.io/badge/license-MIT-black)](LICENSE)
[![7,007 icons](https://img.shields.io/badge/icons-7%2C007-ff4d2e)](https://shivarajbadu.github.io/anicon/)
[![zero dependencies](https://img.shields.io/badge/dependencies-0-black)](package.json)
[![verified in Chromium](https://github.com/ShivaRajBadu/anicon/actions/workflows/verify.yml/badge.svg)](https://github.com/ShivaRajBadu/anicon/actions/workflows/verify.yml)

<br>

<a href="https://www.producthunt.com/posts/anicon-2?utm_source=badge-featured&amp;utm_medium=badge&amp;utm_souce=badge-anicon-2"><img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1393577&amp;theme=light" alt="Anicon - Animated SVG icons for React, with no animation library | Product Hunt" width="250" height="54"></a>

<img src="assets/preview.gif" alt="Animated icons: a bell rings, a menu turns into a close button, a trash lid lifts, Wi-Fi waves fill in, a heart fills, clock hands sweep and chart bars grow" width="760">

</div>

## Why this icon set

- **One of the largest free, MIT-licensed animated icon sets.** It has 6,900 outline icons, 89 brand logos and 18 two-state toggles, and every icon has its own animation.
- **Animations that fit the icon.** Bells ring, trash lids lift, locks click open, clock hands sweep, Wi-Fi waves fill in, chart bars grow, paper planes fly off and come back, and arrows nudge the way they point.
- **Toggle icons** switch between two states: menu ↔ close, play ↔ pause, light ↔ dark, copy ↔ copied, like, save, mute and more.
- **Optional click sounds.** Add `sound` and a clicked icon sounds like what it shows: a bell dings, a camera clicks its shutter, a coin chimes, a pen scribbles. There are 35 sounds, all synthesised in the browser, so there are no audio files, and one call mutes them all. Off by default.
- **Tiny and fast.** It is plain SVG with CSS keyframes, with no Lottie, no Motion/Framer and no runtime. A standalone icon is about 1 kB gzipped and the shared runtime is about 7 kB. Only `transform`, `opacity` and `stroke-dashoffset` are animated, so there is no layout work.
- **Works everywhere.** React, plain JavaScript, a no-build web component, or SVG pasted straight into HTML, Webflow or WordPress.
- **Looks like a normal icon at rest.** Every icon renders pixel-identically to its static artwork until it animates, and always returns to that pose afterwards.
- **Accessible.** Icons are `aria-hidden` by default. Inside an `ani-trigger` button or link they also play on keyboard focus, and they respect `prefers-reduced-motion`.
- **Free for commercial use** under the MIT license.

## Contents

[Install](#install) · [React](#react) · [Toggle icons](#toggle-icons) · [Brand icons](#brand-icons) · [Vanilla JS](#vanilla-js) · [Web component](#web-component-no-build-step) · [Plain SVG](#plain-svg) · [shadcn CLI](#shadcn-cli) · [Figma](#figma) · [Click sounds](#click-sounds) · [API](#api) · [Customise](#customise) · [How it works](#how-the-animations-are-made) · [FAQ](#faq) · [Development](#development) · [License](#license)

## Install

```bash
npm i anicon
# or: pnpm add anicon · yarn add anicon · bun add anicon
```

Zero runtime dependencies and TypeScript types included. Every icon is its own ES module, so bundlers ship only the icons you import (one React icon plus the shared runtime is about 22 kB minified, 5 kB gzipped). React is an optional peer dependency.

| Import | What you get |
| --- | --- |
| `anicon/react` | React components (`Bell`, `MenuToggle`, `BrandGithub` …) |
| `anicon/react/icons/bell` | one React component as a default export |
| `anicon` | icon data + vanilla renderer (`createElement`, `toSvg`, `createIcons`) |
| `anicon/icons/bell` | one icon's data as a default export |
| `anicon/element` | the `<ani-icon>` web component |
| `anicon/all` | `{ icons }` map of every icon by name (about 500 kB gzipped; for CDN or dynamic use) |
| `anicon/css` | the shared stylesheet, if you'd rather link it than inject it |
| `anicon/svg/bell.svg` | the standalone animated SVG file |
| `anicon/manifest.json` | names, categories, tags, aliases and motion of every icon |

The package is ESM-only and works with Vite, Next.js, Remix, Astro, webpack 5, esbuild, Bun and Node 18+.

## React

```jsx
import { Bell, Trash, Loader } from 'anicon/react';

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
export default { experimental: { optimizePackageImports: ['anicon'] } };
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
import { MenuToggle, HeartToggle } from 'anicon/react';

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
import { BrandGithub, BrandX, BrandYoutube } from 'anicon/react';

<BrandGithub color="#181717" />
```

## Vanilla JS

```js
import { createElement, toSvg, Bell, MenuToggle } from 'anicon';

document.body.append(createElement(Bell, { size: 32 }));
document.body.append(createElement(MenuToggle, { state: 'off' }));

const markup = toSvg(Bell, { standalone: true }); // SVG string with its CSS embedded
```

To replace placeholders on a page:

```html
<i data-anicon="bell"></i>
<i data-anicon="refresh-cw" data-trigger="loop"></i>

<script type="module">
  import { createIcons } from 'anicon';
  import { icons } from 'anicon/all';
  createIcons({ icons });
</script>
```

## Web component (no build step)

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/anicon@1/dist/element.js"></script>

<ani-icon name="bell"></ani-icon>
<ani-icon name="loader" trigger="loop" size="32" stroke-width="1.5"></ani-icon>
<ani-icon name="menu-toggle" state="off"></ani-icon>
```

On a toggle, the element's `state` attribute follows clicks. You can also call `el.play()` and `el.toggle()`.

With a bundler, `import 'anicon/element';` registers the same element. It loads every icon (about 500 kB gzipped) so any `name` works; for a small bundle, prefer the React or vanilla imports.

## Plain SVG

Every file in [`icons/`](icons) is a standalone SVG with its animation embedded in a `<style>` tag. Paste it inline into HTML, Webflow, Framer or WordPress and it animates on hover. Toggle SVGs switch on click through a one-line `onclick` attribute, so you don't need a script file.

Keep the SVG inline. An SVG inside an `<img>` tag can't respond to the mouse.

## shadcn CLI

Every icon is also in a [shadcn registry](https://ui.shadcn.com/docs/registry) on the demo site. The shadcn CLI copies an icon into your project as a React file that is yours to edit. It installs no package, because the motion is CSS.

```bash
npx shadcn@latest add https://shivarajbadu.github.io/anicon/r/bell.json
```

This writes `components/anicon/bell.tsx`. The first icon also brings `components/anicon/anicon.tsx`, the small base that every icon shares.

```jsx
import { Bell } from '@/components/anicon/bell';

<Bell />
<Bell trigger="loop" size={32} />
```

To add icons by name, list the registry in your `components.json` once:

```json
{ "registries": { "@anicon": "https://shivarajbadu.github.io/anicon/r/{name}.json" } }
```

```bash
npx shadcn@latest add @anicon/bell @anicon/menu-toggle
```

The files take `size`, `strokeWidth`, `absoluteStrokeWidth`, `trigger`, `duration` and any SVG prop. Toggles take `on`, `defaultOn` and `onToggle`. The base exports `play(ref.current)`. They work with React 18 and 19. Click sounds are in the npm package only.

## Figma

The [`figma/`](figma) folder holds a Figma plugin. It searches every icon, plays its motion when you hover it, and inserts it as a clean, editable vector. It can also build the whole set as a component library.

Figma shows an icon at rest. The motion is in code. Layers and components carry the icon's name, so a developer finds the same icon in this package.

The plugin is not in the Figma Community yet. [figma/README.md](figma/README.md) explains how to load it from this repo and how to publish it.

## Click sounds

Any icon can make a sound when it is clicked. Sound is off by default, so nothing changes until you add `sound`:

```jsx
import { Bell, Camera, Send, MenuToggle } from 'anicon/react';

<Bell sound />          {/* dings when clicked */}
<Camera sound />        {/* clicks its shutter */}
<Send sound />          {/* whooshes */}
<MenuToggle sound />    {/* goes up when it opens, down when it closes */}
<Bell sound="coin" />   {/* or pick a sound yourself */}
```

```js
createElement(Bell, { sound: true });   // vanilla
createIcons({ icons, sound: true });    // every placeholder, or one: <i data-anicon="bell" data-sound></i>
```

```html
<ani-icon name="bell" sound></ani-icon>
```

Each icon sounds like what it shows. A word in its name decides:

| Sound | Plays for |
| --- | --- |
| `ding` · `ring` | bells · phones and alarms |
| `shutter` | cameras and photos |
| `coin` | coins, currencies, cash and wallets |
| `paper` · `scribble` | files, books and mail · pens, pencils and brushes |
| `message` | messages and chat bubbles |
| `lock` · `unlock` | locks and keys · open locks |
| `success` · `alert` | checks · warnings |
| `beat` · `sparkle` · `zap` · `drop` | hearts · stars and sparkles · bolts and plugs · water |
| `ticktock` · `ratchet` · `click` | clocks · cogs and tools · mice, switches and lamps |
| `horn` · `boing` · `pluck` · `clink` · `knock` | vehicles · balls · music · glasses and bottles · hammers and doors |
| `beep` · `blip` · `chirp` · `trash` · `swoop` | scanners · bots and chips · birds · trash cans · downloads |
| `down` | icons that show something switched off, such as `bell-off` |

An icon with no sound of its own takes the one that fits its motion:

| Sound | Plays for |
| --- | --- |
| `tick` | arrows, charts, text and other small, precise moves |
| `whoosh` | icons that spin, flip, fly, drive or slide |
| `rattle` | icons that shake or wiggle |
| `wobble` | icons that sway, swing or squash |
| `pop` | everything else |
| `up` / `down` | toggle icons, when they switch on / off |

The sounds are synthesised in the browser with the Web Audio API, so there are no audio files to download. They play on click only, never on hover.

The sounds are a separate file of about 3 kB (minified and gzipped) that the browser fetches the first time an icon is rendered with `sound`. A page that never uses sound never loads it. If you only call `playSound()` yourself, call `loadSounds()` first so the first sound plays on time.

### Mute

`setMuted(true)` silences every icon at once. The choice is saved in `localStorage` (key `anicon-muted`), so a visitor who mutes stays muted on the next visit.

```jsx
import { useEffect, useState } from 'react';
import { VolumeToggle, isMuted, setMuted } from 'anicon/react';

function MuteButton() {
  const [muted, setMutedState] = useState(false);
  useEffect(() => setMutedState(isMuted()), []);
  return (
    <button aria-label="Mute sounds" aria-pressed={muted} onClick={() => setMutedState(setMuted(!muted))}>
      <VolumeToggle on={muted} />
    </button>
  );
}
```

Each change also fires an `ani-mute` event on `document` with `detail.muted`. To play a sound from your own code, for example when a whole button is clicked rather than the icon inside it, call `playSound('pop')` or `playSound(svg)`.

Sound needs JavaScript: SVG and CSS have no way to play audio, so the standalone files in `icons/` stay silent.

## API

| Prop / option | Values | Default |
| --- | --- | --- |
| `size` | number or CSS length | `24` |
| `color` | any CSS colour (outline icons: stroke, brand logos: fill) | `currentColor` |
| `strokeWidth` | number | `2` |
| `absoluteStrokeWidth` | keep the stroke width constant when scaling | `false` |
| `trigger` | `hover` (also replays on click) · `click` · `loop` · `none` | `hover` |
| `duration` | ms number or CSS time, the base duration | `600ms` |
| `sound` | `true` for the icon's own click sound, or a sound name | off |
| `on` / `defaultOn` / `onToggle` | toggle icons (React) | |
| `state` | toggle icons: `'on'` / `'off'` (vanilla, web component) | `off` |

Runtime helpers: `play(svg)`, `stop(svg)`, `setState(svg, on)`, `getState(svg)`, `playSound(nameOrSvg)`, `loadSounds()`, `setMuted(muted)`, `isMuted()`, `toSvg(icon, opts)`, `createElement(icon, opts)`, `createIcons({ icons })`.

## Customise

Everything is CSS custom properties and classes:

```css
.ani { --ani-duration: 800ms; }   /* base animation duration */
.ani { --ani-stagger: 40ms; }     /* gap between sequenced strokes */
.ani { --ani-toggle: 250ms; }     /* toggle morph speed */
.ani { --ani-accents: none; }     /* no sparks or speed lines; they reach a few pixels past the icon */
```

```html
<a class="ani-trigger" href="/inbox"><svg class="ani …">…</svg> Inbox</a>  <!-- play on parent hover -->
<svg class="ani" data-ani-trigger="none">…</svg>                         <!-- static -->
<svg class="ani" data-ani-motion="always">…</svg>                        <!-- ignore reduced motion -->
```

## How the animations are made

Each icon's animation was chosen automatically by analysing the icon's own SVG geometry ([`src/motion.mjs`](src/motion.mjs)). The analysis has three steps:

1. **Badges.** Derived icons such as `file-plus` or `bell-off` are compared with their base icon, element by element, to find the small badge that was added. The base keeps its own motion and the badge gets one that fits its meaning: a plus spins, a check draws itself, a heart beats, an "off" slash draws across. A base whose outline was cut to make room for the badge still moves as one piece, and the two keep out of each other's way: a part that has no room moves less.
2. **Name semantics.** About 150 rules map names to motions, then pick parts of the icon by geometry:
   - lids are the top band of the icon,
   - clock hands are the strokes that meet at the face's centre,
   - chart bars are the vertical strokes that aren't axes,
   - signal waves light up from the smallest arc outwards,
   - slider knobs slide along their tracks.
3. **Structure and category fallbacks.** Icons with a frame (a file, a square, a circle) animate their inner content. Everything else gets a motion suited to its category, so no icon is left static.

The motions are drawn the way an animator would draw them:

- A move starts with a small move the other way: a cog winds up before it spins, an arrow pulls back before it shoots. It goes a little too far and settles.
- Soft things squash when they land and stretch when they leap.
- When an icon moves as one piece, its loose parts follow a moment behind the body, like the leaf of an apple. Strokes that touch stay together.
- A few icons carry an accent that is drawn only during a hover or click play, never in a loop: a heart throws sparks, a truck leaves speed lines, a map pin lands with a thud.

All motion comes from 40 keyframe presets ([`src/presets.mjs`](src/presets.mjs)), tuned per element with CSS variables (pivot, direction, amplitude, stagger). New artwork picks up motions from the same rules automatically.

## Verified in a real browser

`npm test` renders every icon in headless Chromium and checks that:

- each outline and brand icon at rest is **pixel-identical** to its static artwork,
- each one **returns exactly to rest** after its animation (checked numerically on transform, opacity and dash offset),
- each one **visibly moves** partway through its animation,
- the keyframes are **read by the build the way the browser plays them** (the build uses them to keep a base and its badge apart),
- accent lines are **seen only while an icon plays**, never at rest or afterwards,
- each toggle **switches on and back** cleanly, and click fires `ani-toggle`,
- click sounds are **rendered and measured**: every one of the 35 is short and clean, they are fetched only when an icon asks for sound, silent unless an icon opts in, silent when muted, and toggles rise when switched on and fall when switched off,
- the string renderer, the DOM renderer, the web component and React SSR all produce the same markup,
- the demo page keeps only the rows in view in the document, and still lists, searches and filters every icon,
- the Figma plugin lists every icon, and each SVG it inserts is **pixel-identical** to the icon at rest,
- every file in the shadcn registry type-checks and renders the same SVG as the package's component, and with React in the page a spread of them plays on hover, on click and in a loop.

## FAQ

**Are these icons free for commercial use?**<br>
Yes. The library is MIT licensed, and the icon artwork comes under permissive open-source licenses (see [licenses/](licenses/ARTWORK.txt)). Brand logos are trademarks of their owners, so follow each brand's guidelines.

**Do I need Lottie, Framer Motion or GSAP?**<br>
No. The animations are CSS keyframes inside the SVG, and the optional JavaScript only adds click replay, toggling and click sounds.

**Can an SVG file play a sound on its own?**<br>
No. SVG and CSS cannot play audio, so sound always takes JavaScript. Use the React components, `createElement` or `<ani-icon>` with `sound`; the standalone SVG files animate but stay silent.

**Does it work with Next.js, Vite, Astro, Vue or Svelte?**<br>
Yes. Use the React components in React frameworks. Anywhere else, use the `<ani-icon>` web component, the vanilla `createElement`, or pasted SVG.

**Can I use them in Figma or PowerPoint?**<br>
The SVGs import as static icons. Animation needs a browser. For Figma there is a plugin in [`figma/`](figma).

**How do I change the speed?**<br>
Set `--ani-duration` in CSS or pass `duration={900}`.

**Is there an `llms.txt` for AI coding tools?**<br>
Yes. [llms.txt](https://shivarajbadu.github.io/anicon/llms.txt) is the short index, and [llms-full.txt](https://shivarajbadu.github.io/anicon/llms-full.txt) holds this README and the name of every icon. Both are written by the build, so they match the current version.

## Development

```bash
npm install
npm run build            # icons/, dist/, the Figma plugin panel, and the demo site in _site/ with the shadcn registry and llms.txt
npm test                 # React SSR + headless Chromium checks (npx playwright install chromium-headless-shell)
npm run test:figma       # only the Figma plugin checks
npm run test:registry    # only the shadcn registry checks
npm run test:registry-cli   # the registry through the real shadcn CLI, in a fresh project (needs the network)
npm run test:package     # pack the tarball, install it in a fresh project, check imports, types and tree-shaking
node figma/listing.mjs   # redraw the plugin's icon and thumbnail in figma/listing/
npm run filmstrip -- out.png bell trash lock   # frame-by-frame PNG of chosen icons
node tests/preview.mjs   # regenerate assets/preview.gif (needs ffmpeg)
npm run sync:brands -- <package>   # refresh the brand logos (npm install --no-save <package> first)
npm run sync -- <git-url> <tag> [--set <n>] [--icons <dir>]   # refresh the outline artwork snapshot
```

Contributions are welcome. To change how an icon moves, edit or add a rule in `src/motion.mjs`, run `npm run build && npm test`, and check the result with `npm run filmstrip`.

## License

[MIT](LICENSE) for the animations, tooling, runtime and site. The outline icon artwork and the brand logos are redistributed under their own permissive licenses, reproduced in [licenses/ARTWORK.txt](licenses/ARTWORK.txt).
