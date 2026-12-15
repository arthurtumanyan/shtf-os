// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Authenticator: TOTP/HOTP (RFC 6238/4226). Secrets live inside the encrypted vault.
(() => {
  const K = SHTF, { h } = K;
  const FILE = 'System/authenticator.json';
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const unb32 = s => { s = s.toUpperCase().replace(/[\s=-]/g, ''); let bits = '', out = []; for (const c of s) { const v = B32.indexOf(c); if (v < 0) throw new Error('Not valid Base32'); bits += v.toString(2).padStart(5, '0'); } for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Uint8Array.from(out); };
  async function hotp(secret, counter, digits = 6, algo = 'SHA1') {
    const key = await crypto.subtle.importKey('raw', unb32(secret), { name: 'HMAC', hash: { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }[algo] || 'SHA-1' }, false, ['sign']);
    const msg = new Uint8Array(8); new DataView(msg.buffer).setBigUint64(0, BigInt(counter));
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg)), o = mac[mac.length - 1] & 15;
    const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
    return String(bin % 10 ** digits).padStart(digits, '0');
  }
  const totp = (secret, ms, { digits = 6, period = 30, algo = 'SHA1' } = {}) => hotp(secret, Math.floor(ms / 1000 / period), digits, algo);
  K.lib = Object.assign(K.lib || {}, { hotp, totp, unb32 });

  function parseUri(u) {
    const x = new URL(u); if (x.protocol !== 'otpauth:' || x.host !== 'totp') throw new Error('Only otpauth://totp links are supported');
    const label = decodeURIComponent(x.pathname.slice(1)), p = x.searchParams, [iss, acc] = label.includes(':') ? label.split(/:(.*)/s) : ['', label];
    return { issuer: p.get('issuer') || iss.trim(), account: (acc || label).trim(), secret: p.get('secret') || '', digits: +(p.get('digits') || 6), period: +(p.get('period') || 30), algo: (p.get('algorithm') || 'SHA1').toUpperCase() };
  }

  // ---- bulk import: Google Authenticator export (otpauth-migration://), otpauth:// lists, Aegis plain JSON ----
  const b32enc = bytes => { let bits = '', out = ''; for (const b of bytes) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
  function pbFields(buf) {
    let i = 0; const out = [];
    const varint = () => { let r = 0, sh = 0, b; do { if (i >= buf.length || sh > 56) throw new Error('The export data is damaged'); b = buf[i++]; r += (b & 127) * 2 ** sh; sh += 7; } while (b & 128); return r; };
    while (i < buf.length) {
      const tag = varint(), f = Math.floor(tag / 8), w = tag & 7;
      if (w === 0) out.push([f, varint()]);
      else if (w === 2) { const n = varint(); if (i + n > buf.length) throw new Error('The export data is damaged'); out.push([f, buf.subarray(i, i + n)]); i += n; }
      else if (w === 1) { i += 8; } else if (w === 5) { i += 4; } else throw new Error('The export data is damaged');
    }
    return out;
  }
  function parseMigration(link) {
    const x = new URL(link.trim()); if (x.protocol !== 'otpauth-migration:') throw new Error('Not an otpauth-migration link');
    const d = (x.searchParams.get('data') || '').replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
    if (!d) throw new Error('The link has no data');
    let raw; try { raw = Uint8Array.from(atob(d.padEnd(Math.ceil(d.length / 4) * 4, '=')), c => c.charCodeAt(0)); } catch { throw new Error('The link data is not valid'); }
    const res = { items: [], skipped: [] };
    for (const [f, v] of pbFields(raw)) {
      if (f !== 1 || typeof v === 'number') continue;
      let secret = null, name = '', issuer = '', algo = 0, digits = 0, type = 0;
      const td = new TextDecoder();
      for (const [g, w] of pbFields(v)) {
        if (g === 1 && typeof w !== 'number') secret = w; else if (g === 2 && typeof w !== 'number') name = td.decode(w); else if (g === 3 && typeof w !== 'number') issuer = td.decode(w);
        else if (g === 4) algo = w; else if (g === 5) digits = w; else if (g === 6) type = w;
      }
      if (name.includes(':')) { const [a, ...rest] = name.split(':'); if (!issuer) issuer = a.trim(); name = rest.join(':').trim(); }
      const label = issuer || name || 'account';
      if (!secret || !secret.length) { res.skipped.push(label + ' (no secret)'); continue; }
      if (type === 1) { res.skipped.push(label + ' (counter-based, not supported)'); continue; }
      if (algo === 4) { res.skipped.push(label + ' (MD5, not supported)'); continue; }
      res.items.push({ issuer, account: name, secret: b32enc(secret), digits: digits === 2 ? 8 : 6, period: 30, algo: { 2: 'SHA256', 3: 'SHA512' }[algo] || 'SHA1' });
    }
    return res;
  }
  function parseImport(text) {
    text = String(text || '').trim(); const res = { items: [], skipped: [] };
    if (!text) throw new Error('Nothing to import');
    if (text[0] === '{') {
      let j; try { j = JSON.parse(text); } catch { throw new Error('That is not valid JSON'); }
      const ents = j && j.db && Array.isArray(j.db.entries) ? j.db.entries : null;
      if (!ents) throw new Error(j && j.db && typeof j.db === 'string' ? 'This export is encrypted. Export it as plain JSON from the app, or use the QR link export.' : 'Unrecognised JSON. Supported: Aegis plain-text export.');
      for (const e of ents) {
        const label = e.issuer || e.name || 'account', inf = e.info || {};
        if (e.type !== 'totp') { res.skipped.push(label + ' (' + (e.type || 'unknown type') + ', not supported)'); continue; }
        if (!inf.secret) { res.skipped.push(label + ' (no secret)'); continue; }
        res.items.push({ issuer: e.issuer || '', account: e.name || '', secret: String(inf.secret), digits: +(inf.digits || 6), period: +(inf.period || 30), algo: String(inf.algo || 'SHA1').toUpperCase() });
      }
      return res;
    }
    for (const line of text.split(/\s+/).filter(Boolean)) {
      if (line.startsWith('otpauth-migration://')) { const r = parseMigration(line); res.items.push(...r.items); res.skipped.push(...r.skipped); }
      else if (line.startsWith('otpauth://totp')) { try { res.items.push(parseUri(line)); } catch (e) { res.skipped.push(line.slice(0, 40) + ' (' + e.message + ')'); } }
      else if (line.startsWith('otpauth://')) res.skipped.push('a counter-based (HOTP) link, not supported');
      else res.skipped.push(line.slice(0, 30) + '… (not a recognised link)');
    }
    return res;
  }
  K.authImport = { parseMigration, parseImport, b32enc };

  K.registerApp({
    id: 'auth', name: 'Authenticator', icon: 'auth', single: true, desc: 'One-time codes (TOTP)',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Authenticator', icon: 'auth', appId: 'auth', w: 460, h: 480, minW: 360 });
      let items = [], loaded = false;
      const box = h('div', { class: 'scroll' }), rows = new Map();

      async function load() {
        items = []; loaded = false;
        if (V.state === 'open' && V.has(FILE)) { try { items = JSON.parse(K.unutf8((await V.get(FILE)).bytes)); } catch { items = []; } }
        loaded = V.state === 'open'; draw();
      }
      const persist = () => V.put(FILE, K.utf8(JSON.stringify(items)), 'application/json');

      async function add() {
        if (!(await V.ensure())) return;
        const uri = h('input', { class: 'inp', placeholder: 'otpauth://totp/…  (paste the link) — or fill the fields below', spellcheck: false });
        const iss = h('input', { class: 'inp', placeholder: 'Service (e.g. GitHub)' }), acc = h('input', { class: 'inp', placeholder: 'Account' }), sec = h('input', { class: 'inp mono', placeholder: 'Secret key (Base32)', spellcheck: false });
        const err = h('div', { class: 'err' });
        const ok = await K.ui.modal({ title: 'Add account', width: 460, cancelValue: false, content: h('div', { style: { display: 'grid', gap: '8px' } }, uri, h('div', { class: 'mut', style: { textAlign: 'center' } }, '— or —'), iss, acc, sec, err),
          buttons: [{ label: 'Cancel', value: false }, { label: 'Add', value: true, primary: true, validate: async () => {
            try {
              let it = uri.value.trim() ? parseUri(uri.value.trim()) : { issuer: iss.value.trim(), account: acc.value.trim(), secret: sec.value, digits: 6, period: 30, algo: 'SHA1' };
              if (!it.secret) throw new Error('A secret is required'); await totp(it.secret, Date.now(), it);
              it.secret = it.secret.replace(/[\s-]/g, '').toUpperCase(); it.id = K.hex(crypto.getRandomValues(new Uint8Array(6))); items.push(it); return true;
            } catch (e) { err.textContent = e.message; return false; }
          } }] });
        if (ok) { await persist(); draw(); }
      }

      async function importAccounts() {
        if (!(await V.ensure())) return;
        const ta = h('textarea', { class: 'inp mono', rows: 6, placeholder: 'Paste here, one per line:\notpauth-migration://offline?data=…  (Google Authenticator export)\notpauth://totp/…\nor an Aegis plain JSON export', spellcheck: false, style: { width: '100%', resize: 'vertical' } });
        const out = h('div', { class: 'mut', style: { fontSize: '12px' } }), err = h('div', { class: 'err' });
        let found = [];
        const preview = () => {
          K.clear(out); err.textContent = ''; found = [];
          if (!ta.value.trim()) return;
          try {
            const r = parseImport(ta.value), have = new Set(items.map(i => i.secret.replace(/[\s-]/g, '').toUpperCase()));
            const seen = new Set(), fresh = [];
            for (const it of r.items) { const sec = String(it.secret).replace(/[\s-]/g, '').toUpperCase(); if (have.has(sec) || seen.has(sec)) continue; seen.add(sec); fresh.push(Object.assign({}, it, { secret: sec })); }
            found = fresh;
            out.append(h('div', null, h('b', null, fresh.length + ' new account' + (fresh.length === 1 ? '' : 's')), r.items.length - fresh.length ? ' · ' + (r.items.length - fresh.length) + ' already here' : ''));
            fresh.slice(0, 40).forEach(it => out.append(h('div', null, '• ' + (it.issuer ? it.issuer + '  ' : '') + it.account)));
            if (r.skipped.length) out.append(h('div', { style: { marginTop: '6px', color: 'var(--warn, #ffa63a)' } }, 'Skipped: ' + r.skipped.join('; ')));
          } catch (e) { err.textContent = e.message; }
        };
        ta.addEventListener('input', preview);
        const qrBtn = ('BarcodeDetector' in window) ? h('button', { class: 'btn sm', onclick: () => {
          const f = h('input', { type: 'file', accept: 'image/*' });
          f.onchange = async () => {
            try {
              const det = new BarcodeDetector({ formats: ['qr_code'] }), bmp = await createImageBitmap(f.files[0]), codes = await det.detect(bmp);
              if (!codes.length) throw new Error('No QR code found in that image');
              ta.value = (ta.value ? ta.value + '\n' : '') + codes.map(c => c.rawValue).join('\n'); preview();
            } catch (e) { err.textContent = e.message; }
          }; f.click();
        } }, 'Read QR image…') : null;
        const ok = await K.ui.modal({ title: 'Import accounts', width: 520, cancelValue: false, content: h('div', { style: { display: 'grid', gap: '8px' } },
          h('div', { class: 'mut', style: { fontSize: '12px' } }, 'In Google Authenticator: menu → Transfer accounts → Export. Read the QR code with a QR reader app and paste the text it shows (it starts with otpauth-migration://). Large exports come as several QR codes: paste all of them.'),
          qrBtn, ta, out, err,
          h('div', { class: 'mut', style: { fontSize: '12px' } }, 'These links contain your secrets in the clear. Delete the QR screenshots, notes and messages once the import is done.')),
          buttons: [{ label: 'Cancel', value: false }, { label: 'Import', value: true, primary: true, validate: async () => { if (!found.length) { err.textContent = err.textContent || 'There are no new accounts to import'; return false; } return true; } }] });
        const added = found.slice(); ta.value = '';
        if (ok && added.length) {
          for (const it of added) { it.id = K.hex(crypto.getRandomValues(new Uint8Array(6))); items.push(it); }
          try { for (const it of added) await totp(it.secret, Date.now(), it); } catch (e) { for (const it of added) items.splice(items.indexOf(it), 1); K.ui.toast('Import stopped: ' + e.message, 'warn'); return; }
          await persist(); draw(); K.ui.toast(added.length + ' account' + (added.length === 1 ? '' : 's') + ' imported. Save the vault.');
        }
      }

      async function refresh() {
        const now = K.time.now();
        for (const it of items) {
          const r = rows.get(it.id); if (!r) continue;
          const per = it.period || 30, left = per - ((now / 1000) % per);
          const code = await totp(it.secret, now, it);
          r.code.textContent = code.length === 6 ? code.slice(0, 3) + ' ' + code.slice(3) : code; r.raw = code;
          r.bar.style.width = (left / per * 100) + '%'; r.bar.style.background = left < 5 ? 'var(--bad)' : 'var(--acc)';
        }
      }
      function draw() {
        K.clear(box); rows.clear();
        if (V.state !== 'open') { box.append(h('div', { class: 'center' }, K.icon('auth', 48), h('div', null, 'Unlock a vault — your secrets are stored inside it, encrypted.'), h('button', { class: 'btn pri', onclick: () => V.ensure() }, 'Unlock / open vault'))); return; }
        if (!items.length) box.append(h('div', { class: 'center' }, K.icon('auth', 48), h('div', null, 'No accounts yet. Add the secret key or otpauth:// link your service gives you when you enable an authenticator app.')));
        items.forEach(it => {
          const code = h('div', { class: 'code' }, '------'), bar = h('i'), r = { code, bar };
          rows.set(it.id, r);
          box.append(h('div', { class: 'otp' }, h('div', { style: { flex: '1', minWidth: 0 } }, h('div', null, h('b', null, it.issuer || it.account), it.issuer ? h('span', { class: 'mut' }, '  ' + it.account) : null), code, h('div', { class: 'bar' }, bar)),
            h('button', { class: 'btn sm', title: 'Copy code', onclick: async () => { try { await navigator.clipboard.writeText(r.raw || ''); K.ui.toast('Code copied'); } catch { K.ui.toast('Copy blocked — read the code from the screen', 'warn'); } } }, K.icon('copy', 14)),
            h('button', { class: 'btn sm dng', title: 'Remove', onclick: async () => { if (await K.ui.confirm(`Remove ${it.issuer || it.account}? You may lose access to that account if you have no other way in.`, { ok: 'Remove', danger: true })) { items = items.filter(x => x.id !== it.id); await persist(); draw(); } } }, K.icon('trash', 14))));
        });
        refresh();
      }
      win.body.append(h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: add }, K.icon('plus', 15), 'Add account'), h('button', { class: 'btn', onclick: importAccounts }, 'Import…'), h('span', { class: 'sp' }),
        h('span', { class: 'mut', style: { fontSize: '12px' } }, 'Codes use the corrected clock (see Clock)')), box);
      win.cleanup(K.on('vault', () => { if (V.state === 'open' && !loaded) load(); else if (V.state !== 'open') { items = []; loaded = false; draw(); } }));
      const iv = setInterval(refresh, 1000); win.cleanup(() => clearInterval(iv));
      load(); return win;
    },
  });
})();
