# SHTF messenger: envelope reference code (spec v1)

Two independent implementations of the sealed message envelope, identity bundle, fingerprint, conversation id and fragmentation. They must produce identical bytes. The JavaScript one is `src/lib-msg.js`, the code the Messenger app runs. The app itself is `src/apps/messenger.js`; its end-to-end test is `test/t20_messenger.py`.

| File | Purpose |
|---|---|
| `../../src/lib-msg.js` | WebCrypto implementation (browser, Node 20+). This is the core of the built-in Messenger app (`SHTF.lib.msg`). |
| `shtf_msg.py` | Python reference (needs `pip3 install cryptography`). |
| `make_vectors.py` | Generates `vectors.json` from the Python reference. Test keys only. |
| `vectors.json` | Shared test vectors: 7 sealed messages, 3 identities, 4 conversation ids, 3 fragment sets, 8 reject cases, text limits, bad bundles. |
| `test_py.py`, `test_js.mjs`, `check_js_output.py` | Checks. |

## Run

From this folder. Needs Python 3 with `pip3 install cryptography`, and Node 20 or later.

```
python3 make_vectors.py vectors.json
python3 test_py.py
node test_js.mjs
python3 check_js_output.py
```

## Envelope

```
wire = version(1) | recipient hint(4) | ephemeral X25519 public key(32) | AES-256-GCM ciphertext + tag(16)
hint = SHA-256(recipient X25519 public key)[0:4]
key | nonce = HKDF-SHA256(ikm = DH(e, R) | DH(S, R), salt = empty,
              info = "SHTF-MSG-1" | E | S | R, length 44)      # 32-byte key, 12-byte nonce
AAD  = first 37 bytes of the wire
plaintext = type(1) | message id(8) | conversation id(8) | counter(4, big-endian) | UTF-8 text
padding   = 0x80 then zeros, to 64, 128 or 192 bytes
```

Text limit: 160 characters and 170 UTF-8 bytes. Envelope sizes: 117, 181 or 245 bytes.

Identity bundle: `Ed25519 pk(32) | X25519 pk(32) | name length(1) | name | signature(64)`, signature over `"SHTF-ID-1" | all bytes before it`.
Fingerprint: `SHA-256("SHTF-FP-1" | Ed25519 pk | X25519 pk)[0:16]`, as eight groups of four hex digits.
Fragment frame: `0xF0 | tag(2) | (index << 4 | count - 1) | chunk`, up to 16 fragments.
Conversation id (one-to-one): `SHA-256("SHTF-CONV-1" | lower Ed25519 pk | higher Ed25519 pk)[0:8]`, the keys ordered byte by byte, so both sides derive the same id.

## Message types and codes

| Type | Meaning |
|---|---|
| 1 TEXT | A message. |
| 2 ACK | Receipt. Its message id is the id of the message being acknowledged; text empty; counter 0. |
| 3 GROUP | Reserved for group messages (not in this version). |
| 4 BIND | Direct-link channel check. Text is the lowercase hex of `SHA-256(sorted local and remote DTLS fingerprints joined by "|")`; counter 0. Both sides must send the same value or the link is closed. |

Counters are per sender and per conversation, counted from 1. They are informational: duplicates are rejected by message id.

Direct links (WebRTC data channel, one binary message per envelope) are set up by swapping two codes: `SHTFOFFER1:` (t="offer") and `SHTFANSWER1:` (t="answer"), each + base64url of deflate-raw JSON `{v:1, t:"offer"|"answer", s:sender hint, r:recipient hint, sdp}`. The hints are `recipientHint` of each side's X25519 key and only route the code to the right contact. The codes hold no secrets (network addresses and a DTLS fingerprint); the BIND message is what authenticates the channel. An optional STUN server is stored in `Messenger/settings.json`; there is no TURN and no signalling server.

Hand-over codes used by the app's offline transport: an identity bundle is `SHTFID1:` + base64url, a sealed message is `SHTFMSG1:` + base64url. Files with these codes, one per line, use the extensions `.shtfid` and `.shtfmsg`.
