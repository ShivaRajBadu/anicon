// The artwork the library is built from. data/icons.json is the first icon set and
// data/icons.<n>.json are the sets added to it. This module reads them, picks the icons
// the library ships and keeps the license file that has to travel with the artwork.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sameDrawing, sketch } from './shape.mjs';

/** Where set number `n` is stored (1 is the first set). */
export const setFile = (root, n) => join(root, 'data', n === 1 ? 'icons.json' : `icons.${n}.json`);

/** How the files in data/ are written: plain ASCII, so they read the same in any editor and diff. */
export const toDataJson = (value) => JSON.stringify(value).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Every icon set in data/, in order: { n, categories, icons }. */
export function loadSets(root) {
  const added = readdirSync(join(root, 'data'))
    .map((f) => f.match(/^icons\.(\d+)\.json$/))
    .filter(Boolean)
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
  return [1, ...added].map((n) => ({ n, ...JSON.parse(readFileSync(setFile(root, n), 'utf8')) }));
}

// Names the outline sets may not use: brand-* are the filled brand logos and *-toggle the
// two-state toggles, which the build makes from other data.
export const RESERVED = /^brand-|-toggle$/;
// "log-out" and "logout" are the same name.
const spelling = (name) => name.replace(/-/g, '');

/**
 * Pick the icons the library ships. The first set is taken whole. A later set adds only
 * what is new. One of its icons is left out when
 *   - its name is reserved,
 *   - an icon the library has already goes by that name,
 *   - or it is the same drawing as an icon of an earlier set.
 * A left-out name that is another spelling of, or another name for, an icon the library
 * has becomes an alias of that icon, so the name still resolves.
 *
 * Returns { icons, categories, summary }. icons[name] is the set's own data plus `set` (its
 * number) and `pool`: where the motion analysis looks up the icons this one is built on,
 * which is its own set first and then the earlier ones.
 */
export function selectIcons(sets) {
  const icons = {};
  const names = new Set(); // every name and alias in the library
  const owner = new Map(); // the same names by spelling → the icon each one resolves to
  const claim = (name, icon) => {
    names.add(name);
    if (!owner.has(spelling(name))) owner.set(spelling(name), icon);
  };
  const categories = [];
  const summary = [];
  const drawings = []; // icons of the sets handled so far, for comparing drawings
  let pool = {};
  for (const [index, set] of sets.entries()) {
    pool = { ...pool, ...set.icons };
    for (const c of set.categories) if (!categories.some((k) => k.name === c.name)) categories.push(c);
    const count = { set: set.n, total: Object.keys(set.icons).length, added: 0, reserved: 0, sameName: 0, sameDrawing: 0 };
    const mine = [];
    for (const [name, data] of Object.entries(set.icons)) {
      if (RESERVED.test(name)) {
        count.reserved++;
        continue;
      }
      const drawing = sketch(data.nodes);
      let twin;
      if (index) {
        // In the library under this name already, or under a name this icon also goes by?
        twin = [name, ...data.aliases].map((n) => owner.get(spelling(n))).find(Boolean);
        if (twin) count.sameName++;
        else {
          twin = drawings.find((d) => sameDrawing(drawing, d.drawing))?.name;
          if (twin) count.sameDrawing++;
        }
      }
      if (twin) {
        if (!names.has(name)) {
          claim(name, twin);
          icons[twin].aliases.push(name);
        }
        continue;
      }
      icons[name] = { ...data, aliases: index ? [] : [...data.aliases], set: set.n, pool };
      mine.push({ name, drawing });
      count.added++;
    }
    // A set's names are claimed together, so that one of its icons is never taken for
    // another, and its icon names before its aliases, so that an icon name always wins.
    for (const { name } of mine) claim(name, name);
    for (const { name } of mine) {
      for (const alias of set.icons[name].aliases) {
        if (index) {
          if (owner.has(spelling(alias)) || RESERVED.test(alias)) continue;
          icons[name].aliases.push(alias);
        }
        claim(alias, name);
      }
    }
    drawings.push(...mine);
    summary.push(count);
  }
  return { icons, categories, summary };
}

const licenseFile = (root) => join(root, 'licenses', 'ARTWORK.txt');
const FIRST = 'Outline icon artwork';
const MORE = 'Part of the outline icon artwork';
const BRANDS = 'Brand logos';
// The numbered headings this file gives its sections. Matching these exact titles keeps a
// numbered clause inside a license text from being taken for a heading.
const HEADING = new RegExp(`^\\d+\\. (${FIRST}|${MORE}|${BRANDS})$`, 'gm');

/** The license notices of the outline artwork that licenses/ARTWORK.txt holds. */
export function readArtworkNotices(root) {
  let text;
  try {
    text = readFileSync(licenseFile(root), 'utf8');
  } catch {
    return [];
  }
  const headings = [...text.matchAll(HEADING)];
  return headings
    .map((h, i) => ({ title: h[1], body: text.slice(h.index + h[0].length, headings[i + 1]?.index ?? text.length).trim() }))
    .filter((section) => section.title !== BRANDS)
    .map((section) => section.body);
}

/**
 * Add license notices to licenses/ARTWORK.txt and write the file again. It is the one
 * place the notices are kept: the copyright and permission text stays word for word, and
 * a notice the file already has is not added twice. Returns how many notices it holds.
 */
export function addArtworkNotices(root, added = []) {
  const notices = readArtworkNotices(root);
  const same = (notice) => notice.replace(/\s+/g, ' ').trim();
  const seen = new Set(notices.map(same));
  for (const notice of added) {
    if (seen.has(same(notice))) continue;
    seen.add(same(notice));
    notices.push(notice.trim());
  }
  if (!notices.length) throw new Error('licenses/ARTWORK.txt has no license notice; run scripts/sync-icons.mjs');
  const sections = notices.map((notice, i) => `${i + 1}. ${i ? MORE : FIRST}\n\n${notice}\n`);
  mkdirSync(join(root, 'licenses'), { recursive: true });
  writeFileSync(licenseFile(root), `Licenses for the icon artwork bundled with anicon
=============================================================

The animations, runtime, tooling and site are MIT licensed (see ../LICENSE).
The icon artwork is redistributed under the licenses below, which must
accompany every copy.

${sections.join('\n')}
${notices.length + 1}. ${BRANDS}

The brand icon paths are dedicated to the public domain (CC0 1.0). Brand
names and logos are trademarks of their respective owners; follow each
owner's brand guidelines.
`);
  return notices.length;
}
