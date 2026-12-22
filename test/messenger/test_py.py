"""Check the Python reference against vectors.json."""
import json, sys
import shtf_msg as m

V = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "vectors.json"))
I = V["identities"]
b = lambda n, k: bytes.fromhex(I[n][k])
ok = 0

def check(cond, what):
    global ok
    if not cond:
        print("FAIL:", what); sys.exit(1)
    ok += 1

for s in V["seals"]:
    wire = bytes.fromhex(s["wire"])
    check(m.seal(b(s["sender"], "x_sk"), b(s["recipient"], "x_pk"), s["type"], bytes.fromhex(s["msg_id"]),
                 bytes.fromhex(s["conv_id"]), s["counter"], s["text"], eph_sk=bytes.fromhex(s["eph_sk"])) == wire, "seal " + s["name"])
    r = m.open_envelope(wire, b(s["recipient"], "x_sk"), [b(s["sender"], "x_pk")])
    check(r is not None and r[0] == b(s["sender"], "x_pk") and r[1]["text"] == s["text"] and r[1]["counter"] == s["counter"]
          and r[1]["type"] == s["type"] and r[1]["msg_id"].hex() == s["msg_id"], "open " + s["name"])
for n, i in I.items():
    check(m.make_bundle(b(n, "ed_sk"), b(n, "x_pk"), i["name"]).hex() == i["bundle"], "bundle " + n)
    check(m.read_bundle(bytes.fromhex(i["bundle"]))["name"] == i["name"], "read bundle " + n)
    check(m.fingerprint(b(n, "ed_pk"), b(n, "x_pk")) == i["fingerprint"], "fingerprint " + n)
for r in V["reject"]:
    try:
        res = m.open_envelope(bytes.fromhex(r["wire"]), b(r["recipient"], "x_sk"), [b(c, "x_pk") for c in r["contacts"]])
        check(r["expect"] == "null" and res is None, "reject " + r["name"])
    except m.MsgError:
        check(r["expect"] == "error", "reject " + r["name"])
for a in V["accept"]:
    res = m.open_envelope(bytes.fromhex(a["wire"]), b(a["recipient"], "x_sk"), [b(c, "x_pk") for c in a["contacts"]])
    check(res is not None and res[0] == b(a["sender"], "x_pk"), "accept " + a["name"])
for f in V["fragments"]:
    env = bytes.fromhex(next(s for s in V["seals"] if s["name"] == f["envelope_from"])["wire"])
    frames = m.fragment(env, f["max_frame"], bytes.fromhex(f["tag"]))
    check([x.hex() for x in frames] == f["frames"], "fragment %d" % f["max_frame"])
    check(m.reassemble(list(reversed(frames))) == env, "reassemble reversed %d" % f["max_frame"])
    if len(frames) > 1:
        check(m.reassemble(frames[:-1]) is None, "missing fragment")
for bb in V["bad_bundles"]:
    try:
        m.read_bundle(bytes.fromhex(bb["bundle"])); check(False, "bad bundle " + bb["name"])
    except m.MsgError:
        ok += 1
for c in V["conv_ids"]:
    check(m.conv_id(b(c["a"], "ed_pk"), b(c["b"], "ed_pk")).hex() == c["conv_id"], "conv id %s-%s" % (c["a"], c["b"]))
check(m.conv_id(b("alice", "ed_pk"), b("bob", "ed_pk")) == m.conv_id(b("bob", "ed_pk"), b("alice", "ed_pk")), "conv id symmetric")
print("python: %d checks passed" % ok)
