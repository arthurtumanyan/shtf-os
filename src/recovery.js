// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Recovery keys and Shamir secret sharing for vault keys. Pure functions, no UI.
//   Recovery key  : the 256-bit vault key, shown as base32 with a checksum   (SHTF-RK1-XXXXX-…)
//   Shares        : GF(256) Shamir split of that key, t-of-n                  (SHTF-SH1-…)
// The recovery key opens the vault WITHOUT the passphrase. Treat it like the passphrase itself.
(() => {
  const K = SHTF;
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const b32 = bytes => { let bits = 0, v = 0, o = ''; for (const b of bytes) { v = (v << 8) | b; bits += 8; while (bits >= 5) { o += A[(v >>> (bits - 5)) & 31]; bits -= 5; } v &= (1 << bits) - 1; } if (bits) o += A[(v << (5 - bits)) & 31]; return o; };
  const unb32 = s => {
    s = s.toUpperCase().replace(/[\s-]/g, '').replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B'); let bits = 0, v = 0; const out = [];
    for (const c of s) { const i = A.indexOf(c); if (i < 0) throw new Error('Unexpected character “' + c + '”'); v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; v &= (1 << bits) - 1; } }
    return Uint8Array.from(out);
  };
  const groups = (s, n = 5) => s.match(new RegExp('.{1,' + n + '}', 'g')).join('-');
  const chk = async b => (await K.sha256(b)).subarray(0, 2);
  const pack = async (ver, body) => { const b = Uint8Array.from([ver, ...body]); const c = await chk(b); return Uint8Array.from([...b, ...c]); };
  const unpack = async (bytes, ver, bodyLen) => {
    if (bytes.length < bodyLen + 3) throw new Error('Too short — check you copied all of it.');
    const b = bytes.subarray(0, bodyLen + 1), c = bytes.subarray(bodyLen + 1, bodyLen + 3), e = await chk(b);
    if (b[0] !== ver) throw new Error('Wrong kind of code.'); if (c[0] !== e[0] || c[1] !== e[1]) throw new Error('Checksum failed — a character is wrong or missing.');
    return b.subarray(1);
  };

  // GF(256), polynomial 0x11b, generator 3
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  (() => { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; let y = x ^ (x << 1); if (y & 256) y ^= 0x11b; x = y; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
  const mul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;
  const inv = a => EXP[255 - LOG[a]];

  const R = {
    async encodeKey(raw) { return 'SHTF-RK1-' + groups(b32(await pack(1, raw))); },
    async decodeKey(s) {
      s = s.toUpperCase().replace(/[\s-]/g, '').replace(/^SHTFRK1/, ''); const body = await unpack(unb32(s), 1, 32); return body.slice(0, 32);
    },
    async split(raw, t, n) {
      if (!(t >= 2 && n >= t && n <= 10)) throw new Error('Need 2 ≤ threshold ≤ shares ≤ 10');
      const polys = Array.from(raw, s => { const c = crypto.getRandomValues(new Uint8Array(t - 1)); return [s, ...c]; });
      const out = [];
      for (let x = 1; x <= n; x++) {
        const y = polys.map(p => { let acc = 0; for (let i = p.length - 1; i >= 0; i--) acc = mul(acc, x) ^ p[i]; return acc; });
        out.push('SHTF-SH1-' + groups(b32(await pack(2, [t, n, x, ...y]))));
      }
      return out;
    },
    async parseShare(s) { const body = await unpack(unb32(s.toUpperCase().replace(/[\s-]/g, '').replace(/^SHTFSH1/, '')), 2, 35); return { t: body[0], n: body[1], x: body[2], y: body.slice(3, 35) }; },
    async combine(strs) {
      const sh = []; for (const s of strs) sh.push(await R.parseShare(s));
      const t = sh[0].t, n0 = sh[0].n;
      if (sh.some(s => s.t !== t || s.n !== n0)) throw new Error('These shares are from different sets. Use shares printed together.');
      if (t < 2 || n0 < t || n0 > 10 || sh.some(s => s.x < 1 || s.x > n0)) throw new Error('A share is damaged or invalid.');
      const seen = new Set(sh.map(s => s.x));
      if (seen.size !== sh.length) throw new Error('The same share was entered twice.');
      if (sh.length < t) throw new Error(`Need ${t} shares, have ${sh.length}.`);
      const use = sh.slice(0, t), out = new Uint8Array(32);
      for (let i = 0; i < 32; i++) {
        let acc = 0;
        use.forEach((a, j) => { let num = 1, den = 1; use.forEach((b, k) => { if (j !== k) { num = mul(num, b.x); den = mul(den, a.x ^ b.x); } }); acc ^= mul(a.y[i], mul(num, inv(den))); });
        out[i] = acc;
      }
      return out;
    },
    // accepts either a recovery key, or shares one per line / separated by whitespace
    async parseAny(text) {
      const toks = text.trim().split(/\s+/).filter(Boolean); if (!toks.length) throw new Error('Nothing entered.');
      const joined = toks.join('');
      if (/SHTF-?RK1/i.test(joined.replace(/-/g, '')) || /SHTFRK1/i.test(joined)) return R.decodeKey(joined.replace(/\s/g, ''));
      const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
      return R.combine(lines);
    },
  };
  K.recovery = R;
})();
