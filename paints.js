// The paints you own: the list, adding them from a photo of painted squares, and editing one.
const Paints = (() => {
  // owned: ids. custom: paints not in the list. edits: a listed paint's own colour, by id.
  let data = { owned: Mix.STARTER.slice(), custom: [], edits: {} };
  const tintOf = id => Mix.LIBRARY.find(p => p.id === id)?.tint;
  const all = () => [...data.custom.map(p => p.like ? { ...p, tint: tintOf(p.like) } : p), ...Mix.LIBRARY.map(p => ({ ...p, ...data.edits[p.id], listed: true }))];
  const mine = () => all().filter(p => data.owned.includes(p.id));
  const api = { mine, load, open, onchange: () => {} };

  async function load() { try { const p = await Store.get('paints'); if (p) data = { edits: {}, ...p }; } catch {} }
  async function save() {
    api.onchange(); list();
    try { await Store.set('paints', data); } catch { toast('Your paints could not be saved. Check that your phone has free storage.'); }
  }
  const own = id => { if (!data.owned.includes(id)) data.owned.push(id); };

  // Adds or updates by name. A name that is in the list updates that paint, so it keeps its known strength in mixes.
  function put(name, hex, strength = 1) {
    const p = Swatch.listed(name);
    if (p) { data.edits[p.id] = { hex }; own(p.id); return; }
    const like = Swatch.similar(name)?.id, same = data.custom.find(c => Swatch.plain(c.name) === Swatch.plain(name));
    if (same) { Object.assign(same, { name, hex, strength, like }); own(same.id); return; }
    const id = 'own-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    data.custom.unshift({ id, name, hex, strength, like }); own(id);
  }

  /* ---------- List ---------- */
  function open() { list(); $('paints').showModal(); $('paints').scrollTop = 0; }
  function title() { $('paints-title').textContent = `My paints (${mine().length})`; }
  function list() {
    title();
    const ps = all(), first = p => data.owned.includes(p.id) ? 0 : 1;
    $('paint-list').replaceChildren(...ps.sort((a, b) => first(a) - first(b)).map(p => el('div', { className: 'paint' },
      el('label', {},
        el('input', { type: 'checkbox', checked: data.owned.includes(p.id), onchange: e => {
          data.owned = e.target.checked ? [...data.owned, p.id] : data.owned.filter(i => i !== p.id);
          title(); api.onchange(); Store.set('paints', data).catch(() => toast('Your paints could not be saved.')); } }),
        el('span', { className: 'dab', style: `background:${p.hex}` }),
        el('span', {}, p.name, el('small', { textContent: !p.listed ? 'Added by you' : data.edits[p.id] ? 'Your own colour' : p.pigment }))),
      el('button', { className: 'quiet', textContent: 'Edit', label: 'Edit ' + p.name, onclick: () => edit(p) }))));
  }
  $('paints-done').onclick = () => $('paints').close();
  $('paint-names').append(...Mix.LIBRARY.map(p => el('option', { value: p.name })));

  /* ---------- Edit one ---------- */
  let editing = null;
  function edit(p) {
    editing = p;
    $('edit-title').textContent = p ? 'Edit paint' : 'Add a paint';
    $('edit-name').value = p ? p.name : '';
    $('edit-colour').value = p ? p.hex : '#a03050';
    $('edit-strength').value = String(p?.strength || 1); $('edit-strength-row').hidden = !!(p?.listed || p?.like);
    $('edit-remove').hidden = !p || (p.listed && !data.edits[p.id]);
    $('edit-remove').textContent = p?.listed ? 'Use typical colour' : 'Remove paint';
    $('edit').showModal();
  }
  $('add-start').onclick = () => edit(null);
  $('edit-cancel').onclick = () => $('edit').close();
  $('edit-remove').onclick = () => {
    if (editing.listed) delete data.edits[editing.id];
    else { data.custom = data.custom.filter(c => c.id !== editing.id); data.owned = data.owned.filter(i => i !== editing.id); }
    $('edit').close(); save();
  };
  $('edit-form').onsubmit = e => {
    e.preventDefault(); const name = $('edit-name').value.trim(), hex = $('edit-colour').value, strength = +$('edit-strength').value;
    if (!name) return;
    const renamed = editing && Swatch.plain(name) !== Swatch.plain(editing.name);
    if (editing && renamed) {
      const clash = all().find(p => p.id !== editing.id && Swatch.plain(p.name) === Swatch.plain(name));
      if (clash) return toast(`You already have ${clash.name} in the list. Edit that one, or use a different name.`);
    }
    if (editing?.listed && renamed) { // becomes your own paint, keeping the listed one's strength in mixes
      const id = 'own-' + Date.now().toString(36);
      data.custom.unshift({ id, name, hex, strength: 1, like: editing.id }); data.owned = [...data.owned.filter(i => i !== editing.id), id]; delete data.edits[editing.id];
    } else if (editing?.listed) { if (hex !== editing.hex) data.edits[editing.id] = { hex }; own(editing.id); }
    else if (editing) {
      Object.assign(data.custom.find(c => c.id === editing.id), { name, hex, strength, like: Swatch.similar(name)?.id || editing.like });
    } else put(name, hex, strength);
    $('edit').close(); save();
  };

  /* ---------- From a photo ---------- */
  let scan = null; // { canvas, photo, items: [{ box, hex, name, check, strip }], pick, single }
  let single = false;
  const choose = one => { single = one; $('swatch-file').click(); };
  $('scan-start').onclick = () => choose(false);
  $('edit-photo').onclick = () => choose(true);
  $('swatch-file').onchange = async () => {
    const file = $('swatch-file').files[0]; $('swatch-file').value = ''; if (!file) return;
    let canvas; try { canvas = await decode(file, 2600); } catch { return toast('That file could not be opened as a photo. Try a JPEG or PNG.'); }
    let boxes = Swatch.find(canvas);
    const none = !boxes.length;
    if (none) { const s = Math.min(canvas.width, canvas.height) * 0.3; boxes = [{ x: (canvas.width - s) / 2, y: (canvas.height - s) / 2, w: s, h: s, placed: true }]; }
    const me = scan = { canvas, photo: Swatch.read(canvas), items: boxes.map(box => ({ box, name: '' })), pick: 0, single };
    if (single) me.pick = boxes.indexOf(boxes.reduce((a, b) => b.w * b.h > a.w * a.h ? b : a));
    $('scan-title').textContent = single ? 'Pick the colour' : 'Check the paints';
    $('scan-hint').textContent = none ? 'No separate square stood out. Tap the middle of the paint in the photo.'
      : single ? 'Tap a different square if this is the wrong one.' : 'Tap any square that was missed. White paint usually needs this.';
    $('scan-status').textContent = ''; $('scan-paper').checked = true; $('scan').showModal(); $('scan').scrollTop = 0;
    measure(); rows(); drawScan();
    if (!single) await names(me, me.items);
  };
  const measure = () => scan.items.forEach(i => { i.hex = Swatch.colour(scan.photo, i.box, $('scan-paper').checked); });
  $('scan-paper').onchange = () => { measure(); rows(); drawScan(); };

  async function names(me, items) {
    for (const [n, i] of items.entries()) {
      if (scan !== me) return;
      $('scan-status').textContent = items.length > 1 ? `Reading names, ${n + 1} of ${items.length}` : 'Reading the name';
      try {
        const r = await Swatch.readName(i.strip); if (scan !== me) return;
        if (i.typed || !me.items.includes(i)) continue;
        const g = Swatch.guess(r.text, i.hex, r.sureness); i.name = g.name; i.check = !!g.name && !g.sure;
        i.input.value = g.name; note(i);
      } catch { if (scan === me) $('scan-status').textContent = 'The names could not be read, so type them in. Reading needs a connection the first time.'; return; }
    }
    if (scan === me) { $('scan-status').textContent = ''; scan.items.forEach(note); }
  }
  function note(i) {
    const name = i.name.trim(), p = name && Swatch.listed(name), old = name && !p && data.custom.find(c => Swatch.plain(c.name) === Swatch.plain(name));
    i.note.textContent = !name ? 'Type the name written below this square.' : (i.check ? 'Check this name. ' : '') + (p ? (data.owned.includes(p.id) ? `Updates your ${p.name}.` : `Adds ${p.name}.`) : old ? `Updates your ${old.name}.` : 'Adds a new paint.');
    i.note.classList.toggle('warn', !name || !!i.check);
  }
  function rows() {
    const n = scan.items.length;
    $('scan-save').textContent = scan.single ? 'Use colour' : n === 1 ? 'Add paint' : `Add ${n} paints`; $('scan-save').disabled = !n;
    const boxes = scan.items.map(i => i.box);
    if (scan.single) return $('scan-rows').replaceChildren(el('div', { className: 'one', style: `background:${scan.items[scan.pick].hex}`, label: 'Colour that will be used' }));
    $('scan-rows').replaceChildren(...scan.items.map((i, k) => {
      i.strip ||= Swatch.label(scan.canvas, i.box, boxes); i.strip.setAttribute('aria-hidden', 'true');
      i.input = el('input', { value: i.name, autocomplete: 'off', maxLength: 40, label: `Name of square ${k + 1}`, placeholder: 'Name', onfocus: () => { if (scan) { scan.pick = k; drawScan(); } }, oninput: () => { i.name = i.input.value; i.typed = true; i.check = false; note(i); } });
      i.input.setAttribute('list', 'paint-names'); i.note = el('small');
      i.row = el('div', { className: 'found' }, el('span', { className: 'sq', textContent: k + 1, style: `background:${i.hex};color:${Mix.rgbLab(Mix.hexRgb(i.hex))[0] > 0.62 ? '#000' : '#fff'}` }),
        el('div', {}, i.strip, i.input, i.note), el('button', { className: 'quiet', textContent: 'Remove', label: `Remove square ${k + 1}`, onclick: () => { scan.items.splice(k, 1); scan.pick = -1; rows(); drawScan(); } }));
      note(i); return i.row;
    }));
  }
  function drawScan() {
    const c = $('scan-photo'), s = scan.canvas, k = Math.min(1, 1200 / Math.max(s.width, s.height)); c.width = s.width * k; c.height = s.height * k;
    const x = c.getContext('2d'); x.drawImage(s, 0, 0, c.width, c.height);
    const u = Math.max(c.width / (c.clientWidth || 350), c.height / (c.clientHeight || 350)); x.font = `700 ${14 * u}px Familjen, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    scan.items.forEach((i, n) => {
      const b = i.box, on = n === scan.pick; if (scan.single && !on) return;
      for (const [w, col] of [[on ? 7 : 4, '#fff'], [on ? 4 : 2, on ? '#2a35a0' : '#1c1c1b']]) { x.lineWidth = w * u; x.strokeStyle = col; x.strokeRect(b.x * k, b.y * k, b.w * k, b.h * k); }
      if (scan.single) return;
      x.fillStyle = on ? '#2a35a0' : '#1c1c1b'; x.beginPath(); x.arc(b.x * k, b.y * k, 11 * u, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillText(n + 1, b.x * k, b.y * k);
    });
  }
  $('scan-photo').onclick = e => {
    const c = $('scan-photo'), r = c.getBoundingClientRect(), q = scan.canvas.width / r.width, x = (e.clientX - r.left) * q, y = (e.clientY - r.top) * q;
    let k = scan.items.findIndex(({ box: b }) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
    const made = scan.items.filter(i => !i.box.placed).map(i => i.box);
    if (k < 0) { // a square that was missed: same size as the others
      const mid = v => v.sort((a, b) => a - b)[v.length >> 1], small = Math.min(scan.canvas.width, scan.canvas.height) * 0.15;
      const w = made.length ? mid(made.map(b => b.w)) : small, h = made.length ? mid(made.map(b => b.h)) : small;
      const item = { name: '', box: { x: x - w / 2, y: y - h / 2, w, h, placed: true } };
      item.hex = Swatch.colour(scan.photo, item.box, $('scan-paper').checked);
      scan.items = !made.length ? [item] : [...scan.items, item];
      const seq = Swatch.order(scan.items.map(i => i.box)); scan.items.sort((a, b) => seq.indexOf(a.box) - seq.indexOf(b.box));
      k = scan.items.indexOf(item); scan.pick = k; rows(); drawScan();
      if (!scan.single) { const me = scan; (me.queue = (me.queue || Promise.resolve()).then(() => names(me, [item]))); }
    } else { scan.pick = k; drawScan(); if (scan.single) rows(); }
    if (!scan.single) scan.items[k].row.scrollIntoView({ block: 'nearest' });
  };
  function done() { scan = null; $('scan-rows').replaceChildren(); $('scan').close(); Swatch.stopReader(); }
  $('scan-cancel').onclick = done;
  $('scan').oncancel = e => { e.preventDefault(); done(); };
  $('scan-save').onclick = () => {
    if (scan.single) { $('edit-colour').value = scan.items[scan.pick].hex; return done(); }
    const blank = scan.items.find(i => !i.name.trim());
    if (blank) { blank.input.focus(); return toast('Give every square a name, or remove it.'); }
    const key = i => Swatch.listed(i.name)?.id || Swatch.plain(i.name), twice = scan.items.find((i, k) => scan.items.findIndex(j => key(j) === key(i)) !== k);
    if (twice) { twice.input.focus(); return toast(`Two squares are called ${twice.name.trim()}. Rename or remove one.`); }
    const n = scan.items.length; scan.items.forEach(i => put(i.name.trim(), i.hex));
    done(); save(); $('paints').scrollTop = 0; toast(n === 1 ? 'Saved 1 paint.' : `Saved ${n} paints.`);
  };
  return api;
})();
