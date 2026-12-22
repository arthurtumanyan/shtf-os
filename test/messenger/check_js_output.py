"""Python opens envelopes and a bundle produced by JavaScript with random keys."""
import json, shtf_msg as m
J = json.load(open("js_out.json"))
sk, spk = bytes.fromhex(J["recipient_sk"]), bytes.fromhex(J["sender_pk"])
for x in J["messages"]:
    r = m.open_envelope(bytes.fromhex(x["wire"]), sk, [spk])
    assert r and r[1]["text"] == x["text"] and r[1]["counter"] == x["counter"] and r[1]["msg_id"].hex() == x["msg_id"], x
b = m.read_bundle(bytes.fromhex(J["bundle"]))
assert b["name"] == "JS User" and b["x_pk"] == spk
print("python opened %d JS-sealed envelopes and the JS bundle" % len(J["messages"]))
