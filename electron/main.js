'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');

const {
  resolvePortablePaths,
  ensureDataLayout,
  isWritable,
  writeFileAtomic,
  backupFile,
} = require('./portable');
const { buildMenu } = require('./menu');
const aclDb = require('./db');
const ACL_DEFS = require('../shared/acl.json');

const isSmoke = process.argv.includes('--smoke');
const openProjectorArg = process.argv.includes('--projector');
const isSafeMode = process.argv.includes('--safe-mode');
const isTrace = process.argv.includes('--trace');

function trace(message) {
  if (!isTrace) return;
  try {
    fs.appendFileSync(path.join(paths.dataDir, 'trace.log'), `${new Date().toISOString()} ${message}\n`);
  } catch {
    /* tracing must never break startup */
  }
}
const openArg = (() => {
  const inline = process.argv.find((arg) => arg.startsWith('--open='));
  if (inline) return inline.slice('--open='.length);
  const index = process.argv.indexOf('--open');
  return index >= 0 ? process.argv[index + 1] : null;
})();
const viewArg = (() => {
  const inline = process.argv.find((arg) => arg.startsWith('--view='));
  return inline ? inline.slice('--view='.length) : null;
})();
const importArg = (() => {
  const inline = process.argv.find((arg) => arg.startsWith('--import='));
  return inline ? inline.slice('--import='.length) : null;
})();
const roundArg = (() => {
  const inline = process.argv.find((arg) => arg.startsWith('--round='));
  return inline ? Number(inline.slice('--round='.length)) : null;
})();
const themeArg = (() => {
  const inline = process.argv.find((arg) => arg.startsWith('--theme='));
  return inline ? inline.slice('--theme='.length) : null;
})();
const paths = resolvePortablePaths({
  execPath: process.execPath,
  appPath: app.getAppPath(),
  isPackaged: app.isPackaged,
});

function startupLog(message) {
  try {
    const dir = path.join(paths.dataDir, 'logs');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'startup.log'), `${new Date().toISOString()} ${message}\n`);
  } catch {
    /* logging must never prevent startup */
  }
}

startupLog(`main-start mode=${paths.mode} root=${paths.root}`);

let aclReady = false;
let sessionUsername = null;

function currentSession() {
  if (!aclReady) {
    return {
      authenticated: false,
      userId: null,
      username: 'fan',
      displayName: 'Fan',
      roleId: 'fan',
      roleName: 'Fan',
      capabilities: [...(ACL_DEFS.defaults.fan || [])],
      mustChangePassword: false,
    };
  }
  if (sessionUsername) {
    const session = aclDb.getSession(sessionUsername);
    if (session) return session;
    sessionUsername = null;
  }
  return aclDb.sessionFor(null);
}

function can(capability) {
  return currentSession().capabilities.includes(capability);
}

function requireCapability(capability) {
  if (!can(capability)) {
    throw new Error(`Not permitted: ${capability}`);
  }
}

function requireAnyCapability(capabilities) {
  if (!capabilities.some((capability) => can(capability))) {
    throw new Error(`Not permitted: ${capabilities.join(' or ')}`);
  }
}

function auditAcl(action, details = '') {
  try {
    fs.appendFileSync(
      path.join(paths.dataDir, 'logs', 'audit.log'),
      `${JSON.stringify({ at: new Date().toISOString(), action, details: String(details) })}\n`,
    );
  } catch {
    /* auditing is best effort */
  }
}

function accessFor(tournamentId) {
  return aclDb.tournamentAccess(tournamentId, currentSession());
}

function requireTournamentAccess(tournamentId, key) {
  const access = accessFor(tournamentId);
  if (!access.rights[key]) throw new Error('Not permitted for this tournament.');
  return access;
}
const dataWritable = isWritable(paths.dataDir);
if (dataWritable) ensureDataLayout(paths.dataDir);
startupLog(`data-dir=${paths.dataDir} writable=${dataWritable}`);

app.on('render-process-gone', (_event, _contents, details) => {
  startupLog(`render-process-gone reason=${details?.reason} exitCode=${details?.exitCode}`);
});
app.on('child-process-gone', (_event, details) => {
  startupLog(`child-process-gone type=${details?.type} reason=${details?.reason}`);
});
process.on('uncaughtException', (error) => {
  startupLog(`uncaught-exception ${error?.stack || error}`);
});
process.on('unhandledRejection', (reason) => {
  startupLog(`unhandled-rejection ${reason}`);
});

