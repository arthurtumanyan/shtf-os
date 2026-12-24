# SHTF OS v0.13.0 (pre-release)

Host features for the USB image, a Paint-style Images editor, BASIC serial hex mode for radio control, and a 915 MHz option for the radio modem. Modem firmware 0.3.0.

## What is new

* **USB image: Wi-Fi.** The Host app scans for networks, connects (passphrase 8 to 63 characters), lists saved networks and forgets them, with no reboot. Up to 8 networks are kept in `wifi.conf` on `SHTF_DATA`; at boot the first listed is tried and, if it is refused, the next. The passphrase is stored as plain text on that partition: remove `wifi.conf` before giving the stick to anyone.
* **USB image: power off on the taskbar,** shown only when the Host bridge is present. It asks first and offers to save an unsaved vault.
* **Terminal: SSH on the USB image.** **SSH…** asks for user, host and port and opens a session through a loopback-only, one-connection `ttyd` gateway that runs `ssh` without root. Type the password and confirm the host key in the terminal; nothing is stored, and host keys are kept in memory only. Elsewhere the button still shows help.
* **Images: Paint-style editor.** Eraser, line, rectangle and ellipse (outline or filled), fill, colour picker, a colour palette, **Select** with **Crop**, and **New** for a blank picture (up to 4000 by 4000).
* **BASIC: serial hex mode.** `OPEN "serial:19200:hex" AS #1` sends and receives raw bytes as hex text, for protocols such as Icom CI-V. New example `civ_freq.bas` reads an Icom radio's frequency. There is no built-in transmit safeguard; a program that keys a radio is responsible for unkeying it.
* **Radio: 915 MHz option (North America).** A second modem image for 902-928 MHz with one 500 kHz channel, 14 dBm and no duty-cycle rest. The modem reports its band; Messenger follows it. The flasher page asks which band your board is for. See the notice below.

## Radio firmware 0.3.0

Download `shtf-modem-heltec-v3-0.3.0.bin` (UK and Europe, 868 MHz) and `shtf-modem-heltec-v3-us-0.3.0.bin` (North America) with their `.sha256` files from the assets, or use `flash.html`, which holds both. Firmware 0.1.0 and 0.2.0 still work with this version, as 868 MHz modems. Flashing and troubleshooting: `docs/RADIO_MODEM.md`.

## Please read: still new and experimental

* The **915 MHz image is not tested on a board yet.** It has been checked only against the protocol rules on a PC. Whether a nominal 500 kHz LoRa channel meets the 6 dB bandwidth rule of FCC 15.247 and RSS-247 has not been measured, and you are responsible for meeting the rules where you use it. Use a board sold for the 915 MHz band. A tester in the US or Canada is welcome: open an issue.
* Never put sealed messages on amateur-radio frequencies. The 33 cm amateur band overlaps 902-928 MHz.
* The notes for v0.12.0 still apply: no independent security review of the message sealing, no forward secrecy, groups not in yet.
* SSH, Wi-Fi and power off were tested on a real USB image. CI-V was tested against a simulated port, not a radio.

## USB image

The 0.13.0 USB image (`shtfos-0.13.0-x86_64.iso`) is a separate release with its own checksum. It carries this bundle.

## Verify the download

SHTF OS: check the bundle fingerprint on the boot screen against the one in the release notes. Firmware and the USB image: `shasum -a 256 <file>` must match the `.sha256` file.
