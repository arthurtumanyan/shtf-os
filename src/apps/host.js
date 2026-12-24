// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Host: network status, ping, power off / restart and a diagnostics report for the machine
// SHTF OS is running on. It talks to the host bridge of the SHTF OS USB image (a loopback CGI on
// the same origin). The app is registered only when the page is served from http://127.0.0.1:8080
// (or localhost:8080) and the bridge answers a capabilities request; anywhere else it does not exist.
(() => {
  const K = SHTF, { h } = K;
  const ENDPOINT = '/cgi-bin/host';
  const local = location.protocol === 'http:' && (location.host === '127.0.0.1:8080' || location.host === 'localhost:8080');
  let caps = null, token = null;

  const timed = ms => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return { signal: c.signal, done: () => clearTimeout(t) }; };
  async function get(q, ms = 2000) {
    const t = timed(ms);
    try {
      const r = await fetch(ENDPOINT + '?action=' + q, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: t.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { t.done(); }
  }
  // One request to an action. Resolves to {ok:true,result} or {ok:false,error}; never throws.
  async function call(action, args, ms = 15000, retry = true) {
    if (!token) {
      try { token = (await get('session')).token; } catch (e) { return { ok: false, error: 'unreachable' }; }
      if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) { token = null; return { ok: false, error: 'unreachable' }; }
    }
    const t = timed(ms);
    try {
      const r = await fetch(ENDPOINT, {
        method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: t.signal,
        headers: { 'Content-Type': 'application/json', 'X-SHTF-Token': token },
        body: JSON.stringify(args ? { action, args } : { action }),
      });
      const j = await r.json().catch(() => ({ ok: false, error: 'bad_reply' }));
      if (r.status === 403 && j.error === 'bad_token' && retry) { token = null; t.done(); return call(action, args, ms, false); }
      return j;
    } catch (e) { return { ok: false, error: e.name === 'AbortError' ? 'timeout' : 'unreachable' }; }
    finally { t.done(); }
  }
  const WHY = {
    rate_limited: 'Too many requests. Wait a few seconds and try again.',
    bad_argument: 'That value was not accepted.',
    timeout: 'The computer did not answer in time.',
    unreachable: 'The host bridge did not answer.',
    bad_token: 'The host bridge refused this session. Reload SHTF OS.',
    failed: 'The action failed on the computer.',
  };
  const why = r => WHY[r.error] || ('Failed: ' + (r.error || 'unknown'));

  const has = a => !!caps && caps.actions.includes(a);
  const fmtUp = s => { const d = Math.floor(s / 86400), hr = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + ' d ' : '') + (d || hr ? hr + ' h ' : '') + m + ' min'; };
  const kib = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' GiB' : n >= 1024 ? Math.round(n / 1024) + ' MiB' : n + ' KiB';
  const validHost = x => typeof x === 'string' && x.length > 0 && x.length <= 253 && !/[^A-Za-z0-9.:-]/.test(x)
    && (/^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(x) || (/^[0-9A-Fa-f:]{2,45}$/.test(x) && (x.match(/:/g) || []).length >= 2));
  const pre = () => h('pre', { class: 'mono', style: { whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: '11.5px', margin: '8px 0 0', maxHeight: '260px', overflow: 'auto' } });

  // Power off or restart the computer. Saves any unsaved vault first. done() runs once the bridge has accepted the request.
  async function powerFlow(mode, done) {
    const word = mode === 'poweroff' ? 'Power off' : 'Restart';
    const dirty = K.vaults.filter(v => v.dirty);
    if (dirty.length) {
      const names = dirty.map(v => K.mount.label(v)).join(', ');
      if (!(await K.ui.confirm('Unsaved changes in: ' + names + '.\n\nSave them now, then ' + word.toLowerCase() + '?', { title: word, ok: 'Save, then continue' }))) return;
      for (const v of dirty) { try { await v.save(); } catch (e) { /* checked below */ } }
      if (K.vaults.some(v => v.dirty)) return K.ui.toast('A vault is still unsaved. Not continuing.', 'bad');
    } else if (!(await K.ui.confirm(word + ' this computer now?', { title: word, ok: word, danger: true }))) return;
    const r = await call('power', { mode }, 10000);
    if (!r.ok) return K.ui.toast(why(r), 'bad');
    done();
  }
  // Taskbar power off: only offered when the bridge allows it.
  function taskbarPowerOff() {
    return powerFlow('poweroff', () => document.body.append(h('div', { role: 'status', style: { position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.88)', color: '#fff', textAlign: 'center', padding: '24px', fontSize: '18px' } },
      h('div', null, h('div', { style: { fontSize: '24px', marginBottom: '10px' } }, 'Powering off…'), 'It is safe to remove the USB stick when the screen goes blank and the power light is off.'))));
  }

  function open() {
    const win = K.openWindow({ title: 'Host', icon: 'host', appId: 'host', w: 660, h: 620, minW: 440 });
    const root = h('div', { class: 'sys scroll' });
    win.body.append(root);
    let gateway = '';

    // ---------------------------------------------------------------- status
    if (has('status')) {
      const box = h('div', { class: 'mut' }, 'Reading…');
      const when = h('span', { class: 'mut', style: { fontSize: '11px' } }, '');
      const draw = s => {
        const rows = [['Image', s.image || '—'], ['Host name', s.hostname || '—'], ['Up for', fmtUp(s.uptime_s || 0)], ['Clock (UTC)', s.time || '—'],
          ['Gateway', s.gateway || 'none'], ['DNS', (s.dns || []).join(', ') || 'none']];
        if (s.data_free_kib != null) rows.push(['SHTF_DATA free', kib(s.data_free_kib)]);
        if (caps.features && caps.features.battery) rows.push(['Battery', (s.batteries || []).map(b => b.percent + '% ' + b.status).join(', ') || '—']);
        const wifi = !!(caps.features && caps.features.wifi);
        K.clear(box).append(
          h('div', { class: 'kv' }, rows.flatMap(([k, v]) => [h('b', null, k), h('span', null, v)])),
          h('table', { class: 'tbl', style: { marginTop: '10px' } },
            h('thead', null, h('tr', null, ['Interface', 'State', 'Addresses'].concat(wifi ? ['Wi-Fi'] : []).map(t => h('th', null, t)))),
            h('tbody', null, (s.interfaces || []).map(i => h('tr', null,
              h('td', null, i.name), h('td', { class: i.state === 'up' ? 'ok' : 'mut' }, i.state),
              h('td', { class: 'mono', style: { fontSize: '11.5px' } }, (i.ipv4 || []).concat(i.ipv6 || []).join('\n') || '—'),
              wifi ? h('td', null, i.ssid ? i.ssid + (i.signal_dbm != null ? '  ' + i.signal_dbm + ' dBm' : '') : '') : null)))));
        gateway = s.gateway || '';
        K.clear(when).append('Updated ' + new Date().toLocaleTimeString());
      };
      const refresh = async () => {
        const r = await call('status', null, 10000);
        if (r.ok) draw(r.result); else K.clear(box).append(h('span', { class: 'bad' }, why(r)));
      };
      root.append(h('div', { class: 'card' }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h4', null, 'This computer'),
        h('span', null, when, ' ', h('button', { class: 'btn sm', onclick: refresh }, 'Refresh'))), box));
      refresh();
      const timer = setInterval(() => { if (!document.hidden && !win.minimized) refresh(); }, 5000);
      win.cleanup(() => clearInterval(timer));
    }

    // ---------------------------------------------------------------- ping
    if (has('ping')) {
      const inp = h('input', { class: 'inp', placeholder: 'Host name or IP address, e.g. 1.1.1.1', spellcheck: false, autocomplete: 'off', style: { flex: '1' } });
      const cnt = h('select', { class: 'inp', style: { width: '64px' } }, [1, 2, 3, 4, 5].map(n => h('option', { value: n, selected: n === 3 }, String(n))));
      const out = pre(); out.style.display = 'none';
      const go = h('button', { class: 'btn pri', onclick: async () => {
        const host = inp.value.trim();
        if (!validHost(host)) { out.style.display = ''; out.textContent = 'Enter a host name (letters, digits, dots, hyphens) or an IP address.'; return; }
        go.disabled = true; out.style.display = ''; out.textContent = 'Pinging…';
        const r = await call('ping', { host, count: Number(cnt.value) }, 20000);
        out.textContent = r.ok ? (r.result.output || '(no output)') : why(r);
        go.disabled = false;
      } }, 'Ping');
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
      const gw = h('button', { class: 'btn sm', onclick: () => { if (gateway) inp.value = gateway; else K.ui.toast('No gateway known'); } }, 'Gateway');
      root.append(h('div', { class: 'card' }, h('h4', null, 'Ping'), h('div', { class: 'row', style: { gap: '6px' } }, inp, cnt, gw, go), out));
    }

    // ---------------------------------------------------------------- diagnostics
    if (has('diagnostics')) {
      const out = pre(); out.style.display = 'none';
      const tools = h('div', { class: 'row', style: { gap: '6px', marginTop: '8px', display: 'none' } });
      let text = '';
      const run = h('button', { class: 'btn', onclick: async () => {
        run.disabled = true; out.style.display = ''; K.clear(tools).style.display = 'none'; out.textContent = 'Collecting…';
        const r = await call('diagnostics', null, 25000);
        run.disabled = false;
        if (!r.ok) { out.textContent = why(r); return; }
        text = r.result.output || '';
        out.textContent = text;
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        tools.append(
          h('button', { class: 'btn sm', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(text).then(() => K.ui.toast('Copied', 'ok')); } }, 'Copy'),
          h('button', { class: 'btn sm', onclick: () => K.download('shtf-host-diagnostics-' + stamp + '.txt', text, 'text/plain') }, 'Download'),
          h('button', { class: 'btn sm', onclick: async () => {
            const V = K.vaultFor();
            if (!(await V.ensure())) return;
            const name = 'Diagnostics/host-' + stamp + '.txt';
            await V.put(name, K.utf8(text), 'text/plain');
            K.ui.toast('Added ' + name + ' to the vault. Save the vault to keep it.', 'ok');
          } }, 'Save to vault'));
        tools.style.display = '';
      } }, 'Run diagnostics');
      root.append(h('div', { class: 'card' }, h('h4', null, 'Diagnostics'),
        h('div', { class: 'mut', style: { fontSize: '12px', marginBottom: '8px' } }, 'A text report for bug reports: versions, wireless modules, PCI IDs, interfaces, recent logs. Wi-Fi passwords are never included.'),
        run, tools, out));
    }

    // ---------------------------------------------------------------- Wi-Fi
    if (has('wifi_scan')) {
      const NET_WHY = {
        no_data: 'Saving a network needs the SHTF_DATA partition on the stick.', no_wifi: 'No Wi-Fi adapter was found.',
        bad_ssid: 'That network name was not accepted.', bad_psk: 'The passphrase must be 8 to 63 characters, with no accents.',
        not_found: 'That network is not saved.', write_failed: 'Could not write wifi.conf to SHTF_DATA.',
      };
      const nwhy = r => NET_WHY[r.error] || why(r);
      const msg = h('div', { class: 'mut', style: { fontSize: '12px', margin: '8px 0', minHeight: '16px' } });
      const savedBox = h('div'), nearBox = h('div'), formBox = h('div');
      let busy = false;
      const say = (t, bad) => { msg.textContent = t; msg.style.color = bad ? 'var(--bad, #ff6b6b)' : ''; };
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const current = async () => {
        const r = await call('status', null, 6000);
        if (!r.ok) return null;
        const w = ((r.result || {}).interfaces || []).find(i => i.kind === 'wifi' && i.ssid);
        return w ? { ssid: w.ssid, ip: (w.ipv4 || [])[0] || '' } : null;
      };
      const loadSaved = async () => {
        const r = await call('wifi_saved', null, 8000);
        K.clear(savedBox);
        if (!r.ok) return savedBox.append(h('div', { class: 'mut', style: { fontSize: '12px' } }, nwhy(r)));
        const list = r.result.networks || [];
        savedBox.append(h('div', { class: 'mut', style: { fontSize: '12px' } }, list.length ? 'Saved networks, tried in this order:' : 'No saved networks.'),
          ...list.map((n, i) => h('div', { class: 'row', style: { gap: '8px', alignItems: 'center', padding: '3px 0' } },
            h('span', { style: { flex: 1 } }, (i + 1) + '. ' + n.ssid + (n.hidden ? '  (hidden)' : '') + (n.secure ? '' : '  (open)')),
            h('button', { class: 'btn', onclick: () => forget(n.ssid) }, 'Forget'))));
      };
      const forget = async ssid => {
        if (busy) return;
        if (!(await K.ui.confirm('Forget the network "' + ssid + '"?', { title: 'Forget network', ok: 'Forget', danger: true }))) return;
        busy = true; say('Removing ' + ssid + '…');
        const r = await call('wifi_forget', { ssid }, 20000);
        busy = false;
        say(r.ok ? 'Removed ' + ssid + '.' : nwhy(r), !r.ok);
        loadSaved();
      };
      const connect = async (ssid, psk, hidden) => {
        if (busy) return;
        busy = true; K.clear(formBox); say('Saving and connecting to ' + ssid + '…');
        const r = await call('wifi_connect', { ssid, psk, hidden: !!hidden }, 20000);
        if (!r.ok) { busy = false; return say(nwhy(r), true); }
        let cur = null;
        for (let i = 0; i < 15; i++) {
          await sleep(2000);
          cur = await current();
          if (cur && cur.ssid === ssid && cur.ip) break;
        }
        busy = false;
        if (cur && cur.ssid === ssid && cur.ip) say('Connected to ' + ssid + ' (' + cur.ip + ').');
        else say('Could not join ' + ssid + '.' + (cur ? ' The computer is on ' + cur.ssid + ' instead.' : ' It is not connected.') + ' Check the passphrase and signal.', true);
        loadSaved();
      };
      const showForm = (net, hiddenEntry) => {
        const name = hiddenEntry ? h('input', { class: 'inp', placeholder: 'Network name', spellcheck: false, autocomplete: 'off', maxlength: '32' }) : null;
        const pw = h('input', { class: 'inp', type: 'password', placeholder: 'Passphrase (8 to 63 characters)', autocomplete: 'off', spellcheck: false, maxlength: '63', style: { flex: '1' } });
        const go = () => {
          const ssid = hiddenEntry ? name.value : net.ssid, psk = pw.value;
          if (!ssid) return say('Enter the network name.', true);
          if ((hiddenEntry || net.secure) && (psk.length < 8 || psk.length > 63)) return say(NET_WHY.bad_psk, true);
          pw.value = '';
          connect(ssid, hiddenEntry || net.secure ? psk : '', hiddenEntry);
        };
        pw.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
        K.clear(formBox).append(h('div', { class: 'card', style: { marginTop: '8px' } },
          h('h4', null, hiddenEntry ? 'Hidden network' : net.ssid),
          name, h('div', { class: 'row', style: { gap: '8px', marginTop: '6px' } }, (hiddenEntry || net.secure) ? pw : h('span', { class: 'mut', style: { flex: 1 } }, 'Open network, no passphrase.'),
            h('button', { class: 'btn', onclick: go }, 'Connect'), h('button', { class: 'btn', onclick: () => K.clear(formBox) }, 'Cancel')),
          h('div', { class: 'mut', style: { fontSize: '11.5px', marginTop: '6px' } }, 'Saved as plain text in wifi.conf on SHTF_DATA so the stick reconnects at boot. Remove that file before giving the stick to anyone.')));
        (name || pw).focus && setTimeout(() => (name || pw).focus(), 0);
      };
      const scan = async () => {
        if (busy) return;
        busy = true; K.clear(formBox); say('Scanning…');
        const r = await call('wifi_scan', null, 20000);
        busy = false;
        K.clear(nearBox);
        if (!r.ok) return say(nwhy(r), true);
        const nets = r.result.networks || [];
        say(nets.length ? '' : 'No networks found.');
        nearBox.append(...nets.map(n => h('div', { class: 'row', style: { gap: '8px', alignItems: 'center', padding: '3px 0' } },
          h('span', { style: { flex: 1 } }, n.ssid), h('span', { class: 'mut mono', style: { fontSize: '11.5px' } }, (n.secure ? 'secured' : 'open') + (n.signal_dbm != null ? '  ' + n.signal_dbm + ' dBm' : '')),
          h('button', { class: 'btn', onclick: () => showForm(n, false) }, 'Connect'))));
      };
      root.append(h('div', { class: 'card' }, h('h4', null, 'Wi-Fi'),
        savedBox,
        h('div', { class: 'row', style: { gap: '8px', margin: '8px 0' } }, h('button', { class: 'btn', onclick: scan }, 'Scan for networks'), h('button', { class: 'btn', onclick: () => showForm(null, true) }, 'Add hidden network…')),
        msg, nearBox, formBox));
      loadSaved();
    }

    // ---------------------------------------------------------------- power
    if (has('power')) {
      const flow = mode => powerFlow(mode, () => K.clear(root).append(h('div', { class: 'card' }, h('h4', null, mode === 'poweroff' ? 'Powering off…' : 'Restarting…'),
        h('div', null, mode === 'poweroff' ? 'It is safe to remove the USB stick when the screen goes blank and the power light is off.' : 'The computer is restarting.'))));
      root.append(h('div', { class: 'card' }, h('h4', null, 'Power'),
        h('div', { class: 'mut', style: { fontSize: '12px', marginBottom: '8px' } }, 'Saves open vaults first, then unmounts the data partition cleanly. Holding the power button can leave it needing repair.'),
        h('div', { class: 'row', style: { gap: '8px' } },
          h('button', { class: 'btn', onclick: () => flow('reboot') }, 'Restart'),
          h('button', { class: 'btn', style: { color: 'var(--bad, #ff6b6b)' }, onclick: () => flow('poweroff') }, 'Power off'))));
    }
    return win;
  }

  K.beforeStart(async () => {
    if (!local) return;
    let c;
    try { c = await get('capabilities'); } catch (e) { return; }
    if (!c || c.version !== 1 || !Array.isArray(c.actions)) return;
    caps = { version: 1, image: String(c.image || ''), actions: c.actions.filter(a => typeof a === 'string'), features: c.features && typeof c.features === 'object' ? c.features : {} };
    K.host = {
      canPower: () => has('power'), powerOff: taskbarPowerOff,
      canSsh: () => has('ssh_start'),
      // Starts a one-connection gateway on this computer. Resolves to {ok:true,port} or {ok:false,error:'text'}.
      async sshStart(user, host, port) {
        const r = await call('ssh_start', { user, host, port }, 20000);
        if (r.ok && r.result && Number.isInteger(r.result.port)) return { ok: true, port: r.result.port };
        return { ok: false, error: r.error === 'bad_argument' ? 'The user, host or port was not accepted.' : why(r) };
      },
    };
    K.registerApp({ id: 'host', name: 'Host', icon: 'host', single: true, desc: 'This computer: network, power, diagnostics', open });
  });
})();
