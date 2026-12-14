// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Images: viewer for pictures stored in the vault. Rendered through <img> from a blob URL
// (an SVG in <img> can't run scripts). Zoom, pan, rotate, fit, next/previous, download.
(() => {
  const K = SHTF, { h } = K;
  const EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif'];
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif' };
  K.registerApp({
    id: 'images', name: 'Images', icon: 'image', desc: 'Image viewer',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Images', icon: 'image', appId: 'images', w: 820, h: 560, minW: 420 });
      let curBytes = null, names = [], idx = -1, url = null, scale = 1, fit = true, rot = 0, tx = 0, ty = 0, nat = [0, 0], curName = null;
      const img = h('img', { alt: '', draggable: false, style: { position: 'absolute', transformOrigin: '0 0', userSelect: 'none', maxWidth: 'none' } });
      const stage = h('div', { class: 'imgstage', tabindex: 0 }, img);
      const info = h('span'), empty = h('div', { class: 'center', style: { position: 'absolute', inset: 0 } }, K.icon('image', 48), h('div', null, 'Open an image from the vault, or drag one from your computer onto this window.'));
      stage.append(empty);
      const apply = () => {
        const r = stage.getBoundingClientRect(); const sw = rot % 180 ? nat[1] : nat[0], sh = rot % 180 ? nat[0] : nat[1];
        if (fit && sw) scale = Math.min(r.width / sw, r.height / sh, 1);
        const w = nat[0] * scale, hh = nat[1] * scale;
        if (fit) { tx = (r.width - (rot % 180 ? hh : w)) / 2; ty = (r.height - (rot % 180 ? w : hh)) / 2; }
        // rotate about the image's own top-left then translate so the rotated box sits at tx,ty
        const off = { 0: [0, 0], 90: [hh, 0], 180: [w, hh], 270: [0, w] }[rot];
        img.style.width = nat[0] + 'px'; img.style.height = nat[1] + 'px';
        img.style.transform = `translate(${tx + off[0]}px,${ty + off[1]}px) rotate(${rot}deg) scale(${scale})`;
        info.textContent = (curName ? K.base(curName) + ' · ' : '') + (nat[0] ? `${nat[0]}×${nat[1]} · ${Math.round(scale * 100)}%` : '') + (names.length > 1 ? ` · ${idx + 1}/${names.length}` : '');
      };
      async function show(n) {
        try {
          const f = await V.get(n); curBytes = f.bytes; if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(new Blob([f.bytes], { type: MIME[K.ext(n)] || 'image/*' }));
          curName = n; rot = 0; fit = true; img.onload = () => { nat = [img.naturalWidth || 300, img.naturalHeight || 150]; empty.remove(); apply(); };
          img.onerror = () => K.ui.toast('Cannot display ' + n, 'bad'); img.src = url; win.setTitle(K.base(n));
          if (V.state === 'open') { names = V.list().map(x => x.name).filter(x => EXTS.includes(K.ext(x))); idx = names.indexOf(n); }
        } catch (e) { K.ui.toast(e.message, 'bad'); }
      }
      const step = d => { if (names.length) show(names[(idx + d + names.length) % names.length]); };
      const zoom = (f, cx, cy) => { const r = stage.getBoundingClientRect(); cx = cx ?? r.width / 2; cy = cy ?? r.height / 2; fit = false; const ns = Math.max(0.02, Math.min(32, scale * f)); tx = cx - (cx - tx) * ns / scale; ty = cy - (cy - ty) * ns / scale; scale = ns; apply(); };
      stage.addEventListener('wheel', e => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
      let drag = null;
      stage.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, tx, ty }; stage.setPointerCapture(e.pointerId); stage.focus(); });
      stage.addEventListener('pointermove', e => { if (!drag) return; fit = false; tx = drag.tx + e.clientX - drag.x; ty = drag.ty + e.clientY - drag.y; apply(); });
      stage.addEventListener('pointerup', () => { drag = null; });
      stage.addEventListener('dblclick', () => { fit = true; apply(); });
      stage.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === '+' || e.key === '=') zoom(1.25); else if (e.key === '-') zoom(0.8); else if (e.key === '0') { fit = true; apply(); } });
      new ResizeObserver(() => apply()).observe(stage);
      // local file dropped on this window: view without storing anything
      stage.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
      stage.addEventListener('drop', async e => { const f = e.dataTransfer.files[0]; if (!f || !EXTS.includes(K.ext(f.name))) return; e.preventDefault(); e.stopPropagation(); const b = new Uint8Array(await f.arrayBuffer()); curBytes = b; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob([b], { type: MIME[K.ext(f.name)] })); curName = f.name; names = []; rot = 0; fit = true; img.onload = () => { nat = [img.naturalWidth, img.naturalHeight]; empty.remove(); apply(); }; img.src = url; win.setTitle(f.name); });
      const b = (label, icon, fn, t) => h('button', { class: 'btn', title: t || label, onclick: fn }, K.icon(icon, 15), label);
      win.body.append(
        h('div', { class: 'toolbar' }, b('Open', 'open', async () => { const n = await K.pickVaultFile('Open image', EXTS, V); if (n) show(n); }),
          b('', 'chevron', () => step(-1), 'Previous (←)'), b('', 'chevron', () => step(1), 'Next (→)'), h('span', { class: 'sep' }),
          b('−', 'x', () => zoom(0.8), 'Zoom out'), b('+', 'plus', () => zoom(1.25), 'Zoom in'), b('Fit', 'image', () => { fit = true; apply(); }, 'Fit to window (0)'), b('1:1', 'check', () => { fit = false; scale = 1; tx = ty = 20; apply(); }, 'Actual size'),
          b('Rotate', 'rotate', () => { rot = (rot + 90) % 360; fit = true; apply(); }),
          b('Download', 'download', () => { if (curBytes) K.download(K.base(curName), curBytes, MIME[K.ext(curName)]); })),
        stage, h('div', { class: 'statusbar' }, info, h('span', { class: 'mut' }, 'Scroll = zoom · drag = pan · double-click = fit · ←/→ = next')));
      win.onArgs = a => { if (a && a.name) show(a.name); };
      win.cleanup(() => { if (url) URL.revokeObjectURL(url); });
      if (args.name) show(args.name);
      return win;
    },
  });
})();
