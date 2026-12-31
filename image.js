// Turns the photo plus the current settings into what is shown: grid averages, fewer colours, values.
const Picture = (() => {
  const LIN = Float32Array.from({ length: 256 }, (_, i) => Mix.lin(i));
  const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const lightness = y => y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;            // L*, 0 to 100
  const greyOf = L => Math.round(Mix.unlin(L > 8 ? ((L + 16) / 116) ** 3 : L / 903.3));  // L* to an sRGB grey
  const GREY = Uint8Array.from({ length: 101 }, (_, L) => greyOf(L));
  const APART = [246, 178, 169]; // the light red behind an isolated value

  function blur(src, w, h, r) {
    let a = src, b = new Uint8ClampedArray(src.length);
    const pass = (from, to, n, m, step, line) => {
      for (let y = 0; y < m; y++) for (let c = 0; c < 3; c++) {
        const o = y * line + c; let sum = 0;
        for (let i = -r; i <= r; i++) sum += from[o + Math.min(n - 1, Math.max(0, i)) * step];
        for (let x = 0; x < n; x++) {
          to[o + x * step] = sum / (2 * r + 1);
          sum += from[o + Math.min(n - 1, x + r + 1) * step] - from[o + Math.max(0, x - r) * step];
        }
      }
    };
    pass(a, b, w, h, 4, w * 4);
    const out = new Uint8ClampedArray(src.length);
    pass(b, out, h, w, w * 4, 4);
    return out;
  }

  // What you see when you squint: small detail melts away and the big light and dark shapes stay, with their edges.
  // Works on a small copy. A round median drops anything thinner than its radius without smearing edges, then a light blur softens it.
  const SQUINT_SIDE = 480;
  function squint(px, w, h, strength) { // strength 1 to 10. Returns greys as pixels, the same size as the photo
    const k = Math.min(1, SQUINT_SIDE / Math.max(w, h)), sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
    const sum = new Float64Array(sw * sh), count = new Uint32Array(sw * sh);
    for (let y = 0, i = 0; y < h; y++) {
      const row = Math.min(sh - 1, y * sh / h | 0) * sw;
      for (let x = 0; x < w; x++, i += 4) { const o = row + Math.min(sw - 1, x * sw / w | 0); sum[o] += luma(LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]]); count[o]++; }
    }
    let a = Uint8ClampedArray.from(sum, (s, i) => Mix.unlin(s / count[i]));
    const r = Math.max(1, Math.round(Math.max(sw, sh) / SQUINT_SIDE * (1 + strength * 1.6)));
    a = median(median(a, sw, sh, r), sw, sh, Math.max(1, r >> 1));
    let f = Float32Array.from(a);
    const soft = Math.max(1, Math.round(r / 5));
    for (let i = 0; i < 2; i++) f = mean(f, sw, sh, soft);
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0, i = 0; y < h; y++) {
      const v = Math.min(sh - 1, Math.max(0, (y + 0.5) * sh / h - 0.5)), y0 = v | 0, y1 = Math.min(sh - 1, y0 + 1), fy = v - y0;
      for (let x = 0; x < w; x++, i += 4) {
        const u = Math.min(sw - 1, Math.max(0, (x + 0.5) * sw / w - 0.5)), x0 = u | 0, x1 = Math.min(sw - 1, x0 + 1), fx = u - x0;
        const top = f[y0 * sw + x0] * (1 - fx) + f[y0 * sw + x1] * fx, low = f[y1 * sw + x0] * (1 - fx) + f[y1 * sw + x1] * fx;
        out[i] = out[i + 1] = out[i + 2] = top * (1 - fy) + low * fy; out[i + 3] = 255;
      }
    }
    return out;
  }
  function median(src, w, h, r) { // over a disc, keeping a running count of greys along each row
    const out = new Uint8ClampedArray(src.length), half = Array.from({ length: 2 * r + 1 }, (_, i) => Math.round(Math.sqrt((r + 0.5) ** 2 - (i - r) ** 2) - 0.5));
    const at = (x, y) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
    const middle = half.reduce((s, n) => s + 2 * n + 1, 0) >> 1, hist = new Uint16Array(256);
    for (let y = 0; y < h; y++) {
      hist.fill(0); let m = 0, below = 0; // below: how many in the disc are darker than m
      for (let j = -r; j <= r; j++) for (let i = -half[j + r]; i <= half[j + r]; i++) hist[at(i, y + j)]++;
      for (let x = 0; x < w; x++) {
        if (x) for (let j = -r; j <= r; j++) {
          const n = half[j + r], gone = at(x - 1 - n, y + j), come = at(x + n, y + j);
          hist[gone]--; hist[come]++; below += (come < m) - (gone < m);
        }
        while (below > middle) below -= hist[--m];
        while (below + hist[m] <= middle) below += hist[m++];
        out[y * w + x] = m;
      }
    }
    return out;
  }
  function mean(src, w, h, r) { // box blur of one channel
    const pass = (from, n, m, step, line) => {
      const to = new Float32Array(from.length);
      for (let y = 0; y < m; y++) {
        const at = i => from[y * line + Math.min(n - 1, Math.max(0, i)) * step]; let s = 0;
        for (let i = -r; i <= r; i++) s += at(i);
        for (let x = 0; x < n; x++) { to[y * line + x * step] = s / (2 * r + 1); s += at(x + r + 1) - at(x - r); }
      }
      return to;
    };
    return pass(pass(src, w, h, 1, w), h, w, w, 1);
  }

  // OKLab with hue and strength counted double, so a small red apple is not merged into a brown table.
  const seen = c => { const l = Mix.rgbLab(c); return [l[0], l[1] * 2, l[2] * 2]; };

  // Groups colours by how they look. Counts are damped so small accents are not swallowed by big areas.
  function reduce(points, k) {
    const n = points.length; k = Math.min(k, n);
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const cs = [], d = new Float32Array(n).fill(Infinity);
    let first = 0; points.forEach((p, i) => { if (p.w > points[first].w) first = i; });
    const gap = (p, c) => (p.L - c[0]) ** 2 + (p.a - c[1]) ** 2 + (p.b - c[2]) ** 2;
    for (let pick = first; cs.length < k;) {
      const p = points[pick]; cs.push([p.L, p.a, p.b]);
      let total = 0;
      for (let i = 0; i < n; i++) { d[i] = Math.min(d[i], gap(points[i], cs[cs.length - 1])); total += d[i] * points[i].w; }
      if (!total) break;
      let r = rnd() * total; pick = 0;
      while (pick < n - 1 && (r -= d[pick] * points[pick].w) > 0) pick++;
    }
    const own = new Uint8Array(n);
    for (let it = 0; it < 14; it++) {
      const s = cs.map(() => [0, 0, 0, 0]); let moved = false;
      for (let i = 0; i < n; i++) {
        let best = 0, bd = Infinity;
        for (let c = 0; c < cs.length; c++) { const g = gap(points[i], cs[c]); if (g < bd) { bd = g; best = c; } }
        if (own[i] !== best) { own[i] = best; moved = true; }
        const p = points[i], q = s[best]; q[0] += p.L * p.w; q[1] += p.a * p.w; q[2] += p.b * p.w; q[3] += p.w;
      }
      s.forEach((q, c) => { if (q[3]) cs[c] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
      if (!moved && it) break;
    }
    // The shown colour is the true average of everything in the group, in linear light.
    const t = cs.map(() => [0, 0, 0, 0]);
    points.forEach((p, i) => { const q = t[own[i]]; q[0] += LIN[p.r] * p.n; q[1] += LIN[p.g] * p.n; q[2] += LIN[p.bl] * p.n; q[3] += p.n; });
    const all = points.reduce((s, p) => s + p.n, 0);
    return t.map((q, i) => ({ lab: cs[i], share: q[3] / all, rgb: q.slice(0, 3).map(v => Math.round(Mix.unlin(v / (q[3] || 1)))) }))
      .filter(c => c.share > 0).sort((a, b) => b.lab[0] - a.lab[0]);
  }
  const point = (r, g, b, n, w) => { const l = seen([r, g, b]); return { r, g, bl: b, n, w, L: l[0], a: l[1], b: l[2] }; };
  const nearest = (r, g, b, pal) => {
    const l = seen([r, g, b]); let best = 0, bd = Infinity;
    pal.forEach((c, i) => { const d = (l[0] - c.lab[0]) ** 2 + (l[1] - c.lab[1]) ** 2 + (l[2] - c.lab[2]) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
  };

  return class {
    constructor(source) { // source: a canvas holding the photo
      this.w = source.width; this.h = source.height; this.source = source;
      this.px = source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, this.w, this.h).data;
      this.out = document.createElement('canvas'); this.out.width = this.w; this.out.height = this.h;
      this.memo = {};
    }
    once(key, tag, make) { const m = this.memo[key]; return m && m.tag === tag ? m.v : (this.memo[key] = { tag, v: make() }).v; }
    get soft() { return this.once('soft', 1, () => blur(this.px, this.w, this.h, Math.max(1, Math.round(Math.max(this.w, this.h) / 700)))); }
    get range() { // darkest and lightest values in the photo, ignoring stray pixels
      return this.once('range', 1, () => {
        const hist = new Uint32Array(101); let n = 0;
        for (let i = 0; i < this.px.length; i += 16) { hist[Math.round(lightness(luma(LIN[this.px[i]], LIN[this.px[i + 1]], LIN[this.px[i + 2]])))]++; n++; }
        const at = f => { let s = 0; for (let L = 0; L <= 100; L++) if ((s += hist[L]) > n * f) return L; return 100; };
        const lo = at(0.005), hi = at(0.995);
        return hi - lo < 5 ? [Math.max(0, lo - 5), Math.min(100, hi + 5)] : [lo, hi];
      });
    }
    // Grid geometry in photo pixels. Square cells may leave a part-square at the right and bottom.
    static grid(g, w, h) {
      if (!g.square) return { cols: g.cols, rows: g.rows, cw: w / g.cols, ch: h / g.rows };
      const s = Math.max(w, h) / g.long;
      return { cols: Math.ceil(w / s - 1e-6), rows: Math.ceil(h / s - 1e-6), cw: s, ch: s };
    }
    averages(g, px = this.px, from = 'photo') {
      const G = Picture.grid(g, this.w, this.h);
      return this.once('avg', [from, G.cols, G.rows, G.cw, G.ch].join(), () => {
        const n = G.cols * G.rows, s = new Float64Array(n * 4), { w, h } = this;
        const col = Uint16Array.from({ length: w }, (_, x) => Math.min(G.cols - 1, (x + 0.5) / G.cw));
        for (let y = 0, i = 0; y < h; y++) {
          const row = Math.min(G.rows - 1, Math.floor((y + 0.5) / G.ch)) * G.cols;
          for (let x = 0; x < w; x++, i += 4) { const o = (row + col[x]) * 4; s[o] += LIN[px[i]]; s[o + 1] += LIN[px[i + 1]]; s[o + 2] += LIN[px[i + 2]]; s[o + 3]++; }
        }
        const c = new Uint8ClampedArray(n * 3);
        for (let k = 0; k < n; k++) {
          const m = s[k * 4 + 3];
          for (let j = 0; j < 3; j++) {
            if (m) c[k * 3 + j] = Mix.unlin(s[k * 4 + j] / m);
            else { // photo smaller than the grid: use the pixel under the cell
              const x = Math.min(w - 1, (k % G.cols + 0.5) * G.cw | 0), y = Math.min(h - 1, ((k / G.cols | 0) + 0.5) * G.ch | 0);
              c[k * 3 + j] = px[(y * w + x) * 4 + j];
            }
          }
        }
        return c;
      });
    }
    // s: project settings, look: 'colour' or 'values'. Returns { cells, grid } or { canvas }, plus the palette or bands.
    render(s, look) {
      const cells = s.grid.on && s.grid.fill === 'average', G = Picture.grid(s.grid, this.w, this.h);
      const strength = look === 'values' && s.values.squint ? s.values.strength : 0;
      const squinted = strength ? this.once('squint', strength, () => squint(this.px, this.w, this.h, strength)) : null;
      const src = !cells ? null : squinted ? this.averages(s.grid, squinted, 'squint' + strength) : this.averages(s.grid), tag = cells ? [G.cols, G.rows, G.cw, G.ch].join() : 'px';
      const res = { grid: G };
      let map = null;
      if (look === 'colour') {
        if (!s.colour.on) { if (cells) res.cells = src; else res.canvas = this.source; return res; }
        const pal = res.palette = this.once('pal', tag + '/' + s.colour.n, () => reduce(this.once('pts', tag, () => {
          if (cells) { const p = []; for (let i = 0; i < src.length; i += 3) p.push(point(src[i], src[i + 1], src[i + 2], 1, 1)); return p; }
          const bins = new Map(), q = this.soft;
          for (let i = 0; i < q.length; i += 12) {
            const key = q[i] >> 3 << 10 | q[i + 1] >> 3 << 5 | q[i + 2] >> 3; let b = bins.get(key);
            if (!b) bins.set(key, b = [0, 0, 0, 0]); b[0] += q[i]; b[1] += q[i + 1]; b[2] += q[i + 2]; b[3]++;
          }
          return [...bins.values()].map(b => point(...b.slice(0, 3).map(v => Math.round(v / b[3])), b[3], b[3] ** 0.45));
        }), s.colour.n));
        if (cells) map = (r, g, b) => pal[nearest(r, g, b, pal)].rgb;
        else { const lut = new Uint8Array(262144).fill(255); map = (r, g, b) => { const k = r >> 2 << 12 | g >> 2 << 6 | b >> 2; let i = lut[k]; if (i === 255) i = lut[k] = nearest(r, g, b, pal); return pal[i].rgb; }; }
      } else {
        const v = s.values, [lo, hi] = this.range, n = v.on ? v.n : 9, band = [];
        for (let L = 0; L <= 100; L++) band[L] = Math.min(n - 1, Math.max(0, Math.floor((L - lo) / (hi - lo) * n)));
        const level = Array.from({ length: n }, (_, i) => GREY[Math.round(lo + (i + 0.5) * (hi - lo) / n)]);
        res.bands = level;
        const tone = band.map((b, L) => { const g = v.on ? level[b] : GREY[L]; return v.isolate !== null && v.isolate !== b ? APART : [g, g, g]; });
        if (squinted) { // already grey, so keep all 256 steps and the soft edges stay smooth
          const fine = Array.from({ length: 256 }, (_, g) => { const t = tone[Math.round(lightness(LIN[g]))]; return v.on || t === APART ? t : [g, g, g]; });
          map = g => fine[g];
        } else map = (r, g, b) => tone[Math.round(lightness(luma(LIN[r], LIN[g], LIN[b])))];
      }
      if (cells) {
        const c = res.cells = new Uint8ClampedArray(src.length);
        for (let i = 0; i < src.length; i += 3) c.set(map(src[i], src[i + 1], src[i + 2]), i);
        return res;
      }
      const from = squinted || (look === 'colour' || s.values.on ? this.soft : this.px), ctx = this.out.getContext('2d'), img = ctx.createImageData(this.w, this.h), d = img.data;
      let pr = -1, pg = -1, pb = -1, t;
      for (let i = 0; i < d.length; i += 4) {
        const r = from[i], g = from[i + 1], b = from[i + 2];
        if (r !== pr || g !== pg || b !== pb) { t = map(r, g, b); pr = r; pg = g; pb = b; }
        d[i] = t[0]; d[i + 1] = t[1]; d[i + 2] = t[2]; d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0); res.canvas = this.out;
      return res;
    }
    // Colour under the dropper, as shown. On the plain photo a small patch is averaged to skip noise.
    sample(res, x, y) {
      x = Math.min(this.w - 1, Math.max(0, x)); y = Math.min(this.h - 1, Math.max(0, y));
      if (res.cells) {
        const G = res.grid, k = (Math.min(G.rows - 1, y / G.ch | 0) * G.cols + Math.min(G.cols - 1, x / G.cw | 0)) * 3;
        return [...res.cells.slice(k, k + 3)];
      }
      if (res.palette) { const i = ((y | 0) * this.w + (x | 0)) * 4, q = this.soft; return res.palette[nearest(q[i], q[i + 1], q[i + 2], res.palette)].rgb; }
      const s = [0, 0, 0]; let n = 0;
      for (let v = Math.max(0, (y | 0) - 2); v <= Math.min(this.h - 1, (y | 0) + 2); v++) for (let u = Math.max(0, (x | 0) - 2); u <= Math.min(this.w - 1, (x | 0) + 2); u++, n++)
        for (let j = 0; j < 3; j++) s[j] += LIN[this.px[(v * this.w + u) * 4 + j]];
      return s.map(v => Math.round(Mix.unlin(v / n)));
    }
  };
})();
