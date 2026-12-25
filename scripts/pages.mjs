// Pages of their own for icons and categories (the home page's grid is drawn by app.js, and its ?icon= links are the
// home page), and the sitemap of every page. build.mjs writes them into _site.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { usedPresets } from '../src/compile.mjs';
import { CORE_CSS, presetCss } from '../src/presets.mjs';
// The categories that get pages so far, with the words of their pages.
const CATEGORIES = {
  toggles: { label: 'Toggles', lede: 'Two-state icons that morph when they switch: menu and close, play and pause, light and dark mode, like, save and more. Every toggle here installs with npm i anicon today.' },
  brands: { label: 'Brand logos', lede: 'Animated logos of social, messaging, developer, design, AI and payment brands. Every logo here installs with npm i anicon today. Brand logos are trademarks of their owners.' },
};
const NAME = 'Anicon animated SVG icons';
const REPO = 'https://github.com/ShivaRajBadu/anicon';
const ALT = 'Anicon animated SVG icons: the Anicon wordmark with its bolt, the headline “Animated SVG icons for React and the web.” and a row of icons from the set: bell, menu, trash, open lock, Wi-Fi, heart, clock and send.';
const STYLE = '.page{padding:28px 0 0}.page h1{margin:0;font-size:clamp(28px,4vw,40px);letter-spacing:-.02em;line-height:1.1}.crumbs{margin:0 0 20px;font-size:13px;color:var(--muted)}.stage{display:grid;place-items:center;width:100%;height:220px;margin:0 0 14px;border:1px solid var(--line);border-radius:var(--radius);background:var(--soft);color:var(--ink);font:inherit}button.stage{cursor:pointer}.card{text-decoration:none}.usage pre{max-height:320px}';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// The CSS of these icons, put together as build.mjs puts together the CSS of an icons/ file.
const css = (list) => [CORE_CSS, ...[...new Set(list.flatMap((icon) => [...usedPresets(icon.tree)]))].sort().map(presetCss)].join('');
// Each page is two folders deep (icons/<name>/, categories/<name>/): its links start with ../../, and `site` makes its canonical.
function page(site, path, { title, description, type, about, crumbs, icons, body }, shared) {
  const url = site + path;
  const graph = [
    { '@type': type, '@id': url, url, name: title, description, isPartOf: { '@id': `${site}#website` }, about, breadcrumb: { '@id': `${url}#breadcrumb` } },
    { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: crumbs.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: site + p })) },
    { '@type': 'WebSite', '@id': `${site}#website`, name: NAME, url: site, about: { '@id': `${site}#library` } },
    { '@type': 'SoftwareSourceCode', '@id': `${site}#library`, name: NAME, url: site, codeRepository: REPO, license: `${REPO}/blob/main/LICENSE` },
  ];
  const meta = { description, 'og:title': title, 'og:description': description, 'og:type': 'website', 'og:url': url, 'og:image': `${site}og-image.png`, 'og:image:width': 1200, 'og:image:height': 630, 'og:image:alt': ALT, 'twitter:card': 'summary_large_image', 'twitter:image:alt': ALT };
  return `<!doctype html>
<html lang="en" data-ready="true">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <link rel="canonical" href="${url}">
${Object.entries(meta).map(([key, value]) => `  <meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${esc(value)}">\n`).join('')}  <link rel="icon" href="${shared.favicon}"><link rel="stylesheet" href="../../style.css">
  <style>${STYLE}${css([shared.zap, ...icons])}</style>
  <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>
</head>
<body>
  <header class="top"><div class="wrap top-row"><a class="brand ani-trigger" href="../../">${shared.toSvg(shared.zap, { size: 18 })}<span>Anicon</span></a><nav class="top-links"><a href="../../#usage">Usage</a><a href="${REPO}" rel="noopener">GitHub</a></nav></div></header>
  <main class="wrap page">
    <nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([name, p], i) => (i < crumbs.length - 1 ? `<a href="../../${p}">${esc(name)}</a> / ` : esc(name))).join('')}</nav>
${body}
  </main>
  <footer class="wrap foot">
    <p>Anicon · MIT. Icon artwork used under its open-source licenses, see <a href="${REPO}/blob/main/licenses/ARTWORK.txt">artwork licenses</a>. Brand logos are trademarks of their owners.</p>
    <p>Browse by category: ${Object.entries(CATEGORIES).map(([name, c]) => `<a href="../../categories/${name}/">${c.label}</a>`).join(' · ')}</p>
  </footer>
