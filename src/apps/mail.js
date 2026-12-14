// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Mail (offline): reads .eml / .mbox stored in the vault, composes drafts to .eml.
// Own MIME parser. Messages are shown as plain text; HTML only in a script-less sandboxed iframe.
(() => {
  const K = SHTF, { h } = K;

  // ---------- MIME ----------
  const latin = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return s; };
  const toU8 = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const decodeCs = (u8, cs) => { try { return new TextDecoder((cs || 'utf-8').toLowerCase().replace(/["']/g, '')).decode(u8); } catch { return new TextDecoder('utf-8').decode(u8); } };
  const tryUtf8 = s => { try { return new TextDecoder('utf-8', { fatal: true }).decode(toU8(s)); } catch { return s; } };
  function qpBytes(s) { return toU8(s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (m, x) => String.fromCharCode(parseInt(x, 16)))); }
  function decodeWords(s) {
    s = s.replace(/(\?=)\s+(=\?)/g, '$1$2');
    return s.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (m, cs, e, t) => {
      try {
        const bytes = e.toLowerCase() === 'b' ? toU8(atob(t)) : qpBytes(t.replace(/_/g, ' '));
        return decodeCs(bytes, cs.split('*')[0]);
      } catch { return m; }
    });
  }
  function parseHeaders(block) {
    const lines = block.split(/\r?\n/), out = [];
    for (const ln of lines) {
      if (/^[ \t]/.test(ln) && out.length) out[out.length - 1][1] += ' ' + ln.trim();
      else { const i = ln.indexOf(':'); if (i > 0) out.push([ln.slice(0, i).trim().toLowerCase(), ln.slice(i + 1).trim()]); }
    }
    const m = new Map(); out.forEach(([k, v]) => { if (!m.has(k)) m.set(k, v); }); return m;
  }
  const hv = (m, k) => decodeWords(tryUtf8(m.get(k) || ''));
  function parseParams(v) {
    const [type, ...rest] = (v || '').split(';'); const p = {};
    const re = /([\w*-]+)\s*=\s*("([^"]*)"|[^;]*)/g; let m; const s = rest.join(';');
    while ((m = re.exec(s))) {
      let k = m[1].toLowerCase(), val = m[3] != null ? m[3] : m[2].trim();
      if (k.endsWith('*')) { k = k.slice(0, -1); const mm = /^([^']*)'[^']*'(.*)$/.exec(val); if (mm) { try { val = decodeCs(toU8(mm[2].replace(/%([0-9A-Fa-f]{2})/g, (x, y) => String.fromCharCode(parseInt(y, 16)))), mm[1]); } catch { val = mm[2]; } } }
      p[k] = val;
    }
    return { type: type.trim().toLowerCase(), params: p };
  }
  function parsePart(str) {
    const m = /\r?\n\r?\n/.exec(str);
    const head = m ? str.slice(0, m.index) : str, body = m ? str.slice(m.index + m[0].length) : '';
    const headers = parseHeaders(head), ct = parseParams(headers.get('content-type') || 'text/plain');
    const node = { headers, ct, cte: (headers.get('content-transfer-encoding') || '7bit').trim().toLowerCase(), body, parts: [] };
    if (ct.type.startsWith('multipart/') && ct.params.boundary) {
      const b = '\n--' + ct.params.boundary, segs = ('\n' + body).split(b);
      for (let i = 1; i < segs.length; i++) {
        if (segs[i].startsWith('--')) break;
        node.parts.push(parsePart(segs[i].replace(/^[^\n]*\n/, '').replace(/\r$/, '')));
      }
    }
    return node;
  }
  function bodyBytes(n) {
    if (n.cte === 'base64') { try { return toU8(atob(n.body.replace(/[^A-Za-z0-9+/=]/g, ''))); } catch { return new Uint8Array(0); } }
    if (n.cte === 'quoted-printable') return qpBytes(n.body);
    return toU8(n.body);
  }
  function htmlToText(html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script,style,head').forEach(x => x.remove());
    d.querySelectorAll('br').forEach(x => x.replaceWith('\n'));
    d.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,blockquote').forEach(x => x.append('\n'));
    return (d.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  }
  function extract(node, acc) {
    if (node.parts.length) { node.parts.forEach(p => extract(p, acc)); return acc; }
    const disp = parseParams(node.headers.get('content-disposition') || ''), fname = disp.params.filename || node.ct.params.name;
    const attach = /attachment/.test(disp.type) || !!fname;
    if (node.ct.type === 'text/plain' && !attach) acc.text += decodeCs(bodyBytes(node), node.ct.params.charset);
    else if (node.ct.type === 'text/html' && !attach) acc.html += decodeCs(bodyBytes(node), node.ct.params.charset);
    else if (attach || node.ct.type === 'message/rfc822' || node.ct.type.startsWith('image/')) acc.attachments.push({ name: decodeWords(fname || (node.ct.type.replace('/', '.'))), type: node.ct.type, bytes: bodyBytes(node) });
    return acc;
  }
  function parseMessage(raw) {
    const root = parsePart(raw), acc = extract(root, { text: '', html: '', attachments: [] });
    if (!acc.text && acc.html) acc.text = htmlToText(acc.html);
    const H = root.headers;
    return { from: hv(H, 'from'), to: hv(H, 'to'), cc: hv(H, 'cc'), subject: hv(H, 'subject') || '(no subject)', date: H.get('date') || '', ts: Date.parse(H.get('date') || '') || 0, messageId: H.get('message-id') || '', ...acc };
  }
  function splitMbox(s) {
    const out = []; const re = /^From [^\n]*\n/gm; let m, last = null;
    const idx = []; while ((m = re.exec(s))) idx.push([m.index, m.index + m[0].length]);
    idx.forEach(([a, b], i) => { out.push(s.slice(b, i + 1 < idx.length ? idx[i + 1][0] : s.length).replace(/^>(>*From )/gm, '$1')); });
    return out;
  }
  const quickHeaders = raw => { const m = /\r?\n\r?\n/.exec(raw); const H = parseHeaders(m ? raw.slice(0, m.index) : raw); return { from: hv(H, 'from'), subject: hv(H, 'subject') || '(no subject)', ts: Date.parse(H.get('date') || '') || 0 }; };

  // ---------- compose ----------
  const encHdr = s => /^[\x20-\x7E]*$/.test(s) ? s : '=?UTF-8?B?' + K.b64(K.utf8(s)) + '?=';
  function buildEml({ from, to, cc, subject, body }) {
    const id = '<' + K.hex(crypto.getRandomValues(new Uint8Array(12))) + '@shtf.local>';
    const lines = [`From: ${from || ''}`, `To: ${to}`, cc ? `Cc: ${cc}` : null, `Subject: ${encHdr(subject)}`, `Date: ${new Date(K.time.now()).toUTCString()}`, `Message-ID: ${id}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit'].filter(x => x != null);
    return K.utf8(lines.join('\r\n') + '\r\n\r\n' + body.replace(/\r?\n/g, '\r\n') + '\r\n');
  }
  K.lib = Object.assign(K.lib || {}, { parseMessage, splitMbox, buildEml, htmlToText });

  const DRAFTS = 'Mail/Drafts/';
  K.registerApp({
    id: 'mail', name: 'Mail', icon: 'mail', single: true, desc: 'Offline mail archive & drafts',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Mail', icon: 'mail', appId: 'mail', w: 900, h: 560, minW: 560 });
      let folder = 'inbox', msgs = [], cur = null, scanning = false;
      const list = h('div', { class: 'scroll' }), view = h('div', { class: 'mview' });
      const tabs = h('div', { class: 'tabs' });
      const toolbar = h('div', { class: 'toolbar' });
      win.body.append(toolbar, h('div', { class: 'mail' }, h('div', { class: 'mlist' }, list), view));

      async function scan() {
        if (scanning) return; scanning = true; msgs = [];
        try {
          if (V.state === 'open') for (const f of V.list()) {
            const isDraft = f.name.startsWith(DRAFTS);
            if ((folder === 'drafts') !== isDraft) continue;
            const ext = K.ext(f.name); if (ext !== 'eml' && ext !== 'mbox') continue;
            const data = await V.get(f.name); const s = latin(data.bytes);
            (ext === 'mbox' ? splitMbox(s) : [s]).forEach((raw, i) => msgs.push({ file: f.name, i, raw, ...quickHeaders(raw) }));
          }
          msgs.sort((a, b) => b.ts - a.ts);
        } catch (e) { K.ui.toast('Mail scan failed: ' + e.message, 'bad'); }
        scanning = false; renderList();
        if (args.name) { const m = msgs.find(x => x.file === args.name); args.name = null; if (m) { cur = m; renderList(); renderView(); } }
      }
      const b = (label, icon, fn) => h('button', { class: 'btn', onclick: fn }, K.icon(icon, 15), label);

      function renderBar() {
        K.clear(toolbar); K.clear(tabs);
        ['inbox', 'drafts'].forEach(f => tabs.append(h('button', { class: 'btn' + (folder === f ? ' on' : ''), onclick: () => { folder = f; cur = null; renderBar(); renderView(); scan(); } }, f === 'inbox' ? 'Archive' : 'Drafts')));
        toolbar.append(b('Compose', 'plus', () => compose()), b('Import…', 'upload', async () => { const fl = await V.pickFiles(); const ok = fl.filter(x => ['eml', 'mbox'].includes(K.ext(x.path))); if (ok.length) { await V.ingest(ok); } else if (fl.length) K.ui.toast('Choose .eml or .mbox files', 'warn'); }), tabs);
      }
      function renderList() {
        K.clear(list);
        if (V.state !== 'open') { list.append(h('div', { class: 'center' }, 'Unlock a vault to read mail.', h('button', { class: 'btn pri', onclick: () => V.ensure() }, 'Unlock / open vault'))); return; }
        if (!msgs.length) list.append(h('div', { class: 'center' }, folder === 'inbox' ? 'No mail yet. Use Import… or drag .eml / .mbox files in (export from your mail provider ahead of time).' : 'No drafts.'));
        msgs.forEach(m => list.append(h('div', { class: 'mitem' + (cur === m ? ' sel' : ''), onclick: () => { cur = m; renderList(); renderView(); } }, h('b', null, m.subject), h('span', null, m.from), h('span', null, m.ts ? K.fmtDate(m.ts) : ''))));
      }
      function renderView() {
        K.clear(view);
        if (!cur) { view.append(h('div', { class: 'center' }, K.icon('mail', 44), 'Select a message')); return; }
        const m = cur.full || (cur.full = parseMessage(cur.raw));
        let rich = false;
        const content = h('div', { style: { display: 'flex', flex: '1', minHeight: '0', flexDirection: 'column' } });
        const draw = () => {
          K.clear(content);
          if (rich && m.html) content.append(h('iframe', { class: 'mframe', sandbox: '', referrerpolicy: 'no-referrer', srcdoc: '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><base target="_blank">' + m.html }));
          else content.append(h('div', { class: 'mbody' }, m.text || '(empty message)'));
        };
        const atts = m.attachments.length ? h('div', null, m.attachments.map(a => h('span', { class: 'att' }, h('button', { class: 'btn sm', title: 'Save to vault', onclick: async () => { if (await V.ensure()) { await V.put('Mail/Attachments/' + String(a.name || 'attachment').replace(/[\\/\u0000-\u001f]/g, '_').replace(/^\.+$/, '_'), a.bytes); K.ui.toast('Saved to vault: ' + a.name, 'ok'); } } }, K.icon('upload', 13), a.name + ' · ' + K.fmtSize(a.bytes.length)),
          h('button', { class: 'btn sm', onclick: () => K.download(a.name, a.bytes, a.type) }, K.icon('download', 13))))) : null;
        view.append(h('div', { class: 'mhead' }, h('h4', null, m.subject),
          h('div', { class: 'mut' }, 'From: ' + m.from), h('div', { class: 'mut' }, 'To: ' + m.to + (m.cc ? '   Cc: ' + m.cc : '')), h('div', { class: 'mut' }, m.date),
          h('div', { class: 'row', style: { marginTop: '8px' } }, b('Reply', 'reply', () => compose({ to: m.from, subject: /^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject, body: '\n\n> ' + m.text.split('\n').join('\n> ') })),
            m.html ? h('button', { class: 'btn', title: 'Shows the HTML version with scripts and remote content blocked', onclick: e => { rich = !rich; e.target.textContent = rich ? 'Plain text view' : 'Rich view (sandboxed)'; draw(); } }, 'Rich view (sandboxed)') : null,
            folder === 'drafts' ? b('Delete draft', 'trash', async () => { await V.del(cur.file); cur = null; scan(); renderView(); }) : null), atts), content);
        draw();
      }
      function compose(pre = {}) {
        K.clear(view);
        const f = (l, v = '') => { const i = h('input', { class: 'inp', value: v, spellcheck: false }); return [h('label', { class: 'mut' }, l), i, i]; };
        const [l1, from, fromI] = f('From'), [l2, to, toI] = f('To', pre.to), [l3, cc, ccI] = f('Cc'), [l4, subj, subjI] = f('Subject', pre.subject);
        const body = h('textarea', { class: 'ed mono', style: { borderTop: '1px solid var(--line)' }, value: pre.body || '', spellcheck: true });
        const get = () => ({ from: fromI.value, to: toI.value, cc: ccI.value, subject: subjI.value, body: body.value });
        view.append(h('div', { class: 'frm' }, l1, fromI, l2, toI, l3, ccI, l4, subjI), body,
          h('div', { class: 'toolbar', style: { borderTop: '1px solid var(--line)', borderBottom: 0 } },
            b('Save draft to vault', 'save', async () => { if (!(await V.ensure())) return; const d = get(); await V.put(DRAFTS + new Date(K.time.now()).toISOString().replace(/[:.]/g, '-') + '-' + (d.subject || 'draft').replace(/[^\w -]+/g, '').slice(0, 40) + '.eml', buildEml(d), 'message/rfc822'); K.ui.toast('Draft saved', 'ok'); }),
            b('Download .eml', 'download', () => K.download((subjI.value || 'message').replace(/[^\w -]+/g, '') + '.eml', buildEml(get()), 'message/rfc822')),
            b('Open in mail client', 'mail', () => { const d = get(); const a = h('a', { href: 'mailto:' + encodeURIComponent(d.to).replace(/%2C/g, ',') + '?subject=' + encodeURIComponent(d.subject) + '&body=' + encodeURIComponent(d.body) + (d.cc ? '&cc=' + encodeURIComponent(d.cc) : '') }); document.body.append(a); a.click(); a.remove(); }),
            h('span', { class: 'mut', style: { fontSize: '12px' } }, 'Browsers cannot speak SMTP — send via your mail client or provider.')));
        toI.focus();
      }
      win.cleanup(K.on('vault', () => scan()));
      renderBar(); renderList(); renderView(); scan();
      win.onArgs = a => { if (a && a.name) { const m = msgs.find(x => x.file === a.name); if (m) { cur = m; renderList(); renderView(); } } };
      return win;
    },
  });
})();
