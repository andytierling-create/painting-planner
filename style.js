// Repaints a photo in the owner's painting style: flat brush strokes, glowing colour, violet shadows and ridges of thick paint.
// Runs as a worker, so the app stays responsive. Everything happens on the device.
// The colour numbers below were measured from the owner's own paintings. L, a and b are OKLab lightness and colour.
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const SRGB = Uint8ClampedArray.from({ length: 4097 }, (_, i) => { const v = i / 4096; return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); });
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const far = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

function toLab(px, n) {
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = LIN[px[p]], g = LIN[px[p + 1]], b = LIN[px[p + 2]];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    L[i] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s; A[i] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; B[i] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  }
  return [L, A, B];
}
function linear(L, a, b, out) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  out[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s; out[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s; out[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return out[0] >= -0.002 && out[1] >= -0.002 && out[2] >= -0.002 && out[0] <= 1.002 && out[1] <= 1.002 && out[2] <= 1.002;
}

function blur(src, w, h, r) { // two box passes each way
  if (r < 1) return src;
  let a = src, b = new Float32Array(src.length), c = new Float32Array(src.length);
  const pass = (from, to, n, m, step, line) => {
    const k = 1 / (2 * r + 1);
    for (let y = 0; y < m; y++) {
      const o = y * line, last = o + (n - 1) * step; let sum = from[o] * (r + 1);
      for (let i = 1; i <= r; i++) sum += from[Math.min(last, o + i * step)];
      for (let x = 0; x < n; x++) { to[o + x * step] = sum * k; sum += from[Math.min(last, o + (x + r + 1) * step)] - from[Math.max(o, o + (x - r) * step)]; }
    }
  };
  for (let i = 0; i < 2; i++) { pass(a, b, w, h, 1, w); pass(b, c, h, w, w, 1); a = c; }
  return c;
}

// Colour: full contrast, strong colour, lilac instead of grey, violet in the shadows and cream in the lights.
function grade(lab, n, amount) {
  const [L, A, B] = lab, hist = new Uint32Array(256); let chroma = 0, count = 0;
  for (let i = 0; i < n; i += 3) { hist[clamp(L[i] * 255 | 0, 0, 255)]++; count++; chroma += far(A[i], B[i]); }
  const at = f => { let s = 0; for (let i = 0; i < 256; i++) if ((s += hist[i]) > count * f) return i / 255; return 1; };
  let lo = at(0.01), hi = at(0.99); const mid = (lo + hi) / 2;
  lo = Math.min(lo, mid - 0.2); hi = Math.max(hi, mid + 0.2); // a misty photo stays gentle
  chroma /= count;
  const gain = 1 + amount * clamp(0.105 / (chroma + 0.02) - 1, 0.25, 1.1), t0 = 0.24, t1 = 0.95, rgb = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let v = clamp((L[i] - lo) / (hi - lo), 0, 1);
    v += (v * v * (3 - 2 * v) - v) * 0.5 * amount;
    let l = t0 + v * (t1 - t0); l = L[i] + (l - L[i]) * Math.min(1, 0.4 + 0.6 * amount);
    let a = A[i], b = B[i]; const c = far(a, b), g = c > 0 ? Math.min(gain, 0.225 / c) : 1;
    a *= Math.max(1, g); b *= Math.max(1, g);
    const grey = (1 - smooth(0.015, 0.075, c)) * amount, dark = 1 - smooth(0.25, 0.6, l), light = smooth(0.78, 0.93, l);
    a += grey * (0.032 * (1 - light) + 0.006 * light) + dark * amount * 0.018;
    b += grey * (-0.07 * (1 - light) * (1 - 0.3 * dark) + 0.03 * light) - dark * amount * 0.03;
    while (!linear(l, a, b, rgb) && Math.abs(a) + Math.abs(b) > 0.004) { a *= 0.93; b *= 0.93; }
    L[i] = l; A[i] = a; B[i] = b;
  }
}

// The way the forms run, so strokes can follow them. Plain areas get broad patches of changing direction.
function directions(L, w, h, noise) {
  const n = w * h; let xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
    const gx = L[i + 1] - L[i - 1] + 0.5 * (L[i + 1 - w] - L[i - 1 - w] + L[i + 1 + w] - L[i - 1 + w]), gy = L[i + w] - L[i - w] + 0.5 * (L[i + w - 1] - L[i - w - 1] + L[i + w + 1] - L[i - w + 1]);
    xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy;
  }
  const r = Math.max(2, Math.round(Math.max(w, h) / 110)); xx = blur(xx, w, h, r); yy = blur(yy, w, h, r); xy = blur(xy, w, h, r);
  return (x, y) => {
    const i = clamp(y | 0, 0, h - 1) * w + clamp(x | 0, 0, w - 1), d = xx[i] - yy[i], e = 2 * xy[i], s = far(d, e);
    const along = Math.atan2(e, d) / 2 + Math.PI / 2, sure = s / (s + 0.0006), free = noise(x, y) * Math.PI * 1.6;
    return Math.atan2(sure * Math.sin(2 * along) + (1 - sure) * Math.sin(2 * free), sure * Math.cos(2 * along) + (1 - sure) * Math.cos(2 * free)) / 2;
  };
}

