// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
(async function () {
  'use strict';
  // Boot verifier. Checks the signed manifest and the hash of every module BEFORE
  // any module is executed. NOTE: this code is itself part of the file, so the real
  // trust anchor is the fingerprint shown below, compared against a copy you hold elsewhere.
  const PUB = '__PUBKEY__';
  const me = document.currentScript;
  const root = document.getElementById('boot');
  const enc = new TextEncoder();
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  const grp = s => s.replace(/(.{4})/g, '$1 ').trim();
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };

  const card = el('div', 'bootcard');
  card.append(el('div', 'bootlogo', 'SHTF OS'), el('div', 'bootsub', 'Integrity check'), el('div', 'bootcopy', '__COPYRIGHT__'));
  const log = el('div', 'bootlog'); card.append(log); root.append(card);
  const line = (txt, cls) => { const d = el('div', cls || '', txt); log.append(d); return d; };
  const fail = why => {
    line('✗ ' + why, 'bad');
    const b = el('div', 'bootfail', 'DO NOT USE THIS COPY. Its contents do not match what was signed. Fetch a clean copy and compare the fingerprint.');
    card.append(b);
  };

  try {
    if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
    if (!window.isSecureContext || !crypto || !crypto.subtle) return fail('Browser has no WebCrypto / secure context.');
    line('✓ browser crypto available', 'ok');

    const mText = document.getElementById('manifest').textContent;
    const sigB64 = document.getElementById('manifest-sig').textContent.trim();
    const m = JSON.parse(mText);
    const fp = await sha(mText);

    // signature (Ed25519 via WebCrypto; older browsers may lack it)
    let sigState = 'unsupported';
    try {
      const pub = Uint8Array.from(atob(PUB), c => c.charCodeAt(0));
      const key = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
      const sig = Uint8Array.from(atob(sigB64), c => c.charCodeAt(0));
      sigState = (await crypto.subtle.verify({ name: 'Ed25519' }, key, sig, enc.encode(mText))) ? 'valid' : 'INVALID';
    } catch (e) { sigState = 'unsupported'; }
    if (sigState === 'valid') line('✓ manifest signature valid', 'ok');
    else if (sigState === 'INVALID') return fail('manifest signature INVALID');
    else line('! this browser cannot verify Ed25519 — module hashes still checked; compare the fingerprint by hand', 'warn');

    // module hashes
    const texts = {};
    const check = async (id, text) => {
      const got = await sha(text);
      if (got !== m.hashes[id]) { fail(`module "${id}" hash mismatch`); return false; }
      line(`✓ ${id.padEnd(12)} ${got.slice(0, 16)}…`, 'ok dim'); return true;
    };
    if (!(await check('boot', me.textContent))) return;
    if (!(await check('css', document.getElementById('css').textContent))) return;
    for (const id of m.order) {
      const node = document.querySelector(`script[data-mod="${id}"]`);
      if (!node) return fail(`module "${id}" missing`);
      texts[id] = node.textContent;
      if (!(await check(id, texts[id]))) return;
    }
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    if (!meta || await sha(meta.getAttribute('content')) !== m.csp) return fail('Content-Security-Policy missing or altered');
    line('✓ ' + 'csp'.padEnd(12) + ' policy matches signed manifest', 'ok dim');
    const extra = [...document.querySelectorAll('script')].filter(s => !s.dataset.mod && s.id !== 'manifest' && s.id !== 'manifest-sig' && s.id !== 'bootjs');
    if (extra.length) return fail('unexpected extra script element in page');

    const pubFp = (await sha(PUB)).slice(0, 16);
    const box = el('div', 'fpbox');
    box.append(el('div', 'fplabel', 'Bundle fingerprint — compare with your record'),
      el('div', 'fp', grp(fp.slice(0, 32))), el('div', 'fplabel', 'Publisher key  ' + grp(pubFp) + '  ·  v' + m.version + '  ·  built ' + m.built));
    card.append(box);
    const btn = el('button', 'btn pri big', 'Boot');
    card.append(btn);
    const go = () => {
      btn.disabled = true;
      for (const id of m.order) {            // execute exactly the text that was hashed
        const s = document.createElement('script');
        s.textContent = texts[id];
        document.head.append(s);
      }
      SHTF.start({ manifest: m, fingerprint: fp, sig: sigState, pubFp, hashes: m.hashes });
    };
    btn.addEventListener('click', go);
    btn.focus();
  } catch (e) {
    fail('boot error: ' + (e && e.message || e));
  }
})();