</body>
</html>
`;
}
export function writePages({ root, out, site, icons, toSvg, component, write }) {
  if (!/^https:\/\/[^/]+\/(.+\/)?$/.test(site || '')) throw new Error(`package.json "homepage" is the site's base address, ending in a slash; it is ${site}`);
  const { icons: metas } = JSON.parse(readFileSync(join(out, 'dist', 'manifest.json'), 'utf8'));
  const shared = { favicon: readFileSync(join(root, 'site', 'index.html'), 'utf8').match(/<link rel="icon" href="([^"]+)">/)[1], zap: icons.zap, toSvg };
  const html = (path, p) => write(join(out, path, 'index.html'), page(site, path, p, shared));
  for (const [category, { label: group, lede }] of Object.entries(CATEGORIES)) {
    const list = metas.filter((m) => m.categories.includes(category));
    const crumbs = [[NAME, ''], [group, `categories/${category}/`]];
    html(`categories/${category}/`, {
      title: `Animated ${group.toLowerCase()} · ${NAME}`, description: `${lede} ${NAME}.`, type: 'CollectionPage', about: { '@id': `${site}#library` }, crumbs, icons: list.map((m) => icons[m.name]),
      body: `<h1>${group}</h1>\n<p class="lede">${esc(lede)}</p>\n<div class="grid">\n${list.map((m) => `<a class="card ani-trigger" href="../../icons/${m.name}/">${toSvg(icons[m.name], { size: 28 })}<span class="card-name">${esc(m.title || m.name)}</span></a>`).join('\n')}\n</div>`,
    });
    for (const m of list) {
      const icon = icons[m.name];
      const name = component(m.name);
      const label = `${m.title || m.name} ${icon.toggle ? 'toggle' : category === 'brands' ? 'logo' : 'icon'}`;
      // A toggle in the README's form: a button switches it, so a keyboard can switch it too.
      const react = icon.toggle
        ? `import { useState } from 'react';\nimport { ${name} } from 'anicon/react';\n\nexport function Example() {\n  const [on, setOn] = useState(false);\n  return (\n    <button type="button" aria-label="${m.title}" aria-pressed={on} onClick={() => setOn(!on)}>\n      <${name} on={on} />\n    </button>\n  );\n}`
        : `import { ${name} } from 'anicon/react';\n\nexport function Example() {\n  return <${name} size={24} />;\n}`;
      const stage = icon.toggle
        ? `<button type="button" class="stage" aria-label="${esc(m.title)}" aria-pressed="false" onclick="const s=this.firstElementChild,on=s.dataset.state!=='on';s.dataset.state=on?'on':'off';this.setAttribute('aria-pressed',on)">${toSvg(icon, { size: 96 })}</button>`
        : `<div class="stage ani-trigger">${toSvg(icon, { size: 96 })}</div>`;
      // npm i anicon installs 1.0.0 until the next release: the same drawings, with the motion presets
      // (wiggle, bounce …) from before they were redrawn. Take this note out once the release is on npm.
      const moves = [...usedPresets(icon.tree)].join(' and ');
      html(`icons/${m.name}/`, {
        title: `Animated ${label} icon · ${NAME}`, description: `${label}: an animated SVG icon ${icon.toggle ? 'with two states' : `with a ${m.motion} motion`}. Copy its SVG, or import ${name} from anicon/react. ${NAME}.`,
        type: 'ItemPage', about: { '@type': 'SoftwareSourceCode', name: `${label} animated SVG icon`, codeSampleType: 'code snippet', programmingLanguage: ['SVG', 'CSS', 'JavaScript'], keywords: m.tags.join(', '), isPartOf: { '@id': `${site}#library` } },
        crumbs: [...crumbs, [label, `icons/${m.name}/`]], icons: [icon],
        body: `<h1>${esc(label)}</h1>\n<p class="lede">${icon.toggle ? 'A two-state animated SVG toggle icon. Click it, or press Enter on it, to switch.' : `${category === 'brands' ? `The ${esc(m.title)} logo as an` : 'An'} animated SVG icon. Hover over it to play its ${m.motion} motion.`}</p>\n${stage}
<p class="detail-meta">Name <code>${m.name}</code> · motion ${m.motion} · tags ${esc(m.tags.join(', '))} · in <a href="../../categories/${category}/">${group}</a></p>
<section class="usage"><h2>Code</h2><div class="usage-grid">
<article><h3>React</h3><pre><code>${esc(react)}</code></pre>${moves && `<p>Today npm i anicon gives version 1.0.0: the same drawing, with the 1.0.0 timing of its ${moves} motion. The preview and the SVG on this page have the newer timing, which comes to npm with the next release.</p>`}</article>
<article><h3>SVG</h3><pre><code>${esc(readFileSync(join(root, 'icons', `${m.name}.svg`), 'utf8').trim())}</code></pre><p>Paste it inline: its style holds this icon's motion only. In an img tag an SVG cannot move.${icon.toggle ? ' Its onclick switches it with a mouse; the React example also switches from the keyboard.' : ''}</p></article>
</div></section>`,
      });
    }
  }
  return writeSitemap(out, site, write);
}
// The sitemap lists every page the build publishes, so a page added to site/ or above joins it with no edit.
function writeSitemap(out, site, write) {
  const walk = (dir) => readdirSync(join(out, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (dir || e.name !== 'dist' ? walk(`${dir}${e.name}/`) : []) : e.name.endsWith('.html') && e.name !== '404.html' ? [site + `${dir}${e.name}`.replace(/(^|\/)index\.html$/, '$1')] : []));
  const urls = walk('').sort((a, b) => (a === site ? -1 : b === site ? 1 : a < b ? -1 : 1));
  write(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `  <url>\n    <loc>${esc(url)}</loc>\n  </url>\n`).join('')}</urlset>\n`);
  return urls;
}
