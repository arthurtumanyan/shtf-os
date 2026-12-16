// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Search across every UNLOCKED vault: file names (instant) and the text inside text-like files.
// The text index lives in memory only, is built on demand, is dropped when a vault locks or changes,
// and nothing is ever written to disk or to the vault.
(() => {
  const K = SHTF;
  const TEXT = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'css', 'js', 'mjs', 'py', 'php', 'sh', 'bas', 'ini', 'conf', 'yml', 'yaml', 'toml', 'log', 'eml', 'ics', 'vcf', 'wdoc', 'chk', 'svg']);
  const MAX_FILE = 1e6, MAX_TOTAL = 30e6;
  const cache = new Map();   // vault.id -> { ver, docs: Map(name -> text), bytes, done, running }

  const norm = q => String(q || '').trim().toLowerCase();
  const openVaults = () => K.vaults.filter(v => v.state === 'open');

  // File names: every word must appear in the path (any order), case-insensitive.
  function names(q, limit = 12) {
    const words = norm(q).split(/\s+/).filter(Boolean); if (!words.length) return [];
    const out = [];
    for (const v of openVaults()) for (const f of v.list()) {
      const n = f.name.toLowerCase();
      if (words.every(w => n.includes(w)) && !/^system\//i.test(f.name)) { out.push({ vault: v, name: f.name, size: f.size, mtime: f.mtime }); if (out.length >= limit) return out; }
    }
    return out;
  }

  async function index(v, cancelled) {
    let c = cache.get(v.id);
    if (!c || c.ver !== v.recs.length) { c = { ver: v.recs.length, docs: new Map(), bytes: 0, done: false }; cache.set(v.id, c); }
    if (c.done) return c;
    for (const f of v.list()) {
      if (cancelled && cancelled()) return c;
      if (c.docs.has(f.name) || !TEXT.has(K.ext(f.name)) || f.size > MAX_FILE || /^system\//i.test(f.name)) continue;
      if (c.bytes + f.size > MAX_TOTAL) break;
      try { const d = await v.get(f.name); c.docs.set(f.name, K.unutf8(d.bytes)); c.bytes += f.size; } catch (e) { /* skip unreadable */ }
      if (c.docs.size % 20 === 0) await new Promise(r => setTimeout(r, 0));
    }
    if (!(cancelled && cancelled())) c.done = true;
    return c;
  }

  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function snippet(text, m) {
    const a = Math.max(0, m.index - 28), b = Math.min(text.length, m.index + m[0].length + 48);
    return (a ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ').trim() + (b < text.length ? '…' : '');
  }

  // Text inside files: matches the phrase, case-insensitive. Returns up to `limit` hits across all open vaults.
  async function contents(q, limit = 8, cancelled) {
    q = norm(q); if (q.length < 2) return [];
    const re = new RegExp(esc(q), 'i'), out = [];
    for (const v of openVaults()) {
      const c = await index(v, cancelled);
      if (cancelled && cancelled()) return out;
      for (const [name, text] of c.docs) {
        const m = re.exec(text);
        if (m) { out.push({ vault: v, name, snippet: snippet(text, m) }); if (out.length >= limit) return out; }
      }
    }
    return out;
  }

  K.search = { names, contents, drop() { cache.clear(); } };
  K.on('vault', v => { if (v && v.state !== 'open') cache.delete(v.id); });
})();
