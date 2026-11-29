import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const aclData = require('../shared/acl.json');

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const bundle = fs.readFileSync(path.join(root, 'dist', 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
const fixture = (name) => fs.readFileSync(path.join(here, 'fixtures', name), 'utf8');

const ALL_CAPS = aclData.capabilities.map((capability) => capability.id);
const ADMIN_SESSION = {
  authenticated: true,
  userId: 1,
  username: 'admin',
  displayName: 'Administrator',
  roleId: 'admin',
  roleName: 'Admin',
  capabilities: ALL_CAPS,
  mustChangePassword: false,
};
const FAN_SESSION = {
  authenticated: false,
  userId: null,
  username: 'fan',
  displayName: 'Fan',
  roleId: 'fan',
  roleName: 'Fan',
  capabilities: [...aclData.defaults.fan],
  mustChangePassword: false,
};

const fakeInfo = {
  appVersion: '1.1.0',
  electron: '33.x',
  chrome: '130.x',
  node: '20.x',
  platform: 'win32',
  arch: 'x64',
  portableRoot: 'E:\\webapp',
  dataDir: 'E:\\webapp\\data',
  mode: 'portable',
  writable: true,
};

function buildAclState() {
  const matrix = {};
  for (const role of aclData.roles) {
    matrix[role.id] = {};
    const defaults = aclData.defaults[role.id] || [];
    for (const capability of aclData.capabilities) {
      matrix[role.id][capability.id] = defaults.includes('*') || defaults.includes(capability.id);
    }
  }
  return { roles: aclData.roles, capabilities: aclData.capabilities, matrix };
}

function buildUsers() {
  return Object.entries(aclData.initialUsers).map(([username, definition], index) => ({
    id: index + 1,
    username,
    displayName: definition.displayName,
    roleId: definition.role,
    active: true,
    mustChangePassword: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    lastLoginAt: null,
  }));
}

function bootApp(options = {}) {
  const dom = new JSDOM(indexHtml, {
    url: 'https://opengotha.test/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });

  const saved = [];
  const exported = [];
  const printed = [];
  const projectorStates = [];
  const audits = [];
  const aclCalls = [];
  const fullRights = {
    canManageAccess: true,
    canEditResults: true,
    canPair: true,
    canPublish: true,
    canManageTeams: true,
    canManageOwnTeam: false,
    canRequestEntry: false,
    isOwner: true,
    isStaffJudge: false,
    isApprovedPlayer: false,
    isPendingPlayer: false,
  };
  dom.window.og = {
    info: async () => fakeInfo,
    authSession: async () => options.session || ADMIN_SESSION,
    authLogin: async (payload) => {
      aclCalls.push({ kind: 'login', payload });
      return options.loginResult || { ok: false, error: 'Invalid user id or password.' };
    },
    authLogout: async () => ({ ok: true, session: FAN_SESSION }),
    authChangePassword: async (payload) => {
      aclCalls.push({ kind: 'change-password', payload });
      return { ok: true };
    },
    aclState: async () => options.aclState || buildAclState(),
    aclUsers: async () => options.aclUsers || buildUsers(),
    aclCreateUser: async (payload) => {
      aclCalls.push({ kind: 'create-user', payload });
      return { ok: true };
    },
    aclUpdateUser: async (payload) => {
      aclCalls.push({ kind: 'update-user', payload });
      return { ok: true };
    },
    aclResetPassword: async (payload) => {
      aclCalls.push({ kind: 'reset-password', payload });
      return { ok: true };
    },
    aclSetCapability: async (payload) => {
      aclCalls.push({ kind: 'set-capability', payload });
      return { ok: true };
    },
    joinCreate: async (payload) => {
      aclCalls.push({ kind: 'join-create', payload });
      return { ok: true };
    },
    joinList: async () => options.joinRequests || [],
    joinApprove: async (payload) => {
      aclCalls.push({ kind: 'join-approve', payload });
      return { ok: true, username: 'newuser' };
    },
    joinReject: async (payload) => {
      aclCalls.push({ kind: 'join-reject', payload });
      return { ok: true };
    },
    tournamentRegister: async () => ({ ok: true }),
    tournamentAccess: async (payload) => ({
      registered: true,
      tournament: { id: payload?.id, name: 'Test Open', ownerUsername: 'admin' },
      staff: [],
      entries: [],
      teams: [],
      rights: fullRights,
    }),
    tournamentAssignStaff: async (payload) => {
      aclCalls.push({ kind: 'assign-staff', payload });
      return { ok: true };
    },
    tournamentRemoveStaff: async () => ({ ok: true }),
    tournamentRequestEntry: async () => ({ ok: true }),
    tournamentSetEntry: async (payload) => {
      aclCalls.push({ kind: 'set-entry', payload });
      return { ok: true };
    },
    tournamentAddEntry: async (payload) => {
      aclCalls.push({ kind: 'add-entry', payload });
      return { ok: true };
    },
    tournamentCreateTeam: async (payload) => {
      aclCalls.push({ kind: 'create-team', payload });
      return { ok: true, id: 1 };
    },
    tournamentUpdateTeam: async () => ({ ok: true }),
    tournamentDeleteTeam: async () => ({ ok: true }),
    tournamentAddTeamMember: async () => ({ ok: true }),
    tournamentRemoveTeamMember: async () => ({ ok: true }),
    directoryList: async () =>
      buildUsers().map((user) => ({ username: user.username, displayName: user.displayName, roleId: user.roleId })),
    openTournament: async () => options.openResult || null,
    saveTournament: async (payload) => {
      saved.push(payload);
      return { filePath: 'E:\\webapp\\data\\tournaments\\saved.xml' };
    },
    saveExport: async (payload) => {
      exported.push(payload);
      return { filePath: `E:\\webapp\\data\\exports\\${payload.suggestedName}` };
    },
    printHtml: async (payload) => {
      printed.push(payload);
      return { success: true };
    },
    importDatabase: async () => options.importResult || null,
    autosave: async () => ({ ok: true }),
    clearAutosave: async () => ({ ok: true }),
    checkRecovery: async () => options.recoveryResult || { available: false },
    discardRecovery: async () => ({ ok: true }),
    audit: async (entry) => {
      audits.push(entry);
      return { ok: true };
    },
    auditTail: async () => [],
    openProjector: async () => ({ ok: true }),
    closeProjector: async () => ({ ok: true }),
    sendProjectorState: (state) => projectorStates.push(state),
    openDataFolder: async () => {},
    quit: async () => {},
    onMenu: () => () => {},
    onOpenFile: () => () => {},
    onImportFile: () => () => {},
  };

  if (options.lang) dom.window.localStorage.setItem('og.lang', options.lang);
  if (options.theme) dom.window.localStorage.setItem('og.theme', options.theme);
  dom.window.eval(bundle);
  return { dom, saved, exported, printed, projectorStates, audits, aclCalls };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 60));

function openFixture(openResult) {
  const app = bootApp({ openResult });
  app.dom.window.document.querySelector('[data-action="open-tournament"]').click();
  return app;
}

test('shell renders the nine sections and the portable mode pill', async () => {
  const { dom } = bootApp();
  await flush();

  const nav = [...dom.window.document.querySelectorAll('.nav-item')].map((el) => el.dataset.view);
  assert.deepEqual(nav, [
    'setup',
    'players',
    'pairings',
    'results',
    'standings',
    'publish',
    'tournament',
    'admin',
    'settings',
  ]);
  assert.equal(dom.window.document.querySelector('#mode-pill').textContent, 'portable');
  assert.match(dom.window.document.querySelector('#content').textContent, /Start or open a tournament/);
});

test('opening a tournament shows the editable setup form', async () => {
  const { dom } = openFixture({ filePath: 'E:\\webapp\\data\\tournaments\\sample.xml', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  assert.equal(doc.querySelector('#tournament-name').textContent, 'Test Open');
  const nameInput = doc.querySelector('input[data-param="general.name"]');
  assert.equal(nameInput.value, 'Test Open');
  assert.equal(doc.querySelector('#status-text').textContent, '6 players · 5 rounds');
  assert.match(doc.querySelector('#validation-panel').textContent, /Ready/);
});

test('editing a setup field marks the tournament dirty', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  const input = doc.querySelector('input[data-param="general.location"]');
  input.value = 'Nouvelle salle';
  input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

  assert.match(doc.querySelector('#status-text').textContent, /unsaved changes/);
});

test('players view lists registrations including CJK names', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="players"]').click();

  const rows = doc.querySelectorAll('.table.players tbody tr');
  assert.equal(rows.length, 6);
  assert.match(doc.querySelector('#content').textContent, /马/);
  assert.match(doc.querySelector('#content').textContent, /Vannier/);
});

test('adding a player updates the table and the status bar', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="players"]').click();
  doc.querySelector('[data-action="add-player"]').click();

  const form = doc.querySelector('#player-form');
  assert.ok(form, 'player dialog opens');
  form.querySelector('[name="name"]').value = 'Nakamura';
  form.querySelector('[name="firstName"]').value = 'Hana';
  form.querySelector('[name="rank"]').value = '3D';
  form.querySelector('[name="rating"]').value = '2200';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await flush();

  assert.equal(doc.querySelectorAll('.table.players tbody tr').length, 7);
  assert.match(doc.querySelector('#status-text').textContent, /7 players/);
  assert.match(doc.querySelector('#toast').textContent, /Hana Nakamura added/);
});

