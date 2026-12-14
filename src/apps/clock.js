// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Clock + network time. Browsers cannot send NTP (no UDP), so this asks a few HTTPS time APIs that
// allow cross-origin reads, takes the median offset (RTT-corrected), and lets you set time by hand.
(() => {
  const K = SHTF, { h } = K;
  const SOURCES = __TIME_SOURCES__;

  async function queryOne(src) {
    const t0 = performance.now(), w0 = Date.now();
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(src.url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
      const t1 = performance.now();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      let server;
      if (src.kind === 'worldtimeapi') { const j = await r.json(); server = j.unixtime != null ? j.unixtime * 1000 + (/\.(\d+)/.exec(j.utc_datetime || '') ? Math.round(parseFloat('0.' + /\.(\d+)/.exec(j.utc_datetime)[1]) * 1000) : 0) : Date.parse(j.utc_datetime); }
      else if (src.kind === 'timeapiio') { const j = await r.json(); server = Date.parse(j.dateTime.replace(/(\.\d{3})\d*$/, '$1') + 'Z'); }
      else if (src.kind === 'cftrace') { const m = /ts=([\d.]+)/.exec(await r.text()); server = m ? parseFloat(m[1]) * 1000 : NaN; }
      if (!isFinite(server)) throw new Error('unparseable');
      const rtt = t1 - t0, off = server + rtt / 2 - (w0 + rtt / 2);   // server time at reply minus local time at the same moment
      return { ok: true, offset: Math.round(server - (w0 + rtt / 2)), rtt: Math.round(rtt), host: new URL(src.url).host };
    } catch (e) { return { ok: false, host: new URL(src.url).host, err: e.name === 'AbortError' ? 'timeout' : (e.message || 'blocked / offline') }; }
    finally { clearTimeout(to); }
  }
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
  K.time.sync = async () => {
    const res = await Promise.all(SOURCES.map(queryOne));
    const good = res.filter(r => r.ok && r.rtt < 4000);
    if (good.length) { K.time.offset = median(good.map(r => r.offset)); K.time.source = good.length + ' network source' + (good.length > 1 ? 's' : ''); K.time.syncedAt = Date.now(); K.emit('time'); }
    return res;
  };

  K.registerApp({
    id: 'clock', name: 'Clock', icon: 'clock', single: true, desc: 'Time and time sync',
    open() {
      const win = K.openWindow({ title: 'Clock', icon: 'clock', appId: 'clock', w: 440, h: 560, minW: 360 });
      const NS = 'svg:';
      const hands = { h: h(NS + 'line', { x1: 100, y1: 100, x2: 100, y2: 55, stroke: '#e6edf3', 'stroke-width': 5, 'stroke-linecap': 'round' }), m: h(NS + 'line', { x1: 100, y1: 100, x2: 100, y2: 36, stroke: '#e6edf3', 'stroke-width': 3, 'stroke-linecap': 'round' }), s: h(NS + 'line', { x1: 100, y1: 112, x2: 100, y2: 28, stroke: '#f5a524', 'stroke-width': 1.6, 'stroke-linecap': 'round' }) };
      const ticks = [...Array(60)].map((_, i) => { const a = i * Math.PI / 30, big = i % 5 === 0, r1 = big ? 82 : 88; return h(NS + 'line', { x1: 100 + Math.sin(a) * r1, y1: 100 - Math.cos(a) * r1, x2: 100 + Math.sin(a) * 94, y2: 100 - Math.cos(a) * 94, stroke: big ? '#8b949e' : '#3a4350', 'stroke-width': big ? 2 : 1 }); });
      const svg = h(NS + 'svg', { viewBox: '0 0 200 200', width: 190, height: 190 }, h(NS + 'circle', { cx: 100, cy: 100, r: 97, fill: '#10151c', stroke: '#30363d', 'stroke-width': 2 }), ticks, hands.h, hands.m, hands.s, h(NS + 'circle', { cx: 100, cy: 100, r: 4, fill: '#f5a524' }));
      const big = h('div', { class: 'big-time' }), date = h('div', { class: 'mut' }), utc = h('div', { class: 'mono mut' });
      const info = h('div', { class: 'kv' }), srcs = h('div', { class: 'mono', style: { fontSize: '12px' } });
      const syncBtn = h('button', { class: 'btn pri', onclick: doSync }, 'Sync from network');
      const dt = h('input', { class: 'inp', type: 'datetime-local', step: 1 });

      const tick = () => {
        const d = new Date(K.time.now()), hh = d.getHours() % 12 + d.getMinutes() / 60, mm = d.getMinutes() + d.getSeconds() / 60, ss = d.getSeconds() + d.getMilliseconds() / 1000;
        hands.h.setAttribute('transform', `rotate(${hh * 30} 100 100)`); hands.m.setAttribute('transform', `rotate(${mm * 6} 100 100)`); hands.s.setAttribute('transform', `rotate(${ss * 6} 100 100)`);
        big.textContent = d.toLocaleTimeString([], { hour12: false });
        date.textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + (Intl.DateTimeFormat().resolvedOptions().timeZone || '');
        utc.textContent = 'UTC ' + d.toISOString().replace('T', ' ').slice(0, 19);
      };
      const drawInfo = () => {
        K.clear(info);
        const off = K.time.offset;
        info.append(h('b', null, 'Source'), h('span', null, K.time.source), h('b', null, 'Device clock'), h('span', null, new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'),
          h('b', null, 'Correction'), h('span', { class: off ? 'warn' : '' }, (off >= 0 ? '+' : '') + (off / 1000).toFixed(3) + ' s applied'), h('b', null, 'Last sync'), h('span', null, K.time.syncedAt ? new Date(K.time.syncedAt).toLocaleTimeString() : 'never'));
      };
      async function doSync() {
        syncBtn.disabled = true; K.clear(srcs).append('Contacting time sources…');
        const res = await K.time.sync();
        K.clear(srcs);
        res.forEach(r => srcs.append(h('div', { class: r.ok ? 'ok' : 'bad' }, `${r.ok ? '✓' : '✗'} ${r.host}  ${r.ok ? `offset ${r.offset} ms · rtt ${r.rtt} ms` : r.err}`)));
        if (!res.some(r => r.ok)) srcs.append(h('div', { class: 'warn', style: { marginTop: '6px' } }, 'No network source answered. Use “Set from a trusted clock” below (phone, watch, radio time signal).'));
        syncBtn.disabled = false; drawInfo();
      }
      const setManual = () => {
        if (!dt.value) return; const target = new Date(dt.value).getTime(); if (!isFinite(target)) return;
        K.time.offset = target - Date.now(); K.time.source = 'set by hand'; K.time.syncedAt = Date.now(); K.emit('time'); drawInfo(); tick(); K.ui.toast('Time set from your input', 'ok');
      };
      win.body.append(h('div', { class: 'clockwrap' }, svg, big, date, utc,
        h('div', { class: 'row' }, syncBtn, h('button', { class: 'btn', onclick: () => { K.time.offset = 0; K.time.source = 'device clock'; K.time.syncedAt = 0; drawInfo(); tick(); } }, 'Use device clock')),
        h('div', { class: 'card' }, info), h('div', { class: 'card' }, srcs.childNodes.length ? srcs : srcs),
        h('div', { class: 'card' }, h('div', { class: 'mut', style: { marginBottom: '6px' } }, 'Set from a trusted clock (works offline). Enter the correct LOCAL date and time:'), h('div', { class: 'row' }, dt, h('button', { class: 'btn', onclick: setManual }, 'Set')),
          h('div', { class: 'mut', style: { fontSize: '12px', marginTop: '8px' } }, 'Why this matters: authenticator codes and certificate checks fail when the clock is wrong — common on recovery machines. Browsers cannot speak NTP, so network time uses HTTPS time APIs (accuracy ≈ ±0.2 s).'))));
      dt.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19);
      drawInfo(); tick(); const iv = setInterval(tick, 200); win.cleanup(() => clearInterval(iv));
      win.cleanup(K.on('time', () => { drawInfo(); }));
      return win;
    },
  });
})();
