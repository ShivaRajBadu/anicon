// Anicon for Figma, the part that runs inside the document.
//
// The panel (ui.html) holds every icon and sends artwork here as SVG. This file puts it
// on the canvas: one icon on a click or a drop, or the whole set as a component library.
// How to load, try and publish the plugin: figma/README.md.

/**
 * @typedef {{ name: string, svg: string }} Icon
 * @typedef {Icon & { description: string, link: string }} LibraryIcon
 * @typedef {{ page: string, offset: number, items: LibraryIcon[] }} Batch
 * @typedef {{ title: string, lines: string[], note: string, mark: string, icons: string[] }} Cover
 * @typedef {{ title: string, body: string, licenses: string }} About
 * @typedef {{ pages: { name: string, count: number }[], cover: Cover, about: About }} Finish
 */

const OPTIONS = 'anicon-options'; // the panel's size, stroke and colour, kept between runs
const GRID = { columns: 24, pitch: 56 }; // a library page: components in rows, 56px apart
const REGULAR = { family: 'Inter', style: 'Regular' };
const BOLD = { family: 'Inter', style: 'Bold' };
const INK = { r: 0.094, g: 0.094, b: 0.106 };
const MUTED = { r: 0.443, g: 0.443, b: 0.478 };
const PAPER = { r: 0.984, g: 0.98, b: 0.973 };
const ACCENT = { r: 1, g: 0.302, b: 0.18 };

// What the file looked like when the plugin opened: a new file is one empty page.
const firstPage = figma.currentPage;
const blank = figma.root.children.length === 1 && firstPage.children.length === 0;

figma.showUI(__html__, { width: 380, height: 620, themeColors: true });

/**
 * One icon on the canvas: a frame named after it, with its artwork inside as editable
 * strokes. The name is what a developer looks up to get the animated icon.
 * @param {Icon} icon
 */
function put(icon) {
  const node = figma.createNodeFromSvg(icon.svg);
  node.name = `anicon/${icon.name}`;
  node.setPluginData('icon', icon.name);
  return node;
}

let clicks = 0;

/**
 * A click in the panel: the icon lands in the middle of the view. Several clicks in a
 * row land a step apart, so no icon hides under the next.
 * @param {Icon} icon
 */
function insert(icon) {
  const node = put(icon);
  const step = (clicks++ % 8) * 12;
  node.x = Math.round(figma.viewport.center.x - node.width / 2) + step;
  node.y = Math.round(figma.viewport.center.y - node.height / 2) + step;
  figma.currentPage.selection = [node];
  figma.ui.postMessage({ type: 'inserted', name: icon.name });
}

// A drag from the panel: the icon lands where it is dropped, inside the frame under the
// pointer when there is one.
figma.on('drop', (event) => {
  const dropped = event.dropMetadata;
  if (!dropped || typeof dropped.anicon !== 'string' || typeof dropped.svg !== 'string') return true; // not ours
  const node = put({ name: dropped.anicon, svg: dropped.svg });
  const target = event.node;
  let inside = false;
  if (target.type !== 'DOCUMENT' && target.type !== 'PAGE' && 'appendChild' in target) {
    try {
      target.appendChild(node);
      inside = true;
    } catch (error) {
      inside = false; // an instance or a locked layer takes no children: stay on the page
    }
  }
  node.x = Math.round((inside ? event.x : event.absoluteX) - node.width / 2);
  node.y = Math.round((inside ? event.y : event.absoluteY) - node.height / 2);
  figma.currentPage.selection = [node];
  figma.ui.postMessage({ type: 'inserted', name: dropped.anicon });
  return false;
});

// ---- the component library -------------------------------------------------
// The panel sends the icons page by page, a few dozen at a time, and waits for each
// answer, so Figma stays responsive and the panel can show how far along it is.

/** @type {Map<string, PageNode>} */
const pages = new Map();
let built = 0;

/** @param {Batch} batch */
async function addComponents(batch) {
  let page = pages.get(batch.page);
  if (!page) {
    page = figma.createPage();
    page.name = batch.page;
    pages.set(batch.page, page);
  }
  if (figma.currentPage !== page) await figma.setCurrentPageAsync(page);
  batch.items.forEach((icon, k) => {
    const at = batch.offset + k;
    const component = figma.createComponentFromNode(figma.createNodeFromSvg(icon.svg));
    component.name = icon.name;
    component.description = icon.description;
    component.documentationLinks = [{ uri: icon.link }];
    component.x = (at % GRID.columns) * GRID.pitch;
    component.y = Math.floor(at / GRID.columns) * GRID.pitch;
  });
  built += batch.items.length;
  figma.ui.postMessage({ type: 'library-progress', done: built });
}

/**
 * A line or a block of text, on the current page or inside a frame on it.
 * @param {string} characters
 * @param {{ x: number, y: number, size: number, bold?: boolean, color?: RGB, width?: number, tight?: boolean, into?: FrameNode }} look
 */
