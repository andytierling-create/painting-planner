// Choosing which part of the photo to use, freely or in the shape of a canvas.
const Crop = (() => {
  const SHAPES = [['free', 'Free'], ['1:1', 'Square', 1, 1], ['4:5', '4:5', 4, 5], ['3:4', '3:4', 3, 4], ['5:7', '5:7', 5, 7], ['2:3', '2:3', 2, 3]];
  const view = $('crop-view'), ctx = view.getContext('2d');
  let on = null; // { img, r: rect in photo pixels, shape: { key, w, h }, done }
  let W = 0, H = 0, k = 1, ox = 0, oy = 0;

  function open(img, rect, shape, done) {
    on = { img, r: { x: rect.x * img.width, y: rect.y * img.height, w: rect.w * img.width, h: rect.h * img.height }, shape: shape ? { ...shape } : { key: 'free' }, done };
    $('editor').classList.add('cropping'); view.hidden = false;
    $('canvas-w').value = on.shape.key === 'canvas' ? on.shape.w : ''; $('canvas-h').value = on.shape.key === 'canvas' ? on.shape.h : '';
    sync(); size();
  }
  function close(rect, shape) {
    if (!on) return;
    const { done } = on; on = null; drag = null; view.hidden = true; $('editor').classList.remove('cropping');
    done(rect, shape);
  }
  const ratio = () => on.shape.key === 'free' ? 0 : on.shape.w / on.shape.h;

  function size() {
    const b = $('stage').getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); W = b.width; H = b.height;
    view.width = Math.round(W * d); view.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0);
    k = Math.min((W - 48) / on.img.width, (H - 48) / on.img.height); ox = (W - on.img.width * k) / 2; oy = (H - on.img.height * k) / 2; draw();
  }
  new ResizeObserver(() => { if (on) size(); }).observe($('stage'));

  function draw() {
    const { img, r } = on, x = ox + r.x * k, y = oy + r.y * k, w = r.w * k, h = r.h * k;
    ctx.clearRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, ox, oy, img.width * k, img.height * k);
    ctx.fillStyle = 'rgba(28,28,27,.62)'; ctx.beginPath(); ctx.rect(ox - 1, oy - 1, img.width * k + 2, img.height * k + 2); ctx.rect(x, y, w, h); ctx.fill('evenodd');
    const line = (c, t, f) => { ctx.strokeStyle = c; ctx.lineWidth = t; ctx.beginPath(); f(); ctx.stroke(); };
    line('rgba(255,255,255,.55)', 1, () => { for (const f of [1 / 3, 2 / 3]) { ctx.moveTo(x + w * f, y); ctx.lineTo(x + w * f, y + h); ctx.moveTo(x, y + h * f); ctx.lineTo(x + w, y + h * f); } });
    line('#1c1c1b', 4, () => ctx.rect(x, y, w, h)); line('#fff', 2, () => ctx.rect(x, y, w, h));
    for (const hx of [-1, 0, 1]) for (const hy of [-1, 0, 1]) if (hx || hy) {
      const cx = x + w * (hx + 1) / 2, cy = y + h * (hy + 1) / 2, s = hx && hy ? 9 : 6;
      ctx.beginPath(); ctx.arc(cx, cy, s, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#1c1c1b'; ctx.stroke();
    }
  }

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  function resize(r, hx, hy, dx, dy) { // r: the rectangle when the drag began
    const PW = on.img.width, PH = on.img.height, min = Math.max(PW, PH) * 0.05, R = ratio();
    if (!R) {
      let { x, y, w, h } = r;
      if (hx > 0) w = clamp(w + dx, min, PW - x); else if (hx < 0) { const right = x + w; x = clamp(x + dx, 0, right - min); w = right - x; }
      if (hy > 0) h = clamp(h + dy, min, PH - y); else if (hy < 0) { const low = y + h; y = clamp(y + dy, 0, low - min); h = low - y; }
      return { x, y, w, h };
    }
    // Fixed shape: the opposite corner stays put, or the opposite side with the middle kept in line.
    const ax = hx > 0 ? r.x : hx < 0 ? r.x + r.w : r.x + r.w / 2, ay = hy > 0 ? r.y : hy < 0 ? r.y + r.h : r.y + r.h / 2;
    const roomX = hx > 0 ? PW - ax : hx < 0 ? ax : 2 * Math.min(ax, PW - ax), roomY = hy > 0 ? PH - ay : hy < 0 ? ay : 2 * Math.min(ay, PH - ay);
    const byX = r.w + hx * dx, byY = (r.h + hy * dy) * R, want = hx && hy ? Math.max(byX, byY) : hx ? byX : byY;
    const w = Math.min(Math.max(want, min, min * R), roomX, roomY * R), h = w / R;
    return { w, h, x: hx > 0 ? ax : hx < 0 ? ax - w : ax - w / 2, y: hy > 0 ? ay : hy < 0 ? ay - h : ay - h / 2 };
  }
  const move = (r, dx, dy) => ({ ...r, x: clamp(r.x + dx, 0, on.img.width - r.w), y: clamp(r.y + dy, 0, on.img.height - r.h) });
  function reshape() { // the largest crop of this shape, centred where the last one was
    const R = ratio(), { width: PW, height: PH } = on.img, r = on.r;
    if (R) { const w = Math.min(PW, PH * R), h = w / R; on.r = move({ x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }, 0, 0); }
    sync(); draw();
  }

  /* ---------- Controls ---------- */
  function sync() {
    [...$('crop-shapes').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.k === on.shape.key));
    $('crop-swap').disabled = on.shape.key === 'free' || on.shape.key === '1:1'; $('crop-swap').style.opacity = $('crop-swap').disabled ? 0.4 : 1;
  }
  $('crop-shapes').append(...SHAPES.map(([key, name, a, b]) => {
    const e = el('button', { textContent: name, onclick: () => { // canvas shapes start the same way round as the photo
      const wide = on.img.width > on.img.height; on.shape = key === 'free' ? { key } : { key, w: wide ? b : a, h: wide ? a : b };
      $('canvas-w').value = $('canvas-h').value = ''; reshape();
    } });
    e.dataset.k = key; return e;
  }));
  $('canvas-w').oninput = $('canvas-h').oninput = () => {
    const w = +$('canvas-w').value, h = +$('canvas-h').value;
    if (w > 0 && h > 0 && w / h < 20 && h / w < 20) { on.shape = { key: 'canvas', w, h }; reshape(); }
  };
  $('crop-swap').onclick = () => {
    on.shape = { key: on.shape.key, w: on.shape.h, h: on.shape.w };
    if (on.shape.key === 'canvas') { $('canvas-w').value = on.shape.w; $('canvas-h').value = on.shape.h; }
    reshape();
  };
  $('crop-all').onclick = () => { on.shape = { key: 'free' }; on.r = { x: 0, y: 0, w: on.img.width, h: on.img.height }; $('canvas-w').value = $('canvas-h').value = ''; sync(); draw(); };
  $('crop-cancel').onclick = () => close();
  $('crop-done').onclick = () => { const { r, img, shape } = on; close({ x: r.x / img.width, y: r.y / img.height, w: r.w / img.width, h: r.h / img.height }, shape); };

  /* ---------- Dragging ---------- */
  let drag = null;
  const at = e => { const b = view.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  view.onpointerdown = e => {
    if (drag || !on) return;
    const p = at(e), r = on.r; let best = null;
    for (const hx of [-1, 0, 1]) for (const hy of [-1, 0, 1]) if (hx || hy) {
      const d = Math.hypot(p.x - ox - (r.x + r.w * (hx + 1) / 2) * k, p.y - oy - (r.y + r.h * (hy + 1) / 2) * k) - (hx && hy ? 6 : 0); // corners win ties
      if (d < 30 && (!best || d < best.d)) best = { d, hx, hy };
    }
    const x = (p.x - ox) / k, y = (p.y - oy) / k, inside = x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
    if (!best && !inside) return;
    try { view.setPointerCapture(e.pointerId); } catch {}
    drag = { id: e.pointerId, p, r: { ...r }, h: best };
  };
  view.onpointermove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = at(e), dx = (p.x - drag.p.x) / k, dy = (p.y - drag.p.y) / k;
    on.r = drag.h ? resize(drag.r, drag.h.hx, drag.h.hy, dx, dy) : move(drag.r, dx, dy); draw();
  };
  view.onpointerup = view.onpointercancel = e => { if (drag?.id === e.pointerId) drag = null; };
  view.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault(); const q = 8 / k; on.r = e.shiftKey ? resize(on.r, 1, 1, d[0] * q, d[1] * q) : move(on.r, d[0] * q, d[1] * q); draw(); // Shift changes the size
  };
  return { open, close };
})();
