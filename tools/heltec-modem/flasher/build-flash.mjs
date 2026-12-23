// Builds one self-contained flash.html from a released modem image.
// first run: npm install   (then the build bundles esptool-js itself)
// usage: node build-flash.mjs <image.bin> <modem-version> <release-tag> [expected-sha256]
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const [bin, ver, tag, expect] = process.argv.slice(2);
if (!bin || !ver || !tag) { console.error('usage: node build-flash.mjs <image.bin> <modem-version> <release-tag> [expected-sha256]'); process.exit(1); }
const here = path.dirname(new URL(import.meta.url).pathname);
const data = fs.readFileSync(bin);
const sha = crypto.createHash('sha256').update(data).digest('hex');
if (expect && expect.toLowerCase() !== sha) { console.error('image hash ' + sha + ' does not match expected ' + expect); process.exit(1); }
execFileSync(path.join(here, 'node_modules/.bin/esbuild'), ['entry.js','--bundle','--minify','--format=iife','--platform=browser','--target=chrome100','--outfile=esptool.bundle.js'], { cwd: here, stdio: 'inherit' });
const sc = path.join(here, 'node_modules/esptool-js/package.json');
const esptoolVer = JSON.parse(fs.readFileSync(sc, 'utf8')).version;
const bundle = fs.readFileSync(path.join(here, 'esptool.bundle.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
let t = fs.readFileSync(path.join(here, 'src/template.html'), 'utf8');
const rep = { VERSION: ver, SIZE: String(data.length), RELEASE: tag.replace(/^v/, ''), RELEASE_TAG: tag, SHA: sha, ESPTOOL: esptoolVer };
t = t.replace('@@ESPTOOL_BUNDLE@@', () => bundle).replace('@@FW_B64@@', () => data.toString('base64'));
for (const [k, v] of Object.entries(rep)) t = t.split('@@' + k + '@@').join(v);
if (/@@[A-Z_]+@@/.test(t)) { console.error('unfilled placeholder'); process.exit(1); }
fs.writeFileSync(path.join(here, 'flash.html'), t);
console.log('flash.html', t.length, 'bytes; image sha256', sha);
