'use strict';

/**
 * Portable path resolution.
 *
 * The whole point of this app is that it can live on a USB stick and be moved
 * between machines whose drive letters differ. Therefore we never persist an
 * absolute path: we walk up from the executable until we find the marker file
 * that sits next to the `data/` folder, and everything is derived from that.
 */

const path = require('node:path');
const fs = require('node:fs');

const MARKER_NAME = 'portable.marker';
const MAX_WALK_UP = 10;
const DATA_SUBDIRS = ['tournaments', 'autosave', 'backups', 'logs', 'exports'];

function findPortableRoot(startDir, markerName = MARKER_NAME) {
  let dir = path.resolve(startDir);
  for (let depth = 0; depth < MAX_WALK_UP; depth += 1) {
    if (fs.existsSync(path.join(dir, markerName))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * @param {{execPath: string, appPath: string, isPackaged?: boolean, env?: NodeJS.ProcessEnv}} options
 * @returns {{root: string, dataDir: string, mode: 'portable'|'development'}}
 */
function resolvePortablePaths({ execPath, appPath, isPackaged = false, env = process.env }) {
  const startDir = env.PORTABLE_EXECUTABLE_DIR || path.dirname(execPath);
  const fromExe = findPortableRoot(startDir);
  // Without a marker (e.g. only release/win64 was copied to a stick), keep the
  // data next to the executable so the folder is still self-contained.
  const root = fromExe || (isPackaged ? path.dirname(execPath) : path.resolve(appPath));
  return {
    root,
    dataDir: path.join(root, 'data'),
    mode: fromExe ? 'portable' : isPackaged ? 'standalone' : 'development',
  };
}

function ensureDataLayout(dataDir) {
  for (const sub of DATA_SUBDIRS) {
    fs.mkdirSync(path.join(dataDir, sub), { recursive: true });
  }
  return dataDir;
}

/** True when the data folder is writable; a read-only stick must not lose work. */
function isWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.write-probe-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

/** Write via temp file + rename so a yanked USB stick never leaves a half file. */
function writeFileAtomic(target, contents) {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmp, contents, 'utf8');
  fs.renameSync(tmp, target);
  return target;
}

/** Keep a small rolling set of backups next to the tournament file. */
function backupFile(target, backupDir, keep = 10) {
  if (!fs.existsSync(target)) return null;
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(backupDir, `${path.basename(target)}.${stamp}.bak`);
  fs.copyFileSync(target, dest);
  const entries = fs
    .readdirSync(backupDir)
    .filter((name) => name.startsWith(path.basename(target)) && name.endsWith('.bak'))
    .sort();
  for (const stale of entries.slice(0, Math.max(0, entries.length - keep))) {
    try {
      fs.unlinkSync(path.join(backupDir, stale));
    } catch {
      /* best effort */
    }
  }
  return dest;
}

module.exports = {
  MARKER_NAME,
  findPortableRoot,
  resolvePortablePaths,
  ensureDataLayout,
  isWritable,
  writeFileAtomic,
  backupFile,
};
