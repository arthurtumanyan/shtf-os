"""SHTF messenger: reference implementation of the sealed envelope, spec v1.

Independent of the JavaScript implementation (src/lib-msg.js). Both must produce
identical bytes for the vectors in vectors.json.

Requires: pip3 install cryptography
"""
import hashlib
import struct

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

VERSION = 1
HEADER_LEN = 21            # type 1 | message id 8 | conversation id 8 | counter 4
BUCKETS = (64, 128, 192)   # padded plaintext sizes
TAG_LEN = 16
WIRE_PREFIX = 1 + 4 + 32   # version | recipient hint | ephemeral public key
MAX_CHARS = 160            # Unicode code points
MAX_TEXT_BYTES = BUCKETS[-1] - HEADER_LEN - 1   # 170: one byte is the 0x80 padding marker
FRAG_MARKER = 0xF0
FRAG_HEADER = 4

T_TEXT, T_ACK, T_GROUP, T_BIND = 1, 2, 3, 4

LABEL_MSG = b"SHTF-MSG-1"
LABEL_ID = b"SHTF-ID-1"
LABEL_FP = b"SHTF-FP-1"
LABEL_CONV = b"SHTF-CONV-1"


class MsgError(Exception):
    pass


def sha256(b):
    return hashlib.sha256(b).digest()


def x_public(sk):
    return X25519PrivateKey.from_private_bytes(sk).public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def ed_public(seed):
    return Ed25519PrivateKey.from_private_bytes(seed).public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def recipient_hint(recipient_pk):
    return sha256(recipient_pk)[:4]


# ---------------------------------------------------------------- padding
def pad(plain):
    """ISO 7816-4 padding to the smallest bucket: 0x80 then zeros."""
    need = len(plain) + 1
    for b in BUCKETS:
        if need <= b:
            return plain + b"\x80" + b"\x00" * (b - need)
    raise MsgError("message too long")


def unpad(padded):
    i = len(padded)
    while i > 0 and padded[i - 1] == 0:
        i -= 1
    if i == 0 or padded[i - 1] != 0x80:
        raise MsgError("bad padding")
    return padded[:i - 1]


# ---------------------------------------------------------------- key schedule
def _keys(dh1, dh2, e_pub, s_pub, r_pub):
    info = LABEL_MSG + e_pub + s_pub + r_pub
    okm = HKDF(algorithm=hashes.SHA256(), length=44, salt=None, info=info).derive(dh1 + dh2)
    return okm[:32], okm[32:44]   # AES-256 key, 12-byte nonce


def check_text(text):
    n = len(text)   # Python str length is in code points
    if n > MAX_CHARS:
        raise MsgError("text longer than %d characters" % MAX_CHARS)
    if len(text.encode("utf-8")) > MAX_TEXT_BYTES:
        raise MsgError("text longer than %d UTF-8 bytes" % MAX_TEXT_BYTES)


def seal(sender_sk, recipient_pk, mtype, msg_id, conv_id, counter, text="", eph_sk=None):
    """Return the wire envelope. msg_id and conv_id are 8 bytes each."""
    if len(msg_id) != 8 or len(conv_id) != 8:
        raise MsgError("ids must be 8 bytes")
    check_text(text)
    sender_pk = x_public(sender_sk)
    if eph_sk is None:
        eph_sk = X25519PrivateKey.generate().private_bytes(
            serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption())
    e_pub = x_public(eph_sk)
    r = X25519PublicKey.from_public_bytes(recipient_pk)
    dh1 = X25519PrivateKey.from_private_bytes(eph_sk).exchange(r)
    dh2 = X25519PrivateKey.from_private_bytes(sender_sk).exchange(r)
    key, nonce = _keys(dh1, dh2, e_pub, sender_pk, recipient_pk)
    plain = struct.pack(">B8s8sI", mtype, msg_id, conv_id, counter) + text.encode("utf-8")
    prefix = bytes([VERSION]) + recipient_hint(recipient_pk) + e_pub
    return prefix + AESGCM(key).encrypt(nonce, pad(plain), prefix)