test('editing a player saves changed fields', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="players"]').click();
  doc.querySelector('[data-action="edit-player"]').click();

  const form = doc.querySelector('#player-form');
  form.querySelector('[name="club"]').value = 'NewClub';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await flush();

  assert.match(doc.querySelector('#content').textContent, /NewClub/);
});

test('invalid player input keeps the dialog open with an explanation', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="players"]').click();
  doc.querySelector('[data-action="add-player"]').click();

  const form = doc.querySelector('#player-form');
  form.querySelector('[name="name"]').value = 'Nobody';
  form.querySelector('[name="firstName"]').value = 'Test';
  form.querySelector('[name="rank"]').value = 'banana';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await flush();

  assert.ok(doc.querySelector('#player-form'), 'dialog still open');
  assert.match(doc.querySelector('.modal').textContent, /not valid/);
});

test('deleting a player asks for confirmation and removes the row', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="players"]').click();
  doc.querySelector('[data-action="delete-player"]').click();
  assert.match(doc.querySelector('.modal').textContent, /Remove/);

  doc.querySelector('[data-action="confirm-delete"]').click();
  await flush();

  assert.equal(doc.querySelectorAll('.table.players tbody tr').length, 5);
  assert.match(doc.querySelector('#status-text').textContent, /5 players/);
});

