// Builds one self-contained flash.html from a released modem image.
// first run: npm install   (then the build bundles esptool-js itself)
// usage: node build-flash.mjs <image.bin> <modem-version> <release-tag> [expected-sha256] [--us <us-image.bin> [expected-us-sha256]]
// With --us the page offers both bands (UK/EU 868 MHz and North America 902-928 MHz) with a band selector; without it only the 868 MHz image is offered.
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const argv = process.argv.slice(2), ui = argv.indexOf('--us'), usArgs = ui >= 0 ? argv.splice(ui) .slice(1) : [];
const [bin, ver, tag, expect] = argv;
const usBin = usArgs[0], usExpect = usArgs[1];
if (!bin || !ver || !tag) { console.error('usage: node build-flash.mjs <image.bin> <modem-version> <release-tag> [expected-sha256]'); process.exit(1); }
const here = path.dirname(new URL(import.meta.url).pathname);
const data = fs.readFileSync(bin);
const sha = crypto.createHash('sha256').update(data).digest('hex');
const usData = usBin ? fs.readFileSync(usBin) : Buffer.alloc(0), usSha = usBin ? crypto.createHash('sha256').update(usData).digest('hex') : '';
if (usExpect && usExpect.toLowerCase() !== usSha) { console.error('US image hash ' + usSha + ' does not match expected ' + usExpect); process.exit(1); }
if (expect && expect.toLowerCase() !== sha) { console.error('image hash ' + sha + ' does not match expected ' + expect); process.exit(1); }
execFileSync(path.join(here, 'node_modules/.bin/esbuild'), ['entry.js','--bundle','--minify','--format=iife','--platform=browser','--target=chrome100','--outfile=esptool.bundle.js'], { cwd: here, stdio: 'inherit' });
const sc = path.join(here, 'node_modules/esptool-js/package.json');
const esptoolVer = JSON.parse(fs.readFileSync(sc, 'utf8')).version;
const bundle = fs.readFileSync(path.join(here, 'esptool.bundle.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
let t = fs.readFileSync(path.join(here, 'src/template.html'), 'utf8');
const rep = { VERSION: ver, SIZE: String(data.length), RELEASE: tag.replace(/^v/, ''), RELEASE_TAG: tag, SHA: sha, ESPTOOL: esptoolVer, US_SHA: usSha, US_SIZE: String(usData.length) };
t = t.replace('@@ESPTOOL_BUNDLE@@', () => bundle).replace('@@FW_B64@@', () => data.toString('base64')).replace('@@US_B64@@', () => usData.toString('base64'));
for (const [k, v] of Object.entries(rep)) t = t.split('@@' + k + '@@').join(v);
if (/@@[A-Z_]+@@/.test(t)) { console.error('unfilled placeholder'); process.exit(1); }
fs.writeFileSync(path.join(here, 'flash.html'), t);
console.log('flash.html', t.length, 'bytes; 868 image sha256', sha + (usBin ? '; 915 image sha256 ' + usSha : '; no 915 MHz image'));
