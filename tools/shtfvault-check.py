#!/usr/bin/env python3
"""shtfvault-check: inspect, salvage and export a .shtfvault file. Never modifies the original.

  python3 shtfvault-check.py VAULT                       chain report (no passphrase needed)
  python3 shtfvault-check.py VAULT --truncate OUT        copy of the valid part of the chain (no passphrase)
  python3 shtfvault-check.py VAULT --pass                also test every record (asks for the passphrase)
  python3 shtfvault-check.py VAULT --pass --salvage OUT  new loadable vault from every record that checks out
  python3 shtfvault-check.py VAULT --pass --export DIR   write the newest good version of each file to DIR

--pass needs: pip3 install cryptography    The passphrase is typed at the prompt, never on the command line.
Format: SHTFVLT1 | u32 hlen | header JSON | { u32 rlen | record }*  (see src/vault.js)
"""
import sys, os, json, struct, hashlib, base64, getpass, unicodedata, argparse

def sha(b): return hashlib.sha256(b).digest()
def u32(n): return struct.pack('>I', n)

def parse(path):
    data = open(path, 'rb').read()
    if len(data) < 16 or data[:8] != b'SHTFVLT1':
        sys.exit('Not an SHTF vault file.')
    hlen = struct.unpack('>I', data[8:12])[0]
    hdr_bytes = data[12:12 + hlen]
    hdr = json.loads(hdr_bytes)
    off = 12 + hlen
    recs, problems = [], []
    while off < len(data):
        if off + 4 > len(data):
            problems.append('partial record header at byte %d' % off); break
        rl = struct.unpack('>I', data[off:off + 4])[0]
        start = off + 4
        if rl < 64 or start + rl > len(data):
            problems.append('record %d: length %d runs past the end of the file (%d bytes left) at byte %d'
                            % (len(recs), rl, len(data) - start, off))
            break
        recs.append({'off': off, 'bytes': data[start:start + rl]})
        off = start + rl
    return data, hdr, hdr_bytes, recs, problems

def chain(hdr_bytes, recs):
    exp = sha(hdr_bytes)
    bad = []
    for i, r in enumerate(recs):
        b = r['bytes']
        seq = struct.unpack('>I', b[:4])[0]
        r['seq'], r['prev'] = seq, b[4:36]
        r['link_ok'] = (b[4:36] == exp) and seq == i
        if not r['link_ok']:
            bad.append(i)
        exp = sha(b)
    return bad

def split(b):
    seq = struct.unpack('>I', b[:4])[0]; prev = b[4:36]; ivm = b[36:48]
    ml = struct.unpack('>I', b[48:52])[0]
    return seq, prev, ivm, b[52:52 + ml], b[52 + ml:64 + ml], b[64 + ml:]

