# SHTF radio modem protocol, version 1

The Messenger talks to a USB LoRa board (the modem) over a serial port at 115200 baud. The board only sends and receives packets.
Every message is sealed by SHTF OS before it reaches the board, so the board never holds a key and never sees plain text.

Reference code: `shtf_modem.py` (Python), `src/lib-modem.js` (browser), `tools/heltec-modem/src/modem_core.hpp` (firmware).
All three must give the same bytes. `make_vectors.py` writes `vectors.json`; `test_js.mjs`, `test_py.py` and `tools/heltec-modem/test/test_core.py` check them.

## Framing

SLIP style. A frame is `C0 <body> C0`. Inside the body, `C0` is sent as `DB DC` and `DB` as `DB DD`.
Body: `type(1) seq(1) payload(0..256) crc(2)`. CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) over type, seq and payload, big-endian.
A frame with a bad CRC, a bad escape or too many bytes is dropped. Numbers are big-endian.
The host picks `seq`; the modem repeats it in its reply. Events from the modem (RX, TEST) use seq 0.

## Host to modem

| type | name | payload |
|---|---|---|
| 01 | HELLO | protocol version (1) |
| 02 | CONFIG | freq kHz u32, bandwidth index u8 (0 62.5, 1 125, 2 250, 3 500 kHz), SF u8 (7-12), CR u8 (5-8 for 4/5-4/8), power dBm i8 (2-14), sync word u8, preamble u8 (6-32), duty permille u16 (bit 15 set = rest between packets off, testing only; the board must report capability 8) |
| 03 | TX | the packet, 1 to 255 bytes |
| 04 | STATUS | none |
| 05 | RX_ON | 1 or 0 |

## Modem to host

| type | name | payload |
|---|---|---|
| 80 | OK | echo of the command type |
| 81 | HELLO_ACK | protocol, fw major, minor, patch, board (1 = Heltec WiFi LoRa 32 V3), capabilities u16 (1 button test, 2 display, 4 duty cycle, 8 accepts the "rest off" flag, 16 can relay), max packet (255) |
| 82 | CONFIG_OK | the settings now in use (same 12 bytes as CONFIG; duty may be lower than asked) |
| 83 | TX_DONE | air time ms u32, rest ms u32 (the radio will refuse to send again for this long) |
| 84 | TX_REFUSED | reason u8 (1 duty cycle, 2 size, 3 not configured, 4 busy), wait ms u32 |
| 85 | STATUS | configured u8, rx on u8, sent u32, received u32, damaged u32, total air ms u32, wait ms u32 |
| 8F | ERROR | code u8 (1 unknown command, 2 bad length, 3 radio fault, 4 frequency not allowed, 5 value out of range, 6 sync word reserved), command type |
| 90 | RX | RSSI dBm x10 i16, SNR x4 i8, then the packet |
| 91 | TEST | kind u8 (1 = button), 3 spare bytes, text. Made by the board itself when the PRG button is held about 1.5 s. Never sent over the air. |

## Rules the modem enforces itself

* Frequency plus half the bandwidth must sit inside one of: 868.0-868.6 MHz (duty 1 %), 868.7-869.2 MHz (0.1 %), 869.4-869.65 MHz (10 %). Anything else is refused. The duty cycle is lowered to the band's limit.
* Power at most 14 dBm. Sync words 0x12, 0x34 and 0x2B (LoRaWAN, Meshtastic and the default private network) are refused.
* With the "rest off" flag (CONFIG duty bit 15) no rest is kept and TX_DONE reports a rest of 0. Frequency, power, sync and the rest of the CONFIG checks still apply, and the flag is not stored: a restart or a new CONFIG without it brings the rest back.
* After each packet the radio rests `air time x (1000 - duty) / duty`. A TX during the rest is refused with the time left. The timer survives the 49-day wrap of the millisecond clock.
* Relay mode (capability 16, firmware 0.3.0): switched on at the board, not over this protocol, and active only while no host frame has arrived for 12 seconds. Each packet heard is sent again once, byte for byte, after 300 ms plus up to 1700 ms at random; a packet heard again within 2 minutes (by its FNV-1a hash and length) is not sent again, and one heard again while waiting is not sent at all. Relayed packets always keep the duty-cycle rest. At most 8 wait; the ones heard first are dropped. Packets heard are still passed to the host as RX events. The relay setting and the last CONFIG a host sent are kept in flash; at power-up with relay on, the board sets the radio up from them (or the standard preset) after the same checks as CONFIG.
* Default settings: 869.525 MHz, 125 kHz, SF9, CR 4/5, 14 dBm, sync word 0x5A, duty 10 % (the cap of the 869.4-869.65 MHz band). A sealed message takes 0.6 to 1.2 s on air at SF9.

Check the limits against the current Ofcom rules for licence-exempt short range devices before relying on them.
