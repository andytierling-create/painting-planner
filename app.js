{
const PHOTO_SIDE = 2600, WORK_SIDE = 1800; // kept larger than it is worked on, so a crop stays sharp
const LINE_COLOURS = [['White', '#ffffff'], ['Black', '#000000'], ['Red', '#e3262b'], ['Yellow', '#ffe100'], ['Blue', '#1f4fe0']];
const DEFAULTS = () => ({
  tab: 'grid', look: 'colour', mirror: false, flip: false,
  crop: null, shape: null, // crop: part of the photo to use, as fractions of the photo before turning
  grid: { on: true, numbers: false, fill: 'photo', square: true, long: 12, cols: 9, rows: 12, colour: '#ffffff', weight: 1 },
  colour: { on: false, n: 8 },
  values: { on: true, n: 5, isolate: null, squint: false, strength: 5 },
  dropper: null, kept: [],
});

let photo = null; // the photo as it was added, before mirroring or flipping
let project = null, picture = null, shown = null;
let target = null; // colour being mixed when it was picked from a swatch, not from under the dropper
const S = () => project.settings;


/* ---------- Saving ---------- */
let saveTimer = null;
function changed() { $('saved').textContent = ''; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500); }
async function flush() {
  if (!saveTimer || !project) return;
  clearTimeout(saveTimer); saveTimer = null;
  const p = project; p.updated = Date.now();
  try { await Store.save(p); if (project === p && !saveTimer) $('saved').textContent = await Store.persists() ? 'Saved' : 'Not saved'; }
  catch { toast('Your last change could not be saved. Check that your phone has free storage.'); }
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
const remember = id => { try { id ? localStorage.setItem('open-project', id) : localStorage.removeItem('open-project'); } catch {} };
const remembered = () => { try { return localStorage.getItem('open-project'); } catch { return null; } };

/* ---------- Home ---------- */
async function showHome() {
  Crop.close(); await flush();
  project = picture = shown = photo = null; remember(null);
  $('editor').hidden = true; $('home').hidden = false;
  const list = (await Store.list()).sort((a, b) => b.updated - a.updated);
  $('projects').className = list.length ? '' : 'empty';
  $('projects').replaceChildren(
    el('button', { id: 'new', textContent: list.length ? 'New project from a photo' : 'Choose a photo to start planning', onclick: () => $('file').click() }),
    el('button', { id: 'restyle', textContent: 'Turn a photo into my style', onclick: () => $('style-file').click() }),
    ...list.map(p => el('div', { className: 'project' },
      el('button', { className: 'open', label: 'Open ' + p.name, onclick: () => open(p) }, el('img', { src: p.thumb, alt: '' })),
      el('div', {}, el('b', { textContent: p.name }), el('button', { className: 'quiet del', textContent: 'Delete', label: 'Delete ' + p.name, onclick: () => askDelete(p) })))));
}
function askDelete(p) {
  $('confirm-text').textContent = `Delete “${p.name}”? This can’t be undone.`;
  $('confirm-yes').onclick = async () => { $('confirm').close(); await Store.remove(p.id); showHome(); };
  $('confirm').showModal();
}
$('confirm-no').onclick = () => $('confirm').close();

const toBlob = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));
function thumbnail(c) {
  const t = el('canvas', { width: 400, height: 400 }), k = Math.max(400 / c.width, 400 / c.height), x = t.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(c, (400 - c.width * k) / 2, (400 - c.height * k) / 2, c.width * k, c.height * k);
  return t.toDataURL('image/jpeg', 0.75);
}
$('file').onchange = async () => {
  const file = $('file').files[0]; $('file').value = '';
  if (!file) return;
  let canvas;
  try { canvas = await decode(file, PHOTO_SIDE); } catch { return toast('That file could not be opened as a photo. Try a JPEG or PNG.'); }
  const names = (await Store.list()).map(p => p.name); let i = names.length + 1;
  while (names.includes('Painting ' + i)) i++;
  const p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: 'Painting ' + i, created: Date.now(), updated: Date.now(), thumb: thumbnail(canvas), settings: DEFAULTS() };
  try { await Store.create(p, await (await toBlob(canvas, 0.92)).arrayBuffer()); }
  catch { return toast('There is not enough storage to save this photo. Delete an old project and try again.'); }
  navigator.storage?.persist?.().catch(() => {});
  open(p);
};

