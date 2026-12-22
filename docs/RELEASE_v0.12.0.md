# SHTF OS v0.12.0 (pre-release)

New: **Messenger**, with a direct link and a LoRa radio option, plus a firmware image for the Heltec WiFi LoRa 32 V3.

## What is new

* **Messenger** (Communications). End-to-end encrypted 160-character messages between SHTF OS users. Keys, contacts and messages stay in your vault. Hand a message over as a text code, a file or a QR code, send it over a direct browser-to-browser link, or send it by radio. Receipts confirm delivery.
* **Radio (LoRa).** Messenger talks to a Heltec WiFi LoRa 32 V3 over USB (Chrome or Edge). The board enforces licence-exempt 868 MHz channels, 14 dBm and the duty-cycle limit, shows status and help on its screen, and has a test button.
* **Direct link.** Two codes (OFFER and ANSWER), no server. An optional STUN server in **Network** helps across the internet; `tools/stun-server.py` is a small one you can run yourself.
* **BASIC Examples** menu with two games.

## Radio firmware

Download `shtf-modem-heltec-v3-0.1.0.bin` and its `.sha256` from the assets below. Flashing steps and troubleshooting: `docs/RADIO_MODEM.md`. Firmware source: `tools/heltec-modem/`.

SHA-256 of the firmware image: see the `.sha256` file.

## Please read: this is new and experimental

* The message sealing has not had an independent security review.
* No forward secrecy: if a long-term key is ever stolen, messages saved from the past could be read.
* A direct link shows each side's network address to the other. A STUN server operator sees yours.
* Radio is a broadcast. Anyone in range can tell that a packet was sent and how large it was, not what it says.
* The radio settings are for the UK and EU 868 MHz licence-exempt bands only. Check the rules where you are. Never send sealed messages on amateur-radio frequencies.
* Groups are not in yet. Chrome and Edge are tested; Firefox and Safari are not, and have no USB radio support.
* The firmware was tested with a single board against a simulated modem and on the air. Two-board range testing is just beginning, so reports of range and any problems are very welcome.

## Verify the download

SHTF OS: check the bundle fingerprint shown on the boot screen against the one in the release notes. Firmware: `shasum -a 256 <file>` must match the `.sha256` file.
