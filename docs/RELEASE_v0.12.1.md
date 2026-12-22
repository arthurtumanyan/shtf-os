# SHTF OS v0.12.1 (pre-release)

Radio update: clearer screens on the Heltec board, a sensible duty-cycle default and a testing override. Firmware 0.2.0.

## What is new

* **Board screens.** The Heltec V3 has one usable button, so the screens now say what it does. A short press shows the next page. Holding PRG for 1.5 s runs the action named at the bottom of the screen (test message on Home, clear counters on Activity). A new Duty cycle page shows the limit, the rest after each message and a progress bar.
* **Duty cycle.** The standard and other presets now use 10 %, the limit of the 869.4 to 869.65 MHz band. A message of 0.6 s on air is followed by a rest of about 6 s, where it was 63 s.
* **Override for testing.** Messenger > Radio has a box that switches the rest between messages off (firmware 0.2.0 or later). The duty-cycle limit is a legal limit, so you are responsible for keeping to it. The board shows a warning, and the box switches itself off when you disconnect. Band, frequency and power limits still apply.

## Radio firmware

Download `shtf-modem-heltec-v3-0.2.0.bin` and its `.sha256` from the assets below. Flashing steps and troubleshooting: `docs/RADIO_MODEM.md`. Firmware 0.1.0 still works with this version; the override box appears only with 0.2.0.

SHA-256 of the firmware image: see the `.sha256` file.

## Please read: still new and experimental

The notes for v0.12.0 apply: no independent security review of the message sealing, no forward secrecy, radio settings for the UK and EU 868 MHz licence-exempt bands only, never on amateur-radio frequencies, groups not in yet.

## Verify the download

SHTF OS: check the bundle fingerprint on the boot screen against the one in the release notes. Firmware: `shasum -a 256 <file>` must match the `.sha256` file.
