// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Procedural nature wallpapers (pure SVG, no image files): Highlands loch, Coast sunrise, Pine forest.
// Each has a night palette (dark theme) and a golden-day palette (light theme).
(() => {
  const K = SHTF, { h } = K, N = 'svg:';
  let uid = 0;
  const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const sm = (a, b, t) => a + (b - a) * (t * t * (3 - 2 * t));
  const noiseFn = seed => { const r = rng(seed), p = Array.from({ length: 300 }, r); return x => { const i = Math.floor(x) % 290, f = x - Math.floor(x); return sm(p[i], p[i + 1], f); }; };
  function ridge(seed, { base, amp, freq = 3, oct = 4, sharp = 0, x0 = -40, x1 = 1640, step = 14, env }) {
    const ns = [...Array(oct)].map((_, k) => noiseFn(seed * 13 + k * 101)), pts = [];
    for (let x = x0; x <= x1; x += step) {
      let v = 0, a = 1, tot = 0;
      for (let k = 0; k < oct; k++) { let n = ns[k]((x - x0) / 1600 * freq * Math.pow(2, k) + k * 3.7); n = (1 - sharp) * n + sharp * (1 - Math.abs(2 * n - 1)); v += a * n; tot += a; a *= 0.5; }
      pts.push([x, base - amp * (v / tot) * (env ? env(x) : 1)]);
    }
    return pts;
  }
  const path = (pts, bottom = 920) => 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + `L${pts[pts.length - 1][0]} ${bottom}L${pts[0][0]} ${bottom}Z`;
  const gauss = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
  const lg = (id, stops, x2 = 0, y2 = 1) => h(N + 'linearGradient', { id, x1: 0, y1: 0, x2, y2 }, stops.map(([o, c, op]) => h(N + 'stop', { offset: o, 'stop-color': c, 'stop-opacity': op == null ? 1 : op })));
  const rg = (id, stops) => h(N + 'radialGradient', { id }, stops.map(([o, c, op]) => h(N + 'stop', { offset: o, 'stop-color': c, 'stop-opacity': op == null ? 1 : op })));
  const mix = (a, b, t) => { const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const R = (tag, a) => h(N + tag, a);

  function pines(seed, pts, color, hmin, hmax, every) {
    const r = rng(seed); let d = '';
    pts.forEach(([x, y], i) => {
      if (i % every !== 0) return; const th = hmin + r() * (hmax - hmin), w = th * 0.34, bx = x + (r() - .5) * 8, by = y + 6;
      d += `M${bx - w} ${by}L${bx - w * .45} ${by - th * .38}L${bx - w * .72} ${by - th * .38}L${bx - w * .28} ${by - th * .68}L${bx - w * .5} ${by - th * .68}L${bx} ${by - th}L${bx + w * .5} ${by - th * .68}L${bx + w * .28} ${by - th * .68}L${bx + w * .72} ${by - th * .38}L${bx + w * .45} ${by - th * .38}L${bx + w} ${by}Z`;
    });
    return R('path', { d, fill: color });
  }
  function starsG(seed, n, ymax) { const r = rng(seed), g = h(N + 'g', { fill: '#ffffff' }); for (let i = 0; i < n; i++) g.append(R('circle', { cx: (r() * 1600).toFixed(0), cy: (r() * ymax).toFixed(0), r: (0.5 + r() * 1.3).toFixed(1), opacity: (0.25 + r() * 0.7).toFixed(2) })); return g; }
  const gulls = (seed, n, col) => { const r = rng(seed), g = h(N + 'g', { fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-linecap': 'round' }); for (let i = 0; i < n; i++) { const x = 700 + r() * 700, y = 120 + r() * 220, s = 0.6 + r() * 0.9; g.append(R('path', { d: `M${x} ${y}q${6 * s} ${-7 * s} ${12 * s} 0q${6 * s} ${-7 * s} ${12 * s} 0` })); } return g; };

  // ------------------------------------------------------------------ scenes
  function highlands(night) {
    const p = 'h' + (++uid) + '_';
    const C = night ? { sky: [[0, '#050a1c'], [.55, '#18264d'], [1, '#4a5a86']], orb: '#eef2ff', glow: '#9fb4ff', far: '#33426e', near: '#0b1224', lake: ['#25345f', '#0a1226'], mist: '#8da0d6', shore: '#05080f' }
      : { sky: [[0, '#6fb0e6'], [.6, '#bfe0ef'], [1, '#fbe6bd']], orb: '#fff7de', glow: '#ffe3a1', far: '#9bb7cf', near: '#3a5a50', lake: ['#8fc2dd', '#4f87a8'], mist: '#ffffff', shore: '#243b34' };
    const WL = 610, g = [];
    g.push(h(N + 'defs', null, lg(p + 's', C.sky), rg(p + 'o', [[0, C.glow, .85], [1, C.glow, 0]]), lg(p + 'l', [[0, C.lake[0]], [1, C.lake[1]]]), lg(p + 'm', [[0, C.mist, 0], [.5, C.mist, night ? .22 : .5], [1, C.mist, 0]])));
    g.push(R('rect', { width: 1600, height: 920, fill: `url(#${p}s)` }));
    if (night) g.push(starsG(5, 140, 330));
    const ox = 1090, oy = night ? 190 : 230;
    g.push(R('circle', { cx: ox, cy: oy, r: 300, fill: `url(#${p}o)` }), R('circle', { cx: ox, cy: oy, r: night ? 34 : 46, fill: C.orb, opacity: night ? .96 : .95 }));
    const layers = [[3, 455, 190, .8, 0], [7, 505, 185, .65, .22], [9, 548, 150, .5, .45], [13, 592, 120, .35, .7]];
    layers.forEach(([seed, base, amp, sharp, t], i) => {
      const pts = ridge(seed, { base, amp, freq: 2.6, oct: 4, sharp });
      g.push(R('path', { d: path(pts, WL + 10), fill: mix(C.far, C.near, t) }));
      g.push(R('rect', { x: 0, y: base - 60, width: 1600, height: 90, fill: `url(#${p}m)` }));
      if (i >= 2) g.push(pines(seed + 40, pts.filter(q => q[1] < WL - 6), mix(C.far, C.near, Math.min(1, t + .12)), 16 + i * 5, 34 + i * 8, 3));
    });
    g.push(R('rect', { y: WL, width: 1600, height: 320, fill: `url(#${p}l)` }));
    // reflection
    const refl = ridge(9, { base: 548, amp: 150, freq: 2.6, oct: 4, sharp: .5 });
    g.push(h(N + 'g', { transform: `translate(0 ${2 * WL}) scale(1 -1)`, opacity: night ? .2 : .26, 'clip-path': `url(#${p}c)` }, R('path', { d: path(refl, WL + 10), fill: mix(C.far, C.near, .45) })));
    g.push(h(N + 'defs', null, h(N + 'clipPath', { id: p + 'c' }, R('rect', { x: 0, y: 0, width: 1600, height: WL }))));
    const r = rng(77); const sh = h(N + 'g', { stroke: C.orb, 'stroke-linecap': 'round', opacity: night ? .45 : .6 });
    for (let i = 0; i < 26; i++) { const y = WL + 12 + i * 11 + r() * 5, w = 10 + (1 - i / 26) * 70 * r(), x = ox + (r() - .5) * (30 + i * 9); sh.append(R('line', { x1: x - w, x2: x + w, y1: y, y2: y, 'stroke-width': 1.5, opacity: (1 - i / 30).toFixed(2) })); }
    g.push(sh);
    // foreground shores + reeds
    const L = ridge(21, { base: 920, amp: 330, freq: 5, oct: 3, x0: -40, x1: 620, env: x => gauss(x, 20, 260) + .02 }), Rr = ridge(23, { base: 920, amp: 260, freq: 5, oct: 3, x0: 1000, x1: 1640, env: x => gauss(x, 1640, 300) + .02 });
    g.push(R('path', { d: path(L), fill: C.shore }), R('path', { d: path(Rr), fill: C.shore }));
    g.push(pines(31, L.filter(q => q[1] < 900), C.shore, 70, 150, 3), pines(32, Rr.filter(q => q[1] < 900), C.shore, 60, 130, 3));
    return g;
  }

  function coast(night) {
    const p = 'c' + (++uid) + '_';
    const C = night ? { sky: [[0, '#0b1033'], [.5, '#3b2f66'], [.85, '#d0607a'], [1, '#ffb27a']], sun: '#ffe6bf', glow: '#ff9a6b', sea: [['0', '#3a2f5a'], ['1', '#07101f']], cliff: '#0a0d18', top: '#1c2a2a', head: '#262a4a' }
      : { sky: [[0, '#5aa8e8'], [.65, '#b9e1f3'], [1, '#fff0cf']], sun: '#fffbe8', glow: '#ffe7a8', sea: [['0', '#7fcbdc'], ['1', '#2c78a6']], cliff: '#57624d', top: '#6f9a55', head: '#8fa3a8' };
    const H = 520, g = [], ox = night ? 1010 : 980, oy = night ? 478 : 330;
    g.push(h(N + 'defs', null, lg(p + 's', C.sky), rg(p + 'o', [[0, C.glow, .9], [1, C.glow, 0]]), lg(p + 'e', C.sea.map(([o, c]) => [+o, c]))));
    g.push(R('rect', { width: 1600, height: 920, fill: `url(#${p}s)` }));
    if (night) g.push(starsG(8, 110, 300));
    g.push(R('circle', { cx: ox, cy: oy, r: 340, fill: `url(#${p}o)` }), R('circle', { cx: ox, cy: oy, r: night ? 54 : 44, fill: C.sun }));
    if (!night) { const cl = rng(4); for (let i = 0; i < 6; i++) { const x = 100 + cl() * 1300, y = 80 + cl() * 160, w = 90 + cl() * 160; g.push(R('ellipse', { cx: x, cy: y, rx: w, ry: 10 + cl() * 10, fill: '#fff', opacity: .35 })); } }
    const hd = ridge(41, { base: H + 4, amp: 60, freq: 3, oct: 3, x0: 900, x1: 1640, env: x => gauss(x, 1560, 330) });
    g.push(R('path', { d: path(hd, H + 6), fill: C.head, opacity: night ? .9 : .8 }));
    g.push(R('rect', { y: H, width: 1600, height: 400, fill: `url(#${p}e)` }));
    const r = rng(12), sh = h(N + 'g', { stroke: C.sun, 'stroke-linecap': 'round' });
    for (let i = 0; i < 34; i++) { const y = H + 6 + i * 10 + r() * 4, w = 8 + i * 4.4 * r() + 6, x = ox + (r() - .5) * (14 + i * 6); sh.append(R('line', { x1: x - w, x2: x + w, y1: y, y2: y, 'stroke-width': 1.4 + i * .04, opacity: Math.max(.05, .75 - i / 46).toFixed(2) })); }
    g.push(sh);
    const wv = h(N + 'g', { fill: 'none', stroke: '#fff', 'stroke-linecap': 'round', opacity: night ? .12 : .35 }); const wr = rng(3);
    for (let i = 0; i < 22; i++) { const y = H + 120 + i * 18, x = wr() * 1600, w = 30 + wr() * 70; wv.append(R('path', { d: `M${x} ${y}q${w / 2} ${-6} ${w} 0`, 'stroke-width': 1.2 })); }
    g.push(wv);
    const cliff = ridge(51, { base: 920, amp: 620, freq: 4, oct: 4, sharp: .25, x0: -40, x1: 760, env: x => Math.max(0.03, 1 - Math.pow(Math.max(0, x) / 720, 1.5)) });
    g.push(R('path', { d: path(cliff), fill: C.cliff }));
    g.push(R('path', { d: 'M' + cliff.map(q => q[0].toFixed(0) + ' ' + (q[1] + 2).toFixed(0)).join('L'), fill: 'none', stroke: C.top, 'stroke-width': 12, 'stroke-linejoin': 'round', opacity: night ? .55 : .95 }));
    const rr = ridge(55, { base: 920, amp: 140, freq: 5, oct: 3, x0: 1250, x1: 1640, env: x => gauss(x, 1640, 240) });
    g.push(R('path', { d: path(rr), fill: C.cliff }));
    g.push(gulls(5, night ? 0 : 5, '#ffffffcc'));
    return g;
  }

  function forest(night) {
    const p = 'f' + (++uid) + '_';
    const C = night ? { sky: [[0, '#04101a'], [.6, '#143a3d'], [1, '#2e6a68']], orb: '#e9fff7', glow: '#6fe0c8', far: '#2a5b5a', near: '#030a0c', fog: '#7fd0c4' }
      : { sky: [[0, '#8ccfd8'], [.6, '#d6efd8'], [1, '#fff1c6']], orb: '#fffbe4', glow: '#ffe9a6', far: '#9fc9b4', near: '#1f4a34', fog: '#ffffff' };
    const g = [];
    g.push(h(N + 'defs', null, lg(p + 's', C.sky), rg(p + 'o', [[0, C.glow, .85], [1, C.glow, 0]]), lg(p + 'f', [[0, C.fog, 0], [.5, C.fog, night ? .2 : .55], [1, C.fog, 0]])));
    g.push(R('rect', { width: 1600, height: 920, fill: `url(#${p}s)` }));
    if (night) g.push(starsG(6, 150, 300));
    const ox = 400, oy = night ? 170 : 210;
    g.push(R('circle', { cx: ox, cy: oy, r: 300, fill: `url(#${p}o)` }), R('circle', { cx: ox, cy: oy, r: night ? 32 : 48, fill: C.orb }));
    if (!night) { for (let i = 0; i < 7; i++) g.push(R('polygon', { points: `${ox},${oy} ${ox + 1500 * Math.cos(.5 + i * .17)},${oy + 1500 * Math.sin(.5 + i * .17)} ${ox + 1500 * Math.cos(.55 + i * .17)},${oy + 1500 * Math.sin(.55 + i * .17)}`, fill: '#fff', opacity: .07 })); }
    const L = [[2, 500, 150, .6, 0, 20, 46, 4], [4, 560, 140, .5, .25, 28, 62, 3], [6, 640, 130, .4, .5, 40, 92, 3], [8, 730, 120, .3, .75, 60, 130, 2], [10, 830, 100, .2, 1, 90, 190, 2]];
    L.forEach(([seed, base, amp, sharp, t, hmin, hmax, every], i) => {
      const pts = ridge(seed, { base, amp, freq: 3, oct: 4, sharp });
      const col = mix(C.far, C.near, t);
      g.push(R('path', { d: path(pts), fill: col }), pines(seed + 60, pts, col, hmin, hmax, every));
      if (i < 4) g.push(R('rect', { x: 0, y: base - 50, width: 1600, height: 130, fill: `url(#${p}f)` }));
    });
    return g;
  }

  const SCENES = { highlands: { name: 'Highlands', fn: highlands }, coast: { name: 'Coast', fn: coast }, forest: { name: 'Pine forest', fn: forest } };
  K.wallpaper = {
    scenes: Object.entries(SCENES).map(([id, s]) => ({ id, name: s.name })),
    render(id, theme) {
      const s = SCENES[id] || SCENES.highlands;
      return h(N + 'svg', { viewBox: '0 0 1600 900', preserveAspectRatio: 'xMidYMid slice', class: 'wall', 'aria-hidden': 'true' }, s.fn(theme !== 'light'));
    },
  };
})();
