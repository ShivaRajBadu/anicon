# Changelog

All notable changes to this package are documented here. The project follows [Semantic Versioning](https://semver.org/).

## Unreleased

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
