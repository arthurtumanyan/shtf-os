// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Writer: small rich-text editor. Own sanitiser, own .docx writer (store-only zip), print-to-PDF.
(() => {
  const K = SHTF, { h } = K;

  // ---------- sanitiser: whitelist rebuild, never trusts input markup ----------
  const OK = new Set(['P', 'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'B', 'STRONG', 'I', 'EM', 'U', 'BR']);
  const MAP = { DIV: 'P', SECTION: 'P', ARTICLE: 'P', H4: 'H3', H5: 'H3', H6: 'H3' };
  const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'HEAD', 'TITLE', 'META', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH']);
  function clean(src, dst) {
    for (const c of src.childNodes) {
      if (c.nodeType === 3) dst.append(document.createTextNode(c.nodeValue));
      else if (c.nodeType === 1) {
        let t = c.tagName; if (DROP.has(t.toUpperCase())) continue;
        t = MAP[t] || t;
        if (OK.has(t)) { const n = document.createElement(t); clean(c, n); dst.append(n); } else clean(c, dst);
      }
    }
  }
  const sanitizeHtml = (html, dst) => { const d = new DOMParser().parseFromString(html, 'text/html'); clean(d.body, dst); return dst; };

  // ---------- zip (store) + docx ----------
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files, type) {
    const parts = [], cen = []; let off = 0;
    for (const f of files) {
      const nm = K.utf8(f.name), crc = crc32(f.data), n = f.data.length;
      const lh = new Uint8Array(30 + nm.length), dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true); dv.setUint16(12, 0x21, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, n, true); dv.setUint32(22, n, true); dv.setUint16(26, nm.length, true); lh.set(nm, 30);
      const ch = new Uint8Array(46 + nm.length), cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, n, true); cv.setUint32(24, n, true); cv.setUint16(28, nm.length, true); cv.setUint32(42, off, true); ch.set(nm, 46);
      parts.push(lh, f.data); cen.push(ch); off += lh.length + n;
    }
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cen.reduce((a, c) => a + c.length, 0), true); ev.setUint32(16, off, true);
    return new Blob([...parts, ...cen, end], { type });
  }
  const esc = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  function runs(node, st, out) {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) {
        if (!c.nodeValue) continue;
        const rp = (st.b ? '<w:b/>' : '') + (st.i ? '<w:i/>' : '') + (st.u ? '<w:u w:val="single"/>' : '');
        out.push(`<w:r>${rp ? `<w:rPr>${rp}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(c.nodeValue.replace(/\n/g, ' '))}</w:t></w:r>`);
      } else if (c.nodeType === 1) {
        const t = c.tagName;
        if (t === 'BR') out.push('<w:r><w:br/></w:r>');
        else if (t === 'UL' || t === 'OL') continue; // handled by block walker
        else runs(c, { b: st.b || t === 'B' || t === 'STRONG', i: st.i || t === 'I' || t === 'EM', u: st.u || t === 'U' }, out);
      }
    }
    return out;
  }
  function blocks(root, paras, indent = 0) {
    const para = (node, style, prefix) => {
      const r = runs(node, {}, []);
      if (prefix) r.unshift(`<w:r><w:t xml:space="preserve">${esc(prefix)}</w:t></w:r>`);
      const ppr = (style ? `<w:pStyle w:val="${style}"/>` : '') + (indent ? `<w:ind w:left="${indent * 360}"/>` : '');
      paras.push(`<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${r.join('')}</w:p>`);
    };
    for (const c of root.childNodes) {
      if (c.nodeType === 3) { if (c.nodeValue.trim()) { const p = h('p'); p.append(c.cloneNode()); para(p); } continue; }
      if (c.nodeType !== 1) continue;
      const t = c.tagName;
      if (/^H[1-3]$/.test(t)) para(c, 'Heading' + t[1]);
      else if (t === 'UL' || t === 'OL') {
        let n = 0;
        for (const li of c.children) { if (li.tagName !== 'LI') continue; n++; para(li, null, t === 'UL' ? '•  ' : n + '.  '); const sub = [...li.children].filter(x => /^(UL|OL)$/.test(x.tagName)); sub.forEach(s => blocks(h('div', null, s.cloneNode(true)), paras, indent + 1)); }
      } else if (t === 'BLOCKQUOTE') para(c, 'Quote');
      else para(c);
    }
    return paras;
  }
  const styleXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/></w:pPr><w:rPr><w:i/></w:rPr></w:style></w:styles>`;
  function toDocx(root) {
    const paras = blocks(root, []);
    if (!paras.length) paras.push('<w:p/>');
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${paras.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const R = 'http://schemas.openxmlformats.org/package/2006/relationships';
    return zip([
      { name: '[Content_Types].xml', data: K.utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>') },
      { name: '_rels/.rels', data: K.utf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${R}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`) },
      { name: 'word/_rels/document.xml.rels', data: K.utf8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${R}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
      { name: 'word/document.xml', data: K.utf8(doc) },
      { name: 'word/styles.xml', data: K.utf8(styleXml) },
    ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
  const toText = root => {
    const out = [];
    const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) out.push(c.nodeValue); else if (c.nodeType === 1) { if (c.tagName === 'BR') out.push('\n'); else if (c.tagName === 'LI') { out.push('• '); walk(c); out.push('\n'); } else { walk(c); if (/^(P|H[1-3]|BLOCKQUOTE|UL|OL)$/.test(c.tagName)) out.push('\n\n'); } } } };
    walk(root); return out.join('').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  };
  K.lib = Object.assign(K.lib || {}, { zip, crc32, toDocx, sanitizeHtml, toText });

  K.registerApp({
    id: 'writer', name: 'Writer', icon: 'writer', desc: 'Word processor',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Untitled document', icon: 'writer', appId: 'writer', w: 780, h: 540, minW: 480 });
      let name = null;
      const page = h('div', { class: 'page', contentEditable: 'true', spellcheck: true });
      page.append(h('p', null, h('br')));
      const setName = n => { name = n; win.setTitle(n ? K.base(n) : 'Untitled document'); };
      const cmd = (c, v) => { page.focus(); document.execCommand(c, false, v || null); win.setDirty(true); };
      const tb = (label, title, fn, st) => h('button', { class: 'btn sm', title, style: st, onmousedown: e => e.preventDefault(), onclick: fn }, label);
      const docHtml = () => { const t = document.createElement('div'); sanitizeHtml(page.innerHTML, t); return '<!doctype html><meta charset="utf-8"><body>' + t.innerHTML + '</body>'; };
      const fresh = (html) => { K.clear(page); sanitizeHtml(html, page); if (!page.firstChild) page.append(h('p', null, h('br'))); };

      async function load(n) {
        try {
          const f = await V.get(n); const txt = K.unutf8(f.bytes);
          if (K.ext(n) === 'html' || K.ext(n) === 'wdoc') fresh(txt);
          else { K.clear(page); txt.split(/\n{2,}/).forEach(p => page.append(h('p', null, p))); }
          setName(n); win.setDirty(false);
        } catch (e) { K.ui.toast(e.message, 'bad'); }
      }
      async function save(as) {
        if (!(await V.ensure())) return false;
        let n = name;
        if (!n || as) { n = await K.ui.prompt('Save to vault', 'File name', n || 'document.wdoc'); if (!n) return false; if (!K.ext(n)) n += '.wdoc'; }
        await V.put(n, K.utf8(docHtml()), 'text/html');
        setName(n); win.setDirty(false); K.ui.toast('Saved to vault (remember to Save the vault)', 'ok'); return true;
      }
      const base = () => (name ? K.base(name).replace(/\.[^.]+$/, '') : 'document');
      async function exportAs(kind) {
        if (kind === 'docx') K.download(base() + '.docx', toDocx(page));
        else if (kind === 'txt') K.download(base() + '.txt', toText(page), 'text/plain');
        else if (kind === 'html') K.download(base() + '.html', docHtml(), 'text/html');
        else if (kind === 'pdf') {
          const pr = document.getElementById('printroot'); K.clear(pr); sanitizeHtml(page.innerHTML, pr);
          document.body.classList.add('printing');
          const done = () => { document.body.classList.remove('printing'); K.clear(pr); window.removeEventListener('afterprint', done); };
          window.addEventListener('afterprint', done); K.ui.toast('Choose “Save as PDF” in the print dialog');
          setTimeout(() => window.print(), 100);
        }
      }
      const exp = h('select', { class: 'inp', style: { width: 'auto', padding: '3px 6px' }, onchange: e => { const v = e.target.value; e.target.value = ''; if (v) exportAs(v); } },
        h('option', { value: '' }, 'Export…'), h('option', { value: 'docx' }, 'Word (.docx)'), h('option', { value: 'pdf' }, 'PDF (print)'), h('option', { value: 'txt' }, 'Plain text'), h('option', { value: 'html' }, 'HTML'));
      win.body.append(
        h('div', { class: 'toolbar' },
          tb('Open', 'Open from vault', async () => { const n = await K.pickVaultFile('Open document', ['wdoc', 'html', 'txt', 'md'], V); if (n) load(n); }),
          tb('Save', 'Save to vault (Ctrl+S)', () => save(false)), tb('Save as', 'Save as', () => save(true)), h('span', { class: 'sep' }),
          tb('B', 'Bold', () => cmd('bold'), { fontWeight: 800 }), tb('I', 'Italic', () => cmd('italic'), { fontStyle: 'italic' }), tb('U', 'Underline', () => cmd('underline'), { textDecoration: 'underline' }),
          h('span', { class: 'sep' }),
          tb('H1', 'Heading 1', () => cmd('formatBlock', 'H1')), tb('H2', 'Heading 2', () => cmd('formatBlock', 'H2')), tb('¶', 'Paragraph', () => cmd('formatBlock', 'P')), tb('❝', 'Quote', () => cmd('formatBlock', 'BLOCKQUOTE')),
          tb('• List', 'Bulleted list', () => cmd('insertUnorderedList')), tb('1. List', 'Numbered list', () => cmd('insertOrderedList')),
          h('span', { class: 'sep' }), tb('Undo', 'Undo', () => cmd('undo')), tb('Redo', 'Redo', () => cmd('redo')), h('span', { class: 'sp' }), exp),
        h('div', { class: 'paper' }, page));
      page.addEventListener('input', () => win.setDirty(true));
      page.addEventListener('paste', e => { e.preventDefault(); const t = e.clipboardData.getData('text/plain'); document.execCommand('insertText', false, t); });
      page.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(false); } });
      page.addEventListener('focus', () => { try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch (e) { /* ignore */ } }, { once: true });
      win.beforeClose = async () => !win.dirty || K.ui.confirm('Discard unsaved changes?', { ok: 'Discard', danger: true });
      win.setDirty(false);
      if (args.name) load(args.name);
      page.focus();
      return win;
    },
  });
})();
