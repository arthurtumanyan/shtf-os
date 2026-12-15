// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Archive: read zip, tar, tar.gz and gz files that are stored in a vault, and extract them back into
// the vault. Nothing is ever written to the host. Entries are data only: never executed. Decompression
// uses the browser's built-in DecompressionStream, so there is no third-party code.
(() => {
  const K = SHTF, { h } = K;
  const LIM = { entries: 20000, total: 300e6, file: 200e6, name: 400, scan: 65557 };
  const RESERVED = /^system(\/|$)/i;   // the OS keeps its own settings and secrets here: archives may never write there

  const cleanPath = raw => {
    let s = String(raw).replace(/\\/g, '/');
    if (/[\u0000-\u001f]/.test(s)) return null;
    if (/^[A-Za-z]:/.test(s)) s = s.slice(2);
    const parts = s.split('/').filter(p => p && p !== '.');
    if (parts.some(p => p === '..')) return null;
    s = parts.join('/');
    return s && s.length <= LIM.name ? s : null;
  };

  async function inflate(bytes, fmt, maxOut) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress archives (needs a current Chrome, Edge, Safari or Firefox).');
    const ds = new DecompressionStream(fmt), w = ds.writable.getWriter(), r = ds.readable.getReader();
    w.write(bytes).catch(() => {}); w.close().catch(() => {});
    const chunks = []; let total = 0;
    try {
      for (;;) {
        const { done, value } = await r.read(); if (done) break;
        total += value.length;
        if (total > maxOut) { r.cancel().catch(() => {}); throw new Error('TOOBIG'); }
        chunks.push(value);
      }
    } catch (e) {
      if (e.message === 'TOOBIG') throw new Error('Data expands to more than the allowed size');
      throw new Error('The compressed data is damaged');
    }
    return chunks.length === 1 ? chunks[0] : K.cat(...chunks);
  }

  // ---------------------------------------------------------------- zip
  function readZip(b) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - LIM.scan); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Not a valid zip file (no end-of-archive record)');
    const count = dv.getUint16(e + 10, true), cdSize = dv.getUint32(e + 12, true), cdOff = dv.getUint32(e + 16, true);
    if (count === 0xFFFF || cdOff === 0xFFFFFFFF || cdSize === 0xFFFFFFFF) throw new Error('ZIP64 archives are not supported');
    if (count > LIM.entries) throw new Error('Too many entries (limit ' + LIM.entries + ')');
    if (cdOff + cdSize > e) throw new Error('Zip directory is damaged');
    const out = []; let p = cdOff, declared = 0;
    for (let n = 0; n < count; n++) {
      if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('Zip directory is damaged');
      const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), ext = dv.getUint32(p + 38, true), lho = dv.getUint32(p + 42, true), vmade = dv.getUint16(p + 4, true) >> 8;
      if (p + 46 + nl > b.length) throw new Error('Zip directory is damaged');
      const raw = new TextDecoder('utf-8').decode(b.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      const dir = raw.endsWith('/'), mode = vmade === 3 ? (ext >>> 16) & 0xF000 : 0;
      const ent = { raw, name: cleanPath(raw), size: usize, dir, skip: null };
      if (!ent.name) ent.skip = dir ? null : 'unsafe or empty path';
      else if (mode === 0xA000) ent.skip = 'symbolic link';
      else if (mode && mode !== 0x8000 && mode !== 0x4000) ent.skip = 'special file';
      else if (flags & 1) ent.skip = 'password-protected';
      else if (method !== 0 && method !== 8) ent.skip = 'unsupported compression (method ' + method + ')';
      else if (usize > LIM.file) ent.skip = 'too large';
      else if (usize === 0xFFFFFFFF || csize === 0xFFFFFFFF) ent.skip = 'ZIP64 entry';
      if (!dir && !ent.skip) declared += usize;
      ent.get = async () => {
        if (lho + 30 > b.length || dv.getUint32(lho, true) !== 0x04034b50) throw new Error('Damaged entry: ' + raw);
        const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
        if (start + csize > cdOff) throw new Error('Damaged entry: ' + raw);
        const comp = b.subarray(start, start + csize);
        const data = method === 0 ? comp.slice() : await inflate(comp, 'deflate-raw', usize);
        if (data.length !== usize) throw new Error('Size mismatch in ' + raw);
        if (K.lib.crc32(data) !== crc) throw new Error('Checksum mismatch in ' + raw);
        return data;
      };
      out.push(ent);
    }
    if (declared > LIM.total) throw new Error('The archive expands to more than ' + K.fmtSize(LIM.total));
    return { kind: 'zip', entries: out };
  }

  // ---------------------------------------------------------------- tar
  const cstr = (b, o, n) => { let e = o; while (e < o + n && b[e]) e++; return new TextDecoder('utf-8').decode(b.subarray(o, e)); };
  const octal = (b, o, n) => {
    if (b[o] & 0x80) { let v = 0; for (let i = 1; i < n; i++) v = v * 256 + b[o + i]; return v; }
    const s = cstr(b, o, n).trim(); return s ? parseInt(s, 8) : 0;
  };
  const tarHdrOk = (b, o) => {
    if (o + 512 > b.length) return false;
    let sum = 0; for (let i = 0; i < 512; i++) sum += (i >= 148 && i < 156) ? 32 : b[o + i];
    const want = octal(b, o + 148, 8);
    return !isNaN(want) && want === sum;
  };
  const isTar = b => b.length >= 512 && tarHdrOk(b, 0);
  function pax(b) {
    const o = {}; let p = 0; const s = new TextDecoder('utf-8').decode(b);
    while (p < s.length) { const sp = s.indexOf(' ', p); if (sp < 0) break; const len = parseInt(s.slice(p, sp), 10); if (!(len > 0)) break; const rec = s.slice(sp + 1, p + len - 1); const eq = rec.indexOf('='); if (eq > 0) o[rec.slice(0, eq)] = rec.slice(eq + 1); p += len; }
    return o;
  }
  function readTar(b) {
    const out = []; let o = 0, longName = null, px = null, declared = 0, zeros = 0;
    while (o + 512 <= b.length) {
      let blank = true; for (let i = 0; i < 512; i++) if (b[o + i]) { blank = false; break; }
      if (blank) { if (++zeros >= 2) break; o += 512; continue; } zeros = 0;
      if (!tarHdrOk(b, o)) throw new Error(o === 0 ? 'Not a tar archive' : 'Tar header is damaged');
      let size = octal(b, o + 124, 12); const type = String.fromCharCode(b[o + 156] || 48);
      let name = cstr(b, o + 0, 100); if (cstr(b, o + 257, 5) === 'ustar') { const pre = cstr(b, o + 345, 155); if (pre) name = pre + '/' + name; }
      const dataAt = o + 512;
      if (type === 'x' || type === 'g' || type === 'L' || type === 'K') {
        if (dataAt + size > b.length) throw new Error('Tar archive is truncated');
        const blk = b.subarray(dataAt, dataAt + size);
        if (type === 'x') px = pax(blk); else if (type === 'L') longName = cstr(blk, 0, blk.length);
        o = dataAt + Math.ceil(size / 512) * 512; continue;
      }
      if (px && px.path) name = px.path; if (px && px.size) size = parseInt(px.size, 10) || size; if (longName) name = longName;
      px = null; longName = null;
      if (out.length >= LIM.entries) throw new Error('Too many entries (limit ' + LIM.entries + ')');
      const dir = type === '5' || name.endsWith('/'), clean = cleanPath(name);
      const ent = { raw: name, name: clean, size: dir ? 0 : size, dir, skip: null };
      if (!clean) ent.skip = dir ? null : 'unsafe or empty path';
      else if (type === '1' || type === '2') ent.skip = 'link';
      else if (!dir && type !== '0' && type !== '7') ent.skip = 'special file';
      else if (size > LIM.file) ent.skip = 'too large';
      if (!dir && !ent.skip) declared += size;
      if (!dir && dataAt + size > b.length) throw new Error('Tar archive is truncated');
      const at = dataAt, n = size;
      ent.get = async () => b.slice(at, at + n);
      out.push(ent);
      o = dataAt + (dir ? 0 : Math.ceil(size / 512) * 512);
    }
    if (zeros === 0 && o !== b.length) throw new Error('Tar archive is truncated');
    if (!out.length) throw new Error('The archive is empty');
    if (declared > LIM.total) throw new Error('The archive expands to more than ' + K.fmtSize(LIM.total));
    return { kind: 'tar', entries: out };
  }

  async function openArchive(bytes, name) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && (bytes[2] === 3 || bytes[2] === 5)) return readZip(bytes);
    if (bytes.length >= 2 && bytes[0] === 0x1F && bytes[1] === 0x8B) {
      const data = await inflate(bytes, 'gzip', LIM.total);
      if (isTar(data)) { const r = readTar(data); r.kind = 'tar.gz'; return r; }
      const nm = cleanPath((name || 'file.gz').split('/').pop().replace(/\.gz$/i, '')) || 'file';
      return { kind: 'gz', entries: [{ raw: nm, name: nm, size: data.length, dir: false, skip: null, get: async () => data }] };
    }
    if (isTar(bytes)) return readTar(bytes);
    throw new Error('Not a zip, tar or gzip archive');
  }

  // write entries into a vault under a folder prefix; returns counts. Existing names get a new version.
  async function extractTo(V, arc, entries, prefix, onProgress) {
    const pre = prefix ? prefix.replace(/\/+$/, '') + '/' : '';
    let n = 0, bytes = 0; const skipped = [];
    for (const e of entries) {
      if (e.dir) continue;
      if (e.skip) { skipped.push(e.raw + ' (' + e.skip + ')'); continue; }
      const dest = pre + e.name;
      if (RESERVED.test(dest)) { skipped.push(e.raw + ' (reserved folder)'); continue; }
      const data = await e.get(); bytes += data.length;
      if (bytes > LIM.total) throw new Error('Extraction stopped: more than ' + K.fmtSize(LIM.total));
      await V.put(dest, data, K.mimeFor(dest)); n++;
      if (onProgress) onProgress(n, entries.length);
    }
    return { n, bytes, skipped };
  }

  K.lib = Object.assign(K.lib || {}, { archive: { open: openArchive, extractTo, cleanPath, LIMITS: LIM } });
  Object.assign(K.openers, { zip: 'archive', tar: 'archive', tgz: 'archive', gz: 'archive' });

  K.registerApp({
    id: 'archive', name: 'Archive', icon: 'layers', desc: 'Open zip, tar and gzip files',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Archive', icon: 'layers', appId: 'archive', w: 640, h: 440, minW: 420 });
      let arc = null, aname = null; const checked = new Set();
      const list = h('div', { class: 'scroll' }), status = h('div', { class: 'statusbar' });
      const b = (label, icon, fn) => h('button', { class: 'btn', onclick: fn }, K.icon(icon, 15), label);
      async function extract(all) {
        if (!arc || !(await V.ensure())) return;
        const items = arc.entries.filter(e => !e.dir && !e.skip && (all || checked.has(e)));
        if (!items.length) return K.ui.toast('Nothing selected', 'warn');
        const def = K.base(aname).replace(/\.(tar\.gz|tgz|tar|zip|gz)$/i, '') + '/';
        const dest = await K.ui.prompt('Extract into the vault', `${items.length} file(s). Folder in the vault (leave empty for the top level):`, def);
        if (dest == null) return;
        const pre = dest.trim() ? cleanPath(dest.trim()) : '';
        if (pre === null) return K.ui.alert('That folder name is not allowed.');
        try {
          const r = await extractTo(V, arc, items, pre, (n, t) => { status.textContent = `Extracting ${n}/${t}…`; });
          K.ui.toast(`Extracted ${r.n} file(s), ${K.fmtSize(r.bytes)} (remember to Save the vault)`, 'ok');
          if (r.skipped.length) K.ui.alert('Not extracted:\n\n' + r.skipped.slice(0, 40).join('\n') + (r.skipped.length > 40 ? '\n…' : ''), 'Skipped entries');
        } catch (e) { K.ui.toast(e.message, 'bad'); }
        render();
      }
      function render() {
        K.clear(list); K.clear(status);
        if (!arc) { list.append(h('div', { class: 'center' }, K.icon('layers', 48), h('div', null, 'Open a zip, tar, tar.gz or gz file from the vault.'))); return; }
        const rows = arc.entries.filter(e => !e.dir);
        const tb = h('tbody');
        rows.forEach(e => {
          const cb = h('input', { type: 'checkbox', disabled: !!e.skip, checked: checked.has(e), onchange: () => { cb.checked ? checked.add(e) : checked.delete(e); } });
          tb.append(h('tr', null, h('td', { style: { width: '28px' } }, cb), h('td', null, e.name || e.raw), h('td', null, K.fmtSize(e.size)), h('td', { class: e.skip ? 'warn' : 'mut' }, e.skip || '')));
        });
        list.append(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['', 'Name', 'Size', ''].map(t => h('th', null, t)))), tb));
        const tot = rows.filter(e => !e.skip).reduce((a, e) => a + e.size, 0);
        status.append(h('span', null, aname), h('span', null, `${rows.length} file(s)`), h('span', null, K.fmtSize(tot) + ' when extracted'), h('span', { class: 'mut' }, 'Contents are only copied into the vault; nothing is run or written to this computer.'));
      }
      async function load(n) {
        try {
          const f = await V.get(n); arc = await openArchive(f.bytes, n); aname = n; checked.clear();
          arc.entries.forEach(e => { if (!e.dir && !e.skip) checked.add(e); });
          win.setTitle(K.base(n)); render();
        } catch (e) { arc = null; render(); K.ui.toast(e.message, 'bad'); }
      }
      win.body.append(h('div', { class: 'toolbar' },
        b('Open', 'open', async () => { const n = await K.pickVaultFile('Open archive', ['zip', 'tar', 'tgz', 'gz'], V); if (n) load(n); }),
        b('Extract all…', 'download', () => extract(true)), b('Extract checked…', 'download', () => extract(false)),
        b('Check all', 'check', () => { arc && arc.entries.forEach(e => { if (!e.dir && !e.skip) checked.add(e); }); render(); }),
        b('Uncheck all', 'x', () => { checked.clear(); render(); })), list, status);
      win.onArgs = a => { if (a && a.name) load(a.name); };
      render(); if (args.name) load(args.name);
      return win;
    },
  });
})();
