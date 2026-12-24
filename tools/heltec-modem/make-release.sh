#!/bin/sh
# Builds the firmware and writes a single flashable image plus its SHA-256 into ./release/
# Usage: ./make-release.sh [us]     (needs PlatformIO: python3 -m pip install --user platformio)
#   no argument: the 868 MHz (UK/EU) image;  "us": the 902-928 MHz (North America) image
set -e
cd "$(dirname "$0")"
PIO_HOME="${PLATFORMIO_CORE_DIR:-$HOME/.platformio}"
PY="$PIO_HOME/penv/bin/python"; [ -x "$PY" ] || PY=python3
ENVN=heltec_v3; NAME=heltec-v3; if [ "$1" = us ]; then ENVN=heltec_v3_us; NAME=heltec-v3-us; elif [ -n "$1" ]; then echo "usage: ./make-release.sh [us]"; exit 2; fi
if command -v pio >/dev/null 2>&1; then pio run -e "$ENVN"; else python3 -m platformio run -e "$ENVN"; fi
B=.pio/build/$ENVN
ESPTOOL="$PIO_HOME/packages/tool-esptoolpy/esptool.py"
BOOT_APP0="$PIO_HOME/packages/framework-arduinoespressif32/tools/partitions/boot_app0.bin"
for f in "$B/bootloader.bin" "$B/partitions.bin" "$B/firmware.bin" "$ESPTOOL" "$BOOT_APP0"; do [ -f "$f" ] || { echo "missing $f"; exit 1; }; done
V=$(sed -n 's/.*FW_MAJOR = \([0-9]*\), FW_MINOR = \([0-9]*\), FW_PATCH = \([0-9]*\).*/\1.\2.\3/p' src/modem_core.hpp)
[ -n "$V" ] || { echo "could not read the version"; exit 1; }
mkdir -p release
OUT="release/shtf-modem-$NAME-$V.bin"
"$PY" "$ESPTOOL" --chip esp32s3 merge_bin -o "$OUT" --flash_mode dio --flash_freq 80m --flash_size 8MB \
  0x0 "$B/bootloader.bin" 0x8000 "$B/partitions.bin" 0xe000 "$BOOT_APP0" 0x10000 "$B/firmware.bin"
( cd release && shasum -a 256 "$(basename "$OUT")" > "$(basename "$OUT").sha256" && cat "$(basename "$OUT").sha256" )
echo "Image: tools/heltec-modem/$OUT"
echo "Test it: flash only this file at 0x0 to a board and check it boots and connects."
