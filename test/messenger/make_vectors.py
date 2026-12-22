"""Generate vectors.json from the Python reference. All keys are derived from fixed
labels, so the file is reproducible. Test keys only; never use them for real messages."""
import json
import sys

import shtf_msg as m

H = lambda b: b.hex()


def seed(kind, name):
    return m.sha256(("shtf-vector-%s-%s" % (kind, name)).encode())


ids = {}
for n in ("alice", "bob", "carol"):
    xsk, edsk = seed("x", n), seed("ed", n)
    xpk, edpk = m.x_public(xsk), m.ed_public(edsk)
    bundle = m.make_bundle(edsk, xpk, n.capitalize())
    ids[n] = {"name": n.capitalize(), "x_sk": H(xsk), "x_pk": H(xpk), "ed_sk": H(edsk), "ed_pk": H(edpk),
              "bundle": H(bundle), "fingerprint": m.fingerprint(edpk, xpk)}

B = lambda n, k: bytes.fromhex(ids[n][k])

cases = [
    ("short text, 64-byte bucket", "alice", "bob", m.T_TEXT, "Hello Bob", 1),
    ("43 characters, 128-byte bucket", "alice", "bob", m.T_TEXT, "x" * 43, 2),
    ("42 characters, 64-byte bucket limit", "bob", "alice", m.T_TEXT, "y" * 42, 3),
    ("160 characters, 192-byte bucket", "alice", "bob", m.T_TEXT, ("0123456789" * 16), 4),
    ("multibyte text", "carol", "bob", m.T_TEXT, "Caf\u00e9 \u2713 \U0001F30D", 5),
    ("acknowledgement, empty text", "bob", "alice", m.T_ACK, "", 6),
    ("empty text message", "alice", "carol", m.T_TEXT, "", 7),
    ("channel binding, 64 hex characters", "bob", "alice", m.T_BIND, "0123456789abcdef" * 4, 0),
]

seals = []
for i, (label, s, r, t, text, counter) in enumerate(cases):
    eph_sk = seed("eph", i)
    msg_id = m.sha256(b"msgid-%d" % i)[:8]
    conv_id = m.sha256(("conv-%s-%s" % (min(s, r), max(s, r))).encode())[:8]
    wire = m.seal(B(s, "x_sk"), B(r, "x_pk"), t, msg_id, conv_id, counter, text, eph_sk=eph_sk)
    seals.append({"name": label, "sender": s, "recipient": r, "type": t, "msg_id": H(msg_id), "conv_id": H(conv_id),
                  "counter": counter, "text": text, "eph_sk": H(eph_sk), "eph_pk": H(m.x_public(eph_sk)),
                  "wire": H(wire), "wire_length": len(wire)})

big = next(s for s in seals if s["name"].startswith("160"))
env = bytes.fromhex(big["wire"])
fragments = []
for mf, tag in ((100, b"\xab\xcd"), (255, b"\x12\x34"), (64, b"\x00\x01")):
    frames = m.fragment(env, mf, tag)
    fragments.append({"envelope_from": big["name"], "max_frame": mf, "tag": H(tag), "frames": [H(f) for f in frames]})

good = bytes.fromhex(seals[0]["wire"])


def flip(b, i):
    x = bytearray(b)
    x[i] ^= 1
    return bytes(x)


reject = [
    {"name": "flipped ciphertext bit", "wire": H(flip(good, 40)), "recipient": "bob", "contacts": ["alice"], "expect": "null"},
    {"name": "flipped tag bit", "wire": H(flip(good, len(good) - 1)), "recipient": "bob", "contacts": ["alice"], "expect": "null"},
    {"name": "flipped hint", "wire": H(flip(good, 2)), "recipient": "bob", "contacts": ["alice"], "expect": "null"},
    {"name": "flipped ephemeral key", "wire": H(flip(good, 10)), "recipient": "bob", "contacts": ["alice"], "expect": "null"},
    {"name": "addressed to someone else", "wire": H(good), "recipient": "carol", "contacts": ["alice"], "expect": "null"},
    {"name": "sender not a contact", "wire": H(good), "recipient": "bob", "contacts": ["carol"], "expect": "null"},
    {"name": "truncated by one byte", "wire": H(good[:-1]), "recipient": "bob", "contacts": ["alice"], "expect": "error"},
    {"name": "unknown version", "wire": H(bytes([2]) + good[1:]), "recipient": "bob", "contacts": ["alice"], "expect": "error"},
]
accept = [
    {"name": "sender found among several contacts", "wire": H(good), "recipient": "bob", "contacts": ["carol", "alice"], "sender": "alice"},
]

limits = [
    {"char": "a", "repeat": 160, "ok": True},
    {"char": "a", "repeat": 161, "ok": False},
    {"char": "\u00e9", "repeat": 85, "ok": True},    # 170 UTF-8 bytes
    {"char": "\u00e9", "repeat": 86, "ok": False},   # 172 UTF-8 bytes
]
for l in limits:
    try:
        m.seal(B("alice", "x_sk"), B("bob", "x_pk"), 1, b"\0" * 8, b"\0" * 8, 0, l["char"] * l["repeat"])
        assert l["ok"], l
    except m.MsgError:
        assert not l["ok"], l

bad_bundles = []
good_bundle = bytes.fromhex(ids["alice"]["bundle"])
bad_bundles.append({"name": "flipped name byte", "bundle": H(flip(good_bundle, 66))})
bad_bundles.append({"name": "flipped signature bit", "bundle": H(flip(good_bundle, len(good_bundle) - 1))})
bad_bundles.append({"name": "truncated", "bundle": H(good_bundle[:-1])})

conv_ids = []
for a_, b_ in (("alice", "bob"), ("bob", "alice"), ("alice", "carol"), ("bob", "carol")):
    conv_ids.append({"a": a_, "b": b_, "conv_id": H(m.conv_id(B(a_, "ed_pk"), B(b_, "ed_pk")))})

out = {"spec": "SHTF messenger envelope v1", "note": "test keys only", "identities": ids, "seals": seals,
       "fragments": fragments, "reject": reject, "accept": accept, "limits": limits, "bad_bundles": bad_bundles, "conv_ids": conv_ids}
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "vectors.json", "w"), indent=1)
print("wrote vectors:", len(seals), "seals,", len(fragments), "fragment sets,", len(reject), "reject cases")
