#!/usr/bin/env node
// The demo site in headless Chromium. Its grid lists every icon, far more than a page
// can carry, so the page draws only the rows near the viewport. These checks hold it to
// behaving like one long list all the same:
//   1. light:   few cards are in the document, wherever the page is scrolled to
//   2. place:   every card drawn sits where the whole list would put it, and every row
//               in view is drawn, down to the last icon
//   3. filter:  search and categories list the right icons, from the first one on
//   4. state:   toggles, trigger, stroke and clicks work the same on cards drawn later
//   5. sizes:   a resize keeps the visitor's place; a phone has no sideways scroll
//   6. pages:   each icon and category page is an address of its own, linked, with its code
// Usage: node tests/site.mjs [site dir]   (after npm run build; exit code 1 on any failure)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', '_site'));
if (!existsSync(join(root, 'index.html'))) {
  console.error(`No site in ${root}: run npm run build first.`);
  process.exit(1);
}
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.xml': 'application/xml' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// The list the page should show: the manifest's icons, in its order. A search matches
// every word against an icon's name, motion, sound, tags, aliases and categories.
const manifest = JSON.parse(readFileSync(join(root, 'dist', 'manifest.json'), 'utf8'));
const titles = Object.fromEntries(manifest.icons.map((i) => [i.name, i.title || i.name]));
const listFor = (q = '', category = '') => {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return manifest.icons.filter((i) => {
    const text = [i.name, i.motion, i.sound, ...i.tags, ...i.aliases, ...i.categories].join(' ').toLowerCase();
    return (!category || i.categories.includes(category)) && terms.every((t) => text.includes(t));
  }).map((i) => i.name);
};
const everything = listFor();
const counted = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'icon' : 'icons'}`;

const MOST_CARDS = 320; // a 1280x800 window shows about 90 cards
const MOST_ELEMENTS = 5000; // the whole list in the page was over 50,000
const failures = [];
let checks = 0;
const expect = (ok, what, got) => {
  checks++;
  if (!ok) failures.push(got === undefined ? what : `${what}: ${JSON.stringify(got)}`);
};

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  const open = async (path = '/') => {
    await page.goto(base + path);
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  };
  // Two frames: the scroll or resize event, then the frame that shows its result.
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const scrollTo = async (y) => {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await settle();
  };
  const look = () => page.evaluate(() => {
    const grid = document.querySelector('#grid');
    const box = grid.getBoundingClientRect();
    const style = getComputedStyle(grid);
    const tracks = style.gridTemplateColumns.split(' ');
    return {
      y: scrollY,
      innerWidth,
      innerHeight,
      pageWidth: document.documentElement.scrollWidth,
      pageHeight: document.documentElement.scrollHeight,
      elements: document.getElementsByTagName('*').length,
      bar: document.querySelector('.controls-shell').getBoundingClientRect().bottom,
      countTop: document.querySelector('#result-count').getBoundingClientRect().top,
      grid: { top: box.top + scrollY, left: box.left, height: box.height, cols: tracks.length, cell: parseFloat(tracks[0]), gap: parseFloat(style.rowGap), foot: parseFloat(style.paddingBottom) },
      cards: [...grid.children].map((card) => {
        const r = card.getBoundingClientRect();
        const svg = card.querySelector('svg');
        return { name: card.dataset.name, top: r.top + scrollY, left: r.left, width: r.width, height: r.height, label: card.textContent, icon: svg && svg.getAttribute('class'), trigger: svg && svg.getAttribute('data-ani-trigger'), stroke: svg && svg.getAttribute('stroke-width'), state: svg && svg.getAttribute('data-state') };
      }),
      count: document.querySelector('#result-count').textContent,
      empty: !document.querySelector('#empty').hidden,
    };
  });
  const inView = (v, card) => card.top + card.height > v.y + v.bar && card.top < v.y + v.innerHeight;

  // Hold what is drawn against the whole list laid out in the same columns: the cards
  // are a run of the list, each one where the list puts it, and no row in view is missing.
  let mostCards = 0;
  let mostElements = 0;
  const audit = (v, list, where) => {
    const { cols, cell, gap, foot } = v.grid;
    const pitch = cell + gap;
    const rows = Math.ceil(list.length / cols);
    const wrong = [];
    mostCards = Math.max(mostCards, v.cards.length);
    mostElements = Math.max(mostElements, v.elements);
    if (v.cards.length > MOST_CARDS || v.elements > MOST_ELEMENTS) wrong.push(`${v.cards.length} cards and ${v.elements} elements are in the page`);
    const height = rows ? rows * pitch - gap + foot : foot;
    if (Math.abs(v.grid.height - height) > 1) wrong.push(`the grid is ${v.grid.height}px tall, the list needs ${height}px`);
    const start = v.cards.length ? list.indexOf(v.cards[0].name) : 0;
    v.cards.forEach((card, k) => {
      const i = start + k;
      if (wrong.length > 4) return;
      if (start < 0 || list[i] !== card.name) return void wrong.push(`card ${k} is ${card.name}, the list has ${list[i]} there`);
      const top = v.grid.top + Math.floor(i / cols) * pitch;
      const left = v.grid.left + (i % cols) * pitch;
      if (Math.abs(card.top - top) > 1 || Math.abs(card.left - left) > 1) wrong.push(`${card.name} is at ${card.left.toFixed(1)}, ${card.top.toFixed(1)} and belongs at ${left.toFixed(1)}, ${top.toFixed(1)}`);
      if (Math.abs(card.width - cell) > 0.5 || Math.abs(card.height - cell) > 0.5) wrong.push(`${card.name} is ${card.width} by ${card.height}, a cell is ${cell} square`);
      if (card.label !== card.name || !String(card.icon).split(' ').includes(`ani-icon-${card.name}`)) wrong.push(`${card.name} shows "${card.label}" and the icon ${card.icon}`);
    });
    // The rows the visitor can see, between the toolbar and the bottom of the window.
    const from = Math.max(v.grid.top, v.y + v.bar);
    const to = Math.min(v.grid.top + rows * pitch - gap, v.y + v.innerHeight);
    if (to > from && start >= 0) {
      const first = Math.floor((from - v.grid.top) / pitch) * cols;
      const last = Math.min(list.length, (Math.floor((to - v.grid.top - 0.01) / pitch) + 1) * cols);
      if (start > first || start + v.cards.length < last) wrong.push(`icons ${first} to ${last - 1} are in view, cards ${start} to ${start + v.cards.length - 1} are drawn`);
    }
    expect(!wrong.length, `${where}: the cards are the list's own rows`, wrong);
  };

  // ---- 1 and 2: light, and in place, from the first icon to the last ----
  await open();
  let v = await look();
  const top = v.grid.top;
  const end = v.grid.top + v.grid.height;
  const columns = v.grid.cols;
  const countGap = v.countTop - v.bar; // the count line under the toolbar, before anything is scrolled
  expect(v.count === `${counted(everything.length)} · hover to play, click for code`, 'the count names every icon', v.count);
  expect(v.cards.length > 0 && v.cards[0].name === everything[0], 'the list starts with its first icon', v.cards[0]);
  const heights = new Set();
  const stops = { 'at the top': 0, 'at the start of the grid': top - 120, 'a little way in': top + 1234.5, 'half way': top + v.grid.height / 2 + 37, 'three quarters in': top + v.grid.height * 0.75, 'at the end of the grid': end - v.innerHeight + 60, 'past the grid': end + 400, 'back at the top': 0 };
  for (const [where, y] of Object.entries(stops)) {
    await scrollTo(y);
    v = await look();
    heights.add(v.pageHeight);
    audit(v, everything, where);
    if (where === 'at the end of the grid') {
      const last = v.cards[v.cards.length - 1];
      expect(last && last.name === everything[everything.length - 1] && inView(v, last), 'the last icon can be reached', last);
    }
  }
  expect(heights.size === 1, 'the page keeps one height while it scrolls', [...heights]);
  // A wheel, the way a visitor scrolls: the rows have to keep up with it.
  await scrollTo(top - 120);
  await page.mouse.move(640, 400);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 700);
  await page.waitForFunction((y) => scrollY > y, top + 20000);
  await settle();
  v = await look();
  audit(v, everything, 'after wheeling a long way');

  // Nothing moves that the visitor cannot see: down in the grid, with the pointer off the
  // cards, the page comes to rest. The hero row plays again once it is back on screen.
  const moves = (want) => page.waitForFunction((w) => document.getAnimations().some((a) => a.playState === 'running') === w, want, { timeout: 6000 }).then(() => true, () => false);
  await page.mouse.move(4, 300);
  expect(await moves(false), 'down in the grid, with no pointer on a card, nothing is animating', await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length));
  await scrollTo(0);
  expect(await moves(true), 'the hero row plays while it is on screen');
  await scrollTo(top + 20000);

  // ---- 3: search and categories ----
  await page.fill('#q', 'bell');
  await settle();
  v = await look();
  const bells = listFor('bell');
  expect(v.count.startsWith(counted(bells.length)), 'a search counts its matches', v.count);
  audit(v, bells, 'search "bell"');
  expect(v.cards[0] && v.cards[0].name === bells[0] && inView(v, v.cards[0]), 'a search made from far down the list shows its first match', { card: v.cards[0], y: v.y });
  expect(Math.abs(v.countTop - v.bar - countGap) < 1, 'and its count line, as far under the toolbar as at the top of the page', [v.countTop - v.bar, countGap]);
  await page.fill('#q', 'arrow up');
  await settle();
  v = await look();
  expect(v.count.startsWith(counted(listFor('arrow up').length)), 'every word of a search has to match', v.count);
  audit(v, listFor('arrow up'), 'search "arrow up"');
  await page.fill('#q', 'no icon is called this');
  await settle();
  v = await look();
  expect(v.cards.length === 0 && v.empty && v.count.startsWith('0 icons') && v.pageHeight < 4000, 'a search with no match shows the empty note on a short page', { cards: v.cards.length, empty: v.empty, count: v.count, pageHeight: v.pageHeight });
  await page.fill('#q', '');
  await settle();
  v = await look();
  expect(v.count.startsWith(counted(everything.length)) && !v.empty, 'clearing the search brings every icon back', v.count);
  audit(v, everything, 'search cleared');

  const toggles = listFor('', 'toggles');
  await page.click('#pills .pill[data-category="toggles"]');
  await settle();
  v = await look();
  expect(v.count === `${counted(toggles.length)} · click to switch, shift-click for code`, 'a category counts its icons', v.count);
  audit(v, toggles, 'category toggles');
  expect(await page.evaluate(() => document.querySelector('#category').value) === 'toggles', 'the pills and the category menu agree');

  // ---- 4: state that has to outlive a card ----
  const toggle = toggles[0];
  const card = (name) => `#grid .card[data-name="${name}"]`;
  const stateOf = (name) => page.evaluate((sel) => { const svg = document.querySelector(`${sel} svg`); return svg && svg.getAttribute('data-state'); }, card(name));
  await page.click(card(toggle));
  expect(await stateOf(toggle) === 'on', 'a click switches a toggle on', await stateOf(toggle));
  await page.click(card(toggle), { modifiers: ['Shift'] });
  await page.waitForSelector('#detail[open]');
  expect(await page.textContent('#detail-name') === titles[toggle] && await stateOf(toggle) === 'on', 'a shift-click opens a toggle\'s code and leaves it as it is', await page.textContent('#detail-name'));
  await page.keyboard.press('Escape');
  await page.click('#pills .pill[data-category=""]');
  await settle();
  expect(await page.$(card(toggle)) === null, 'the toggle\'s card is gone while the list is elsewhere');
  v = await look();
  await scrollTo(v.grid.top + v.grid.height - v.innerHeight + 60);
  expect(await stateOf(toggle) === 'on', 'a toggle is still on when its card is drawn again', await stateOf(toggle));
  await page.click(card(toggle));
  await scrollTo(0);
  await scrollTo(v.grid.top + v.grid.height - v.innerHeight + 60);
  expect(await stateOf(toggle) === 'off', 'and off again once it is switched off', await stateOf(toggle));

  const middle = top + v.grid.height / 2;
  await scrollTo(middle);
  const before = await page.evaluate(() => scrollY);
  await page.click('.seg button[data-trigger="loop"]');
  await settle();
  v = await look();
  expect(v.y === before, 'changing the trigger keeps the visitor\'s place', [before, v.y]);
  expect(v.count === counted(everything.length), 'the count line follows the trigger', v.count);
  // A row counts as on screen from the moment any of it is, so allow a row either way.
  const offScreen = (c) => c.top + c.height < v.y - c.height || c.top > v.y + v.innerHeight + c.height;
  expect(v.cards.filter((c) => inView(v, c)).every((c) => c.trigger === 'loop'), 'loop: every icon in view keeps moving', v.cards.filter((c) => inView(v, c) && c.trigger !== 'loop').map((c) => c.name));
  expect(v.cards.some(offScreen) && v.cards.filter(offScreen).every((c) => c.trigger === null), 'loop: the spare rows off screen stay still', v.cards.filter((c) => offScreen(c) && c.trigger !== null).map((c) => c.name));
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest('#grid')).length);
  expect(moving > 0, 'loop: the icons in view are animating', moving);
  await scrollTo(middle + 3000);
  v = await look();
  expect(v.cards.filter((c) => inView(v, c)).every((c) => c.trigger === 'loop'), 'loop: icons drawn later move too', v.cards.filter((c) => inView(v, c) && c.trigger !== 'loop').map((c) => c.name));
  expect(v.cards.filter(offScreen).every((c) => c.trigger === null), 'loop: and the rows that left the screen stop', v.cards.filter((c) => offScreen(c) && c.trigger !== null).map((c) => c.name));
  audit(v, everything, 'in loop mode');
  await page.click('.seg button[data-trigger="hover"]');
  await settle();
  v = await look();
  expect(v.cards.every((c) => c.trigger === null), 'hover: no icon keeps a trigger', v.cards.filter((c) => c.trigger !== null).map((c) => c.name));

  await page.focus('#stroke');
  await page.keyboard.press('End');
  await settle();
  v = await look();
  expect(v.cards.every((c) => c.stroke === '3'), 'the stroke slider reaches every icon drawn', v.cards.filter((c) => c.stroke !== '3').map((c) => c.name));
  await scrollTo(middle);
  v = await look();
  expect(v.cards.length > 0 && v.cards.every((c) => c.stroke === '3'), 'and the icons drawn later', v.cards.filter((c) => c.stroke !== '3').map((c) => c.name));
  await page.keyboard.press('Home');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');

  // A click opens the icon's code; in click mode it only plays, and shift-click opens.
  const pick = v.cards.filter((c) => inView(v, c) && c.top > v.y + v.bar)[3];
  const spot = [pick.left + pick.width / 2, pick.top - v.y + pick.height / 2];
  await page.mouse.click(...spot);
  await page.waitForSelector('#detail[open]');
  expect(await page.textContent('#detail-name') === titles[pick.name] && await page.evaluate((n) => !!document.querySelector(`#detail-stage svg.ani-icon-${n}`), pick.name), 'a click opens the icon\'s code', [pick.name, await page.textContent('#detail-name')]);
  await page.keyboard.press('Escape');
  await page.focus(card(pick.name));
  await page.keyboard.press('Enter');
  await page.waitForSelector('#detail[open]');
  expect(await page.textContent('#detail-name') === titles[pick.name], 'Enter on a card opens it too', await page.textContent('#detail-name'));
  await page.keyboard.press('Escape');
  await page.click('.seg button[data-trigger="click"]');
  await page.mouse.click(...spot);
  await page.waitForTimeout(500);
  expect(await page.$('#detail[open]') === null, 'click mode: a click plays the icon and opens nothing');
  await page.keyboard.down('Shift');
  await page.mouse.click(...spot);
  await page.keyboard.up('Shift');
  await page.waitForSelector('#detail[open]');
  await page.keyboard.press('Escape');
  await page.click('.seg button[data-trigger="hover"]');

  // ---- 5: sizes ----
  // A resize changes the columns. The icon that began the row at the top of the window
  // is still in the row at the top of the window afterwards.
  await scrollTo(middle + 41);
  for (const width of [820, 1280]) {
    v = await look();
    const held = v.cards.find((c) => c.top + v.grid.cell + v.grid.gap > v.y);
    await page.setViewportSize({ width, height: 800 });
    await page.waitForFunction((w) => innerWidth === w, width);
    await settle();
    v = await look();
    audit(v, everything, `${width}px wide`);
    const now = v.cards.find((c) => c.name === held.name);
    expect(now && now.top <= v.y + 1 && now.top + v.grid.cell + v.grid.gap > v.y - 1, `${width}px wide: the visitor's place is kept`, { held: held.name, columns: v.grid.cols, y: v.y, card: now });
  }

  await open('/?icon=bell');
  expect(await page.$('#detail[open]') !== null && await page.textContent('#detail-name') === 'bell', 'a link to an icon opens it', await page.textContent('#detail-name'));
  await open('/#usage');
  await settle();
  const usage = await page.evaluate(() => ({ top: document.querySelector('#usage').getBoundingClientRect().top, innerHeight }));
  expect(usage.top >= 0 && usage.top < usage.innerHeight, 'a link to a section lands on it', usage);

  // A phone: the same list in fewer columns, and nothing to scroll sideways.
  await page.setViewportSize({ width: 320, height: 640 });
  await open();
  v = await look();
  expect(v.innerWidth === 320 && v.pageWidth <= 320, 'a 320px phone has no sideways scroll', [v.innerWidth, v.pageWidth]);
  audit(v, everything, 'on a phone');
  await scrollTo(v.grid.top + v.grid.height / 3);
  v = await look();
  audit(v, everything, 'on a phone, a third of the way in');
  const phoneColumns = v.grid.cols;

  // ---- 6: a page of its own for each icon and category, read as a crawler reads it ----
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
  const site = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).homepage;
  const raw = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : '');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const canonical = (path) => [...raw(!path || path.endsWith('/') ? `${path}index.html` : path).matchAll(/<link rel="canonical" href="([^"]*)">/g)].map((m) => m[1]).join(' ');
  const sitemap = [...raw('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(sitemap[0] === site && sitemap.every((url) => canonical(url.slice(site.length)) === url), 'the sitemap starts with the home page and lists pages that are their own canonical', sitemap.filter((url) => canonical(url.slice(site.length)) !== url));
  const pages = readdirSync(join(root, 'categories')).flatMap((c) => [[`categories/${c}/`, ''], ...listFor('', c).map((n) => [`icons/${n}/`, `categories/${c}/`, n])]);
  for (const [path, parent, name] of pages) {
    const html = raw(`${path}index.html`);
    const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
    const missing = [
      !raw(`${parent}index.html`).includes(`href="${parent && '../../'}${path}"`) && `a link from /${parent}`,
      (canonical(path) !== site + path || !html.includes(`<meta property="og:url" content="${site + path}">`)) && 'its own canonical and og:url',
      !sitemap.includes(site + path) && 'a place in the sitemap',
      !(title.endsWith(' · Anicon animated SVG icons') && !/\d[\d,]*\+|\d,\d{3}|\d{3,}/.test(title)) && 'a title that names Anicon animated SVG icons, with no count',
      !(html.includes(`"name":"Anicon animated SVG icons","url":"${site}"`) && html.includes('"codeRepository":"https://github.com/ShivaRajBadu/anicon"')) && 'structured data that names Anicon with its address and repository',
      name && !(html.includes(`<code>${name}</code>`) && /import \{ [A-Z]\w* \} from 'anicon\/react';/.test(html)) && 'its name and React code',
      name && !html.includes(esc(readFileSync(join(repo, 'icons', `${name}.svg`), 'utf8').trim())) && 'its SVG as in icons/, with only its own CSS',
    ].filter(Boolean);
    expect(!missing.length, `/${path} is a page of its own`, missing);
  }
  // In the browser: no new page scrolls sideways on a 320px phone, and a toggle's page switches from the keyboard.
  const wide = [];
  for (const [path] of pages) if ((await page.goto(`${base}/${path}`)) && await page.evaluate(() => document.documentElement.scrollWidth) > 320) wide.push(path);
  expect(!wide.length, 'no new page scrolls sideways on a 320px phone', wide);
  await page.goto(`${base}/icons/${toggles[0]}/`);
  await page.focus('button.stage');
  await page.keyboard.press('Enter');
  expect(await page.getAttribute('button.stage svg', 'data-state') === 'on' && await page.getAttribute('button.stage', 'aria-pressed') === 'true', 'a toggle\'s page switches it from the keyboard');

  expect(!errors.length, 'the page reports no errors', errors);
  console.log(`site: ${everything.length} icons listed, at most ${mostCards} cards and ${mostElements} elements in the page at once (${columns} columns at 1280px, ${phoneColumns} on a 320px phone)`);
  console.log(`site checks: ${checks - failures.length}/${checks}`);
} finally {
  await browser?.close();
  server.close();
}

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('All site checks passed.');
