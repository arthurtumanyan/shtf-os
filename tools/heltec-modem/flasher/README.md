# SHTF modem flasher page

Builds one self-contained `flash.html` that writes a released modem image to a Heltec WiFi LoRa 32 V3 from Chrome or Edge (Web Serial, esptool-js). The firmware is embedded in the page; nothing is uploaded.

```
npm install
node build-flash.mjs <shtf-modem-heltec-v3-VERSION.bin> <modem-version> <release-tag> <sha256-from-the-.sha256-file> [--us <shtf-modem-heltec-v3-us-VERSION.bin> <sha256-of-that-file>]
# for example
node build-flash.mjs ~/Downloads/shtf-modem-heltec-v3-0.3.0.bin 0.3.0 v0.13.0 <sha256> --us ~/Downloads/shtf-modem-heltec-v3-us-0.3.0.bin <sha256>
```

With `--us` the page asks which band the board is for (UK / Europe 868 MHz or North America 902-928 MHz) and offers the matching image; without it, only the 868 MHz image. The build stops if an image does not match the hash you give it. The page works out the SHA-256 of the embedded image again in the browser, shows it next to the published one, and will not flash if they differ. The image is the merged one from `make-release.sh`, written at address 0.

Host the one file over https. Rebuild it for each firmware release. `flash.html` bundles esptool-js (Apache-2.0, Espressif Systems).