/* ---------- Editor ---------- */
async function open(p) {
  let canvas;
  try { canvas = await decode(new Blob([await Store.image(p.id)], { type: 'image/jpeg' }), PHOTO_SIDE); }
  catch { return toast('This project’s photo could not be opened.'); }
  project = p; const d = DEFAULTS(), s = p.settings;
  p.settings = { ...d, ...s, grid: { ...d.grid, ...s.grid }, colour: { ...d.colour, ...s.colour }, values: { ...d.values, ...s.values } };
  photo = canvas; orient(); target = null; remember(p.id);
  $('name').value = p.name; $('saved').textContent = '';
  $('home').hidden = true; $('editor').hidden = false; $('editor').classList.remove('wide'); Crop.close();
  size(); fit(); setTab(S().tab);
}
// The photo, or part of it, mirrored and flipped as set, at working size.
function turned(part) {
  const { mirror, flip } = S(), r = part || { x: 0, y: 0, w: 1, h: 1 }, w = r.w * photo.width, h = r.h * photo.height, k = Math.min(1, WORK_SIDE / Math.max(w, h));
  const c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.setTransform(mirror ? -1 : 1, 0, 0, flip ? -1 : 1, mirror ? c.width : 0, flip ? c.height : 0);
  x.drawImage(photo, r.x * photo.width, r.y * photo.height, w, h, 0, 0, c.width, c.height);
  return c;
}
// Between a crop on the original photo and the same crop on the turned one. It works both ways.
const turnRect = r => ({ ...r, x: S().mirror ? 1 - r.x - r.w : r.x, y: S().flip ? 1 - r.y - r.h : r.y });
$('crop').onclick = () => {
  $('editor').classList.remove('wide');
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === 'crop')); $('panel').scrollTop = 0;
  const whole = { x: 0, y: 0, w: 1, h: 1 }, before = S().crop ? turnRect(S().crop) : whole;
  Crop.open(turned(null), before, S().shape, (rect, shape) => {
    if (rect) edit(s => {
      const d = s.dropper; // keep the dropper on the same part of the photo, if it is still there
      if (d) { const x = (before.x + d.x * before.w - rect.x) / rect.w, y = (before.y + d.y * before.h - rect.y) / rect.h; s.dropper = x >= 0 && y >= 0 && x <= 1 && y <= 1 ? { x, y } : null; }
      s.crop = rect.w > 0.999 && rect.h > 0.999 ? null : turnRect(rect); s.shape = shape;
      orient(); project.thumb = thumbnail(picture.source); fit();
    });
    setTab(S().tab);
  });
};
// Everything else works from the turned photo, so averages, dropper and grid all follow it.
function orient() {
  const { mirror, flip, crop } = S();
  picture = new Picture(turned(crop));
  $('crop').setAttribute('aria-pressed', !!crop);
  $('mirror').setAttribute('aria-pressed', mirror); $('flip').setAttribute('aria-pressed', flip);
}
function turn(key) { // the dropper and the zoomed-in area stay on the same part of the picture
  edit(s => {
    s[key] = !s[key]; const d = s.dropper;
    if (key === 'mirror') { v.x = W - v.x - picture.w * v.k; if (d) d.x = 1 - d.x; } else { v.y = H - v.y - picture.h * v.k; if (d) d.y = 1 - d.y; }
    orient(); project.thumb = thumbnail(picture.source); shown = picture.render(s, s.look);
  });
}
$('mirror').onclick = () => turn('mirror'); $('flip').onclick = () => turn('flip');
$('back').onclick = showHome;
$('name').oninput = () => { project.name = $('name').value.trim() || 'Untitled'; changed(); };
$('name').onkeydown = e => { if (e.key === 'Enter') $('name').blur(); };
$('name').onblur = () => { if (project) $('name').value = project.name; };