def open_envelope(wire, recipient_sk, contact_pks):
    """Return (sender_pk, message dict), or None when the envelope is not for us
    or no known contact authenticates it. Raises MsgError for malformed input."""
    if len(wire) < WIRE_PREFIX + BUCKETS[0] + TAG_LEN or wire[0] != VERSION:
        raise MsgError("not an envelope")
    ct_len = len(wire) - WIRE_PREFIX - TAG_LEN
    if ct_len not in BUCKETS:
        raise MsgError("bad envelope length")
    recipient_pk = x_public(recipient_sk)
    if wire[1:5] != recipient_hint(recipient_pk):
        return None
    prefix, body = wire[:WIRE_PREFIX], wire[WIRE_PREFIX:]
    e_pub = wire[5:37]
    me = X25519PrivateKey.from_private_bytes(recipient_sk)
    dh1 = me.exchange(X25519PublicKey.from_public_bytes(e_pub))
    for s_pub in contact_pks:
        dh2 = me.exchange(X25519PublicKey.from_public_bytes(s_pub))
        key, nonce = _keys(dh1, dh2, e_pub, s_pub, recipient_pk)
        try:
            plain = unpad(AESGCM(key).decrypt(nonce, body, prefix))
        except InvalidTag:
            continue
        if len(plain) < HEADER_LEN:
            raise MsgError("short plaintext")
        mtype, msg_id, conv_id, counter = struct.unpack(">B8s8sI", plain[:HEADER_LEN])
        text = plain[HEADER_LEN:].decode("utf-8")
        return s_pub, {"type": mtype, "msg_id": msg_id, "conv_id": conv_id, "counter": counter, "text": text}
    return None


# ---------------------------------------------------------------- identity
def make_bundle(ed_seed, x_pk, name):
    nb = name.encode("utf-8")
    if len(nb) > 32:
        raise MsgError("name longer than 32 bytes")
    ed_pk = ed_public(ed_seed)
    body = ed_pk + x_pk + bytes([len(nb)]) + nb
    sig = Ed25519PrivateKey.from_private_bytes(ed_seed).sign(LABEL_ID + body)
    return body + sig


def read_bundle(bundle):
    """Verify and parse an identity bundle. Raises MsgError if invalid."""
    if len(bundle) < 32 + 32 + 1 + 64:
        raise MsgError("bundle too short")
    n = bundle[64]
    if n > 32 or len(bundle) != 65 + n + 64:
        raise MsgError("bad bundle length")
    body, sig = bundle[:65 + n], bundle[65 + n:]
    ed_pk, x_pk = body[:32], body[32:64]
    try:
        Ed25519PublicKey.from_public_bytes(ed_pk).verify(sig, LABEL_ID + body)
    except InvalidSignature:
        raise MsgError("bad signature")
    return {"ed_pk": ed_pk, "x_pk": x_pk, "name": body[65:].decode("utf-8")}


def fingerprint(ed_pk, x_pk):
    """128-bit fingerprint as eight groups of four hex digits."""
    h = sha256(LABEL_FP + ed_pk + x_pk)[:16].hex()
    return " ".join(h[i:i + 4] for i in range(0, 32, 4))


# ---------------------------------------------------------------- fragments
def fragment(envelope, max_frame, tag):
    """Split an envelope into frames of at most max_frame bytes. tag is 2 bytes."""
    if len(tag) != 2:
        raise MsgError("tag must be 2 bytes")
    if len(envelope) <= max_frame:
        return [envelope]
    chunk = max_frame - FRAG_HEADER
    if chunk < 1:
        raise MsgError("frame too small")
    parts = [envelope[i:i + chunk] for i in range(0, len(envelope), chunk)]
    if len(parts) > 16:
        raise MsgError("more than 16 fragments")
    n = len(parts)
    return [bytes([FRAG_MARKER]) + tag + bytes([(i << 4) | (n - 1)]) + p for i, p in enumerate(parts)]


def reassemble(frames):
    """Return the envelope, or None if fragments are missing or inconsistent."""
    if len(frames) == 1 and frames[0][:1] == bytes([VERSION]):
        return frames[0]
    got = {}
    tag = count = None
    for f in frames:
        if len(f) <= FRAG_HEADER or f[0] != FRAG_MARKER:
            return None
        t, idx, n = f[1:3], f[3] >> 4, (f[3] & 15) + 1
        if tag is None:
            tag, count = t, n
        if t != tag or n != count or idx >= count:
            return None
        got.setdefault(idx, f[FRAG_HEADER:])
    if len(got) != count:
        return None
    return b"".join(got[i] for i in range(count))


def conv_id(ed_pk_a, ed_pk_b):
    """Conversation id for a one-to-one chat: both sides derive the same 8 bytes."""
    lo, hi = sorted([ed_pk_a, ed_pk_b])
    return hashlib.sha256(LABEL_CONV + lo + hi).digest()[:8]
