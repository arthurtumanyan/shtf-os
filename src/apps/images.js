// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Images: viewer for pictures stored in the vault. Rendered through <img> from a blob URL
// (an SVG in <img> can't run scripts). Zoom, pan, rotate, fit, next/previous, download.
// Edit mode (png, jpg, webp, gif, bmp, avif): pencil, text, invert, greyscale, brightness, contrast, rotate, undo, save.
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
      const viewTop = h('div', { class: 'toolbar' }, b('Open', 'open', async () => { const n = await K.pickVaultFile('Open image', EXTS, V); if (n) show(n); }),
          b('', 'chevron', () => step(-1), 'Previous (←)'), b('', 'chevron', () => step(1), 'Next (→)'), h('span', { class: 'sep' }),
          b('−', 'x', () => zoom(0.8), 'Zoom out'), b('+', 'plus', () => zoom(1.25), 'Zoom in'), b('Fit', 'image', () => { fit = true; apply(); }, 'Fit to window (0)'), b('1:1', 'check', () => { fit = false; scale = 1; tx = ty = 20; apply(); }, 'Actual size'),
          b('Rotate', 'rotate', () => { rot = (rot + 90) % 360; fit = true; apply(); }),
          b('Edit', 'pen', () => startEdit(), 'Draw, add text, adjust colours'),
          b('Download', 'download', () => { if (curBytes) K.download(K.base(curName), curBytes, MIME[K.ext(curName)]); }));
      const viewBot = h('div', { class: 'statusbar' }, info, h('span', { class: 'mut' }, 'Scroll = zoom · drag = pan · double-click = fit · ←/→ = next'));
      win.body.append(viewTop, stage, viewBot);

      // ---------------- edit mode
      const RASTER = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];
      let editing = null;
      async function startEdit() {
        if (editing) return;
        if (!curBytes || !curName) return K.ui.toast('Open an image first', 'warn');
        const ext = K.ext(curName); if (!RASTER.includes(ext)) return K.ui.toast('Only png, jpg, webp, gif, bmp and avif pictures can be edited', 'warn');
        let bm; try { bm = await createImageBitmap(new Blob([curBytes], { type: MIME[ext] })); } catch (e) { return K.ui.toast('Cannot decode this image', 'bad'); }
        if (bm.width * bm.height > 24e6) { bm.close(); return K.ui.toast('Too large to edit here (24 megapixels at most)', 'warn'); }
        const cv = h('canvas', { width: bm.width, height: bm.height, style: { margin: 'auto', touchAction: 'none', cursor: 'crosshair', background: '#fff', flex: 'none' } });
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0); bm.close();
        const area = h('div', { class: 'imgstage', style: { display: 'flex', overflow: 'auto', flex: 1, position: 'relative' } }, cv);
        const undo = [], maxUndo = Math.max(1, Math.min(12, Math.floor(200e6 / (cv.width * cv.height * 4)))); let dirty = false, z = 1, tool = 'pen';
        const snap = () => { undo.push({ w: cv.width, h: cv.height, d: g.getImageData(0, 0, cv.width, cv.height) }); if (undo.length > maxUndo) undo.shift(); dirty = true; setBtns(); };
        const doUndo = () => { const u = undo.pop(); if (!u) return; cv.width = u.w; cv.height = u.h; g.putImageData(u.d, 0, 0); setZoom(z); setBtns(); };
        const setZoom = nz => { z = Math.max(0.05, Math.min(16, nz)); cv.style.width = Math.round(cv.width * z) + 'px'; cv.style.height = Math.round(cv.height * z) + 'px'; zinfo.textContent = Math.round(z * 100) + '%  ·  ' + cv.width + '×' + cv.height; };
        const fitZoom = () => { const r = area.getBoundingClientRect(); setZoom(Math.min((r.width - 4) / cv.width, (r.height - 4) / cv.height, 1)); };
        const px = fn => { snap(); const im = g.getImageData(0, 0, cv.width, cv.height); fn(im.data); g.putImageData(im, 0, 0); };
        const colour = h('input', { type: 'color', value: '#e03131', title: 'Pen and text colour', style: { width: '34px', height: '28px', padding: 0 } });
        const size = h('select', { class: 'inp', title: 'Pen width / text size', style: { width: 'auto' } }, ...[['2', 'Fine'], ['5', 'Medium'], ['10', 'Thick'], ['22', 'Marker']].map(([v, l]) => h('option', { value: v, selected: v === '5' }, l)));
        const zinfo = h('span', { class: 'mut', style: { fontSize: '12px', marginLeft: 'auto' } });
        const tb = (label, icon, fn, title) => h('button', { class: 'btn sm', title: title || label, onclick: fn }, icon ? K.icon(icon, 14) : null, label);
        const toolBtns = {}; const setTool = t => { tool = t; for (const k in toolBtns) toolBtns[k].classList.toggle('pri', k === t); cv.style.cursor = t === 'text' ? 'text' : 'crosshair'; };
        toolBtns.pen = tb('Pencil', 'pen', () => setTool('pen')); toolBtns.text = tb('Text', 'text', () => setTool('text'), 'Click the picture to add text');
        const undoB = tb('Undo', 'rotate', doUndo, 'Undo (Ctrl+Z)'), saveB = tb('Save', 'save', () => save(false), 'Save over this file (older version stays in the vault history)');
        const setBtns = () => { undoB.disabled = !undo.length; saveB.disabled = !dirty; };
        const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); };
        // pointer: pencil strokes and text placement, in image pixels
        const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
        let stroke = false, lp = null;
        cv.addEventListener('pointerdown', async e => {
          const p = pos(e);
          if (tool === 'pen') {
            snap(); stroke = true; lp = p; cv.setPointerCapture(e.pointerId); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = colour.value; g.lineWidth = +size.value * Math.max(1, Math.max(cv.width, cv.height) / 1000);
            g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + 0.01, p.y); g.stroke();
          } else {
            const t = await K.ui.prompt('Add text', 'Text (use a short line)', ''); if (!t) return;
            snap(); const fs = Math.round(+size.value * 4 * Math.max(1, Math.max(cv.width, cv.height) / 1000)); g.font = `bold ${fs}px system-ui, sans-serif`; g.textBaseline = 'top'; g.lineJoin = 'round';
            g.lineWidth = Math.max(2, fs / 8); g.strokeStyle = lum(colour.value) > 140 ? '#000' : '#fff'; g.fillStyle = colour.value;
            t.split('\n').slice(0, 8).forEach((ln, i) => { const y = p.y + i * fs * 1.15; g.strokeText(ln.slice(0, 200), p.x, y); g.fillText(ln.slice(0, 200), p.x, y); });
          }
        });
        cv.addEventListener('pointermove', e => { if (!stroke) return; const p = pos(e); g.beginPath(); g.moveTo(lp.x, lp.y); g.lineTo(p.x, p.y); g.stroke(); lp = p; });
        const end = () => { stroke = false; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
        async function save(asNew) {
          if (V.state !== 'open') return K.ui.toast('Unlock the vault first', 'warn');
          let name = curName, mt = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }[K.ext(name)];
          if (asNew || !mt) {
            const m = /^(.*?)(\.[^./]+)?$/.exec(name); const ext = mt ? '.' + K.ext(name) : '.png';
            const n = await K.ui.prompt('Save as', 'File name in the vault' + (mt ? '' : ' (this format is saved as png)'), m[1] + ' edited' + ext); if (!n) return; name = n.replace(/^\/+/, '');
            if (!mt || K.ext(name) !== K.ext(curName)) { const e2 = K.ext(name); mt = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }[e2]; if (!mt) { name += '.png'; mt = 'image/png'; } }
            if (V.has(name) && name !== curName && !(await K.ui.confirm('“' + name + '” already exists. Replace it? The old version stays in the vault history.', { ok: 'Replace', danger: true }))) return;
          }
          const blob = await new Promise(r => cv.toBlob(r, mt, 0.92)); if (!blob) return K.ui.toast('Could not encode the picture', 'bad');
          await V.put(name, new Uint8Array(await blob.arrayBuffer()), mt); dirty = false; setBtns(); K.ui.toast('Saved ' + name, 'ok'); curName = name; curBytes = new Uint8Array(await blob.arrayBuffer());
        }
        async function done() {
          if (dirty && !(await K.ui.confirm('Leave the editor without saving your changes?', { ok: 'Discard', danger: true }))) return;
          const keep = curName; editing = null; bar.remove(); bar2.remove(); area.remove(); viewTop.style.display = viewBot.style.display = stage.style.display = ''; await show(keep);
        }
        const bar = h('div', { class: 'toolbar', style: { flexWrap: 'wrap', gap: '6px' } },
          toolBtns.pen, toolBtns.text, colour, size, h('span', { class: 'sep' }),
          tb('Invert', 'sun', () => px(d => { for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } })),
          tb('Grey', 'moon', () => px(d => { for (let i = 0; i < d.length; i += 4) { const v = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = v; } })),
          tb('Bright +', null, () => px(d => { for (let i = 0; i < d.length; i += 4) { d[i] += 20; d[i + 1] += 20; d[i + 2] += 20; } })), tb('Bright −', null, () => px(d => { for (let i = 0; i < d.length; i += 4) { d[i] -= 20; d[i + 1] -= 20; d[i + 2] -= 20; } })),
          tb('Contrast +', null, () => px(d => { for (let i = 0; i < d.length; i += 4) { d[i] = (d[i] - 128) * 1.25 + 128; d[i + 1] = (d[i + 1] - 128) * 1.25 + 128; d[i + 2] = (d[i + 2] - 128) * 1.25 + 128; } })),
          tb('Contrast −', null, () => px(d => { for (let i = 0; i < d.length; i += 4) { d[i] = (d[i] - 128) * 0.8 + 128; d[i + 1] = (d[i + 1] - 128) * 0.8 + 128; d[i + 2] = (d[i + 2] - 128) * 0.8 + 128; } })),
          tb('Rotate', 'rotate', () => { snap(); const t = document.createElement('canvas'); t.width = cv.height; t.height = cv.width; const c2 = t.getContext('2d'); c2.translate(t.width, 0); c2.rotate(Math.PI / 2); c2.drawImage(cv, 0, 0); cv.width = t.width; cv.height = t.height; g.drawImage(t, 0, 0); fitZoom(); }, 'Rotate 90° clockwise'),
          h('span', { class: 'sep' }), tb('−', null, () => setZoom(z / 1.25), 'Zoom out'), tb('+', null, () => setZoom(z * 1.25), 'Zoom in'), tb('Fit', null, fitZoom), tb('1:1', null, () => setZoom(1)), zinfo),
          bar2 = h('div', { class: 'toolbar', style: { borderTop: 0 } }, undoB, saveB, tb('Save as…', 'download', () => save(true)), h('span', { class: 'sp' }), tb('Done', 'check', done, 'Back to the viewer'));
        viewTop.style.display = viewBot.style.display = stage.style.display = 'none';
        win.body.append(bar, bar2, area); editing = { bar, bar2, area };
        setTool('pen'); setBtns(); requestAnimationFrame(fitZoom);
        area.tabIndex = 0; area.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); } });
      }
      win.onArgs = a => { if (a && a.name) show(a.name); };
      win.cleanup(() => { if (url) URL.revokeObjectURL(url); });
      if (args.name) show(args.name);
      return win;
    },
  });
})();
