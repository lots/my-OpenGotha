import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Portable Windows build without electron-builder.
 *
 * Layout produced (the whole thing can be copied to a USB stick):
 *   release/win64/my-OpenGotha.exe
 *   release/win64/resources/app/{dist,electron,package.json}
 *
 * The app locates the USB root by walking up from the exe until it finds
 * ../portable.marker, so the data folder always lands next to the marker.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
const outDir = path.join(root, 'release', 'win64');
const distDir = path.join(root, 'dist');
const meta = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const productName = meta.productName || meta.name;
const exeName = `${productName}.exe`;

if (!existsSync(electronDist)) {
  console.error('Electron runtime not found. Run: npm install --ignore-scripts, then node node_modules/electron/install.js');
  process.exit(1);
}
if (!existsSync(path.join(distDir, 'app.js'))) {
  console.error('Renderer bundle missing. Run: npm run build');
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(electronDist, outDir, { recursive: true });
renameSync(path.join(outDir, 'electron.exe'), path.join(outDir, exeName));

const exePath = path.join(outDir, exeName);
const iconPath = path.join(root, 'app', 'assets', 'icon.ico');
if (existsSync(iconPath)) {
  const candidates = [
    path.join(root, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe'),
    path.join(root, 'node_modules', 'rcedit', 'bin', 'rcedit.exe'),
  ];
  const rcedit = candidates.find((candidate) => existsSync(candidate));
  if (rcedit) {
    try {
      execFileSync(
        rcedit,
        [
          exePath,
          '--set-icon',
          iconPath,
          '--set-file-version',
          meta.version,
          '--set-product-version',
          meta.version,
          '--set-version-string',
          'ProductName',
          productName,
          '--set-version-string',
          'FileDescription',
          `${productName} — Go tournament manager (personal study fork of OpenGotha)`,
          '--set-version-string',
          'CompanyName',
          'my-OpenGotha contributors',
          '--set-version-string',
          'LegalCopyright',
          'GPL-3.0-or-later; original OpenGotha © Luc Vannier',
        ],
        { stdio: 'inherit' },
      );
      console.log('exe icon and version metadata applied');
    } catch (error) {
      console.warn(`rcedit skipped: ${error.message}`);
    }
  }
}

const appDir = path.join(outDir, 'resources', 'app');
mkdirSync(appDir, { recursive: true });
cpSync(path.join(root, 'dist'), path.join(appDir, 'dist'), { recursive: true });
cpSync(path.join(root, 'electron'), path.join(appDir, 'electron'), { recursive: true });
if (existsSync(path.join(root, 'shared'))) {
  cpSync(path.join(root, 'shared'), path.join(appDir, 'shared'), { recursive: true });
}
for (const extra of ['LICENSE', 'NOTICE', 'README.md']) {
  const from = path.join(root, extra);
  if (existsSync(from)) cpSync(from, path.join(outDir, extra));
}
const guide = path.join(root, 'docs', 'USER-GUIDE.md');
if (existsSync(guide)) cpSync(guide, path.join(outDir, 'USER-GUIDE.md'));
if (existsSync(path.join(root, 'docs'))) {
  cpSync(path.join(root, 'docs'), path.join(outDir, 'docs'), { recursive: true });
}

const portabilityNote = `${productName} ${meta.version} — portable Go tournament manager
============================================================

A personal study fork of OpenGotha, the tournament manager by Luc Vannier:
https://github.com/lucvannier/opengotha
This is a test of concept, kept for own study. It is not a maintained release,
and it is not affiliated with or endorsed by the original author.

1. Extract the complete ZIP to a folder first. Do not run the exe from inside
   the ZIP preview: it needs the resources folder next to it.
2. Double-click Start ${productName}.bat (recommended) or ${exeName}.
3. Tournaments, settings and autosaves are stored in the data folder next to
   this file. Nothing is installed on the host machine.
4. If nothing opens, run Diagnose.bat and share diagnose.txt. On older
   machines try "${productName} (safe mode).bat".
5. No network connection is required.
6. Fan needs no account. Sign in with admin / admin (change the password) to
   manage users and roles.

Documentation: README.md and USER-GUIDE.md
Licence: GPL-3.0-or-later (see LICENSE); original OpenGotha © Luc Vannier.
`;
writeFileSync(path.join(outDir, 'README.txt'), portabilityNote);

const packagedMeta = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify(
    {
      name: packagedMeta.name,
      productName,
      version: packagedMeta.version,
      description: packagedMeta.description,
      license: packagedMeta.license,
      main: 'electron/main.js',
    },
    null,
    2,
  ),
);

writeFileSync(
  path.join(outDir, `${productName} (safe mode).bat`),
  `@echo off\r\nrem Use this if the window does not start on an old machine.\r\nstart "" "%~dp0${exeName}" --safe-mode\r\n`,
);

const launcher = `@echo off
setlocal
cd /d "%~dp0"
if not exist "${exeName}" goto missing
if not exist "resources\\app\\dist\\index.html" goto incomplete

start "" "${exeName}"
ping -n 4 127.0.0.1 >nul
call :running && exit /b 0

echo Normal start failed, retrying in compatibility mode...
start "" "${exeName}" --no-sandbox
ping -n 5 127.0.0.1 >nul
call :running && exit /b 0

echo.
echo ${productName} could not start.
echo Run Diagnose.bat and send the generated diagnose.txt for support.
pause
exit /b 1

:running
tasklist /FI "IMAGENAME eq ${exeName}" 2>nul | find /I "${exeName}" >nul
exit /b %errorlevel%

:missing
echo ${exeName} was not found. Extract the complete ZIP first.
pause
exit /b 1

:incomplete
echo This folder is incomplete. Extract the complete ZIP, then run this file again.
pause
exit /b 1
`;

const diagnose = `@echo off
setlocal
cd /d "%~dp0"
set "REPORT=%~dp0diagnose.txt"
(
  echo ${productName} diagnostics
  echo Date: %DATE% %TIME%
  echo Folder: %CD%
  echo.
  echo Files in this folder:
  dir /b
  echo.
  echo resources\\app:
  dir /b resources\\app
  echo.
  echo Running ${productName} processes:
  tasklist /FI "IMAGENAME eq ${exeName}"
  echo.
  echo startup.log:
  if exist data\\logs\\startup.log type data\\logs\\startup.log
  echo.
  echo audit.log:
  if exist data\\logs\\audit.log type data\\logs\\audit.log
) > "%REPORT%" 2>&1
echo Report written to %REPORT%
notepad "%REPORT%"
`;

writeFileSync(path.join(outDir, `Start ${productName}.bat`), launcher.replace(/\n/g, '\r\n'));
writeFileSync(path.join(outDir, 'Diagnose.bat'), diagnose.replace(/\n/g, '\r\n'));

console.log(`portable build ready: ${outDir}`);
