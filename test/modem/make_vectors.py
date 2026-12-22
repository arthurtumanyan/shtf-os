import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import shtf_modem as m
std = dict(freqKHz=869525, bw=1, sf=9, cr=5, power=14, sync=0x5A, preamble=8, duty=10)
fr = []
for name, t, seq, pl in [('empty', 0x04, 0, b''), ('hello', 0x01, 1, bytes([1])), ('escapes', 0x03, 7, bytes([0xC0, 0xDB, 0xDC, 0xDD, 0, 255])),
                         ('config', 0x02, 2, m.cfg_bytes(std)), ('tx117', 0x03, 3, bytes(range(117))), ('max', 0x90, 255, bytes(255 - i % 7 for i in range(256)))]:
    fr.append(dict(name=name, type=t, seq=seq, payload=pl.hex(), wire=m.encode(t, seq, pl).hex()))
air = []
for sf in (7, 9, 11, 12):
    for n in (117, 181, 245):
        c = dict(std, sf=sf); air.append(dict(sf=sf, len=n, ms=round(m.airtime_ms(c, n), 3), rest=m.rest_ms(m.airtime_ms(c, n), 10)))
cfgs = []
for name, d in [('std', {}), ('lowband', dict(freqKHz=868300)), ('edge-lo', dict(freqKHz=868063)), ('edge-hi', dict(freqKHz=868540)), ('mid', dict(freqKHz=869000)), ('gap', dict(freqKHz=868650)),
                ('outside', dict(freqKHz=915000)), ('wide', dict(bw=3)), ('sf6', dict(sf=6)), ('pwr', dict(power=20)), ('sync-lorawan', dict(sync=0x34)), ('duty0', dict(duty=0)),
                ('duty-clamp-low', dict(freqKHz=868300, duty=100)), ('duty-clamp-mid', dict(freqKHz=869000, duty=100)), ('pre', dict(preamble=5))]:
    c = dict(std, **d); r = m.check_config(c)
    cfgs.append(dict(name=name, cfg=c, ok=bool(r) and r is not False, duty=(r[1] if r else None)))
json.dump(dict(frames=fr, airtime=air, configs=cfgs, crc=dict(check=m.crc16(b'123456789'))), open(os.path.join(os.path.dirname(__file__), 'vectors.json'), 'w'), indent=1)
print('vectors written; crc check', hex(m.crc16(b'123456789')))
