// "Turn a photo into my style": choose a photo, wait a few seconds, save the painted picture.
(() => {
  const LONG_SIDE = 1800; // small photos are enlarged to this, so the strokes stay crisp
  const view = $('style-view'), choice = { brush: 1, colour: 1 };
  let photo = null, worker = null, file = null; // file: the finished picture, ready to save

  function stop() { if (worker) worker.terminate(); worker = null; $('style-stage').classList.remove('busy'); }
  function close() { stop(); photo = file = null; view.width = view.height = 1; $('style').close(); }
  function failed() { stop(); $('style-hint').textContent = 'This photo could not be painted. Try again, or choose another photo.'; }

  function start() {
    stop(); file = null; $('style-save').disabled = true;
    for (const key of ['brush', 'colour']) [...$('style-' + key).children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === choice[key]));
    const { width: w, height: h } = photo, px = photo.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    $('style-stage').classList.add('busy'); $('style-progress').value = 0; $('style-hint').textContent = 'Painting your photo…';
    const mine = worker = new Worker('style.js');
    mine.onerror = failed;
    mine.onmessage = ({ data }) => {
      if (mine !== worker) return;
      if (data.error) return failed();
      if (data.done) { $('style-progress').value = data.done; return; }
      view.getContext('2d').putImageData(new ImageData(data.px, w, h), 0, 0); stop();
      // Made ready now, because the phone only opens its save sheet straight after a tap.
      view.toBlob(blob => {
        if (!photo || worker) return; // closed or repainting since
        if (!blob) return failed();
        file = new File([blob], 'In my style.jpg', { type: 'image/jpeg' });
        $('style-save').disabled = false;
        $('style-hint').textContent = shares() ? 'To keep it in your gallery, tap Save, then Save Image.' : 'Save puts the picture in your downloads.';
      }, 'image/jpeg', 0.94);
    };
    mine.postMessage({ px, w, h, ...choice }, [px.buffer]);
  }
  // Phones and tablets save to Photos from the share sheet. Computers download the file.
  const shares = () => matchMedia('(pointer: coarse)').matches && !!navigator.canShare && navigator.canShare({ files: [file] });

  $('style-file').onchange = async () => {
    const chosen = $('style-file').files[0]; $('style-file').value = '';
    if (!chosen) return;
    let c;
    try { c = await decode(chosen, LONG_SIDE); } catch { return toast('That file could not be opened as a photo. Try a JPEG or PNG.'); }
    const k = LONG_SIDE / Math.max(c.width, c.height);
    if (k > 1) {
      const big = el('canvas', { width: Math.max(1, Math.round(c.width * k)), height: Math.max(1, Math.round(c.height * k)) }), x = big.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, big.width, big.height); c = big;
    }
    photo = c; view.width = c.width; view.height = c.height; view.getContext('2d').drawImage(c, 0, 0);
    if (!$('style').hasAttribute('open')) $('style').showModal();
    start();
  };
  for (const key of ['brush', 'colour']) [...$('style-' + key).children].forEach(b => { b.onclick = () => { if (choice[key] !== +b.dataset.v) { choice[key] = +b.dataset.v; start(); } }; });
  $('style-here').onclick = $('style-another').onclick = () => $('style-file').click();
  $('style-close').onclick = close;
  $('style').addEventListener('cancel', e => { if (e.target === $('style')) { e.preventDefault(); close(); } });
  $('style-save').onclick = async () => {
    if (!file) return;
    if (shares()) {
      try { await navigator.share({ files: [file] }); } catch (error) { if (error.name !== 'AbortError') toast('The picture could not be saved. Tap Save to try again.'); }
      return;
    }
    const url = URL.createObjectURL(file); el('a', { href: url, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
})();
