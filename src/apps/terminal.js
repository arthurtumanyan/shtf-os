// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Terminal: VT100/xterm-subset emulator + backends.
//   local   : built-in recovery shell working on the active vault (no network)
//   ws      : WebSocket, raw bytes or ttyd protocol (gateway / device on your LAN)
//   serial  : Web Serial (Chrome/Edge) for routers, switches, microcontrollers, radios
// SSH is not possible from a browser alone; on the USB image the Host bridge starts a local gateway, otherwise point WebSocket at one (e.g. ttyd running ssh).
(() => {
  const K = SHTF, { h } = K;
  const PAL = ['#000000', '#cd3131', '#0dbc79', '#e5e510', '#2472c8', '#bc3fbc', '#11a8cd', '#e5e5e5', '#666666', '#f14c4c', '#23d18b', '#f5f543', '#3b8eea', '#d670d6', '#29b8db', '#ffffff'];
  const c256 = n => {
    if (n < 16) return n;
    if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})`; }
    n -= 16; const f = x => x ? 55 + x * 40 : 0; return `rgb(${f(Math.floor(n / 36))},${f(Math.floor(n / 6) % 6)},${f(n % 6)})`;
  };
  const colStr = c => c == null ? null : typeof c === 'number' ? `var(--c${c})` : c;

  // =============================================================== emulator
  class Term {
    constructor(cols, rows, onOut, onTitle) {
      this.onOut = onOut; this.onTitle = onTitle; this.dec = new TextDecoder('utf-8', { fatal: false });
      this.maxSb = 3000; this.sb = []; this.reset(cols, rows);
    }
    blank(w = this.cols) { return Array.from({ length: w }, () => ({ c: ' ', s: null })); }
    reset(cols, rows) {
      this.cols = cols; this.rows = rows; this.main = Array.from({ length: rows }, () => this.blank()); this.alt = null; this.scr = this.main;
      this.x = 0; this.y = 0; this.top = 0; this.bot = rows - 1; this.pen = null; this.saved = { x: 0, y: 0 }; this.wrapPending = false;
      this.state = 'g'; this.buf = ''; this.appCursor = false; this.bracketed = false; this.showCursor = true; this.autowrap = true; this.tabs = new Set(); this.title = '';
      this.dirty = true; this.sbOffset = 0;
    }
    resize(cols, rows) {
      cols = Math.max(2, cols); rows = Math.max(2, rows); if (cols === this.cols && rows === this.rows) return;
      const fix = scr => { while (scr.length > rows) { if (scr === this.main && this.y > 0) { this.sb.push(scr.shift()); this.y--; } else scr.pop(); } while (scr.length < rows) scr.push(this.blank(cols)); for (const r of scr) { while (r.length < cols) r.push({ c: ' ', s: null }); r.length = cols; } };
      this.cols = cols; this.rows = rows; fix(this.main); if (this.alt) fix(this.alt);
      this.scr = this.alt || this.main; this.top = 0; this.bot = rows - 1; this.x = Math.min(this.x, cols - 1); this.y = Math.min(this.y, rows - 1); this.dirty = true;
    }
    feed(bytes) { this.write(typeof bytes === 'string' ? bytes : this.dec.decode(bytes, { stream: true })); }
    write(s) {
      for (const ch of s) {
        const code = ch.codePointAt(0);
        switch (this.state) {
          case 'g':
            if (code === 0x1b) this.state = 'e';
            else if (code < 32 || code === 127) this.ctl(code);
            else this.put(ch);
            break;
          case 'e':
            if (ch === '[') { this.state = 'c'; this.buf = ''; }
            else if (ch === ']') { this.state = 'o'; this.buf = ''; }
            else if (ch === '(' || ch === ')' || ch === '*' || ch === '+' || ch === '#' || ch === '%') this.state = 's';
            else { this.esc(ch); this.state = 'g'; }
            break;
          case 's': this.state = 'g'; break;
          case 'c':
            if (code >= 0x40 && code <= 0x7e) { this.csi(this.buf, ch); this.state = 'g'; } else if (code === 0x1b) this.state = 'e'; else this.buf += ch;
            break;
          case 'o':
            if (code === 7) { this.osc(this.buf); this.state = 'g'; } else if (code === 0x1b) this.state = 'oe'; else this.buf += ch;
            break;
          case 'oe': this.osc(this.buf); if (ch === '\\') this.state = 'g'; else if (ch === '[') { this.state = 'c'; this.buf = ''; } else if (ch === ']') { this.state = 'o'; this.buf = ''; } else { this.esc(ch); this.state = 'g'; } break;
        }
      }
      this.dirty = true;
    }
    osc(b) { const i = b.indexOf(';'), n = b.slice(0, i); if (n === '0' || n === '2') { this.title = b.slice(i + 1); this.onTitle && this.onTitle(this.title); } }
    ctl(c) {
      if (c === 10 || c === 11 || c === 12) this.lf();
      else if (c === 13) { this.x = 0; this.wrapPending = false; }
      else if (c === 8) { if (this.x > 0) this.x--; this.wrapPending = false; }
      else if (c === 9) { let n = this.x + 1; while (n < this.cols - 1 && !(this.tabs.has(n) || (!this.tabs.size && n % 8 === 0))) n++; this.x = Math.min(n, this.cols - 1); }
      else if (c === 7) this.onBell && this.onBell();
    }
    esc(ch) {
      if (ch === '7') this.saved = { x: this.x, y: this.y, pen: this.pen }; else if (ch === '8') { this.x = this.saved.x; this.y = this.saved.y; this.pen = this.saved.pen || null; }
      else if (ch === 'D') this.lf(); else if (ch === 'E') { this.x = 0; this.lf(); } else if (ch === 'M') this.ri();
      else if (ch === 'c') this.reset(this.cols, this.rows); else if (ch === 'H') this.tabs.add(this.x);
    }
    lf() { this.wrapPending = false; if (this.y === this.bot) this.scrollUp(1); else if (this.y < this.rows - 1) this.y++; }
    ri() { if (this.y === this.top) this.scrollDown(1); else if (this.y > 0) this.y--; }
    scrollUp(n) {
      for (let i = 0; i < n; i++) {
        const r = this.scr.splice(this.top, 1)[0]; if (this.scr === this.main && this.top === 0) { this.sb.push(r); if (this.sb.length > this.maxSb) this.sb.shift(); }
        this.scr.splice(this.bot, 0, this.blank());
      }
    }
    scrollDown(n) { for (let i = 0; i < n; i++) { this.scr.splice(this.bot, 1); this.scr.splice(this.top, 0, this.blank()); } }
    put(ch) {
      if (this.wrapPending && this.autowrap) { this.x = 0; this.lf(); }
      this.wrapPending = false;
      this.scr[this.y][this.x] = { c: ch, s: this.pen };
      if (this.x < this.cols - 1) this.x++; else this.wrapPending = true;
    }
    csi(b, f) {
      let priv = ''; if (/^[?>!=]/.test(b)) { priv = b[0]; b = b.slice(1); }
      const a = b.split(/[;:]/).map(v => v === '' ? 0 : parseInt(v, 10) || 0); const p = (i, d) => (a[i] || d);
      const clampX = () => { this.x = Math.max(0, Math.min(this.cols - 1, this.x)); }; this.wrapPending = false;
      const eraseRow = (y, x0, x1) => { for (let x = x0; x <= x1; x++) this.scr[y][x] = { c: ' ', s: null }; };
      switch (f) {
        case 'A': this.y = Math.max(this.top, this.y - p(0, 1)); break;
        case 'B': this.y = Math.min(this.bot, this.y + p(0, 1)); break;
        case 'C': this.x += p(0, 1); clampX(); break; case 'D': this.x -= p(0, 1); clampX(); break;
        case 'E': this.y = Math.min(this.bot, this.y + p(0, 1)); this.x = 0; break; case 'F': this.y = Math.max(this.top, this.y - p(0, 1)); this.x = 0; break;
        case 'G': this.x = p(0, 1) - 1; clampX(); break;
        case 'H': case 'f': this.y = Math.max(0, Math.min(this.rows - 1, p(0, 1) - 1)); this.x = p(1, 1) - 1; clampX(); break;
        case 'd': this.y = Math.max(0, Math.min(this.rows - 1, p(0, 1) - 1)); break;
        case 'J': { const m = a[0] || 0; if (m === 0) { eraseRow(this.y, this.x, this.cols - 1); for (let y = this.y + 1; y < this.rows; y++) eraseRow(y, 0, this.cols - 1); } else if (m === 1) { for (let y = 0; y < this.y; y++) eraseRow(y, 0, this.cols - 1); eraseRow(this.y, 0, this.x); } else if (m === 2) for (let y = 0; y < this.rows; y++) eraseRow(y, 0, this.cols - 1); else if (m === 3) this.sb.length = 0; break; }
        case 'K': { const m = a[0] || 0; if (m === 0) eraseRow(this.y, this.x, this.cols - 1); else if (m === 1) eraseRow(this.y, 0, this.x); else eraseRow(this.y, 0, this.cols - 1); break; }
        case 'L': { const n = Math.min(p(0, 1), this.bot - this.y + 1); if (this.y >= this.top && this.y <= this.bot) for (let i = 0; i < n; i++) { this.scr.splice(this.bot, 1); this.scr.splice(this.y, 0, this.blank()); } break; }
        case 'M': { const n = Math.min(p(0, 1), this.bot - this.y + 1); if (this.y >= this.top && this.y <= this.bot) for (let i = 0; i < n; i++) { this.scr.splice(this.y, 1); this.scr.splice(this.bot, 0, this.blank()); } break; }
        case 'P': { const r = this.scr[this.y], n = Math.min(p(0, 1), this.cols - this.x); r.splice(this.x, n); for (let i = 0; i < n; i++) r.push({ c: ' ', s: null }); break; }
        case '@': { const r = this.scr[this.y], n = Math.min(p(0, 1), this.cols - this.x); for (let i = 0; i < n; i++) r.splice(this.x, 0, { c: ' ', s: null }); r.length = this.cols; break; }
        case 'X': eraseRow(this.y, this.x, Math.min(this.cols - 1, this.x + p(0, 1) - 1)); break;
        case 'S': this.scrollUp(p(0, 1)); break; case 'T': this.scrollDown(p(0, 1)); break;
        case 'r': this.top = Math.max(0, p(0, 1) - 1); this.bot = Math.min(this.rows - 1, (a[1] || this.rows) - 1); if (this.top >= this.bot) { this.top = 0; this.bot = this.rows - 1; } this.x = 0; this.y = 0; break;
        case 's': if (!priv) this.saved = { x: this.x, y: this.y, pen: this.pen }; break;
        case 'u': if (!priv) { this.x = this.saved.x; this.y = this.saved.y; } break;
        case 'm': this.sgr(a); break;
        case 'n': if (a[0] === 5) this.onOut('\x1b[0n'); else if (a[0] === 6) this.onOut(`\x1b[${this.y + 1};${this.x + 1}R`); break;
        case 'c': if (!priv) this.onOut('\x1b[?1;2c'); break;
        case 'h': case 'l': { const on = f === 'h'; if (priv === '?') for (const m of a) this.mode(m, on); break; }
      }
    }
    mode(m, on) {
      if (m === 1) this.appCursor = on; else if (m === 7) this.autowrap = on; else if (m === 25) this.showCursor = on; else if (m === 2004) this.bracketed = on;
      else if (m === 1049 || m === 1047 || m === 47) {
        if (on && !this.alt) { this.saved = { x: this.x, y: this.y, pen: this.pen }; this.alt = Array.from({ length: this.rows }, () => this.blank()); this.scr = this.alt; this.x = this.y = 0; }
        else if (!on && this.alt) { this.alt = null; this.scr = this.main; this.x = this.saved.x; this.y = this.saved.y; }
        this.top = 0; this.bot = this.rows - 1;
      }
    }
    sgr(a) {
      if (!a.length) a = [0]; let s = Object.assign({ fg: null, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0, st: 0 }, this.pen || {});
      for (let i = 0; i < a.length; i++) {
        const n = a[i];
        if (n === 0) s = { fg: null, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0, st: 0 };
        else if (n === 1) s.b = 1; else if (n === 2) s.d = 1; else if (n === 3) s.i = 1; else if (n === 4) s.u = 1; else if (n === 7) s.r = 1; else if (n === 9) s.st = 1;
        else if (n === 22) { s.b = 0; s.d = 0; } else if (n === 23) s.i = 0; else if (n === 24) s.u = 0; else if (n === 27) s.r = 0; else if (n === 29) s.st = 0;
        else if (n >= 30 && n <= 37) s.fg = n - 30; else if (n === 39) s.fg = null; else if (n >= 90 && n <= 97) s.fg = n - 90 + 8;
        else if (n >= 40 && n <= 47) s.bg = n - 40; else if (n === 49) s.bg = null; else if (n >= 100 && n <= 107) s.bg = n - 100 + 8;
        else if ((n === 38 || n === 48) && a[i + 1] === 5) { s[n === 38 ? 'fg' : 'bg'] = c256(a[i + 2] || 0); i += 2; }
        else if ((n === 38 || n === 48) && a[i + 1] === 2) { s[n === 38 ? 'fg' : 'bg'] = `rgb(${a[i + 2] || 0},${a[i + 3] || 0},${a[i + 4] || 0})`; i += 4; }
      }
      this.pen = (s.fg == null && s.bg == null && !s.b && !s.d && !s.i && !s.u && !s.r && !s.st) ? null : s;
    }
  }

  // =============================================================== local recovery shell
  class LocalShell {
    constructor(V, out, opts) {
      this.V = V; this.out = s => out(s.replace(/\n/g, '\r\n')); this.line = ''; this.pos = 0; this.hist = []; this.hi = -1; this.opts = opts; this.esc = '';
      this.out(`\x1b[1;32mSHTF recovery shell\x1b[0m  ${K.version || ''}\nType \x1b[1mhelp\x1b[0m for commands. Files are the active vault's (${K.mount.label(K.mount.active())}).\n`);
      this.prompt();
    }
    prompt() { const v = K.mount.active(); this.out(`\x1b[36m${K.mount.label(v)}\x1b[0m${v.state === 'open' ? '' : ' (locked)'} \x1b[1;32m$\x1b[0m `); }
    resize() {}
    redraw() { this.out('\r\x1b[K'); this.prompt(); this.out(this.line); if (this.pos < this.line.length) this.out(`\x1b[${this.line.length - this.pos}D`); }
    input(d) {
      for (const ch of d) {
        if (this.esc) {
          this.esc += ch;
          if (/^\x1b\[[0-9;]*[A-Za-z~]$/.test(this.esc) || /^\x1bO[A-Z]$/.test(this.esc)) { this.key(this.esc); this.esc = ''; } else if (this.esc.length > 8) this.esc = '';
          continue;
        }
        if (ch === '\x1b') { this.esc = ch; continue; }
        if (ch === '\r' || ch === '\n') { this.out('\n'); const l = this.line.trim(); this.line = ''; this.pos = 0; this.hi = -1; if (l) { this.hist.push(l); this.run(l).catch(e => this.out(`\x1b[31m${e.message}\x1b[0m\n`)).finally(() => this.prompt()); } else this.prompt(); }
        else if (ch === '\x7f' || ch === '\b') { if (this.pos > 0) { this.line = this.line.slice(0, this.pos - 1) + this.line.slice(this.pos); this.pos--; this.redraw(); } }
        else if (ch === '\x03') { this.line = ''; this.pos = 0; this.out('^C\n'); this.prompt(); }
        else if (ch === '\x15') { this.line = this.line.slice(this.pos); this.pos = 0; this.redraw(); }
        else if (ch === '\x0b') { this.line = this.line.slice(0, this.pos); this.redraw(); }
        else if (ch === '\x01') { this.pos = 0; this.redraw(); } else if (ch === '\x05') { this.pos = this.line.length; this.redraw(); }
        else if (ch === '\x0c') { this.out('\x1b[2J\x1b[H'); this.redraw(); }
        else if (ch === '\t') this.complete();
        else if (ch >= ' ') { this.line = this.line.slice(0, this.pos) + ch + this.line.slice(this.pos); this.pos++; this.redraw(); }
      }
    }
    key(k) {
      if (k === '\x1b[A' || k === '\x1bOA') { if (this.hist.length) { this.hi = this.hi < 0 ? this.hist.length - 1 : Math.max(0, this.hi - 1); this.line = this.hist[this.hi]; this.pos = this.line.length; this.redraw(); } }
      else if (k === '\x1b[B' || k === '\x1bOB') { if (this.hi >= 0) { this.hi++; this.line = this.hi >= this.hist.length ? '' : this.hist[this.hi]; if (this.hi >= this.hist.length) this.hi = -1; this.pos = this.line.length; this.redraw(); } }
      else if (k === '\x1b[D' || k === '\x1bOD') { if (this.pos > 0) { this.pos--; this.redraw(); } } else if (k === '\x1b[C' || k === '\x1bOC') { if (this.pos < this.line.length) { this.pos++; this.redraw(); } }
      else if (k === '\x1b[H' || k === '\x1b[1~') { this.pos = 0; this.redraw(); } else if (k === '\x1b[F' || k === '\x1b[4~') { this.pos = this.line.length; this.redraw(); }
      else if (k === '\x1b[3~') { this.line = this.line.slice(0, this.pos) + this.line.slice(this.pos + 1); this.redraw(); }
    }
    complete() {
      const parts = this.line.slice(0, this.pos).split(' '), w = parts[parts.length - 1]; const v = this.V;
      const cands = parts.length === 1 ? Object.keys(this.cmds()).filter(c => c.startsWith(w)) : (v.state === 'open' ? v.list().map(f => f.name).filter(n => n.startsWith(w)) : []);
      if (!cands.length) return;
      let pre = cands[0]; for (const c of cands) while (!c.startsWith(pre)) pre = pre.slice(0, -1);
      if (pre.length > w.length) { this.line = this.line.slice(0, this.pos - w.length) + pre + this.line.slice(this.pos); this.pos += pre.length - w.length; this.redraw(); }
      else if (cands.length > 1) { this.out('\n' + cands.join('  ') + '\n'); this.redraw(); }
    }
    args(l) { const r = []; const re = /"([^"]*)"|'([^']*)'|(\S+)/g; let m; while ((m = re.exec(l))) r.push(m[1] ?? m[2] ?? m[3]); return r; }
    need() { if (this.V.state !== 'open') throw new Error('Vault is locked — use "unlock" or the dock.'); }
    async get(n) { this.need(); if (!this.V.has(n)) throw new Error(`${n}: no such file`); return (await this.V.get(n)).bytes; }
    async xfer(a, move) {
      this.need(); const F = K.lib.fops; let rec = move, force = false; const p = [];
      for (const x of a) { if (x === '-r' || x === '-R') rec = true; else if (x === '-f') force = true; else if (x === '-rf' || x === '-fr') { rec = force = true; } else p.push(x); }
      if (p.length < 2) throw new Error('usage: ' + (move ? 'mv' : 'cp [-r] [-f]') + ' SOURCE… DEST');
      const dest = p.pop(), plan = F.plan(this.V, p, dest, rec);
      const n = await F.run(this.V, plan, move, force);
      this.out(`${move ? 'moved' : 'copied'} ${n} file${n === 1 ? '' : 's'}\n`);
    }
    cmds() {
      const o = s => this.out(s), V = this.V, dec = b => new TextDecoder().decode(b), self = this;
      const sz = n => String(n).padStart(9);
      return {
        help: () => {
          const rows = [['ls [prefix]', 'list files'], ['cat FILE', 'print a file'], ['head|tail [-n N] FILE', 'first / last lines'], ['wc FILE', 'lines, words, bytes'],
            ['grep [-i] PAT [FILE…]', 'search (JS regex)'], ['hexdump FILE', 'hex + ASCII dump'], ['sha256sum FILE…', 'checksum'], ['stat FILE', 'size, date, versions'],
            ['echo TEXT > FILE', 'write (>> appends)'], ['cp [-r] [-f] SRC… DEST', 'copy (DEST can be a folder)'], ['mv [-f] SRC… DEST', 'move / rename (folders too)'],
            ['rm FILE…', 'delete (kept in history)'], ['open FILE', 'open in its app'], ['hex FILE', 'open in the Hex editor'], ['export FILE', 'download'],
            ['history', 'command history'], ['vaults | use N', 'list / switch vault'], ['unlock | lock', 'unlock this vault / lock all'], ['sync-time | date', 'network time / current time'],
            ['fingerprint | version', 'bundle fingerprint / version'], ['clear', 'clear the screen']];
          const w = Math.max(...rows.map(r => r[0].length)) + 2;
          o('\x1b[1mCommands\x1b[0m\n' + rows.map(r => '  ' + r[0].padEnd(w) + r[1]).join('\n') + '\n');
        },
        ls: a => { self.need(); const pre = a[0] || ''; const l = V.list().filter(f => f.name.startsWith(pre)).sort((x, y) => x.name.localeCompare(y.name)); for (const f of l) o(`${sz(f.size)}  ${K.fmtDate ? K.fmtDate(f.mtime) : f.mtime}  ${f.name}\n`); o(`${l.length} file(s)\n`); },
        cat: async a => { for (const n of a) { const b = await this.get(n); o(dec(b)); if (b.length && b[b.length - 1] !== 10) o('\n'); } },
        head: async a => { let n = 10; if (a[0] === '-n') { n = +a[1]; a = a.slice(2); } o(dec(await this.get(a[0])).split('\n').slice(0, n).join('\n') + '\n'); },
        tail: async a => { let n = 10; if (a[0] === '-n') { n = +a[1]; a = a.slice(2); } const l = dec(await this.get(a[0])).replace(/\n$/, '').split('\n'); o(l.slice(-n).join('\n') + '\n'); },
        wc: async a => { for (const n of a) { const b = await this.get(n), t = dec(b); o(`${sz(t.split('\n').length - (t.endsWith('\n') ? 1 : 0))}${sz(t.split(/\s+/).filter(Boolean).length)}${sz(b.length)} ${n}\n`); } },
        grep: async a => { let flags = 'u'; if (a[0] === '-i') { flags += 'i'; a = a.slice(1); } const re = new RegExp(a[0], flags); const files = a.slice(1).length ? a.slice(1) : (self.need(), V.list().map(f => f.name)); for (const n of files) { let t; try { t = dec(await this.get(n)); } catch (e) { continue; } if (t.includes('\0')) continue; t.split('\n').forEach((ln, i) => { if (re.test(ln)) o(`\x1b[35m${n}\x1b[0m:\x1b[32m${i + 1}\x1b[0m:${ln}\n`); }); } },
        hexdump: async a => { const b = await this.get(a[0]); const lim = Math.min(b.length, 4096); for (let i = 0; i < lim; i += 16) { const r = b.subarray(i, Math.min(i + 16, lim)); o(i.toString(16).padStart(8, '0') + '  ' + [...r].map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(47) + '  |' + [...r].map(x => x >= 32 && x < 127 ? String.fromCharCode(x) : '.').join('') + '|\n'); } if (b.length > lim) o(`… ${b.length - lim} more bytes (use the Hex editor)\n`); },
        sha256sum: async a => { for (const n of a) o(K.hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await this.get(n)))) + '  ' + n + '\n'); },
        stat: a => { self.need(); const f = V.list().find(x => x.name === a[0]); if (!f) throw new Error(a[0] + ': no such file'); o(`  File: ${f.name}\n  Size: ${f.size}\n  Type: ${f.mime || '?'}\n  Modified: ${new Date(f.mtime).toISOString()}\n  Versions: ${f.versions ?? (V.history ? V.history(f.name).length : '?')}\n`); },
        echo: async a => {
          const i = a.findIndex(x => x === '>' || x === '>>'); if (i < 0) return o(a.join(' ') + '\n');
          self.need(); const name = a[i + 1]; if (!name) throw new Error('missing file name'); let txt = a.slice(0, i).join(' ') + '\n';
          if (a[i] === '>>' && V.has(name)) txt = dec(await this.get(name)) + txt;
          await V.put(name, K.utf8(txt), K.mimeFor(name)); o(`wrote ${txt.length} bytes to ${name}\n`);
        },
        cp: async a => { await self.xfer(a, false); },
        mv: async a => { await self.xfer(a, true); },
        rm: async a => { for (const n of a) { await this.get(n); await V.del(n); } },
        open: a => { self.need(); K.openFile(a[0], V); }, hex: a => { self.need(); K.launch('hex', { name: a[0], vault: V }); },
        export: async a => { K.download(K.base(a[0]), await this.get(a[0])); },
        history: () => self.hist.forEach((l, i) => o(`${String(i + 1).padStart(4)}  ${l}\n`)),
        vaults: () => K.vaults.forEach((v, i) => o(`${i + 1}${v === K.mount.active() ? '*' : ' '} ${K.mount.label(v)}  [${v.state}]${v.dirty ? ' UNSAVED' : ''}\n`)),
        use: a => { const v = K.vaults[(+a[0]) - 1]; if (!v) throw new Error('no such vault'); K.mount.setActive(v); },
        unlock: async () => { await K.vaultFlows.unlockLoop(K.mount.active()); },
        lock: () => { K.mount.lockAll(); o('locked\n'); },
        'sync-time': async () => { o('syncing…\n'); await K.time.sync(); o(`offset ${K.time.offset} ms\n`); },
        date: () => o(new Date(K.time.now()).toString() + (K.time.syncedAt ? '  (network-synced)' : '  (local clock)') + '\n'),
        fingerprint: () => o((K.fingerprint || 'see Boot screen / System app') + '\n'), version: () => o(`SHTF OS ${K.version || ''}\n`),
        clear: () => o('\x1b[2J\x1b[3J\x1b[H'),
      };
    }
    async run(l) {
      const parts = []; const re = /"([^"]*)"|'([^']*)'|(>>|>)|([^\s>]+)/g; let m; while ((m = re.exec(l))) parts.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
      const cmd = parts[0], a = parts.slice(1), c = this.cmds()[cmd];
      if (!c) { this.out(`\x1b[31m${cmd}: command not found\x1b[0m (try help)\n`); return; }
      await c(a);
    }
    close() {}
  }

  // =============================================================== network / serial backends
  class WsBackend {
    constructor(url, proto, out, status, cols, rows) {
      this.proto = proto; this.out = out; this.cols = cols; this.rows = rows; this.enc = new TextEncoder();
      const ws = this.ws = proto === 'ttyd' ? new WebSocket(url, ['tty']) : new WebSocket(url); ws.binaryType = 'arraybuffer';
      ws.onopen = () => { status('connected'); if (proto === 'ttyd') ws.send(this.enc.encode(JSON.stringify({ AuthToken: '', columns: cols, rows })));  };
      ws.onmessage = e => {
        const b = typeof e.data === 'string' ? this.enc.encode(e.data) : new Uint8Array(e.data);
        if (proto === 'ttyd') { if (b[0] === 48) out(b.subarray(1)); } else out(b);
      };
      ws.onclose = () => status('disconnected'); ws.onerror = () => status('error');
    }
    input(s) {
      if (this.ws.readyState !== 1) return; const b = this.enc.encode(s);
      if (this.proto === 'ttyd') { const m = new Uint8Array(b.length + 1); m[0] = 48; m.set(b, 1); this.ws.send(m); } else this.ws.send(b);
    }
    resize(c, r) { this.cols = c; this.rows = r; if (this.proto === 'ttyd' && this.ws.readyState === 1) this.ws.send(this.enc.encode('1' + JSON.stringify({ columns: c, rows: r }))); }
    close() { try { this.ws.close(); } catch (e) { /* */ } }
  }
  class SerialBackend {
    constructor(port, baud, out, status) { this.port = port; this.out = out; this.status = status; this.enc = new TextEncoder(); this.open(baud); }
    async open(baud) {
      try {
        await this.port.open({ baudRate: baud }); this.status('connected'); this.writer = this.port.writable.getWriter(); this.reader = this.port.readable.getReader();
        for (;;) { const { value, done } = await this.reader.read(); if (done) break; if (value) this.out(value); }
      } catch (e) { this.out(`\r\n\x1b[31m${e.message}\x1b[0m\r\n`); }
      this.status('disconnected');
    }
    input(s) { if (this.writer) this.writer.write(this.enc.encode(s)).catch(() => {}); }
    resize() {}
    async close() { try { await this.reader.cancel(); } catch (e) { /* */ } try { this.reader.releaseLock(); this.writer.releaseLock(); await this.port.close(); } catch (e) { /* */ } }
  }

  // =============================================================== app
  K.registerApp({
    id: 'terminal', name: 'Terminal', icon: 'terminal', desc: 'Recovery shell, WebSocket gateway, serial',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Terminal', icon: 'terminal', appId: 'terminal', w: 820, h: 520, minW: 420 });
      const screen = h('div', { class: 'term', tabindex: 0 });
      const meas = h('span', { class: 'tl', style: { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre' } }, 'MMMMMMMMMM');
      const status = h('span'); const titleEl = h('span', { class: 'mut' });
      let backend = null, term, cw = 8, chh = 17, sbView = 0, raf = 0;

      const out = d => { term.feed(d); sbView = 0; sched(); };
      term = new Term(80, 24, s => backend && backend.input(s), t => { win.setTitle(t || 'Terminal'); });
      const setStatus = (s, extra) => { status.textContent = s + (extra ? ' · ' + extra : ''); status.className = s === 'connected' ? 'ok' : s === 'error' ? 'bad' : 'mut'; };

      function sched() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
      function draw() {
        const lines = []; const total = term.scr === term.main ? term.sb.length : 0; const off = Math.min(sbView, total);
        const all = off ? term.sb.slice(total - off).concat(term.scr).slice(0, term.rows) : term.scr;
        K.clear(screen);
        all.forEach((row, y) => {
          const el = h('div', { class: 'tl' }); let run = '', rs = undefined;
          const flush = () => { if (!run) return; const s = rs; if (!s) el.append(run); else el.append(h('span', { style: styleOf(s) }, run)); run = ''; };
          for (let x = 0; x < row.length; x++) {
            const c = row[x], isCur = !off && term.showCursor && y === term.y && x === term.x && term.scr === (term.alt || term.main);
            if (isCur) { flush(); el.append(h('span', { class: 'cur' }, c.c)); rs = undefined; continue; }
            if (c.s !== rs) { flush(); rs = c.s; } run += c.c;
          }
          flush(); screen.append(el);
        });
        renderInfo();
      }
      function styleOf(s) {
        let fg = colStr(s.fg), bg = colStr(s.bg); if (s.r) [fg, bg] = [bg || 'var(--termbg)', fg || 'var(--termfg)'];
        if (s.b && typeof s.fg === 'number' && s.fg < 8) fg = colStr(s.fg + 8);
        return { color: fg, background: bg, fontWeight: s.b ? '700' : null, fontStyle: s.i ? 'italic' : null, opacity: s.d ? '.6' : null, textDecoration: [s.u && 'underline', s.st && 'line-through'].filter(Boolean).join(' ') || null };
      }
      const renderInfo = () => { titleEl.textContent = `${term.cols}×${term.rows}` + (sbView ? ` · scrolled back ${sbView}` : ''); };

      function fit() {
        const r = screen.getBoundingClientRect(), m = meas.getBoundingClientRect(); if (!m.width || !r.width) return;
        cw = m.width / 10; chh = m.height; const cols = Math.max(20, Math.floor((r.width - 16) / cw)), rows = Math.max(5, Math.floor((r.height - 12) / chh));
        if (cols !== term.cols || rows !== term.rows) { term.resize(cols, rows); backend && backend.resize(cols, rows); sched(); }
      }
      new ResizeObserver(fit).observe(screen);

      // ---------- input ----------
      const send = s => { if (backend) { sbView = 0; backend.input(s); } };
      screen.addEventListener('keydown', e => {
        const mod = e.ctrlKey || e.metaKey; if (e.metaKey && !e.ctrlKey) { if (e.key.toLowerCase() === 'v') return; } // let paste through
        let s = null; const ac = term.appCursor, k = e.key;
        const map = { Enter: '\r', Backspace: '\x7f', Tab: '\t', Escape: '\x1b', ArrowUp: ac ? '\x1bOA' : '\x1b[A', ArrowDown: ac ? '\x1bOB' : '\x1b[B', ArrowRight: ac ? '\x1bOC' : '\x1b[C', ArrowLeft: ac ? '\x1bOD' : '\x1b[D', Home: '\x1b[H', End: '\x1b[F', Delete: '\x1b[3~', PageUp: '\x1b[5~', PageDown: '\x1b[6~', Insert: '\x1b[2~', F1: '\x1bOP', F2: '\x1bOQ', F3: '\x1bOR', F4: '\x1bOS', F5: '\x1b[15~', F6: '\x1b[17~', F7: '\x1b[18~', F8: '\x1b[19~', F9: '\x1b[20~', F10: '\x1b[21~' };
        if (e.shiftKey && (k === 'PageUp' || k === 'PageDown')) { e.preventDefault(); const mx = term.sb.length; sbView = Math.max(0, Math.min(mx, sbView + (k === 'PageUp' ? 1 : -1) * (term.rows - 2))); return sched(); }
        if (e.ctrlKey && !e.altKey && k.length === 1) { const c = k.toUpperCase().charCodeAt(0); if (c >= 64 && c <= 95) s = String.fromCharCode(c - 64); else if (k === ' ') s = '\0'; if (e.shiftKey && k.toLowerCase() === 'c') return; }
        else if (map[k]) s = map[k]; else if (k.length === 1 && !mod) s = e.altKey ? '\x1b' + k : k;
        if (s != null) { e.preventDefault(); send(s); }
      });
      screen.addEventListener('paste', e => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text'); send(term.bracketed ? `\x1b[200~${t}\x1b[201~` : t); });
      screen.addEventListener('wheel', e => { e.preventDefault(); const mx = term.sb.length; sbView = Math.max(0, Math.min(mx, sbView - Math.sign(e.deltaY) * 3)); sched(); }, { passive: false });
      screen.addEventListener('mouseup', () => { if (!getSelection().isCollapsed) return; screen.focus(); });

      // ---------- connections ----------
      const stop = () => { if (backend) { backend.close(); backend = null; } };
      const fresh = () => { stop(); term.reset(term.cols, term.rows); term.write('\x1b[2J\x1b[H'); sched(); };
      function startLocal() { fresh(); setStatus('local shell'); backend = new LocalShell(V, out, {}); backend.input = backend.input.bind(backend); screen.focus(); }
      async function startWs(preset) {
        const f = await form('Connect over WebSocket', [
          { k: 'url', label: 'URL', value: preset || 'ws://localhost:7681/ws', ph: 'ws://host:port/path' },
          { k: 'proto', label: 'Protocol', options: [['ttyd', 'ttyd (browser terminal gateway)'], ['raw', 'Raw bytes (e.g. websocat / custom gateway)']] }]);
        if (!f) return;
        let host = ''; try { host = new URL(f.url).hostname; } catch (e) { return K.ui.alert('That is not a valid ws:// or wss:// URL.'); }
        const priv = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[^.]+\.local)$/i.test(host);
        if (!priv && !(await K.ui.confirm(`“${host}” is not a local or private-network address. Everything you type in this terminal will be sent to it. Connect anyway?`, { ok: 'Connect', danger: true }))) return;
        fresh();
        try { setStatus('connecting', f.url); backend = new WsBackend(f.url, f.proto, out, s => { setStatus(s, f.url); if (s === 'disconnected' || s === 'error') term.write('\r\n\x1b[33m[connection ' + s + ']\x1b[0m\r\n'), sched(); }, term.cols, term.rows); }
        catch (e) { setStatus('error', e.message); term.write(`\x1b[31m${e.message}\x1b[0m\r\n`); sched(); }
        screen.focus();
      }
      async function startSerial() {
        if (!('serial' in navigator)) return K.ui.alert('Use Chrome or Edge on desktop. Firefox and Safari do not support Web Serial.', 'Web Serial is not available');
        let port; try { port = await navigator.serial.requestPort(); } catch (e) { return; }
        const f = await form('Serial settings', [{ k: 'baud', label: 'Baud rate', options: [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map(b => [b, String(b)]), value: '115200' }]); if (!f) return;
        fresh(); setStatus('connecting', 'serial'); backend = new SerialBackend(port, +f.baud, out, s => { setStatus(s, 'serial ' + f.baud); if (s === 'disconnected') { term.write('\r\n\x1b[33m[port closed]\x1b[0m\r\n'); sched(); } }); screen.focus();
      }
      function form(title, fields) {
        const els = fields.map(f => f.options ? h('select', { class: 'inp' }, f.options.map(([v, l]) => h('option', { value: v, selected: String(v) === f.value }, l))) : h('input', { class: 'inp mono', value: f.value || '', placeholder: f.ph || '', spellcheck: false }));
        const body = h('div', null, fields.map((f, i) => h('label', { style: { display: 'block', marginBottom: '10px' } }, h('div', { class: 'mut', style: { fontSize: '12px', marginBottom: '4px' } }, f.label), els[i])));
        return K.ui.modal({ title, content: body, cancelValue: null, buttons: [{ label: 'Cancel', value: null }, { label: 'Connect', primary: true, value: true }] }).then(ok => ok ? Object.fromEntries(fields.map((f, i) => [f.k, els[i].value])) : null);
      }
      // Built-in SSH: only when the USB image's Host bridge offers it. The gateway listens on this computer only and accepts one connection.
      async function startSsh() {
        const f = await form('SSH', [
          { k: 'user', label: 'User', ph: 'pi' },
          { k: 'host', label: 'Host', ph: '192.168.1.9 or name.local' },
          { k: 'port', label: 'Port', value: '22' }]);
        if (!f) return;
        const user = f.user.trim(), host = f.host.trim(), port = parseInt(f.port, 10);
        if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/.test(user) || !host || !(port >= 1 && port <= 65535)) return K.ui.alert('Enter a user name, a host and a port from 1 to 65535.');
        fresh(); setStatus('connecting', user + '@' + host);
        term.write('Starting SSH to ' + user + '@' + host + '…\r\n'); sched();
        const r = await K.host.sshStart(user, host, port);
        if (!r.ok) { setStatus('error', 'ssh'); term.write('\x1b[31m' + r.error + '\x1b[0m\r\n'); return sched(); }
        const url = 'ws://127.0.0.1:' + r.port + '/ws';
        try { backend = new WsBackend(url, 'ttyd', out, st => { setStatus(st, user + '@' + host); if (st === 'disconnected' || st === 'error') term.write('\r\n\x1b[33m[SSH ' + st + ']\x1b[0m\r\n'), sched(); }, term.cols, term.rows); }
        catch (e) { setStatus('error', e.message); term.write('\x1b[31m' + e.message + '\x1b[0m\r\n'); sched(); }
        screen.focus();
      }
      const sshHelp = () => K.ui.alert('A web page cannot open raw TCP sockets, so it cannot speak SSH by itself. Run a small gateway on a machine you control, for example:\n\n  ttyd -p 7681 ssh user@host\n\nthen use WebSocket → ws://that-machine:7681/ws (protocol: ttyd).\n\nThe standard build only allows ws:// to localhost. Use the “net” build (shtf-os-net.html) to reach other hosts on your network.', 'SSH from a browser');

      const b = (label, icon, fn, t) => h('button', { class: 'btn', title: t || label, onclick: fn }, K.icon(icon, 15), label);
      win.body.append(
        h('div', { class: 'toolbar' }, b('Local shell', 'terminal', startLocal), b('WebSocket…', 'plug', () => startWs()), b('Serial…', 'layers', startSerial), b('SSH…', 'lock', () => (K.host && K.host.canSsh && K.host.canSsh()) ? startSsh() : sshHelp(), 'Connect over SSH'), h('span', { class: 'sep' }),
          b('Clear', 'x', () => { term.write('\x1b[2J\x1b[3J\x1b[H'); sched(); }), b('Disconnect', 'eject', () => { stop(); setStatus('disconnected'); term.write('\r\n\x1b[33m[disconnected]\x1b[0m\r\n'); sched(); })),
        h('div', { class: 'tcards', style: { display: 'none' } }), screen, meas, h('div', { class: 'statusbar' }, status, titleEl));
      win.cleanup(() => { stop(); cancelAnimationFrame(raf); });
      win.onArgs = a => { if (a && a.ws) startWs(a.ws); };
      setTimeout(() => { fit(); startLocal(); }, 30);
      return win;
    },
  });
})();
