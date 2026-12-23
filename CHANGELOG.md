# Changelog

All notable changes to this package are documented here. The project follows [Semantic Versioning](https://semver.org/).

## Unreleased

- 4,701 more outline icons, for 7,007 icons in total: 6,900 outline icons, 89 brand logos and 18 toggles. Every new icon has its own animation and passes the same browser checks.
- Two more categories, Interface and Symbols.
- `anicon/all` and the `<ani-icon>` web component carry every icon, so they grew with the library: about 500 kB gzipped, up from about 190 kB. Per-icon imports (`anicon`, `anicon/react`) are the same size as before.
- Optional click sounds. Render an icon with `sound` (React prop, `createElement` / `createIcons` option, `<ani-icon sound>`, or `data-sound` on a placeholder) and it plays a sound that fits its motion when clicked: `pop`, `tick`, `ding`, `whoosh` or `rattle`, and `up` / `down` for toggles. Pass a name to pick one. The sounds are synthesised with Web Audio, so there are no audio files. Off by default.
- `setMuted()` and `isMuted()` mute every icon sound and remember the choice in `localStorage`; an `ani-mute` event on `document` announces each change. `playSound()` plays a sound from your own code.

## 1.0.0 (2026-12-18)

First npm release.

- 2,306 animated SVG icons: 2,199 outline icons, 89 brand logos (`brand-*`) and 18 two-state toggles (`*-toggle`).
- Hover, click, loop and parent-hover triggers; `prefers-reduced-motion` support.
- React components (`anicon/react`, or one per file at `anicon/react/icons/<name>`), marked `'use client'` for the Next.js App Router.
- Vanilla renderer (`createElement`, `toSvg`, `createIcons`, `play`, `stop`, `setState`), per-icon data modules and the `<ani-icon>` web component.
- Standalone animated SVG files (`anicon/svg/<name>.svg`), shared stylesheet and an icon manifest.
- TypeScript types for every entry point.
