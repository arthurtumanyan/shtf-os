// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// QR code encoder (ISO 18004, byte mode, error correction L or M, versions 1-15). Draws to inline SVG: no images, no libraries.
// SHTF.lib.qr.encode(text|bytes, 'M') -> { size, get(x, y) }    SHTF.lib.qr.svg(matrix, scale) -> <svg>
(() => {
  // [ec codewords per block, blocks in group 1, data codewords in each, blocks in group 2, data codewords in each]
  const EC = {
    L: [null, [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0], [26, 1, 108, 0, 0], [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0], [30, 2, 116, 0, 0], [18, 2, 68, 2, 69], [20, 4, 81, 0, 0], [24, 2, 92, 2, 93], [26, 4, 107, 0, 0], [30, 3, 115, 1, 116], [22, 5, 87, 1, 88]],
    M: [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0], [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44], [30, 1, 50, 4, 51], [22, 6, 36, 2, 37], [22, 8, 37, 1, 38], [24, 4, 40, 5, 41], [24, 5, 41, 5, 42]],
  };
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70]];
  const FMT_BITS = { L: 1, M: 0 };
  const dataCap = (v, l) => { const e = EC[l][v]; return e[1] * e[2] + e[3] * e[4]; };

  // GF(256), polynomial 0x11D
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const gmul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
  const rsGen = n => { let g = [1]; for (let i = 0; i < n; i++) { const ng = new Array(g.length + 1).fill(0); g.forEach((c, j) => { ng[j] ^= c; ng[j + 1] ^= gmul(c, EXP[i]); }); g = ng; } return g; };
  const rsRem = (data, n) => { const g = rsGen(n), r = new Array(n).fill(0); for (const d of data) { const f = d ^ r.shift(); r.push(0); if (f) for (let i = 0; i < n; i++) r[i] ^= gmul(g[i + 1], f); } return r; };
  const bch = (v, poly, bits) => { let d = v << bits; const hb = n => 31 - Math.clz32(n); while (d && hb(d) >= hb(poly)) d ^= poly << (hb(d) - hb(poly)); return d; };

  function encode(input, level = 'M') {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    if (!EC[level]) throw new Error('bad error-correction level');
    let ver = 0;
    for (let v = 1; v <= 15; v++) { const cc = v < 10 ? 8 : 16; if (4 + cc + bytes.length * 8 <= dataCap(v, level) * 8) { ver = v; break; } }
    if (!ver) throw new Error('Too much data for a QR code here (' + bytes.length + ' bytes)');
    const [ecn, b1, d1, b2, d2] = EC[level][ver], cap = dataCap(ver, level);
    // bit stream: mode 0100, count, data, terminator, pad
    const bits = []; const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0; cw.length < cap; p ^= 1) cw.push(p ? 0x11 : 0xec);
    // split into blocks, add error correction, interleave
    const blocks = []; let o = 0;
    for (let i = 0; i < b1 + b2; i++) { const n = i < b1 ? d1 : d2; const d = cw.slice(o, o + n); o += n; blocks.push({ d, e: rsRem(d, ecn) }); }
    const out = [];
    for (let i = 0; i < Math.max(d1, d2); i++) blocks.forEach(b => { if (i < b.d.length) out.push(b.d[i]); });
    for (let i = 0; i < ecn; i++) blocks.forEach(b => out.push(b.e[i]));
    // matrix
    const N = 17 + 4 * ver, M = Array.from({ length: N }, () => new Int8Array(N).fill(-1)), fn = Array.from({ length: N }, () => new Uint8Array(N));
    const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < N && y < N) { M[y][x] = v ? 1 : 0; fn[y][x] = 1; } };
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 4 && d !== 2); } };
    finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
    for (let i = 8; i < N - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    const ap = ALIGN[ver];
    for (const cy of ap) for (const cx of ap) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === N - 7) || (cx === N - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    for (let i = 0; i < 9; i++) { if (i !== 6) { set(8, i, 0); set(i, 8, 0); } }   // reserve format areas (filled later)
    for (let i = 0; i < 8; i++) { set(N - 1 - i, 8, 0); set(8, N - 1 - i, 0); }
    set(8, N - 8, 1);                                                             // dark module
    if (ver >= 7) { const vi = (ver << 12) | bch(ver, 0x1f25, 12); for (let i = 0; i < 18; i++) { const b = (vi >> i) & 1, a = N - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); } }
    // place data
    const stream = []; out.forEach(c => { for (let i = 7; i >= 0; i--) stream.push((c >> i) & 1); });
    const masks = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
      (x, y) => (x * y) % 2 + (x * y) % 3 === 0, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];
    const place = mask => {
      const R = M.map(r => Int8Array.from(r)); let i = 0, up = true;
      for (let x = N - 1; x > 0; x -= 2) {
        if (x === 6) x--;
        for (let k = 0; k < N; k++) { const y = up ? N - 1 - k : k; for (const xx of [x, x - 1]) { if (fn[y][xx]) continue; let b = i < stream.length ? stream[i++] : 0; if (masks[mask](xx, y)) b ^= 1; R[y][xx] = b; } }
        up = !up;
      }
      const fmt = ((((FMT_BITS[level] << 3) | mask) << 10) | bch((FMT_BITS[level] << 3) | mask, 0x537, 10)) ^ 0x5412;
      const sf = (x, y, b) => { R[y][x] = b; };
      const bit = j => (fmt >> j) & 1;
      for (let j = 0; j < 6; j++) sf(8, j, bit(j));
      sf(8, 7, bit(6)); sf(8, 8, bit(7)); sf(7, 8, bit(8));
      for (let j = 9; j < 15; j++) sf(14 - j, 8, bit(j));
      for (let j = 0; j < 8; j++) sf(N - 1 - j, 8, bit(j));
      for (let j = 8; j < 15; j++) sf(8, N - 15 + j, bit(j));
      return R;
    };
    const penalty = R => {
      let p = 0;
      for (let pass = 0; pass < 2; pass++) for (let a = 0; a < N; a++) {
        let run = 1;
        for (let b = 1; b < N; b++) { const cur = pass ? R[b][a] : R[a][b], prev = pass ? R[b - 1][a] : R[a][b - 1]; if (cur === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
      }
      for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const v = R[y][x]; if (v === R[y][x + 1] && v === R[y + 1][x] && v === R[y + 1][x + 1]) p += 3; }
      const pat = [1, 0, 1, 1, 1, 0, 1];
      const find = (get) => { for (let a = 0; a < N; a++) for (let b = 0; b <= N - 11; b++) {
        let m1 = true, m2 = true;
        for (let k = 0; k < 7; k++) { if (get(a, b + k) !== pat[k]) m1 = false; if (get(a, b + 4 + k) !== pat[k]) m2 = false; }
        if (m1 && [7, 8, 9, 10].every(k => get(a, b + k) === 0)) p += 40;
        if (m2 && [0, 1, 2, 3].every(k => get(a, b + k) === 0)) p += 40;
      } };
      find((a, b) => R[a][b]); find((a, b) => R[b][a]);
      let dark = 0; for (const r of R) for (const v of r) dark += v; p += Math.floor(Math.abs(dark * 100 / (N * N) - 50) / 5) * 10;
      return p;
    };
    let best = null, bp = 1e9;
    for (let m = 0; m < 8; m++) { const R = place(m), p = penalty(R); if (p < bp) { bp = p; best = R; } }
    return { size: N, version: ver, get: (x, y) => best[y][x] === 1 };
  }

  // Inline SVG, quiet zone of 4 modules, dark modules as one path.
  function svg(m, scale = 4) {
    const K = SHTF, q = 4, n = m.size + 2 * q; let d = '';
    for (let y = 0; y < m.size; y++) { let x = 0; while (x < m.size) { if (m.get(x, y)) { let e = x; while (e < m.size && m.get(e, y)) e++; d += 'M' + (x + q) + ' ' + (y + q) + 'h' + (e - x) + 'v1h-' + (e - x) + 'z'; x = e; } else x++; } }
    return K.h('svg:svg', { viewBox: '0 0 ' + n + ' ' + n, width: n * scale, height: n * scale, role: 'img', 'aria-label': 'QR code', shapeRendering: 'crispEdges' },
      K.h('svg:rect', { width: n, height: n, fill: '#fff' }), K.h('svg:path', { d, fill: '#000' }));
  }

  if (typeof SHTF !== 'undefined') { SHTF.lib = SHTF.lib || {}; SHTF.lib.qr = { encode, svg }; }
  if (typeof module === 'object' && module.exports) module.exports = { encode, svg };
})();