function write(characters, look) {
  const node = figma.createText();
  node.fontName = look.bold ? BOLD : REGULAR;
  node.fontSize = look.size;
  node.fills = [{ type: 'SOLID', color: look.color || INK }];
  // A display line: a line box as tall as the type, so the capitals sit in its middle.
  if (look.tight) {
    node.lineHeight = { value: look.size, unit: 'PIXELS' };
    node.letterSpacing = { value: -4, unit: 'PERCENT' };
  }
  node.characters = characters;
  // A block of text: a fixed width, as tall as its lines need.
  if (look.width) {
    node.textAutoResize = 'HEIGHT';
    node.resize(look.width, node.height);
  }
  // Placed after it has its parent: x and y are measured from the parent.
  if (look.into) look.into.appendChild(node);
  node.x = look.x;
  node.y = look.y;
  return node;
}

/**
 * Headings, a cover that becomes the file's thumbnail, and a page with the licenses.
 * @param {Finish} finish
 */
async function finishLibrary(finish) {
  await figma.loadFontAsync(REGULAR);
  await figma.loadFontAsync(BOLD);

  for (const { name, count } of finish.pages) {
    const page = pages.get(name);
    if (!page) continue;
    await figma.setCurrentPageAsync(page);
    write(`${name} · ${count.toLocaleString('en-US')} ${count === 1 ? 'icon' : 'icons'}`, { x: 0, y: -88, size: 32, bold: true });
  }

  const about = figma.createPage();
  about.name = 'About and licenses';
  await figma.setCurrentPageAsync(about);
  write(finish.about.title, { x: 0, y: 0, size: 48, bold: true });
  const body = write(finish.about.body, { x: 0, y: 96, size: 16, width: 720 });
  write(finish.about.licenses, { x: 0, y: body.y + body.height + 64, size: 12, width: 720, color: MUTED });

  // A new file's one empty page becomes the cover; otherwise the cover goes in front.
  let coverPage = firstPage;
  if (blank) coverPage.name = 'Cover';
  else {
    coverPage = figma.createPage();
    coverPage.name = 'Cover';
    figma.root.insertChild(0, coverPage);
  }
  await figma.setCurrentPageAsync(coverPage);
  // 1920 by 1080 is the size Figma recommends for a Community file's thumbnail. The
  // layout is the one of the plugin's own thumbnail (figma/listing.mjs).
  const cover = figma.createFrame();
  cover.name = 'Cover';
  cover.resize(1920, 1080);
  cover.fills = [{ type: 'SOLID', color: PAPER }];
  const mark = figma.createFrame();
  mark.name = 'Mark';
  mark.resize(168, 168);
  mark.cornerRadius = 40;
  mark.fills = [{ type: 'SOLID', color: ACCENT }];
  const glyph = figma.createNodeFromSvg(finish.cover.mark);
  mark.appendChild(glyph);
  glyph.x = (mark.width - glyph.width) / 2;
  glyph.y = (mark.height - glyph.height) / 2;
  cover.appendChild(mark);
  mark.x = 128;
  mark.y = 150;
  write(finish.cover.title, { into: cover, x: 332, y: 146, size: 176, bold: true, tight: true });
  write(finish.cover.lines[0], { into: cover, x: 128, y: 392, size: 56 });
  write(finish.cover.lines[1], { into: cover, x: 128, y: 468, size: 56, color: MUTED });
  finish.cover.icons.forEach((svg, k) => {
    const icon = figma.createNodeFromSvg(svg);
    cover.appendChild(icon);
    icon.x = 128 + (k % 12) * 140;
    icon.y = 640 + Math.floor(k / 12) * 140;
  });
  write(finish.cover.note, { into: cover, x: 128, y: 940, size: 28, color: MUTED });
  await figma.setFileThumbnailNodeAsync(cover);
  figma.viewport.scrollAndZoomIntoView([cover]);

  figma.ui.postMessage({ type: 'library-done', components: built, pages: pages.size });
  figma.notify(`Anicon library built: ${built.toLocaleString('en-US')} components on ${pages.size} pages.`);
}

// ---- messages from the panel -----------------------------------------------

/** @param {any} message */
async function handle(message) {
  if (!message || typeof message.type !== 'string') return;
  if (message.type === 'ready') {
    const options = await figma.clientStorage.getAsync(OPTIONS).catch(() => undefined);
    figma.ui.postMessage({ type: 'start', command: figma.command || 'browse', options: options || null, blank });
  } else if (message.type === 'insert') insert(message);
  else if (message.type === 'options') await figma.clientStorage.setAsync(OPTIONS, message.options);
  else if (message.type === 'open' && typeof message.url === 'string' && message.url.startsWith('https://')) figma.openExternal(message.url);
  else if (message.type === 'library-batch') await addComponents(message);
  else if (message.type === 'library-finish') await finishLibrary(message);
  else if (message.type === 'library-stop') figma.notify(`Stopped. ${built.toLocaleString('en-US')} components are in the file.`);
}

// Messages are handled one at a time, in the order they came, so a batch is always
// finished before the next message is read.
let queue = Promise.resolve();
figma.ui.onmessage = (/** @type {any} */ message) => {
  queue = queue.then(() => handle(message)).catch((error) => {
    const text = error instanceof Error ? error.message : String(error);
    figma.ui.postMessage({ type: 'failed', text });
    figma.notify(`Anicon: ${text}`, { error: true });
  });
};
