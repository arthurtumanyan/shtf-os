// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Hex editor: virtualised (renders only visible rows), hex + ASCII panes, overwrite/insert/delete,
// undo/redo, find, go to, data inspector. Opens vault files or local files; saves to the vault.
(() => {
  const K = SHTF, { h } = K;
  const ROWH = 20, W = 16;
  const hx2 = n => n.toString(16).padStart(2, '0'), hx8 = n => n.toString(16).padStart(8, '0');
  const printable = b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '·';

  K.registerApp({
    id: 'hex', name: 'Hex', icon: 'hex', desc: 'Hex editor',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Hex editor', icon: 'hex', appId: 'hex', w: 960, h: 560, minW: 600 });
      let buf = new Uint8Array(0), name = null, cur = 0, anchor = 0, nib = 0, mode = 'hex', lastFind = null;
      let mods = new Set(), structural = false;
      const undo = [], redo = [];

      // ---------- DOM ----------
      const head = h('div', { class: 'hxh' }, 'offset    ' + [...Array(W).keys()].map(i => hx2(i) + (i === 7 ? ' ' : '')).join(' ') + '   ascii');
      const spacer = h('div', { class: 'hxs' });
      const view = h('div', { class: 'hxv', tabindex: 0 }, head, spacer);
      const insp = h('div', { class: 'hxi' });
      const info = h('span');
      const rows = () => Math.max(1, Math.ceil(buf.length / W));
      const lo = () => Math.min(cur, anchor), hi = () => Math.max(cur, anchor);

      const cls = (i, pane) => 'hb' + (lo() !== hi() && i >= lo() && i <= hi() ? ' sel' : '') + (i === cur ? (mode === pane ? ' cur' : ' cur2') : '') + (mods.has(i) ? ' mod' : '');
      function rowEl(r) {
        const el = h('div', { class: 'hxr', style: { top: r * ROWH + 'px' } });
        el.append(h('span', { class: 'ad' }, hx8(r * W) + '  '));
        for (let c = 0; c < W; c++) {
          const i = r * W + c;
          el.append(i < buf.length ? h('span', { class: cls(i, 'hex'), 'data-i': i, 'data-p': 'hex' }, hx2(buf[i])) : '  ', c === 7 ? '  ' : ' ');
        }
        el.append(' ');
        for (let c = 0; c < W; c++) { const i = r * W + c; if (i < buf.length) el.append(h('span', { class: cls(i, 'ascii'), 'data-i': i, 'data-p': 'ascii' }, printable(buf[i]))); }
        return el;
      }
      function render() {
        spacer.style.height = rows() * ROWH + 'px';
        const first = Math.max(0, Math.floor(view.scrollTop / ROWH) - 1), n = Math.ceil(view.clientHeight / ROWH) + 3;
        K.clear(spacer);
        for (let r = first; r < Math.min(rows(), first + n); r++) spacer.append(rowEl(r));
        renderInfo();
      }
      function reveal() {
        const top = Math.floor(cur / W) * ROWH, vh = view.clientHeight - 22;
        if (top < view.scrollTop) view.scrollTop = top; else if (top + ROWH > view.scrollTop + vh) view.scrollTop = top + ROWH - vh;
      }
      const kv = (k, v) => [h('b', null, k), h('span', { class: 'mono' }, v)];
      function renderInfo() {
        info.textContent = `${name || 'untitled'} · ${K.fmtSize(buf.length)} (${buf.length.toLocaleString()} bytes) · offset 0x${cur.toString(16)} (${cur})` + (lo() !== hi() ? ` · ${hi() - lo() + 1} selected` : '') + ` · ${mode.toUpperCase()}`;
        K.clear(insp);
        if (!buf.length) { insp.append(h('div', { class: 'mut' }, 'Empty buffer. Open a file, or use Insert byte.')); return; }
        const t = new Uint8Array(8); t.set(buf.subarray(cur, cur + 8)); const dv = new DataView(t.buffer), avail = Math.min(8, buf.length - cur);
        const g = (need, f) => avail >= need ? f() : '—';
        const b = buf[cur];
        insp.append(h('h5', null, 'Byte'), h('div', { class: 'kv' }, kv('hex', '0x' + hx2(b)), kv('unsigned', String(b)), kv('signed', String(b > 127 ? b - 256 : b)), kv('binary', b.toString(2).padStart(8, '0')), kv('char', printable(b))),
          h('h5', null, 'Little endian'), h('div', { class: 'kv' }, kv('u16', g(2, () => dv.getUint16(0, true))), kv('i16', g(2, () => dv.getInt16(0, true))), kv('u32', g(4, () => dv.getUint32(0, true))), kv('i32', g(4, () => dv.getInt32(0, true))), kv('u64', g(8, () => dv.getBigUint64(0, true).toString())), kv('f32', g(4, () => +dv.getFloat32(0, true).toPrecision(8))), kv('f64', g(8, () => +dv.getFloat64(0, true).toPrecision(15)))),
          h('h5', null, 'Big endian'), h('div', { class: 'kv' }, kv('u16', g(2, () => dv.getUint16(0))), kv('i16', g(2, () => dv.getInt16(0))), kv('u32', g(4, () => dv.getUint32(0))), kv('i32', g(4, () => dv.getInt32(0))), kv('u64', g(8, () => dv.getBigUint64(0).toString())), kv('f32', g(4, () => +dv.getFloat32(0).toPrecision(8))), kv('f64', g(8, () => +dv.getFloat64(0).toPrecision(15)))),
          h('h5', null, 'Text at cursor'), h('div', { class: 'mono', style: { wordBreak: 'break-all' } }, new TextDecoder('utf-8').decode(buf.subarray(cur, cur + 40)).replace(/[\u0000-\u001f\u007f]/g, '·')));
      }

      // ---------- buffer ops ----------
      const mark = () => { win.setDirty(true); };
      function setByte(i, v, rec = true) {
        if (i < 0 || i >= buf.length || buf[i] === v) return;
        if (rec) { undo.push({ t: 'set', i, old: buf[i], nv: v }); redo.length = 0; }
        buf[i] = v; mods.add(i); mark();
      }
      function splice(i, del, ins) { const nb = new Uint8Array(buf.length - del + ins.length); nb.set(buf.subarray(0, i)); nb.set(ins, i); nb.set(buf.subarray(i + del), i + ins.length); buf = nb; structural = true; mods = new Set(); }
      function insertAt(i, bytes, rec = true) { splice(i, 0, bytes); if (rec) { undo.push({ t: 'ins', i, bytes }); redo.length = 0; } mark(); }
      function deleteAt(i, n, rec = true) { const bytes = buf.slice(i, i + n); splice(i, n, new Uint8Array(0)); if (rec) { undo.push({ t: 'del', i, bytes }); redo.length = 0; } mark(); }
      function doUndo() {
        const o = undo.pop(); if (!o) return;
        if (o.t === 'set') { buf[o.i] = o.old; mods.add(o.i); } else if (o.t === 'ins') splice(o.i, o.bytes.length, new Uint8Array(0)); else splice(o.i, 0, o.bytes);
        redo.push(o); cur = anchor = Math.min(o.i, Math.max(0, buf.length - 1)); mark(); reveal(); render();
      }
      function doRedo() {
        const o = redo.pop(); if (!o) return;
        if (o.t === 'set') { buf[o.i] = o.nv; mods.add(o.i); } else if (o.t === 'ins') splice(o.i, 0, o.bytes); else splice(o.i, o.bytes.length, new Uint8Array(0));
        undo.push(o); cur = anchor = Math.min(o.i, Math.max(0, buf.length - 1)); mark(); reveal(); render();
      }
      const move = (to, extend) => { cur = Math.max(0, Math.min(Math.max(0, buf.length - 1), to)); if (!extend) anchor = cur; nib = 0; reveal(); render(); };

      // ---------- interaction ----------
      let dragging = false;
      view.addEventListener('mousedown', e => {
        const t = e.target.closest('[data-i]'); view.focus(); if (!t) return;
        mode = t.dataset.p; cur = +t.dataset.i; if (!e.shiftKey) anchor = cur; nib = 0; dragging = true; render(); e.preventDefault();
      });
      view.addEventListener('mouseover', e => { if (!dragging) return; const t = e.target.closest('[data-i]'); if (t && +t.dataset.i !== cur) { cur = +t.dataset.i; render(); } });
      const onUp = () => { dragging = false; };
      window.addEventListener('mouseup', onUp);
      win.cleanup(() => window.removeEventListener('mouseup', onUp));
      view.addEventListener('scroll', () => render());
      new ResizeObserver(() => render()).observe(view);
      view.addEventListener('keydown', e => {
        const mod = e.ctrlKey || e.metaKey, k = e.key;
        if (mod && k.toLowerCase() === 's') { e.preventDefault(); return save(false); }
        if (mod && k.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? doRedo() : doUndo(); }
        if (mod && k.toLowerCase() === 'y') { e.preventDefault(); return doRedo(); }
        if (mod && k.toLowerCase() === 'f') { e.preventDefault(); return find(); }
        if (mod && k.toLowerCase() === 'g') { e.preventDefault(); return goTo(); }
        if (k === 'F3') { e.preventDefault(); return findNext(); }
        const pg = Math.max(1, Math.floor(view.clientHeight / ROWH) - 2) * W;
        const nav = { ArrowLeft: () => cur - 1, ArrowRight: () => cur + 1, ArrowUp: () => cur - W, ArrowDown: () => cur + W, PageUp: () => cur - pg, PageDown: () => cur + pg, Home: () => mod ? 0 : cur - (cur % W), End: () => mod ? buf.length - 1 : cur - (cur % W) + W - 1 };
        if (nav[k]) { e.preventDefault(); return move(nav[k](), e.shiftKey); }
        if (k === 'Tab') { e.preventDefault(); mode = mode === 'hex' ? 'ascii' : 'hex'; nib = 0; return render(); }
        if (k === 'Backspace') { e.preventDefault(); return move(cur - 1); }
        if (k === 'Delete') { e.preventDefault(); if (buf.length) { const a = lo(), n = hi() - lo() + 1; deleteAt(a, n); cur = anchor = Math.min(a, Math.max(0, buf.length - 1)); reveal(); render(); } return; }
        if (k === 'Insert') { e.preventDefault(); insertAt(buf.length ? cur : 0, Uint8Array.of(0)); return render(); }
        if (mod || e.altKey || !buf.length) return;
        if (mode === 'hex' && /^[0-9a-fA-F]$/.test(k)) {
          e.preventDefault(); const d = parseInt(k, 16);
          const prev = nib === 1 && undo.length && undo[undo.length - 1].t === 'set' && undo[undo.length - 1].i === cur ? undo.pop() : null;
          setByte(cur, nib === 0 ? (d << 4) | (buf[cur] & 15) : (buf[cur] & 0xF0) | d);
          if (prev && undo.length && undo[undo.length - 1].i === cur) undo[undo.length - 1].old = prev.old; else if (prev) undo.push(prev);
          if (nib === 0) { nib = 1; render(); } else { nib = 0; if (cur + 1 < buf.length) { cur++; anchor = cur; reveal(); } render(); }
        } else if (mode === 'ascii' && k.length === 1 && k.charCodeAt(0) < 256) {
          e.preventDefault(); setByte(cur, k.charCodeAt(0)); if (cur + 1 < buf.length) { cur++; anchor = cur; reveal(); } render();
        }
      });

      // ---------- find / goto ----------
      function parsePattern(s, kind) {
        if (kind === 'hex') { const t = s.replace(/[\s,]|0x/gi, ''); if (!t || t.length % 2 || /[^0-9a-f]/i.test(t)) throw new Error('Enter hex bytes, e.g. 4d 5a 90 00'); return Uint8Array.from(t.match(/../g), x => parseInt(x, 16)); }
        return K.utf8(s);
      }
      function findNext() {
        if (!lastFind) return find(); const p = lastFind; if (!p.length || !buf.length) return;
        let from = cur + 1, pos = -1;
        const scan = (a, b) => { for (let i = buf.indexOf(p[0], a); i >= 0 && i <= b; i = buf.indexOf(p[0], i + 1)) { let ok = true; for (let j = 1; j < p.length; j++) if (buf[i + j] !== p[j]) { ok = false; break; } if (ok) return i; } return -1; };
        pos = scan(from, buf.length - p.length); if (pos < 0) pos = scan(0, Math.min(buf.length - p.length, cur)); // wrap
        if (pos < 0) return K.ui.toast('Not found', 'warn');
        anchor = pos; cur = pos + p.length - 1; mode = 'hex'; reveal(); render();
        anchor = pos; // selection start
      }
      async function find() {
        const inp = h('input', { class: 'inp mono', placeholder: 'e.g. 4d 5a 90 00', spellcheck: false, value: '' });
        const kind = h('select', { class: 'inp', style: { marginTop: '8px' } }, h('option', { value: 'hex' }, 'Hex bytes'), h('option', { value: 'text' }, 'Text (UTF-8)'));
        const err = h('div', { class: 'err' });
        const ok = await K.ui.modal({ title: 'Find', content: h('div', null, inp, kind, err), cancelValue: false, buttons: [{ label: 'Cancel', value: false }, { label: 'Find', value: true, primary: true, validate: () => { try { lastFind = parsePattern(inp.value, kind.value); return true; } catch (e) { err.textContent = e.message; return false; } } }] });
        if (ok) { cur = Math.max(-1, cur - 1); findNext(); }
      }
      async function goTo() {
        const v = await K.ui.prompt('Go to offset', 'Hex (0x1f40) or decimal', '0x'); if (v == null) return;
        const n = /^0x/i.test(v.trim()) ? parseInt(v, 16) : parseInt(v, 10); if (!isFinite(n)) return K.ui.toast('Not a number', 'warn');
        move(n);
      }

      // ---------- file ops ----------
      function load(bytes, nm) { buf = bytes; name = nm; cur = anchor = 0; nib = 0; mods = new Set(); structural = false; undo.length = 0; redo.length = 0; win.setTitle(nm ? K.base(nm) : 'Hex editor'); win.setDirty(false); view.scrollTop = 0; render(); view.focus(); }
      async function openVault() {
        const n = await K.pickVaultFile('Open file in hex editor', null, V); if (!n) return;
        const f = await V.get(n); if (f.bytes.length > 64e6 && !(await K.ui.confirm(`This file is ${K.fmtSize(f.bytes.length)}. Editing in memory may be slow. Continue?`))) return;
        load(f.bytes.slice(), n);
      }
      async function openLocal() {
        const r = await K.vaultFlows.pickFile(); if (!r) return;
        if (r.file.size > 64e6 && !(await K.ui.confirm(`This file is ${K.fmtSize(r.file.size)}. Editing in memory may be slow. Continue?`))) return;
        load(new Uint8Array(await r.file.arrayBuffer()), r.file.name);
      }
      async function save(as) {
        if (!(await V.ensure())) return;
        let n = name; if (!n || as) { n = await K.ui.prompt('Save to vault', 'File name', n || 'untitled.bin'); if (!n) return; }
        await V.put(n, buf.slice(), K.mimeFor(n)); name = n; win.setTitle(K.base(n)); win.setDirty(false); mods = new Set(); render();
        K.ui.toast('Saved to vault as a new version (remember to Save the vault)', 'ok');
      }
      const b = (label, icon, fn, title) => h('button', { class: 'btn', title: title || label, onclick: fn }, K.icon(icon, 15), label);
      win.body.append(
        h('div', { class: 'toolbar' }, b('Vault…', 'vault', openVault, 'Open a file from the vault'), b('Local…', 'open', openLocal, 'Open a file from this computer'),
          b('New', 'plus', () => load(new Uint8Array(256), null), 'New 256-byte buffer'), h('span', { class: 'sep' }),
          b('Save', 'save', () => save(false)), b('Download', 'download', () => K.download(name ? K.base(name) : 'untitled.bin', buf.slice())), h('span', { class: 'sep' }),
          b('Undo', 'history', doUndo), b('Find', 'search', find, 'Find (Ctrl+F, F3 = next)'), b('Go to', 'chevron', goTo, 'Go to offset (Ctrl+G)'), h('span', { class: 'sep' }),
          b('Insert 00', 'plus', () => { insertAt(buf.length ? cur : 0, Uint8Array.of(0)); render(); }, 'Insert a zero byte before the cursor (Insert)'),
          b('Delete', 'trash', () => { if (buf.length) { const a = lo(); deleteAt(a, hi() - a + 1); cur = anchor = Math.min(a, Math.max(0, buf.length - 1)); render(); } }, 'Delete selected bytes (Delete)')),
        h('div', { class: 'hx' }, view, insp), h('div', { class: 'statusbar' }, info, h('span', { class: 'mut' }, 'Tab switches hex/ASCII · Shift+arrows select · type to overwrite')));
      win.beforeClose = async () => !win.dirty || K.ui.confirm('Discard unsaved changes?', { ok: 'Discard', danger: true });
      win.setDirty(false);
      render();
      if (args.name) V.get(args.name).then(f => load(f.bytes.slice(), args.name), e => K.ui.toast(e.message, 'bad'));
      return win;
    },
  });
})();
