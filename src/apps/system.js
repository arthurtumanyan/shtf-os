// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// System: integrity report, re-verification, settings, honest limits.
(() => {
  const K = SHTF, { h } = K;
  const sha = async s => K.hex(await K.sha256(K.utf8(s)));

  K.registerApp({
    id: 'system', name: 'System', icon: 'system', single: true, desc: 'Integrity & settings',
    open() {
      const win = K.openWindow({ title: 'System & integrity', icon: 'system', appId: 'system', w: 680, h: 560, minW: 440 });
      const I = K.info, M = I.manifest;
      const csp = (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || '';
      const result = h('div', { class: 'mut' }, 'Not re-checked yet.');
      const mods = h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Module', 'SHA-256 (signed manifest)'].map(t => h('th', null, t)))),
        h('tbody', null, Object.entries(M.hashes).map(([k, v]) => h('tr', null, h('td', null, k), h('td', { class: 'mono', style: { fontSize: '11px' } }, v)))));
      const recheck = async () => {
        K.clear(result).append('Checking…'); const bad = [];
        const css = document.getElementById('css').textContent; if (await sha(css) !== M.hashes.css) bad.push('css');
        for (const id of M.order) { const n = document.querySelector(`script[data-mod="${id}"]`); if (!n || await sha(n.textContent) !== M.hashes[id]) bad.push(id); }
        const m = document.getElementById('manifest').textContent; if (await sha(m) !== I.fingerprint) bad.push('manifest');
        K.clear(result).append(h('span', { class: bad.length ? 'bad' : 'ok' }, bad.length ? '✗ MISMATCH: ' + bad.join(', ') : '✓ every module in the page still matches the signed manifest'));
      };
      win.body.append(h('div', { class: 'sys scroll' },
        h('div', { class: 'card' }, h('h4', null, 'Integrity'), h('div', { class: 'kv' },
          h('b', null, 'Version'), h('span', null, `${M.name} ${M.version} (built ${M.built})`),
          h('b', null, 'Author'), h('span', null, `${M.author || ''}   ${M.copyright || ''}. ${M.license || ''}.`),
          h('b', null, 'Bundle fingerprint'), h('span', { class: 'mono warn' }, K.grp(I.fingerprint.slice(0, 32))),
          h('b', null, 'Publisher key'), h('span', { class: 'mono' }, K.grp(I.pubFp)),
          h('b', null, 'Signature'), h('span', { class: I.sig === 'valid' ? 'ok' : 'warn' }, I.sig === 'valid' ? 'valid (Ed25519)' : 'could not be checked in this browser'),
          h('b', null, 'Network'), h('span', null, 'Only on request: time sync (' + M.timeSources.join(', ') + ') the Weather app (' + (M.weather || []).join(', ') + ') and the APRS app (' + (M.aprs || []).join(', ') + '). When run from the SHTF OS USB image it also talks to the image’s own host bridge at 127.0.0.1:8080 (Host app).')),
          h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn', onclick: recheck }, 'Re-verify running code'), result),
          h('div', { class: 'mut', style: { fontSize: '12px', marginTop: '8px' } }, 'Compare the fingerprint with one you recorded when you made this copy. A tampered copy can fake its own checks; your record cannot be faked.')),
        h('div', { class: 'card' }, h('h4', null, 'What this does and does not protect'), h('div', { style: { fontSize: '13px' } },
          h('div', null, '✓ Contains no third-party code; every script is pinned by hash in a signed manifest and in the page’s Content-Security-Policy.'),
          h('div', null, '✓ Files in the vault are AES-256-GCM encrypted; the vault is append-only and hash-chained, so tampering is detected.'),
          h('div', null, '✓ Everything runs from memory; “Restart” wipes it. Nothing is written anywhere unless you Save.'),
          h('div', { class: 'bad' }, '✗ Cannot defend against a compromised computer: keyloggers, malicious browser extensions, hostile firmware. Use a clean machine, a fresh/guest browser profile, and a hardware key where possible.'),
          h('div', { class: 'bad' }, '✗ A vault protected by a weak passphrase can be guessed offline. Use 4+ random words.'),
          h('div', { class: 'bad' }, '✗ If you forget the passphrase the data is gone. There is no back door.'))),
        h('div', { class: 'card' }, h('h4', null, 'Content-Security-Policy'), h('pre', { class: 'mono', style: { whiteSpace: 'pre-wrap', fontSize: '11px', margin: 0, wordBreak: 'break-all' } }, csp.replace(/; /g, ';\n'))),
        h('div', { class: 'card' }, h('h4', null, 'Modules'), mods)));
      return win;
    },
  });
})();
