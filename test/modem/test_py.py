import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shtf_modem as m
v = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vectors.json'))); n = bad = 0
def ok(c, s):
    global n, bad
    n += 1
    if not c: bad += 1; print('FAIL', s)
ok(m.crc16(b'123456789') == v['crc']['check'], 'crc')
for f in v['frames']:
    w = m.encode(f['type'], f['seq'], bytes.fromhex(f['payload'])); ok(w.hex() == f['wire'], 'encode ' + f['name'])
    fr, b = m.decode_stream(w); ok(fr == [(f['type'], f['seq'], bytes.fromhex(f['payload']))] and b == 0, 'decode ' + f['name'])
w = bytes.fromhex(v['frames'][3]['wire']); acc = 0
for i in range(1, len(w) - 1):
    c = bytearray(w); c[i] ^= 0x40; fr, b = m.decode_stream(bytes(c)); acc += len(fr)
ok(acc == 0, 'flips rejected')
for a in v['airtime']:
    c = dict(freqKHz=869525, bw=1, sf=a['sf'], cr=5, power=14, sync=0x5A, preamble=8, duty=10); ok(abs(m.airtime_ms(c, a['len']) - a['ms']) < 0.01, 'air')
for c in v['configs']:
    r = m.check_config(c['cfg']); ok(bool(r) == c['ok'], c['name'])
print(('%d FAILED of %d' % (bad, n)) if bad else '%d checks passed' % n); sys.exit(1 if bad else 0)
