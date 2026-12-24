# SHTF OS - (c) 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
# Reference implementation of the SHTF radio modem protocol v1 (framing, CRC, config rules, airtime).
import math
END, ESC, ESC_END, ESC_ESC = 0xC0, 0xDB, 0xDC, 0xDD
BW_KHZ = [62.5, 125, 250, 500]
BANDS_EU = [(868000, 868600, 10), (868700, 869200, 1), (869400, 869650, 100)]
BANDS_US = [(902000, 928000, 1000)]
BANDS = BANDS_EU
CAP_REGION_US = 16
RESERVED_SYNC = (0x12, 0x34, 0x2B)

def crc16(b):
    c = 0xFFFF
    for x in b:
        c ^= x << 8
        for _ in range(8):
            c = ((c << 1) ^ 0x1021) & 0xFFFF if c & 0x8000 else (c << 1) & 0xFFFF
    return c

def encode(t, seq, payload=b''):
    body = bytes([t, seq]) + bytes(payload)
    body += crc16(body).to_bytes(2, 'big')
    out = bytearray([END])
    for x in body:
        if x == END: out += bytes([ESC, ESC_END])
        elif x == ESC: out += bytes([ESC, ESC_ESC])
        else: out.append(x)
    out.append(END)
    return bytes(out)

def decode_stream(data):
    frames, buf, esc, bad, over = [], bytearray(), False, 0, False
    for x in data:
        if x == END:
            if not over and (buf or esc):
                if esc or len(buf) < 4: bad += 1
                elif crc16(bytes(buf[:-2])) != int.from_bytes(buf[-2:], 'big'): bad += 1
                else: frames.append((buf[0], buf[1], bytes(buf[2:-2])))
            buf, esc, over = bytearray(), False, False
            continue
        if over: continue
        if esc:
            esc = False
            if x == ESC_END: x = END
            elif x == ESC_ESC: x = ESC
            else: over = True; bad += 1; continue
        elif x == ESC: esc = True; continue
        if len(buf) > 260: over = True; bad += 1; continue
        buf.append(x)
    return frames, bad

def cfg_bytes(c):
    return (c['freqKHz'].to_bytes(4, 'big') + bytes([c['bw'], c['sf'], c['cr'], c['power'] & 255, c['sync'], c['preamble']]) + ((c['duty'] & 0x7FFF) | (0x8000 if c.get('noDuty') else 0)).to_bytes(2, 'big'))

def band_of(f, bw, us=False):
    half = BW_KHZ[bw] / 2
    for lo, hi, cap in (BANDS_US if us else BANDS_EU):
        if f - half >= lo and f + half <= hi: return (lo, hi, cap)
    return None

def check_config(c, us=False):
    if not (0 <= c['bw'] < 4): return False
    b = band_of(c['freqKHz'], c['bw'], us)
    if not b: return False
    if not 7 <= c['sf'] <= 12 or not 5 <= c['cr'] <= 8 or not 2 <= c['power'] <= 14: return False
    if not 0 <= c['sync'] <= 255 or c['sync'] in RESERVED_SYNC: return False
    if not 6 <= c['preamble'] <= 32 or not 1 <= c['duty'] <= 1000: return False
    return True, min(c['duty'], b[2])

def airtime_ms(c, n):
    bw = BW_KHZ[c['bw']] * 1000
    tsym = 2 ** c['sf'] / bw * 1000
    de = 1 if c['sf'] >= 11 and BW_KHZ[c['bw']] <= 125 else 0
    cr = c['cr'] - 4
    npay = 8 + max(math.ceil((8 * n - 4 * c['sf'] + 28 + 16) / (4 * (c['sf'] - 2 * de))) * (cr + 4), 0)
    return (c['preamble'] + 4.25 + npay) * tsym

def rest_ms(air, duty):
    return math.ceil(air * (1000 - duty) / duty)
