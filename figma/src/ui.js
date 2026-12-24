// Anicon for Figma, the panel. Search every icon, hover one to see it move, click or drag
// it to put its artwork on the canvas. A second view builds the whole set as components
// (the "Build the icon library in this file" command).
//
// The build (scripts/build.mjs) puts this file in one script with the library's own
// renderer (Runtime), the static export (Static) and the icon data, so the panel draws
// an icon the way the library does and inserts the artwork the library ships.

async function unpack(base64) {
  if (typeof DecompressionStream !== 'function') throw new Error('this version of Figma is too old to read the icons');
  const bytes = Uint8Array.from(atob(base64.trim()), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

async function panel(Runtime, Static) {
  const $ = (selector) => document.querySelector(selector);
  const post = (message) => parent.postMessage({ pluginMessage: message }, '*');
  const data = await unpack($('#data').textContent);
  const counted = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'icon' : 'icons'}`;
  const SIZES = [16, 20, 24, 32, 40, 48, 64, 96];
  const state = { q: '', category: '', size: 24, stroke: 2, color: '#000000' };

  const all = data.icons.map(({ icon, categories, tags, aliases, title }) => ({
    name: icon.name,
    icon,
    title: title || icon.name,
    motion: icon.motion,
    tags,
    categories,
    kind: icon.toggle ? 'toggle' : categories.includes('brands') ? 'brand' : 'outline',
    haystack: [icon.name, icon.motion, ...tags, ...aliases, ...categories].join(' ').toLowerCase(),
  }));
  const byName = new Map(all.map((entry) => [entry.name, entry]));
  // The artwork that goes on the canvas: static, in the size, colour and stroke chosen.
  const artwork = (entry, opts = {}) => Static.staticSvg(entry.icon, { size: state.size, color: state.color, strokeWidth: state.stroke, ...opts });

  // ---- the grid -------------------------------------------------------------
  // One tile per icon. Seven thousand tiles are more than a panel can carry, so only the
  // rows in and around the view are in the document. The grid keeps the height of the
  // whole list, and its top padding stands in for the rows above the ones drawn.
  const scroller = $('#scroll');
  const grid = $('#grid');
  const SPARE = 240; // px of rows kept ready above the view, and as much below
  let shown = all; // the icons that match the search and the category
  let from = 0; // tiles exist for shown[from] to shown[to - 1]
  let to = 0;
  let shape; // { cols, pitch, gap }: the grid as the browser laid it out

  function makeTile(entry) {
    const tile = document.createElement('button');
    tile.className = 'tile ani-trigger';
    tile.draggable = true;
    tile.dataset.name = entry.name;
    tile.setAttribute('aria-label', entry.title);
    tile.append(Runtime.createElement(entry.icon, { size: 24, strokeWidth: state.stroke, click: false }));
    return tile;
  }

  // Columns and row height as the browser resolved them. Tiles are square (ui.css), so a
  // row is as tall as a column is wide.
  function readShape() {
    const style = getComputedStyle(grid);
    const tracks = style.gridTemplateColumns.split(' ');
    const gap = parseFloat(style.rowGap) || 0;
    return { cols: tracks.length, pitch: parseFloat(tracks[0]) + gap, gap };
  }

  // Make the tiles match shown[a] to shown[b - 1]; the tiles that stay are left alone.
  function draw(a, b) {
    while (from < to && from < a) { grid.firstElementChild.remove(); from++; }
    while (to > from && to > b) { grid.lastElementChild.remove(); to--; }
    if (from === to) from = to = a;
    if (a < from) { grid.prepend(...shown.slice(a, from).map(makeTile)); from = a; }
    if (b > to) { grid.append(...shown.slice(to, b).map(makeTile)); to = b; }
  }

  // Draw the rows the view is at. Runs on every scroll, and changes the panel only when
  // a row comes into reach or goes out of it.
  function showRows(again) {
    const { cols, pitch } = shape;
    const rows = Math.ceil(shown.length / cols);
    const place = scroller.scrollTop;
    const spare = Math.ceil(SPARE / pitch);
    const first = Math.min(rows, Math.max(0, Math.floor(place / pitch) - spare));
    const last = Math.min(rows, Math.max(first, Math.ceil((place + scroller.clientHeight) / pitch) + spare));
    const a = first * cols;
    const b = Math.min(shown.length, last * cols);
    if (!again && a === from && b === to) return;
    draw(a, b);
    grid.style.paddingTop = a < b ? `${first * pitch}px` : '';
  }

  // A new list: the tiles start over, from the first icon.
  function startList() {
    shape = readShape();
    grid.replaceChildren();
    grid.style.paddingTop = '';
    from = to = 0;
    const rows = Math.ceil(shown.length / shape.cols);
    grid.style.height = rows ? `${rows * shape.pitch - shape.gap}px` : '';
    scroller.scrollTop = 0;
    showRows(true);
  }

  function applyFilter() {
    const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    shown = all.filter((entry) => (!state.category || entry.categories.includes(state.category)) && terms.every((t) => entry.haystack.includes(t)));
    $('#count').textContent = counted(shown.length);
    $('#empty').hidden = shown.length > 0;
    startList();
  }

  scroller.addEventListener('scroll', () => showRows(), { passive: true });
  addEventListener('resize', () => { if (!$('#browse').hidden) startList(); });

  // ---- the status line --------------------------------------------------------
  const status = $('#status');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hint = still ? 'Click to insert, drag to place. Previews are off: reduced motion.' : 'Hover to preview, click to insert, drag to place';
  function say(strong, rest = '') {
    const b = document.createElement('b');
    b.textContent = strong;
    status.replaceChildren(b, rest);
  }
  const describe = (entry) => say(entry.name, entry.kind === 'toggle' ? ` · toggle: ${entry.title.toLowerCase()}` : ` · ${entry.motion}`);
  const rest = () => { status.textContent = hint; };
  const tileOf = (event) => event.target.closest && event.target.closest('.tile');

  // Hover and focus name the icon. Its motion plays through the stylesheet alone; a
  // toggle has no hover motion, so it is switched on for as long as the pointer stays.
  function enter(tile) {
    const entry = byName.get(tile.dataset.name);
    describe(entry);
    if (entry.kind === 'toggle') Runtime.setState(tile.firstElementChild, true);
  }
  function leave(tile) {
    const entry = byName.get(tile.dataset.name);
    if (entry.kind === 'toggle') Runtime.setState(tile.firstElementChild, false);
    rest();
  }
  grid.addEventListener('mouseover', (e) => { const tile = tileOf(e); if (tile && !tile.contains(e.relatedTarget)) enter(tile); });
  grid.addEventListener('mouseout', (e) => { const tile = tileOf(e); if (tile && !tile.contains(e.relatedTarget)) leave(tile); });
  grid.addEventListener('focusin', (e) => { const tile = tileOf(e); if (tile) describe(byName.get(tile.dataset.name)); });

  // ---- putting an icon on the canvas ------------------------------------------
  const insert = (entry) => post({ type: 'insert', name: entry.name, svg: artwork(entry) });
  grid.addEventListener('click', (e) => { const tile = tileOf(e); if (tile) insert(byName.get(tile.dataset.name)); });

  // A drag out of the panel. Figma turns this message into a drop on the canvas, at the
  // point where the pointer was let go.
  grid.addEventListener('dragstart', (e) => {
    const tile = tileOf(e);
    if (!tile) return;
    e.dataTransfer.setData('text/plain', tile.dataset.name);
    e.dataTransfer.effectAllowed = 'copy';
  });
  grid.addEventListener('dragend', (e) => {
    const tile = tileOf(e);
    if (!tile || e.view.length === 0) return; // let go inside the panel: no drop
    const entry = byName.get(tile.dataset.name);
    const svg = artwork(entry);
    parent.postMessage({ pluginDrop: { clientX: e.clientX, clientY: e.clientY, files: [new File([svg], `${entry.name}.svg`, { type: 'image/svg+xml' })], dropMetadata: { anicon: entry.name, svg } } }, '*');
  });

  function landed(name) {
    say(name, ' added');
    const tile = [...grid.children].find((t) => t.dataset.name === name);
    if (!tile) return;
    tile.classList.remove('added');
    void tile.offsetWidth; // so a second click on the same icon flashes again
    tile.classList.add('added');
  }
  grid.addEventListener('animationend', (e) => { if (e.animationName === 'added') e.target.classList.remove('added'); });

  // ---- search, category and the options ---------------------------------------
  for (const size of SIZES) $('#size').append(new Option(String(size), String(size)));
  const inCategory = {};
  for (const entry of all) for (const c of entry.categories) inCategory[c] = (inCategory[c] || 0) + 1;
  for (const c of [...data.categories].sort((a, b) => a.title.localeCompare(b.title))) {
    if (inCategory[c.name]) $('#category').append(new Option(`${c.title} (${inCategory[c.name]})`, c.name));
  }
  $('#q').placeholder = `Search ${counted(all.length)}`;
  // The panel may not load anything from the network, so Figma opens the link.
  $('#licenses').href = data.licensesUrl;
  $('#licenses').addEventListener('click', (e) => { e.preventDefault(); post({ type: 'open', url: data.licensesUrl }); });

  function showOptions() {
    $('#size').value = String(state.size);
    $('#stroke').value = String(state.stroke);
    $('#stroke-out').textContent = String(state.stroke);
    $('#color').value = state.color;
    for (const tile of grid.children) tile.firstElementChild.setAttribute('stroke-width', state.stroke);
  }
  const keep = () => { showOptions(); post({ type: 'options', options: { size: state.size, stroke: state.stroke, color: state.color } }); };
  $('#q').addEventListener('input', (e) => { state.q = e.target.value; applyFilter(); });
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && shown.length) insert(shown[0]); });
  $('#category').addEventListener('change', (e) => { state.category = e.target.value; applyFilter(); });
  $('#size').addEventListener('change', (e) => { state.size = Number(e.target.value); keep(); });
  $('#stroke').addEventListener('input', (e) => { state.stroke = Number(e.target.value); keep(); });
  $('#color').addEventListener('input', (e) => { state.color = e.target.value; keep(); });

  // What was chosen last time, if it still makes sense.
  function restore(options) {
    if (!options) return;
    if (SIZES.includes(options.size)) state.size = options.size;
    if (options.stroke >= 1 && options.stroke <= 3) state.stroke = options.stroke;
    if (/^#[0-9a-f]{6}$/i.test(options.color)) state.color = options.color;
  }

  function browse() {
    $('#library').hidden = true;
    $('#browse').hidden = false;
    showOptions();
    rest();
    applyFilter();
    $('#q').focus();
  }

  // ---- the component library --------------------------------------------------
  // Every icon as a component: a page for each letter, then the brand logos and the
  // toggles. The icons go to the document a few dozen at a time, and the next batch
  // waits for the answer to the last, so Figma stays responsive and can be stopped.
  const BATCH = 40;
  // Names as the set has them today: an older name of an icon is not in byName.
  const COVER = ['bell', 'heart', 'star', 'rocket', 'camera', 'send', 'sparkles', 'trophy', 'zap', 'map-pin', 'lightbulb', 'gem', 'crown', 'coins', 'eighth-notes', 'cloud-sun', 'gift', 'flame', 'compass', 'palette', 'person-cycling', 'umbrella', 'leaf', 'globe'];
  const pageOf = (entry) => (entry.kind === 'brand' ? 'Brands' : entry.kind === 'toggle' ? 'Toggles' : entry.name[0].toUpperCase());
  const last = (page) => (page === 'Brands' ? 1 : page === 'Toggles' ? 2 : 0);
  let queue = null; // batches still to send
  let finish = null; // the message that closes the build
  let stopped = false;

  const libraryIcon = (entry) => ({
    name: entry.name,
    svg: artwork(entry, { size: 24, color: '#000000', strokeWidth: 2 }),
    description: [
      entry.kind === 'toggle' ? `${entry.title}. A two-state toggle, drawn switched off.` : entry.kind === 'brand' ? `${entry.title} logo.` : '',
      entry.kind === 'toggle' ? 'Animated in code: switches on click.' : `Animated in code: ${entry.motion}.`,
      entry.tags.length ? `Tags: ${entry.tags.join(', ')}` : '',
    ].filter(Boolean).join('\n'),
    link: `${data.site}?icon=${encodeURIComponent(entry.name)}`,
  });

  function plan() {
    const groups = new Map();
    for (const entry of all) {
      const page = pageOf(entry);
      if (!groups.has(page)) groups.set(page, []);
      groups.get(page).push(entry);
    }
    const order = [...groups.keys()].sort((a, b) => last(a) - last(b) || a.localeCompare(b));
    return { groups, order };
  }

  function buildLibrary() {
    const { groups, order } = plan();
    queue = [];
    for (const page of order) {
      const entries = groups.get(page);
      for (let offset = 0; offset < entries.length; offset += BATCH) queue.push({ page, offset, entries: entries.slice(offset, offset + BATCH) });
    }
    finish = {
      type: 'library-finish',
      pages: order.map((name) => ({ name, count: groups.get(name).length })),
      cover: {
        title: 'Anicon',
        lines: [`${all.length.toLocaleString('en-US')} free animated icons.`, 'Components here. Motion in code.'],
        note: data.site.replace(/^https?:\/\//, '').replace(/\/$/, ''),
        mark: artwork(byName.get('zap') || all[0], { size: 100, color: '#ffffff', strokeWidth: 2.2 }),
        icons: COVER.filter((name) => byName.has(name)).map((name) => artwork(byName.get(name), { size: 72, color: '#18181b', strokeWidth: 2 })),
      },
      about: {
        title: 'Anicon',
        body: [
          `Anicon is a free library of ${all.length.toLocaleString('en-US')} animated icons. In this file every icon is a component, drawn as it rests. In code the same icon moves on hover or click.`,
          'To use an icon, drag its component from the Assets panel. The component name is the icon name, so a developer can find the same icon in code.',
          `Developers: npm install anicon, or copy the code for any icon from ${data.site}`,
          'The library is MIT licensed. The icon artwork is used under the licenses below. Brand logos are trademarks of their owners.',
        ].join('\n\n'),
        licenses: data.licenses,
      },
    };
    stopped = false;
    $('#library-build').hidden = true;
    $('#library-browse').hidden = true;
    $('#library-stop').hidden = false;
    $('#library-progress').hidden = false;
    $('#library-status').className = 'muted';
    progress(0);
    next();
  }

  function next() {
    if (stopped) return;
    const batch = queue.shift();
    post(batch ? { type: 'library-batch', page: batch.page, offset: batch.offset, items: batch.entries.map(libraryIcon) } : finish);
  }

  function progress(done) {
    $('#library-bar').style.width = `${(100 * done) / all.length}%`;
    $('#library-status').textContent = done < all.length ? `${done.toLocaleString('en-US')} of ${counted(all.length)}` : 'Adding the cover and the licenses…';
  }

  function closeBuild(text, failed) {
    $('#library-stop').hidden = true;
    $('#library-browse').hidden = false;
    $('#library-status').textContent = text;
    $('#library-status').className = failed ? 'failed' : 'muted';
  }

  function library(blank) {
    const { order } = plan();
    $('#browse').hidden = true;
    $('#library').hidden = false;
    $('#library-about').textContent = `This adds ${counted(all.length)} to this file as components: ${order.length} pages in alphabetical order, a cover and the artwork licenses. You can stop it at any time. Afterwards, publish the file as a library for your team or to the Community.`;
    $('#library-warning').hidden = blank;
  }
  $('#library-build').addEventListener('click', buildLibrary);
  $('#library-browse').addEventListener('click', browse);
  $('#library-stop').addEventListener('click', () => {
    stopped = true;
    post({ type: 'library-stop' });
    closeBuild('Stopped. The components added so far are in the file.');
  });

  // ---- messages from the document side ------------------------------------------
  addEventListener('message', (event) => {
    const message = event.data && event.data.pluginMessage;
    if (!message) return;
    if (message.type === 'start') {
      restore(message.options);
      $('#loading').hidden = true;
      if (message.command === 'library') library(message.blank);
      else browse();
    } else if (message.type === 'inserted') landed(message.name);
    else if (message.type === 'library-progress') { if (!stopped) { progress(message.done); next(); } } // after a stop, the answer to the last batch changes nothing
    else if (message.type === 'library-done') closeBuild(`Done. ${message.components.toLocaleString('en-US')} components on ${message.pages} pages, with a cover and the licenses.`);
    else if (message.type === 'failed') {
      if (queue && !$('#library').hidden) { stopped = true; closeBuild(`Stopped: ${message.text}`, true); } else say('Could not do that', `: ${message.text}`);
    }
  });
  post({ type: 'ready' });
}

function start(Runtime, Static) {
  panel(Runtime, Static).catch((error) => {
    const note = document.querySelector('#loading');
    note.hidden = false;
    note.textContent = `Anicon could not start: ${error.message}`;
  });
}
