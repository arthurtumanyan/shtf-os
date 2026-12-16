// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
'use strict';
// Camera: take a still from a webcam or phone camera and save it into the vault as an image (Camera/snap-….jpg).
// The picture never leaves the page. The camera is switched off when you press Stop or close the window.
(() => {
  const K = SHTF, { h } = K;
  K.registerApp({
    id: 'camera', name: 'Camera', icon: 'camera', single: true, desc: 'Take a photo into the vault (webcam or phone camera)',
    open(args = {}) {
      const V = K.vaultFor(args);
      const win = K.openWindow({ title: 'Camera', icon: 'camera', appId: 'camera', w: 760, h: 620, minW: 420, minH: 360 });
      let stream = null, snaps = [], busy = false, gone = false;
      const video = h('video', { autoplay: true, playsinline: true, muted: true, style: { width: '100%', height: '100%', objectFit: 'contain', background: '#000' } });
      video.muted = true;
      const flash = h('div', { style: { position: 'absolute', inset: 0, background: '#fff', opacity: 0, pointerEvents: 'none', transition: 'opacity .25s' } });
      const note = h('div', { class: 'mut', style: { position: 'absolute', left: 0, right: 0, top: '40%', textAlign: 'center', padding: '0 20px' } }, 'The camera is off. Press Start. Your browser will ask for permission.');
      const stage = h('div', { style: { position: 'relative', flex: 1, minHeight: 0, background: '#000' } }, video, flash, note);
      const dev = h('select', { class: 'inp', style: { width: 'auto', maxWidth: '220px', padding: '4px 8px' }, title: 'Camera' }, h('option', { value: '' }, 'Default camera'));
      const res = h('select', { class: 'inp', style: { width: 'auto', padding: '4px 8px' }, title: 'Resolution' }, [['', 'Auto'], ['640', '640 × 480'], ['1280', '1280 × 720'], ['1920', '1920 × 1080']].map(([v, l]) => h('option', { value: v }, l)));
      const fmt = h('select', { class: 'inp', style: { width: 'auto', padding: '4px 8px' }, title: 'File type' }, [['jpg', 'JPEG'], ['png', 'PNG']].map(([v, l]) => h('option', { value: v }, l)));
      const mirror = h('input', { type: 'checkbox' });
      const startB = h('button', { class: 'btn pri', onclick: () => (stream ? stop() : start()) }, 'Start'), snapB = h('button', { class: 'btn', disabled: true, onclick: snap }, 'Take photo');
      const strip = h('div', { style: { display: 'flex', gap: '6px', padding: '6px', overflowX: 'auto', minHeight: '78px', borderTop: '1px solid var(--bd)' } });
      const bar = h('div', { class: 'toolbar' }, startB, snapB, dev, res, fmt, h('label', { class: 'chk', style: { fontSize: '12px' } }, mirror, 'mirror preview'));
      const status = h('div', { class: 'statusbar' }, 'Camera off');
      win.body.append(h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } }, bar, stage, strip, status));
      mirror.addEventListener('change', () => { video.style.transform = mirror.checked ? 'scaleX(-1)' : ''; });

      const say = t => { status.textContent = t; };
      async function listDevices() {
        try { const ds = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), cur = dev.value; K.clear(dev).append(h('option', { value: '' }, 'Default camera'), ...ds.map((d, i) => h('option', { value: d.deviceId, selected: d.deviceId === cur }, d.label || 'Camera ' + (i + 1)))); } catch (e) { /* ignore */ }
      }
      async function start() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say('This browser cannot reach a camera here. Safari needs https; Chrome and Edge allow it for a local file.'); return K.ui.toast('Camera is not available in this browser or context', 'bad'); }
        const w = +res.value, video0 = { ...(dev.value ? { deviceId: { exact: dev.value } } : {}), ...(w ? { width: { ideal: w }, height: { ideal: Math.round(w * 9 / 16) } } : {}) };
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: Object.keys(video0).length ? video0 : true, audio: false });
          if (gone) { stream.getTracks().forEach(t => t.stop()); stream = null; return; }
          video.srcObject = stream; await video.play().catch(() => {}); note.style.display = 'none'; startB.textContent = 'Stop'; snapB.disabled = false;
          stream.getVideoTracks()[0].addEventListener('ended', () => stop()); await listDevices();
          const s = stream.getVideoTracks()[0].getSettings(); say(`Camera on · ${s.width || video.videoWidth} × ${s.height || video.videoHeight}`);
        } catch (e) { stream = null; const m = { NotAllowedError: 'Permission to use the camera was refused.', NotFoundError: 'No camera was found.', NotReadableError: 'The camera is in use by another program.', OverconstrainedError: 'That camera or size is not available.' }[e.name] || ('Could not start the camera: ' + e.message); say(m); K.ui.toast(m, 'warn'); }
      }
      function stop() {
        if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; note.style.display = ''; startB.textContent = 'Start'; snapB.disabled = true; say('Camera off');
      }
      const z = n => String(n).padStart(2, '0');
      async function snap() {
        if (!stream || busy || !video.videoWidth) return; busy = true;
        try {
          if (!(await V.ensure())) return;
          const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
          const png = fmt.value === 'png', mime = png ? 'image/png' : 'image/jpeg', blob = await new Promise(r => c.toBlob(r, mime, 0.92)); if (!blob) throw new Error('could not encode the picture');
          const d = new Date(K.time.now()); let name = `Camera/snap-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`, n = name, k = 2; const ext = png ? 'png' : 'jpg';
          while (V.has(n + '.' + ext)) n = name + '-' + k++; name = n + '.' + ext;
          const bytes = new Uint8Array(await blob.arrayBuffer()); await V.put(name, bytes, mime);
          flash.style.opacity = '.85'; setTimeout(() => { flash.style.opacity = '0'; }, 120);
          const url = URL.createObjectURL(blob); snaps.unshift({ name, url }); while (snaps.length > 12) URL.revokeObjectURL(snaps.pop().url); drawStrip(); say('Saved ' + name + ' (' + K.fmtSize(bytes.length) + ')');
        } catch (e) { K.ui.toast('Photo not saved: ' + e.message, 'bad'); } finally { busy = false; }
      }
      function drawStrip() {
        K.clear(strip); if (!snaps.length) { strip.append(h('div', { class: 'mut', style: { fontSize: '12px', alignSelf: 'center' } }, 'Photos you take appear here and are saved in the vault under Camera/.')); return; }
        snaps.forEach(s => strip.append(h('div', { style: { flex: 'none', width: '110px' } }, h('img', { src: s.url, alt: s.name, title: 'Open ' + s.name, style: { width: '110px', height: '62px', objectFit: 'cover', cursor: 'pointer', display: 'block', border: '1px solid var(--bd)' }, onclick: () => K.openFile(s.name, V.__holder.v || undefined) }),
          h('button', { class: 'btn sm', style: { width: '100%', marginTop: '2px' }, title: 'Place this picture on a map', onclick: () => K.launch('map', { tile: { name: s.name }, vault: V.__holder.v || undefined }) }, 'Use on map'))));
      }
      drawStrip();
      win.cleanup(() => { gone = true; stop(); snaps.forEach(s => URL.revokeObjectURL(s.url)); snaps = []; });
      return win;
    },
  });
})();
