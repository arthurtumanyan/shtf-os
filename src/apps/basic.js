// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// BASIC: a small classic line-numbered BASIC interpreter. No eval, no I/O except the console,
// so a program can only compute and print. Runs cooperatively so Stop always works.
(() => {
  const K = SHTF, { h } = K;
  const KW = new Set(['PRINT', 'LET', 'IF', 'THEN', 'ELSE', 'GOTO', 'GOSUB', 'RETURN', 'FOR', 'TO', 'STEP', 'NEXT', 'END', 'STOP', 'INPUT', 'DIM', 'READ', 'DATA', 'RESTORE', 'REM', 'CLS', 'AND', 'OR', 'NOT', 'MOD', 'RANDOMIZE', 'SLEEP', 'ON']);
  const FN = {
    ABS: Math.abs, ATN: Math.atan, COS: Math.cos, EXP: Math.exp, INT: Math.floor, LOG: Math.log, SGN: Math.sign, SIN: Math.sin, SQR: Math.sqrt, TAN: Math.tan, FIX: Math.trunc,
    'LEN': s => s.length, 'STR$': n => (n >= 0 ? ' ' : '') + String(n), 'VAL': s => { const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s); return m ? parseFloat(m[0]) : 0; },
    'CHR$': n => String.fromCharCode(n), ASC: s => s.length ? s.charCodeAt(0) : 0, 'UCASE$': s => s.toUpperCase(), 'LCASE$': s => s.toLowerCase(),
    'LEFT$': (s, n) => s.slice(0, n), 'RIGHT$': (s, n) => n > 0 ? s.slice(-n) : '', 'MID$': (s, a, n) => s.substr(a - 1, n == null ? 1e9 : n), 'SPACE$': n => ' '.repeat(Math.max(0, n)),
    INSTR: (a, b) => a.indexOf(b) + 1, 'STRING$': (n, c) => (typeof c === 'number' ? String.fromCharCode(c) : c[0] || '').repeat(Math.max(0, n)),
    'LOC$': (lat, lon) => K.locator ? K.locator.toLoc(lat, lon, 3) : '', 'HEX$': n => Math.floor(n).toString(16).toUpperCase(),
    TIMER: () => { const d = new Date(K.time.now()); return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds() + d.getUTCMilliseconds() / 1000; },
  };
  const NOARG = new Set(['TIMER']);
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
  class BasicError extends Error { constructor(m, line) { super(m); this.line = line; } }

  function tokenize(src, ln) {
    const out = []; const re = /\s*(?:(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)|"([^"]*)"|([A-Za-z][A-Za-z0-9]*\$?)|(<>|<=|>=|=<|=>|[-+*\/^()<>=,;:#?]))/y;
    let pos = 0; src = src.replace(/\s+$/, '');
    while (pos < src.length) {
      re.lastIndex = pos; const m = re.exec(src); if (!m) throw new BasicError('SYNTAX ERROR', ln); pos = re.lastIndex;
      if (m[1] != null) out.push({ t: 'n', v: parseFloat(m[1]) });
      else if (m[2] != null) out.push({ t: 's', v: m[2] });
      else if (m[3] != null) { const u = m[3].toUpperCase(); out.push(KW.has(u) ? { t: 'k', v: u } : { t: 'i', v: u }); if (u === 'REM') { out.push({ t: 's', v: src.slice(pos) }); break; } }
      else out.push({ t: 'o', v: m[4] === '=<' ? '<=' : m[4] === '=>' ? '>=' : m[4] });
    }
    return out;
  }

  function Interp(io) {
    const vars = new Map(), arrs = new Map(); let prog = [], lineIdx = new Map(), data = [], dp = 0, rndSeed = null;
    const stack = [], loops = [];
    let li = 0, T = [], p = 0, stopped = false;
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
    function primary() {
      const t = next(); if (!t) throw err('SYNTAX ERROR');
      if (t.t === 'n' || t.t === 's') return t.v;
      if (t.t === 'o' && t.v === '(') { const v = or(); expectO(')'); return v; }
      if (t.t === 'o' && t.v === '-') return -num(unary());
      if (t.t === 'o' && t.v === '+') return num(unary());
      if (t.t === 'i') {
        if (t.v === 'RND') { if (isO('(')) args(); return rnd(); }
        if (t.v === 'PI') return Math.PI;
        if (FN[t.v]) { const f = FN[t.v]; const a = NOARG.has(t.v) ? (isO('(') ? args() : []) : args(); return f(...a); }
        if (isO('(')) { const a = args(); return arrRef(t.v, a.map(num)).get(); }
        return getVar(t.v);
      }
      throw err('SYNTAX ERROR');
    }
    function power() { let b = primary(); while (isO('^')) { p++; const e = unaryForPow(); b = Math.pow(num(b), num(e)); } return b; }
    function unaryForPow() { if (isO('-')) { p++; return -num(unaryForPow()); } return primary(); }
    function unary() { return power(); }
    function mul() { let a = unary(); for (;;) { if (isO('*')) { p++; a = num(a) * num(unary()); } else if (isO('/')) { p++; const d = num(unary()); if (d === 0) throw err('DIVISION BY ZERO'); a = num(a) / d; } else if (isK('MOD')) { p++; const d = num(unary()); if (d === 0) throw err('DIVISION BY ZERO'); a = num(a) % d; } else return a; } }
    function add() { let a = mul(); for (;;) { if (isO('+')) { p++; const b = mul(); a = (typeof a === 'string' || typeof b === 'string') ? (typeof a === typeof b ? a + b : (() => { throw err('TYPE MISMATCH'); })()) : a + b; } else if (isO('-')) { p++; a = num(a) - num(mul()); } else return a; } }
    function cmp() {
      let a = add(); const ops = ['=', '<>', '<=', '>=', '<', '>'];
      while (T[p] && T[p].t === 'o' && ops.includes(T[p].v)) { const o = next().v, b = add(); if (typeof a !== typeof b) throw err('TYPE MISMATCH'); a = ({ '=': a === b, '<>': a !== b, '<=': a <= b, '>=': a >= b, '<': a < b, '>': a > b })[o] ? -1 : 0; }
      return a;
    }
    function not() { if (isK('NOT')) { p++; return ~num(not()); } return cmp(); }
    function and() { let a = not(); while (isK('AND')) { p++; a = num(a) & num(not()); } return a; }
    function or() { let a = and(); while (isK('OR')) { p++; a = num(a) | num(and()); } return a; }

    const lvalue = () => {
      const t = next(); if (!t || t.t !== 'i') throw err('SYNTAX ERROR');
      if (isO('(')) { const a = args().map(num); const r = arrRef(t.v, a); return { name: t.v, set: r.set }; }
      return { name: t.v, set: v => vars.set(t.v, v) };
    };
    const assign = (lv, v) => { if (lv.name.endsWith('$') !== (typeof v === 'string')) throw err('TYPE MISMATCH'); lv.set(v); };
    const jump = n => { const i = lineIdx.get(n); if (i == null) throw err('UNDEFINED LINE ' + n); li = i; T = prog[li].tokens; p = 0; return true; };
    const endOfStmt = () => !T[p] || (T[p].t === 'o' && T[p].v === ':') || isK('ELSE');
    const skipToElse = () => { while (p < T.length && !isK('ELSE')) p++; };

    async function exec() {
      const t = next();
      if (t.t === 'i') { p--; const lv = lvalue(); expectO('='); assign(lv, or()); return; }
      if (t.t === 'o' && t.v === '?') { p--; T[p] = { t: 'k', v: 'PRINT' }; return exec(); }
      if (t.t !== 'k') throw err('SYNTAX ERROR');
      switch (t.v) {
        case 'REM': p = T.length; return;
        case 'LET': { const lv = lvalue(); expectO('='); assign(lv, or()); return; }
        case 'PRINT': {
          let line = '', nl = true;
          while (!endOfStmt()) {
            nl = true;
            if (isO(';')) { p++; nl = false; continue; }
            if (isO(',')) { p++; const col = io.col() + line.length; line += ' '.repeat(14 - (col % 14)); nl = false; continue; }
            if (T[p].t === 'i' && (T[p].v === 'TAB' || T[p].v === 'SPC') && T[p + 1] && T[p + 1].v === '(') { const f = next().v; p++; const n = num(or()); expectO(')'); const col = io.col() + line.length; line += ' '.repeat(f === 'TAB' ? Math.max(0, n - col) : Math.max(0, n)); nl = false; continue; }
            const v = or(); line += typeof v === 'number' ? (v >= 0 ? ' ' : '') + fmtNum(v) + ' ' : v; nl = true;
          }
          io.print(line + (nl ? '\n' : '')); return;
        }
        case 'INPUT': {
          let prompt = '?';
          if (T[p] && T[p].t === 's') { prompt = next().v; if (isO(';') || isO(',')) p++; prompt += ' '; } else prompt = '? ';
          const lvs = []; do { lvs.push(lvalue()); } while (isO(',') && ++p);
          for (;;) {
            const line = await io.input(prompt); if (stopped) throw new BasicError('STOPPED', prog[li].n);
            const parts = lvs.length === 1 ? [line] : line.split(','); let okAll = true; const vals = [];
            lvs.forEach((lv, i) => { const s = (parts[i] ?? '').trim(); if (lv.name.endsWith('$')) vals.push(lv.name.endsWith('$') ? (lvs.length === 1 ? line : s) : s); else { const n = Number(s); if (s === '' || isNaN(n)) okAll = false; vals.push(n); } });
            if (okAll && parts.length >= lvs.length) { lvs.forEach((lv, i) => lv.set(vals[i])); break; }
            io.print('?REDO FROM START\n'); prompt = '? ';
          }
          return;
        }
        case 'IF': {
          const c = or(); if (!isK('THEN') && !isK('GOTO')) throw err('SYNTAX ERROR'); const kw = next().v;
          if (c !== 0) { if (T[p] && T[p].t === 'n') { jump(next().v); throw JUMPED; } return 'then'; }
          skipToElse(); if (isK('ELSE')) { p++; if (T[p] && T[p].t === 'n') { jump(next().v); throw JUMPED; } return 'then'; } else p = T.length; return;
        }
        case 'ELSE': p = T.length; return;
        case 'THEN': throw err('SYNTAX ERROR');
        case 'GOTO': { const n = next(); if (!n || n.t !== 'n') throw err('SYNTAX ERROR'); jump(n.v); throw JUMPED; }
        case 'GOSUB': { const n = next(); if (!n || n.t !== 'n') throw err('SYNTAX ERROR'); stack.push({ li, p }); if (stack.length > 500) throw err('OUT OF MEMORY'); jump(n.v); throw JUMPED; }
        case 'ON': { const v = Math.floor(num(or())); const g = next(); if (!g || (g.v !== 'GOTO' && g.v !== 'GOSUB')) throw err('SYNTAX ERROR'); const ls = []; do { ls.push(next().v); } while (isO(',') && ++p); if (v >= 1 && v <= ls.length) { if (g.v === 'GOSUB') stack.push({ li, p }); jump(ls[v - 1]); throw JUMPED; } p = T.length; return; }
        case 'RETURN': { const r = stack.pop(); if (!r) throw err('RETURN WITHOUT GOSUB'); li = r.li; T = prog[li].tokens; p = r.p; throw JUMPED; }
        case 'FOR': {
          const v = next(); if (!v || v.t !== 'i') throw err('SYNTAX ERROR'); expectO('='); const a = num(or()); if (!isK('TO')) throw err('SYNTAX ERROR'); p++; const e = num(or()); let s = 1; if (isK('STEP')) { p++; s = num(or()); }
          vars.set(v.v, a); const i = loops.findIndex(l => l.v === v.v); if (i >= 0) loops.splice(i); loops.push({ v: v.v, end: e, step: s, li, p }); return;
        }
        case 'NEXT': {
          let name = null; if (T[p] && T[p].t === 'i') name = next().v;
          for (;;) {
            const l = loops[loops.length - 1]; if (!l) throw err('NEXT WITHOUT FOR');
            if (name && l.v !== name) { loops.pop(); continue; }
            const nv = getVar(l.v) + l.step; vars.set(l.v, nv);
            if (l.step >= 0 ? nv <= l.end : nv >= l.end) { li = l.li; T = prog[li].tokens; p = l.p; throw JUMPED; }
            loops.pop(); if (isO(',')) { p++; name = next().v; continue; } return;
          }
        }
        case 'END': case 'STOP': throw ENDED;
        case 'DIM': { do { const n = next(); if (!n || n.t !== 'i') throw err('SYNTAX ERROR'); const d = args().map(x => num(x)); arrs.set(n.v, { dims: d, data: new Map() }); } while (isO(',') && ++p); return; }
        case 'READ': { do { const lv = lvalue(); if (dp >= data.length) throw err('OUT OF DATA'); assign(lv, data[dp++]); } while (isO(',') && ++p); return; }
        case 'DATA': p = T.length; return;
        case 'RESTORE': dp = 0; return;
        case 'CLS': io.clear(); return;
        case 'RANDOMIZE': { if (!endOfStmt()) rndSeed = Math.floor(num(or())) >>> 0; else rndSeed = Date.now() >>> 0; return; }
        case 'SLEEP': { const ms = num(or()); await new Promise(r => setTimeout(r, Math.min(ms, 5000))); return; }
      }
      throw err('SYNTAX ERROR');
    }
    const fmtNum = n => Number.isInteger(n) ? String(n) : String(+n.toPrecision(9));
    const JUMPED = { jumped: true }, ENDED = { ended: true };

    return {
      stop() { stopped = true; io.cancelInput && io.cancelInput(); },
      async run(source) {
        prog = []; lineIdx = new Map(); data = []; dp = 0; vars.clear(); arrs.clear(); stack.length = 0; loops.length = 0; stopped = false; vars.set('PI', Math.PI);
        for (const raw of source.split('\n')) {
          if (!raw.trim()) continue; const m = /^\s*(\d+)\s?(.*)$/.exec(raw); if (!m) throw new BasicError('LINE WITHOUT NUMBER: ' + raw.slice(0, 30), 0);
          const n = parseInt(m[1], 10), tokens = tokenize(m[2], n); const e = { n, tokens }; const ex = lineIdx.get(n);
          if (ex != null) prog[ex] = e; else { prog.push(e); lineIdx.set(n, -1); }
        }
        prog.sort((a, b) => a.n - b.n); prog.forEach((l, i) => lineIdx.set(l.n, i));
        for (const l of prog) { const t = l.tokens; for (let i = 0; i < t.length; i++) if (t[i].t === 'k' && t[i].v === 'DATA') { for (let j = i + 1; j < t.length; j++) { const x = t[j]; if (x.t === 'n') data.push(x.v); else if (x.t === 's') data.push(x.v); else if (x.t === 'o' && x.v === '-' && t[j + 1] && t[j + 1].t === 'n') { data.push(-t[++j].v); } else if (x.t === 'i') data.push(x.v); } break; } }
        li = 0; let steps = 0;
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
          } catch (e) { if (e === JUMPED) { resume = { li, p }; continue; } if (e === ENDED) return; throw e; }
        }
        function p0() { if (resume) { const r = resume; resume = null; return r.p; } return 0; }
      },
    };
    var resume = null;
  }

  K.registerApp({
    id: 'basic', name: 'BASIC', icon: 'code', desc: 'BASIC interpreter',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'BASIC', icon: 'code', appId: 'basic', w: 760, h: 560, minW: 460 });
      let name = null, running = null, pending = null;
      const ed = h('textarea', { class: 'ed mono', spellcheck: false, value: SAMPLE, style: { flex: '1 1 45%' } }); ed.value = SAMPLE;
      const out = h('div', { class: 'term basicout', tabindex: 0 }); const text = h('pre', { class: 'basictxt' }); const inp = h('input', { class: 'inp mono', placeholder: 'type here, Enter to send', style: { display: 'none' } });
      out.append(text);
      let col = 0;
      const io = {
        print(s) { text.textContent += s; if (text.textContent.length > 200000) text.textContent = text.textContent.slice(-150000); const i = s.lastIndexOf('\n'); col = i < 0 ? col + s.length : s.length - i - 1; out.scrollTop = out.scrollHeight; },
        col: () => col, clear() { text.textContent = ''; col = 0; },
        input(prompt) { io.print(prompt); inp.style.display = ''; inp.value = ''; inp.focus(); return new Promise(res => { pending = res; }); },
        cancelInput() { if (pending) { const r = pending; pending = null; inp.style.display = 'none'; r(''); } },
      };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter' && pending) { const r = pending, v = inp.value; pending = null; inp.style.display = 'none'; io.print(v + '\n'); r(v); } });
      async function run() {
        if (running) return; io.clear(); const it = Interp(io); running = it; setBtns();
        try { await it.run(ed.value); io.print('\n[Done]\n'); } catch (e) { io.print(`\n?${e.message}${e.line ? ' IN ' + e.line : ''}\n`); if (!(e instanceof BasicError)) console.error(e); }
        running = null; setBtns(); inp.style.display = 'none'; pending = null;
      }
      const runB = h('button', { class: 'btn pri', onclick: run }, K.icon('play', 15), 'Run'), stopB = h('button', { class: 'btn', onclick: () => running && running.stop() }, K.icon('x', 15), 'Stop');
      const setBtns = () => { runB.disabled = !!running; stopB.disabled = !running; };
      async function save(as) {
        if (!(await V.ensure())) return; let n = name; if (!n || as) { n = await K.ui.prompt('Save program', 'File name', n || 'program.bas'); if (!n) return; if (!K.ext(n)) n += '.bas'; }
        await V.put(n, K.utf8(ed.value), 'text/plain'); name = n; win.setTitle(K.base(n)); win.setDirty(false); K.ui.toast('Saved to vault (remember to Save the vault)', 'ok');
      }
      async function load(n) { try { ed.value = K.unutf8((await V.get(n)).bytes); name = n; win.setTitle(K.base(n)); win.setDirty(false); } catch (e) { K.ui.toast(e.message, 'bad'); } }
      const b = (label, icon, fn) => h('button', { class: 'btn', onclick: fn }, K.icon(icon, 15), label);
      win.body.append(
        h('div', { class: 'toolbar' }, runB, stopB, h('span', { class: 'sep' }), b('Open', 'open', async () => { const n = await K.pickVaultFile('Open program', ['bas', 'txt'], V); if (n) load(n); }), b('Save', 'save', () => save(false)), b('Save as', 'save', () => save(true)), b('Clear output', 'x', () => io.clear()), h('span', { class: 'sep' }), b('Help', 'system', () => K.ui.alert(HELP, 'BASIC reference'))),
        ed, out, inp, h('div', { class: 'statusbar' }, h('span', null, 'Line-numbered BASIC · Ctrl/Cmd+Enter runs · Esc stops')));
      ed.addEventListener('input', () => win.setDirty(true));
      ed.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } else if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(false); } });
      win.body.addEventListener('keydown', e => { if (e.key === 'Escape' && running) running.stop(); });
      win.beforeClose = async () => { if (running) running.stop(); return !win.dirty || K.ui.confirm('Discard unsaved changes?', { ok: 'Discard', danger: true }); };
      win.cleanup(() => running && running.stop()); setBtns(); win.setDirty(false);
      if (args.name) load(args.name);
      return win;
    },
  });
  const HELP = `Statements: PRINT (or ?) LET IF..THEN..ELSE GOTO GOSUB RETURN ON..GOTO/GOSUB FOR..TO..STEP / NEXT INPUT DIM READ DATA RESTORE REM CLS RANDOMIZE SLEEP END

Operators: + - * / ^ MOD  = <> < > <= >=  AND OR NOT   (true = -1)
Numbers: ABS ATN COS EXP FIX INT LOG RND SGN SIN SQR TAN PI TIMER
Text: LEN LEFT$ RIGHT$ MID$ STR$ VAL CHR$ ASC UCASE$ LCASE$ INSTR SPACE$ STRING$ HEX$
Radio: LOC$(lat, lon)  → Maidenhead locator

Every line needs a number. Variables ending in $ are text. Arrays default to 0–10; use DIM for more. PRINT: ; joins, , tabs, TAB(n), SPC(n).
Programs run in a sandbox: they can only compute and print.`;
})();
