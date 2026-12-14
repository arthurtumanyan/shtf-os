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
      win.body.append(h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: add }, K.icon('plus', 15), 'Add account'), h('span', { class: 'sp' }),
        h('span', { class: 'mut', style: { fontSize: '12px' } }, 'Codes use the corrected clock (see Clock)')), box);
      win.cleanup(K.on('vault', () => { if (V.state === 'open' && !loaded) load(); else if (V.state !== 'open') { items = []; loaded = false; draw(); } }));
      const iv = setInterval(refresh, 1000); win.cleanup(() => clearInterval(iv));
      load(); return win;
    },
  });
})();