test('Ctrl+S saves the tournament through the bridge', async () => {
  const { dom, saved } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
  await flush();

  assert.equal(saved.length, 1);
  assert.match(saved[0].content, /<Tournament/);
  assert.match(saved[0].content, /<Player /);
  assert.equal(doc.querySelector('#status-right').textContent, 'saved.xml');
});

test('setup validation surfaces blocking problems', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  const name = doc.querySelector('input[data-param="general.name"]');
  name.value = '';
  name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

  assert.match(doc.querySelector('#validation-panel').textContent, /problem/);
  assert.match(doc.querySelector('#validation-panel').textContent, /Tournament name is required/);
});

test('pairing the next round from the UI creates one board per pair', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="pairings"]').click();
  // The fixture already contains round 1, so the app opens on round 2.
  assert.match(doc.querySelector('#content').textContent, /not paired yet/);

  doc.querySelector('[data-action="pair-round"]').click();
  await flush();

  assert.equal(doc.querySelectorAll('.table.pairings tbody tr').length, 3);
  assert.match(doc.querySelector('#status-text').textContent, /unsaved changes/);
  assert.match(doc.querySelector('#toast').textContent, /Round 2 paired/);
});

test('a result entered in the UI reaches the standings', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="pairings"]').click();
  doc.querySelector('[data-action="pair-round"]').click();
  await flush();

  doc.querySelector('[data-view="results"]').click();
  const select = doc.querySelector('select[data-result]');
  assert.ok(select, 'result selector exists');
  select.value = 'RESULT_WHITEWINS';
  select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await flush();

  doc.querySelector('[data-view="standings"]').click();
  const rows = [...doc.querySelectorAll('.table.standings tbody tr')];
  assert.equal(rows.length, 6);
  assert.match(doc.querySelector('#content').textContent, /MMS/);
  assert.ok(rows.some((row) => row.textContent.includes('½') || /\b3[0-9]\b/.test(row.textContent)));
});

test('publish view exports CSV through the bridge', async () => {
  const { dom, exported } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="publish"]').click();
  doc.querySelector('[data-action="export-csv"]').click();
  await flush();

  assert.equal(exported.length, 1);
  assert.equal(exported[0].kind, 'csv');
  assert.match(exported[0].suggestedName, /\.csv$/);
  assert.ok(exported[0].content.startsWith('\uFEFFPlace,Name'));
});

test('print and projector actions reach the bridge', async () => {
  const { dom, printed, projectorStates } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="publish"]').click();

  doc.querySelector('[data-action="print-standings"]').click();
  await flush();
  assert.equal(printed.length, 1);
  assert.match(printed[0].html, /@page/);

  doc.querySelector('[data-action="open-projector"]').click();
  await flush();
  assert.ok(projectorStates.length >= 1);
  assert.equal(projectorStates.at(-1).tournament, 'Test Open');
  assert.equal(projectorStates.at(-1).standings.length, 6);
});

