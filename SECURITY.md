# Security Policy

SHTF OS is © 2026 Scot D Forshaw, released under Apache-2.0.

## Reporting a vulnerability

Report privately through GitHub: **Security tab > Report a vulnerability** on this repository. Do not open a public issue for a vulnerability.

Include the version and the build (`shtf-os.html` or `shtf-os-net.html`), the browser and operating system, the steps to reproduce, and the impact you expect.

Handling is best effort by one maintainer:
- Acknowledgement within 7 days.
- A fix or a mitigation plan as soon as the report is confirmed.
- Public disclosure after a fix is released, or 90 days after the report, whichever comes first. Earlier or later by agreement.
- Credit in the release notes if you want it.

Good-faith research on your own copies and your own vaults is welcome. Do not test against other people's systems, APRS-IS servers or weather services beyond normal use.

## Supported versions

The latest release only. Fixes ship as a new signed release.

## In scope

- Bypassing the boot verification: signature, module hashes, Content-Security-Policy check, extra-script check.
- Weaknesses in the vault format (`SHTFVLT1`): key derivation, AES-256-GCM records, the hash chain, recovery key and Shamir shares.
- Reading vault contents without the passphrase or recovery key.
- Script execution or data leakage from the sandboxed previews (HTML, SVG, mail).
- Network connections the signed Content-Security-Policy should not allow.
- Build or signing problems that let an unsigned or altered bundle pass verification.

## Out of scope

- A compromised computer or browser: key loggers, malicious extensions, screen capture, memory inspection.
- Weak passphrases guessed offline against a stolen vault.
- Physical access to an unlocked session.
- Third-party services: Open-Meteo, APRS-IS servers, time APIs, `ttyd` or other gateways.
- Social engineering, denial of service by opening a malicious file, and issues that need a modified copy that fails verification.

## Known limitations

- Not independently security-audited.
- The vault is tamper-evident through its hash chain. Detecting removal of the most recent records (rollback) needs the chain head recorded outside the vault.
- JavaScript cannot guarantee that keys or plaintext are erased from memory when a vault locks.
- The security of a vault depends on the strength of its passphrase.
- Camera and location are used only when you press Start, Locate me or Record. The browser asks for permission each time it needs to. The camera picture stays in the page; only photos you take are saved, encrypted, in the vault. The Map app makes no network requests. Imported GPX, CSV, vCard, ics and image files are parsed with size limits and checked before use.
- APRS audio only plays sound through the speaker or saves a .wav; it makes no network connection. Image editing happens in memory and writes to the vault only when you press Save.
- Weather, APRS, time sync and the Terminal's WebSocket route use the network only when you press the button for them, and only to hosts allowed by the signed Content-Security-Policy.

## Verifying a release

1. Compute the SHA-256 of the downloaded file and compare it with `shtf-os.sha256` on the release page.
2. Open the file and compare the bundle fingerprint on the boot screen with the published fingerprint.
3. Compare the publisher key with the key published in the release notes: `GSSsZ9iOwBchObx000Mctvt/8vr7PpuQVYAmKojsiTk=`.
4. Do not run a file that fails any of these checks.

Only releases signed with the publisher key are official. The names "SHTF OS" and "Toridion" and the publisher key are not licensed.