function paint({ px, w, h, brush, colour }, progress) {
  const n = w * h, long = Math.max(w, h);
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const lab = toLab(px, n); grade(lab, n, colour);
  // Smooth noise from a coarse lattice, for stroke direction and drifting colour.
  const lattice = Float32Array.from({ length: 1024 }, rnd), noiseAt = cell => (x, y) => {
    x /= cell; y /= cell; const i = x | 0, j = y | 0, u = smooth(0, 1, x - i), t = smooth(0, 1, y - j), q = (a, b) => lattice[(a * 7 + b * 131) & 1023];
    return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - t) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * t;
  };
  const [L, A, B] = lab.map(p => blur(p, w, h, Math.round(long / 900)));
  const angle = directions(L, w, h, noiseAt(long / 7));
  // The painting: colour, and how thick the paint is. It starts as a warm orange ground that shows between strokes.
  const oL = new Float32Array(n).fill(0.66), oA = new Float32Array(n).fill(0.07), oB = new Float32Array(n).fill(0.11), thick = new Float32Array(n);
  const bristles = Float32Array.from({ length: 4096 }, rnd);

  const layers = [0.05, 0.03, 0.017, 0.0095, 0.0052].map(f => Math.max(3, f * long * brush));
  layers.forEach((width, layer) => {
    const r = Math.round(width / 5), [rL, rA, rB] = [L, A, B].map(p => blur(p, w, h, r)), last = layer === layers.length - 1;
    const step = width * (layer ? 0.62 : 0.5), spots = [];
    for (let y = step / 2; y < h + step / 2; y += step) for (let x = step / 2; x < w + step / 2; x += step) spots.push([clamp(x + (rnd() - 0.5) * step, 0, w - 1), clamp(y + (rnd() - 0.5) * step, 0, h - 1)]);
    for (let i = spots.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [spots[i], spots[j]] = [spots[j], spots[i]]; }
    const need = [0, 0.045, 0.055, 0.065, 0.075][layer], hold = [0.13, 0.1, 0.085, 0.08, 0.08][layer];
    for (const [cx, cy] of spots) {
      const c = (cy | 0) * w + (cx | 0);
      if (layer) { // go smaller only where the bigger brush missed something
        let miss = 0, m = 0; const q = Math.max(1, width / 3 | 0);
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = cx + u * q | 0, Y = cy + v * q | 0; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const i = Y * w + X; miss += far(oL[i] - rL[i], oA[i] - rA[i], oB[i] - rB[i]); m++; }
        if (miss / m < need) continue;
      }
      const t = angle(cx, cy) + (rnd() - 0.5) * (layer < 2 ? 0.5 : 0.25), dx = Math.cos(t), dy = Math.sin(t);
      let sL = rL[c], sA = rA[c], sB = rB[c];
      { const d = far(sL - L[c], sA - A[c], sB - B[c]); if (d > 0.05) { sL = L[c]; sA = A[c]; sB = B[c]; } } // beside an edge, load the brush from this side of it
      const reach = dir => { let s = 0; const max = width * (1.2 + rnd() * 1.4), hop = Math.max(1, width / 6); while (s < max) { const X = cx + dx * dir * (s + hop) | 0, Y = cy + dy * dir * (s + hop) | 0; if (X < 0 || Y < 0 || X >= w || Y >= h) { s += hop; continue; } const i = Y * w + X; if (far(L[i] - sL, A[i] - sA, B[i] - sB) > hold) break; s += hop; } return s; };
      const ahead = Math.max(reach(1), width * 0.35), back = Math.max(reach(-1), width * 0.35);
      // Each stroke is its own mix: planes of slightly different value and temperature.
      const wander = last ? 0.35 : 1, warm = (rnd() - 0.5) * wander;
      sL += (rnd() - 0.5) * 0.05 * wander; sA += warm * 0.022; sB += warm * 0.036;
      const strong = 1 + (rnd() - 0.4) * 0.22 * wander; sA *= strong; sB *= strong;
      const half = width / 2 * (0.8 + rnd() * 0.35), start = rnd() * 3000 | 0, hair = Math.max(1, long / 1100), body = 0.6 + rnd() * 0.4;
      const ex = Math.abs(dx) * Math.max(ahead, back) + Math.abs(dy) * half + 2, ey = Math.abs(dy) * Math.max(ahead, back) + Math.abs(dx) * half + 2;
      const x0 = Math.max(0, cx - ex | 0), x1 = Math.min(w - 1, cx + ex | 0), y0 = Math.max(0, cy - ey | 0), y1 = Math.min(h - 1, cy + ey | 0);
      const keep = hold * 1.25, keep2 = keep * keep;
      for (let y = y0; y <= y1; y++) {
        // Only the part of this row that the stroke crosses.
        let from = x0, to = x1; const Y = y - cy;
        const span = (k, lo, hi) => { if (Math.abs(k) < 1e-6) return; const p = lo / k, q = hi / k; from = Math.max(from, Math.ceil(cx + Math.min(p, q))); to = Math.min(to, Math.floor(cx + Math.max(p, q))); };
        span(dx, -back - Y * dy, ahead - Y * dy); span(-dy, -half - Y * dx, half - Y * dx);
        for (let x = from, i = y * w + from; x <= to; x++, i++) {
          const u = (x - cx) * dx + Y * dy, v = Y * dx - (x - cx) * dy, side = Math.abs(v) / half;
          if (side > 1) continue;
          const lane = (v + half) / hair + start, k = lane | 0, f = lane - k, hairs = bristles[k & 4095] * (1 - f) + bristles[k + 1 & 4095] * f;
          if (u > ahead - hairs * width * 0.22 || u < -back + hairs * width * 0.12) continue; // ragged ends
          const p = L[i] - sL, q = A[i] - sA, z = B[i] - sB;
          if (p * p + q * q + z * z > keep2) continue; // stop at the edges of things
          const cover = side > 0.9 ? 0.75 : 0.96, streak = (hairs - 0.5) * 0.05;
          oL[i] += (sL + streak - oL[i]) * cover; oA[i] += (sA - oA[i]) * cover; oB[i] += (sB - oB[i]) * cover;
          thick[i] = thick[i] * 0.25 + body * (0.35 + hairs * 0.5 + (side > 0.8 ? 0.45 : 0) + (u > ahead - width * 0.3 ? 0.25 : 0));
        }
      }
    }
    progress((layer + 1) / (layers.length + 1));
  });

  // Light from the top left catches the ridges.
  const out = new Uint8ClampedArray(n * 4), rgb = [0, 0, 0], relief = blur(thick, w, h, long > 1200 ? 1 : 0);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const e = x < w - 1 ? i + 1 : i, s = y < h - 1 ? i + w : i, slope = (relief[i] - relief[e]) * -0.6 + (relief[i] - relief[s]) * -0.8;
    linear(clamp(oL[i] + clamp(slope * 0.4, -0.09, 0.11), 0, 1), oA[i], oB[i], rgb);
    for (let j = 0; j < 3; j++) out[i * 4 + j] = SRGB[clamp(rgb[j], 0, 1) * 4096 | 0];
    out[i * 4 + 3] = 255;
  }
  return out;
}

self.onmessage = e => {
  try {
    const out = paint(e.data, done => self.postMessage({ done }));
    self.postMessage({ px: out }, [out.buffer]);
  } catch (error) { self.postMessage({ error: String(error) }); }
};
