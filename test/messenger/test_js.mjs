import { webcrypto } from 'node:crypto';
const crypto = globalThis.crypto || webcrypto;
// Check the JavaScript implementation against vectors.json, then write js_out.json for the Python check.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../../src/lib-msg.js');
const V = JSON.parse(fs.readFileSync(process.argv[2] || 'vectors.json', 'utf8'));
const I = V.identities, u = M.unhex, h = M.hex;
let ok = 0;
const check = (c, w) => { if (!c) { console.log('FAIL:', w); process.exit(1); } ok++; };
const pair = (n, k) => ({ sk: u(I[n][k + '_sk']), pk: u(I[n][k + '_pk']) });

for (const s of V.seals) {
  const wire = await M.seal({ sender: pair(s.sender, 'x'), recipientPk: u(I[s.recipient].x_pk), type: s.type, msgId: u(s.msg_id), convId: u(s.conv_id),
    counter: s.counter, text: s.text, eph: { sk: u(s.eph_sk), pk: u(s.eph_pk) } });
  check(h(wire) === s.wire, 'seal ' + s.name);
  const r = await M.open(u(s.wire), pair(s.recipient, 'x'), [u(I[s.sender].x_pk)]);
  check(r && h(r.senderPk) === I[s.sender].x_pk && r.text === s.text && r.counter === s.counter && r.type === s.type && h(r.msgId) === s.msg_id && h(r.convId) === s.conv_id, 'open ' + s.name);
}
for (const [n, i] of Object.entries(I)) {
  check(h(await M.makeBundle(pair(n, 'ed'), u(i.x_pk), i.name)) === i.bundle, 'bundle ' + n);
  const rb = await M.readBundle(u(i.bundle));
  check(rb.name === i.name && h(rb.xPk) === i.x_pk && h(rb.edPk) === i.ed_pk, 'read bundle ' + n);
  check(await M.fingerprint(u(i.ed_pk), u(i.x_pk)) === i.fingerprint, 'fingerprint ' + n);
}
for (const r of V.reject) {
  try {
    const res = await M.open(u(r.wire), pair(r.recipient, 'x'), r.contacts.map(c => u(I[c].x_pk)));
    check(r.expect === 'null' && res === null, 'reject ' + r.name);
  } catch (e) { check(r.expect === 'error' && e instanceof M.MsgError, 'reject ' + r.name + ' ' + e); }
}
for (const a of V.accept) {
  const res = await M.open(u(a.wire), pair(a.recipient, 'x'), a.contacts.map(c => u(I[c].x_pk)));
  check(res && h(res.senderPk) === I[a.sender].x_pk, 'accept ' + a.name);
}
for (const c of V.conv_ids) check(h(await M.convId(u(I[c.a].ed_pk), u(I[c.b].ed_pk))) === c.conv_id, 'conv id ' + c.a + '-' + c.b);
for (const f of V.fragments) {
  const env = u(V.seals.find(s => s.name === f.envelope_from).wire);
  const frames = M.fragment(env, f.max_frame, u(f.tag));
  check(frames.map(h).join() === f.frames.join(), 'fragment ' + f.max_frame);
  check(M.eq(M.reassemble([...frames].reverse()), env), 'reassemble reversed ' + f.max_frame);
  if (frames.length > 1) check(M.reassemble(frames.slice(0, -1)) === null, 'missing fragment');
}
for (const l of V.limits) {
  let accepted = true;
  try { await M.seal({ sender: pair('alice', 'x'), recipientPk: u(I.bob.x_pk), msgId: new Uint8Array(8), convId: new Uint8Array(8), counter: 0, text: l.char.repeat(l.repeat) }); }
  catch (e) { accepted = false; }
  check(accepted === l.ok, 'limit ' + l.char + l.repeat);
}
for (const b of V.bad_bundles) {
  let bad = false;
  try { await M.readBundle(u(b.bundle)); } catch (e) { bad = true; }
  check(bad, 'bad bundle ' + b.name);
}
// fresh random identities and ephemeral keys: JS seals, Python must open (see check_js_output.py)
const a = await M.newIdentity(), bo = await M.newIdentity();
const out = [];
for (const [i, text] of ['hello from JS', 'x'.repeat(160), 'Caf\u00e9 \u2713 \U0001F30D'].entries()) {
  const msgId = crypto.getRandomValues(new Uint8Array(8)), convId = crypto.getRandomValues(new Uint8Array(8));
  const wire = await M.seal({ sender: a.x, recipientPk: bo.x.pk, msgId, convId, counter: 10 + i, text });
  out.push({ wire: h(wire), text, counter: 10 + i, msg_id: h(msgId), conv_id: h(convId) });
}
fs.writeFileSync('js_out.json', JSON.stringify({ sender_pk: h(a.x.pk), recipient_sk: h(bo.x.sk), messages: out, bundle: h(await M.makeBundle(a.ed, a.x.pk, 'JS User')) }));
console.log('javascript: ' + ok + ' checks passed');