function setTab(tab) {
  S().tab = tab;
  // Colour and Mix work on the colour picture, Values on the greyscale one. Grid keeps whichever you had.
  if (tab === 'values') S().look = 'values'; else if (tab !== 'grid') S().look = 'colour';
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === tab));
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
  $('panel').scrollTop = 0;
  if (tab === 'mix') placeDropper();
  update();
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  if (b.dataset.tab === S().tab) return $('editor').classList.toggle('wide'); // tap again for a bigger photo
  $('editor').classList.remove('wide'); setTab(b.dataset.tab);
});

let queued = false;
function update() { // recompute the picture at most once a frame
  if (queued) return; queued = true;
  requestAnimationFrame(() => {
    queued = false; if (!project) return;
    shown = picture.render(S(), S().look); panel(); draw();
  });
}
function edit(fn) { fn(S()); changed(); update(); }

/* ---------- Controls ---------- */
function slider(host, label, min, max, get, set) {
  const range = el('input', { type: 'range', min, max, step: 1, label }), out = el('output');
  const go = v => { v = Math.min(max, Math.max(min, v)); if (v !== get(S())) edit(s => set(s, v)); };
  range.oninput = () => go(+range.value);
  const row = el('div', { className: 'slider' }, el('span', { textContent: label }),
    el('button', { textContent: '−', label: `${label}: fewer`, onclick: () => go(get(S()) - 1) }), range,
    el('button', { textContent: '+', label: `${label}: more`, onclick: () => go(get(S()) + 1) }), out);
  host.append(row);
  return { row, sync: () => { range.value = out.textContent = get(S()); } };
}
const long = slider($('grid-sliders'), 'Long side', 1, 60, s => s.grid.long, (s, v) => { s.grid.long = v; });
const cols = slider($('grid-sliders'), 'Across', 1, 60, s => s.grid.cols, (s, v) => { s.grid.cols = v; });
const rows = slider($('grid-sliders'), 'Down', 1, 60, s => s.grid.rows, (s, v) => { s.grid.rows = v; });
const colours = slider($('simplify-slider'), 'Colours', 2, 32, s => s.colour.n, (s, v) => { s.colour.n = v; s.colour.on = true; });
const strength = slider($('squint-slider'), 'Strength', 1, 10, s => s.values.strength, (s, v) => { s.values.strength = v; });
const tones = slider($('values-slider'), 'Values', 2, 10, s => s.values.n, (s, v) => { s.values.n = v; s.values.on = true; s.values.isolate = null; });

const check = (id, get, set) => { $(id).onchange = () => edit(s => set(s, $(id).checked)); return () => { $(id).checked = get(S()); }; };
const seg = (id, get, set) => {
  const bs = [...$(id).children]; bs.forEach(b => b.onclick = () => edit(s => set(s, b.dataset.v)));
  return () => bs.forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(get(S()))));
};
$('grid-colour').append(...LINE_COLOURS.map(([n, c]) => { const b = el('button', { label: n + ' lines', style: `--c:${c}` }); b.dataset.v = c; return b; }));
const syncs = [
  check('grid-on', s => s.grid.on, (s, v) => { s.grid.on = v; }),
  check('grid-numbers', s => s.grid.numbers, (s, v) => { s.grid.numbers = v; }),
  check('simplify-on', s => s.colour.on, (s, v) => { s.colour.on = v; }),
  // Squint starts as smooth greys. Simplify values can then be turned on over it.
  check('squint-on', s => s.values.squint, (s, v) => { s.values.squint = v; s.values.isolate = null; if (v) s.values.on = false; }),
  check('values-on', s => s.values.on, (s, v) => { s.values.on = v; s.values.isolate = null; }),
  seg('grid-fill', s => s.grid.fill, (s, v) => { s.grid.fill = v; if (v === 'average') s.grid.on = true; }),
  seg('grid-square', s => s.grid.square, (s, v) => {
    if (v === 'false' && s.grid.square) Object.assign(s.grid, { cols: shown.grid.cols, rows: shown.grid.rows });
    s.grid.square = v === 'true';
  }),
  seg('grid-colour', s => s.grid.colour, (s, v) => { s.grid.colour = v; }),
  seg('grid-weight', s => s.grid.weight, (s, v) => { s.grid.weight = +v; }),
  long.sync, cols.sync, rows.sync, colours.sync, strength.sync, tones.sync,
];

