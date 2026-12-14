// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Text: plain-text editor that saves into the vault.
(() => {
  const K = SHTF, { h } = K;
  const TEXTY = ['txt', 'md', 'log', 'csv', 'json', 'eml', 'html', 'htm', 'css', 'svg', 'js', 'py', 'sh', 'bas', 'conf', 'ini', 'xml', 'yml', 'yaml'];

  K.pickVaultFile = async (title, exts, V) => {
    V = V || K.vault;
    if (!(await V.ensure())) return null;
    const items = V.list().filter(f => !exts || exts.includes(K.ext(f.name))).map(f => ({ label: f.name, sub: K.fmtSize(f.size) + ' · ' + K.fmtDate(f.mtime), value: f.name }));
    return K.ui.pick(title, items);
  };

  K.registerApp({
    id: 'text', name: 'Text', icon: 'text', desc: 'Text and HTML editor',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Untitled', icon: 'text', appId: 'text', w: 640, h: 440 });
      let name = null;
      const ta = h('textarea', { class: 'ed mono', spellcheck: false, placeholder: 'Type here. Ctrl/Cmd+S saves into the vault.' });
      const info = h('span');
      const upd = () => { const t = ta.value; info.textContent = `${t.length} chars · ${(t.trim() ? t.trim().split(/\s+/).length : 0)} words · ${t.split('\n').length} lines`; };
      const setName = n => { name = n; win.setTitle(n ? K.base(n) : 'Untitled'); };

      async function load(n) {
        try { const f = await V.get(n); ta.value = K.unutf8(f.bytes); setName(n); win.setDirty(false); upd(); if (/^(html?|svg)$/.test(K.ext(n)) && !prev) togglePreview(); else refreshPrev(); }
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
      const split = null;
      // HTML preview: scripts, forms, network and storage are all off (sandbox="" + CSP); images only as data: URIs
      let prev = null, pt = 0;
      const refreshPrev = () => { if (!prev) return; const t = ta.value; prev.srcdoc = /<\s*html|<\s*body|<!doctype/i.test(t) || K.ext(name || '') === 'svg' ? '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">' + t : '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><body>' + t + '</body>'; };
      const togglePreview = () => {
        const box = win.body.querySelector('.split');
        if (prev) { prev.remove(); prev = null; return; }
        prev = h('iframe', { class: 'mframe', sandbox: '', referrerpolicy: 'no-referrer', title: 'Preview', style: { flex: '1', borderLeft: '1px solid var(--line)' } }); box.append(prev); refreshPrev();
      };
      const toggleWrap = () => { ta.style.whiteSpace = ta.style.whiteSpace === 'pre' ? '' : 'pre'; ta.wrap = ta.wrap === 'off' ? 'soft' : 'off'; };
      const b = (label, icon, fn) => h('button', { class: 'btn', onclick: fn }, K.icon(icon, 15), label);
      win.body.append(
        h('div', { class: 'toolbar' },
          b('Open', 'open', async () => { const n = await K.pickVaultFile('Open text file', TEXTY, V); if (n) load(n); }),
          b('Save', 'save', () => save(false)), b('Save as', 'save', () => save(true)),
          b('Download', 'download', () => K.download(name ? K.base(name) : 'untitled.txt', ta.value, 'text/plain')), h('span', { class: 'sep' }), b('Preview', 'image', togglePreview), b('Wrap', 'text', toggleWrap)),
        h('div', { class: 'split' }, ta), h('div', { class: 'statusbar' }, info));
      ta.addEventListener('input', () => { win.setDirty(true); upd(); clearTimeout(pt); pt = setTimeout(refreshPrev, 250); });
      ta.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(false); } else if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } });
      win.beforeClose = async () => !win.dirty || K.ui.confirm('Discard unsaved changes?', { ok: 'Discard', danger: true });
      upd();
      if (args.name) load(args.name);
      ta.focus();
      return win;
    },
  });
})();
