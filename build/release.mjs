import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Release step: zip the portable folder and publish SHA-256 checksums.
 * Run after build/portable.mjs (npm run package:win does both).
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const meta = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const productName = meta.productName || meta.name;
const version = meta.version;
const releaseDir = path.join(root, 'release');
const winDir = path.join(releaseDir, 'win64');
const exeName = `${productName}.exe`;
const exePath = path.join(winDir, exeName);

if (!existsSync(exePath)) {
  console.error('Portable build missing. Run: npm run package:win');
  process.exit(1);
}

const zipName = `${productName}-${version}-win64.zip`;
const zipPath = path.join(releaseDir, zipName);
rmSync(zipPath, { force: true });
execFileSync('tar', ['-a', '-c', '-f', zipPath, '-C', releaseDir, 'win64'], { stdio: 'inherit' });

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const sums = [`${sha256(exePath)}  win64/${exeName}`, `${sha256(zipPath)}  ${zipName}`];
writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), `${sums.join('\n')}\n`);

console.log(`zip: ${zipPath}`);
console.log(sums.join('\n'));