test('undo and redo restore player changes', async () => {
  const { dom, audits } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="players"]').click();
  doc.querySelector('[data-action="add-player"]').click();
  const form = doc.querySelector('#player-form');
  form.querySelector('[name="name"]').value = 'Undo';
  form.querySelector('[name="firstName"]').value = 'Me';
  form.querySelector('[name="rank"]').value = '5K';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  assert.equal(doc.querySelectorAll('.table.players tbody tr').length, 7);

  doc.querySelector('#btn-undo').click();
  await flush();
  assert.equal(doc.querySelectorAll('.table.players tbody tr').length, 6);

  doc.querySelector('#btn-redo').click();
  await flush();
  assert.equal(doc.querySelectorAll('.table.players tbody tr').length, 7);
  assert.ok(audits.some((entry) => entry.action === 'player.add'));
});

test('a recovery copy is offered at startup and can be restored', async () => {
  const { dom } = bootApp({
    recoveryResult: {
      available: true,
      content: fixture('sample-tournament.xml'),
      savedAt: Date.now(),
      filePath: 'E:\\webapp\\data\\tournaments\\crash.xml',
      name: 'Test Open',
    },
  });
  await flush();

  const doc = dom.window.document;
  assert.match(doc.querySelector('.modal').textContent, /Recover unsaved tournament/);
  doc.querySelector('[data-action="recover-session"]').click();
  await flush();

  assert.equal(doc.querySelector('#tournament-name').textContent, 'Test Open');
  assert.match(doc.querySelector('#status-text').textContent, /6 players/);
  assert.match(doc.querySelector('#status-text').textContent, /unsaved/);
});

test('the interface language can be French', async () => {
  const { dom } = bootApp({ lang: 'fr' });
  await flush();
  const doc = dom.window.document;
  assert.equal(doc.querySelector('[data-view="players"] span').textContent, 'Joueurs');
  assert.equal(doc.querySelector('#btn-new').textContent, 'Nouveau tournoi');
});

test('settings offers three themes and applies the chosen one', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="settings"]').click();
  await flush();

  const choices = [...doc.querySelectorAll('[data-action="set-theme"]')];
  assert.equal(choices.length, 3);
  assert.deepEqual(choices.map((button) => button.dataset.theme), ['dark', 'medium', 'light']);

  choices.find((button) => button.dataset.theme === 'medium').click();
  await flush();
  assert.equal(doc.documentElement.dataset.theme, 'medium');
  assert.equal(dom.window.localStorage.getItem('og.theme'), 'medium');
  assert.match(doc.querySelector('#theme-toggle').title, /Medium/);
});

test('a stored light theme is applied at startup', async () => {
  const { dom } = bootApp({ theme: 'light' });
  await flush();
  assert.equal(dom.window.document.documentElement.dataset.theme, 'light');
  assert.equal(dom.window.document.querySelector('#theme-toggle').textContent, '☀');
});

test('fan access is read-only for players, results and standings', async () => {
  const { dom } = bootApp({
    session: FAN_SESSION,
    openResult: { filePath: 'x', content: fixture('sample-tournament.xml') },
  });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-action="open-tournament"]').click();
  await flush();

  const visibleViews = [...doc.querySelectorAll('.nav-item:not([hidden])')].map((element) => element.dataset.view);
  assert.deepEqual(visibleViews, ['players', 'results', 'standings']);

  assert.equal(doc.querySelector('[data-action="add-player"]'), null);
  assert.ok(!doc.querySelector('.table.players').textContent.includes('EGF PIN'));

  doc.querySelector('[data-view="results"]').click();
  const roundSelect = doc.querySelector('#round-select');
  if (roundSelect) {
    roundSelect.value = '1';
    roundSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await flush();
  }
  const resultSelect = doc.querySelector('select[data-result]');
  assert.ok(resultSelect);
  assert.equal(resultSelect.disabled, true);
});

test('signing in upgrades a fan session to admin', async () => {
  const { dom, aclCalls } = bootApp({
    session: FAN_SESSION,
    loginResult: { ok: true, session: ADMIN_SESSION },
  });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('#user-chip').click();
  await flush();
  assert.match(doc.querySelector('.modal').textContent, /Sign in/);

  const form = doc.querySelector('#login-form');
  form.querySelector('[name="username"]').value = 'admin';
  form.querySelector('[name="password"]').value = 'admin';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await flush();

  assert.equal(aclCalls.filter((call) => call.kind === 'login').length, 1);
  assert.equal(doc.querySelector('#user-chip').textContent, 'Administrator');
  assert.equal(doc.querySelector('[data-view="admin"]').hidden, false);
  assert.equal(doc.querySelector('[data-view="setup"]').hidden, false);
});