function panel() {
  syncs.forEach(f => f());
  const s = S(), g = shown.grid;
  long.row.hidden = !s.grid.square; cols.row.hidden = rows.row.hidden = s.grid.square;
  $('grid-size').textContent = `${g.cols} across, ${g.rows} down`;
  if (s.tab === 'colour') {
    colours.row.classList.toggle('off', !s.colour.on);
    $('swatch-hint').textContent = s.colour.on ? 'Tap a colour to see how to mix it.' : 'Reduce the photo to a few flat colours, light to dark.';
    $('swatches').replaceChildren(...(shown.palette || []).map(c => el('button', {
      style: `background:${rgbCss(c.rgb)}`, label: `Mix ${Mix.rgbHex(c.rgb)}, ${Math.max(1, Math.round(c.share * 100))}% of the picture`,
      onclick: () => { target = c.rgb; setTab('mix'); },
    })));
  }
  if (s.tab === 'values') {
    strength.row.hidden = !s.values.squint;
    tones.row.classList.toggle('off', !s.values.on);
    const iso = s.values.isolate;
    $('isolate-hint').textContent = iso === null ? 'Tap a value to show it alone.' : 'Everything else is light red. Tap the value again to show all.';
    $('bands').replaceChildren(...shown.bands.map((v, i) => {
      const b = el('button', { textContent: i + 1, label: `Show only value ${i + 1} of ${shown.bands.length}, 1 is darkest`, style: `--c:rgb(${v},${v},${v});--t:${v > 120 ? '#000' : '#fff'}`,
        onclick: () => edit(s => { s.values.isolate = iso === i ? null : i; }) });
      b.setAttribute('aria-pressed', iso === i); return b;
    }));
  }
  if (s.tab === 'mix') recipe();
}

/* ---------- Mixing ---------- */
const currentColour = () => target || (S().dropper ? picture.sample(shown, S().dropper.x * picture.w, S().dropper.y * picture.h) : null);
function verdict(r, want) {
  if (r.error < 0.02) return 'Very close match.';
  const a = Mix.rgbLab(want), b = Mix.rgbLab(r.rgb), off = [];
  if (Math.abs(a[0] - b[0]) > 0.015) off.push(b[0] < a[0] ? 'darker' : 'lighter');
  const c = Math.hypot(b[1], b[2]) - Math.hypot(a[1], a[2]);
  if (Math.abs(c) > 0.015) off.push(c < 0 ? 'duller' : 'stronger');
  const how = off.length ? `a little ${off.join(' and ')}` : 'slightly different in hue';
  return r.error < 0.05 ? `Close match, ${how} than the photo.`.replace('hue than', 'hue from') : `Your paints can’t quite reach this. The nearest mix is ${off.length ? off.join(' and ') : 'a different hue'}.`;
}
const parts = n => n === 1 ? '1 part' : n + ' parts';
let lastMix = { key: '' }, alternative = 0;
function recipe() {
  const want = currentColour(), host = $('recipe'), mine = Paints.mine();
  if (!want) return;
  const manage = el('button', { className: 'quiet', textContent: 'My paints', onclick: openPaints });
  if (!mine.length) return host.replaceChildren(el('p', { textContent: 'Add the paints you own to see how to mix this colour.' }), manage);
  const key = want.join() + '|' + mine.map(p => p.id + p.hex + p.tint + p.strength).join();
  if (key !== lastMix.key) { lastMix = { key, list: Mix.solve(want, mine) }; alternative = 0; }
  const list = lastMix.list, r = list[alternative], total = r.items.reduce((s, i) => s + i.parts, 0);
  const text = c => Mix.rgbLab(c)[0] > 0.62 ? '#000' : '#fff', hex = Mix.rgbHex(want), kept = S().kept.includes(hex);
  host.replaceChildren(
    el('div', { className: 'pair' },
      el('span', { textContent: 'In the photo', style: `background:${rgbCss(want)};color:${text(want)}` }),
      el('span', { textContent: 'Your mix', style: `background:${rgbCss(r.rgb)};color:${text(r.rgb)}` })),
    el('div', { className: 'dabs' }, ...r.items.map(i => {
      const d = Math.max(9, Math.sqrt(i.parts / total) * 62);
      return el('figure', {}, el('div', {}, el('i', { className: 'dab', style: `width:${d}px;height:${d}px;background:${i.paint.hex}` })),
        el('figcaption', {}, el('b', { textContent: parts(i.parts) }), i.paint.name));
    })),
    el('p', { className: 'hint', textContent: verdict(r, want) }),
    el('div', { className: 'row' },
      el('button', { textContent: kept ? 'Remove from kept colours' : 'Keep this colour', onclick: () => {
        target = want; edit(s => { s.kept = kept ? s.kept.filter(k => k !== hex) : [...s.kept, hex]; }); } }), manage),
    ...(S().kept.length ? [el('div', { className: 'kept' }, ...S().kept.map(k => {
      const b = el('button', { style: `background:${k}`, label: 'Kept colour ' + k, onclick: () => { target = Mix.hexRgb(k); update(); } });
      b.setAttribute('aria-pressed', k === hex); return b;
    }))] : []),
    ...(list.length > 1 ? [el('div', { className: 'others' }, ...list.map((o, i) => [o, i]).filter(([, i]) => i !== alternative).map(([o, i]) =>
      el('button', { onclick: () => { alternative = i; recipe(); $('panel').scrollTop = 0; } },
        el('i', { style: `background:${rgbCss(o.rgb)}` }), 'Or ' + o.items.map(x => `${x.parts} ${x.paint.name}`).join(', '))))] : []));
}

