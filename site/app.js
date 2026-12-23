import { icons } from './dist/all.js';
import { createElement, toSvg, play, setState, injectStyles, playSound, soundFor, isMuted, setMuted } from './dist/runtime.js';
import { names as soundNames } from './dist/sounds.js';

injectStyles();
const $ = (s) => document.querySelector(s);
const manifest = await fetch('./dist/manifest.json').then((r) => r.json());
const state = { q: '', category: '', trigger: 'hover', stroke: 2, speed: 1, color: '' };
const pascal = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());

// Decorative icons in the page chrome.
function decorate(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    const icon = icons[el.dataset.icon] || icons.circle;
    const svg = createElement(icon, { size: el.dataset.size || 18, trigger: el.dataset.trigger || 'hover', click: false });
    if (el.tagName === 'SPAN') el.replaceWith(svg);
    else el.prepend(svg);
  }
}
decorate();

$('#count').textContent = manifest.icons.length.toLocaleString();

// Hero: a few signature motions, played one after another.
for (const name of ['bell', 'menu-toggle', 'trash', 'lock-open', 'wifi', 'heart-toggle', 'clock', 'chart-column', 'send', 'theme-toggle', 'refresh-cw', 'brand-github', 'sparkles', 'circle-check']) {
  const b = document.createElement('button');
  b.className = 'hero-icon ani-trigger';
  b.title = name;
  const svg = createElement(icons[name], { size: 30, click: false, sound: true });
  b.append(svg);
  b.addEventListener('click', () => { playSound(svg); openDetail(name); });
  $('#hero-row').append(b);
}
// Play the hero icons one after another, with a rest between rounds.
const heroIcons = [...document.querySelectorAll('.hero-icon svg')];
let heroTick = 0;
setInterval(() => {
  if (document.hidden) return;
  const svg = heroIcons[heroTick % heroIcons.length];
  if (svg.hasAttribute('data-ani-toggle')) setState(svg);
  else play(svg);
  heroTick++;
}, 420);

// Categories: a select with all of them, plus quick pills for the popular ones.
const catCounts = {};
for (const i of manifest.icons) for (const c of i.categories) catCounts[c] = (catCounts[c] || 0) + 1;
const titleOf = Object.fromEntries(manifest.categories.map((c) => [c.name, c.title]));
for (const name of ['', 'toggles', 'brands', 'arrows', 'communication', 'notifications', 'files', 'multimedia', 'weather', 'charts', 'security', 'shopping']) {
  if (name && !catCounts[name]) continue;
  const b = document.createElement('button');
  b.className = 'pill';
  b.dataset.category = name;
  b.textContent = name ? `${titleOf[name]} ${catCounts[name]}` : 'All';
  b.setAttribute('aria-pressed', String(name === ''));
  b.addEventListener('click', () => selectCategory(name));
  $('#pills').append(b);
}
function selectCategory(name) {
  state.category = name;
  $('#category').value = name;
  for (const p of document.querySelectorAll('#pills .pill')) p.setAttribute('aria-pressed', String(p.dataset.category === name));
  applyFilter();
}
for (const c of manifest.categories.sort((a, b) => a.title.localeCompare(b.title))) {
  if (!catCounts[c.name]) continue;
  const o = document.createElement('option');
  o.value = c.name;
  o.textContent = `${c.title} (${catCounts[c.name]})`;
  $('#category').append(o);
}

// Grid: one card per icon, rendered once, filtered by toggling `hidden`.
const grid = $('#grid');
const cards = manifest.icons.map((meta) => {
  const card = document.createElement('button');
  card.className = 'card ani-trigger';
  card.dataset.name = meta.name;
  card.title = `${meta.name} · ${meta.motion} · ${meta.sound === 'toggle' ? 'up / down' : meta.sound}`;
  const svg = createElement(icons[meta.name], { size: 28, click: false, sound: true });
  const label = document.createElement('span');
  label.className = 'card-name';
  label.textContent = meta.name;
  card.append(svg, label);
  const toggle = !!icons[meta.name].toggle;
  card.addEventListener('click', (e) => {
    // Toggles switch state on click; shift-click opens their code.
    if (toggle && !e.shiftKey && e.detail !== 0) return void playSound(svg, setState(svg));
    playSound(svg);
    if (state.trigger !== 'loop') play(svg);
    if (state.trigger === 'click' && !e.shiftKey && e.detail !== 0) return;
    clearTimeout(card._t);
    card._t = setTimeout(() => openDetail(meta.name), e.detail === 0 ? 0 : 320);
  });
  const haystack = [meta.name, meta.motion, meta.sound, ...meta.tags, ...meta.aliases, ...meta.categories].join(' ').toLowerCase();
  return { card, svg, meta, haystack };
});
grid.append(...cards.map((c) => c.card));

function applyFilter() {
  const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const c of cards) {
    const ok = (!state.category || c.meta.categories.includes(state.category)) && terms.every((t) => c.haystack.includes(t));
    c.card.hidden = !ok;
    if (ok) shown++;
  }
  const hint = state.category === 'toggles' ? ' · click to switch, shift-click for code'
    : state.trigger === 'hover' ? ' · hover to play, click for code'
    : state.trigger === 'click' ? ' · click to play, shift-click for code' : '';
  $('#result-count').textContent = `${shown.toLocaleString()} ${shown === 1 ? 'icon' : 'icons'}${hint}`;
  $('#empty').hidden = shown > 0;
}

