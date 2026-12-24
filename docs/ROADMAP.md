# SHTF OS roadmap

Plans, not promises. Items move between lists as they are tested or dropped. Open an issue to ask for something or to volunteer as a tester.

## Released in v0.13.0

Wi-Fi picker and multi-network Wi-Fi, taskbar power off and SSH on the USB image; the Paint-style Images editor; BASIC serial hex mode; the 915 MHz modem image. See `docs/RELEASE_v0.13.0.md`.

## Radio (LoRa modem)

- **915 MHz region profile (US and Canada), requested in issue #2.** Built in v0.13.0 but not yet run on a board. Waiting for a tester with a 902-928 MHz Heltec V3. Whether LoRa at a nominal 500 kHz meets the 6 dB bandwidth rule (47 CFR 15.247, ISED RSS-247) still needs measuring.
- **Other LoRa boards.** Each needs its own pin map, display code and volunteer testers.
- **Two-board range testing** and published results.

## Planned

- **Messenger groups,** capped at 6 members.

## Possible

- Opt-in `--min` build (whitespace and comments removed) next to the readable build.
- BASIC system API design document.
- APRS: receive by microphone.
- Messenger relay, PIN or QR connection set-up (parked).
- USB image builder kit as a separate repository, with a licence.
- Images: resize and further selection tools.

## To verify

- Modem flasher page on a real Heltec V3, with both images.
- The 915 MHz image on a board, and a 500 kHz channel against the bandwidth rule.
- CI-V against a real radio.
- Direct link between two networks (STUN) and TURN.