/* ---------- Paints ---------- */
const openPaints = () => Paints.open();
$('home-paints').onclick = openPaints;
Paints.onchange = () => { if (project) update(); };

/* ---------- View: zoom, pan, grid, dropper ---------- */
const view = $('view'), ctx = view.getContext('2d');
let W = 0, H = 0, dpr = 1, v = { k: 1, x: 0, y: 0 }; // photo pixel p sits at p * k + x on screen
const fitScale = () => Math.min((W - 16) / picture.w, (H - 16) / picture.h);
function size() { const r = $('stage').getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(3, devicePixelRatio || 1); view.width = Math.round(W * dpr); view.height = Math.round(H * dpr); }
function fit() { const k = fitScale(); v = { k, x: (W - picture.w * k) / 2, y: (H - picture.h * k) / 2 }; }
function clamp() { // keep the photo on screen, and centred when it is smaller than the view
  for (const [a, n, m] of [['x', picture.w, W], ['y', picture.h, H]]) {
    const len = n * v.k; v[a] = len <= m - 16 ? (m - len) / 2 : Math.min(8, Math.max(m - len - 8, v[a]));
  }
}
function zoom(f, cx = W / 2, cy = H / 2) {
  const lo = fitScale(), k = Math.min(lo * 40, Math.max(lo, v.k * f)); f = k / v.k;
  v = { k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f }; clamp(); draw();
}
new ResizeObserver(() => {
  if (!picture) return;
  const wasFit = Math.abs(v.k - fitScale()) < 1e-6, cx = (W / 2 - v.x) / v.k, cy = (H / 2 - v.y) / v.k;
  size(); if (!W || !H) return;
  if (wasFit || v.k < fitScale()) fit(); else { v.x = W / 2 - cx * v.k; v.y = H / 2 - cy * v.k; clamp(); }
  paint();
}).observe($('stage'));

