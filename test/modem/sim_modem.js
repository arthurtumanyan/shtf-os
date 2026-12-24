// Simulated SHTF radio modem with a Web Serial port, for browser tests. Needs window.__D (src/lib-modem.js) first.
(() => {
  const D = window.__D, R = D.R, C = D.C;
  const sim = window.__sim = { cfg: null, cfgCount: 0, tx: [], ignoreHello: 0, rxOn: true, nextTx: 0, txCount: 0, rxCount: 0, closed: false, queue: [], waiting: null, parser: new D.Parser(), opened: 0, signals: null, caps: 13 };
  const be32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  function out(type, seq, payload) { push(D.encode(type, seq, Uint8Array.from(payload))); }
  function push(bytes) { if (sim.waiting) { const w = sim.waiting; sim.waiting = null; w({ done: false, value: bytes }); } else sim.queue.push(bytes); }
  function handle(f) {
    const p = f.payload;
    if (f.type === C.HELLO) { if (sim.ignoreHello > 0) { sim.ignoreHello--; return; } out(R.HELLO_ACK, f.seq, [1, 0, 2, 0, 1, (sim.caps >> 8) & 255, sim.caps & 255, 255]); }
    else if (f.type === C.CONFIG) {
      const c = D.readCfg(p), r = D.checkConfig(c, D.regionOf(sim.caps));
      if (!r.ok) return out(R.ERROR, f.seq, [r.code, f.type]);
      sim.cfg = r.cfg; if (r.cfg.noDuty) sim.nextTx = 0; sim.cfgCount++; sim.rxOn = true; out(R.CONFIG_OK, f.seq, D.cfgBytes(r.cfg));
    } else if (f.type === C.TX) {
      if (!sim.cfg) return out(R.TX_REFUSED, f.seq, [D.REFUSED.NOT_CONFIGURED, 0, 0, 0, 0]);
      const now = Date.now(); if (now < sim.nextTx) return out(R.TX_REFUSED, f.seq, [D.REFUSED.DUTY, ...be32(sim.nextTx - now)]);
      const air = Math.round(D.airtimeMs(sim.cfg, p.length)), rest = sim.cfg.noDuty ? 0 : D.restMs(air, sim.cfg.duty);
      sim.tx.push(Array.from(p)); sim.txCount++; if (rest) sim.nextTx = now + air + rest; out(R.TX_DONE, f.seq, [...be32(air), ...be32(rest)]);
    } else if (f.type === C.STATUS) out(R.STATUS, f.seq, [sim.cfg ? 1 : 0, sim.rxOn ? 1 : 0, ...be32(sim.txCount), ...be32(sim.rxCount), ...be32(0), ...be32(0), ...be32(Math.max(0, sim.nextTx - Date.now()))]);
    else if (f.type === C.RX_ON) { sim.rxOn = !!p[0]; out(R.OK, f.seq, [f.type]); }
    else out(R.ERROR, f.seq, [1, f.type]);
  }
  sim.rx = (bytes, rssi = -90, snr = 5) => { if (!sim.cfg || !sim.rxOn) return; sim.rxCount++; const r = Math.round(rssi * 10), s = Math.round(snr * 4); out(R.RX, 0, [(r >> 8) & 255, r & 255, s & 255, ...bytes]); };
  sim.test = () => out(R.TEST, 0, [1, 0, 0, 0, ...new TextEncoder().encode('SHTF radio test OK')]);
  sim.unplug = () => { sim.closed = true; if (sim.waiting) { const w = sim.waiting; sim.waiting = null; w({ done: true }); } };
  sim.takeTx = () => { const t = sim.tx; sim.tx = []; return t; };
  const port = {
    async open() { sim.opened++; sim.closed = false; }, async setSignals(s) { sim.signals = s; }, async close() {},
    readable: { getReader() { return { read() { if (sim.queue.length) return Promise.resolve({ done: false, value: sim.queue.shift() }); if (sim.closed) return Promise.resolve({ done: true }); return new Promise(r => { sim.waiting = r; }); }, async cancel() { sim.closed = true; if (sim.waiting) { const w = sim.waiting; sim.waiting = null; w({ done: true }); } }, releaseLock() {} }; } },
    writable: { getWriter() { return { async write(b) { for (const f of sim.parser.push(b)) handle(f); }, releaseLock() {} }; } },
  };
  Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port, addEventListener() {}, removeEventListener() {} }, configurable: true });
})();
