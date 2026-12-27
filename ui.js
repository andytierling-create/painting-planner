// Small helpers shared by the screens.
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  if (props.style) e.style.cssText = props.style;
  if (props.label) e.setAttribute('aria-label', props.label);
  e.append(...kids); return e;
};
const rgbCss = c => `rgb(${c.map(Math.round).join()})`;
// iPadOS 15.0 to 15.3 has no dialogs of its own, so give ours the same few methods.
document.querySelectorAll('dialog').forEach(d => {
  if (d.showModal) return;
  d.classList.add('plain-dialog');
  d.showModal = () => d.setAttribute('open', ''); d.close = () => d.removeAttribute('open');
});
let toastTimer;
function toast(text) {
  const t = $('toast'), open = [...document.querySelectorAll('dialog[open]')].pop();
  (open || document.body).append(t); // an open dialog covers everything outside it
  t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}
async function decode(blob, longest = 1800) { // a photo file as a canvas, turned upright and no larger than needed
  const url = URL.createObjectURL(blob), img = new Image();
  try {
    img.src = url; await img.decode();
    const k = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight));
    const c = el('canvas', { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) });
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
