// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Checklists: plain Markdown task lists in the vault (Checklists/<name>.md) — readable in Text and anywhere else.
//   # Title
//   - [ ] item
//     note lines, indented two spaces
(() => {
  const K = SHTF, { h } = K;
  const DIR = 'Checklists/', MAXI = 2000;
  const parse = t => {
    const out = { title: '', items: [] }; let last = null;
    for (const l of t.replace(/\r\n?/g, '\n').split('\n')) {
      let m;
      if ((m = /^#\s+(.*)$/.exec(l)) && !out.title && !out.items.length) out.title = m[1].slice(0, 200);
      else if ((m = /^- \[( |x|X)\] ?(.*)$/.exec(l))) { if (out.items.length < MAXI) { last = { done: m[1] !== ' ', text: m[2].slice(0, 500), note: '' }; out.items.push(last); } }
      else if (last && /^ {2}/.test(l)) last.note += (last.note ? '\n' : '') + l.slice(2);
    }
    return out;
  };
  const dump = c => ['# ' + c.title, '', ...c.items.flatMap(i => ['- [' + (i.done ? 'x' : ' ') + '] ' + i.text.replace(/\n/g, ' '), ...(i.note ? i.note.split('\n').map(n => '  ' + n) : [])])].join('\n') + '\n';
  const safe = n => n.replace(/[\/\\:*?"<>|]/g, '-').trim().slice(0, 80) || 'List';
  K.lib = K.lib || {}; K.lib.checklist = { parse, dump };

  K.registerApp({
    id: 'checklist', name: 'Checklist', icon: 'list', desc: 'Tick-off lists with notes (Markdown in the vault)',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Checklist', icon: 'list', appId: 'checklist', w: 640, h: 560, minW: 380 });
      let name = null, c = null, saving = null, ver = 0;
      const sel = h('select', { class: 'inp', style: { width: 'auto', maxWidth: '220px', padding: '4px 8px' } }), bar = h('div', { class: 'toolbar' }), main = h('div', { class: 'scroll', style: { flex: 1 } });
      win.body.append(h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } }, bar, main));
      const save = () => { if (!name) return; const data = K.utf8(dump(c)), n = name; saving = (saving || Promise.resolve()).then(() => V.put(n, data, 'text/markdown')).catch(e => K.ui.toast('Not saved: ' + e.message, 'bad')); };
      const files = () => V.state === 'open' ? V.list().filter(f => f.name.startsWith(DIR) && /\.md$/i.test(f.name)).map(f => f.name).sort() : [];
      const fillSel = () => { K.clear(sel); const fs = files(); if (!fs.length) sel.append(h('option', { value: '' }, '(no lists yet)')); fs.forEach(f => sel.append(h('option', { value: f, selected: f === name }, f.slice(DIR.length).replace(/\.md$/i, '')))); };
      async function open(n) {
        try { c = parse(K.unutf8((await V.get(n)).bytes)); name = n; if (!c.title) c.title = n.slice(DIR.length).replace(/\.md$/i, ''); win.setTitle('Checklist — ' + c.title); } catch (e) { K.ui.toast('Cannot open: ' + e.message, 'bad'); return; }
        fillSel(); draw();
      }
      async function create() {
        const t = await K.ui.prompt('New checklist', 'Name', ''); if (!t) return;
        let n = DIR + safe(t) + '.md', k = 2; while (V.has(n)) n = DIR + safe(t) + ' ' + k++ + '.md';
        c = { title: t.slice(0, 200), items: [] }; name = n; save(); await saving; fillSel(); draw(); win.setTitle('Checklist — ' + c.title);
      }
      sel.addEventListener('change', () => sel.value && open(sel.value));
      const mk = (l, fn, pri) => h('button', { class: 'btn sm' + (pri ? ' pri' : ''), onclick: fn }, l);
      bar.append(sel, mk('New list', create, true), mk('Delete list', async () => { if (name && await K.ui.confirm('Delete this checklist? Older versions stay in the vault history.', { ok: 'Delete', danger: true })) { await V.del(name); name = c = null; fillSel(); draw(); if (files()[0]) open(files()[0]); } }),
        h('span', { class: 'sp' }), mk('Clear ticked', () => { if (c) { c.items = c.items.filter(i => !i.done); save(); draw(); } }), mk('Untick all', () => { if (c) { c.items.forEach(i => i.done = false); save(); draw(); } }));
      function draw() {
        K.clear(main);
        if (!c) { main.append(h('div', { class: 'center' }, h('h3', null, 'No checklist open'), mk('New list', create, true))); return; }
        const done = c.items.filter(i => i.done).length;
        const add = h('input', { class: 'inp', placeholder: 'Add an item and press Enter', maxlength: 500, style: { width: '100%' } });
        add.addEventListener('keydown', e => { if (e.key === 'Enter' && add.value.trim() && c.items.length < MAXI) { c.items.push({ done: false, text: add.value.trim(), note: '' }); save(); draw(); main.querySelector('input.inp').focus(); } });
        main.append(h('div', { style: { padding: '8px' } }, add, h('div', { class: 'mut', style: { fontSize: '12px', marginTop: '4px' } }, `${done} of ${c.items.length} done`)));
        c.items.forEach(i => {
          const cb = h('input', { type: 'checkbox', checked: i.done, 'aria-label': 'Done' }); cb.addEventListener('change', () => { i.done = cb.checked; save(); draw(); });
          const t = h('input', { class: 'inp t', value: i.text, maxlength: 500, style: { border: '0', background: 'transparent' } }); t.addEventListener('change', () => { i.text = t.value; save(); });
          const note = h('textarea', { class: 'inp', rows: 2, placeholder: 'Note', maxlength: 2000, style: { display: i.note ? '' : 'none' } }, i.note); note.addEventListener('input', () => { i.note = note.value; save(); });
          const up = (d) => { const k = c.items.indexOf(i), j = k + d; if (j < 0 || j >= c.items.length) return; [c.items[k], c.items[j]] = [c.items[j], c.items[k]]; save(); draw(); };
          main.append(h('div', { class: 'chk-row' + (i.done ? ' done' : '') }, cb, h('div', { style: { flex: 1 } }, t, note),
            h('button', { class: 'btn sm', title: 'Note', onclick: () => { note.style.display = note.style.display === 'none' ? '' : 'none'; note.focus(); } }, '✎'), h('button', { class: 'btn sm', title: 'Move up', onclick: () => up(-1) }, '↑'), h('button', { class: 'btn sm', title: 'Move down', onclick: () => up(1) }, '↓'),
            h('button', { class: 'btn sm', title: 'Delete item', onclick: () => { c.items = c.items.filter(x => x !== i); save(); draw(); } }, '✕')));
        });
      }
      win.onArgs = a => { if (a && a.name) open(a.name); };
      (async () => {
        if (!(await V.ensure())) { win.close(); return; }
        fillSel(); const fs = files(); if (args.name && V.has(args.name)) open(args.name); else if (fs[0]) open(fs[0]); else draw();
      })();
      return win;
    },
  });
})();
