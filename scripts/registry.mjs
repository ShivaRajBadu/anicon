// The shadcn registry the demo site serves from r/: every icon as a React source file that
// the shadcn CLI copies into a project (npx shadcn@latest add <site>r/bell.json), the shared
// base those files import, and the index the CLI lists and searches. build.mjs writes it
// into _site, so nothing of it is committed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { usedPresets } from '../src/compile.mjs';
import { CORE_CSS, presetCss } from '../src/presets.mjs';

const SCHEMA = 'https://ui.shadcn.com/schema';
// The shared item, and the folder under the project's components directory that icons go
// into. A folder of their own keeps badge.tsx or calendar.tsx off a ui component's file.
export const BASE = 'anicon';
const TYPE = 'registry:component';

// SVG attribute names as JSX spells them, the way the library's React components do.
const camel = (key) => (key.startsWith('--') || key.startsWith('data-') || key.startsWith('aria-') ? key : key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()));
// A JSX attribute in quotes takes no escapes and reads &name; as an entity.
const quoted = (value) => (typeof value === 'number' ? `{${value}}` : /["&\n\\{}]/.test(value) ? `{${JSON.stringify(value)}}` : `"${value}"`);

function styleObject(text) {
  const entries = [];
  for (const declaration of String(text).split(';')) {
    const at = declaration.indexOf(':');
    if (at > 0) entries.push(`${JSON.stringify(camel(declaration.slice(0, at).trim()))}: ${JSON.stringify(declaration.slice(at + 1).trim())}`);
  }
  return `{{ ${entries.join(', ')} } as React.CSSProperties}`;
}

function element([tag, attrs, children], indent) {
  const props = Object.entries(attrs).map(([key, value]) => {
    if (key === 'class') return ` className=${quoted(value)}`;
    if (key === 'style') return ` style=${styleObject(value)}`;
    return ` ${camel(key)}=${quoted(value)}`;
  });
  const open = `${indent}<${tag}${props.join('')}`;
  if (!children || !children.length) return `${open} />`;
  return `${open}>\n${children.map((child) => element(child, `${indent}  `)).join('\n')}\n${indent}</${tag}>`;
}

/** The keyframes an icon plays: what its standalone SVG carries, without the shared part. */
export const iconCss = (icon) => [...usedPresets(icon.tree)].sort().map(presetCss).join('');

/** One icon as the source of a React component. */
export function iconSource(icon, component, { site, repo }) {
  const css = iconCss(icon);
  const root = [];
  if (icon.toggle) root.push(' toggle');
  for (const [key, value] of Object.entries(icon.root || {})) {
    // A toggle's state is the base component's to hold.
    if (key === 'data-ani-toggle' || key === 'data-state') continue;
    if (key.startsWith('data-')) throw new Error(`${icon.name}: the registry does not know the root attribute ${key}`);
    root.push(` ${camel(key)}=${quoted(value)}`);
  }
  return `"use client";

// Anicon: ${icon.name}. ${site}?icon=${icon.name}
// Artwork licenses: ${repo}/tree/main/licenses
import * as React from "react";

import { Anicon, type AniconProps } from "./${BASE}";
${css ? `\n// The keyframes this icon plays. Icons that share a motion share its name.\nconst css =\n  ${JSON.stringify(css)};\n` : ''}
export const ${component} = React.forwardRef<SVGSVGElement, AniconProps>(function ${component}(props, ref) {
  return (
    <Anicon ref={ref} name="${icon.name}"${root.join('')}${css ? ' css={css}' : ''} {...props}>
${icon.tree.map((node) => element(node, '      ')).join('\n')}
    </Anicon>
  );
});
`;
}

/** The base component's source, with the library's shared CSS in it. */
export function baseSource(root) {
  const source = readFileSync(join(root, 'registry', `${BASE}.tsx`), 'utf8');
  if (!source.includes('"__ANI_CORE_CSS__"')) throw new Error(`registry/${BASE}.tsx has no place for the shared CSS`);
  return source.replace('"__ANI_CORE_CSS__"', () => JSON.stringify(CORE_CSS));
}

const words = (name) => name.replace(/-/g, ' ');
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Write the registry into <out>/r and return its items.
 * `about` is the manifest (name, motion, categories, tags, title), `component` gives an icon's component name.
 */
export function writeRegistry({ root, out, site, repo, names, icons, about, component, write }) {
  const base = `${site}r/`;
  const info = Object.fromEntries(about.map((entry) => [entry.name, entry]));
  if (names.includes(BASE) || names.includes('registry')) throw new Error(`an icon is called "${BASE}" or "registry", which the registry needs for itself`);

  const file = (name) => ({ path: `${BASE}/${name}.tsx`, type: TYPE, target: `@components/${BASE}/${name}.tsx` });
  const items = [{
    name: BASE,
    type: TYPE,
    title: 'Anicon',
    description: 'The base of every Anicon icon: it draws the SVG and plays its CSS animation on hover, on click or in a loop, with no animation library. Installed with the first icon.',
    files: [file(BASE)],
  }];
  const sources = { [BASE]: baseSource(root) };

  for (const name of names) {
    const icon = icons[name];
    const entry = info[name];
    if (!component(name)) throw new Error(`${name}: no component name for its registry file`);
    const kind = icon.toggle ? 'toggle icon that switches between two states on click' : icon.root?.fill === 'currentColor' ? `logo with a "${icon.motion}" motion` : `icon with a "${icon.motion}" motion`;
    const tags = [...new Set(entry.tags)].slice(0, 8).join(', ');
    items.push({
      name,
      type: TYPE,
      title: entry.title || sentence(words(name)),
      description: `Animated ${entry.title || words(name)} ${kind}.${tags ? ` Tags: ${tags}.` : ''}`,
      registryDependencies: [`${base}${BASE}.json`],
      categories: entry.categories,
      files: [file(name)],
    });
    sources[name] = iconSource(icon, component(name), { site, repo });
  }

  // The index the CLI lists and searches: every item, without the sources.
  write(join(out, 'r', 'registry.json'), `${JSON.stringify({ $schema: `${SCHEMA}/registry.json`, name: BASE, homepage: site, items })}\n`);
  for (const item of items) {
    const withSource = { $schema: `${SCHEMA}/registry-item.json`, ...item, files: item.files.map((f) => ({ ...f, content: sources[item.name] })) };
    write(join(out, 'r', `${item.name}.json`), `${JSON.stringify(withSource)}\n`);
  }
  return items;
}
