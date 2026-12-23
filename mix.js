// Paint mixing. Colours are turned into reflectance spectra (spectral.js) and mixed with the
// two-constant Kubelka-Munk model, so blue + yellow makes green as it does with real paint.
(function (root) {
  const S = root.spectral || require('./spectral.js');
  const N = 38;

  // [id, name, pigment, colour from the tube, colour of 1 part mixed into 9 parts white]
  // The hex values are typical appearances, not measurements of any one brand.
  const LIBRARY = [
    ['titanium-white', 'Titanium White', 'PW6', '#fbfaf5'],
    ['zinc-white', 'Zinc White', 'PW4', '#f8f9f7'],
    ['titan-buff', 'Titan Buff', 'PW6:1', '#e6dac0', '#f6f1e4'],
    ['lemon-yellow', 'Lemon Yellow', 'PY3', '#f9e11e', '#fbf2a0'],
    ['cad-yellow-light', 'Cadmium Yellow Light', 'PY35', '#ffd900', '#fceb9a'],
    ['cad-yellow-medium', 'Cadmium Yellow Medium', 'PY35', '#fdbd00', '#fbdf9a'],
    ['indian-yellow', 'Indian Yellow', 'PY83', '#d98a00', '#f8cf7e'],
    ['naples-yellow', 'Naples Yellow', 'hue', '#f2d590', '#f8ebcc'],
    ['yellow-ochre', 'Yellow Ochre', 'PY43', '#c08a35', '#e8cfa0'],
    ['raw-sienna', 'Raw Sienna', 'PBr7', '#a5682a', '#ddbb93'],
    ['cad-orange', 'Cadmium Orange', 'PO20', '#f5711a', '#f9be93'],
    ['cad-red-light', 'Cadmium Red Light', 'PR108', '#de3420', '#efa090'],
    ['cad-red-medium', 'Cadmium Red Medium', 'PR108', '#c5202b', '#e5929a'],
    ['pyrrole-red', 'Pyrrole Red', 'PR254', '#cc1f24', '#ee8a8c'],
    ['alizarin', 'Alizarin Crimson', 'PR83 / hue', '#6e1423', '#d9819a'],
    ['quin-rose', 'Quinacridone Rose', 'PV19', '#b0183f', '#e87fa3'],
    ['quin-magenta', 'Quinacridone Magenta', 'PR122', '#8e1a4e', '#df7fb0'],
    ['dioxazine', 'Dioxazine Purple', 'PV23', '#2a1638', '#9a7fbf'],
    ['ultramarine', 'Ultramarine Blue', 'PB29', '#1b1f7a', '#8095d6'],
    ['cobalt-blue', 'Cobalt Blue', 'PB28', '#1a4798', '#8fb0de'],
    ['cerulean', 'Cerulean Blue', 'PB35', '#1b78a6', '#9cc8dc'],
    ['phthalo-blue', 'Phthalo Blue', 'PB15:3', '#0b2450', '#4f9ed4'],
    ['prussian-blue', 'Prussian Blue', 'PB27', '#0e2036', '#6e96b8'],
    ['phthalo-turquoise', 'Phthalo Turquoise', 'PB15 + PG7', '#06343f', '#4fafbf'],
    ['cobalt-teal', 'Cobalt Teal', 'PG50', '#1da79f', '#9fdad3'],
    ['phthalo-green', 'Phthalo Green', 'PG7', '#06352e', '#4db896'],
    ['viridian', 'Viridian', 'PG18', '#12503f', '#8cc7ae'],
    ['permanent-green', 'Permanent Green Light', 'hue', '#2f9a3f', '#a2d69b'],
    ['chromium-green', 'Chromium Oxide Green', 'PG17', '#4f6b3a', '#aebd9e'],
    ['sap-green', 'Sap Green', 'hue', '#3a4a1c', '#a5b56f'],
    ['burnt-sienna', 'Burnt Sienna', 'PBr7', '#7a3520', '#d3a18a'],
    ['red-oxide', 'Transparent Red Oxide', 'PR101', '#7d3414', '#de9c74'],
    ['venetian-red', 'Venetian Red', 'PR101', '#8c3b2c', '#cf9a8f'],
    ['burnt-umber', 'Burnt Umber', 'PBr7', '#45291d', '#b39a8b'],
    ['raw-umber', 'Raw Umber', 'PBr7', '#55432b', '#b9ab95'],
    ['van-dyke', 'Van Dyke Brown', 'hue', '#33241e', '#a39690'],
    ['paynes-grey', 'Payne’s Grey', 'hue', '#26303a', '#8d9baa'],
    ['ivory-black', 'Ivory Black', 'PBk9', '#231f20', '#9a9a9c'],
    ['mars-black', 'Mars Black', 'PBk11', '#1f1d1d', '#7c7b7c'],
  ].map(([id, name, pigment, hex, tint]) => ({ id, name, pigment, hex, tint }));

  const STARTER = ['titanium-white', 'cad-yellow-light', 'yellow-ochre', 'cad-red-light', 'alizarin',
    'ultramarine', 'phthalo-blue', 'burnt-sienna', 'burnt-umber', 'ivory-black'];

  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const unlin = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const rgbHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

  function linLab(r, g, b) {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  const rgbLab = c => linLab(lin(c[0]), lin(c[1]), lin(c[2]));

  // Reflectance to linear RGB is a linear map, so read its rows off one band at a time.
  const TO_RGB = [new Float64Array(N), new Float64Array(N), new Float64Array(N)];
  for (let i = 0; i < N; i++) {
    const band = new Array(N).fill(0); band[i] = 1;
    new S.Color(band).lRGB.forEach((v, k) => { TO_RGB[k][i] = v; });
  }

  const ks = r => (1 - r) ** 2 / (2 * r);
  const spectrum = hex => new S.Color(hex).R.map(r => Math.min(0.995, Math.max(0.008, r)));
  const WHITE_K = spectrum('#fbfaf5').map(ks);

  const cache = new Map();
  // Absorption K and scattering S per band. Titanium white is the reference with S = 1.
  function coefficients(p) {
    const key = p.hex + (p.tint || '') + (p.strength || '') + (p.id === 'zinc-white');
    if (cache.has(key)) return cache.get(key);
    const a = spectrum(p.hex).map(ks), K = new Float64Array(N), Sc = new Float64Array(N);
    const q = p.tint && spectrum(p.tint).map(ks), c = 0.1;
    for (let i = 0; i < N; i++) {
      let s = p.id === 'zinc-white' ? 0.3 : p.strength || 1;
      if (q) {
        const top = (1 - c) * (q[i] - WHITE_K[i]), bottom = c * (a[i] - q[i]);
        s = top > 0 && bottom > 1e-6 ? Math.min(4, Math.max(0.05, top / bottom)) : 0.5;
      }
      Sc[i] = s; K[i] = a[i] * s;
    }
    const out = { K, S: Sc };
    cache.set(key, out);
    return out;
  }

  function mixLin(co, w) {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < N; i++) {
      let k = 0, s = 0;
      for (let j = 0; j < co.length; j++) { k += w[j] * co[j].K[i]; s += w[j] * co[j].S[i]; }
      const x = k / s, R = 1 + x - Math.sqrt(x * x + 2 * x);
      r += R * TO_RGB[0][i]; g += R * TO_RGB[1][i]; b += R * TO_RGB[2][i];
    }
    return [clamp01(r), clamp01(g), clamp01(b)];
  }
  const mixRgb = (paints, w) => mixLin(paints.map(coefficients), w).map(unlin);

  // Best recipes for a colour. Returns up to `count` recipes, each with whole-number parts.
  function solve(target, paints, { count = 3, max = 4 } = {}) {
    if (!paints.length) return [];
    const t = rgbLab(target), co = paints.map(coefficients), n = paints.length;
    const err = (set, w) => {
      const l = linLab(...mixLin(set.map(i => co[i]), w));
      return Math.hypot(l[0] - t[0], l[1] - t[1], l[2] - t[2]);
    };
    const levels = [1, 3, 8, 20], shapes = { 1: [[1]], 2: [], 3: [] };
    for (const a of levels) for (const b of levels) {
      if (Math.max(a, b) === 20) shapes[2].push([a, b]);
      for (const c of levels) if (Math.max(a, b, c) === 20) shapes[3].push([a, b, c]);
    }
    const best = set => shapes[set.length].reduce((m, w) => {
      const e = err(set, w); return e < m.e ? { set, w, e } : m;
    }, { set, w: shapes[set.length][0], e: Infinity });

    const refine = c => {
      const w = c.w.slice(); let e = c.e;
      for (let step = 1.6; step > 1.03; step = Math.sqrt(step)) for (let k = 0, moved = true; moved && k < 6; k++) {
        moved = false;
        for (let j = 0; j < w.length; j++) for (const f of [step, 1 / step]) {
          const old = w[j]; w[j] = old * f;
          const ne = err(c.set, w);
          if (ne < e - 1e-6) { e = ne; moved = true; } else w[j] = old;
        }
      }
      return { set: c.set, w, e };
    };
    const whole = c => {
      const sum = c.w.reduce((a, b) => a + b, 0); let out = null, seen = new Set();
      for (let T = c.w.length; T <= 40; T++) {
        const p = c.w.map(v => Math.max(1, Math.round(v / sum * T))), key = p.join();
        if (seen.has(key)) continue; seen.add(key);
        const e = err(c.set, p), score = e + 0.006 * (p.length - 1) + 0.0004 * p.reduce((a, b) => a + b, 0);
        if (!out || score < out.score) out = { set: c.set, parts: p, e, score };
      }
      return out;
    };

    let pool = []; const by = (a, b) => a.e - b.e;
    for (let i = 0; i < n; i++) pool.push(best([i]));
    let pairs = [], triples = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      pairs.push(best([i, j]));
      for (let k = j + 1; k < n && max > 2; k++) triples.push(best([i, j, k]));
    }
    pairs = pairs.sort(by).slice(0, 14).map(refine);
    triples = triples.sort(by).slice(0, 24).map(refine).sort(by);
    pool.push(...pairs, ...triples);
    if (max > 3) {
      const seen = new Set(), quads = [];
      for (const c of triples.slice(0, 4)) for (let k = 0; k < n; k++) {
        const set = [...c.set, k], key = [...set].sort().join();
        if (c.set.includes(k) || seen.has(key)) continue; seen.add(key);
        const w = [...c.w, Math.max(...c.w) * 0.08];
        quads.push({ set, w, e: err(set, w) });
      }
      pool.push(...quads.sort(by).slice(0, 8).map(refine));
    }
    const ranked = pool.map(whole).sort((a, b) => a.score - b.score), chosen = [];
    for (const r of ranked) {
      if (chosen.length >= count) break;
      if (chosen.length && r.e > chosen[0].e + 0.035) continue;
      // An alternative has to be a different idea, not the same mix with a pinch of something.
      const same = chosen.some(c => { const s = c.set.filter(i => r.set.includes(i)).length; return s === Math.min(c.set.length, r.set.length); });
      if (!same) chosen.push(r);
    }
    return chosen.map(r => {
      const ps = r.set.map(i => paints[i]);
      return { error: r.e, rgb: mixRgb(ps, r.parts).map(Math.round),
        items: ps.map((paint, i) => ({ paint, parts: r.parts[i] })).sort((a, b) => b.parts - a.parts) };
    });
  }

  const api = { LIBRARY, STARTER, solve, mixRgb, rgbLab, lin, unlin, hexRgb, rgbHex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Mix = api;
})(globalThis);
