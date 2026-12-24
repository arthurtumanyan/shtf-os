// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// BASIC: a small classic BASIC interpreter written for this OS. No eval, no network. A program can
// compute, print, draw on its own canvas, make tones, read and write files in the vault it came from
// (never the System folder), and talk to a serial port you choose. It runs cooperatively so Stop always
// works. "BASIC" opens the editor; "BASIC Runner" opens a program on its own, with no editor.
(() => {
  const K = SHTF, { h } = K;
  const KW = new Set(['PRINT', 'LET', 'IF', 'THEN', 'ELSE', 'GOTO', 'GOSUB', 'RETURN', 'FOR', 'TO', 'STEP', 'NEXT', 'END', 'STOP', 'INPUT', 'DIM', 'READ', 'DATA', 'RESTORE', 'REM', 'CLS', 'AND', 'OR', 'XOR', 'NOT', 'MOD', 'RANDOMIZE', 'SLEEP', 'ON',
    'DEF', 'WHILE', 'WEND', 'DO', 'LOOP', 'UNTIL', 'EXIT', 'SWAP', 'LINE', 'USING', 'COLOR', 'PSET', 'RECT', 'CIRCLE', 'PAINT', 'GCLS', 'SCREEN', 'BEEP', 'SOUND', 'PLAY', 'LOADIMG', 'SAVEIMG',
    'OPEN', 'CLOSE', 'AS', 'OUTPUT', 'APPEND', 'RUN', 'CHAIN', 'KILL', 'FILES']);
  const NOARG = new Set(['TIMER', 'INKEY$', 'MOUSEX', 'MOUSEY', 'MOUSEB', 'SCRW', 'SCRH', 'IMGW', 'IMGH', 'DATE$', 'TIME$']);
  const LIM = { str: 5e6, rep: 1e6, coord: 1e6, file: 8e6, files: 4, arr: 4e6 };
  class BasicError extends Error { constructor(m, line) { super(m); this.line = line; } }

  // ---------------------------------------------------------------- files: path policy (the System folder is private to the OS)
  function safePath(name) {
    let s = String(name).replace(/\\/g, '/');
    if (/[\u0000-\u001f]/.test(s)) return null;
    const parts = s.split('/').filter(p => p && p !== '.');
    if (parts.some(p => p === '..')) return null;
    s = parts.join('/');
    if (!s || s.length > 400 || /^system(\/|$)/i.test(s)) return null;
    return s;
  }

  // ---------------------------------------------------------------- graphics: a plain pixel buffer
  const PAL = [0x000000, 0x0000AA, 0x00AA00, 0x00AAAA, 0xAA0000, 0xAA00AA, 0xAA5500, 0xAAAAAA, 0x555555, 0x5555FF, 0x55FF55, 0x55FFFF, 0xFF5555, 0xFF55FF, 0xFFFF55, 0xFFFFFF];
  const rgb2abgr = v => (0xFF000000 | ((v & 0xFF) << 16) | (v & 0xFF00) | ((v >> 16) & 0xFF)) >>> 0;
  // colours: 0-15 are the standard palette; RGB(r,g,b) gives a full colour (a number above 16 million)
  const toPix = c => { c = Math.floor(c); if (!(c > 0)) return rgb2abgr(0); return c < 16 ? rgb2abgr(PAL[c]) : rgb2abgr(c & 0xFFFFFF); };
  const fromPix = p => 16777216 + ((p & 255) << 16) + (p & 0xFF00) + ((p >>> 16) & 255);
  class Gfx {
    constructor(w, hh) { this.onDirty = null; this.onSize = null; this.show = null; this.resize(w, hh); }
    resize(w, hh) {
      this.w = Math.max(1, Math.min(1024, Math.floor(w))); this.h = Math.max(1, Math.min(768, Math.floor(hh)));
      this.buf = new Uint32Array(this.w * this.h); this.buf.fill(0xFF000000); if (this.onSize) this.onSize(this.w, this.h); this.dirty();
    }
    dirty() { this.d = true; if (this.onDirty) this.onDirty(); }
    clear(c) { this.buf.fill(c == null ? 0xFF000000 : toPix(c)); this.dirty(); }
    pset(x, y, c) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; this.buf[y * this.w + x] = toPix(c); this.dirty(); }
    get(x, y) { x = Math.floor(x); y = Math.floor(y); return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : fromPix(this.buf[y * this.w + x]); }
    line(x1, y1, x2, y2, c) {
      const p = toPix(c), dx = x2 - x1, dy = y2 - y1, n = Math.max(Math.abs(dx), Math.abs(dy)) | 0;
      for (let i = 0; i <= n; i++) { const x = Math.round(n ? x1 + dx * i / n : x1), y = Math.round(n ? y1 + dy * i / n : y1); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.buf[y * this.w + x] = p; }
      this.dirty();
    }
    hline(x1, x2, y, p) { if (y < 0 || y >= this.h) return; x1 = Math.max(0, x1); x2 = Math.min(this.w - 1, x2); for (let x = x1; x <= x2; x++) this.buf[y * this.w + x] = p; }
    rect(x, y, w, hh, c, fill) {
      x = Math.floor(x); y = Math.floor(y); w = Math.floor(w); hh = Math.floor(hh); if (w < 0) { x += w; w = -w; } if (hh < 0) { y += hh; hh = -hh; }
      const p = toPix(c);
      if (fill) for (let j = y; j <= y + hh; j++) this.hline(x, x + w, j, p);
      else { this.hline(x, x + w, y, p); this.hline(x, x + w, y + hh, p); for (let j = y; j <= y + hh; j++) { if (x >= 0 && x < this.w && j >= 0 && j < this.h) this.buf[j * this.w + x] = p; const r = x + w; if (r >= 0 && r < this.w && j >= 0 && j < this.h) this.buf[j * this.w + r] = p; } }
      this.dirty();
    }
    circle(cx, cy, r, c, fill) {
      cx = Math.floor(cx); cy = Math.floor(cy); r = Math.floor(r); const p = toPix(c); if (r < 0) return;
      const put = (x, y) => { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.buf[y * this.w + x] = p; };
      if (fill) for (let dy = -r; dy <= r; dy++) { const dx = Math.floor(Math.sqrt(r * r - dy * dy)); this.hline(cx - dx, cx + dx, cy + dy, p); }
      else { let x = r, y = 0, e = 1 - r; while (x >= y) { put(cx + x, cy + y); put(cx - x, cy + y); put(cx + x, cy - y); put(cx - x, cy - y); put(cx + y, cy + x); put(cx - y, cy + x); put(cx + y, cy - x); put(cx - y, cy - x); y++; if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; } } }
      this.dirty();
    }
    paint(x, y, c) {
      x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const W = this.w, H = this.h, b = this.buf, t = b[y * W + x], f = toPix(c); if (t === f) return;
      const st = [x, y]; let guard = W * H * 4;
      while (st.length && guard-- > 0) {
        const yy = st.pop(), xx = st.pop(); if (b[yy * W + xx] !== t) continue;
        let l = xx, r = xx; while (l > 0 && b[yy * W + l - 1] === t) l--; while (r < W - 1 && b[yy * W + r + 1] === t) r++;
        for (let i = l; i <= r; i++) b[yy * W + i] = f;
        for (const ny of [yy - 1, yy + 1]) { if (ny < 0 || ny >= H) continue; let ins = false; for (let i = l; i <= r; i++) { if (b[ny * W + i] === t) { if (!ins) { st.push(i, ny); ins = true; } } else ins = false; } }
      }
      this.dirty();
    }
    // draw an RGBA image (nearest-neighbour scaled) at x,y, blending over what is there
    blit(im, x, y, dw, dh) {
      x = Math.floor(x); y = Math.floor(y); dw = Math.max(1, Math.floor(dw || im.w)); dh = Math.max(1, Math.floor(dh || im.h)); const d = im.rgba;
      for (let j = Math.max(0, y); j < Math.min(this.h, y + dh); j++) {
        const sy = Math.min(im.h - 1, Math.floor((j - y) * im.h / dh));
        for (let i = Math.max(0, x); i < Math.min(this.w, x + dw); i++) {
          const sx = Math.min(im.w - 1, Math.floor((i - x) * im.w / dw)), k = (sy * im.w + sx) * 4, a = d[k + 3];
          if (a === 255) this.buf[j * this.w + i] = (0xFF000000 | (d[k + 2] << 16) | (d[k + 1] << 8) | d[k]) >>> 0;
          else if (a > 0) { const o = this.buf[j * this.w + i], r = (o & 255), g = (o >> 8) & 255, bl = (o >> 16) & 255, m = a / 255; this.buf[j * this.w + i] = (0xFF000000 | (Math.round(d[k + 2] * m + bl * (1 - m)) << 16) | (Math.round(d[k + 1] * m + g * (1 - m)) << 8) | Math.round(d[k] * m + r * (1 - m))) >>> 0; }
        }
      }
      this.dirty();
    }
  }

  // ---------------------------------------------------------------- sound: PLAY strings -> [{f, ms}] (f = 0 is a rest)
  function parsePlay(s) {
    const out = []; let oct = 4, len = 4, tempo = 120, i = 0, total = 0; s = String(s).toUpperCase();
    const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    const num = () => { let n = ''; while (i < s.length && /\d/.test(s[i])) n += s[i++]; return n === '' ? null : parseInt(n, 10); };
    const dots = () => { let d = 0; while (s[i] === '.') { d++; i++; } return d; };
    const dur = (l, d) => (60000 / tempo) * (4 / l) * (d ? 2 - Math.pow(0.5, d) : 1);
    while (i < s.length) {
      const c = s[i++];
      if (c === ' ' || c === ';' || c === ',') continue;
      if (c === 'O') { const n = num(); if (n == null || n < 0 || n > 8) throw new Error('BAD PLAY STRING'); oct = n; }
      else if (c === 'L') { const n = num(); if (!n || n > 64) throw new Error('BAD PLAY STRING'); len = n; }
      else if (c === 'T') { const n = num(); if (!n || n < 32 || n > 255) throw new Error('BAD PLAY STRING'); tempo = n; }
      else if (c === '>') oct = Math.min(8, oct + 1);
      else if (c === '<') oct = Math.max(0, oct - 1);
      else if (c === 'P' || c === 'R') { const n = num() || len, d = dots(); out.push({ f: 0, ms: dur(n, d) }); }
      else if (c === 'M') { if ('LNSB'.includes(s[i])) i++; }
      else if (c === 'N') { const n = num(); if (n == null || n > 96) throw new Error('BAD PLAY STRING'); const ms = dur(len, dots()); out.push(n === 0 ? { f: 0, ms } : { f: 440 * Math.pow(2, (n - 58) / 12), ms }); }
      else if (c in SEMI) {
        let acc = 0; while (s[i] === '#' || s[i] === '+' || s[i] === '-') { acc += s[i] === '-' ? -1 : 1; i++; }
        const n = num() || len, ms = dur(n, dots()), midi = 12 * (oct + 1) + SEMI[c] + acc;
        out.push({ f: 440 * Math.pow(2, (midi - 69) / 12), ms });
      } else throw new Error('BAD PLAY STRING');
      if (out.length > 2000) throw new Error('PLAY STRING TOO LONG');
      total = out.reduce((a, x) => a + x.ms, 0); if (total > 120000) throw new Error('PLAY STRING TOO LONG');
    }
    return out;
  }

  // PRINT USING: # digits, . decimals, , thousands, leading + sign; ! first letter, & whole text; other characters are literal
  function fmtUsing(fmt, vals) {
    let out = '', vi = 0;
    const next = () => { if (vi >= vals.length) return undefined; return vals[vi++]; };
    if (!vals.length) return fmt;
    for (let guard = 0; vi < vals.length && guard < 1000; guard++) {
      let i = 0, used = false;
      while (i < fmt.length) {
        const c = fmt[i];
        if (c === '_' && i + 1 < fmt.length) { out += fmt[i + 1]; i += 2; continue; }
        if (c === '!' || c === '&') { const v = next(); if (v === undefined) return out; if (typeof v !== 'string') throw new Error('TYPE MISMATCH'); out += c === '!' ? v.slice(0, 1) : v; used = true; i++; continue; }
        if (c === '#' || (c === '.' && fmt[i + 1] === '#') || (c === '+' && (fmt[i + 1] === '#' || (fmt[i + 1] === '.' && fmt[i + 2] === '#')))) {
          let j = i, plus = false; if (fmt[j] === '+') { plus = true; j++; }
          let ip = 0, dp = 0, comma = false, dot = false;
          while (j < fmt.length && (fmt[j] === '#' || fmt[j] === ',' || (fmt[j] === '.' && !dot && /#/.test(fmt[j + 1] || '')))) { if (fmt[j] === '#') { dot ? dp++ : ip++; } else if (fmt[j] === ',') comma = true; else dot = true; j++; }
          if (!ip && !dp) { out += fmt[i]; i++; continue; }
          const v = next(); if (v === undefined) return out; if (typeof v !== 'number') throw new Error('TYPE MISMATCH');
          let t = Math.abs(v).toFixed(dp); if (comma) { const [a, b] = t.split('.'); t = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : ''); }
          const sign = v < 0 ? '-' : plus ? '+' : ''; t = sign + t; const width = j - i;
          out += t.length > width ? '%' + t : t.padStart(width); used = true; i = j; continue;
        }
        out += c; i++;
      }
      if (!used) break;
    }
    return out;
  }

  // renumber a line-numbered program (updates GOTO / GOSUB / THEN / ELSE / ON..GOTO targets)
  function renumber(src, start = 10, step = 10) {
    const lines = src.split('\n'), map = new Map(); let n = start;
    for (const l of lines) { const m = /^\s*(\d+)/.exec(l); if (m && !map.has(+m[1])) { map.set(+m[1], n); n += step; } }
    if (!map.size) return src;
    const fix = seg => seg.replace(/\b(GOTO|GOSUB|THEN|ELSE)(\s*)(\d+(?:\s*,\s*\d+)*)/gi, (a, k, sp, list) => k + sp + list.replace(/\d+/g, d => map.has(+d) ? map.get(+d) : d));
    return lines.map(l => {
      const m = /^(\s*)(\d+)\s?(.*)$/.exec(l); if (!m) return l;
      const body = m[3].split(/("[^"]*"?)/).map((seg, i) => i % 2 ? seg : fix(seg)).join('');
      return map.get(+m[2]) + ' ' + body;
    }).join('\n');
  }

  const FN = {
    ABS: Math.abs, ATN: Math.atan, COS: Math.cos, EXP: Math.exp, INT: Math.floor, LOG: Math.log, SGN: Math.sign, SIN: Math.sin, SQR: Math.sqrt, TAN: Math.tan, FIX: Math.trunc,
    'LEN': s => s.length, 'STR$': n => (n >= 0 ? ' ' : '') + String(n), 'VAL': s => { const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s); return m ? parseFloat(m[0]) : 0; },
    'CHR$': n => String.fromCharCode(n), ASC: s => s.length ? s.charCodeAt(0) : 0, 'UCASE$': s => s.toUpperCase(), 'LCASE$': s => s.toLowerCase(),
    'LEFT$': (s, n) => s.slice(0, n), 'RIGHT$': (s, n) => n > 0 ? s.slice(-n) : '', 'MID$': (s, a, n) => s.substr(a - 1, n == null ? 1e9 : n),
    'SPACE$': n => { if (n > LIM.rep) throw new BasicError('STRING TOO LONG', 0); return ' '.repeat(Math.max(0, n)); },
    INSTR: (a, b) => a.indexOf(b) + 1,
    'STRING$': (n, c) => { if (n > LIM.rep) throw new BasicError('STRING TOO LONG', 0); return (typeof c === 'number' ? String.fromCharCode(c) : c[0] || '').repeat(Math.max(0, n)); },
    'LOC$': (lat, lon) => K.locator ? K.locator.toLoc(lat, lon, 3) : '', 'HEX$': n => Math.floor(n).toString(16).toUpperCase(),
    'TRIM$': s => s.trim(), 'REPLACE$': (s, a, b) => a === '' ? s : s.split(a).join(b),
    RGB: (r, g, b) => 16777216 + (Math.max(0, Math.min(255, r | 0)) << 16) + (Math.max(0, Math.min(255, g | 0)) << 8) + Math.max(0, Math.min(255, b | 0)),
    RED: c => (c < 16 ? PAL[Math.max(0, c | 0)] >> 16 : (c >> 16) & 255), GREEN: c => (c < 16 ? PAL[Math.max(0, c | 0)] >> 8 : c >> 8) & 255, BLUE: c => (c < 16 ? PAL[Math.max(0, c | 0)] : c) & 255,
    TIMER: () => { const d = new Date(K.time.now()); return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds() + d.getUTCMilliseconds() / 1000; },
    'DATE$': () => new Date(K.time.now()).toISOString().slice(0, 10), 'TIME$': () => new Date(K.time.now()).toISOString().slice(11, 19),
  };
  const SAMPLE = `10 REM  Guess the number
20 PRINT "I am thinking of a number from 1 to 100"
30 LET N = INT(RND(1) * 100) + 1
40 FOR T = 1 TO 7
50   INPUT "Your guess"; G
60   IF G = N THEN PRINT "Correct in "; T; " tries!" : END
70   IF G < N THEN PRINT "Too low" ELSE PRINT "Too high"
80 NEXT T
90 PRINT "Out of guesses. It was "; N
`;

  function tokenize(src, ln) {
    const out = []; const re = /\s*(?:&[hH]([0-9a-fA-F]+)|(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)|"([^"]*)"|([A-Za-z_][A-Za-z0-9_]*\$?)|(<>|<=|>=|=<|=>|[-+*\/^()<>=,;:#?]))/y;
    let pos = 0; src = src.replace(/\s+$/, '');
    while (pos < src.length) {
      const ws = /\s*/y; ws.lastIndex = pos; ws.exec(src); const q = ws.lastIndex;
      if (src[q] === "'") { if (out.length && !(out[out.length - 1].t === 'o' && out[out.length - 1].v === ':')) out.push({ t: 'o', v: ':' }); out.push({ t: 'k', v: 'REM' }, { t: 's', v: src.slice(q + 1) }); break; }
      re.lastIndex = pos; const m = re.exec(src); if (!m) throw new BasicError('SYNTAX ERROR', ln); pos = re.lastIndex;
      if (m[1] != null) out.push({ t: 'n', v: parseInt(m[1], 16) });
      else if (m[2] != null) out.push({ t: 'n', v: parseFloat(m[2]) });
      else if (m[3] != null) out.push({ t: 's', v: m[3] });
      else if (m[4] != null) { const u = m[4].toUpperCase(); out.push(KW.has(u) ? { t: 'k', v: u } : { t: 'i', v: u }); if (u === 'REM') { out.push({ t: 's', v: src.slice(pos) }); break; } }
      else out.push({ t: 'o', v: m[5] === '=<' ? '<=' : m[5] === '=>' ? '>=' : m[5] });
    }
    return out;
  }

  function Interp(io) {
    const vars = new Map(), arrs = new Map(), fns = new Map(), labels = new Map(), chans = new Map();
    let prog = [], lineIdx = new Map(), data = [], dp = 0, rndSeed = null, labelMode = false;
    const stack = [], loops = [];
    let li = 0, T = [], p = 0, stopped = false, fg = 15, fdepth = 0, imgW = 0, imgH = 0, screenSet = false, steps = 0;
    const err = m => new BasicError(m, prog[li] ? prog[li].n : 0);
    const peek = () => T[p], next = () => T[p++];
    const isO = v => T[p] && T[p].t === 'o' && T[p].v === v, isK = v => T[p] && T[p].t === 'k' && T[p].v === v;
    const expectO = v => { if (!isO(v)) throw err('SYNTAX ERROR'); p++; };
    const dflt = n => n.endsWith('$') ? '' : 0;
    const getVar = n => vars.has(n) ? vars.get(n) : dflt(n);
    const rnd = () => { if (rndSeed == null) return Math.random(); rndSeed = (rndSeed * 1664525 + 1013904223) >>> 0; return rndSeed / 4294967296; };
    const arrRef = (name, idxs) => {
      let a = arrs.get(name); if (!a) { a = { dims: idxs.map(() => 10), data: new Map() }; arrs.set(name, a); }
      if (idxs.length !== a.dims.length) throw err('BAD SUBSCRIPT');
      idxs.forEach((x, i) => { if (x < 0 || x > a.dims[i] || x !== Math.floor(x)) throw err('BAD SUBSCRIPT'); });
      return { get: () => a.data.has(idxs.join(',')) ? a.data.get(idxs.join(',')) : dflt(name), set: v => a.data.set(idxs.join(','), v) };
    };
    const args = () => { expectO('('); const a = []; if (!isO(')')) { do { a.push(or()); } while (isO(',') && ++p); } expectO(')'); return a; };
    const num = v => { if (typeof v !== 'number') throw err('TYPE MISMATCH'); return v; };
    const co = v => { if (!(Math.abs(v) <= LIM.coord)) throw err('ILLEGAL FUNCTION CALL'); return v; };
    const argl = () => { const a = []; do { a.push(num(or())); } while (isO(',') && ++p); return a; };
    // run an I/O call; turn any failure into a BASIC error on the current line
    const guard = async f => { try { return await f(); } catch (e) { if (e instanceof BasicError) { e.line = e.line || (prog[li] ? prog[li].n : 0); throw e; } throw err(String(e && e.message || e).toUpperCase()); } };
    const gx = () => { if (!io.gfx) throw err('NO GRAPHICS HERE'); if (io.gfx.show) io.gfx.show(); return io.gfx; };
    const chan = n => { const c = chans.get(n); if (!c) throw err('FILE NOT OPEN'); return c; };

    // functions that need interpreter or host state
    const IFN = {
      EOF: n => { const c = chan(Math.floor(n)); return (c.kind === 'in' ? c.pos >= c.lines.length : c.kind === 'serial' ? c.port.pending() === 0 : true) ? -1 : 0; },
      EXISTS: s => { const q = safePath(s); return q && io.fs && io.fs.exists(q) ? -1 : 0; },
      GETPIXEL: (x, y) => gx().get(x, y), 'RECV$': n => { const c = chan(Math.floor(n)); if (c.kind !== 'serial') throw err('BAD FILE MODE'); return c.port.take(); },
      'INKEY$': () => io.inkey ? io.inkey() : '', MOUSEX: () => io.mouse ? io.mouse().x : 0, MOUSEY: () => io.mouse ? io.mouse().y : 0, MOUSEB: () => io.mouse ? io.mouse().b : 0,
      SCRW: () => io.gfx ? io.gfx.w : 0, SCRH: () => io.gfx ? io.gfx.h : 0, IMGW: () => imgW, IMGH: () => imgH,
    };

    function callFn(name, a) {
      const f = fns.get(name);
      if (a.length !== f.params.length) throw err('WRONG NUMBER OF ARGUMENTS');
      if (++fdepth > 100) { fdepth--; throw err('OUT OF MEMORY'); }
      f.params.forEach((n, i) => { if (n.endsWith('$') !== (typeof a[i] === 'string')) { fdepth--; throw err('TYPE MISMATCH'); } });
      const saved = f.params.map(n => [n, vars.has(n), vars.get(n)]); f.params.forEach((n, i) => vars.set(n, a[i]));
      const sT = T, sp = p; T = f.toks; p = 0; let v;
      try { v = or(); if (p < T.length) throw err('SYNTAX ERROR'); } finally { T = sT; p = sp; fdepth--; saved.forEach(([n, had, old]) => { if (had) vars.set(n, old); else vars.delete(n); }); }
      return v;
    }
    function primary() {
      const t = next(); if (!t) throw err('SYNTAX ERROR');
      if (t.t === 'n' || t.t === 's') return t.v;
      if (t.t === 'o' && t.v === '(') { const v = or(); expectO(')'); return v; }
      if (t.t === 'o' && t.v === '-') return -num(unary());
      if (t.t === 'o' && t.v === '+') return num(unary());
      if (t.t === 'i') {
        if (t.v === 'RND') { if (isO('(')) args(); return rnd(); }
        if (t.v === 'PI') return Math.PI;
        if (fns.has(t.v) && isO('(')) return callFn(t.v, args());
        if (fns.has(t.v)) return callFn(t.v, []);
        if (FN[t.v]) { const f = FN[t.v]; const a = NOARG.has(t.v) ? (isO('(') ? args() : []) : args(); return f(...a); }
        if (IFN[t.v]) { const a = NOARG.has(t.v) ? (isO('(') ? args() : []) : args(); return IFN[t.v](...a); }
        if (t.v.startsWith('FN') && t.v.length > 2 && !arrs.has(t.v) && !vars.has(t.v)) throw err('UNDEFINED FUNCTION ' + t.v);
        if (isO('(')) { const a = args(); return arrRef(t.v, a.map(num)).get(); }
        return getVar(t.v);
      }
      throw err('SYNTAX ERROR');
    }
    function power() { let b = primary(); while (isO('^')) { p++; const e = unaryForPow(); b = Math.pow(num(b), num(e)); } return b; }
    function unaryForPow() { if (isO('-')) { p++; return -num(unaryForPow()); } return primary(); }
    function unary() { return power(); }
    function mul() { let a = unary(); for (;;) { if (isO('*')) { p++; a = num(a) * num(unary()); } else if (isO('/')) { p++; const d = num(unary()); if (d === 0) throw err('DIVISION BY ZERO'); a = num(a) / d; } else if (isK('MOD')) { p++; const d = num(unary()); if (d === 0) throw err('DIVISION BY ZERO'); a = num(a) % d; } else return a; } }
    function add() {
      let a = mul();
      for (;;) {
        if (isO('+')) { p++; const b = mul(); if (typeof a === 'string' || typeof b === 'string') { if (typeof a !== typeof b) throw err('TYPE MISMATCH'); if (a.length + b.length > LIM.str) throw err('STRING TOO LONG'); a = a + b; } else a = a + b; }
        else if (isO('-')) { p++; a = num(a) - num(mul()); } else return a;
      }
    }
    function cmp() {
      let a = add(); const ops = ['=', '<>', '<=', '>=', '<', '>'];
      while (T[p] && T[p].t === 'o' && ops.includes(T[p].v)) { const o = next().v, b = add(); if (typeof a !== typeof b) throw err('TYPE MISMATCH'); a = ({ '=': a === b, '<>': a !== b, '<=': a <= b, '>=': a >= b, '<': a < b, '>': a > b })[o] ? -1 : 0; }
      return a;
    }
    function not() { if (isK('NOT')) { p++; return ~num(not()); } return cmp(); }
    function and() { let a = not(); while (isK('AND')) { p++; a = num(a) & num(not()); } return a; }
    function or() { let a = and(); while (isK('OR') || isK('XOR')) { const x = next().v === 'XOR'; const b = num(and()); a = x ? num(a) ^ b : num(a) | b; } return a; }

    const lvalue = () => {
      const t = next(); if (!t || t.t !== 'i') throw err('SYNTAX ERROR');
      if (isO('(')) { const a = args().map(num); const r = arrRef(t.v, a); return { name: t.v, set: r.set, get: r.get }; }
      return { name: t.v, set: v => vars.set(t.v, v), get: () => getVar(t.v) };
    };
    const assign = (lv, v) => { if (lv.name.endsWith('$') !== (typeof v === 'string')) throw err('TYPE MISMATCH'); lv.set(v); };
    const jump = n => { const i = lineIdx.get(n); if (i == null) throw err('UNDEFINED LINE ' + n); li = i; T = prog[li].tokens; p = 0; return true; };
    const tgt = () => { const t = next(); if (!t) throw err('SYNTAX ERROR'); if (t.t === 'n') return t.v; if (t.t === 'i' && labels.has(t.v)) return labels.get(t.v); throw err(t.t === 'i' ? 'UNDEFINED LABEL ' + t.v : 'SYNTAX ERROR'); };
    const isTarget = () => T[p] && (T[p].t === 'n' || (T[p].t === 'i' && labels.has(T[p].v) && !(T[p + 1] && T[p + 1].t === 'o' && (T[p + 1].v === '=' || T[p + 1].v === '('))));
    const endOfStmt = () => !T[p] || (T[p].t === 'o' && T[p].v === ':') || isK('ELSE');
    const skipToElse = () => { while (p < T.length && !isK('ELSE')) p++; };
    // find the position just after the matching close keyword, scanning forward from the current position
    function findClose(open, close) {
      let d = 0;
      for (let l = li, q = p; l < prog.length; l++, q = 0) {
        const tk = prog[l].tokens;
        for (let i = q; i < tk.length; i++) {
          const t = tk[i]; if (t.t !== 'k') continue;
          if (t.v === open && !(open === 'WHILE' && i > 0 && tk[i - 1].t === 'k' && (tk[i - 1].v === 'DO' || tk[i - 1].v === 'LOOP'))) d++;
          else if (t.v === close) { if (d === 0) return { li: l, p: i + 1 }; d--; }
        }
      }
      throw err(close + ' NOT FOUND');
    }
    const goto2 = pos => { li = pos.li; T = prog[li].tokens; p = pos.p; throw JUMPED; };
    // INPUT parsing shared by the keyboard, files and serial
    const fill = (lvs, line) => {
      const parts = lvs.length === 1 ? [line] : line.split(','); let ok = parts.length >= lvs.length; const vals = [];
      lvs.forEach((lv, i) => { const s = (parts[i] ?? '').trim(); if (lv.name.endsWith('$')) vals.push(lvs.length === 1 ? line : s); else { const n = Number(s); if (s === '' || isNaN(n)) ok = false; vals.push(n); } });
      if (ok) lvs.forEach((lv, i) => lv.set(vals[i]));
      return ok;
    };
    const readLine = async ch => {
      if (ch.kind === 'in') { if (ch.pos >= ch.lines.length) throw err('INPUT PAST END'); return ch.lines[ch.pos++]; }
      if (ch.kind === 'serial') return guard(() => ch.port.readLine(5000));
      throw err('BAD FILE MODE');
    };
    const flushOut = async c => { if (c.kind === 'out' && c.dirty) { c.dirty = false; await guard(() => io.fs.write(c.path, c.buf)); } };
    async function closeChan(n) { const c = chans.get(n); if (!c) return; chans.delete(n); if (c.kind === 'serial') { try { c.port.close(); } catch (e) { /* ignore */ } } else await flushOut(c); }
    async function closeAll() { for (const n of [...chans.keys()]) { try { await closeChan(n); } catch (e) { /* ignore */ } } }
    const tone = async (f, ms, vol) => {
      if (!io.snd) return; f = Math.max(20, Math.min(20000, f)); ms = Math.max(0, Math.min(10000, ms));
      await io.snd.tone(f, ms, vol); if (stopped) throw new BasicError('BREAK', prog[li] ? prog[li].n : 0);
    };

    async function exec() {
      const t = next();
      if (t.t === 'i') { p--; const lv = lvalue(); expectO('='); assign(lv, or()); return; }
      if (t.t === 'o' && t.v === '?') { p--; T[p] = { t: 'k', v: 'PRINT' }; return exec(); }
      if (t.t !== 'k') throw err('SYNTAX ERROR');
      switch (t.v) {
        case 'REM': p = T.length; return;
        case 'LET': { const lv = lvalue(); expectO('='); assign(lv, or()); return; }
        case 'PRINT': {
          let ch = null; if (isO('#')) { p++; ch = chan(Math.floor(num(or()))); expectO(','); if (ch.kind === 'in') throw err('BAD FILE MODE'); }
          let line = '', nl = true; const base = () => ch ? 0 : io.col();
          if (isK('USING')) {
            p++; const f = or(); if (typeof f !== 'string') throw err('TYPE MISMATCH'); if (!isO(';') && !isO(',')) throw err('SYNTAX ERROR'); p++;
            const vals = []; while (!endOfStmt()) { vals.push(or()); if (isO(';') || isO(',')) p++; else break; }
            try { line = fmtUsing(f, vals); } catch (e) { throw err(e.message); }
          } else {
            while (!endOfStmt()) {
              nl = true;
              if (isO(';')) { p++; nl = false; continue; }
              if (isO(',')) { p++; const col = base() + line.length; line += ' '.repeat(14 - (col % 14)); nl = false; continue; }
              if (T[p].t === 'i' && (T[p].v === 'TAB' || T[p].v === 'SPC') && T[p + 1] && T[p + 1].v === '(') { const f = next().v; p++; const n = num(or()); expectO(')'); const col = base() + line.length; line += ' '.repeat(Math.min(LIM.rep, f === 'TAB' ? Math.max(0, n - col) : Math.max(0, n))); nl = false; continue; }
              const v = or(); line += typeof v === 'number' ? (v >= 0 ? ' ' : '') + fmtNum(v) + ' ' : v; nl = true;
            }
          }
          const text = line + (nl ? '\n' : '');
          if (!ch) io.print(text);
          else if (ch.kind === 'out') { if (ch.buf.length + text.length > LIM.file) throw err('FILE TOO LARGE'); ch.buf += text; ch.dirty = true; }
          else if (ch.hex) {
            const hx = text.replace(/\n$/, '').replace(/&H|0x|[\s,]/gi, '');
            if (!/^[0-9A-Fa-f]*$/.test(hx) || hx.length % 2) throw err('BAD HEX');
            if (hx.length > 1024) throw err('TOO MUCH DATA');
            const by = new Uint8Array(hx.length / 2); for (let i = 0; i < by.length; i++) by[i] = parseInt(hx.substr(i * 2, 2), 16);
            await guard(() => ch.port.writeBytes(by));
          }
          else await guard(() => ch.port.write(text.replace(/\n$/, ch.eol)));
          return;
        }
        case 'INPUT': {
          if (isO('#')) { p++; const ch = chan(Math.floor(num(or()))); expectO(','); const lvs = []; do { lvs.push(lvalue()); } while (isO(',') && ++p); const line = await readLine(ch); if (!fill(lvs, line)) throw err('TYPE MISMATCH'); return; }
          let prompt = '?';
          if (T[p] && T[p].t === 's') { prompt = next().v; if (isO(';') || isO(',')) p++; prompt += ' '; } else prompt = '? ';
          const lvs = []; do { lvs.push(lvalue()); } while (isO(',') && ++p);
          for (;;) {
            const line = await io.input(prompt); if (stopped) throw new BasicError('STOPPED', prog[li].n);
            if (fill(lvs, line)) break;
            io.print('?REDO FROM START\n'); prompt = '? ';
          }
          return;
        }
        case 'IF': {
          const c = or(); if (!isK('THEN') && !isK('GOTO')) throw err('SYNTAX ERROR'); next();
          if (c !== 0) { if (isTarget()) { jump(tgt()); throw JUMPED; } return 'then'; }
          skipToElse(); if (isK('ELSE')) { p++; if (isTarget()) { jump(tgt()); throw JUMPED; } return 'then'; } else p = T.length; return;
        }
        case 'ELSE': p = T.length; return;
        case 'THEN': throw err('SYNTAX ERROR');
        case 'GOTO': { jump(tgt()); throw JUMPED; }
        case 'GOSUB': { const n = tgt(); stack.push({ li, p }); if (stack.length > 500) throw err('OUT OF MEMORY'); jump(n); throw JUMPED; }
        case 'ON': { const v = Math.floor(num(or())); const g = next(); if (!g || (g.v !== 'GOTO' && g.v !== 'GOSUB')) throw err('SYNTAX ERROR'); const ls = []; do { ls.push(tgt()); } while (isO(',') && ++p); if (v >= 1 && v <= ls.length) { if (g.v === 'GOSUB') stack.push({ li, p }); jump(ls[v - 1]); throw JUMPED; } p = T.length; return; }
        case 'RETURN': { const r = stack.pop(); if (!r) throw err('RETURN WITHOUT GOSUB'); li = r.li; T = prog[li].tokens; p = r.p; throw JUMPED; }
        case 'FOR': {
          const v = next(); if (!v || v.t !== 'i') throw err('SYNTAX ERROR'); expectO('='); const a = num(or()); if (!isK('TO')) throw err('SYNTAX ERROR'); p++; const e = num(or()); let s = 1; if (isK('STEP')) { p++; s = num(or()); }
          vars.set(v.v, a); const i = loops.findIndex(l => l.kind === 'for' && l.v === v.v); if (i >= 0) loops.splice(i); loops.push({ kind: 'for', v: v.v, end: e, step: s, li, p }); return;
        }
        case 'NEXT': {
          let name = null; if (T[p] && T[p].t === 'i') name = next().v;
          for (;;) {
            const l = loops[loops.length - 1]; if (!l || l.kind !== 'for') throw err('NEXT WITHOUT FOR');
            if (name && l.v !== name) { loops.pop(); continue; }
            const nv = getVar(l.v) + l.step; vars.set(l.v, nv);
            if (l.step >= 0 ? nv <= l.end : nv >= l.end) { li = l.li; T = prog[li].tokens; p = l.p; throw JUMPED; }
            loops.pop(); if (isO(',')) { p++; name = next().v; continue; } return;
          }
        }
        case 'WHILE': {
          const at = p - 1, c = or();
          if (c !== 0) { loops.push({ kind: 'while', li, p: at }); return; }
          goto2(findClose('WHILE', 'WEND'));
        }
        case 'WEND': { const l = loops[loops.length - 1]; if (!l || l.kind !== 'while') throw err('WEND WITHOUT WHILE'); loops.pop(); goto2({ li: l.li, p: l.p }); }
        case 'DO': {
          const at = p - 1;
          if (isK('WHILE') || isK('UNTIL')) { const w = next().v === 'WHILE', c = or() !== 0; if (w !== c) goto2(findClose('DO', 'LOOP')); }
          loops.push({ kind: 'do', li, p: at }); return;
        }
        case 'LOOP': {
          const l = loops[loops.length - 1]; if (!l || l.kind !== 'do') throw err('LOOP WITHOUT DO');
          let cont = true; if (isK('WHILE') || isK('UNTIL')) { const w = next().v === 'WHILE', c = or() !== 0; cont = w === c; }
          loops.pop(); if (cont) goto2({ li: l.li, p: l.p }); return;
        }
        case 'EXIT': {
          const k = next(); if (!k || k.t !== 'k' || (k.v !== 'DO' && k.v !== 'WHILE')) throw err('SYNTAX ERROR');
          const kind = k.v === 'DO' ? 'do' : 'while'; while (loops.length && loops[loops.length - 1].kind !== kind) loops.pop();
          if (!loops.length) throw err('EXIT NOT IN LOOP'); loops.pop(); goto2(findClose(k.v, k.v === 'DO' ? 'LOOP' : 'WEND'));
        }
        case 'END': case 'STOP': throw ENDED;
        case 'DIM': {
          do { const n = next(); if (!n || n.t !== 'i') throw err('SYNTAX ERROR'); const d = args().map(x => num(x)); let tot = 1; for (const x of d) { if (!(x >= 0) || x !== Math.floor(x)) throw err('BAD SUBSCRIPT'); tot *= x + 1; } if (tot > LIM.arr) throw err('OUT OF MEMORY'); arrs.set(n.v, { dims: d, data: new Map() }); } while (isO(',') && ++p);
          return;
        }
        case 'READ': { do { const lv = lvalue(); if (dp >= data.length) throw err('OUT OF DATA'); assign(lv, data[dp++]); } while (isO(',') && ++p); return; }
        case 'DATA': p = T.length; return;
        case 'RESTORE': dp = 0; return;
        case 'CLS': io.clear(); return;
        case 'RANDOMIZE': { if (!endOfStmt()) rndSeed = Math.floor(num(or())) >>> 0; else rndSeed = Date.now() >>> 0; return; }
        case 'SLEEP': { const ms = num(or()); await new Promise(r => setTimeout(r, Math.min(ms, 5000))); return; }
        case 'SWAP': { const a = lvalue(); expectO(','); const b = lvalue(); const va = a.get(), vb = b.get(); if (typeof va !== typeof vb) throw err('TYPE MISMATCH'); a.set(vb); b.set(va); return; }
        case 'DEF': {
          const n = next(); if (!n || n.t !== 'i' || !n.v.startsWith('FN') || n.v.length < 3) throw err('SYNTAX ERROR');
          const params = []; if (isO('(')) { p++; if (!isO(')')) { do { const q = next(); if (!q || q.t !== 'i') throw err('SYNTAX ERROR'); params.push(q.v); } while (isO(',') && ++p); } expectO(')'); }
          expectO('='); const st = p; let d = 0; while (p < T.length && !(d === 0 && T[p].t === 'o' && T[p].v === ':')) { if (T[p].t === 'o' && T[p].v === '(') d++; else if (T[p].t === 'o' && T[p].v === ')') d--; p++; }
          if (p === st) throw err('SYNTAX ERROR'); fns.set(n.v, { params, toks: T.slice(st, p) }); return;
        }
        // ---- graphics
        case 'SCREEN': { const a = argl(); if (a.length !== 2 || !(a[0] >= 1 && a[1] >= 1)) throw err('ILLEGAL FUNCTION CALL'); gx().resize(a[0], a[1]); screenSet = true; return; }
        case 'COLOR': { const a = argl(); if (a.length !== 1) throw err('SYNTAX ERROR'); fg = Math.max(0, a[0]); return; }
        case 'GCLS': { const g = gx(); g.clear(endOfStmt() ? 0 : num(or())); return; }
        case 'PSET': { const a = argl(); if (a.length < 2 || a.length > 3) throw err('SYNTAX ERROR'); gx().pset(co(a[0]), co(a[1]), a.length > 2 ? a[2] : fg); return; }
        case 'LINE': {
          if (isK('INPUT')) {
            p++; if (isO('#')) { p++; const ch = chan(Math.floor(num(or()))); expectO(','); const lv = lvalue(); assign(lv, await readLine(ch)); return; }
            let prompt = ''; if (T[p] && T[p].t === 's') { prompt = next().v; if (isO(';') || isO(',')) p++; prompt += ' '; }
            const lv = lvalue(); if (!lv.name.endsWith('$')) throw err('TYPE MISMATCH'); const line = await io.input(prompt); if (stopped) throw new BasicError('STOPPED', prog[li].n); lv.set(line); return;
          }
          const a = argl(); if (a.length < 4 || a.length > 5) throw err('SYNTAX ERROR'); gx().line(co(a[0]), co(a[1]), co(a[2]), co(a[3]), a.length > 4 ? a[4] : fg); return;
        }
        case 'RECT': { const a = argl(); if (a.length < 4 || a.length > 6) throw err('SYNTAX ERROR'); gx().rect(co(a[0]), co(a[1]), co(a[2]), co(a[3]), a.length > 4 ? a[4] : fg, a[5]); return; }
        case 'CIRCLE': { const a = argl(); if (a.length < 3 || a.length > 5) throw err('SYNTAX ERROR'); gx().circle(co(a[0]), co(a[1]), co(a[2]), a.length > 3 ? a[3] : fg, a[4]); return; }
        case 'PAINT': { const a = argl(); if (a.length < 2 || a.length > 3) throw err('SYNTAX ERROR'); gx().paint(co(a[0]), co(a[1]), a.length > 2 ? a[2] : fg); return; }
        case 'LOADIMG': {
          const nm = or(); if (typeof nm !== 'string') throw err('TYPE MISMATCH'); const a = []; while (isO(',')) { p++; a.push(num(or())); }
          if (a.length === 1 || a.length === 3 || a.length > 4) throw err('SYNTAX ERROR');
          const path = safePath(nm); if (!path) throw err('BAD FILE NAME'); if (!io.fs || !io.img) throw err('NO FILE ACCESS HERE');
          const bytes = await guard(() => io.fs.readBytes(path)), im = await guard(() => io.img.decode(bytes)); imgW = im.w; imgH = im.h; const g = gx();
          if (!a.length) { if (!screenSet) { const sc = Math.min(1, 1024 / im.w, 768 / im.h); g.resize(Math.round(im.w * sc), Math.round(im.h * sc)); screenSet = true; } g.blit(im, 0, 0, g.w, g.h); }
          else g.blit(im, co(a[0]), co(a[1]), a[2], a[3]);
          return;
        }
        case 'SAVEIMG': {
          let nm = or(); if (typeof nm !== 'string') throw err('TYPE MISMATCH'); if (!/\.png$/i.test(nm)) nm += '.png'; const path = safePath(nm); if (!path) throw err('BAD FILE NAME');
          if (!io.fs || !io.img) throw err('NO FILE ACCESS HERE'); const png = await guard(() => io.img.encode(gx())); if (png.length > LIM.file) throw err('FILE TOO LARGE');
          await guard(() => io.fs.writeBytes(path, png, 'image/png')); return;
        }
        // ---- sound
        case 'BEEP': await tone(880, 150, 40); return;
        case 'SOUND': { const a = argl(); if (a.length < 2 || a.length > 3) throw err('SYNTAX ERROR'); await tone(a[0], a[1], a.length > 2 ? a[2] : 40); return; }
        case 'PLAY': {
          const s = or(); if (typeof s !== 'string') throw err('TYPE MISMATCH'); let notes; try { notes = parsePlay(s); } catch (e) { throw err(e.message); }
          if (!io.snd) return;
          for (const n of notes) { if (!n.f) await io.snd.rest(n.ms); else { await tone(n.f, n.ms * 0.875, 40); await io.snd.rest(n.ms * 0.125); } if (stopped) throw new BasicError('BREAK', prog[li].n); }
          return;
        }
        // ---- files and serial (a program can only use the vault it came from, and never the System folder)
        case 'OPEN': {
          const nm = or(); if (typeof nm !== 'string') throw err('TYPE MISMATCH');
          let mode = null; if (isK('FOR')) { p++; const k = next(); if (!k || k.t !== 'k' || !['INPUT', 'OUTPUT', 'APPEND'].includes(k.v)) throw err('SYNTAX ERROR'); mode = k.v; }
          if (!isK('AS')) throw err('SYNTAX ERROR'); p++; if (isO('#')) p++; const n = Math.floor(num(or()));
          if (chans.has(n)) throw err('FILE ALREADY OPEN'); if (chans.size >= LIM.files) throw err('TOO MANY FILES');
          const sm = /^serial:(\d{3,7})(?::(cr|lf|crlf|hex))?$/i.exec(nm);
          if (sm) { if (!io.serial) throw err('NO SERIAL SUPPORT HERE'); const mode = (sm[2] || 'crlf').toLowerCase(), hex = mode === 'hex', eol = { cr: '\r', lf: '\n', crlf: '\r\n', hex: '' }[mode]; const port = await guard(() => io.serial.open(+sm[1], hex)); chans.set(n, { kind: 'serial', port, eol, hex }); return; }
          if (!mode) throw err('SYNTAX ERROR'); const path = safePath(nm); if (!path) throw err('BAD FILE NAME'); if (!io.fs) throw err('NO FILE ACCESS HERE');
          if (mode === 'INPUT') { const txt = await guard(() => io.fs.read(path)), lines = txt.split(/\r?\n/); if (lines.length && lines[lines.length - 1] === '') lines.pop(); chans.set(n, { kind: 'in', lines, pos: 0, path }); }
          else { let buf = ''; if (mode === 'APPEND' && io.fs.exists(path)) buf = await guard(() => io.fs.read(path)); chans.set(n, { kind: 'out', buf, path, dirty: true }); }
          return;
        }
        case 'CLOSE': { if (endOfStmt()) { await closeAll(); return; } do { if (isO('#')) p++; await closeChan(Math.floor(num(or()))); } while (isO(',') && ++p); return; }
        case 'KILL': { const nm = or(); const path = typeof nm === 'string' ? safePath(nm) : null; if (!path) throw err('BAD FILE NAME'); if (!io.fs) throw err('NO FILE ACCESS HERE'); if (!io.fs.exists(path)) throw err('FILE NOT FOUND'); await guard(() => io.fs.del(path)); return; }
        case 'FILES': {
          if (!io.fs) throw err('NO FILE ACCESS HERE'); const pre = endOfStmt() ? '' : String(or()).toLowerCase(); let n = 0;
          for (const f of io.fs.list()) { if (!safePath(f.name) || !f.name.toLowerCase().startsWith(pre)) continue; if (n++ >= 200) { io.print('…\n'); break; } io.print(f.name + '  ' + f.size + '\n'); }
          if (!n) io.print('(no files)\n'); return;
        }
        case 'RUN': case 'CHAIN': {
          const nm = or(); const path = typeof nm === 'string' ? safePath(nm) : null; if (!path) throw err('BAD FILE NAME'); if (!io.fs) throw err('NO FILE ACCESS HERE');
          const src = await guard(() => io.fs.read(path)); throw { restart: true, source: src, keep: t.v === 'CHAIN' };
        }
      }
      throw err('SYNTAX ERROR');
    }
    const fmtNum = n => Number.isInteger(n) ? String(n) : String(+n.toPrecision(9));
    const JUMPED = { jumped: true }, ENDED = { ended: true };
    let resume = null;

    async function runProgram(source, keep) {
      prog = []; lineIdx = new Map(); labels.clear(); labelMode = false; data = []; dp = 0;
      if (!keep) { vars.clear(); arrs.clear(); fns.clear(); }
      vars.set('PI', Math.PI); stack.length = 0; loops.length = 0; resume = null;
      const rows = source.split('\n').map((t, i) => ({ t: t.replace(/\r$/, ''), i })).filter(x => x.t.trim());
      const numbered = rows.filter(x => /^\s*\d+/.test(x.t)).length;
      if (numbered && numbered !== rows.length) { const bad = rows.find(x => !/^\s*\d+/.test(x.t)); throw new BasicError('LINE WITHOUT NUMBER: ' + bad.t.trim().slice(0, 30), 0); }
      labelMode = rows.length > 0 && numbered === 0;
      const byN = new Map();
      for (const x of rows) {
        let n, body;
        if (labelMode) { n = x.i + 1; body = x.t; const m = /^\s*([A-Za-z_][A-Za-z0-9_]*):(?!=)\s*(.*)$/.exec(body); if (m && !KW.has(m[1].toUpperCase())) { labels.set(m[1].toUpperCase(), n); body = m[2]; } }
        else { const m = /^\s*(\d+)\s?(.*)$/.exec(x.t); n = parseInt(m[1], 10); body = m[2]; }
        byN.set(n, { n, tokens: tokenize(body, n) });
      }
      prog = [...byN.values()].sort((a, b) => a.n - b.n); prog.forEach((l, i) => lineIdx.set(l.n, i));
      for (const l of prog) { const t = l.tokens; for (let i = 0; i < t.length; i++) if (t[i].t === 'k' && t[i].v === 'DATA') { for (let j = i + 1; j < t.length; j++) { const x = t[j]; if (x.t === 'n') data.push(x.v); else if (x.t === 's') data.push(x.v); else if (x.t === 'o' && x.v === '-' && t[j + 1] && t[j + 1].t === 'n') { data.push(-t[++j].v); } else if (x.t === 'i') data.push(x.v); } break; } }
      // DEF FN lines are registered before the program starts, so a function can be defined anywhere
      for (let i = 0; i < prog.length; i++) { const t = prog[i].tokens; if (t[0] && t[0].t === 'k' && t[0].v === 'DEF') { li = i; T = t; p = 0; await exec(); } }
      li = 0;
      while (li < prog.length) {
        if (stopped) throw new BasicError('BREAK', prog[li].n);
        T = prog[li].tokens; p = p0();
        try {
          while (p < T.length) {
            if (T[p].t === 'o' && T[p].v === ':') { p++; continue; }
            const rv = await exec(); if (++steps % 4000 === 0) { await new Promise(r => setTimeout(r, 0)); if (stopped) throw new BasicError('BREAK', prog[li].n); }
            if (rv !== 'then' && T[p] && !(T[p].t === 'o' && T[p].v === ':') && !isK('ELSE')) throw err('SYNTAX ERROR');
            if (isK('ELSE')) p = T.length;
          }
          li++; resume = null;
        } catch (e) { if (e === JUMPED) { resume = { li, p }; if (++steps % 4000 === 0) await new Promise(r => setTimeout(r, 0)); continue; } if (e === ENDED) return null; if (e && e.restart) return e; throw e; }
      }
      return null;
      function p0() { if (resume) { const r = resume; resume = null; return r.p; } return 0; }
    }

    return {
      stop() { stopped = true; io.cancelInput && io.cancelInput(); if (io.snd && io.snd.stop) io.snd.stop(); for (const c of chans.values()) if (c.kind === 'serial' && c.port.abort) c.port.abort(); },
      async run(source) {
        stopped = false; steps = 0; fg = 15; screenSet = false; imgW = imgH = 0; let src = source, keep = false, n = 0;
        try {
          for (;;) {
            const r = await runProgram(src, keep);
            if (!r) return;
            if (++n > 50) throw new BasicError('TOO MANY RUN/CHAIN', 0);
            src = r.source; keep = r.keep;
          }
        } finally { await closeAll(); }
      },
    };
  }

  // ---------------------------------------------------------------- host: sound, serial, images, files
  function makeSnd() {
    let ctx = null, cur = null, wake = null;
    const get = () => { if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); } if (ctx.state === 'suspended') ctx.resume(); return ctx; };
    const wait = ms => new Promise(r => { const t = setTimeout(() => { wake = null; r(); }, ms); wake = () => { clearTimeout(t); wake = null; r(); }; });
    return {
      tone(f, ms, vol) {
        const c = get(); if (!c) return wait(ms);
        const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = Math.max(0, Math.min(100, vol)) / 100 * 0.25; o.connect(g); g.connect(c.destination);
        const t0 = c.currentTime; o.start(t0); o.stop(t0 + ms / 1000); cur = o; return wait(ms);
      },
      rest: wait,
      stop() { if (cur) { try { cur.stop(); } catch (e) { /* already stopped */ } cur = null; } if (wake) wake(); },
      close() { this.stop(); if (ctx) { ctx.close().catch(() => {}); ctx = null; } },
    };
  }

  async function openSerialPort(baud, hex) {
    if (!('serial' in navigator)) throw new Error('Web Serial is not available (use Chrome or Edge on desktop)');
    let port;
    try { port = await navigator.serial.requestPort(); }
    catch (e) {
      if (e && e.name === 'SecurityError') {
        if (!(await K.ui.confirm(`This program wants to use a serial port at ${baud} baud. Choose a port?`, { title: 'Serial port', ok: 'Choose port' }))) throw new Error('Serial cancelled');
        port = await navigator.serial.requestPort();
      } else throw new Error('Serial cancelled');
    }
    await port.open({ baudRate: baud });
    let buf = '', wake = null, closed = false;
    const reader = port.readable.getReader(), writer = port.writable.getWriter(), td = new TextDecoder(), te = new TextEncoder();
    (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += hex ? Array.from(value, b => (b < 16 ? '0' : '') + b.toString(16).toUpperCase()).join(' ') + ' ' : td.decode(value, { stream: true }); if (buf.length > 1e6) buf = buf.slice(-5e5); if (wake) wake(); } } catch (e) { /* closed */ } if (wake) wake(); })();
    const waitData = ms => new Promise(r => { const t = setTimeout(() => { wake = null; r(); }, ms); wake = () => { clearTimeout(t); wake = null; r(); }; });
    return {
      write: s => writer.write(te.encode(s)),
      writeBytes: b => writer.write(b),
      pending: () => buf.length,
      take: () => { const s = buf; buf = ''; return hex ? s.trim() : s; },
      async readLine(ms) {
        const end = Date.now() + ms;
        if (hex) { // bytes arrive in bursts: wait for the first, then until the line has been quiet for 150 ms
          while (!buf && !closed && Date.now() < end) await waitData(end - Date.now());
          for (let n = -1; buf.length !== n && !closed;) { n = buf.length; await waitData(150); }
          const r = buf.trim(); buf = ''; return r;
        }
        for (;;) {
          const i = buf.indexOf('\n');
          if (i >= 0) { const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); return line; }
          if (closed || Date.now() >= end) { const r = buf.replace(/\r$/, ''); buf = ''; return r; }
          await waitData(end - Date.now());
        }
      },
      abort() { if (wake) wake(); },
      close() { if (closed) return; closed = true; if (wake) wake(); reader.cancel().catch(() => {}); try { writer.releaseLock(); } catch (e) { /* ignore */ } port.close().catch(() => {}); },
    };
  }

  const imgHost = {
    async decode(bytes) {
      const bm = await createImageBitmap(new Blob([bytes]));
      if (bm.width * bm.height > 16e6) { bm.close(); throw new Error('IMAGE TOO LARGE'); }
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0); const d = x.getImageData(0, 0, c.width, c.height); bm.close();
      return { w: c.width, h: c.height, rgba: d.data };
    },
    encode(g) {
      const c = document.createElement('canvas'); c.width = g.w; c.height = g.h;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(g.buf.buffer.slice(0)), g.w, g.h), 0, 0);
      return new Promise((res, rej) => c.toBlob(async b => b ? res(new Uint8Array(await b.arrayBuffer())) : rej(new Error('ENCODE FAILED')), 'image/png'));
    },
  };

  const EXAMPLES = __EXAMPLES__;   // built-in example programs, name -> source text (filled in by build.mjs)
  const HELP = `Statements: PRINT (or ?) LET IF..THEN..ELSE GOTO GOSUB RETURN ON..GOTO/GOSUB FOR..TO..STEP / NEXT WHILE..WEND DO..LOOP [WHILE|UNTIL] EXIT DO|WHILE
 INPUT LINE INPUT DIM READ DATA RESTORE REM (or ') CLS RANDOMIZE SLEEP SWAP DEF FN END
 PRINT USING "##,###.##"; list   (# digits, . decimals, , thousands, + sign, ! first letter, & text)

Operators: + - * / ^ MOD  = <> < > <= >=  AND OR XOR NOT   (true = -1)   &H1F hex numbers
Numbers: ABS ATN COS EXP FIX INT LOG RND SGN SIN SQR TAN PI TIMER
Text: LEN LEFT$ RIGHT$ MID$ STR$ VAL CHR$ ASC UCASE$ LCASE$ TRIM$ REPLACE$ INSTR SPACE$ STRING$ HEX$ DATE$ TIME$ (UTC)
Keys: INKEY$ (UP DOWN LEFT RIGHT ENTER BACKSPACE TAB, or one character)
Radio: LOC$(lat, lon)  → Maidenhead locator

Graphics: SCREEN w,h  COLOR c  GCLS  PSET x,y[,c]  LINE x1,y1,x2,y2[,c]  RECT x,y,w,h[,c[,fill]]  CIRCLE x,y,r[,c[,fill]]  PAINT x,y[,c]
 GETPIXEL(x,y)  RGB(r,g,b)  RED() GREEN() BLUE()  SCRW SCRH  MOUSEX MOUSEY MOUSEB
 Colours 0-15 are the standard palette; RGB() makes any colour. Canvas up to 1024 x 768.
Images: LOADIMG "name" [,x,y[,w,h]]  SAVEIMG "name"  IMGW IMGH
Sound: BEEP  SOUND hz,ms[,volume]  PLAY "T120 O4 L8 CDEFGAB>C"   (T tempo, O octave, L length, P rest, # + - sharp/flat, < > octave)

Files (the vault this program came from; the System folder is never reachable):
 OPEN "name" FOR INPUT|OUTPUT|APPEND AS #1   PRINT #1, ...   INPUT #1, a$   LINE INPUT #1, a$   EOF(1)   CLOSE [#1]
 EXISTS("name")  KILL "name"  FILES ["prefix"]  RUN "name"  CHAIN "name" (CHAIN keeps variables)
Serial: OPEN "serial:115200" AS #2  (optionally serial:9600:cr  or :lf  or :crlf; :hex sends and receives raw bytes as hex text, e.g. PRINT #2,"FE FE 94 E0 03 FD" and RECV$(2) gives "FE FE E0 94 03 ... FD")   PRINT #2, "AT"   INPUT #2, a$   RECV$(2)   EOF(2)   CLOSE #2
 PRINT # ends each line with CR+LF (or the chosen ending); end the PRINT with ; to send no ending. Needs Chrome or Edge.

Lines need numbers, or leave every line unnumbered and use labels (name:) with GOTO name / GOSUB name.
Variables ending in $ are text. Arrays default to 0–10; use DIM for more. PRINT: ; joins, , tabs, TAB(n), SPC(n).
Programs run in a sandbox: they can compute, print, draw, make sound, and use only their own vault's files and a serial port you pick.`;

  function makeBasic(args, runOnly) {
    const V = K.vaultFor(args);
    const win = K.openWindow({ title: runOnly ? 'BASIC Runner' : 'BASIC', icon: runOnly ? 'play' : 'code', appId: runOnly ? 'run' : 'basic', w: runOnly ? 640 : 800, h: runOnly ? 500 : 580, minW: 380 });
    let name = null, running = null, pending = null, raf = 0, auto = false;
    const ed = h('textarea', { class: 'ed mono', spellcheck: false, style: { flex: '1 1 45%' } }); ed.value = runOnly ? '' : SAMPLE;
    const cv = h('canvas', { class: 'basiccv', width: 320, height: 200 }), ctx = cv.getContext('2d');
    const out = h('div', { class: 'term basicout', tabindex: 0 }); const text = h('pre', { class: 'basictxt' }); const inp = h('input', { class: 'inp mono', placeholder: 'type here, Enter to send', style: { display: 'none' } });
    out.append(cv, text);
    // graphics
    const gfx = new Gfx(320, 200);
    const flush = () => { raf = 0; if (!gfx.d) return; gfx.d = false; ctx.putImageData(new ImageData(new Uint8ClampedArray(gfx.buf.buffer), gfx.w, gfx.h), 0, 0); };
    gfx.onDirty = () => { if (!raf) raf = requestAnimationFrame(flush); };
    gfx.onSize = (w, hh) => { cv.width = w; cv.height = hh; const z = Math.max(1, Math.min(4, Math.floor(Math.max(200, out.clientWidth - 24) / w))); cv.style.width = (w * z) + 'px'; cv.style.height = (hh * z) + 'px'; };
    gfx.show = () => { cv.style.display = 'block'; };
    const mouse = { x: 0, y: 0, b: 0 };
    const mpos = e => { const r = cv.getBoundingClientRect(); mouse.x = Math.floor((e.clientX - r.left) * gfx.w / r.width); mouse.y = Math.floor((e.clientY - r.top) * gfx.h / r.height); };
    cv.addEventListener('pointermove', mpos); cv.addEventListener('pointerdown', e => { mpos(e); mouse.b = e.buttons; out.focus(); }); cv.addEventListener('pointerup', e => { mpos(e); mouse.b = e.buttons; });
    // keyboard
    const keys = []; const KEYN = { Enter: 'ENTER', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Backspace: 'BACKSPACE', Tab: 'TAB' };
    out.addEventListener('keydown', e => { if (!running || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Escape') return; const k = e.key.length === 1 ? e.key : KEYN[e.key]; if (k) { if (keys.length < 64) keys.push(k); e.preventDefault(); } });
    // sound, serial, files
    const snd = makeSnd(); const ports = new Set();
    const fs = {
      async need() { if (!(await V.ensure())) throw new Error('VAULT LOCKED'); },
      async readBytes(p) { await fs.need(); if (!V.has(p)) throw new Error('FILE NOT FOUND: ' + p); return (await V.get(p)).bytes; },
      async read(p) { return K.unutf8(await fs.readBytes(p)); },
      async write(p, t) { await fs.need(); await V.put(p, K.utf8(t), K.mimeFor(p) === 'application/octet-stream' ? 'text/plain' : K.mimeFor(p)); },
      async writeBytes(p, b, m) { await fs.need(); await V.put(p, b, m); },
      exists: p => V.state === 'open' && V.has(p),
      async del(p) { await fs.need(); await V.del(p); },
      list: () => V.state === 'open' ? V.list().map(f => ({ name: f.name, size: f.size })) : [],
    };
    let col = 0;
    const io = {
      print(s) { text.textContent += s; if (text.textContent.length > 200000) text.textContent = text.textContent.slice(-150000); const i = s.lastIndexOf('\n'); col = i < 0 ? col + s.length : s.length - i - 1; out.scrollTop = out.scrollHeight; },
      col: () => col, clear() { text.textContent = ''; col = 0; },
      input(prompt) { io.print(prompt); inp.style.display = ''; inp.value = ''; inp.focus(); return new Promise(res => { pending = res; }); },
      cancelInput() { if (pending) { const r = pending; pending = null; inp.style.display = 'none'; r(''); } },
      gfx, snd, fs, img: imgHost, inkey: () => keys.shift() || '', mouse: () => mouse,
      serial: { async open(baud, hex) { const p = await openSerialPort(baud, hex); ports.add(p); const c = p.close; p.close = () => { ports.delete(p); c(); }; return p; } },
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && pending) { const r = pending, v = inp.value; pending = null; inp.style.display = 'none'; io.print(v + '\n'); r(v); out.focus(); } });
    async function run() {
      if (running) return; io.clear(); cv.style.display = 'none'; gfx.resize(320, 200); gfx.clear(0); keys.length = 0; const it = Interp(io); running = it; setBtns(); out.focus();
      try { await it.run(ed.value); io.print('\n[Done]\n'); } catch (e) { io.print(`\n?${e.message}${e.line ? ' IN ' + e.line : ''}\n`); if (!(e instanceof BasicError)) console.error(e); }
      snd.stop(); ports.forEach(p => p.close()); running = null; setBtns(); inp.style.display = 'none'; pending = null;
    }
    const runB = h('button', { class: 'btn pri', onclick: run }, K.icon('play', 15), runOnly ? 'Restart' : 'Run'), stopB = h('button', { class: 'btn', onclick: () => running && running.stop() }, K.icon('x', 15), 'Stop');
    const setBtns = () => { runB.disabled = !!running; stopB.disabled = !running; };
    async function save(as) {
      if (!(await V.ensure())) return; let n = name; if (!n || as) { n = await K.ui.prompt('Save program', 'File name', n || 'program.bas'); if (!n) return; if (!K.ext(n)) n += '.bas'; }
      await V.put(n, K.utf8(ed.value), 'text/plain'); name = n; win.setTitle(K.base(n)); win.setDirty(false); K.ui.toast('Saved to vault (remember to Save the vault)', 'ok');
    }
    async function load(n) {
      try { ed.value = K.unutf8((await V.get(n)).bytes); name = n; win.setTitle(K.base(n)); win.setDirty(false); if (runOnly && !running) run(); } catch (e) { K.ui.toast(e.message, 'bad'); }
    }
    async function examplesDlg() {
      const names = Object.keys(EXAMPLES); if (!names.length) return K.ui.toast('No examples in this build', 'warn');
      const sel = h('select', { class: 'inp' }, names.map(n => h('option', { value: n }, n)));
      const ok = await K.ui.modal({ title: 'Examples', width: 420, cancelValue: false, content: h('div', null, h('div', { class: 'mut', style: { marginBottom: '8px' } }, 'Programs that come with SHTF OS. Open puts a copy in the editor. Press Run to play it, or Save as to keep it in your vault.'), sel), buttons: [{ label: 'Cancel', value: false }, { label: 'Open', value: true, primary: true }] });
      if (!ok) return;
      if (win.dirty && !(await K.ui.confirm('Replace the program in the editor?', { ok: 'Replace', danger: true }))) return;
      if (running) running.stop();
      ed.value = EXAMPLES[sel.value]; name = null; win.setTitle(sel.value); win.setDirty(true);
    }
    const b = (label, icon, fn) => h('button', { class: 'btn', onclick: fn }, K.icon(icon, 15), label);
    const tool = runOnly
      ? h('div', { class: 'toolbar' }, runB, stopB, h('span', { class: 'sep' }), b('Edit', 'text', () => name && K.launch('basic', { name, vault: args.vault })), b('Clear text', 'x', () => io.clear()), b('Help', 'system', () => K.ui.alert(HELP, 'BASIC reference')))
      : h('div', { class: 'toolbar' }, runB, stopB, h('span', { class: 'sep' }), b('Open', 'open', async () => { const n = await K.pickVaultFile('Open program', ['bas', 'txt'], V); if (n) load(n); }), b('Examples', 'grid', examplesDlg), b('Save', 'save', () => save(false)), b('Save as', 'save', () => save(true)), b('Clear output', 'x', () => io.clear()),
        b('Renumber', 'rotate', () => { const r = renumber(ed.value); if (r === ed.value) return K.ui.toast('Nothing to renumber', 'warn'); ed.value = r; win.setDirty(true); }), h('span', { class: 'sep' }), b('Help', 'system', () => K.ui.alert(HELP, 'BASIC reference')));
    win.body.append(tool, ...(runOnly ? [] : [ed]), out, inp, h('div', { class: 'statusbar' }, h('span', null, runOnly ? 'Esc stops · the program runs in a sandbox' : 'Numbered lines or labels · Ctrl/Cmd+Enter runs · Esc stops')));
    if (!runOnly) {
      ed.addEventListener('input', () => win.setDirty(true));
      ed.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } else if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(false); } });
    }
    win.body.addEventListener('keydown', e => { if (e.key === 'Escape' && running) running.stop(); });
    win.beforeClose = async () => { if (running) running.stop(); return runOnly || !win.dirty || K.ui.confirm('Discard unsaved changes?', { ok: 'Discard', danger: true }); };
    win.cleanup(() => { if (running) running.stop(); snd.close(); ports.forEach(p => p.close()); if (raf) cancelAnimationFrame(raf); });
    setBtns(); win.setDirty(false);
    win.onArgs = a => { if (a && a.name) load(a.name); };
    if (args.name) load(args.name);
    return win;
  }

  K.registerApp({ id: 'basic', name: 'BASIC', icon: 'code', desc: 'BASIC interpreter and editor', open: a => makeBasic(a || {}, false) });
  K.registerApp({ id: 'run', name: 'BASIC Runner', icon: 'play', desc: 'Run a BASIC program on its own', open: a => makeBasic(a || {}, true) });
  K.basic = { Interp, Gfx, parsePlay, fmtUsing, renumber, safePath, tokenize };
})();