test('admin page lists users and toggles a role capability', async () => {
  const { dom, aclCalls } = bootApp();
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="admin"]').click();
  await flush();

  assert.equal(doc.querySelectorAll('.acl-users tbody tr').length, 5);
  const checkbox = doc.querySelector('[data-cap-role="coach"][data-capability="edit_results"]');
  assert.ok(checkbox, 'matrix checkbox exists');
  assert.equal(checkbox.checked, false);

  checkbox.checked = true;
  checkbox.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  await flush();

  const call = aclCalls.find(
    (entry) => entry.kind === 'set-capability' && entry.payload.roleId === 'coach' && entry.payload.capabilityId === 'edit_results',
  );
  assert.ok(call, 'capability change reached the bridge');
  assert.equal(call.payload.enabled, true);
});

test('an anonymous visitor can request access from the sign-in dialog', async () => {
  const { dom, aclCalls } = bootApp({ session: FAN_SESSION });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('#user-chip').click();
  await flush();
  doc.querySelector('[data-action="open-join-request"]').click();
  await flush();

  const form = doc.querySelector('#join-request-form');
  assert.ok(form, 'join request form opens');
  form.querySelector('[name="username"]').value = 'newbie';
  form.querySelector('[name="displayName"]').value = 'New Bee';
  form.querySelector('[name="requestedRole"]').value = 'judge';
  form.querySelector('[name="password"]').value = 'secret1';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await flush();

  const call = aclCalls.find((entry) => entry.kind === 'join-create');
  assert.ok(call);
  assert.equal(call.payload.username, 'newbie');
  assert.equal(call.payload.requestedRole, 'judge');
});

test('admin approves a pending join request with a role', async () => {
  const { dom, aclCalls } = bootApp({
    joinRequests: [
      { id: 7, username: 'newbie', displayName: 'New Bee', requestedRole: 'judge', message: 'hello', status: 'pending' },
    ],
  });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="admin"]').click();
  await flush();

  assert.match(doc.querySelector('#content').textContent, /Join requests/);
  doc.querySelector('[data-action="approve-join"]').click();
  await flush();

  const call = aclCalls.find((entry) => entry.kind === 'join-approve');
  assert.ok(call);
  assert.equal(call.payload.id, 7);
  assert.equal(call.payload.roleId, 'judge');
});

test('tournament access page shows staff, entries and teams', async () => {
  const { dom } = openFixture({ filePath: 'x', content: fixture('sample-tournament.xml') });
  await flush();

  const doc = dom.window.document;
  doc.querySelector('[data-view="tournament"]').click();
  await flush();

  const text = doc.querySelector('#content').textContent;
  assert.match(text, /Tournament access/);
  assert.match(text, /Staff/);
  assert.match(text, /Player entries/);
  assert.match(text, /Teams/);
});

test('player database import searches and adds players', async () => {
  const egf = `<pre>
   PIN          Name                              Club     Grade P&D    GoR    NT appearance
 16749645  (undefined) Man_Hai                   XX  xxxx   20k   --    100     1  T130209I
 14986906  Aahs Robert                          SE  Karl    1d   --   2061    31  T200208L
 17033918  Abratis Mathilde                     DE  J      20k   --    100     1  T140315H
 13998017  Abeska David                         CZ  Olo    20k   --    100     1  T030125A
</pre>`;
  const app = bootApp({
    openResult: { filePath: 'x', content: fixture('sample-tournament.xml') },
    importResult: { filePath: 'egf_db.txt', content: egf },
  });
  app.dom.window.document.querySelector('[data-action="open-tournament"]').click();
  await flush();

  const doc = app.dom.window.document;
  doc.querySelector('[data-view="players"]').click();
  doc.querySelector('[data-action="import-db"]').click();
  await flush();

  assert.match(doc.querySelector('.modal').textContent, /Import players/);
  assert.equal(doc.querySelectorAll('.import-table tbody tr').length, 4);

  const search = doc.querySelector('#import-search');
  search.value = 'abeska';
  search.dispatchEvent(new app.dom.window.Event('input', { bubbles: true }));
  await flush();
  assert.equal(doc.querySelectorAll('.import-table tbody tr').length, 1);

  doc.querySelector('[data-action="select-all-import"]').click();
  await flush();
  assert.match(doc.querySelector('[data-action="confirm-import"]').textContent, /Add 1 player/);

  doc.querySelector('[data-action="confirm-import"]').click();
  await flush();

  assert.equal(doc.querySelectorAll('.table.players tbody tr').length, 7);
  assert.match(doc.querySelector('#status-text').textContent, /7 players/);
  assert.match(doc.querySelector('#toast').textContent, /1 player imported/);
});
