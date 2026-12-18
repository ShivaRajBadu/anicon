# Changelog

All notable changes to this package are documented here. The project follows [Semantic Versioning](https://semver.org/).

## 1.0.0 (2026-12-18)

First npm release.

- 2,306 animated SVG icons: 2,199 outline icons, 89 brand logos (`brand-*`) and 18 two-state toggles (`*-toggle`).
- Hover, click, loop and parent-hover triggers; `prefers-reduced-motion` support.
- React components (`animated-svg-icons/react`, or one per file at `animated-svg-icons/react/icons/<name>`), marked `'use client'` for the Next.js App Router.
- Vanilla renderer (`createElement`, `toSvg`, `createIcons`, `play`, `stop`, `setState`), per-icon data modules and the `<animated-icon>` web component.
- Standalone animated SVG files (`animated-svg-icons/svg/<name>.svg`), shared stylesheet and an icon manifest.
- TypeScript types for every entry point.
