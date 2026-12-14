// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Player: audio files from the vault, with a playlist, speed control and a spectrum display.
(() => {
  const K = SHTF, { h } = K;
  const EXTS = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'flac', 'opus', 'aac'];
  const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', opus: 'audio/ogg', aac: 'audio/aac' };
  const fmt = s => isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '–:––';
  K.registerApp({
    id: 'player', name: 'Player', icon: 'music', desc: 'Audio player',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Player', icon: 'music', appId: 'player', w: 520, h: 460, minW: 360 });
      let list = [], idx = -1, url = null, ac = null, an = null, raf = 0, loop = false;
      const au = h('audio', { preload: 'metadata' });
      const cv = h('canvas', { class: 'spec', width: 480, height: 90 });
      const title = h('div', { class: 'ptitle' }, 'Nothing playing');
      const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'pseek' });
      const tm = h('span', { class: 'mut mono' }, '0:00 / –:––');
      const pl = h('div', { class: 'plist' });
      const playBtn = h('button', { class: 'btn pri' }, K.icon('play', 16));
      const setPlay = on => { K.clear(playBtn).append(K.icon(on ? 'pause' : 'play', 16)); };
      const draw = () => {
        const g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
        if (an) { const d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d); const n = 48, bw = W / n; g.fillStyle = getComputedStyle(cv).getPropertyValue('--acc') || '#f59e0b'; for (let i = 0; i < n; i++) { const v = d[Math.floor(i * d.length / n / 1.6)] / 255, bh = Math.max(2, v * H); g.fillRect(i * bw + 1, H - bh, bw - 2, bh); } }
        raf = au.paused ? 0 : requestAnimationFrame(draw);
      };
      const ensureAudioGraph = () => { if (ac) return; try { ac = new AudioContext(); const src = ac.createMediaElementSource(au); an = ac.createAnalyser(); an.fftSize = 256; src.connect(an); an.connect(ac.destination); } catch (e) { ac = null; } };
      const renderList = () => { K.clear(pl); list.forEach((n, i) => pl.append(h('button', { class: 'pi' + (i === idx ? ' hi' : ''), onclick: () => load(i, true) }, h('span', { class: 'mi' }, K.icon(i === idx ? 'play' : 'music', 15)), K.base(n)))); if (!list.length) pl.append(h('div', { class: 'mut', style: { padding: '10px' } }, 'No audio files in the vault yet. Add .mp3 / .wav / .ogg / .m4a / .flac files.')); };
      async function load(i, play) {
        try {
          const n = list[i]; const f = await V.get(n); if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(new Blob([f.bytes], { type: MIME[K.ext(n)] || 'audio/*' })); idx = i; au.src = url; title.textContent = K.base(n); win.setTitle(K.base(n)); renderList();
          if (play) { ensureAudioGraph(); if (ac && ac.state === 'suspended') await ac.resume(); await au.play(); }
        } catch (e) { K.ui.toast(e.message, 'bad'); }
      }
      function refresh() { list = V.state === 'open' ? V.list().map(f => f.name).filter(n => EXTS.includes(K.ext(n))) : []; renderList(); }
      au.addEventListener('timeupdate', () => { if (au.duration) seek.value = au.currentTime / au.duration * 1000; tm.textContent = fmt(au.currentTime) + ' / ' + fmt(au.duration); });
      au.addEventListener('play', () => { setPlay(true); cancelAnimationFrame(raf); draw(); }); au.addEventListener('pause', () => setPlay(false));
      au.addEventListener('ended', () => { if (loop) { au.currentTime = 0; au.play(); } else if (idx + 1 < list.length) load(idx + 1, true); });
      au.addEventListener('error', () => K.ui.toast('This browser cannot play that file', 'bad'));
      seek.addEventListener('input', () => { if (au.duration) au.currentTime = seek.value / 1000 * au.duration; });
      playBtn.addEventListener('click', () => { if (idx < 0 && list.length) return load(0, true); ensureAudioGraph(); if (au.paused) { (ac && ac.state === 'suspended' ? ac.resume() : Promise.resolve()).then(() => au.play()); } else au.pause(); });
      const vol = h('input', { type: 'range', min: 0, max: 100, value: 80, class: 'pvol', oninput: e => { au.volume = e.target.value / 100; } }); au.volume = .8;
      const spd = h('select', { class: 'inp', style: { width: 'auto', padding: '3px 6px' }, onchange: e => { au.playbackRate = +e.target.value; } }, [0.75, 1, 1.25, 1.5, 2].map(v => h('option', { value: v, selected: v === 1 }, v + '×')));
      const b = (label, icon, fn, t) => h('button', { class: 'btn', title: t || label, onclick: fn }, K.icon(icon, 15), label);
      win.body.append(
        h('div', { class: 'toolbar' }, b('Open', 'open', async () => { const n = await K.pickVaultFile('Open audio', EXTS, V); if (n) { refresh(); const i = list.indexOf(n); if (i >= 0) load(i, true); } }), b('Refresh', 'history', refresh, 'Re-scan the vault')),
        h('div', { class: 'pbody' }, title, cv, seek, h('div', { class: 'row' }, tm, h('span', { class: 'sp' }), spd),
          h('div', { class: 'row', style: { justifyContent: 'center', gap: '10px' } }, b('', 'chevron', () => idx > 0 && load(idx - 1, true), 'Previous'), playBtn, b('', 'chevron', () => idx + 1 < list.length && load(idx + 1, true), 'Next'), h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: e => { loop = e.target.checked; } }), 'Loop'), vol)),
        pl, au);
      K.on('vault', refresh); win.cleanup(() => { cancelAnimationFrame(raf); au.pause(); if (url) URL.revokeObjectURL(url); if (ac) ac.close(); });
      win.onArgs = a => { if (a && a.name) { refresh(); const i = list.indexOf(a.name); if (i >= 0) load(i, true); } };
      refresh(); setPlay(false);
      if (args.name) { const i = list.indexOf(args.name); if (i >= 0) load(i, false); }
      return win;
    },
  });
})();
