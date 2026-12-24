// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Images: viewer for pictures stored in the vault. Rendered through <img> from a blob URL
// (an SVG in <img> can't run scripts). Zoom, pan, rotate, fit, next/previous, download.
// Edit mode (png, jpg, webp, gif, bmp, avif): pencil, eraser, line, rectangle, ellipse, fill, colour picker, palette, text, invert, greyscale, brightness, contrast, rotate, undo, save. New starts a blank picture.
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
          b('Edit', 'pen', () => startEdit(), 'Draw, add text, adjust colours'), b('New', 'plus', () => startEdit(true), 'Start a blank picture'),
          b('Download', 'download', () => { if (curBytes) K.download(K.base(curName), curBytes, MIME[K.ext(curName)]); }));
      const viewBot = h('div', { class: 'statusbar' }, info, h('span', { class: 'mut' }, 'Scroll = zoom · drag = pan · double-click = fit · ←/→ = next'));
      win.body.append(viewTop, stage, viewBot);

      // ---------------- edit mode
      const RASTER = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];
      let editing = null;
      async function startEdit(blank) {
        if (editing) return;
        let bm = null; const prev = curName;
        if (blank === true) {
          const sz = await K.ui.prompt('New picture', 'Size in pixels, width x height (up to 4000 x 4000)', '800x600'); if (!sz) return;
          const m = /^\s*(\d{1,4})\s*[x×,]\s*(\d{1,4})\s*$/i.exec(sz); const bw = m && +m[1], bh = m && +m[2];
          if (!m || bw < 1 || bh < 1 || bw > 4000 || bh > 4000 || bw * bh > 24e6) return K.ui.toast('Enter a size such as 800x600 (at most 4000 x 4000)', 'warn');
          bm = { width: bw, height: bh, close() {}, blank: true }; curName = null; curBytes = null;
        } else {
          if (!curBytes || !curName) return K.ui.toast('Open an image first, or press New', 'warn');
          const ext = K.ext(curName); if (!RASTER.includes(ext)) return K.ui.toast('Only png, jpg, webp, gif, bmp and avif pictures can be edited', 'warn');
          try { bm = await createImageBitmap(new Blob([curBytes], { type: MIME[ext] })); } catch (e) { return K.ui.toast('Cannot decode this image', 'bad'); }
          if (bm.width * bm.height > 24e6) { bm.close(); return K.ui.toast('Too large to edit here (24 megapixels at most)', 'warn'); }
        }
        const cv = h('canvas', { width: bm.width, height: bm.height, style: { margin: 'auto', touchAction: 'none', cursor: 'crosshair', background: '#fff', flex: 'none' } });
        const g = cv.getContext('2d', { willReadFrequently: true }); if (bm.blank) { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); } else g.drawImage(bm, 0, 0); bm.close();
        const area = h('div', { class: 'imgstage', style: { display: 'flex', overflow: 'auto', flex: 1, position: 'relative' } }, cv);
        const undo = [], maxUndo = Math.max(1, Math.min(12, Math.floor(200e6 / (cv.width * cv.height * 4)))); let dirty = !!bm.blank, z = 1, tool = 'pen';
        const snap = () => { undo.push({ w: cv.width, h: cv.height, d: g.getImageData(0, 0, cv.width, cv.height) }); if (undo.length > maxUndo) undo.shift(); dirty = true; setBtns(); };
        const doUndo = () => { const u = undo.pop(); if (!u) return; cv.width = u.w; cv.height = u.h; g.putImageData(u.d, 0, 0); setZoom(z); setBtns(); };
        const setZoom = nz => { clearSel(); z = Math.max(0.05, Math.min(16, nz)); cv.style.width = Math.round(cv.width * z) + 'px'; cv.style.height = Math.round(cv.height * z) + 'px'; zinfo.textContent = Math.round(z * 100) + '%  ·  ' + cv.width + '×' + cv.height; };
        const fitZoom = () => { const r = area.getBoundingClientRect(); setZoom(Math.min((r.width - 4) / cv.width, (r.height - 4) / cv.height, 1)); };
        const px = fn => { snap(); const im = g.getImageData(0, 0, cv.width, cv.height); fn(im.data); g.putImageData(im, 0, 0); };
        const colour = h('input', { type: 'color', value: '#e03131', title: 'Pen and text colour', style: { width: '34px', height: '28px', padding: 0 } });
        const size = h('select', { class: 'inp', title: 'Pen width / text size', style: { width: 'auto' } }, ...[['2', 'Fine'], ['5', 'Medium'], ['10', 'Thick'], ['22', 'Marker']].map(([v, l]) => h('option', { value: v, selected: v === '5' }, l)));
        const fillSel = h('select', { class: 'inp', title: 'Shapes: outline or filled', style: { width: 'auto' } }, h('option', { value: 'o' }, 'Outline'), h('option', { value: 'f' }, 'Filled'));
        const PAL = ['#000000', '#7f7f7f', '#880015', '#ed1c24', '#ff7f27', '#fff200', '#22b14c', '#00a2e8', '#3f48cc', '#a349a4', '#ffffff', '#c3c3c3', '#b97a57', '#ffaec9', '#ffc90e', '#efe4b0', '#b5e61d', '#99d9ea', '#7092be', '#c8bfe7'];
        const swatches = h('span', { style: { display: 'inline-flex', flexWrap: 'wrap', gap: '2px', maxWidth: '230px' } }, PAL.map(c => h('button', { title: c, 'aria-label': 'Colour ' + c, style: { width: '16px', height: '16px', padding: 0, border: '1px solid var(--line, #555)', background: c, cursor: 'pointer' }, onclick: () => { colour.value = c; } })));
        const zinfo = h('span', { class: 'mut', style: { fontSize: '12px', marginLeft: 'auto' } });
        const tb = (label, icon, fn, title) => h('button', { class: 'btn sm', title: title || label, onclick: fn }, icon ? K.icon(icon, 14) : null, label);
        const toolBtns = {}; const setTool = t => { tool = t; for (const k in toolBtns) toolBtns[k].classList.toggle('pri', k === t); if (t !== 'sel') clearSel(); cv.style.cursor = t === 'text' ? 'text' : t === 'pick' ? 'copy' : 'crosshair'; };
        toolBtns.pen = tb('Pencil', 'pen', () => setTool('pen')); toolBtns.erase = tb('Eraser', null, () => setTool('erase'), 'Paints white'); toolBtns.line = tb('Line', null, () => setTool('line')); toolBtns.rect = tb('Rectangle', null, () => setTool('rect')); toolBtns.oval = tb('Ellipse', null, () => setTool('oval')); toolBtns.fill = tb('Fill', null, () => setTool('fill'), 'Fill an area with the colour'); toolBtns.sel = tb('Select', null, () => setTool('sel'), 'Drag a box, then press Crop'); toolBtns.pick = tb('Picker', null, () => setTool('pick'), 'Take a colour from the picture'); toolBtns.text = tb('Text', 'text', () => setTool('text'), 'Click the picture to add text');
        const undoB = tb('Undo', 'rotate', doUndo, 'Undo (Ctrl+Z)'), saveB = tb('Save', 'save', () => save(false), 'Save over this file (older version stays in the vault history)');
        const setBtns = () => { undoB.disabled = !undo.length; saveB.disabled = !dirty; };
        const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); };
        // pointer: pencil strokes and text placement, in image pixels
        const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
        let stroke = false, lp = null;
        const lw = () => +size.value * Math.max(1, Math.max(cv.width, cv.height) / 1000);
        const flood = (x0, y0, hex) => {
          const w = cv.width, hh = cv.height; x0 = Math.floor(x0); y0 = Math.floor(y0); if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= hh) return;
          const im = g.getImageData(0, 0, w, hh), d = im.data, n = parseInt(hex.slice(1), 16), r = n >> 16, gg = (n >> 8) & 255, bb = n & 255, o = (y0 * w + x0) * 4;
          const tr = d[o], tg = d[o + 1], tb2 = d[o + 2], ta = d[o + 3], tol = 24;
          if (Math.abs(tr - r) + Math.abs(tg - gg) + Math.abs(tb2 - bb) < 4 && ta === 255) return;
          const same = i => Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol && Math.abs(d[i + 2] - tb2) <= tol && Math.abs(d[i + 3] - ta) <= tol;
          const seen = new Uint8Array(w * hh), st = [x0, y0];
          while (st.length) {
            let y = st.pop(), x = st.pop(); while (x >= 0 && !seen[y * w + x] && same((y * w + x) * 4)) x--; x++;
            let up = false, dn = false;
            while (x < w && !seen[y * w + x] && same((y * w + x) * 4)) {
              const k = y * w + x; seen[k] = 1; d[k * 4] = r; d[k * 4 + 1] = gg; d[k * 4 + 2] = bb; d[k * 4 + 3] = 255;
              if (y > 0) { const m = !seen[k - w] && same((k - w) * 4); if (m && !up) { st.push(x, y - 1); up = true; } else if (!m) up = false; }
              if (y < hh - 1) { const m = !seen[k + w] && same((k + w) * 4); if (m && !dn) { st.push(x, y + 1); dn = true; } else if (!m) dn = false; }
              x++;
            }
          }
          g.putImageData(im, 0, 0);
        };
        const shape = (t, a, c) => {
          g.lineCap = g.lineJoin = 'round'; g.lineWidth = lw(); g.strokeStyle = g.fillStyle = colour.value; g.beginPath();
          if (t === 'line') { g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.stroke(); return; }
          if (t === 'rect') g.rect(Math.min(a.x, c.x), Math.min(a.y, c.y), Math.abs(c.x - a.x), Math.abs(c.y - a.y));
          else g.ellipse((a.x + c.x) / 2, (a.y + c.y) / 2, Math.abs(c.x - a.x) / 2, Math.abs(c.y - a.y) / 2, 0, 0, 2 * Math.PI);
          if (fillSel.value === 'f') g.fill(); else g.stroke();
        };
        let shp = null, sel = null, selDrag = null;
        const selBox = h('div', { style: { position: 'fixed', border: '1px dashed #fff', outline: '1px dashed #000', pointerEvents: 'none', display: 'none', zIndex: 5 } });
        document.body.append(selBox); win.cleanup(() => selBox.remove());
        const showSel = () => { if (!sel) { selBox.style.display = 'none'; return; } const r = cv.getBoundingClientRect(), k = r.width / cv.width; Object.assign(selBox.style, { display: 'block', left: r.left + sel.x * k + 'px', top: r.top + sel.y * k + 'px', width: sel.w * k + 'px', height: sel.h * k + 'px' }); };
        function clearSel() { sel = null; selDrag = null; showSel(); }
        const cropNow = () => {
          if (!sel || sel.w < 2 || sel.h < 2) return K.ui.toast('Choose Select, then drag a box on the picture', 'warn');
          snap(); const d = g.getImageData(sel.x, sel.y, sel.w, sel.h); cv.width = sel.w; cv.height = sel.h; g.putImageData(d, 0, 0); clearSel(); fitZoom();
        };
        cv.addEventListener('pointerdown', async e => {
          const p = pos(e);
          if (tool === 'pen' || tool === 'erase') {
            snap(); stroke = true; lp = p; cv.setPointerCapture(e.pointerId); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = tool === 'erase' ? '#fff' : colour.value; g.lineWidth = lw() * (tool === 'erase' ? 2 : 1);
            g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + 0.01, p.y); g.stroke();
          } else if (tool === 'line' || tool === 'rect' || tool === 'oval') {
            snap(); cv.setPointerCapture(e.pointerId); shp = { a: p, base: g.getImageData(0, 0, cv.width, cv.height) };
          } else if (tool === 'sel') {
            cv.setPointerCapture(e.pointerId); selDrag = { x: Math.max(0, Math.min(cv.width, p.x)), y: Math.max(0, Math.min(cv.height, p.y)) }; sel = null; showSel();
          } else if (tool === 'fill') { snap(); flood(p.x, p.y, colour.value); }
          else if (tool === 'pick') {
            const x = Math.max(0, Math.min(cv.width - 1, Math.floor(p.x))), y = Math.max(0, Math.min(cv.height - 1, Math.floor(p.y))), d = g.getImageData(x, y, 1, 1).data;
            colour.value = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
          } else {
            const t = await K.ui.prompt('Add text', 'Text (use a short line)', ''); if (!t) return;
            snap(); const fs = Math.round(+size.value * 4 * Math.max(1, Math.max(cv.width, cv.height) / 1000)); g.font = `bold ${fs}px system-ui, sans-serif`; g.textBaseline = 'top'; g.lineJoin = 'round';
            g.lineWidth = Math.max(2, fs / 8); g.strokeStyle = lum(colour.value) > 140 ? '#000' : '#fff'; g.fillStyle = colour.value;
            t.split('\n').slice(0, 8).forEach((ln, i) => { const y = p.y + i * fs * 1.15; g.strokeText(ln.slice(0, 200), p.x, y); g.fillText(ln.slice(0, 200), p.x, y); });
          }
        });
        cv.addEventListener('pointermove', e => {
          const p = pos(e);
          if (selDrag) { const x0 = selDrag.x, y0 = selDrag.y, x1 = Math.max(0, Math.min(cv.width, p.x)), y1 = Math.max(0, Math.min(cv.height, p.y)); sel = { x: Math.round(Math.min(x0, x1)), y: Math.round(Math.min(y0, y1)), w: Math.round(Math.abs(x1 - x0)), h: Math.round(Math.abs(y1 - y0)) }; showSel(); return; }
          if (shp) { g.putImageData(shp.base, 0, 0); shape(tool, shp.a, p); return; }
          if (!stroke) return; g.beginPath(); g.moveTo(lp.x, lp.y); g.lineTo(p.x, p.y); g.stroke(); lp = p;
        });
        const end = () => { stroke = false; shp = null; selDrag = null; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
        async function save(asNew) {
          if (V.state !== 'open') return K.ui.toast('Unlock the vault first', 'warn');
          let name = curName || 'untitled.png', mt = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }[K.ext(name)];
          if (asNew || !mt || !curName) {
            const m = /^(.*?)(\.[^./]+)?$/.exec(name); const ext = mt ? '.' + K.ext(name) : '.png';
            const n = await K.ui.prompt('Save as', 'File name in the vault' + (mt ? '' : ' (this format is saved as png)'), curName ? m[1] + ' edited' + ext : 'drawing.png'); if (!n) return; name = n.replace(/^\/+/, '');
            if (!mt || !curName || K.ext(name) !== K.ext(curName)) { const e2 = K.ext(name); mt = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }[e2]; if (!mt) { name += '.png'; mt = 'image/png'; } }
            if (V.has(name) && name !== curName && !(await K.ui.confirm('“' + name + '” already exists. Replace it? The old version stays in the vault history.', { ok: 'Replace', danger: true }))) return;
          }
          const blob = await new Promise(r => cv.toBlob(r, mt, 0.92)); if (!blob) return K.ui.toast('Could not encode the picture', 'bad');
          await V.put(name, new Uint8Array(await blob.arrayBuffer()), mt); dirty = false; setBtns(); K.ui.toast('Saved ' + name, 'ok'); curName = name; curBytes = new Uint8Array(await blob.arrayBuffer());
        }
        async function done() {
          if (dirty && !(await K.ui.confirm('Leave the editor without saving your changes?', { ok: 'Discard', danger: true }))) return;
          const keep = curName || prev; editing = null; clearSel(); bar.remove(); bar2.remove(); area.remove(); viewTop.style.display = viewBot.style.display = stage.style.display = ''; if (keep) await show(keep); else apply();
        }
        const bar = h('div', { class: 'toolbar', style: { flexWrap: 'wrap', gap: '6px' } },
          toolBtns.sel, tb('Crop', null, cropNow, 'Crop to the selected box'), toolBtns.pen, toolBtns.erase, toolBtns.line, toolBtns.rect, toolBtns.oval, fillSel, toolBtns.fill, toolBtns.pick, toolBtns.text, colour, swatches, size, h('span', { class: 'sep' }),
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
        area.addEventListener('scroll', clearSel);
        area.tabIndex = 0; area.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); } });
      }
      win.onArgs = a => { if (a && a.name) show(a.name); };
      win.cleanup(() => { if (url) URL.revokeObjectURL(url); });
      if (args.name) show(args.name);
      return win;
    },
  });
})();
