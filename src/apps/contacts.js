// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Contacts: names, callsigns, phone, email, notes, plus ICE (in case of emergency) and medical fields.
// Everything lives encrypted in the vault as Contacts/contacts.json. vCard import/export. The ICE card prints on demand only.
(() => {
  const K = SHTF, { h } = K;
  const FILE = 'Contacts/contacts.json', MAXC = 3000;
  const FIELDS = ['name', 'callsign', 'phone', 'email', 'address', 'notes', 'iceName', 'iceRelation', 'icePhone', 'blood', 'allergies', 'conditions', 'medications', 'doctor', 'medNotes'];
  const LIM = { notes: 5000, medNotes: 5000, address: 500 };
  const clean = o => {
    if (!o || typeof o !== 'object') return null;
    const c = { id: String(o.id || Math.random().toString(36).slice(2, 10)).slice(0, 40), ice: o.ice === true };
    for (const f of FIELDS) c[f] = String(o[f] == null ? '' : o[f]).slice(0, LIM[f] || 200);
    return c.name || c.callsign || c.phone || c.email ? c : null;
  };
  const vEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const vUn = s => String(s).replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  function toVcf(list) {
    return list.map(c => ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + vEsc(c.name || c.callsign), 'N:' + vEsc(c.name) + ';;;;', c.phone && 'TEL:' + vEsc(c.phone), c.email && 'EMAIL:' + vEsc(c.email), c.address && 'ADR:;;' + vEsc(c.address) + ';;;;',
      c.callsign && 'X-CALLSIGN:' + vEsc(c.callsign), c.notes && 'NOTE:' + vEsc(c.notes), 'END:VCARD'].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n';
  }
  function fromVcf(t) {
    const lines = []; for (const l of t.replace(/\r\n?/g, '\n').split('\n')) { if (/^[ \t]/.test(l) && lines.length) lines[lines.length - 1] += l.slice(1); else lines.push(l); }
    const out = []; let c = null;
    for (const l of lines) {
      if (/^BEGIN:VCARD/i.test(l)) { c = {}; continue; }
      if (/^END:VCARD/i.test(l)) { const x = c && clean(c); if (x) { x.id = Math.random().toString(36).slice(2, 10); out.push(x); } c = null; continue; }
      if (!c) continue; const i = l.indexOf(':'); if (i < 0) continue; const key = l.slice(0, i).split(';')[0].toUpperCase().replace(/^ITEM\d+\./, ''), v = vUn(l.slice(i + 1));
      if (key === 'FN') c.name = v; else if (key === 'TEL' && !c.phone) c.phone = v; else if (key === 'EMAIL' && !c.email) c.email = v; else if (key === 'NOTE') c.notes = v; else if (key === 'X-CALLSIGN') c.callsign = v;
      else if (key === 'ADR') c.address = v.split(';').filter(Boolean).join(', ');
    }
    return out;
  }
  K.lib = K.lib || {}; K.lib.vcard = { toVcf, fromVcf };

  function printIce(c) {
    const esc = x => x || '—';
    const card = h('div', { class: 'printcard' }, h('h1', null, 'In case of emergency'), h('div', null, 'Printed ' + new Date(K.time.now()).toLocaleDateString()),
      h('h2', null, 'Person'), h('table', null, [['Name', c.name], ['Phone', c.phone], ['Address', c.address], ['Callsign', c.callsign]].map(([a, b]) => h('tr', null, h('td', null, a), h('td', null, esc(b))))),
      h('h2', null, 'Emergency contact'), h('table', null, [['Name', c.iceName], ['Relationship', c.iceRelation], ['Phone', c.icePhone]].map(([a, b]) => h('tr', null, h('td', null, a), h('td', null, esc(b))))),
      h('h2', null, 'Medical'), h('table', null, [['Blood group', c.blood], ['Allergies', c.allergies], ['Conditions', c.conditions], ['Medications', c.medications], ['Doctor', c.doctor], ['Notes', c.medNotes]].map(([a, b]) => h('tr', null, h('td', null, a), h('td', { style: { whiteSpace: 'pre-wrap' } }, esc(b))))));
    document.body.append(card); document.body.classList.add('printing');
    const end = () => { document.body.classList.remove('printing'); card.remove(); window.removeEventListener('afterprint', end); };
    window.addEventListener('afterprint', end); setTimeout(() => { try { window.print(); } catch (e) { end(); } if (!('onafterprint' in window)) setTimeout(end, 5000); }, 50);
  }

  K.registerApp({
    id: 'contacts', name: 'Contacts', icon: 'user', single: true, desc: 'People, callsigns, ICE and medical card',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Contacts', icon: 'user', appId: 'contacts', w: 780, h: 580, minW: 520 });
      let list = [], sel = null, q = '', loaded = false, saving = null;
      const save = () => { saving = (saving || Promise.resolve()).then(() => V.put(FILE, K.utf8(JSON.stringify({ v: 1, contacts: list })), 'application/json')).catch(e => K.ui.toast('Contacts not saved: ' + e.message, 'bad')); };
      const bar = h('div', { class: 'toolbar' }), left = h('div', { class: 'ct-list' }), right = h('div', { class: 'ct-form' });
      const search = h('input', { class: 'inp', placeholder: 'Search…', style: { width: '160px', padding: '4px 8px' } });
      search.addEventListener('input', () => { q = search.value.toLowerCase(); drawList(); });
      win.body.append(h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } }, bar, h('div', { class: 'ct-split', style: { flex: 1, minHeight: 0 } }, left, right)));
      const btn = (l, fn, pri) => h('button', { class: 'btn sm' + (pri ? ' pri' : ''), onclick: fn }, l);
      bar.append(btn('New', () => { const c = clean({ name: 'New contact' }); list.push(c); sel = c.id; save(); drawList(); drawForm(); }, true), search, h('span', { class: 'sp' }),
        btn('Import .vcf', async () => { const fs = await V.pickFiles(); let n = 0; for (const f of fs || []) { if (f.file.size > 5e6) continue; for (const c of fromVcf(K.unutf8(new Uint8Array(await f.file.arrayBuffer())))) { if (list.length < MAXC) { list.push(c); n++; } } } save(); drawList(); K.ui.toast(n + ' imported', 'ok'); }),
        btn('Export .vcf', () => K.download('contacts.vcf', K.utf8(toVcf(list)), 'text/vcard')));
      const drawList = () => {
        K.clear(left); const shown = list.filter(c => !q || [c.name, c.callsign, c.phone, c.email].join(' ').toLowerCase().includes(q)).sort((a, b) => (a.name || a.callsign).localeCompare(b.name || b.callsign));
        shown.forEach(c => left.append(h('div', { class: 'pi' + (c.id === sel ? ' on' : ''), style: { cursor: 'pointer' }, onclick: () => { sel = c.id; drawList(); drawForm(); } }, (c.ice ? '★ ' : '') + (c.name || c.callsign || c.phone), c.callsign && c.name ? h('small', null, c.callsign) : null)));
        if (!shown.length) left.append(h('div', { class: 'mut', style: { padding: '10px' } }, loaded ? 'No contacts' : 'Loading…'));
      };
      const drawForm = () => {
        K.clear(right); const c = list.find(x => x.id === sel);
        if (!c) { right.append(h('div', { class: 'mut' }, 'Select or add a contact. Mark a contact with ★ as an ICE contact to find them quickly.')); return; }
        const field = (label, key, o = {}) => { const el = h(o.area ? 'textarea' : 'input', { class: 'inp', rows: o.area ? 3 : undefined, value: o.area ? undefined : c[key], maxlength: LIM[key] || 200, spellcheck: false }, o.area ? c[key] : null);
          el.addEventListener('input', () => { c[key] = el.value; save(); drawListSoft(); }); return h('div', null, h('label', null, label), el); };
        const star = h('label', { class: 'chk', style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('input', { type: 'checkbox', checked: c.ice, onchange: e => { c.ice = e.target.checked; save(); drawList(); } }), 'ICE contact (star in the list)');
        right.append(field('Name', 'name'), field('Callsign', 'callsign'), field('Phone', 'phone'), field('Email', 'email'), field('Address', 'address', { area: true }), field('Notes', 'notes', { area: true }), star,
          h('h4', { style: { margin: '16px 0 0' } }, 'In case of emergency — about this person'), h('div', { class: 'mut', style: { fontSize: '12px' } }, 'Stored encrypted in the vault. Nothing is printed unless you press Print ICE card.'),
          field('Emergency contact name', 'iceName'), field('Relationship', 'iceRelation'), field('Emergency contact phone', 'icePhone'),
          h('h4', { style: { margin: '16px 0 0' } }, 'Medical'), field('Blood group', 'blood'), field('Allergies', 'allergies', { area: true }), field('Conditions', 'conditions', { area: true }), field('Medications', 'medications', { area: true }), field('Doctor', 'doctor'), field('Medical notes', 'medNotes', { area: true }),
          h('div', { class: 'row', style: { marginTop: '14px' } }, btn('Print ICE card', () => printIce(c), true),
            btn('Delete contact', async () => { if (await K.ui.confirm('Delete “' + (c.name || c.callsign) + '”?', { ok: 'Delete', danger: true })) { list = list.filter(x => x !== c); sel = null; save(); drawList(); drawForm(); } })));
      };
      let softT = 0; const drawListSoft = () => { clearTimeout(softT); softT = setTimeout(drawList, 400); };
      win.cleanup(() => clearTimeout(softT));
      (async () => {
        if (!(await V.ensure())) { win.close(); return; }
        try { if (V.has(FILE)) { const j = JSON.parse(K.unutf8((await V.get(FILE)).bytes)); list = (Array.isArray(j.contacts) ? j.contacts : []).map(clean).filter(Boolean).slice(0, MAXC); } } catch (e) { K.ui.toast('Contacts file unreadable: ' + e.message, 'bad'); }
        loaded = true; drawList(); drawForm();
      })();
      return win;
    },
  });
})();
