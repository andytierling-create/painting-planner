// Finds painted squares in a photo, reads their colour relative to the white paper around them,
// and reads the handwritten names underneath. Everything runs on the device.
const Swatch = (() => {
  const LIN = Float32Array.from({ length: 256 }, (_, i) => Mix.lin(i));
  const PAPER = [0.9, 0.9, 0.88]; // how much light ordinary white paper reflects
  const median = a => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };

  function read(canvas) { return { w: canvas.width, h: canvas.height, d: canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data }; }

  // Boxes { x, y, w, h } in photo pixels, in reading order.
  function find(canvas) {
    const k = Math.min(1, 640 / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas');
    c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high'; cx.drawImage(canvas, 0, 0, c.width, c.height);
    const { w, h, d } = read(c), n = w * h;
    // The paper's brightness changes across a photo, so take the bright tone near each spot.
    const B = 16, bw = Math.ceil(w / B), bh = Math.ceil(h / B), tone = [];
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      const p = [];
      for (let y = by * B; y < Math.min(h, by * B + B); y += 2) for (let x = bx * B; x < Math.min(w, bx * B + B); x += 2) { const i = (y * w + x) * 4; p.push([d[i], d[i + 1], d[i + 2]]); }
      p.sort((a, b) => Math.min(...a) - Math.min(...b)); tone.push(p[p.length * 0.8 | 0]);
    }
    const paper = tone.map((_, i) => { // brightest nearby block, judged on its weakest channel so strong yellow is not paper
      const x = i % bw, y = i / bw | 0, R = 5; let best = tone[i];
      for (let v = Math.max(0, y - R); v <= Math.min(bh - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(bw - 1, x + R); u++) { const t = tone[v * bw + u]; if (Math.min(...t) > Math.min(...best)) best = t; }
      return best;
    });
    let mask = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, p = paper[(y / B | 0) * bw + (x / B | 0)];
      const a = [0, 1, 2].map(j => Math.min(1, LIN[d[i + j]] / Math.max(0.02, LIN[p[j]])));
      const l = Mix.rgbLab(a.map(Mix.unlin)); // paper becomes white here
      mask[y * w + x] = Math.abs(1 - l[0]) > 0.2 || Math.hypot(l[1], l[2]) > 0.055 ? 1 : 0;
    }
    // Remove thin things (writing, pencil outlines), then restore the size of what is left.
    const spread = (m, r, on) => {
      for (const [step, len, lines, jump] of [[1, w, h, w], [w, h, w, 1]]) {
        const out = new Uint8Array(n);
        for (let l = 0; l < lines; l++) for (let run = 0, i = 0; i < len + r; i++) {
          if (i < len && m[l * jump + i * step] === on) run++;
          if (i - 2 * r - 1 >= 0 && m[l * jump + (i - 2 * r - 1) * step] === on) run--;
          if (i - r >= 0) out[l * jump + (i - r) * step] = run > 0 ? on : 1 - on;
        }
        m = out;
      }
      return m;
    };
    mask = spread(spread(mask, 3, 0), 3, 1);
    const seen = new Uint8Array(n), stack = [], found = [];
    for (let s = 0; s < n; s++) {
      if (!mask[s] || seen[s]) continue;
      let x0 = w, x1 = 0, y0 = h, y1 = 0, area = 0; stack.push(s); seen[s] = 1;
      while (stack.length) {
        const q = stack.pop(), x = q % w, y = q / w | 0; area++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const [u, ok] of [[q - 1, x > 0], [q + 1, x < w - 1], [q - w, y > 0], [q + w, y < h - 1]]) if (ok && mask[u] && !seen[u]) { seen[u] = 1; stack.push(u); }
      }
      const bwid = x1 - x0 + 1, bhei = y1 - y0 + 1, edge = x0 < 2 || y0 < 2 || x1 > w - 3 || y1 > h - 3;
      if (!edge && Math.min(bwid, bhei) > Math.max(w, h) * 0.025 && area / (bwid * bhei) > 0.62 && bwid / bhei < 3 && bhei / bwid < 3) found.push({ x: x0 / k, y: y0 / k, w: bwid / k, h: bhei / k, area });
    }
    const mid = median(found.map(b => b.area));
    return order(found.filter(b => b.area > mid * 0.25));
  }

  function order(boxes) { // rows top to bottom, then left to right
    const rows = [];
    for (const b of [...boxes].sort((a, c) => a.y + a.h / 2 - c.y - c.h / 2)) {
      const row = rows.find(r => Math.abs(r[0].y + r[0].h / 2 - b.y - b.h / 2) < Math.min(r[0].h, b.h) * 0.6);
      row ? row.push(b) : rows.push([b]);
    }
    return rows.flatMap(r => r.sort((a, b) => a.x - b.x));
  }

  // Colour of the middle of a box. With white paper around it, shade and warm light are divided out.
  function colour(photo, b, usePaper) {
    const { w, h, d } = photo, at = (x, y) => (Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))) * 4;
    const inner = [[], [], []], step = Math.max(1, Math.sqrt(b.w * b.h) / 60);
    for (let y = b.y + b.h * 0.25; y < b.y + b.h * 0.75; y += step) for (let x = b.x + b.w * 0.25; x < b.x + b.w * 0.75; x += step) { const i = at(x, y); for (let j = 0; j < 3; j++) inner[j].push(LIN[d[i + j]]); }
    let c = inner.map(median);
    if (usePaper && b.placed) { // a hand-placed box may sit inside its square, so look for paper further out
      const near = [], s2 = step * 3;
      for (let y = Math.max(0, b.y - b.h); y < Math.min(h, b.y + b.h * 2); y += s2) for (let x = Math.max(0, b.x - b.w); x < Math.min(w, b.x + b.w * 2); x += s2) { const i = at(x, y); near.push([LIN[d[i]], LIN[d[i + 1]], LIN[d[i + 2]]]); }
      near.sort((p, q) => Math.min(...p) - Math.min(...q));
      const lit = near.slice(near.length * 0.85 | 0, near.length * 0.97 | 0), p = [0, 1, 2].map(j => median(lit.map(v => v[j])));
      if (Math.min(...p) > 0.03) c = c.map((v, j) => v / p[j] * PAPER[j]);
    } else if (usePaper) {
      const ring = [], g = 0.14 * Math.min(b.w, b.h);
      for (let y = b.y - g * 1.8; y < b.y + b.h + g * 1.8; y += step) for (let x = b.x - g * 1.8; x < b.x + b.w + g * 1.8; x += step) {
        if (x < 0 || y < 0 || x >= w || y >= h || (x > b.x - g * 0.6 && x < b.x + b.w + g * 0.6 && y > b.y - g * 0.6 && y < b.y + b.h + g * 0.6)) continue;
        const i = at(x, y); ring.push([LIN[d[i]], LIN[d[i + 1]], LIN[d[i + 2]]]);
      }
      ring.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]); // the brighter half, without writing or glare
      const lit = ring.slice(ring.length * 0.45 | 0, ring.length * 0.9 | 0), p = [0, 1, 2].map(j => median(lit.map(v => v[j])));
      if (Math.min(...p) > 0.03) c = c.map((v, j) => v / p[j] * PAPER[j]);
    }
    return Mix.rgbHex(c.map(v => Math.min(255, Math.max(0, Mix.unlin(Math.min(1, v))))));
  }

  // The strip under a box where the name is written.
  function label(canvas, b, all, height = 90) {
    const mid = b.x + b.w / 2, level = all.filter(o => o !== b && Math.abs(o.y - b.y) < b.h * 0.6);
    const left = Math.max(0, ...level.filter(o => o.x < b.x).map(o => (o.x + o.w / 2 + mid) / 2)), right = Math.min(canvas.width, ...level.filter(o => o.x > b.x).map(o => (o.x + o.w / 2 + mid) / 2));
    const half = Math.min(b.w * 1.4, Math.max(b.w * 0.6, Math.min(mid - left, right - mid)));
    const below = Math.min(canvas.height, ...all.filter(o => o.y > b.y + b.h && o.x < mid + half && o.x + o.w > mid - half).map(o => o.y - b.h * 0.04));
    const x = Math.max(0, mid - half), y = Math.min(canvas.height - 2, b.y + b.h * 1.03), w = Math.max(2, Math.min(canvas.width, mid + half) - x), h = Math.max(2, Math.min(below - y, b.h * 0.6));
    const c = document.createElement('canvas'); c.height = height; c.width = Math.max(1, Math.round(w * height / h));
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high'; cx.drawImage(canvas, x, y, w, h, 0, 0, c.width, c.height);
    return c;
  }
  function trim(c) { // cut the strip down to its line of writing, on clean white, for the reader
    const { w, h, d } = read(c), g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
    const paper = Array.from({ length: Math.ceil(w / 40) }, (_, q) => { const v = []; for (let y = 0; y < h; y += 3) for (let x = q * 40; x < Math.min(w, q * 40 + 40); x += 3) v.push(g[y * w + x]); v.sort((a, b) => a - b); return v[v.length * 0.75 | 0]; });
    const ink = new Uint8Array(w * h), rows = new Uint32Array(h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y * w + x] < paper[x / 40 | 0] * 0.72) { ink[y * w + x] = 1; rows[y]++; }
    // Lines of writing are runs of inked rows. Take the heaviest, which skips a sliver of the square above.
    const runs = []; let gap = 99;
    for (let y = 0; y < h; y++) { if (rows[y] > 1) { if (gap > h * 0.05) runs.push({ a: y, b: y, s: 0 }); const r = runs[runs.length - 1]; r.b = y; r.s += rows[y]; gap = 0; } else gap++; }
    const line = runs.filter(r => r.b - r.a > h * 0.08 && !(r.a === 0 && r.b < h * 0.15)).sort((p, q) => q.s - p.s)[0];
    if (!line) return null;
    let x0 = w, x1 = 0; for (let y = line.a; y <= line.b; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    const pad = 14, H = line.b - line.a + 1, k = 48 / H, o = document.createElement('canvas');
    o.width = Math.round((x1 - x0 + 1) * k) + pad * 2; o.height = 48 + pad * 2;
    const cx = c.getContext('2d'), img = cx.createImageData(w, h);
    for (let i = 0; i < g.length; i++) { const v = Math.min(255, Math.max(0, (g[i] / paper[(i % w) / 40 | 0] - 0.35) / 0.5 * 255)); img.data.set([v, v, v, 255], i * 4); }
    const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(img, 0, 0);
    const ox = o.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, o.width, o.height); ox.imageSmoothingQuality = 'high';
    ox.drawImage(t, x0, line.a, x1 - x0 + 1, H, pad, pad, o.width - pad * 2, 48);
    return o;
  }

  /* ---------- Names ---------- */
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g, '').replace(/\bcad\b/g, 'cadmium').replace(/\bquin\b/g, 'quinacridone').replace(/\bgray\b/g, 'grey').replace(/[^a-z0-9]+/g, ' ').trim();
  const LIB = Mix.LIBRARY.map(p => ({ p, words: plain(p.name) }));
  // The listed paint a written name refers to: the exact name, or a short form that fits only one ("Ultramarine").
  function listed(name) {
    const q = plain(name); if (!q) return null;
    const same = LIB.find(l => l.words === q); if (same) return same.p;
    const ws = q.split(' '), fits = LIB.filter(l => ws.every(x => l.words.split(' ').includes(x)));
    return fits.length === 1 ? fits[0].p : null;
  }
  // The listed paint that behaves most like this one, for its strength in mixes ("Burnt Sienna Golden").
  function similar(name) {
    const ws = plain(name).split(' ');
    return LIB.filter(l => l.words.split(' ').every(x => ws.includes(x))).sort((a, b) => b.words.length - a.words.length)[0]?.p || null;
  }
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
  }
  // Best guess at a name from the reading and the colour together. sure = safe to fill in without a warning.
  function guess(text, hex, sureness = 0) {
    const q = plain(text), lab = Mix.rgbLab(Mix.hexRgb(hex));
    const scored = LIB.map(l => {
      const r = q.length > 2 ? 1 - distance(q, l.words) / Math.max(q.length, l.words.length) : 0;
      const o = Mix.rgbLab(Mix.hexRgb(l.p.hex)), far = Math.hypot(lab[0] - o[0], lab[1] - o[1], lab[2] - o[2]);
      return { p: l.p, read: r, far, score: r - Math.min(0.5, far * 1.6) };
    }).sort((a, b) => b.score - a.score);
    const [a, b] = scored;
    if (a.read >= 0.45 && a.score > 0.15) return { name: a.p.name, sure: a.read > 0.7 || (a.read > 0.5 && a.score - b.score > 0.12) };
    // Clear writing that is not a listed paint is kept as written.
    if (sureness > 75 && q.length > 3) return { name: text.replace(/[^\p{L}\p{N} ()'-]/gu, '').trim().slice(0, 40), sure: false };
    return { name: '', sure: false };
  }

  let reader = null;
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
  // iPadOS before 16.4 needs the plainer, slower reader. This is a tiny program only newer versions accept.
  const fast = () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  function startReader() { // about 7 MB, fetched the first time and then kept for offline use
    return reader ||= (async () => {
      if (!self.Tesseract) await script('ocr/tesseract.min.js');
      const at = f => new URL('ocr/' + f, document.baseURI).href;
      const w = await Tesseract.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at(fast() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' });
      await w.setParameters({ tessedit_pageseg_mode: '7' });
      return w;
    })().catch(e => { reader = null; throw e; });
  }
  async function readName(strip) {
    const line = trim(strip); if (!line) return { text: '', sureness: 0 };
    const { data } = await (await startReader()).recognize(line);
    return { text: data.text.trim(), sureness: data.confidence };
  }
  async function stopReader() { const r = reader; reader = null; try { (await r)?.terminate(); } catch {} }

  return { plain, find, read, colour, label, order, listed, similar, guess, readName, stopReader };
})();