def aad(seq, prev, role): return u32(seq) + prev + bytes([role])

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('vault'); ap.add_argument('--pass', dest='ask', action='store_true')
    ap.add_argument('--truncate'); ap.add_argument('--salvage'); ap.add_argument('--export')
    a = ap.parse_args()
    for o in (a.truncate, a.salvage):
        if o and os.path.exists(o): sys.exit('Refusing to overwrite ' + o)
        if o and os.path.abspath(o) == os.path.abspath(a.vault): sys.exit('Output must differ from the input.')

    data, hdr, hdr_bytes, recs, problems = parse(a.vault)
    bad = chain(hdr_bytes, recs)
    print('File        %s (%d bytes)' % (os.path.basename(a.vault), len(data)))
    print('Header      created %s  id %s  iterations %s' % (hdr.get('created'), hdr.get('id'), hdr.get('iter')))
    print('Records     %d readable' % len(recs))
    for p in problems: print('PROBLEM     ' + p)
    if not bad: print('Chain       OK, every record links to the one before')
    else:
        print('Chain       BROKEN at record(s): ' + ', '.join(map(str, bad[:20])) + (' ...' if len(bad) > 20 else ''))
        f = bad[0]
        lo = max(0, f - 3)
        print('  records around the first break (seq, byte offset, length):')
        for i in range(lo, min(len(recs), f + 4)):
            print('   %s %4d  offset %10d  length %10d  link %s' % ('>' if i == f else ' ', i, recs[i]['off'], len(recs[i]['bytes']), 'ok' if recs[i]['link_ok'] else 'BAD'))
        print('  Record %d does not link to the hash of record %d as stored in the file, so record %d' % (f, f - 1, f - 1))
        print('  (or the link inside record %d) was changed after it was written.' % f)
        if len(bad) == 1 and f + 1 < len(recs):
            print('  Only one link is wrong; the records after it chain correctly to each other.')

    if a.truncate:
        keep = max(bad[0] - 1, 0) if bad else len(recs)
        with open(a.truncate, 'wb') as o:
            o.write(data[:12 + len(hdr_bytes)])
            for r in recs[:keep]: o.write(u32(len(r['bytes'])) + r['bytes'])
        print('Wrote %s with records 0-%d: the part of the chain that is proven intact. The record before the break and everything after it are left out.' % (a.truncate, keep - 1))

    if not a.ask: return
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError:
        sys.exit('pip3 install cryptography   (needed for --pass)')
    pw = getpass.getpass('Vault passphrase (not shown): ')
    key = hashlib.pbkdf2_hmac('sha256', unicodedata.normalize('NFKC', pw).encode(), base64.b64decode(hdr['salt']), hdr['iter'], 32)
    g = AESGCM(key)
    try:
        g.decrypt(base64.b64decode(hdr['check']['iv']), base64.b64decode(hdr['check']['ct']), b'hdr')
    except Exception:
        sys.exit('Wrong passphrase.')
    good, fails = [], []
    for r in recs:
        seq, prev, ivm, mct, ivd, dct = split(r['bytes'])
        try:
            meta = json.loads(g.decrypt(ivm, mct, aad(seq, prev, 77)))
        except Exception:
            fails.append((seq, 'metadata does not authenticate')); continue
        try:
            body = g.decrypt(ivd, dct, aad(seq, prev, 68))
        except Exception:
            fails.append((seq, 'data does not authenticate (%s, %s bytes)' % (meta.get('name'), meta.get('size')))); continue
        if meta.get('op') == 'put' and hashlib.sha256(body).hexdigest() != meta.get('sha'):
            fails.append((seq, 'data decrypts but its SHA-256 differs from the recorded one (%s)' % meta.get('name'))); continue
        good.append((r, meta, body))
    print('Authentication: %d of %d records are intact.' % (len(good), len(recs)))
    for s, why in fails: print('  record %d: %s' % (s, why))
    if not fails: print('  Every record decrypts and matches its recorded SHA-256.')

    if a.export:
        os.makedirs(a.export, exist_ok=True)
        latest = {}
        for r, m, body in good:
            if m['op'] == 'put': latest[m['name']] = body
            else: latest.pop(m['name'], None)
        base = os.path.abspath(a.export)
        for name, body in latest.items():
            p = os.path.abspath(os.path.join(base, name))
            if not p.startswith(base + os.sep): continue
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p, 'wb').write(body)
        print('Exported %d files to %s' % (len(latest), a.export))

    if a.salvage:
        out = [data[:12 + len(hdr_bytes)]]
        prev = sha(hdr_bytes)
        for n, (r, m, body) in enumerate(good):
            import secrets
            ivm, ivd = secrets.token_bytes(12), secrets.token_bytes(12)
            mct = g.encrypt(ivm, json.dumps(m, separators=(',', ':')).encode(), aad(n, prev, 77))
            dct = g.encrypt(ivd, body, aad(n, prev, 68))
            rec = u32(n) + prev + ivm + u32(len(mct)) + mct + ivd + dct
            out.append(u32(len(rec)) + rec)
            prev = sha(rec)
        open(a.salvage, 'wb').write(b''.join(out))
        print('Wrote %s with %d records re-chained (same passphrase). Open it in SHTF OS and keep the original.' % (a.salvage, len(good)))

main()