// Everything Chromium persists (caches, local storage) goes on the stick, not
// into %APPDATA% of whatever machine we happen to be plugged into.
app.setPath('userData', paths.dataDir);
app.setPath('logs', path.join(paths.dataDir, 'logs'));
app.setPath('sessionData', path.join(paths.dataDir, 'session'));

// The stick is small and often FAT32: keep Chromium's disk writes modest.
app.commandLine.appendSwitch('disk-cache-size', String(8 * 1024 * 1024));
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-http-cache');

// Old machines with broken GPU drivers are common in tournament halls.
if (isSafeMode) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
}

app.setName('my-OpenGotha');
if (process.platform === 'win32') app.setAppUserModelId('org.opengotha.myopengotha');

if (!app.requestSingleInstanceLock()) {
  trace('single-instance-lock-denied');
  app.quit();
} else {
  trace('main-start');
  main();
}

function main() {
  let mainWindow = null;
  let projectorWindow = null;
  let lastProjectorState = null;

  function openProjector() {
    if (projectorWindow && !projectorWindow.isDestroyed()) {
      projectorWindow.show();
      projectorWindow.focus();
      return { ok: true, reused: true };
    }
    projectorWindow = new BrowserWindow({
      width: 1280,
      height: 800,
      backgroundColor: '#0a0d10',
      title: 'my-OpenGotha — projector',
      icon: windowIcon(),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    projectorWindow.loadFile(path.join(app.getAppPath(), 'dist', 'projector.html'));
    projectorWindow.on('closed', () => {
      projectorWindow = null;
    });
    projectorWindow.webContents.on('did-finish-load', () => {
      if (lastProjectorState) projectorWindow.webContents.send('projector:state', lastProjectorState);
    });
    return { ok: true };
  }

  function closeProjector() {
    if (projectorWindow && !projectorWindow.isDestroyed()) projectorWindow.close();
    projectorWindow = null;
    return { ok: true };
  }

  function setProjectorState(payload) {
    lastProjectorState = payload;
    if (projectorWindow && !projectorWindow.isDestroyed()) {
      projectorWindow.webContents.send('projector:state', payload);
    }
  }

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    trace('ready');
    startupLog('ready');
    try {
      const acl = await aclDb.initDatabase(paths.dataDir);
      aclReady = true;
      startupLog(`acl-ready ${acl.path}`);
    } catch (error) {
      aclReady = false;
      startupLog(`acl-init-failed ${error?.stack || error}`);
      dialog.showErrorBox(
        'Access control unavailable',
        `The user database could not be opened.\n\n${error?.message || error}\n\nThe app will run read-only until this is fixed.`,
      );
    }
    mainWindow = createWindow();
    trace('window-created');
    startupLog('window-created');
    Menu.setApplicationMenu(
      buildMenu({
        send: (action) => mainWindow?.webContents.send('menu:action', action),
        showAbout,
        openDataFolder: () => shell.openPath(paths.dataDir),
        openHelp: () => shell.openExternal('https://github.com/lots/my-OpenGotha'),
        openUpstream: () => shell.openExternal('https://github.com/lucvannier/opengotha'),
      }),
    );
    registerIpc({ openProjector, closeProjector, setProjectorState });
    if (openProjectorArg) openProjector();
    if (isSmoke) runSmoke(mainWindow, () => projectorWindow);

    // `my-OpenGotha.exe --open path\to\tournament.xml` (file association, tests).
    if (openArg) {
      mainWindow.webContents.once('did-finish-load', () => {
        try {
          mainWindow.webContents.send('tournament:open-file', {
            filePath: openArg,
            content: fs.readFileSync(openArg, 'utf8'),
            view: viewArg,
            round: roundArg,
          });
        } catch (error) {
          dialog.showMessageBox({ type: 'error', message: 'Cannot open file', detail: String(error) });
        }
      });
    }

    if (importArg) {
      mainWindow.webContents.once('did-finish-load', () => {
        try {
          mainWindow.webContents.send('players:import-file', {
            filePath: importArg,
            content: fs.readFileSync(importArg, 'utf8'),
          });
        } catch (error) {
          dialog.showMessageBox({ type: 'error', message: 'Cannot read player database', detail: String(error) });
        }
      });
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
  });
}

function windowIcon() {
  const icon = path.join(app.getAppPath(), 'dist', 'assets', 'icon.png');
  return fs.existsSync(icon) ? icon : undefined;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#101418',
    title: 'my-OpenGotha',
    icon: windowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
    startupLog('window-shown');
  });

  // Never leave the user with an invisible process if the renderer cannot paint
  // (broken GPU, failed load, incomplete extraction).
  const showFallback = setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) {
      startupLog('force-show-fallback');
      win.show();
    }
  }, 3000);
  win.on('closed', () => clearTimeout(showFallback));

  win.webContents.on('did-finish-load', () => startupLog('did-finish-load'));
  win.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame) return;
    startupLog(`did-fail-load code=${code} description=${description} url=${url}`);
    win.show();
    const message = `
      <body style="font-family:Segoe UI,sans-serif;padding:2rem;background:#101418;color:#e7edf4">
        <h1>my-OpenGotha could not load its interface</h1>
        <p>${description || 'Unknown error'} (${code})</p>
        <p>The installation may be incomplete or damaged. Extract the ZIP again,
        then start <code>Start my-OpenGotha.bat</code>.</p>
      </body>`;
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(message)}`);
  });

  // No remote content is ever expected here; block navigation and popups.
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const indexFile = path.join(app.getAppPath(), 'dist', 'index.html');
  if (fs.existsSync(indexFile)) {
    win.loadFile(indexFile);
  } else {
    win.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<body style="font-family:sans-serif;padding:2rem">' +
            '<h1>my-OpenGotha is not built yet</h1>' +
            '<p>Run <code>npm run build</code> in the webapp folder, then start again.</p>' +
            '</body>',
        ),
    );
  }
  return win;
}

function registerIpc({ openProjector, closeProjector, setProjectorState }) {
  ipcMain.handle('app:info', () => ({
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    portableRoot: paths.root,
    dataDir: paths.dataDir,
    mode: paths.mode,
    writable: dataWritable,
    startTheme: themeArg,
  }));

  ipcMain.handle('app:quit', () => app.quit());

  ipcMain.handle('auth:session', () => currentSession());

  ipcMain.handle('auth:login', (_event, payload) => {
    if (!aclReady) return { ok: false, error: 'User database unavailable.' };
    const result = aclDb.login(payload?.username, payload?.password);
    if (result.ok) {
      sessionUsername = result.session.username;
      auditAcl('login', result.session.username);
    } else {
      auditAcl('login-failed', String(payload?.username || '').slice(0, 32));
    }
    return result;
  });

  ipcMain.handle('auth:logout', () => {
    const previous = currentSession().username;
    sessionUsername = null;
    auditAcl('logout', previous);
    return { ok: true, session: currentSession() };
  });

  ipcMain.handle('auth:change-password', (_event, payload) => {
    const session = currentSession();
    if (!session.authenticated) return { ok: false, error: 'Not signed in.' };
    const result = aclDb.changePassword(session.userId, payload?.currentPassword, payload?.newPassword);
    if (result.ok) auditAcl('password.change', session.username);
    return result;
  });

  ipcMain.handle('acl:state', () => {
    requireAnyCapability(['manage_roles', 'manage_users']);
    return aclDb.getAcl();
  });

  ipcMain.handle('acl:users', () => {
    requireCapability('manage_users');
    return aclDb.listUsers();
  });

  ipcMain.handle('acl:create-user', (_event, payload) => {
    requireCapability('manage_users');
    const result = aclDb.createUser(payload || {});
    if (result.ok) auditAcl('user.create', String(payload?.username || ''));
    return result;
  });

  ipcMain.handle('acl:update-user', (_event, payload) => {
    requireCapability('manage_users');
    const result = aclDb.updateUser(payload?.id, payload?.patch || {});
    if (result.ok) auditAcl('user.update', `#${payload?.id}`);
    return result;
  });

  ipcMain.handle('acl:reset-password', (_event, payload) => {
    requireCapability('manage_users');
    const result = aclDb.resetPassword(payload?.id, payload?.password);
    if (result.ok) auditAcl('password.reset', `#${payload?.id}`);
    return result;
  });

  ipcMain.handle('acl:set-capability', (_event, payload) => {
    requireCapability('manage_roles');
    const result = aclDb.setRoleCapability(payload?.roleId, payload?.capabilityId, Boolean(payload?.enabled));
    if (result.ok) auditAcl('role.capability', `${payload?.roleId}.${payload?.capabilityId}=${Boolean(payload?.enabled)}`);
    return result;
  });

  ipcMain.handle('join:create', (_event, payload) => {
    const result = aclDb.createJoinRequest(payload || {});
    if (result.ok) auditAcl('join.request', String(payload?.username || ''));
    return result;
  });

  ipcMain.handle('join:list', (_event, status) => {
    requireCapability('manage_users');
    return aclDb.listJoinRequests(status || 'pending');
  });

  ipcMain.handle('join:approve', (_event, payload) => {
    requireCapability('manage_users');
    const request = aclDb.listJoinRequests('pending').find((row) => row.id === Number(payload?.id));
    const roleId = payload?.roleId || request?.requestedRole;
    const result = aclDb.approveJoinRequest(payload?.id, roleId, currentSession().username);
    if (result.ok) auditAcl('join.approve', `${result.username} as ${roleId}`);
    return result;
  });

  ipcMain.handle('join:reject', (_event, payload) => {
    requireCapability('manage_users');
    const result = aclDb.rejectJoinRequest(payload?.id, currentSession().username);
    if (result.ok) auditAcl('join.reject', `#${payload?.id}`);
    return result;
  });

  ipcMain.handle('tournament:register', (_event, payload) => {
    const session = currentSession();
    if (!session.authenticated) return { ok: false, error: 'Not signed in.' };
    if (!can('manage_tournament_access') && !can('save_tournament')) {
      return { ok: false, error: 'Not permitted.' };
    }
    const result = aclDb.registerTournament({
      id: payload?.id,
      name: payload?.name,
      ownerUsername: session.username,
    });
    if (result.ok) auditAcl('tournament.register', `${payload?.name || ''} (${payload?.id})`);
    return result;
  });

  ipcMain.handle('tournament:access', (_event, payload) => {
    const tournamentId = payload?.id;
    if (!tournamentId) return accessFor(null);
    const session = currentSession();
    if (session.authenticated && can('manage_tournament_access')) {
      const existing = aclDb.getTournament(tournamentId);
      if (!existing) {
        aclDb.registerTournament({ id: tournamentId, name: payload?.name || '', ownerUsername: session.username });
      } else if (!existing.owner_username) {
        aclDb.registerTournament({ id: tournamentId, name: payload?.name || existing.name, ownerUsername: session.username });
      }
    }
    return accessFor(tournamentId);
  });

  ipcMain.handle('tournament:assign-staff', (_event, payload) => {
    const access = requireTournamentAccess(payload?.id, 'canManageAccess');
    const result = aclDb.assignStaff(payload?.id, payload?.username, payload?.staffRole || 'judge', currentSession().username);
    if (result.ok) {
      auditAcl('tournament.staff', `${payload?.username} as ${payload?.staffRole || 'judge'}`);
      if (!access.tournament?.name) auditAcl('tournament', payload?.id);
    }
    return result;
  });

  ipcMain.handle('tournament:remove-staff', (_event, payload) => {
    requireTournamentAccess(payload?.id, 'canManageAccess');
    const result = aclDb.removeStaff(payload?.id, payload?.username);
    if (result.ok) auditAcl('tournament.staff.remove', payload?.username);
    return result;
  });

  ipcMain.handle('tournament:request-entry', (_event, payload) => {
    const session = currentSession();
    if (!session.authenticated) return { ok: false, error: 'Not signed in.' };
    if (!can('request_entry')) return { ok: false, error: 'Not permitted.' };
    const result = aclDb.requestEntry(payload?.id, session.username);
    if (result.ok) auditAcl('tournament.entry.request', session.username);
    return result;
  });

  ipcMain.handle('tournament:set-entry', (_event, payload) => {
    requireTournamentAccess(payload?.id, 'canManageAccess');
    const result = aclDb.setEntryStatus(payload?.id, payload?.username, payload?.status, currentSession().username);
    if (result.ok) auditAcl('tournament.entry', `${payload?.username}=${payload?.status}`);
    return result;
  });

  ipcMain.handle('tournament:add-entry', (_event, payload) => {
    requireTournamentAccess(payload?.id, 'canManageAccess');
    const requested = aclDb.requestEntry(payload?.id, payload?.username);
    if (!requested.ok) return requested;
    const result = aclDb.setEntryStatus(payload?.id, payload?.username, 'approved', currentSession().username);
    if (result.ok) auditAcl('tournament.entry.add', payload?.username);
    return result;
  });

  ipcMain.handle('tournament:create-team', (_event, payload) => {
    requireTournamentAccess(payload?.tournamentId, 'canManageTeams');
    const result = aclDb.createTeam({
      tournamentId: payload?.tournamentId,
      name: payload?.name,
      club: payload?.club,
      coachUsername: payload?.coachUsername,
      createdBy: currentSession().username,
    });
    if (result.ok) auditAcl('team.create', payload?.name);
    return result;
  });

  ipcMain.handle('tournament:update-team', (_event, payload) => {
    const team = aclDb.getTeam(payload?.teamId);
    if (!team) return { ok: false, error: 'Team not found.' };
    const access = accessFor(team.tournamentId);
    const session = currentSession();
    const isOwnCoach =
      access.rights.canManageOwnTeam &&
      (team.coachUsername === session.username ||
        team.members.some((member) => member.username === session.username && member.memberRole === 'coach'));
    if (!access.rights.canManageTeams && !isOwnCoach) {
      return { ok: false, error: 'Not permitted for this team.' };
    }
    const patch = payload?.patch || {};
    if (!access.rights.canManageTeams) delete patch.coachUsername;
    const result = aclDb.updateTeam(team.id, patch);
    if (result.ok) auditAcl('team.update', `${team.name}`);
    return result;
  });

  ipcMain.handle('tournament:delete-team', (_event, payload) => {
    const team = aclDb.getTeam(payload?.teamId);
    if (!team) return { ok: false, error: 'Team not found.' };
    requireTournamentAccess(team.tournamentId, 'canManageTeams');
    const result = aclDb.deleteTeam(team.id);
    if (result.ok) auditAcl('team.delete', team.name);
    return result;
  });

  ipcMain.handle('tournament:add-team-member', (_event, payload) => {
    const team = aclDb.getTeam(payload?.teamId);
    if (!team) return { ok: false, error: 'Team not found.' };
    const access = accessFor(team.tournamentId);
    const session = currentSession();
    const isOwnCoach =
      access.rights.canManageOwnTeam &&
      (team.coachUsername === session.username ||
        team.members.some((member) => member.username === session.username && member.memberRole === 'coach'));
    if (!access.rights.canManageTeams && !isOwnCoach) {
      return { ok: false, error: 'Not permitted for this team.' };
    }
    if (!access.rights.canManageTeams && payload?.memberRole === 'coach') {
      return { ok: false, error: 'Only the organiser can assign a coach.' };
    }
    const result = aclDb.addTeamMember(team.id, payload?.username, payload?.memberRole || 'player');
    if (result.ok) auditAcl('team.member.add', `${payload?.username} → ${team.name}`);
    return result;
  });

  ipcMain.handle('tournament:remove-team-member', (_event, payload) => {
    const team = aclDb.getTeam(payload?.teamId);
    if (!team) return { ok: false, error: 'Team not found.' };
    const access = accessFor(team.tournamentId);
    const session = currentSession();
    const isOwnCoach =
      access.rights.canManageOwnTeam &&
      (team.coachUsername === session.username ||
        team.members.some((member) => member.username === session.username && member.memberRole === 'coach'));
    if (!access.rights.canManageTeams && !isOwnCoach) {
      return { ok: false, error: 'Not permitted for this team.' };
    }
    const result = aclDb.removeTeamMember(team.id, payload?.username);
    if (result.ok) auditAcl('team.member.remove', payload?.username);
    return result;
  });

  ipcMain.handle('directory:list', () => {
    if (!currentSession().authenticated) return [];
    return aclDb.listDirectory();
  });

  ipcMain.handle('app:open-data-folder', () => shell.openPath(paths.dataDir));

  ipcMain.handle('tournament:open', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Open a tournament',
      filters: [
        { name: 'OpenGotha tournament', extensions: ['xml', 'gotha'] },
        { name: 'All files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (canceled || filePaths.length === 0) return null;
    const filePath = filePaths[0];
    return { filePath, content: fs.readFileSync(filePath, 'utf8') };
  });

  ipcMain.handle('tournament:save', async (_event, payload) => {
    const session = currentSession();
    let allowed = can('save_tournament');
    if (!allowed && payload?.tournamentId) {
      const access = accessFor(payload.tournamentId);
      allowed = access.rights.isStaffJudge && access.rights.canEditResults && can('edit_results');
    }
    if (!allowed) throw new Error('Not permitted: save_tournament');
    if (!payload || typeof payload.content !== 'string') {
      throw new Error('Nothing to save');
    }
    let target = payload.filePath;
    if (!target || payload.forceDialog) {
      const { canceled, filePath } = await dialog.showSaveDialog({
        title: 'Save tournament',
        defaultPath: path.join(paths.dataDir, 'tournaments', payload.suggestedName || 'tournament.xml'),
        filters: [{ name: 'OpenGotha tournament', extensions: ['xml'] }],
      });
      if (canceled || !filePath) return null;
      target = filePath;
    }
    if (fs.existsSync(target) && !payload.firstSave) {
      backupFile(target, path.join(paths.dataDir, 'backups'));
    }
    writeFileAtomic(target, payload.content);
    if (payload.tournamentId) {
      aclDb.registerTournament({
        id: payload.tournamentId,
        name: payload.tournamentName || '',
        ownerUsername: session.username,
      });
    }
    return { filePath: target };
  });

  ipcMain.handle('autosave:write', (_event, payload) => {
    if (!payload || typeof payload.content !== 'string') return { ok: false };
    const autosaveDir = path.join(paths.dataDir, 'autosave');
    writeFileAtomic(path.join(autosaveDir, 'recovery.xml'), payload.content);
    writeFileAtomic(
      path.join(autosaveDir, 'recovery.json'),
      JSON.stringify(
        {
          savedAt: Date.now(),
          filePath: payload.filePath || null,
          name: payload.name || '',
        },
        null,
        2,
      ),
    );
    return { ok: true };
  });

  ipcMain.handle('autosave:clear', () => {
    const autosaveDir = path.join(paths.dataDir, 'autosave');
    for (const file of ['recovery.xml', 'recovery.json']) {
      try {
        fs.rmSync(path.join(autosaveDir, file), { force: true });
      } catch {
        /* best effort */
      }
    }
    return { ok: true };
  });

  ipcMain.handle('recovery:check', () => {
    const autosaveDir = path.join(paths.dataDir, 'autosave');
    const xmlPath = path.join(autosaveDir, 'recovery.xml');
    const metaPath = path.join(autosaveDir, 'recovery.json');
    if (!fs.existsSync(xmlPath)) return { available: false };
    let meta = {};
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      meta = {};
    }
    return {
      available: true,
      content: fs.readFileSync(xmlPath, 'utf8'),
      savedAt: meta.savedAt || null,
      filePath: meta.filePath || null,
      name: meta.name || '',
    };
  });

  ipcMain.handle('recovery:discard', () => {
    const autosaveDir = path.join(paths.dataDir, 'autosave');
    for (const file of ['recovery.xml', 'recovery.json']) {
      try {
        fs.rmSync(path.join(autosaveDir, file), { force: true });
      } catch {
        /* best effort */
      }
    }
    return { ok: true };
  });

  ipcMain.handle('audit:append', (_event, entry) => {
    try {
      const line = JSON.stringify({
        at: new Date().toISOString(),
        action: entry?.action || 'unknown',
        details: entry?.details || '',
      });
      fs.appendFileSync(path.join(paths.dataDir, 'logs', 'audit.log'), `${line}\n`);
    } catch {
      /* auditing must never break the app */
    }
    return { ok: true };
  });

  ipcMain.handle('audit:tail', (_event, count = 25) => {
    try {
      const file = path.join(paths.dataDir, 'logs', 'audit.log');
      if (!fs.existsSync(file)) return [];
      const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean);
      return lines.slice(-Math.max(1, Math.min(200, Number(count) || 25))).reverse();
    } catch {
      return [];
    }
  });

  ipcMain.handle('players:import', async () => {
    requireCapability('import_players');
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Import player database',
      filters: [
        { name: 'Player database', extensions: ['txt', 'dat', 'csv'] },
        { name: 'All files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (canceled || filePaths.length === 0) return null;
    const filePath = filePaths[0];
    const stats = fs.statSync(filePath);
    if (stats.size > 12 * 1024 * 1024) {
      throw new Error('Database file is larger than 12 MB.');
    }
    return { filePath, content: fs.readFileSync(filePath, 'utf8') };
  });

  ipcMain.handle('export:save', async (_event, payload) => {
    requireCapability('publish');
    if (!payload || typeof payload.content !== 'string') throw new Error('Nothing to export');
    const filters =
      {
        html: [{ name: 'HTML page', extensions: ['html'] }],
        csv: [{ name: 'CSV file', extensions: ['csv'] }],
        tou: [{ name: 'FFG tournament', extensions: ['tou'] }],
        h9: [{ name: 'AGA tournament', extensions: ['h9'] }],
      }[payload.kind] || [{ name: 'All files', extensions: ['*'] }];

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export tournament',
      defaultPath: path.join(paths.dataDir, 'exports', payload.suggestedName || 'tournament.txt'),
      filters,
    });
    if (canceled || !filePath) return null;
    writeFileAtomic(filePath, payload.content);
    return { filePath };
  });

  ipcMain.handle('print:html', async (_event, payload) => {
    requireCapability('publish');
    if (!payload || typeof payload.html !== 'string') throw new Error('Nothing to print');
    const printWindow = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    try {
      await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(payload.html)}`);
      return await new Promise((resolve) => {
        printWindow.webContents.print({ printBackground: true, silent: false }, (success, failureReason) => {
          resolve({ success, reason: failureReason || null });
        });
      });
    } finally {
      if (!printWindow.isDestroyed()) printWindow.destroy();
    }
  });

  ipcMain.handle('projector:open', () => {
    requireCapability('view_standings');
    return openProjector();
  });
  ipcMain.handle('projector:close', () => closeProjector());
  ipcMain.on('projector:state', (_event, state) => setProjectorState(state));
}

function showAbout() {
  dialog.showMessageBox({
    type: 'info',
    title: 'About my-OpenGotha',
    message: `my-OpenGotha ${app.getVersion()}`,
    detail: [
      'Personal study fork of OpenGotha — a portable Go tournament manager.',
      'Test of concept, kept for own study; not a maintained release.',
      '',
      'Original OpenGotha © Luc Vannier, GPL-3.0:',
      'https://github.com/lucvannier/opengotha',
      'Independent reimplementation, not affiliated with the original author.',
      '',
      `Electron ${process.versions.electron} · Chromium ${process.versions.chrome}`,
      `Data folder: ${paths.dataDir}`,
      `Mode: ${paths.mode}${dataWritable ? '' : ' (read-only medium!)'}`,
    ].join('\n'),
  });
}

function runSmoke(win, getProjector) {
  trace('smoke-armed');
  win.webContents.once('did-finish-load', async () => {
    trace('did-finish-load');
    await new Promise((resolve) => setTimeout(resolve, 1200));
    try {
      const image = await win.webContents.capturePage();
      fs.writeFileSync(path.join(paths.dataDir, 'smoke.png'), image.toPNG());

      const projector = getProjector?.();
      trace(`projector-window:${projector ? 'present' : 'absent'}`);
      if (projector && !projector.isDestroyed()) {
        if (projector.webContents.isLoading()) {
          await new Promise((resolve) => projector.webContents.once('did-finish-load', resolve));
        }
        trace(
          `projector-bounds:${JSON.stringify(projector.getBounds())} visible:${projector.isVisible()} url:${projector.webContents.getURL()}`,
        );
        projector.show();
        projector.focus();
        await new Promise((resolve) => setTimeout(resolve, 700));
        const projected = await projector.webContents.capturePage();
        const size = projected.getSize();
        trace(`projector-image:${size.width}x${size.height}`);
        if (!projected.isEmpty()) {
          fs.writeFileSync(path.join(paths.dataDir, 'smoke-projector.png'), projected.toPNG());
        }
      }
      trace('screenshot-written');
      console.log('smoke screenshot written');
    } catch (error) {
      trace(`smoke-failed ${error}`);
      console.error('smoke failed', error);
      process.exitCode = 1;
    } finally {
      app.quit();
    }
  });
}
