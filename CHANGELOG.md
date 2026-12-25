# Changelog

All notable changes to this package are documented here. The project follows [Semantic Versioning](https://semver.org/).

## 1.1.0 (2026-12-25)

- 4,701 more outline icons, for 7,007 icons in total: 6,900 outline icons, 89 brand logos and 18 toggles. Every new icon has its own animation and passes the same browser checks.
- Two more categories, Interface and Symbols.
- `anicon/all` and the `<ani-icon>` web component carry every icon, so they grew with the library: about 500 kB gzipped, up from about 190 kB. Per-icon imports (`anicon`, `anicon/react`) still ship only the icons you use. The runtime they share grew with the new motion and the sound hook: one React icon plus the runtime is about 5 kB gzipped, up from 3.6 kB.
- Optional click sounds. Render an icon with `sound` (React prop, `createElement` / `createIcons` option, `<ani-icon sound>`, or `data-sound` on a placeholder) and it plays a sound when clicked. There are 35 sounds, and an icon gets the one that fits what it shows: a bell dings, a camera clicks its shutter, a coin chimes, a pen scribbles, a trash can crumples. An icon with no sound of its own takes one that fits its motion (`pop`, `tick`, `whoosh`, `rattle`, `wobble`), and toggles go `up` and `down`. Pass a name to pick one. Off by default.
- The sounds are synthesised with Web Audio, so there are no audio files. They live in a file of their own (about 3 kB minified and gzipped) that is fetched the first time an icon asks for sound; `loadSounds()` fetches it ahead of time. Every icon's data carries its `sound`.
- `setMuted()` and `isMuted()` mute every icon sound and remember the choice in `localStorage`; an `ani-mute` event on `document` announces each change. `playSound()` plays a sound from your own code.
- Livelier motion. The presets were redrawn: a move winds up before it goes, overshoots and settles, and soft things squash and stretch. When an icon moves as one piece, its loose parts follow a moment behind the body.
- Accents on a few well-known icons, drawn only while they play: sparks around a heart, a star and a check, ring marks beside a bell, speed lines behind a truck and a paper plane, a thud under a map pin. `.ani { --ani-accents: none; }` turns them off.
- A check mark is drawn the way a hand writes it, short stroke first. A looping spinner turns at one steady speed. The `bolt` icon, a hex bolt, turns instead of flashing like lightning. In `adjustments` and `settings-2` a knob and its track slide together, where before the knob left its track.
- Icons with a badge (`flag-minus`, `settings-key`, `bell-star`) move as a whole. A base whose outline was cut to make room for the badge keeps its motion, where before only its uncut strokes moved. The base and the badge keep out of each other's way: a part that has no room moves less.

New around the package, and not part of the npm tarball:

- A shadcn registry on the demo site. `npx shadcn@latest add https://shivarajbadu.github.io/anicon/r/bell.json` copies an icon into a project as a React file with no dependency. Every icon is there under its name.
- `llms.txt` and `llms-full.txt` on the demo site describe the library to AI coding tools: how to install and use it, and the name of every icon.
- A Figma plugin in the repo's `figma/` folder. It searches the icons, previews their motion and inserts them as static vectors, and it can build the whole set as a component library. It is not in the Figma Community yet.
- The demo page draws only the rows in view, so it stays smooth with 7,007 icons.

## 1.0.0 (2026-12-18)

First npm release.

- 2,306 animated SVG icons: 2,199 outline icons, 89 brand logos (`brand-*`) and 18 two-state toggles (`*-toggle`).
- Hover, click, loop and parent-hover triggers; `prefers-reduced-motion` support.
- React components (`anicon/react`, or one per file at `anicon/react/icons/<name>`), marked `'use client'` for the Next.js App Router.
- Vanilla renderer (`createElement`, `toSvg`, `createIcons`, `play`, `stop`, `setState`), per-icon data modules and the `<ani-icon>` web component.
- Standalone animated SVG files (`anicon/svg/<name>.svg`), shared stylesheet and an icon manifest.
- TypeScript types for every entry point.
