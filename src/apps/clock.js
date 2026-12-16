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
    open(args = {}) {
      const V = K.vaultFor(args);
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
      const clockPane = h('div', { class: 'clockwrap' }, svg, big, date, utc,
        h('div', { class: 'row' }, syncBtn, h('button', { class: 'btn', onclick: () => { K.time.offset = 0; K.time.source = 'device clock'; K.time.syncedAt = 0; drawInfo(); tick(); } }, 'Use device clock')),
        h('div', { class: 'card' }, info), h('div', { class: 'card' }, srcs.childNodes.length ? srcs : srcs),
        h('div', { class: 'card' }, h('div', { class: 'mut', style: { marginBottom: '6px' } }, 'Set from a trusted clock (works offline). Enter the correct LOCAL date and time:'), h('div', { class: 'row' }, dt, h('button', { class: 'btn', onclick: setManual }, 'Set')),
          h('div', { class: 'mut', style: { fontSize: '12px', marginTop: '8px' } }, 'Why this matters: authenticator codes and certificate checks fail when the clock is wrong — common on recovery machines. Browsers cannot speak NTP, so network time uses HTTPS time APIs (accuracy ≈ ±0.2 s).')));

      // ---------------- Stopwatch / Timer / Alarm tabs
      const mm = ms => { const t = Math.floor(ms / 1000), hh = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60; return (hh ? z(hh) + ':' : '') + z(m) + ':' + z(sec); };
      const z = n => String(n).padStart(2, '0');
      // stopwatch
      let swStart = 0, swAcc = 0, swRun = false; const laps = [];
      const swOut = h('div', { class: 'bigtime' }, '00:00.0'), swLaps = h('div', { class: 'mono', style: { fontSize: '13px', maxHeight: '220px', overflow: 'auto' } });
      const swNow = () => swAcc + (swRun ? performance.now() - swStart : 0);
      const fmtSw = ms => mm(ms) + '.' + Math.floor(ms / 100) % 10;
      const swGo = h('button', { class: 'btn pri', onclick: () => { if (swRun) { swAcc = swNow(); swRun = false; } else { swStart = performance.now(); swRun = true; } swGo.textContent = swRun ? 'Stop' : 'Start'; } }, 'Start');
      const swLap = h('button', { class: 'btn', onclick: () => { if (!swRun && !swAcc) return; laps.unshift(swNow()); if (laps.length > 200) laps.pop(); drawLaps(); } }, 'Lap');
      const swReset = h('button', { class: 'btn', onclick: () => { swRun = false; swAcc = 0; laps.length = 0; swGo.textContent = 'Start'; swOut.textContent = fmtSw(0); drawLaps(); } }, 'Reset');
      const drawLaps = () => { K.clear(swLaps); laps.forEach((t, i) => swLaps.append(h('div', null, `#${laps.length - i}  ${fmtSw(t)}  (+${fmtSw(t - (laps[i + 1] || 0))})`))); };
      const swPane = h('div', { class: 'clockwrap' }, swOut, h('div', { class: 'row' }, swGo, swLap, swReset), swLaps);
      // timer
      let tmEnd = 0, tmLeft = 0, tmRun = false;
      const tmOut = h('div', { class: 'bigtime' }, '00:05:00');
      const tmH = h('input', { class: 'inp', type: 'number', min: 0, max: 99, value: 0, style: { width: '64px' }, 'aria-label': 'Hours' }), tmM = h('input', { class: 'inp', type: 'number', min: 0, max: 59, value: 5, style: { width: '64px' }, 'aria-label': 'Minutes' }), tmS = h('input', { class: 'inp', type: 'number', min: 0, max: 59, value: 0, style: { width: '64px' }, 'aria-label': 'Seconds' });
      const tmLabel = h('input', { class: 'inp', placeholder: 'Label (optional)', maxlength: 60 });
      const tmTotal = () => ((+tmH.value || 0) * 3600 + (+tmM.value || 0) * 60 + (+tmS.value || 0)) * 1000;
      const tmShow = () => { const r = tmRun ? Math.max(0, tmEnd - performance.now()) : (tmLeft || tmTotal()); tmOut.textContent = (r >= 3600000 ? '' : '00:') + mm(r).padStart(8, '0').slice(-8); };
      const tmGo = h('button', { class: 'btn pri', onclick: () => { if (tmRun) { tmLeft = Math.max(0, tmEnd - performance.now()); tmRun = false; tmGo.textContent = 'Resume'; return; } const d = tmLeft || tmTotal(); if (d <= 0) return; tmEnd = performance.now() + d; tmRun = true; tmGo.textContent = 'Pause'; } }, 'Start');
      const tmReset = h('button', { class: 'btn', onclick: () => { tmRun = false; tmLeft = 0; tmGo.textContent = 'Start'; tmShow(); } }, 'Reset');
      [tmH, tmM, tmS].forEach(e => e.addEventListener('input', () => { if (!tmRun) { tmLeft = 0; tmShow(); } }));
      const tmPane = h('div', { class: 'clockwrap' }, tmOut, h('div', { class: 'row' }, tmH, 'h', tmM, 'm', tmS, 's'), tmLabel, h('div', { class: 'row' }, tmGo, tmReset),
        h('div', { class: 'row' }, ...[[1, 'm'], [5, 'm'], [10, 'm'], [30, 'm']].map(([n]) => h('button', { class: 'btn sm', onclick: () => { tmH.value = 0; tmM.value = n; tmS.value = 0; tmRun = false; tmLeft = 0; tmGo.textContent = 'Start'; tmShow(); } }, n + ' min'))),
        h('div', { class: 'mut', style: { fontSize: '12px' } }, 'The timer rings while this window is open. Browsers may delay background tabs by up to a minute.'));
      // alarms (kept in the vault: Clock/alarms.json)
      const AFILE = 'Clock/alarms.json'; let alarms = [], alLoaded = false, alSaving = null; const alFired = new Set();
      const alSave = () => { alSaving = (alSaving || Promise.resolve()).then(() => V.put(AFILE, K.utf8(JSON.stringify({ v: 1, alarms })), 'application/json')).catch(e => K.ui.toast('Alarms not saved: ' + e.message, 'bad')); };
      const alList = h('div'), alTime = h('input', { class: 'inp', type: 'time', value: '07:00' }), alLabel = h('input', { class: 'inp', placeholder: 'Label', maxlength: 60 });
      const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], dayBoxes = DAYS.map(d => h('input', { type: 'checkbox', 'aria-label': d }));
      const alDraw = () => {
        K.clear(alList);
        if (V.state !== 'open') { alList.append(h('div', { class: 'mut' }, 'Unlock a vault to keep alarms. They are stored encrypted inside it.'), h('button', { class: 'btn', onclick: async () => { if (await V.ensure()) alLoad(); } }, 'Unlock / choose vault')); return; }
        if (!alarms.length) alList.append(h('div', { class: 'mut' }, 'No alarms.'));
        alarms.forEach(a => alList.append(h('div', { class: 'row', style: { alignItems: 'center' } }, h('input', { type: 'checkbox', checked: a.on, 'aria-label': 'On', onchange: e => { a.on = e.target.checked; alSave(); } }), h('b', null, a.time), h('span', null, a.label || ''),
          h('span', { class: 'mut' }, a.days.length ? a.days.map(d => DAYS[d]).join(' ') : 'once'), h('button', { class: 'btn sm', onclick: () => { alarms = alarms.filter(x => x !== a); alSave(); alDraw(); } }, 'Delete'))));
      };
      const alLoad = async () => {
        if (V.state !== 'open') { alDraw(); return; }
        try { if (V.has(AFILE)) { const j = JSON.parse(K.unutf8((await V.get(AFILE)).bytes)); alarms = (Array.isArray(j.alarms) ? j.alarms : []).filter(a => a && /^\d{2}:\d{2}$/.test(a.time)).slice(0, 50).map(a => ({ id: String(a.id || Math.random().toString(36).slice(2, 8)), time: a.time, label: String(a.label || '').slice(0, 60), days: (Array.isArray(a.days) ? a.days : []).filter(d => d >= 0 && d <= 6), on: a.on !== false })); } } catch (e) { /* ignore */ }
        alLoaded = true; alDraw();
      };
      const alPane = h('div', { class: 'clockwrap', style: { alignItems: 'stretch', padding: '10px 14px' } }, h('div', { class: 'row' }, alTime, alLabel), h('div', { class: 'row' }, ...DAYS.map((d, i) => h('label', { class: 'chk' }, dayBoxes[i], d))),
        h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: async () => { if (!(await V.ensure())) return; if (alarms.length >= 50 || !alTime.value) return; alarms.push({ id: Math.random().toString(36).slice(2, 8), time: alTime.value, label: alLabel.value, days: dayBoxes.map((b, i) => b.checked ? i : -1).filter(i => i >= 0), on: true }); alSave(); alDraw(); } }, 'Add alarm'),
          h('span', { class: 'mut', style: { fontSize: '12px' } }, 'Ring only while Clock is open and the vault is unlocked.')), alList);
      const alCheck = () => {
        if (!alLoaded || V.state !== 'open') return;
        const now = new Date(K.time.now()), key = `${now.getFullYear()}${now.getMonth()}${now.getDate()}`, dow = (now.getDay() + 6) % 7, cur = z(now.getHours()) + ':' + z(now.getMinutes());
        for (const a of alarms) {
          if (!a.on || a.time !== cur || (a.days.length && !a.days.includes(dow)) || alFired.has(a.id + key + cur)) continue;
          alFired.add(a.id + key + cur); if (!a.days.length) { a.on = false; alSave(); alDraw(); }
          K.ring('Alarm', (a.label || 'Alarm') + ' — ' + a.time);
        }
      };
      // tabs
      const panes = { Clock: clockPane, Stopwatch: swPane, Timer: tmPane, Alarm: alPane }, tabBtns = {};
      const show = n => { for (const k in panes) { panes[k].style.display = k === n ? '' : 'none'; tabBtns[k].classList.toggle('pri', k === n); } };
      const tabs = h('div', { class: 'tabs', role: 'tablist' }, ...Object.keys(panes).map(k => (tabBtns[k] = h('button', { class: 'btn sm', role: 'tab', onclick: () => show(k) }, k))));
      win.body.append(h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } }, tabs, h('div', { class: 'scroll', style: { flex: 1 } }, clockPane, swPane, tmPane, alPane)));
      show('Clock'); tmShow(); alDraw();
      const fast = setInterval(() => {
        if (swRun || swAcc) swOut.textContent = fmtSw(swNow());
        if (tmRun) { tmShow(); if (performance.now() >= tmEnd) { tmRun = false; tmLeft = 0; tmGo.textContent = 'Start'; tmShow(); K.ring('Timer', (tmLabel.value || 'Timer') + ' finished'); } }
      }, 100);
      const slow = setInterval(alCheck, 5000);
      win.cleanup(() => { clearInterval(fast); clearInterval(slow); });
      win.cleanup(K.on('vault', () => { alLoad(); }));
      alLoad();
      dt.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19);
      drawInfo(); tick(); const iv = setInterval(tick, 200); win.cleanup(() => clearInterval(iv));
      win.cleanup(K.on('time', () => { drawInfo(); }));
      return win;
    },
  });
})();
