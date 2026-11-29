import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'app');
const distDir = path.join(root, 'dist');

// esbuild's JS API starts a child process over pipes, which is unavailable in
// some locked-down build environments. The CLI with inherited stdio is
// equivalent and works everywhere, so the build shells out to it directly.
function esbuildBinary() {
  const platform = process.platform;
  const arch = process.arch;
  const packageName = `${platform}-${arch}`;
  const name = platform === 'win32' ? 'esbuild.exe' : 'esbuild';
  return path.join(root, 'node_modules', '@esbuild', packageName, name);
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

cpSync(path.join(appDir, 'index.html'), path.join(distDir, 'index.html'));
cpSync(path.join(appDir, 'projector.html'), path.join(distDir, 'projector.html'));
cpSync(path.join(appDir, 'css'), path.join(distDir, 'css'), { recursive: true });
if (existsSync(path.join(appDir, 'assets'))) {
  cpSync(path.join(appDir, 'assets'), path.join(distDir, 'assets'), { recursive: true });
}

const binary = esbuildBinary();
if (!existsSync(binary)) {
  console.error(`esbuild binary not found at ${binary}. Run: npm install --ignore-scripts`);
  process.exit(1);
}

const commonArgs = [
  '--bundle',
  '--format=iife',
  '--platform=browser',
  '--target=chrome120',
  '--sourcemap',
];

execFileSync(
  binary,
  [
    path.join(appDir, 'js', 'main.js'),
    ...commonArgs,
    `--outfile=${path.join(distDir, 'app.js')}`,
  ],
  { stdio: 'inherit' },
);

execFileSync(
  binary,
  [
    path.join(appDir, 'js', 'projector.js'),
    ...commonArgs,
    `--outfile=${path.join(distDir, 'projector.js')}`,
  ],
  { stdio: 'inherit' },
);

console.log('built dist/');
