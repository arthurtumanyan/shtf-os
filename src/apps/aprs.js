// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// APRS. Optional and user-initiated: nothing connects until you press Poll / Send.
// Talks to an APRS-IS server over WebSocket (no proxy needed if the server offers it). Needs internet.
// Sends only what you confirm. APRS packets are PUBLIC: anyone can see them on aprs.fi and similar sites.
// Transmitting requires an amateur radio licence and your own callsign.
(() => {
  const K = SHTF, { h } = K;
  const CFG = __APRS__;                          // { servers: [...], net: bool } fixed at build time
  const A = K.aprs = {};
  const VERS = 'SHTF-OS __VERSION__';
  const TOCALL = 'APZSHT';                       // APZ... = experimental, unregistered software
  const MAXMSG = 67;                             // APRS message text limit

  // ---------- pure helpers (also used by the tests) ----------
  const CALL_RE = /^[A-Z0-9]{3,6}(-([0-9]|1[0-5]))?$/;
  const ADDR_RE = /^[A-Z0-9][A-Z0-9-]{0,8}$/;
  A.normCall = s => String(s || '').trim().toUpperCase();
  A.validCall = s => CALL_RE.test(A.normCall(s));
  // APRS-IS passcode: derived from the callsign without SSID. It is an identity check, not a secret.
  A.passcode = call => {
    const c = A.normCall(call).split('-')[0]; let hash = 0x73e2;
    for (let i = 0; i < c.length; i += 2) { hash ^= c.charCodeAt(i) << 8; if (i + 1 < c.length) hash ^= c.charCodeAt(i + 1); }
    return hash & 0x7fff;
  };
  const b91 = (n, len) => { let s = ''; for (let i = len - 1; i >= 0; i--) { const p = Math.pow(91, i), d = Math.floor(n / p); n -= d * p; s += String.fromCharCode(33 + d); } return s; };
  const unb91 = s => { let n = 0; for (const ch of s) n = n * 91 + (ch.charCodeAt(0) - 33); return n; };
  // Compressed ("compact") position: table + 4 lat + 4 lon + symbol + 3 bytes (no course/speed). 13 bytes instead of 19.
  A.compress = (lat, lon, tbl, code) => tbl + b91(Math.floor(380926 * (90 - lat)), 4) + b91(Math.floor(190463 * (180 + lon)), 4) + code + ' !!';
  A.uncompressed = (lat, lon, tbl, code) => {
    const f = (v, dd, pos, neg) => { const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60; let mm = m.toFixed(2); let dd2 = d; if (mm === '60.00') { mm = '00.00'; dd2++; } return String(dd2).padStart(dd, '0') + mm.padStart(5, '0') + (v >= 0 ? pos : neg); };
    return f(lat, 2, 'N', 'S') + tbl + f(lon, 3, 'E', 'W') + code;
  };
  A.positionPayload = (lat, lon, { tbl = '/', code = '-', comment = '', compact = true, msgcap = true } = {}) =>
    (msgcap ? '=' : '!') + (compact ? A.compress(lat, lon, tbl, code) : A.uncompressed(lat, lon, tbl, code)) + comment;
  A.messagePayload = (to, text, id) => ':' + A.normCall(to).padEnd(9, ' ') + ':' + text + (id ? '{' + id : '');
  A.packet = (call, payload) => `${A.normCall(call)}>${TOCALL},TCPIP*:${payload}`;
  const printable = s => /^[\x20-\x7e]*$/.test(s);

  // ---------- audio: AX.25 UI frame -> HDLC -> Bell 202 AFSK (1200 baud, 1200/2200 Hz) ----------
  // Used to play a packet through the speaker so it can be sent by keying a radio by hand (crude but it works).
  A.crc16 = bytes => { let c = 0xffff; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0x8408 : c >>> 1; } return (~c) & 0xffff; };
  const PATH_RE = /^[A-Z0-9]{1,6}(-([0-9]|1[0-5]))?$/;
  A.normPath = p => String(p == null ? 'WIDE1-1,WIDE2-1' : p).toUpperCase().split(',').map(x => x.trim()).filter(Boolean);
  A.validPath = p => { const l = A.normPath(p); return l.length <= 8 && l.every(x => PATH_RE.test(x)); };
  const axAddr = (s, last, cmd) => {
    const m = /^([A-Z0-9]{1,6})(?:-(\d{1,2}))?$/.exec(String(s).toUpperCase()); if (!m || (m[2] && +m[2] > 15)) throw new Error('Bad address: ' + s);
    const o = []; for (let i = 0; i < 6; i++) o.push((m[1].charCodeAt(i) || 32) << 1);
    o.push((cmd ? 0xe0 : 0x60) | ((+m[2] || 0) << 1) | (last ? 1 : 0)); return o;
  };
  A.rfPacket = (call, payload, path) => `${A.normCall(call)}>${[TOCALL].concat(A.normPath(path)).join(',')}:${payload}`;
  A.ax25 = (call, payload, path) => {
    const digis = A.normPath(path); if (!A.validPath(path)) throw new Error('The digipeater path is not valid (for example WIDE1-1,WIDE2-1)');
    if (!A.validCall(call)) throw new Error('Bad callsign');
    const f = [...axAddr(TOCALL, false, true), ...axAddr(A.normCall(call), !digis.length, false)];
    digis.forEach((d, i) => f.push(...axAddr(d, i === digis.length - 1, false)));
    f.push(0x03, 0xf0);
    for (const ch of String(payload)) { const c = ch.charCodeAt(0); if (c > 255) throw new Error('Packet text must be plain ASCII'); f.push(c); }
    if (f.length > 330) throw new Error('Packet too long');
    const fcs = A.crc16(f); f.push(fcs & 255, fcs >> 8); return Uint8Array.from(f);
  };
  A.hdlcBits = (frame, pre, post) => {
    const bits = [], flag = [0, 1, 1, 1, 1, 1, 1, 0]; let ones = 0;
    for (let i = 0; i < pre; i++) bits.push(...flag);
    for (const byte of frame) for (let i = 0; i < 8; i++) { const b = (byte >> i) & 1; bits.push(b); if (b) { if (++ones === 5) { bits.push(0); ones = 0; } } else ones = 0; }
    for (let i = 0; i < post; i++) bits.push(...flag); return bits;
  };
  // NRZI + continuous-phase AFSK. bit 0 = change tone, bit 1 = keep tone. Starts on the mark tone (1200 Hz).
  A.afsk = (bits, rate, amp = 0.7) => {
    const spb = rate / 1200, out = new Float32Array(Math.ceil(bits.length * spb) + 1); let ph = 0, space = false, k = 0;
    for (let i = 0; i < bits.length; i++) {
      if (!bits[i]) space = !space; const w = 2 * Math.PI * (space ? 2200 : 1200) / rate, end = Math.round((i + 1) * spb);
      for (; k < end; k++) { out[k] = Math.sin(ph) * amp; ph += w; if (ph > 6.283185307179586) ph -= 6.283185307179586; }
    }
    return out;
  };
  // Complete audio for one packet: silence, TX-delay flags, frame, a few closing flags, silence.
  A.audio = (call, payload, { path, rate = 22050, delayMs = 400, amp = 0.7 } = {}) => {
    const frame = A.ax25(call, payload, path), pre = Math.max(8, Math.min(200, Math.ceil(delayMs * 0.15))), body = A.afsk(A.hdlcBits(frame, pre, 4), rate, amp);
    const lead = Math.round(rate * 0.25), tail = Math.round(rate * 0.15), o = new Float32Array(lead + body.length + tail); o.set(body, lead); return { samples: o, frame, seconds: o.length / rate };
  };
  A.wav = (f32, rate) => {
    const n = f32.length, b = new Uint8Array(44 + n * 2), dv = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i])) * 32767, true); return b;
  };

  // Parse one TNC2/APRS-IS line: FROM>TO,PATH:payload
  A.parse = line => {
    const m = /^([^>\s]+)>([^:]*):(.*)$/s.exec(String(line).trim()); if (!m) return null;
    const via = m[2].split(','); const r = { from: m[1], to: via[0], path: via.slice(1).join(','), payload: m[3], raw: String(line).trim(), kind: 'other', info: '' };
    const p = m[3], t = p[0];
    if (t === ':') {
      const mm = /^:(.{9}):(.*)$/s.exec(p);
      if (mm) { r.kind = 'message'; r.addressee = mm[1].trim().toUpperCase(); let text = mm[2], id = ''; const ix = text.lastIndexOf('{'); if (ix >= 0 && /^[A-Za-z0-9]{1,5}\}?/.test(text.slice(ix + 1))) { id = text.slice(ix + 1).replace(/\}.*$/, ''); text = text.slice(0, ix); } r.text = text; r.id = id;
        const ak = /^(ack|rej)([A-Za-z0-9]{1,5})$/.exec(text); if (ak) { r.ctl = ak[1]; r.ctlId = ak[2]; }
        r.info = `to ${r.addressee}: ${text}${id ? ' {' + id : ''}`; return r; }
    }
    if (t === '>') { r.kind = 'status'; r.info = p.slice(1); return r; }
    if (t === '`' || t === "'") { r.kind = 'mic-e'; r.info = 'Mic-E position (not decoded here)'; return r; }
    if (t === ';') { r.kind = 'object'; r.info = p.slice(1, 10).trim() + ' ' + p.slice(10).replace(/^[*_]/, '').slice(0, 60); return r; }
    if (t === '_') { r.kind = 'weather'; r.info = wx(p); return r; }
    if ('!=/@'.includes(t)) {
      let body = p.slice(1); if (t === '/' || t === '@') body = body.slice(7);
      let lat, lon, sym = '', comment = '';
      if (/^\d/.test(body)) {
        const u = /^(\d{2})(\d{2}\.\d{2})([NS])(.)(\d{3})(\d{2}\.\d{2})([EW])(.)(.*)$/s.exec(body);
        if (u) { lat = (+u[1] + +u[2] / 60) * (u[3] === 'S' ? -1 : 1); lon = (+u[5] + +u[6] / 60) * (u[7] === 'W' ? -1 : 1); sym = u[4] + u[8]; comment = u[9]; }
      } else if (body.length >= 13) {
        lat = 90 - unb91(body.slice(1, 5)) / 380926; lon = -180 + unb91(body.slice(5, 9)) / 190463; sym = body[0] + body[9]; comment = body.slice(13);
      }
      if (lat != null && isFinite(lat) && isFinite(lon)) { r.kind = 'position'; r.lat = lat; r.lon = lon; r.symbol = sym; r.comment = comment; r.info = `${lat.toFixed(4)}, ${lon.toFixed(4)}  ${comment}${/_/.test(sym[1] || '') ? '  ' + wx(comment) : ''}`.trim(); return r; }
    }
    r.info = p.slice(0, 80); return r;
  };
  function wx(s) {
    const o = []; let m;
    if ((m = /(\d{3}|\.\.\.)\/(\d{3}|\.\.\.)/.exec(s)) && m[1] !== '...') o.push(`wind ${+m[1]}° ${+m[2]} mph`); else if ((m = /c(\d{3})s(\d{3})/.exec(s))) o.push(`wind ${+m[1]}° ${+m[2]} mph`);
    if ((m = /g(\d{3})/.exec(s))) o.push(`gust ${+m[1]} mph`);
    if ((m = /t(-?\d{2,3})/.exec(s))) o.push(`${+m[1]} °F`);
    if ((m = /h(\d{2})/.exec(s))) o.push(`humidity ${+m[1] === 0 ? 100 : +m[1]}%`);
    if ((m = /b(\d{5})/.exec(s))) o.push(`${(+m[1] / 10).toFixed(1)} hPa`);
    return o.join(', ');
  }

  // ---------- one-shot APRS-IS session over WebSocket ----------
  // Send: login first; once the server answers the login, the packet goes out as its OWN frame (a packet in the login frame is
  // read as a login command and ignored). If the server never answers the login, the packet is sent anyway after 5 s.
  // Poll: login with a filter, then listen for listenMs. Always closes the socket. res.log holds every frame, for the Server log.
  A.run = ({ url, call, pass, filter, packet, listenMs = 0 }) => new Promise(resolve => {
    const res = { ok: false, verified: false, denied: false, logresp: '', server: '', lines: [], log: [], frames: 0, error: '' };
    let ws, done = false, opened = false; const timers = [];
    const login = `user ${call} pass ${pass} vers ${VERS}${filter ? ' filter ' + filter : ''}`;
    const finish = err => { if (done) return; done = true; timers.forEach(clearTimeout); if (err) res.error = err; res.ok = !res.error && !res.denied; try { ws && ws.close(); } catch (e) { /* ignore */ } resolve(res); };
    try { ws = new WebSocket(url); } catch (e) { return finish('Could not open ' + url + ': ' + e.message); }
    res.log.push('> ' + login.replace(/pass \S+/, 'pass ' + pass));
    let sentPkt = false;
    const sendPkt = () => { if (sentPkt || !packet || done) return; sentPkt = true; res.log.push('> ' + packet); ws.send(packet + '\r\n'); timers.push(setTimeout(() => finish(), 2500)); };
    timers.push(setTimeout(() => finish(opened ? '' : 'The connection did not open (timed out).'), 20000 + listenMs));
    ws.binaryType = 'arraybuffer';
    ws.onerror = () => finish('Connection failed. Check the server address and your internet connection.');
    ws.onclose = () => finish();
    ws.onopen = () => {
      opened = true;
      ws.send(login + '\r\n');
      if (packet) timers.push(setTimeout(sendPkt, 5000)); else timers.push(setTimeout(() => finish(), listenMs));
    };
    ws.onmessage = ev => {
      const text = typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data);   // the server sends binary frames
      for (const line of text.split(/\r?\n/)) {
        if (!line) continue; res.frames++; res.log.push('< ' + line);
        if (line[0] === '#') {
          if (/logresp/i.test(line)) {
            res.logresp = line; res.verified = /\bverified\b/i.test(line) && !/unverified/i.test(line); res.denied = !res.verified; const sv = /server\s+(\S+)/i.exec(line); if (sv) res.server = sv[1].replace(/[,;]$/, '');
            if (res.denied && packet) finish('The server did not accept the passcode for ' + call + '. The packet will have been ignored.');
            else if (packet) sendPkt();
          }
        } else res.lines.push(line);
      }
    };
  });

  // ---------- settings ----------
  const defaults = () => ({ call: '', server: CFG.servers[0] || '', tbl: '/', code: '-', comment: 'SHTF OS', compact: true, msgcap: true, listenSecs: 20, n: 1, loc: '', path: 'WIDE1-1,WIDE2-1', delay: 400 });
  const cfg = () => { const c = Object.assign(defaults(), K.settings.aprs || {}); if (!Number.isFinite(c.n) || c.n < 1 || c.n > 999) c.n = 1; return c; };
  const store = patch => { K.settings.aprs = Object.assign(cfg(), patch); if (K.saveSettings) K.saveSettings(); };
  A.serverAllowed = u => { try { const x = new URL(u); if (!/^wss?:$/.test(x.protocol)) return false; return CFG.servers.includes(u) || CFG.net; } catch (e) { return false; } };
  A.allowedServers = () => ({ servers: CFG.servers.slice(), net: CFG.net });

  const SYMS = [['House', '/', '-'], ['Car', '/', '>'], ['Person', '/', '['], ['Boat', '/', 's'], ['Antenna / base', '/', 'r'], ['Weather station', '/', '_']];
  const esc = s => '"' + String(s).replace(/"/g, '""') + '"';
  const hhmm = t => new Date(t).toISOString().slice(11, 19) + 'Z';

  K.registerApp({
    id: 'aprs', name: 'APRS', icon: 'radio', single: true, desc: 'APRS-IS messages & position (needs internet)',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'APRS', icon: 'radio', appId: 'aprs', w: 760, h: 700, minW: 480 });
      let busy = false, autoTimer = null, inbox = [], sent = [], tab = 'send';
      const input = (ph, w, v) => h('input', { class: 'inp', placeholder: ph, spellcheck: false, autocomplete: 'off', style: w ? { width: w } : { flex: 1, minWidth: '120px' }, value: v || '' });
      const c0 = cfg();
      const callI = input('Your callsign (e.g. M0ABC-7)', '190px', c0.call);
      const passL = h('span', { class: 'mono mut' });
      const srvI = input('wss://host:port', '', c0.server); srvI.setAttribute('list', 'aprssrv');
      const srvDL = h('datalist', { id: 'aprssrv' }, ...CFG.servers.map(s => h('option', { value: s })));
      const status = h('div', { class: 'mut', style: { fontSize: '12px', margin: '6px 0', minHeight: '18px' } });
      const licence = h('input', { type: 'checkbox' });
      const say = (node, cls) => K.clear(status).append(h('span', { class: cls || '' }, node));

      const myCall = () => A.normCall(callI.value);
      const updPass = () => { const c = myCall(); K.clear(passL).append(A.validCall(c) ? 'APRS-IS passcode: ' + A.passcode(c) : 'Enter a valid callsign (letters/digits, optional -SSID 0-15)'); };
      callI.addEventListener('input', () => { updPass(); store({ call: myCall() }); updateAll(); });
      srvI.addEventListener('change', () => { store({ server: srvI.value.trim() }); });

      function ready(needLicence) {
        const c = myCall(); if (!A.validCall(c)) { say('Enter your callsign first.', 'bad'); return null; }
        const u = srvI.value.trim(); if (!A.serverAllowed(u)) { say(CFG.net ? 'The server must be a ws:// or wss:// address.' : `That server is not allowed in this build. Allowed: ${CFG.servers.join(', ')}. Rebuild with --aprs-server=wss://HOST:PORT or use the net build.`, 'bad'); return null; }
        if (needLicence && !licence.checked) { say('Tick the licence box first: transmitting needs a licensed callsign that is yours.', 'bad'); return null; }
        return { call: c, pass: A.passcode(c), url: u };
      }

      // ---------- SEND ----------
      const toI = input('To callsign', '150px'), msgI = h('input', { class: 'inp', maxlength: MAXMSG, placeholder: `Message (max ${MAXMSG} characters)`, style: { flex: 1, minWidth: '200px' } });
      const cnt = h('span', { class: 'mut', style: { fontSize: '11px' } });
      const locI = input('Locator (IO94tg), lat,lon, airport or city', '', c0.loc), comI = h('input', { class: 'inp', maxlength: 43, placeholder: 'Comment (max 43)', value: c0.comment, style: { flex: 1, minWidth: '160px' } });
      const symS = h('select', { class: 'inp' }, ...SYMS.map(s => h('option', { value: s[1] + s[2] }, s[0])));
      symS.value = c0.tbl + c0.code; if (symS.value !== c0.tbl + c0.code) symS.value = '/-';
      const compact = h('input', { type: 'checkbox' }); compact.checked = c0.compact;
      const msgcap = h('input', { type: 'checkbox' }); msgcap.checked = c0.msgcap;
      const prev = h('div', { class: 'mono', style: { fontSize: '11px', wordBreak: 'break-all', margin: '4px 0', color: 'var(--mut, #6b7280)' } });
      const sentBox = h('div', { class: 'aprssent' });
      const logPre = h('pre', { class: 'mono', style: { fontSize: '11px', whiteSpace: 'pre-wrap', wordBreak: 'break-all', margin: '6px 0 0', maxHeight: '160px', overflow: 'auto' } }, '(nothing yet)');
      const logBox = h('details', { style: { marginTop: '10px' } }, h('summary', { class: 'mut', style: { cursor: 'pointer', fontSize: '12px' } }, 'Server log (what was sent and received)'), logPre);
      const showLog = r => { logPre.textContent = (r.log && r.log.length ? r.log.join('\n') : '(no frames)') + (r.error ? '\n! ' + r.error : ''); };

      const msgPacket = () => {
        const c = myCall(), to = A.normCall(toI.value), text = msgI.value;
        if (!A.validCall(c) || !ADDR_RE.test(to) || !text.length) return null;
        if (!printable(text) || /[{|~]/.test(text)) return null;
        const payload = A.messagePayload(to, text, String(cfg().n)); return { to, text, id: String(cfg().n), payload, pkt: A.packet(c, payload) };
      };
      async function resolveLoc() {
        const t = locI.value.trim(); if (!t) return null;
        const r = K.weather && K.weather.resolveLocal ? K.weather.resolveLocal(t) : null;
        if (r) return r;
        const m = /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/.exec(t); if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) return { lat: +m[1], lon: +m[2], name: t };
        return null;
      }
      const symParts = () => [symS.value[0], symS.value[1]];
      const posPacket = async () => {
        const c = myCall(), p = await resolveLoc(); if (!A.validCall(c) || !p) return null;
        const com = comI.value; if (!printable(com) || /[|~]/.test(com)) return null;
        const [tbl, code] = symParts();
        const payload = A.positionPayload(p.lat, p.lon, { tbl, code, comment: com, compact: compact.checked, msgcap: msgcap.checked });
        return { p, payload, pkt: A.packet(c, payload) };
      };
      async function updatePreview() {
        cnt.textContent = `${msgI.value.length}/${MAXMSG}`;
        const m = msgPacket(), p = await posPacket();
        K.clear(prev).append(h('div', null, 'Message packet: ' + (m ? m.pkt : '—')), h('div', null, 'Position packet: ' + (p ? p.pkt : '—')));
        const pathOk = A.validPath(pathI.value), calls = A.validCall(myCall());
        playMsg.disabled = !(m && pathOk && calls); playPos.disabled = !(p && pathOk && calls); wavBtn.disabled = playMsg.disabled && playPos.disabled;
        K.clear(rfPrev).append(h('div', null, 'On air (message): ' + (m && pathOk ? A.rfPacket(myCall(), m.payload, pathI.value) : '—')), h('div', null, 'On air (position): ' + (p && pathOk ? A.rfPacket(myCall(), p.payload, pathI.value) : '—')));
      }
      const updateAll = () => { updatePreview(); };
      [toI, msgI, locI, comI, symS, compact, msgcap].forEach(e => e.addEventListener('input', () => { store({ loc: locI.value, comment: comI.value, tbl: symParts()[0], code: symParts()[1], compact: compact.checked, msgcap: msgcap.checked }); updateAll(); }));

      async function transmit(pkt, what, extra) {
        const s = ready(true); if (!s) return false;
        if (!(await K.ui.confirm(`Send this ${what} to ${s.url}?\n\n${pkt}\n\nAPRS is public: anyone can read it.${what === 'position' ? ' This shows your location on aprs.fi and similar sites.' : ''}`, { title: 'Send to APRS-IS', ok: 'Send' }))) return false;
        if (busy) return false; busy = true; say('Connecting to ' + s.url + '…');
        const r = await A.run({ url: s.url, call: s.call, pass: s.pass, packet: pkt });
        busy = false; showLog(r);
        if (r.ok && r.verified) { say(`Sent via ${r.server || 'APRS-IS server'} (login verified). APRS-IS does not acknowledge individual packets; a reply or ack from the other station appears on the next poll.`, 'ok'); return true; }
        if (r.ok) { say('Packet sent. This server did not reply, so neither the login nor delivery is confirmed. Check the Server log below, and a reply from the other station will show on the next poll.', 'warn'); return true; }
        say(r.error || ('Login was not verified: ' + r.logresp), 'bad'); return false;
      }
      // ---------- AUDIO TX ----------
      const pathI = h('input', { class: 'inp mono', value: c0.path, spellcheck: false, style: { width: '190px' }, title: 'Digipeater path, e.g. WIDE1-1,WIDE2-1 (comma separated, up to 8)' });
      const delayS = h('select', { class: 'inp', title: 'Lead-in before the data, so a radio that is slow to open its transmitter does not lose the start' }, ...[300, 400, 600, 1000].map(n => h('option', { value: n }, n + ' ms')));
      delayS.value = String(c0.delay); if (delayS.value !== String(c0.delay)) delayS.value = '400';
      const playMsg = h('button', { class: 'btn pri', onclick: () => playAudio('msg') }, K.icon('speaker', 15), 'Play message'), playPos = h('button', { class: 'btn pri', onclick: () => playAudio('pos') }, K.icon('speaker', 15), 'Play position');
      const wavBtn = h('button', { class: 'btn', title: 'Save the audio as a .wav file', onclick: () => playAudio('wav') }, K.icon('download', 15), 'Save .wav'), stopBtn = h('button', { class: 'btn', onclick: () => stopAudio(true) }, 'Stop');
      const rfPrev = h('div', { class: 'mono', style: { fontSize: '11px', wordBreak: 'break-all', margin: '4px 0', color: 'var(--mut, #6b7280)' } });
      let actx = null, asrc = null;
      const stopAudio = said => { try { asrc && (asrc.onended = null, asrc.stop()); } catch (e) { /* already stopped */ } try { actx && actx.close(); } catch (e) { /* ignore */ } asrc = actx = null; if (said) say('Stopped. Release the PTT key.'); };
      [pathI, delayS].forEach(e => e.addEventListener('input', () => { store({ path: pathI.value.trim().toUpperCase(), delay: +delayS.value }); updateAll(); }));
      async function playAudio(kind) {
        if (!licence.checked) return say('Tick the licence box first: transmitting needs a licensed callsign that is yours.', 'bad');
        const c = myCall(), pk = kind === 'msg' ? msgPacket() : kind === 'pos' ? await posPacket() : (msgPacket() || await posPacket());
        if (!pk) return say('Fill in the message or the location first (see the on-air lines below).', 'bad');
        const delayMs = +delayS.value || 400; let au;
        try { au = A.audio(c, pk.payload, { path: pathI.value, rate: kind === 'wav' ? 22050 : 44100, delayMs }); } catch (e) { return say(e.message, 'bad'); }
        const text = A.rfPacket(c, pk.payload, pathI.value);
        if (kind === 'wav') { K.download('aprs-' + c + '.wav', A.wav(au.samples, 22050), 'audio/wav'); return say('Saved. Play it into your radio’s microphone input while keying PTT.', 'ok'); }
        if (!(await K.ui.confirm(`Play this packet through the speaker (${au.seconds.toFixed(1)} s)?\n\n${text}\n\nHold your radio’s PTT key, press Play, and release PTT when it finishes. Use your own callsign, a clear channel, and keep the volume low enough not to overdrive the radio. APRS is public.${kind === 'pos' ? ' This shows your location to everyone.' : ''}`, { title: 'Play APRS packet', ok: 'Play' }))) return;
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return say('This browser cannot play audio here.', 'bad');
        stopAudio(); actx = new AC(); try { await actx.resume(); } catch (e) { /* some browsers resume on their own */ }
        const tmp = actx.sampleRate === 44100 ? au.samples : A.audio(c, pk.payload, { path: pathI.value, rate: actx.sampleRate, delayMs }).samples;
        const buf = actx.createBuffer(1, tmp.length, actx.sampleRate); buf.copyToChannel(tmp, 0); asrc = actx.createBufferSource(); asrc.buffer = buf; asrc.connect(actx.destination);
        asrc.onended = () => { say('Finished. Release the PTT key.', 'ok'); stopAudio(); }; asrc.start(); say(`Playing ${au.seconds.toFixed(1)} s. Keep PTT held until it finishes.`);
      }
      async function sendMessage() {
        const m = msgPacket();
        if (!m) { say('Check the callsigns and message. Text must be plain ASCII and cannot contain { | ~', 'bad'); return; }
        const rec = { t: Date.now(), to: m.to, text: m.text, id: m.id, status: 'sending' };
        const ok = await transmit(m.pkt, 'message');
        if (ok) { rec.status = 'sent'; sent.unshift(rec); store({ n: (cfg().n % 999) + 1 }); msgI.value = ''; drawSent(); updateAll(); }
      }
      async function sendPosition() {
        const p = await posPacket(); if (!p) { say('Enter a location (locator, lat,lon, airport or city) and check the comment.', 'bad'); return; }
        const ok = await transmit(p.pkt, 'position'); if (ok) { sent.unshift({ t: Date.now(), to: '(position)', text: `${p.p.lat.toFixed(4)}, ${p.p.lon.toFixed(4)} ${comI.value}`, id: '', status: 'sent' }); drawSent(); }
      }
      function drawSent() {
        K.clear(sentBox); if (!sent.length) return;
        sentBox.append(h('h4', { style: { margin: '12px 0 4px' } }, 'Sent this session'), h('table', { class: 'tbl' }, h('tbody', null, ...sent.map(s => h('tr', null, h('td', { class: 'mono' }, hhmm(s.t)), h('td', null, s.to), h('td', null, s.text), h('td', { class: s.status === 'acked' ? 'ok' : 'mut' }, s.status + (s.id ? ' #' + s.id : '')))))));
      }
      const sendPane = h('div', null,
        h('h4', { style: { margin: '10px 0 6px' } }, 'Message to a station'),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } }, toI, msgI, cnt, h('button', { class: 'btn pri', onclick: sendMessage }, 'Send message')),
        h('h4', { style: { margin: '14px 0 6px' } }, 'Position beacon (compact)'),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } }, locI,
          h('button', { class: 'btn', title: 'Latest position from the Locator app', onclick: () => { if (K.lastFix) { locI.value = K.lastFix.lat.toFixed(5) + ',' + K.lastFix.lon.toFixed(5); locI.dispatchEvent(new Event('input')); } else say('No position yet. Open the Locator app and get a fix or type a locator.', 'warn'); } }, 'From Locator')),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px', marginTop: '6px' } }, comI, symS),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '14px', margin: '6px 0' } },
          h('label', { class: 'row', style: { gap: '4px' } }, compact, 'Compact (compressed) position'),
          h('label', { class: 'row', style: { gap: '4px' } }, msgcap, 'Show as message-capable (=)'),
          h('button', { class: 'btn pri', onclick: sendPosition }, 'Send position')),
        prev,
        h('h4', { style: { margin: '14px 0 6px' } }, 'Send by radio (play through the speaker)'),
        h('div', { class: 'mut', style: { fontSize: '12px', marginBottom: '6px' } }, 'Plays the packet above as 1200-baud audio. Hold the radio’s PTT key, press Play, release when it ends. No internet needed. Needs a licensed callsign.'),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px' } }, h('span', { class: 'mut' }, 'Path'), pathI, h('span', { class: 'mut' }, 'Lead-in'), delayS),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '6px' } }, playMsg, playPos, wavBtn, stopBtn), rfPrev,
        sentBox);

      // ---------- INBOX / POLL ----------
      const inboxBox = h('div'), autoS = h('select', { class: 'inp' }, ...[['0', 'Off'], ['1', 'Every 1 min'], ['2', 'Every 2 min'], ['5', 'Every 5 min'], ['15', 'Every 15 min']].map(o => h('option', { value: o[0] }, o[1])));
      const listenI = h('input', { class: 'inp', type: 'number', min: 5, max: 120, value: c0.listenSecs, style: { width: '70px' } });
      const nextL = h('span', { class: 'mut', style: { fontSize: '11px' } });
      listenI.addEventListener('change', () => store({ listenSecs: Math.max(5, Math.min(120, +listenI.value || 20)) }));
      function drawInbox() {
        K.clear(inboxBox);
        if (!inbox.length) { inboxBox.append(h('div', { class: 'mut', style: { padding: '12px 2px' } }, 'No messages yet. Press Poll now. The poll listens on the server for messages addressed to your callsign.')); return; }
        inboxBox.append(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Time', 'From', 'Message', ''].map(t => h('th', null, t)))),
          h('tbody', null, ...inbox.map(m => h('tr', null, h('td', { class: 'mono' }, hhmm(m.t)), h('td', null, m.from), h('td', null, m.ctl ? h('span', { class: 'mut' }, (m.ctl === 'ack' ? 'ack of #' : 'rejected #') + m.ctlId) : m.text), h('td', null,
            m.ctl ? null : h('button', { class: 'btn', onclick: () => { toI.value = m.from; tab = 'send'; showTab(); msgI.focus(); updateAll(); } }, 'Reply'),
            m.ctl || !m.id ? null : h('button', { class: 'btn', title: 'Send an ack for this message', onclick: () => transmit(A.packet(myCall(), A.messagePayload(m.from, 'ack' + m.id)), 'ack') }, 'Ack')))))));
      }
      async function poll() {
        const s = ready(false); if (!s) return; if (busy) return;
        busy = true; const secs = Math.max(5, Math.min(120, +listenI.value || 20));
        say(`Connecting to ${s.url} and listening for messages to ${s.call} for ${secs} s…`);
        const r = await A.run({ url: s.url, call: s.call, pass: s.pass, filter: 'g/' + s.call, listenMs: secs * 1000 }); busy = false;
        showLog(r); if (r.error && !r.lines.length) { say(r.error, 'bad'); return; }
        if (!r.frames) { say('The server sent nothing at all, not even a login reply. These ports may be send-only for WebSocket clients. See the Server log below.', 'warn'); return; }
        let added = 0;
        for (const line of r.lines) {
          const p = A.parse(line); if (!p || p.kind !== 'message' || p.addressee !== s.call) continue;
          if (inbox.some(x => x.raw === p.raw)) continue;
          inbox.unshift({ t: Date.now(), from: p.from, to: p.addressee, text: p.text, id: p.id, ctl: p.ctl, ctlId: p.ctlId, raw: p.raw }); added++;
          if (p.ctl === 'ack') sent.forEach(x => { if (x.id === p.ctlId && x.to === p.from.toUpperCase()) x.status = 'acked'; });
        }
        drawInbox(); drawSent();
        say(`${added} new message${added === 1 ? '' : 's'}. ${r.verified ? 'Login verified' : r.logresp ? 'Login NOT verified: ' + r.logresp : 'The server gave no login reply'}${r.server ? ' by ' + r.server : ''}. Only messages that arrive while you are listening are received; APRS-IS does not store them.`, added ? 'ok' : '');
        if (added) K.ui.toast(`${added} new APRS message${added === 1 ? '' : 's'}`, 'ok');
      }
      function setAuto() {
        clearInterval(autoTimer); autoTimer = null; K.clear(nextL); const m = +autoS.value; if (!m) return;
        autoTimer = setInterval(() => { poll(); }, m * 60000); nextL.append(`Auto-poll runs while this window is open (every ${m} min).`);
      }
      autoS.addEventListener('change', setAuto);
      async function saveInbox() {
        if (!inbox.length) return; if (!(await V.ensure())) return;
        const n = 'Logs/aprs-messages.csv'; let t = V.has(n) ? K.unutf8((await V.get(n)).bytes) : 'time_utc,from,to,id,message\n';
        for (const m of inbox.slice().reverse()) t += [new Date(m.t).toISOString(), m.from, m.to, m.id, esc(m.ctl ? m.ctl + ' ' + m.ctlId : m.text)].join(',') + '\n';
        await V.put(n, K.utf8(t), 'text/csv'); K.ui.toast('Saved to ' + n, 'ok');
      }
      const inboxPane = h('div', null,
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px', margin: '10px 0 4px' } },
          h('button', { class: 'btn pri', onclick: poll }, 'Poll now'),
          h('label', { class: 'row', style: { gap: '4px' } }, 'Listen', listenI, 's'),
          h('label', { class: 'row', style: { gap: '4px' } }, 'Auto-poll', autoS),
          h('button', { class: 'btn', onclick: saveInbox }, 'Save inbox to vault')), nextL, inboxBox);

      // ---------- DECODE ----------
      const decIn = h('textarea', { class: 'inp', rows: 5, spellcheck: false, placeholder: 'Paste APRS packets, one per line, e.g.\nM0ABC-7>APRS,WIDE1-1:=/5L!!<*e7> sTSHTF OS', style: { width: '100%', fontFamily: 'monospace', fontSize: '12px' } });
      const decOut = h('div');
      function decode() {
        K.clear(decOut); const rows = decIn.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => ({ l, p: A.parse(l) }));
        if (!rows.length) return;
        decOut.append(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['From', 'To', 'Type', 'Details', ''].map(t => h('th', null, t)))), h('tbody', null, ...rows.map(r => !r.p ? h('tr', null, h('td', { colspan: 5, class: 'warn' }, 'Not an APRS packet: ' + r.l.slice(0, 80))) : h('tr', null, h('td', null, r.p.from), h('td', null, r.p.to), h('td', null, r.p.kind), h('td', { style: { wordBreak: 'break-word' } }, r.p.info), h('td', null,
          r.p.kind === 'position' ? h('button', { class: 'btn', title: 'Use this position in Weather and Locator', onclick: () => { K.lastFix = { lat: r.p.lat, lon: r.p.lon, alt: null, from: 'APRS ' + r.p.from, at: Date.now() }; K.ui.toast('Position set. Use From Locator in Weather or here.', 'ok'); } }, 'Use position') : null))))));
      }
      const decPane = h('div', null, h('div', { class: 'mut', style: { fontSize: '12px', margin: '10px 0 6px' } }, 'Decode packets you copied from a radio, a TNC log or the APRS-IS feed. Positions (plain and compressed), messages, status, objects and basic weather are shown.'), decIn, h('div', { class: 'row', style: { margin: '6px 0' } }, h('button', { class: 'btn pri', onclick: decode }, 'Decode')), decOut);

      // ---------- layout ----------
      const panes = { send: sendPane, inbox: inboxPane, dec: decPane }, tbtn = {};
      const tabs = h('div', { class: 'row', style: { gap: '6px', margin: '8px 0 0' } }, ...[['send', 'Send'], ['inbox', 'Inbox / Poll'], ['dec', 'Decode']].map(([k, t]) => (tbtn[k] = h('button', { class: 'btn', onclick: () => { tab = k; showTab(); } }, t))));
      function showTab() { for (const k in panes) { panes[k].style.display = k === tab ? '' : 'none'; tbtn[k].classList.toggle('pri', k === tab); } }
      win.body.append(h('div', { class: 'locbody', style: { padding: '10px 14px', overflow: 'auto' } },
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px' } }, callI, passL),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '6px' } }, h('span', { class: 'mut' }, 'Server'), srvI, srvDL),
        h('label', { class: 'row', style: { gap: '6px', margin: '8px 0 2px', fontSize: '12px' } }, licence, 'I am a licensed radio amateur using my own callsign (needed to send)'),
        status, tabs, sendPane, inboxPane, decPane, logBox,
        h('div', { class: 'mut', style: { fontSize: '11px', marginTop: '12px' } }, 'APRS packets are public. Nothing connects until you press a button. Position beacons show your location to everyone. The passcode is calculated from your callsign and is not a secret.')));
      win.cleanup(() => { clearInterval(autoTimer); stopAudio(); });
      updPass(); showTab(); drawInbox(); updateAll();
      return win;
    },
  });
})();
