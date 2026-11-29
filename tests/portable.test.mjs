import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  findPortableRoot,
  resolvePortablePaths,
  writeFileAtomic,
  backupFile,
} = require('../electron/portable.js');

function tempWorkspace() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'opengotha-test-'));
  return base;
}

test('findPortableRoot walks up to the marker and stops there', () => {
  const base = tempWorkspace();
  try {
    fs.writeFileSync(path.join(base, 'portable.marker'), 'x');
    const nested = path.join(base, 'release', 'win64');
    fs.mkdirSync(nested, { recursive: true });
    assert.equal(findPortableRoot(nested), base);
    assert.equal(findPortableRoot(base), base);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('findPortableRoot returns null when no marker exists', () => {
  const base = tempWorkspace();
  try {
    const nested = path.join(base, 'a', 'b');
    fs.mkdirSync(nested, { recursive: true });
    assert.equal(findPortableRoot(nested), null);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('resolvePortablePaths derives a drive-letter independent data dir', () => {
  const base = tempWorkspace();
  try {
    fs.writeFileSync(path.join(base, 'portable.marker'), 'x');
    const execPath = path.join(base, 'release', 'win64', 'my-OpenGotha.exe');
    fs.mkdirSync(path.dirname(execPath), { recursive: true });

    const paths = resolvePortablePaths({ execPath, appPath: path.join(base, 'app'), env: {} });
    assert.equal(paths.mode, 'portable');
    assert.equal(paths.dataDir, path.join(base, 'data'));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('resolvePortablePaths falls back to the app path in development', () => {
  const base = tempWorkspace();
  try {
    const appPath = path.join(base, 'webapp');
    const execPath = path.join(base, 'node_modules', 'electron', 'dist', 'electron.exe');
    fs.mkdirSync(path.dirname(execPath), { recursive: true });

    const paths = resolvePortablePaths({ execPath, appPath, env: {} });
    assert.equal(paths.mode, 'development');
    assert.equal(paths.dataDir, path.join(appPath, 'data'));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('resolvePortablePaths keeps data beside a packaged exe without marker', () => {
  const base = tempWorkspace();
  try {
    const exe = path.join(base, 'release', 'win64', 'my-OpenGotha.exe');
    fs.mkdirSync(path.dirname(exe), { recursive: true });

    const paths = resolvePortablePaths({
      execPath: exe,
      appPath: path.join(base, 'release', 'win64', 'resources', 'app'),
      isPackaged: true,
      env: {},
    });
    assert.equal(paths.dataDir, path.join(base, 'release', 'win64', 'data'));
    assert.equal(paths.mode, 'standalone');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('writeFileAtomic leaves no temp files behind', () => {
  const base = tempWorkspace();
  try {
    const target = path.join(base, 'tournament.xml');
    writeFileAtomic(target, '<Tournament/>');
    assert.equal(fs.readFileSync(target, 'utf8'), '<Tournament/>');
    const leftovers = fs.readdirSync(base).filter((name) => name.endsWith('.tmp'));
    assert.deepEqual(leftovers, []);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('backupFile keeps a bounded rolling history', () => {
  const base = tempWorkspace();
  try {
    const target = path.join(base, 'tournament.xml');
    const backupDir = path.join(base, 'backups');
    fs.writeFileSync(target, 'v1');
    for (let i = 0; i < 12; i += 1) {
      backupFile(target, backupDir, 10);
      // Distinct timestamps are not required for the rotation logic, but the
      // filenames must remain unique enough to count.
      fs.writeFileSync(target, `v${i + 2}`);
      fs.utimesSync(target, new Date(), new Date(Date.now() + i * 1000));
    }
    const backups = fs.readdirSync(backupDir).filter((name) => name.endsWith('.bak'));
    assert.ok(backups.length <= 10 + 1, `expected <= 11 backups, got ${backups.length}`);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
