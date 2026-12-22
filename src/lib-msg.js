// SHTF OS — © 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
// SHTF messenger core: sealed envelope, identity bundle, fingerprint and fragmentation (spec v1).
// WebCrypto only. Runs inside SHTF OS (as SHTF.lib.msg) and in Node 20+ for the test vectors.
// Must match test/messenger/shtf_msg.py byte for byte.
(() => {
  'use strict';
  const crypto = globalThis.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : undefined);
  const subtle = crypto.subtle;
  const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });

  const VERSION = 1, HEADER_LEN = 21, BUCKETS = [64, 128, 192], TAG_LEN = 16;
  const WIRE_PREFIX = 37, MAX_CHARS = 160, MAX_TEXT_BYTES = 192 - HEADER_LEN - 1;
  const FRAG_MARKER = 0xf0, FRAG_HEADER = 4;
  const T_TEXT = 1, T_ACK = 2, T_GROUP = 3, T_BIND = 4;
  const LABEL_MSG = enc.encode('SHTF-MSG-1'), LABEL_ID = enc.encode('SHTF-ID-1'), LABEL_FP = enc.encode('SHTF-FP-1'), LABEL_CONV = enc.encode('SHTF-CONV-1');

  class MsgError extends Error {}

  const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  const hex = u => Array.from(u, b => b.toString(16).padStart(2, '0')).join('');
  const unhex = s => Uint8Array.from(s.match(/../g) || [], h => parseInt(h, 16));
  const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const b64u = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sha256 = async b => new Uint8Array(await subtle.digest('SHA-256', b));
  const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };

  // ------------------------------------------------------------ keys
  const xPriv = (sk, pk) => subtle.importKey('jwk', { kty: 'OKP', crv: 'X25519', d: b64u(sk), x: b64u(pk) }, { name: 'X25519' }, false, ['deriveBits']);
  const xPub = pk => subtle.importKey('raw', pk, { name: 'X25519' }, false, []);
  const dh = async (priv, pubKey) => new Uint8Array(await subtle.deriveBits({ name: 'X25519', public: pubKey }, priv, 256));

  async function newX25519() {
    const k = await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);
    const j = await subtle.exportKey('jwk', k.privateKey);
    return { sk: unb64u(j.d), pk: unb64u(j.x) };
  }
  async function newEd25519() {
    const k = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const j = await subtle.exportKey('jwk', k.privateKey);
    return { sk: unb64u(j.d), pk: unb64u(j.x) };
  }
  async function newIdentity() { return { x: await newX25519(), ed: await newEd25519() }; }

  async function keys(dh1, dh2, ePub, sPub, rPub) {
    const ikm = await subtle.importKey('raw', cat(dh1, dh2), 'HKDF', false, ['deriveBits']);
    const okm = new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: cat(LABEL_MSG, ePub, sPub, rPub) }, ikm, 44 * 8));
    return { key: await subtle.importKey('raw', okm.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), nonce: okm.slice(32, 44) };
  }

  // ------------------------------------------------------------ padding
  function pad(plain) {
    const need = plain.length + 1;
    for (const b of BUCKETS) if (need <= b) { const o = new Uint8Array(b); o.set(plain); o[plain.length] = 0x80; return o; }
    throw new MsgError('message too long');
  }
  function unpad(p) {
    let i = p.length;
    while (i > 0 && p[i - 1] === 0) i--;
    if (i === 0 || p[i - 1] !== 0x80) throw new MsgError('bad padding');
    return p.slice(0, i - 1);
  }
  function checkText(text) {
    if (Array.from(text).length > MAX_CHARS) throw new MsgError('text longer than ' + MAX_CHARS + ' characters');
    if (enc.encode(text).length > MAX_TEXT_BYTES) throw new MsgError('text longer than ' + MAX_TEXT_BYTES + ' UTF-8 bytes');
  }
  const recipientHint = async pk => (await sha256(pk)).slice(0, 4);

  // ------------------------------------------------------------ envelope
  // sender: {sk, pk} (X25519). msgId and convId: 8 bytes. eph: optional {sk, pk} (tests only).
  async function seal({ sender, recipientPk, type = T_TEXT, msgId, convId, counter, text = '', eph }) {
    if (msgId.length !== 8 || convId.length !== 8) throw new MsgError('ids must be 8 bytes');
    checkText(text);
    eph = eph || await newX25519();
    const r = await xPub(recipientPk);
    const dh1 = await dh(await xPriv(eph.sk, eph.pk), r);
    const dh2 = await dh(await xPriv(sender.sk, sender.pk), r);
    const { key, nonce } = await keys(dh1, dh2, eph.pk, sender.pk, recipientPk);
    const plain = cat(Uint8Array.of(type), msgId, convId, u32(counter), enc.encode(text));
    const prefix = cat(Uint8Array.of(VERSION), await recipientHint(recipientPk), eph.pk);
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: prefix, tagLength: 128 }, key, pad(plain)));
    return cat(prefix, ct);
  }

  // recipient: {sk, pk}. contactPks: array of known senders' X25519 public keys.
  // Returns null when not for us or not authenticated by any known contact.
  async function open(wire, recipient, contactPks) {
    if (wire.length < WIRE_PREFIX + BUCKETS[0] + TAG_LEN || wire[0] !== VERSION) throw new MsgError('not an envelope');
    if (!BUCKETS.includes(wire.length - WIRE_PREFIX - TAG_LEN)) throw new MsgError('bad envelope length');
    if (!eq(wire.subarray(1, 5), await recipientHint(recipient.pk))) return null;
    const prefix = wire.slice(0, WIRE_PREFIX), body = wire.slice(WIRE_PREFIX), ePub = wire.slice(5, 37);
    const me = await xPriv(recipient.sk, recipient.pk);
    const dh1 = await dh(me, await xPub(ePub));
    for (const sPub of contactPks) {
      const dh2 = await dh(me, await xPub(sPub));
      const { key, nonce } = await keys(dh1, dh2, ePub, sPub, recipient.pk);
      let padded;
      try { padded = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: prefix, tagLength: 128 }, key, body)); } catch (e) { continue; }
      const plain = unpad(padded);
      if (plain.length < HEADER_LEN) throw new MsgError('short plaintext');
      const dv = new DataView(plain.buffer, plain.byteOffset, plain.length);
      return { senderPk: sPub, type: plain[0], msgId: plain.slice(1, 9), convId: plain.slice(9, 17), counter: dv.getUint32(17), text: dec.decode(plain.slice(HEADER_LEN)) };
    }
    return null;
  }

  // ------------------------------------------------------------ identity
  // ed: {sk, pk} (Ed25519). xPk: X25519 public key. Returns the signed bundle bytes.
  async function makeBundle(ed, xPk, name) {
    const nb = enc.encode(name);
    if (nb.length > 32) throw new MsgError('name longer than 32 bytes');
    const body = cat(ed.pk, xPk, Uint8Array.of(nb.length), nb);
    const key = await subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', d: b64u(ed.sk), x: b64u(ed.pk) }, { name: 'Ed25519' }, false, ['sign']);
    const sig = new Uint8Array(await subtle.sign('Ed25519', key, cat(LABEL_ID, body)));
    return cat(body, sig);
  }
  async function readBundle(b) {
    if (b.length < 161 - 32) throw new MsgError('bundle too short');
    const n = b[64];
    if (n > 32 || b.length !== 65 + n + 64) throw new MsgError('bad bundle length');
    const body = b.slice(0, 65 + n), sig = b.slice(65 + n);
    const key = await subtle.importKey('raw', body.slice(0, 32), { name: 'Ed25519' }, false, ['verify']);
    if (!(await subtle.verify('Ed25519', key, sig, cat(LABEL_ID, body)))) throw new MsgError('bad signature');
    return { edPk: body.slice(0, 32), xPk: body.slice(32, 64), name: dec.decode(body.slice(65)) };
  }
  async function fingerprint(edPk, xPk) {
    const h = hex((await sha256(cat(LABEL_FP, edPk, xPk))).slice(0, 16));
    return h.match(/.{4}/g).join(' ');
  }

  // one-to-one conversation id: both sides derive the same 8 bytes from the two Ed25519 public keys
  async function convId(edA, edB) {
    const aFirst = (() => { for (let i = 0; i < 32; i++) if (edA[i] !== edB[i]) return edA[i] < edB[i]; return true; })();
    return (await sha256(cat(LABEL_CONV, aFirst ? edA : edB, aFirst ? edB : edA))).slice(0, 8);
  }

  // ------------------------------------------------------------ fragments
  function fragment(envelope, maxFrame, tag) {
    if (tag.length !== 2) throw new MsgError('tag must be 2 bytes');
    if (envelope.length <= maxFrame) return [envelope];
    const chunk = maxFrame - FRAG_HEADER;
    if (chunk < 1) throw new MsgError('frame too small');
    const parts = [];
    for (let i = 0; i < envelope.length; i += chunk) parts.push(envelope.slice(i, i + chunk));
    if (parts.length > 16) throw new MsgError('more than 16 fragments');
    return parts.map((p, i) => cat(Uint8Array.of(FRAG_MARKER), tag, Uint8Array.of((i << 4) | (parts.length - 1)), p));
  }
  function reassemble(frames) {
    if (frames.length === 1 && frames[0][0] === VERSION) return frames[0];
    const got = new Map();
    let tag = null, count = 0;
    for (const f of frames) {
      if (f.length <= FRAG_HEADER || f[0] !== FRAG_MARKER) return null;
      const t = f.slice(1, 3), idx = f[3] >> 4, n = (f[3] & 15) + 1;
      if (tag === null) { tag = t; count = n; }
      if (!eq(t, tag) || n !== count || idx >= count) return null;
      if (!got.has(idx)) got.set(idx, f.slice(FRAG_HEADER));
    }
    if (got.size !== count) return null;
    return cat(...Array.from({ length: count }, (_, i) => got.get(i)));
  }

  const api = { MsgError, VERSION, HEADER_LEN, BUCKETS, MAX_CHARS, MAX_TEXT_BYTES, T_TEXT, T_ACK, T_GROUP, T_BIND,
    hex, unhex, eq, b64u, unb64u, sha256, cat, newX25519, newEd25519, newIdentity, seal, open, makeBundle, readBundle, fingerprint, convId, fragment, reassemble, recipientHint };

  if (typeof SHTF !== 'undefined') { SHTF.lib = SHTF.lib || {}; SHTF.lib.msg = api; }
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