let drawing = false;
function draw() { if (!drawing) { drawing = true; requestAnimationFrame(() => { drawing = false; paint(); }); } }
function paint() {
  if (!shown || !W) return;
  const g = shown.grid, s = S(), pw = picture.w, ph = picture.h;
  // Cell fills and lines share these rounded edges, so they stay locked together at every zoom.
  const X = i => Math.round((v.x + Math.min(pw, i * g.cw) * v.k) * dpr), Y = i => Math.round((v.y + Math.min(ph, i * g.ch) * v.k) * dpr);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, view.width, view.height);
  if (shown.cells) {
    const c = shown.cells;
    for (let r = 0, i = 0; r < g.rows; r++) for (let q = 0; q < g.cols; q++, i += 3) {
      const x = X(q), y = Y(r); ctx.fillStyle = `rgb(${c[i]},${c[i + 1]},${c[i + 2]})`; ctx.fillRect(x, y, X(q + 1) - x, Y(r + 1) - y);
    }
  } else {
    ctx.imageSmoothingEnabled = v.k * dpr < 4; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shown.canvas, X(0), Y(0), X(g.cols) - X(0), Y(g.rows) - Y(0));
  }
  if (s.grid.on) {
    const t = Math.max(1, Math.round(s.grid.weight * dpr)), top = Y(0), left = X(0), bottom = Y(g.rows), right = X(g.cols), o = t >> 1;
    ctx.fillStyle = s.grid.colour;
    for (let q = 0; q <= g.cols; q++) ctx.fillRect(X(q) - o, top, t, bottom - top);
    for (let r = 0; r <= g.rows; r++) ctx.fillRect(left, Y(r) - o, right - left, t);
    if (s.grid.numbers) numbers(g, X, Y);
  }
  if (s.tab === 'mix' && s.dropper && !target) dropper();
}
function numbers(g, X, Y) { // along the top and left, staying in sight as you zoom in
  ctx.font = `600 ${11 * dpr}px Familjen, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const side = 18 * dpr, tag = (n, x, y) => {
    ctx.fillStyle = 'rgba(28,28,27,.8)'; ctx.fillRect(x - side / 2, y - side / 2, side, side); ctx.fillStyle = '#fff'; ctx.fillText(n, x, y);
  };
  const every = px => [1, 2, 5, 10, 20].find(n => n * px >= side * 1.15) || 60;
  const ex = every(g.cw * v.k * dpr), ey = every(g.ch * v.k * dpr), ty = Math.max(side / 2, Y(0) + side / 2), lx = Math.max(side / 2, X(0) + side / 2);
  for (let q = 0; q < g.cols; q++) if (q === 0 || (q + 1) % ex === 0) { const x = (X(q) + X(q + 1)) / 2; if (x > lx + side || q === 0) tag(q + 1, x, ty); }
  for (let r = 1; r < g.rows; r++) if ((r + 1) % ey === 0) { const y = (Y(r) + Y(r + 1)) / 2; if (y > ty + side) tag(r + 1, lx, y); }
}
function dropper() {
  const x = (v.x + S().dropper.x * picture.w * v.k) * dpr, y = (v.y + S().dropper.y * picture.h * v.k) * dpr, r = 24 * dpr;
  const ring = (rad, w, c) => { ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.lineWidth = w * dpr; ctx.strokeStyle = c; ctx.stroke(); };
  ring(r, 14, '#fff'); ring(r, 11, rgbCss(currentColour())); ring(r + 7.5 * dpr, 1, '#000'); ring(r - 7.5 * dpr, 1, '#000');
  ring(3 * dpr, 3, '#fff'); ring(3 * dpr, 1, '#000');
}
function moveDropper(px, py) {
  target = null;
  S().dropper = { x: Math.min(1, Math.max(0, px / picture.w)), y: Math.min(1, Math.max(0, py / picture.h)) };
  changed(); mixSoon();
}
let mixing = false;
function mixSoon() { if (!mixing) { mixing = true; requestAnimationFrame(() => { mixing = false; if (project && S().tab === 'mix') { recipe(); paint(); } }); } }
function placeDropper() { // bring it into view if it was left outside
  const d = S().dropper, x = d && v.x + d.x * picture.w * v.k, y = d && v.y + d.y * picture.h * v.k;
  if (!d || x < 0 || y < 0 || x > W || y > H) S().dropper = { x: Math.min(1, Math.max(0, (W / 2 - v.x) / v.k / picture.w)), y: Math.min(1, Math.max(0, (H / 2 - v.y) / v.k / picture.h)) };
}

const fingers = new Map(); let gesture = null, lastTap = { t: 0 };
const at = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
view.onpointerdown = e => {
  try { view.setPointerCapture(e.pointerId); } catch {}
  const p = at(e); fingers.set(e.pointerId, p);
  if (fingers.size === 1) {
    gesture = { kind: S().tab === 'mix' ? 'drop' : 'pan', start: p, moved: false, mouse: e.pointerType === 'mouse' };
    if (gesture.kind === 'drop' && gesture.mouse) moveDropper((p.x - v.x) / v.k, (p.y - v.y) / v.k);
  } else gesture = { kind: 'pinch' };
};
view.onpointermove = e => {
  const old = fingers.get(e.pointerId); if (!old || !gesture) return;
  const p = at(e);
  if (gesture.kind === 'pinch') {
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const m0 = { x: (old.x + other.x) / 2, y: (old.y + other.y) / 2 }, m1 = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
      v.x += m1.x - m0.x; v.y += m1.y - m0.y;
      zoom(Math.hypot(p.x - other.x, p.y - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y)), m1.x, m1.y);
    }
  } else {
    if (!gesture.moved && Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) < 5) return;
    const dx = p.x - (gesture.moved ? old.x : gesture.start.x), dy = p.y - (gesture.moved ? old.y : gesture.start.y); gesture.moved = true;
    if (gesture.kind === 'pan') { v.x += dx; v.y += dy; clamp(); draw(); }
    else if (gesture.mouse) moveDropper((p.x - v.x) / v.k, (p.y - v.y) / v.k);
    else { // by touch the dropper moves with the finger but not under it, so you can see what it is on
      const d = S().dropper; moveDropper(d.x * picture.w + dx / v.k, d.y * picture.h + dy / v.k);
    }
  }
  fingers.set(e.pointerId, p);
};
const lift = e => {
  if (!fingers.delete(e.pointerId) || !gesture) return;
  if (e.type === 'pointerup' && !gesture.moved && gesture.kind !== 'pinch' && gesture.kind !== 'rest') {
    const p = gesture.start, now = Date.now();
    if (gesture.kind === 'drop') moveDropper((p.x - v.x) / v.k, (p.y - v.y) / v.k);
    else if (now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) { lastTap.t = 0; if (v.k > fitScale() * 1.05) { fit(); draw(); } else zoom(3, p.x, p.y); }
    else lastTap = { t: now, ...p };
  }
  gesture = fingers.size ? { kind: fingers.size > 1 ? 'pinch' : 'rest', moved: true } : null; // the last finger after a pinch does nothing
};
view.onpointerup = view.onpointercancel = lift;
view.addEventListener('wheel', e => {
  e.preventDefault(); const p = at(e);
  if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.01), p.x, p.y); else { v.x -= e.deltaX; v.y -= e.deltaY; clamp(); draw(); }
}, { passive: false });
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault()); // stop Safari zooming the whole page
view.onkeydown = e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4);
  else if (d) { e.preventDefault(); if (S().tab === 'mix') moveDropper(S().dropper.x * picture.w + d[0] * 4 / v.k, S().dropper.y * picture.h + d[1] * 4 / v.k); else { v.x -= d[0] * 40; v.y -= d[1] * 40; clamp(); draw(); } }
};
$('zoom-in').onclick = () => zoom(1.6); $('zoom-out').onclick = () => zoom(1 / 1.6); $('zoom-fit').onclick = () => { fit(); draw(); };

/* ---------- Start ---------- */
(async () => {
  await Paints.load();
  $('storage-note').hidden = await Store.persists();
  const id = remembered(), last = id && (await Store.list().catch(() => [])).find(p => p.id === id);
  await showHome(); if (last) await open(last);
})();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // A Home Screen app can stay open for days, so look for a new version each time it comes back, and move to it.
  let returned = false, outdated = false, picking = false;
  const refresh = async () => {
    if (!outdated || !returned || document.querySelector('dialog[open]') || $('editor').classList.contains('cropping')) return; // not in the middle of something
    await flush(); location.reload(); // an open project opens again by itself
  };
  document.addEventListener('click', e => { if (e.target.type === 'file') picking = true; }, true);
  navigator.serviceWorker.addEventListener('controllerchange', () => { outdated = true; refresh(); });
  navigator.serviceWorker.register('sw.js').then(r => {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (picking) { picking = false; return; } // back from choosing a photo, which is about to open
      returned = true; refresh(); r.update().catch(() => {});
    });
  }).catch(() => {});
}
}
