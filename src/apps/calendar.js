// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Calendar: a plain planner. Events live in the vault as Calendar/events.json. Import and export .ics.
// Alarms ring only while this window is open and the vault is unlocked (browsers throttle background tabs, so they can be up to a minute late).
(() => {
  const K = SHTF, { h } = K;
  const FILE = 'Calendar/events.json', MAXEV = 5000;
  const z = n => String(n).padStart(2, '0');
  const ds = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const pd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const REPEATS = ['none', 'daily', 'weekly', 'monthly', 'yearly'];

  // Shared by Clock and Calendar: a short beep (Web Audio) — no files, no dependencies.
  let actx = null;
  K.beep = (n = 3) => {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      for (let i = 0; i < n; i++) {
        const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.35;
        o.type = 'square'; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.3);
      }
    } catch (e) { /* no audio */ }
  };
  K.ring = async (title, text) => { K.beep(4); document.body.classList.add('flash'); setTimeout(() => document.body.classList.remove('flash'), 1800); await K.ui.alert(text, title); };

  // does event e occur on date d (a Date at local midnight)?
  const occurs = (e, d) => {
    const s = pd(e.date); if (!s || d < s) return false;
    const r = e.repeat || 'none';
    if (e.until) { const u = pd(e.until); if (u && d > u) return false; }
    if (r === 'none') return ds(d) === e.date;
    if (r === 'daily') return true;
    if (r === 'weekly') return Math.round((d - s) / 864e5) % 7 === 0;
    if (r === 'monthly') return d.getDate() === s.getDate();
    if (r === 'yearly') return d.getDate() === s.getDate() && d.getMonth() === s.getMonth();
    return false;
  };
  const clean = o => {
    if (!o || typeof o !== 'object' || !pd(o.date)) return null;
    return { id: String(o.id || Math.random().toString(36).slice(2, 10)).slice(0, 40), title: String(o.title || 'Event').slice(0, 200), date: o.date, time: /^\d{2}:\d{2}$/.test(o.time || '') ? o.time : '',
      endTime: /^\d{2}:\d{2}$/.test(o.endTime || '') ? o.endTime : '', repeat: REPEATS.includes(o.repeat) ? o.repeat : 'none', until: pd(o.until) ? o.until : '',
      alarm: Number.isFinite(o.alarm) && o.alarm >= 0 && o.alarm <= 10080 ? o.alarm : null, notes: String(o.notes || '').slice(0, 5000) };
  };

  // ---- .ics (RFC 5545 subset): VEVENT with SUMMARY, DTSTART, DTEND, RRULE FREQ, DESCRIPTION
  const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsUn = s => String(s).replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  function toIcs(events) {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SHTF OS//Calendar//EN'];
    for (const e of events) {
      L.push('BEGIN:VEVENT', 'UID:' + e.id + '@shtf-os');
      const d = e.date.replace(/-/g, '');
      if (e.time) { L.push('DTSTART:' + d + 'T' + e.time.replace(':', '') + '00'); if (e.endTime) L.push('DTEND:' + d + 'T' + e.endTime.replace(':', '') + '00'); }
      else L.push('DTSTART;VALUE=DATE:' + d);
      L.push('SUMMARY:' + icsEsc(e.title)); if (e.notes) L.push('DESCRIPTION:' + icsEsc(e.notes));
      if (e.repeat !== 'none') L.push('RRULE:FREQ=' + e.repeat.toUpperCase() + (e.until ? ';UNTIL=' + e.until.replace(/-/g, '') : ''));
      if (e.alarm != null) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(e.title), 'TRIGGER:-PT' + e.alarm + 'M', 'END:VALARM');
      L.push('END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }
  function fromIcs(text) {
    const lines = []; for (const l of text.replace(/\r\n?/g, '\n').split('\n')) { if (/^[ \t]/.test(l) && lines.length) lines[lines.length - 1] += l.slice(1); else lines.push(l); }
    const out = []; let cur = null;
    for (const l of lines) {
      if (l === 'BEGIN:VEVENT') { cur = { repeat: 'none' }; continue; }
      if (l === 'END:VEVENT') { const e = cur && clean(cur); if (e) out.push(e); cur = null; continue; }
      if (!cur) continue;
      if (l === 'BEGIN:VALARM') { cur.inAlarm = true; continue; } if (l === 'END:VALARM') { cur.inAlarm = false; continue; }
      const i = l.indexOf(':'); if (i < 0) continue; const key = l.slice(0, i).split(';')[0].toUpperCase(), val = l.slice(i + 1);
      if (cur.inAlarm && key !== 'TRIGGER') continue;
      if (key === 'SUMMARY') cur.title = icsUn(val); else if (key === 'DESCRIPTION' && !cur.inAlarm) cur.notes = icsUn(val);
      else if (key === 'DTSTART' || key === 'DTEND') { const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/.exec(val); if (m) { if (key === 'DTSTART') { cur.date = `${m[1]}-${m[2]}-${m[3]}`; if (m[4]) cur.time = m[4] + ':' + m[5]; } else if (m[4]) cur.endTime = m[4] + ':' + m[5]; } }
      else if (key === 'RRULE') { const f = /FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/i.exec(val); if (f) cur.repeat = f[1].toLowerCase(); const u = /UNTIL=(\d{4})(\d{2})(\d{2})/i.exec(val); if (u) cur.until = `${u[1]}-${u[2]}-${u[3]}`; }
      else if (key === 'TRIGGER') { const t = /^-PT(\d+)M$/i.exec(val) || /^-PT(\d+)H$/i.exec(val); if (t) cur.alarm = /H$/i.test(val) ? +t[1] * 60 : +t[1]; }
    }
    return out;
  }
  K.lib = K.lib || {}; K.lib.ics = { toIcs, fromIcs };

  K.registerApp({
    id: 'calendar', name: 'Calendar', icon: 'cal', single: true, desc: 'Plan events, with repeats and alarms',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Calendar', icon: 'cal', appId: 'calendar', w: 820, h: 600, minW: 520 });
      let events = [], loaded = false, view = new Date(), selDay = new Date(), mode = 'month', timer = 0, saving = null;
      view = new Date(view.getFullYear(), view.getMonth(), 1);
      const fired = new Set();
      const body = h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } });
      const bar = h('div', { class: 'toolbar' }), main = h('div', { class: 'scroll', style: { flex: 1 } });
      win.body.append(body); body.append(bar, main);

      const save = () => { saving = (saving || Promise.resolve()).then(() => V.put(FILE, K.utf8(JSON.stringify({ v: 1, events })), 'application/json')).catch(e => K.ui.toast('Calendar not saved: ' + e.message, 'bad')); };
      const load = async () => {
        if (!(await V.ensure())) { win.close(); return; }
        try { if (V.has(FILE)) { const j = JSON.parse(K.unutf8((await V.get(FILE)).bytes)); events = (Array.isArray(j.events) ? j.events : []).map(clean).filter(Boolean).slice(0, MAXEV); } } catch (e) { K.ui.toast('Calendar file unreadable: ' + e.message, 'bad'); }
        loaded = true; draw();
      };
      const dayEvents = d => events.filter(e => occurs(e, d)).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const label = e => (e.time ? e.time + ' ' : '') + e.title;

      async function edit(e0, day) {
        const e = e0 ? { ...e0 } : { id: Math.random().toString(36).slice(2, 10), title: '', date: ds(day), time: '', endTime: '', repeat: 'none', until: '', alarm: null, notes: '' };
        const f = {
          title: h('input', { class: 'inp', value: e.title, placeholder: 'Title', maxlength: 200 }), date: h('input', { class: 'inp', type: 'date', value: e.date }),
          time: h('input', { class: 'inp', type: 'time', value: e.time }), end: h('input', { class: 'inp', type: 'time', value: e.endTime }),
          repeat: h('select', { class: 'inp' }, REPEATS.map(r => h('option', { value: r, selected: r === e.repeat }, r === 'none' ? 'Does not repeat' : r[0].toUpperCase() + r.slice(1)))),
          until: h('input', { class: 'inp', type: 'date', value: e.until }),
          alarm: h('select', { class: 'inp' }, [['', 'No alarm'], ['0', 'At start'], ['5', '5 minutes before'], ['15', '15 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']].map(([v, l]) => h('option', { value: v, selected: String(e.alarm == null ? '' : e.alarm) === v }, l))),
          notes: h('textarea', { class: 'inp', rows: 4, maxlength: 5000, placeholder: 'Notes' }, e.notes),
        };
        const row = (l, ...c) => h('div', { class: 'row', style: { alignItems: 'center', marginBottom: '6px' } }, h('span', { style: { width: '70px' } }, l), ...c);
        const content = h('div', null, row('Title', f.title), row('Date', f.date), row('Time', f.time, h('span', null, 'to'), f.end), row('Repeat', f.repeat, h('span', null, 'until'), f.until), row('Alarm', f.alarm), f.notes,
          h('div', { class: 'mut', style: { fontSize: '12px', marginTop: '6px' } }, 'Alarms ring only while Calendar is open and the vault is unlocked.'));
        const r = await K.ui.modal({ title: e0 ? 'Edit event' : 'New event', content, width: 460, cancelValue: false,
          buttons: [...(e0 ? [{ label: 'Delete', value: 'del', danger: true }] : []), { label: 'Cancel', value: false }, { label: 'Save', value: true, primary: true, validate: () => { if (!f.title.value.trim() || !pd(f.date.value)) { K.ui.toast('Title and date are required', 'warn'); return false; } return true; } }] });
        if (r === 'del') { events = events.filter(x => x.id !== e.id); save(); draw(); return; }
        if (!r) return;
        const n = clean({ id: e.id, title: f.title.value.trim(), date: f.date.value, time: f.time.value, endTime: f.end.value, repeat: f.repeat.value, until: f.until.value, alarm: f.alarm.value === '' ? null : +f.alarm.value, notes: f.notes.value });
        if (!n) return; if (!e0 && events.length >= MAXEV) return K.ui.toast('Too many events', 'warn');
        events = events.filter(x => x.id !== e.id); events.push(n); selDay = pd(n.date); view = new Date(selDay.getFullYear(), selDay.getMonth(), 1); save(); draw();
      }

      function draw() {
        K.clear(bar); K.clear(main);
        const mk = (l, fn, o = {}) => h('button', { class: 'btn sm' + (o.pri ? ' pri' : ''), onclick: fn }, l);
        bar.append(mk('‹', () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); draw(); }), mk('Today', () => { selDay = new Date(); view = new Date(selDay.getFullYear(), selDay.getMonth(), 1); draw(); }), mk('›', () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); draw(); }),
          h('b', { style: { margin: '0 10px' } }, view.toLocaleDateString([], { month: 'long', year: 'numeric' })), h('span', { class: 'sp' }),
          mk(mode === 'month' ? 'Agenda' : 'Month', () => { mode = mode === 'month' ? 'agenda' : 'month'; draw(); }), mk('New event', () => edit(null, selDay), { pri: true }),
          mk('Import .ics', importIcs), mk('Export .ics', () => { K.download('calendar.ics', K.utf8(toIcs(events)), 'text/calendar'); }));
        if (!loaded) { main.append(h('div', { class: 'center' }, 'Loading…')); return; }
        if (mode === 'agenda') return agenda();
        const first = new Date(view.getFullYear(), view.getMonth(), 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));   // weeks start Monday
        const g = h('div', { class: 'cal-grid' }); ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(x => g.append(h('div', { class: 'dow' }, x)));
        const today = ds(new Date());
        for (let i = 0; i < 42; i++) {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), evs = dayEvents(d);
          const c = h('div', { class: (d.getMonth() !== view.getMonth() ? 'oth ' : '') + (ds(d) === today ? 'today ' : '') + (ds(d) === ds(selDay) ? 'sel' : '') }, h('div', null, d.getDate()),
            ...evs.slice(0, 3).map(e => h('span', { class: 'ev', title: label(e), onclick: ev => { ev.stopPropagation(); edit(events.find(x => x.id === e.id), d); } }, label(e))), evs.length > 3 ? h('div', { class: 'mut' }, '+' + (evs.length - 3) + ' more') : null);
          c.addEventListener('click', () => { selDay = d; draw(); }); c.addEventListener('dblclick', () => edit(null, d));
          g.append(c);
        }
        main.append(g, h('div', { style: { padding: '8px 12px' } }, h('b', null, selDay.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })),
          ...(dayEvents(selDay).length ? dayEvents(selDay).map(e => h('div', { class: 'pi', style: { cursor: 'pointer' }, onclick: () => edit(events.find(x => x.id === e.id), selDay) }, label(e), e.repeat !== 'none' ? h('small', null, e.repeat) : null, e.notes ? h('small', null, e.notes.slice(0, 60)) : null)) : [h('div', { class: 'mut' }, 'Nothing planned. Double-click a day to add an event.')])));
      }
      function agenda() {
        const list = [], from = new Date(selDay.getFullYear(), selDay.getMonth(), selDay.getDate());
        for (let i = 0; i < 120; i++) { const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i); for (const e of dayEvents(d)) list.push([d, e]); }
        main.append(h('div', { style: { padding: '8px 12px' } }, list.length ? list.slice(0, 300).map(([d, e]) => h('div', { class: 'pi', style: { cursor: 'pointer' }, onclick: () => edit(events.find(x => x.id === e.id), d) }, h('b', { style: { width: '120px', display: 'inline-block' } }, d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })), label(e))) : h('div', { class: 'mut' }, 'Nothing in the next 120 days.')));
      }
      async function importIcs() {
        const fs = await V.pickFiles(); if (!fs || !fs.length) return;
        let n = 0; for (const f of fs) { if (f.file.size > 5e6) continue; const buf = new Uint8Array(await f.file.arrayBuffer()); for (const e of fromIcs(K.unutf8(buf))) { if (events.length >= MAXEV) break; e.id = Math.random().toString(36).slice(2, 10); events.push(e); n++; } }
        save(); draw(); K.ui.toast(n + ' event' + (n === 1 ? '' : 's') + ' imported', 'ok');
      }

      // alarms: check every 15 s
      const check = () => {
        if (!loaded || V.state !== 'open') return;
        const now = K.time.now(); const base = new Date(now);
        for (let k = -1; k <= 1; k++) {
          const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + k);
          for (const e of events) {
            if (e.alarm == null || !e.time || !occurs(e, d)) continue;
            const [hh, mm] = e.time.split(':').map(Number), at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm).getTime() - e.alarm * 60000, key = e.id + ds(d);
            if (now >= at && now < at + 10 * 60000 && !fired.has(key)) { fired.add(key); K.ring('Calendar', e.title + '\n' + d.toLocaleDateString() + ' ' + e.time + (e.notes ? '\n\n' + e.notes : '')); }
          }
        }
      };
      const iv = setInterval(check, 15000); win.cleanup(() => { clearInterval(iv); });
      win.cleanup(K.on('vault', () => { if (V.state === 'none') draw(); }));
      K.calendarOccurs = occurs;
      load();
      return win;
    },
  });
})();
