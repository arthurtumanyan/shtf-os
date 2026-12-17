// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Tools: "Open with…" (and remembering the choice per file type) plus a launcher for the programs
// kept in the Tools/ folder of any unlocked vault. Choices are stored inside the vault, never in
// browser storage.
(() => {
  const K = SHTF, { h } = K;
  const ASSOC = 'System/associations.json';
  const OPENERS = ['text', 'writer', 'images', 'player', 'hex', 'basic', 'run', 'mail', 'archive'];

  K.on('vault', async v => {
    if (!v || v.state !== 'open' || v._assocLoaded) return;
    v._assocLoaded = true;
    if (!v.has(ASSOC)) return;
    try {
      const o = JSON.parse(K.unutf8((await v.get(ASSOC)).bytes));
      for (const [e, a] of Object.entries(o)) if (/^[a-z0-9]{1,10}$/.test(e) && typeof a === 'string' && OPENERS.includes(a)) K.assoc[e] = a;
    } catch (e) { /* ignore */ }
  });

  K.openWith = async (name, vault) => {
    vault = vault || K.mount.active();
    const ext = K.ext(name);
    const apps = OPENERS.map(id => K.apps.get(id)).filter(Boolean);
    const id = await K.ui.pick(`Open “${K.base(name)}” with…`, apps.map(a => ({ label: a.name, sub: a.desc, value: a.id })));
    if (!id) return;
    if (ext) {
      const always = await K.ui.pick('Remember this choice?', [{ label: 'Just this once', value: false }, { label: `Always open .${ext} files with ${K.apps.get(id).name}`, value: true }]);
      if (always === true) {
        K.assoc[ext] = id;
        if (vault.state === 'open') { try { await vault.put(ASSOC, K.utf8(JSON.stringify(K.assoc, null, 1)), 'application/json'); K.ui.toast('Saved (remember to Save the vault)', 'ok'); } catch (e) { /* ignore */ } }
      }
    }
    return K.launch(id, { name, vault });
  };

  const TEMPLATE = '10 REM  New tool\n20 PRINT "Hello from a SHTF OS tool"\n30 END\n';

  K.registerApp({
    id: 'tools', name: 'Tools', icon: 'wrench', single: true, desc: 'Programs in the Tools folder of your vaults',
    open() {
      const win = K.openWindow({ title: 'Tools', icon: 'wrench', appId: 'tools', w: 620, h: 420, minW: 400 });
      let sel = null;
      const list = h('div', { class: 'scroll' }), bar = h('div', { class: 'toolbar' }), status = h('div', { class: 'statusbar' });
      const found = () => { const out = []; for (const v of K.vaults) if (v.state === 'open') for (const f of v.list()) if (/^tools\//i.test(f.name) && K.ext(f.name) === 'bas') out.push({ v, f, key: v.id + '|' + f.name }); return out; };
      const cur = () => found().find(x => x.key === sel);
      const b = (label, icon, fn, off) => h('button', { class: 'btn', onclick: fn, disabled: !!off }, K.icon(icon, 15), label);
      async function create() {
        const v = await K.vaultFor({}).ensure() ? K.mount.active() : null; if (!v) return;
        let n = await K.ui.prompt('New tool', 'Name (saved in the Tools folder)', 'mytool.bas'); if (!n) return;
        n = n.trim().replace(/^\/+/, ''); if (!/\.bas$/i.test(n)) n += '.bas'; if (!/^tools\//i.test(n)) n = 'Tools/' + n;
        if (/\.\./.test(n)) return K.ui.alert('That name is not allowed.');
        await v.put(n, K.utf8(TEMPLATE), 'text/plain'); K.launch('basic', { name: n, vault: v });
      }
      function render() {
        K.clear(bar); K.clear(list); K.clear(status);
        const items = found(), c = cur(); if (sel && !c) sel = null;
        bar.append(b('Run', 'play', () => { const x = cur(); if (x) K.launch('run', { name: x.f.name, vault: x.v }); }, !c),
          b('Edit', 'text', () => { const x = cur(); if (x) K.launch('basic', { name: x.f.name, vault: x.v }); }, !c),
          b('New…', 'plus', create), b('Refresh', 'rotate', render));
        if (!items.length) {
          list.append(h('div', { class: 'center' }, K.icon('code', 48), h('h3', null, 'No tools yet'),
            h('div', null, 'Put BASIC programs (.bas) in a folder called Tools inside an unlocked vault and they appear here. Double-click to run.'), b('New tool…', 'plus', create)));
          return;
        }
        const tb = h('tbody');
        items.forEach(x => {
          const tr = h('tr', { class: x.key === sel ? 'sel' : '' }, h('td', null, x.f.name.replace(/^tools\//i, '')), h('td', null, K.mount.label(x.v)), h('td', null, K.fmtSize(x.f.size)), h('td', null, K.fmtDate(x.f.mtime)));
          tr.addEventListener('click', () => { sel = x.key; render(); });
          tr.addEventListener('dblclick', () => K.launch('run', { name: x.f.name, vault: x.v }));
          tb.append(tr);
        });
        list.append(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Tool', 'Vault', 'Size', 'Modified'].map(t => h('th', null, t)))), tb));
        status.append(h('span', null, `${items.length} tool${items.length === 1 ? '' : 's'}`), h('span', { class: 'mut' }, 'Tools run in a sandbox: they can only use the vault they came from.'));
      }
      win.cleanup(K.on('vault', render));
      win.body.append(bar, list, status); render();
      return win;
    },
  });
})();