function applyStyle() {
  const root = document.documentElement.style;
  root.setProperty('--ani-duration', `${Math.round(600 / state.speed)}ms`);
  root.setProperty('--icon-color', state.color || 'currentColor');
  for (const c of cards) {
    c.svg.setAttribute('stroke-width', state.stroke);
    if (state.trigger === 'hover') c.svg.removeAttribute('data-ani-trigger');
    else c.svg.setAttribute('data-ani-trigger', state.trigger);
  }
  grid.classList.toggle('click-mode', state.trigger === 'click');
}

$('#q').addEventListener('input', (e) => { state.q = e.target.value; applyFilter(); });
$('#category').addEventListener('change', (e) => selectCategory(e.target.value));
for (const b of document.querySelectorAll('.seg button')) {
  b.addEventListener('click', () => {
    state.trigger = b.dataset.trigger;
    for (const x of document.querySelectorAll('.seg button')) x.setAttribute('aria-pressed', String(x === b));
    applyStyle();
    applyFilter();
  });
}
$('#stroke').addEventListener('input', (e) => { state.stroke = e.target.value; $('#stroke-out').textContent = e.target.value; applyStyle(); });
$('#speed').addEventListener('input', (e) => { state.speed = Number(e.target.value); $('#speed-out').textContent = `${e.target.value}×`; applyStyle(); });
$('#color').addEventListener('input', (e) => { state.color = e.target.value; applyStyle(); });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== $('#q')) { e.preventDefault(); $('#q').focus(); }
});

// Sound: the icons on this page play their click sound; this button mutes them all.
// The runtime remembers the choice, so it also holds on the next visit.
const muteButton = $('#mute');
const muteIcon = createElement(icons['volume-toggle'], { size: 18, click: false, state: isMuted() });
muteButton.append(muteIcon);
function showMuted(muted) {
  setState(muteIcon, muted);
  muteButton.setAttribute('aria-pressed', String(muted));
  muteButton.title = muted ? 'Icon sounds are off' : 'Icon sounds are on';
}
showMuted(isMuted());
muteButton.addEventListener('click', () => {
  showMuted(setMuted());
  playSound('up'); // confirms the sound is back; silent when this click muted it
});

// Sound board: every sound, with the number of icons that use it. Toggles go up and down.
const soundCounts = {};
for (const i of manifest.icons) for (const s of i.sound === 'toggle' ? ['up', 'down'] : [i.sound]) soundCounts[s] = (soundCounts[s] || 0) + 1;
for (const name of soundNames) {
  const b = document.createElement('button');
  b.className = 'pill';
  b.type = 'button';
  b.dataset.sound = name;
  b.append(name, Object.assign(document.createElement('small'), { textContent: (soundCounts[name] || 0).toLocaleString() }));
  b.addEventListener('click', () => playSound(name));
  $('#sound-board').append(b);
}

// Detail dialog with copyable code.
const dialog = $('#detail');
let current = null;
const snippets = {
  svg: (name) => {
    const svg = toSvg(icons[name], { standalone: true, strokeWidth: state.stroke }).replace(' aria-hidden="true"', '');
    return icons[name].toggle ? svg.replace('<svg ', `<svg onclick="this.dataset.state=this.dataset.state==='on'?'off':'on'" `) : svg;
  },
  react: (name) => icons[name].toggle
    ? `import { useState } from 'react';\nimport { ${pascal(name)} } from 'anicon/react';\n\nconst [on, setOn] = useState(false);\n<${pascal(name)} on={on} onToggle={setOn} />`
    : `import { ${pascal(name)} } from 'anicon/react';\n\n<${pascal(name)} size={24}${state.trigger !== 'hover' ? ` trigger="${state.trigger}"` : ''} />`,
  html: (name) => `<script type="module" src="https://cdn.jsdelivr.net/npm/anicon@1/dist/element.js"></script>\n\n<ani-icon name="${name}"${state.trigger !== 'hover' && !icons[name].toggle ? ` trigger="${state.trigger}"` : ''}></ani-icon>`,
};
let codeKind = 'react';

function renderCode() {
  $('#detail-code').textContent = snippets[codeKind](current);
}

function openDetail(name) {
  current = name;
  const meta = manifest.icons.find((i) => i.name === name);
  const stage = $('#detail-stage');
  const toggle = !!icons[name].toggle;
  stage.replaceChildren(createElement(icons[name], { size: 96, strokeWidth: state.stroke, sound: true, trigger: toggle ? undefined : state.trigger === 'click' ? 'click' : 'loop' }));
  $('#detail-name').textContent = meta.title || name;
  $('#detail-meta').textContent = [toggle ? 'toggle: click the icon to switch' : `motion: ${meta.motion}`, `sound: ${toggle ? 'up / down' : soundFor(icons[name])}`, meta.title ? name : '', meta.categories.join(', '), meta.aliases.length ? `aliases: ${meta.aliases.join(', ')}` : ''].filter(Boolean).join(' · ');
  const blob = new Blob([snippets.svg(name)], { type: 'image/svg+xml' });
  const a = $('#download');
  if (a.href) URL.revokeObjectURL(a.href);
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.svg`;
  renderCode();
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

for (const b of dialog.querySelectorAll('[data-copy]')) {
  b.addEventListener('click', async () => {
    codeKind = b.dataset.copy;
    renderCode();
    try {
      await navigator.clipboard.writeText(snippets[codeKind](current));
      toast(`Copied ${b.textContent.replace('Copy ', '')} for ${current}`);
    } catch {
      toast('Select the code below to copy it');
    }
  });
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}

const deep = new URLSearchParams(location.search).get('icon');
applyStyle();
applyFilter();
if (deep && icons[deep]) openDetail(deep);
document.documentElement.dataset.ready = 'true';
