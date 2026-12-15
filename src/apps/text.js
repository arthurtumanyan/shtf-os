// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Text: plain-text editor that saves into the vault.
(() => {
  const K = SHTF, { h } = K;
  const TEXTY = ['txt', 'md', 'log', 'csv', 'json', 'eml', 'html', 'htm', 'css', 'svg', 'js', 'py', 'sh', 'bas', 'conf', 'ini', 'xml', 'yml', 'yaml', 'php', 'mjs', 'bash', 'tsv', 'toml'];
  Object.assign(K.openers, { py: 'text', php: 'text', sh: 'text', mjs: 'text', yml: 'text', yaml: 'text', ini: 'text', conf: 'text', toml: 'text' });


  // ---------- syntax colouring (own code; builds DOM with textContent only) ----------
  const WORDS = w => '\\b(?:' + w.join('|') + ')\\b';
  const KWJS = ['var', 'let', 'const', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'new', 'delete', 'typeof', 'instanceof', 'in', 'of', 'class', 'extends', 'super', 'this', 'import', 'export', 'default', 'from', 'try', 'catch', 'finally', 'throw', 'async', 'await', 'yield', 'void'];
  const KWPY = ['def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'break', 'continue', 'pass', 'import', 'from', 'as', 'try', 'except', 'finally', 'raise', 'with', 'lambda', 'yield', 'global', 'nonlocal', 'assert', 'del', 'in', 'is', 'not', 'and', 'or', 'async', 'await', 'print', 'len', 'range', 'open', 'str', 'int', 'float', 'list', 'dict', 'set', 'tuple'];
  const KWPHP = ['function', 'return', 'if', 'else', 'elseif', 'foreach', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'class', 'new', 'public', 'private', 'protected', 'static', 'echo', 'print', 'require', 'require_once', 'include', 'include_once', 'use', 'namespace', 'try', 'catch', 'finally', 'throw', 'as', 'isset', 'unset', 'empty', 'array', 'null', 'true', 'false', 'and', 'or', 'extends', 'implements', 'interface', 'const', 'global'];
  const KWSH = ['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', 'function', 'return', 'exit', 'echo', 'export', 'local', 'read', 'set', 'unset', 'source', 'cd', 'test'];
  const KWBAS = ['PRINT', 'LET', 'IF', 'THEN', 'ELSE', 'GOTO', 'GOSUB', 'RETURN', 'FOR', 'TO', 'STEP', 'NEXT', 'END', 'STOP', 'INPUT', 'DIM', 'READ', 'DATA', 'RESTORE', 'CLS', 'AND', 'OR', 'NOT', 'XOR', 'MOD', 'RANDOMIZE', 'SLEEP', 'ON', 'DEF', 'WHILE', 'WEND', 'DO', 'LOOP', 'UNTIL', 'EXIT', 'SWAP', 'LINE', 'USING', 'COLOR', 'PSET', 'RECT', 'CIRCLE', 'PAINT', 'GCLS', 'SCREEN', 'BEEP', 'SOUND', 'PLAY', 'LOADIMG', 'SAVEIMG', 'OPEN', 'CLOSE', 'AS', 'OUTPUT', 'APPEND', 'RUN', 'CHAIN', 'KILL', 'FILES'];
  const Q2 = '"(?:[^"\\\\\\n]|\\\\.)*"?', Q1 = "'(?:[^'\\\\\\n]|\\\\.)*'?";
  const STR = Q2 + '|' + Q1;
  const NUM = '\\b(?:0x[0-9a-fA-F]+|\\d+\\.?\\d*(?:[eE][-+]?\\d+)?)\\b';
  const TQ = '"{3}[\\s\\S]*?(?:"{3}|$)|\'{3}[\\s\\S]*?(?:\'{3}|$)';
  const LANGS = {
    js: [['c', '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)'], ['s', STR + '|`(?:[^`\\\\]|\\\\[\\s\\S])*`?'], ['n', NUM], ['l', WORDS(['true', 'false', 'null', 'undefined', 'NaN'])], ['k', WORDS(KWJS)]],
    py: [['c', '#[^\\n]*'], ['s', TQ + '|' + STR], ['v', '@\\w+'], ['n', NUM], ['l', WORDS(['True', 'False', 'None'])], ['k', WORDS(KWPY)]],
    php: [['c', '\\/\\/[^\\n]*|#(?!\\[)[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)'], ['s', STR], ['t', '<\\?(?:php|=)?|\\?>'], ['v', '\\$\\w+'], ['n', NUM], ['k', WORDS(KWPHP)]],
    sh: [['c', '#[^\\n]*'], ['s', STR], ['v', '\\$(?:\\{[^}\\n]*\\}|[\\w@#?*!$-]+)'], ['n', NUM], ['k', WORDS(KWSH)]],
    css: [['c', '\\/\\*[\\s\\S]*?(?:\\*\\/|$)'], ['s', STR], ['k', '@[\\w-]+'], ['n', '#[0-9a-fA-F]{3,8}\\b|-?\\d*\\.?\\d+(?:px|em|rem|%|vh|vw|s|ms|deg|pt)?\\b'], ['a', '[\\w-]+(?=\\s*:)']],
    bas: [['c', '\\bREM\\b[^\\n]*'], ['s', '"[^"\\n]*"?'], ['n', '^[ \\t]*\\d+|' + NUM], ['k', WORDS(KWBAS)]],
  };
  const BYEXT = { js: 'js', json: 'js', mjs: 'js', py: 'py', php: 'php', sh: 'sh', bash: 'sh', css: 'css', bas: 'bas', html: 'markup', htm: 'markup', xml: 'markup', svg: 'markup' };
  const compiled = {};
  const rules = lang => compiled[lang] || (compiled[lang] = { cls: LANGS[lang].map(x => x[0]), re: new RegExp(LANGS[lang].map(x => '(' + x[1] + ')').join('|'), lang === 'bas' ? 'gmi' : 'gm') });
  function highlight(text, lang) {
    const out = [];
    const plain = t => { if (t) out.push([null, t]); };
    if (lang === 'markup') {
      const re = new RegExp('<!\\-\\-[\\s\\S]*?(?:\\-\\->|$)|<![^>]*>?|<\\/?[A-Za-z][\\w:-]*(?:"[^"]*"|\'[^\']*\'|[^\'">])*>?', 'g');
      let last = 0, m;
      while ((m = re.exec(text))) {
        plain(text.slice(last, m.index)); last = re.lastIndex; const t = m[0];
        if (t.startsWith('<!')) { out.push(['c', t]); continue; }
        const nm = /^<\/?[\w:-]+/.exec(t)[0]; out.push(['t', nm]);
        const rest = t.slice(nm.length), ar = /("[^"]*"|'[^']*')|([\w:-]+)(?==)|([\s\S])/g; let a, buf = '';
        const flush = () => { plain(buf); buf = ''; };
        while ((a = ar.exec(rest))) { if (a[1]) { flush(); out.push(['s', a[1]]); } else if (a[2]) { flush(); out.push(['a', a[2]]); } else buf += a[3]; }
        flush();
      }
      plain(text.slice(last)); return out;
    }
    const R = rules(lang); let last = 0, m; R.re.lastIndex = 0;
    while ((m = R.re.exec(text))) {
      if (!m[0]) { R.re.lastIndex++; continue; }
      plain(text.slice(last, m.index)); last = R.re.lastIndex;
      let g = 1; while (g < m.length && m[g] === undefined) g++;
      out.push([R.cls[g - 1], m[0]]);
    }
    plain(text.slice(last)); return out;
  }
  K.highlight = highlight;
  K.codeLang = name => BYEXT[K.ext(name || '')] || null;

  K.pickVaultFile = async (title, exts, V) => {
    V = V || K.vault;
    if (!(await V.ensure())) return null;
    const items = V.list().filter(f => !exts || exts.includes(K.ext(f.name))).map(f => ({ label: f.name, sub: K.fmtSize(f.size) + ' · ' + K.fmtDate(f.mtime), value: f.name }));
    return K.ui.pick(title, items);
  };


  K.registerApp({
    id: 'text', name: 'Text', icon: 'text', desc: 'Text, HTML and code editor',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Untitled', icon: 'text', appId: 'text', w: 720, h: 480, minW: 380 });
      let name = null, lang = null, wrapped = true, raf = 0;
      const ta = h('textarea', { class: 'ed mono', spellcheck: false, placeholder: 'Type here. Ctrl/Cmd+S saves into the vault.' });
      const pre = h('pre', { class: 'hl mono', 'aria-hidden': 'true' }), gut = h('div', { class: 'gut mono', 'aria-hidden': 'true' });
      const wrap = h('div', { class: 'codewrap' }, gut, h('div', { class: 'codearea' }, pre, ta));
      const info = h('span');
      const upd = () => { const t = ta.value; info.textContent = `${lang ? lang + ' · ' : ''}${t.length} chars · ${(t.trim() ? t.trim().split(/\s+/).length : 0)} words · ${t.split('\n').length} lines`; };
      const hlOn = () => !!lang && !wrapped && ta.value.length <= 400000;
      function paint() {
        raf = 0; const on = hlOn(); wrap.classList.toggle('on', on); ta.wrap = on || !wrapped ? 'off' : 'soft';
        if (!on) { pre.replaceChildren(); gut.replaceChildren(); return; }
        const t = ta.value, frag = document.createDocumentFragment();
        for (const [c, x] of highlight(t, lang)) { if (c) frag.append(h('span', { class: 'hl-' + c }, x)); else frag.append(document.createTextNode(x)); }
        frag.append(document.createTextNode('\n '));
        pre.replaceChildren(frag);
        const n = t.split('\n').length; let g = ''; for (let i = 1; i <= n; i++) g += i + '\n';
        gut.textContent = g + ' ';
        pre.scrollTop = gut.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft;
      }
      const sched = () => { if (!raf) raf = requestAnimationFrame(paint); };
      const setName = n => { name = n; win.setTitle(n ? K.base(n) : 'Untitled'); const l = K.codeLang(n); if (l !== lang) { lang = l; wrapped = !l; } sched(); upd(); };

      async function load(n) {
        try { const f = await V.get(n); ta.value = K.unutf8(f.bytes); setName(n); win.setDirty(false); upd(); sched(); if (/^(html?|svg)$/.test(K.ext(n)) && !prev) togglePreview(); else refreshPrev(); }
        catch (e) { K.ui.toast(e.message, 'bad'); }
      }
      async function save(as) {
        if (!(await V.ensure())) return false;
        let n = name;
        if (!n || as) { n = await K.ui.prompt('Save to vault', 'File name', n || 'untitled.txt'); if (!n) return false; if (!K.ext(n)) n += '.txt'; }
        await V.put(n, K.utf8(ta.value), K.mimeFor(n));
        setName(n); win.setDirty(false); K.ui.toast('Saved to vault (remember to Save the vault)', 'ok');
        return true;
      }
      // HTML preview: scripts, forms, network and storage are all off (sandbox="" + CSP); images only as data: URIs
      let prev = null, pt = 0;
      const refreshPrev = () => { if (!prev) return; const t = ta.value; prev.srcdoc = /<\s*html|<\s*body|<!doctype/i.test(t) || K.ext(name || '') === 'svg' ? '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">' + t : '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><body>' + t + '</body>'; };
      const togglePreview = () => {
        const box = win.body.querySelector('.split');
        if (prev) { prev.remove(); prev = null; return; }
        prev = h('iframe', { class: 'mframe', sandbox: '', referrerpolicy: 'no-referrer', title: 'Preview', style: { flex: '1', borderLeft: '1px solid var(--line)' } }); box.append(prev); refreshPrev();
      };
      const toggleWrap = () => { wrapped = !wrapped; paint(); upd(); };

      // ---- find (Ctrl/Cmd+F; Enter = next; Ctrl/Cmd+G or F3 = next, with Shift = previous)
      const fin = h('input', { class: 'inp', placeholder: 'Find', style: { width: '200px', padding: '3px 8px' } }), fcount = h('span', { class: 'mut' });
      const findBar = h('div', { class: 'toolbar', style: { display: 'none' } }, fin,
        h('button', { class: 'btn sm', onclick: () => findNext(-1) }, 'Prev'), h('button', { class: 'btn sm', onclick: () => findNext(1) }, 'Next'), fcount,
        h('button', { class: 'btn sm', onclick: () => { findBar.style.display = 'none'; ta.focus(); } }, 'Close'));
      function findNext(dir) {
        const q = fin.value; if (!q) return; const t = ta.value.toLowerCase(), w = q.toLowerCase(); let i;
        if (dir > 0) { i = t.indexOf(w, ta.selectionEnd); if (i < 0) i = t.indexOf(w); } else { i = ta.selectionStart > 0 ? t.lastIndexOf(w, ta.selectionStart - 1) : -1; if (i < 0) i = t.lastIndexOf(w); }
        if (i < 0) { fcount.textContent = 'not found'; return; }
        let n = 0, p = -1; while ((p = t.indexOf(w, p + 1)) >= 0) n++; fcount.textContent = n + ' match' + (n === 1 ? '' : 'es');
        ta.focus(); ta.setSelectionRange(i, i + q.length);
        const line = ta.value.slice(0, i).split('\n').length - 1; ta.scrollTop = Math.max(0, line * 20 - ta.clientHeight / 2);
      }
      fin.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findNext(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.stopPropagation(); findBar.style.display = 'none'; ta.focus(); } });
      const openFind = () => { findBar.style.display = ''; const s = ta.value.slice(ta.selectionStart, ta.selectionEnd); if (s && !s.includes('\n')) fin.value = s; fin.focus(); fin.select(); };

      const b = (label, icon, fn) => h('button', { class: 'btn', onclick: fn }, K.icon(icon, 15), label);
      win.body.append(
        h('div', { class: 'toolbar' },
          b('Open', 'open', async () => { const n = await K.pickVaultFile('Open text file', TEXTY, V); if (n) load(n); }),
          b('Save', 'save', () => save(false)), b('Save as', 'save', () => save(true)),
          b('Download', 'download', () => K.download(name ? K.base(name) : 'untitled.txt', ta.value, 'text/plain')), h('span', { class: 'sep' }), b('Find', 'search', openFind), b('Preview', 'image', togglePreview), b('Wrap', 'text', toggleWrap)),
        findBar, h('div', { class: 'split' }, wrap), h('div', { class: 'statusbar' }, info));

      // insert through the browser so Undo keeps working
      const ins = t => { if (!document.execCommand || !document.execCommand('insertText', false, t)) ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); };
      function indentSel(back) {
        const v = ta.value, a = ta.selectionStart, z = ta.selectionEnd;
        const ls = v.lastIndexOf('\n', a - 1) + 1; let le = v.indexOf('\n', z > a && v[z - 1] === '\n' ? z - 1 : z); if (le < 0) le = v.length;
        const block = v.slice(ls, le), out = block.split('\n').map(l => back ? l.replace(/^(?: {1,2}|\t)/, '') : '  ' + l).join('\n');
        ta.setSelectionRange(ls, le); ins(out); ta.setSelectionRange(ls, ls + out.length);
      }
      ta.addEventListener('input', () => { win.setDirty(true); upd(); sched(); clearTimeout(pt); pt = setTimeout(refreshPrev, 250); });
      ta.addEventListener('scroll', () => { if (!wrap.classList.contains('on')) return; pre.scrollTop = gut.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; });
      ta.addEventListener('keydown', e => {
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key === 's') { e.preventDefault(); save(false); }
        else if (mod && e.key === 'f') { e.preventDefault(); openFind(); }
        else if ((mod && e.key === 'g') || e.key === 'F3') { e.preventDefault(); findNext(e.shiftKey ? -1 : 1); }
        else if (e.key === 'Tab' && !mod && !e.altKey) {
          e.preventDefault();
          if (ta.value.slice(ta.selectionStart, ta.selectionEnd).includes('\n') || e.shiftKey) indentSel(e.shiftKey); else ins('  ');
        } else if (e.key === 'Enter' && !mod && !e.altKey && !e.shiftKey && lang) {
          e.preventDefault(); const s = ta.selectionStart, ls = ta.value.lastIndexOf('\n', s - 1) + 1; ins('\n' + /^[ \t]*/.exec(ta.value.slice(ls, s))[0]);
        }
      });
      win.beforeClose = async () => !win.dirty || K.ui.confirm('Discard unsaved changes?', { ok: 'Discard', danger: true });
      win.cleanup(() => { if (raf) cancelAnimationFrame(raf); clearTimeout(pt); });
      win.onArgs = a => { if (a && a.name) load(a.name); };
      upd(); paint();
      if (args.name) load(args.name);
      ta.focus();
      return win;
    },
  });
})();
