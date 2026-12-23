#!/usr/bin/env node
// React bindings: server-render components and compare with the string renderer.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as Icons from '../dist/react/index.js';
import * as Core from '../dist/index.js';

const failures = [];
const norm = (s) => s.replace(/\s+/g, ' ').replace(/<(\w+)([^>]*)><\/\1>/g, '<$1$2/>');
const attrs = (s) => [...s.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => `${k.toLowerCase()}=${v.replace(/\s/g, '')}`).sort().join('|');

for (const name of ['Bell', 'Trash', 'Trash2', 'CircleCheck', 'Loader', 'ArrowRight', 'Wifi', 'Clock', 'BrandGithub', 'MenuToggle', 'HeartToggle']) {
  const Comp = Icons[name];
  if (!Comp) { failures.push(`missing React export ${name}`); continue; }
  const react = renderToStaticMarkup(h(Comp));
  const core = Core.toSvg(Core[name]);
  // Same elements in the same order with the same attributes (React writes style with spaces).
  const tags = (s) => [...s.matchAll(/<(\w+)([^>]*?)\/?>/g)].map(([, t, a]) => `${t}{${attrs(a.replace(/style="([^"]*)"/, (_, v) => `style="${v.replace(/\s/g, '').replace(/;$/, '')}"`))}}`);
  const a = tags(norm(react));
  const b = tags(norm(core));
  if (JSON.stringify(a) !== JSON.stringify(b)) failures.push(`${name}: React markup differs\n  react: ${a.join(' ')}\n  core:  ${b.join(' ')}`);
}

const props = renderToStaticMarkup(h(Icons.Bell, { size: 40, strokeWidth: 1.5, trigger: 'loop', className: 'x', color: 'red' }));
for (const want of ['width="40"', 'stroke-width="1.5"', 'data-ani-trigger="loop"', 'class="ani ani-icon-bell x"', 'stroke="red"']) {
  if (!props.includes(want)) failures.push(`props: missing ${want} in ${props.slice(0, 200)}`);
}
const toggled = renderToStaticMarkup(h(Icons.MenuToggle, { on: true }));
if (!toggled.includes('data-state="on"') || !toggled.includes('data-ani-toggle')) failures.push(`toggle: controlled on not rendered: ${toggled.slice(0, 200)}`);
const brand = renderToStaticMarkup(h(Icons.BrandGithub, { color: 'red' }));
if (!brand.includes('fill="red"') || !brand.includes('stroke="none"')) failures.push(`brand colour: ${brand.slice(0, 200)}`);

// Click sounds are opt-in: the prop becomes data-ani-sound and never reaches the DOM as `sound`.
const sounds = [h(Icons.Bell), h(Icons.Bell, { sound: true }), h(Icons.Bell, { sound: 'pop' }), h(Icons.MenuToggle, { sound: true })].map((el) => {
  const markup = renderToStaticMarkup(el);
  return `${markup.match(/data-ani-sound="([^"]*)"/)?.[1] ?? 'none'}${/\ssound=/.test(markup) ? ' (leaked)' : ''}`;
});
if (sounds.join() !== 'none,ding,pop,toggle') failures.push(`sound prop: ${sounds.join()}`);
if (!Core.toSvg(Core.Bell, { sound: true }).includes('data-ani-sound="ding"') || Core.toSvg(Core.Bell).includes('data-ani-sound')) failures.push('sound option: toSvg');
// Without a browser the sound helpers are harmless no-ops.
try {
  Core.playSound('pop');
  Icons.playSound('ding');
  if (Core.isMuted() !== false || Core.setMuted(true) !== true || Icons.isMuted() !== true || Core.setMuted(false) !== false) failures.push('mute state outside the browser');
} catch (e) {
  failures.push(`sound helpers threw outside the browser: ${e.message}`);
}
console.log(`React exports: ${Object.keys(Icons).length}`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('React SSR checks passed.');
