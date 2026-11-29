'use strict';

/**
 * SQLite-backed access control (users, roles, capabilities).
 *
 * SQLite runs through sql.js (WebAssembly), so the portable build needs no
 * native module and no per-Electron-version rebuild. The database is a real
 * SQLite file at <data>/acl.sqlite, rewritten atomically after each change.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const initSqlJs = require('./vendor/sql-wasm.js');
const ACL = require('../shared/acl.json');

const DB_FILE = 'acl.sqlite';
const PASSWORD_MIN = 4;
const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,31}$/;

let SQL = null;
let db = null;
let dbPath = null;

function getSQL() {
  if (!SQL) {
    SQL = initSqlJs({
      locateFile: (file) => path.join(__dirname, 'vendor', file),
    });
  }
  return SQL;
}

function all(sql, params = []) {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    const rows = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}

function one(sql, params = []) {
  return all(sql, params)[0] || null;
}

function run(sql, params = []) {
  db.run(sql, params);
}

function persist() {
  if (!db || !dbPath) return;
  const bytes = Buffer.from(db.export());
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const temp = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, bytes);
  fs.renameSync(temp, dbPath);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(password), salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function roleRow(roleId) {
  return one('SELECT id, name, description, rank FROM roles WHERE id = ?', [roleId]);
}

function capabilitiesForRole(roleId) {
  return all('SELECT capability_id FROM role_capabilities WHERE role_id = ? AND enabled = 1', [roleId]).map(
    (row) => row.capability_id,
  );
}

function sessionFor(user) {
  if (!user) {
    return {
      authenticated: false,
      userId: null,
      username: 'fan',
      displayName: 'Fan',
      roleId: 'fan',
      roleName: 'Fan',
      capabilities: capabilitiesForRole('fan'),
      mustChangePassword: false,
    };
  }
  const role = roleRow(user.role_id);
  return {
    authenticated: true,
    userId: user.id,
    username: user.username,
    displayName: user.display_name || user.username,
    roleId: user.role_id,
    roleName: role ? role.name : user.role_id,
    capabilities: capabilitiesForRole(user.role_id),
    mustChangePassword: Boolean(user.must_change_password),
  };
}

/* ------------------------------------------------------------------ schema */

function migrate() {
  db.run(`
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      rank INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS capabilities (
      id TEXT PRIMARY KEY,
      grp TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS role_capabilities (
      role_id TEXT NOT NULL,
      capability_id TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (role_id, capability_id)
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role_id TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS join_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      requested_role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT
    );
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      owner_username TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tournament_staff (
      tournament_id TEXT NOT NULL,
      username TEXT NOT NULL,
      staff_role TEXT NOT NULL DEFAULT 'judge',
      assigned_by TEXT NOT NULL DEFAULT '',
      assigned_at TEXT NOT NULL,
      PRIMARY KEY (tournament_id, username)
    );
    CREATE TABLE IF NOT EXISTS tournament_players (
      tournament_id TEXT NOT NULL,
      username TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      requested_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT,
      PRIMARY KEY (tournament_id, username)
    );
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT NOT NULL,
      name TEXT NOT NULL,
      club TEXT NOT NULL DEFAULT '',
      coach_username TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS team_members (
      team_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      member_role TEXT NOT NULL DEFAULT 'player',
      added_at TEXT NOT NULL,
      PRIMARY KEY (team_id, username)
    );
  `);

  for (const role of ACL.roles) {
    run(
      `INSERT INTO roles (id, name, description, rank) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, rank = excluded.rank`,
      [role.id, role.name, role.description || '', role.rank || 0],
    );
  }

  for (const capability of ACL.capabilities) {
    run(
      `INSERT INTO capabilities (id, grp, name, description) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET grp = excluded.grp, name = excluded.name, description = excluded.description`,
      [capability.id, capability.group, capability.name, capability.description || ''],
    );
  }

  for (const role of ACL.roles) {
    const defaults = ACL.defaults[role.id] || [];
    const allCaps = defaults.includes('*');
    for (const capability of ACL.capabilities) {
      const existing = one('SELECT enabled FROM role_capabilities WHERE role_id = ? AND capability_id = ?', [
        role.id,
        capability.id,
      ]);
      if (!existing) {
        run('INSERT INTO role_capabilities (role_id, capability_id, enabled) VALUES (?, ?, ?)', [
          role.id,
          capability.id,
          allCaps || defaults.includes(capability.id) ? 1 : 0,
        ]);
      }
    }
  }

  const userCount = one('SELECT COUNT(*) AS n FROM users');
  if (!userCount || userCount.n === 0) {
    for (const [username, definition] of Object.entries(ACL.initialUsers)) {
      run(
        `INSERT INTO users (username, display_name, password_hash, role_id, active, must_change_password, created_at)
         VALUES (?, ?, ?, ?, 1, 1, ?)`,
        [username, definition.displayName || username, hashPassword(username), definition.role, new Date().toISOString()],
      );
    }
  }

  run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
    'schema_version',
    String(ACL.schemaVersion || 1),
  ]);
}

async function initDatabase(dataDir) {
  const SQLModule = await getSQL();
  dbPath = path.join(dataDir, 'acl.sqlite');
  db = fs.existsSync(dbPath) ? new SQLModule.Database(fs.readFileSync(dbPath)) : new SQLModule.Database();
  migrate();
  persist();
  return { path: dbPath };
}

/* -------------------------------------------------------------------- users */

function listUsers() {
  return all(
    `SELECT id, username, display_name, role_id, active, must_change_password, created_at, last_login_at
     FROM users ORDER BY role_id, username`,
  ).map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    roleId: row.role_id,
    active: Boolean(row.active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  }));
}

function login(username, password) {
  const normalized = String(username || '').trim().toLowerCase();
  const user = one('SELECT * FROM users WHERE username = ?', [normalized]);
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    return { ok: false, error: 'Invalid user id or password.' };
  }
  run('UPDATE users SET last_login_at = ? WHERE id = ?', [new Date().toISOString(), user.id]);
  persist();
  return { ok: true, session: sessionFor(user) };
}

function userById(id) {
  return one('SELECT * FROM users WHERE id = ?', [id]);
}

function createUser({ username, password, roleId, displayName }) {
  const normalized = String(username || '').trim().toLowerCase();
  if (!USERNAME_RE.test(normalized)) {
    return { ok: false, error: 'User id must be 3–32 characters: a-z, 0-9, dot, dash or underscore.' };
  }
  const passwordText = String(password || '');
  if (passwordText.length < PASSWORD_MIN) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN} characters.` };
  }
  if (!roleRow(roleId)) return { ok: false, error: 'Unknown role.' };
  if (one('SELECT id FROM users WHERE username = ?', [normalized])) {
    return { ok: false, error: 'This user id already exists.' };
  }
  run(
    `INSERT INTO users (username, display_name, password_hash, role_id, active, must_change_password, created_at)
     VALUES (?, ?, ?, ?, 1, 1, ?)`,
    [normalized, displayName || normalized, hashPassword(passwordText), roleId, new Date().toISOString()],
  );
  persist();
  return { ok: true };
}

function activeAdminCount(excludingId = null) {
  const row = excludingId
    ? one("SELECT COUNT(*) AS n FROM users WHERE role_id = 'admin' AND active = 1 AND id <> ?", [excludingId])
    : one("SELECT COUNT(*) AS n FROM users WHERE role_id = 'admin' AND active = 1");
  return row ? row.n : 0;
}

function updateUser(id, patch = {}) {
  const user = userById(id);
  if (!user) return { ok: false, error: 'User not found.' };

  const nextRole = patch.roleId && roleRow(patch.roleId) ? patch.roleId : user.role_id;
  const nextActive = patch.active === undefined ? Boolean(user.active) : Boolean(patch.active);
  const losesAdmin = user.role_id === 'admin' && (nextRole !== 'admin' || !nextActive);
  if (losesAdmin && activeAdminCount(id) === 0) {
    return { ok: false, error: 'At least one active Admin must remain.' };
  }

  run('UPDATE users SET display_name = ?, role_id = ?, active = ? WHERE id = ?', [
    patch.displayName === undefined ? user.display_name : String(patch.displayName),
    nextRole,
    nextActive ? 1 : 0,
    id,
  ]);
  persist();
  return { ok: true };
}

function resetPassword(id, password) {
  const user = userById(id);
  if (!user) return { ok: false, error: 'User not found.' };
  const passwordText = String(password || '');
  if (passwordText.length < PASSWORD_MIN) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN} characters.` };
  }
  run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', [
    hashPassword(passwordText),
    id,
  ]);
  persist();
  return { ok: true };
}

function changePassword(userId, currentPassword, newPassword) {
  const user = userById(userId);
  if (!user) return { ok: false, error: 'User not found.' };
  if (!verifyPassword(currentPassword, user.password_hash)) {
    return { ok: false, error: 'Current password is incorrect.' };
  }
  if (String(newPassword || '').length < PASSWORD_MIN) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN} characters.` };
  }
  run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [
    hashPassword(newPassword),
    userId,
  ]);
  persist();
  return { ok: true };
}

/* ------------------------------------------------------------ capabilities */

function getAcl() {
  const roles = ACL.roles.map((role) => ({
    ...role,
    capabilities: capabilitiesForRole(role.id),
  }));
  const matrix = {};
  for (const role of ACL.roles) {
    matrix[role.id] = {};
    for (const row of all('SELECT capability_id, enabled FROM role_capabilities WHERE role_id = ?', [role.id])) {
      matrix[role.id][row.capability_id] = Boolean(row.enabled);
    }
  }
  return { roles, capabilities: ACL.capabilities, matrix };
}

function setRoleCapability(roleId, capabilityId, enabled) {
  if (!roleRow(roleId)) return { ok: false, error: 'Unknown role.' };
  if (!ACL.capabilities.some((capability) => capability.id === capabilityId)) {
    return { ok: false, error: 'Unknown capability.' };
  }
  if (roleId === 'admin' && ['manage_users', 'manage_roles'].includes(capabilityId) && !enabled) {
    return { ok: false, error: 'Admin must keep user and role management enabled.' };
  }
  run(
    `INSERT INTO role_capabilities (role_id, capability_id, enabled) VALUES (?, ?, ?)
     ON CONFLICT(role_id, capability_id) DO UPDATE SET enabled = excluded.enabled`,
    [roleId, capabilityId, enabled ? 1 : 0],
  );
  persist();
  return { ok: true };
}

function getSession(username) {
  const user = one('SELECT * FROM users WHERE username = ?', [String(username || '').toLowerCase()]);
  return user ? sessionFor(user) : null;
}

/* ------------------------------------------------------------ join requests */

function createJoinRequest({ username, displayName, requestedRole, password, message }) {
  const normalized = String(username || '').trim().toLowerCase();
  if (!USERNAME_RE.test(normalized)) {
    return { ok: false, error: 'User id must be 3–32 characters: a-z, 0-9, dot, dash or underscore.' };
  }
  if (!ACL.requestableRoles.includes(requestedRole)) {
    return { ok: false, error: 'This role cannot be requested.' };
  }
  if (String(password || '').length < PASSWORD_MIN) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN} characters.` };
  }
  if (one('SELECT id FROM users WHERE username = ?', [normalized])) {
    return { ok: false, error: 'This user id is already taken.' };
  }
  if (one("SELECT id FROM join_requests WHERE username = ? AND status = 'pending'", [normalized])) {
    return { ok: false, error: 'A request for this user id is already pending.' };
  }
  run(
    `INSERT INTO join_requests (username, display_name, requested_role, password_hash, message, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    [
      normalized,
      String(displayName || normalized).trim(),
      requestedRole,
      hashPassword(password),
      String(message || '').slice(0, 500),
      new Date().toISOString(),
    ],
  );
  persist();
  return { ok: true };
}

function listJoinRequests(status = 'pending') {
  return all(
    `SELECT id, username, display_name, requested_role, message, status, created_at, decided_at, decided_by
     FROM join_requests WHERE status = ? ORDER BY created_at`,
    [status],
  ).map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    requestedRole: row.requested_role,
    message: row.message,
    status: row.status,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    decidedBy: row.decided_by,
  }));
}

function approveJoinRequest(id, roleId, adminUsername) {
  const request = one("SELECT * FROM join_requests WHERE id = ? AND status = 'pending'", [id]);
  if (!request) return { ok: false, error: 'Request not found or already handled.' };
  if (!roleRow(roleId)) return { ok: false, error: 'Unknown role.' };
  if (one('SELECT id FROM users WHERE username = ?', [request.username])) {
    return { ok: false, error: 'This user id is already taken.' };
  }
  run(
    `INSERT INTO users (username, display_name, password_hash, role_id, active, must_change_password, created_at)
     VALUES (?, ?, ?, ?, 1, 1, ?)`,
    [request.username, request.display_name, request.password_hash, roleId, new Date().toISOString()],
  );
  run("UPDATE join_requests SET status = 'approved', decided_at = ?, decided_by = ? WHERE id = ?", [
    new Date().toISOString(),
    adminUsername || '',
    id,
  ]);
  persist();
  return { ok: true, username: request.username };
}

function rejectJoinRequest(id, adminUsername) {
  const request = one("SELECT * FROM join_requests WHERE id = ? AND status = 'pending'", [id]);
  if (!request) return { ok: false, error: 'Request not found or already handled.' };
  run("UPDATE join_requests SET status = 'rejected', decided_at = ?, decided_by = ? WHERE id = ?", [
    new Date().toISOString(),
    adminUsername || '',
    id,
  ]);
  persist();
  return { ok: true };
}

/* -------------------------------------------------------------- tournaments */

function registerTournament({ id, name, ownerUsername }) {
  if (!id) return { ok: false, error: 'Missing tournament id.' };
  const now = new Date().toISOString();
  const row = one('SELECT * FROM tournaments WHERE id = ?', [id]);
  if (!row) {
    run('INSERT INTO tournaments (id, name, owner_username, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
      id,
      name || '',
      ownerUsername || '',
      now,
      now,
    ]);
  } else {
    run('UPDATE tournaments SET name = ?, updated_at = ? WHERE id = ?', [name || row.name, now, id]);
    if (!row.owner_username && ownerUsername) {
      run('UPDATE tournaments SET owner_username = ? WHERE id = ?', [ownerUsername, id]);
    }
  }
  persist();
  return { ok: true };
}

function getTournament(id) {
  return one('SELECT * FROM tournaments WHERE id = ?', [id]) || null;
}

function staffRows(tournamentId) {
  return all(
    `SELECT s.username, s.staff_role, s.assigned_by, s.assigned_at, u.display_name, u.role_id
     FROM tournament_staff s LEFT JOIN users u ON u.username = s.username
     WHERE s.tournament_id = ? ORDER BY s.staff_role, s.username`,
    [tournamentId],
  ).map((row) => ({
    username: row.username,
    staffRole: row.staff_role,
    assignedBy: row.assigned_by,
    assignedAt: row.assigned_at,
    displayName: row.display_name || row.username,
    roleId: row.role_id,
  }));
}

function entryRows(tournamentId) {
  return all(
    `SELECT p.username, p.status, p.requested_at, p.decided_at, p.decided_by, u.display_name, u.role_id
     FROM tournament_players p LEFT JOIN users u ON u.username = p.username
     WHERE p.tournament_id = ? ORDER BY p.status, p.username`,
    [tournamentId],
  ).map((row) => ({
    username: row.username,
    status: row.status,
    requestedAt: row.requested_at,
    decidedAt: row.decided_at,
    decidedBy: row.decided_by,
    displayName: row.display_name || row.username,
    roleId: row.role_id,
  }));
}

function teamRows(tournamentId) {
  const teams = all('SELECT * FROM teams WHERE tournament_id = ? ORDER BY name', [tournamentId]);
  return teams.map((team) => ({
    id: team.id,
    tournamentId: team.tournament_id,
    name: team.name,
    club: team.club,
    coachUsername: team.coach_username,
    createdBy: team.created_by,
    members: all(
      `SELECT tm.username, tm.member_role, u.display_name
       FROM team_members tm LEFT JOIN users u ON u.username = tm.username
       WHERE tm.team_id = ? ORDER BY tm.member_role, tm.username`,
      [team.id],
    ).map((member) => ({
      username: member.username,
      memberRole: member.member_role,
      displayName: member.display_name || member.username,
    })),
  }));
}

function tournamentAccess(tournamentId, session) {
  const capabilities = session?.capabilities || [];
  const has = (capability) => capabilities.includes(capability);
  const empty = {
    registered: false,
    tournament: null,
    staff: [],
    entries: [],
    teams: [],
    rights: {
      canManageAccess: false,
      canEditResults: false,
      canPair: false,
      canPublish: false,
      canManageTeams: false,
      canManageOwnTeam: false,
      canRequestEntry: false,
      isOwner: false,
      isStaffJudge: false,
      isApprovedPlayer: false,
      isPendingPlayer: false,
    },
  };
  if (!tournamentId) return empty;
  const tournament = getTournament(tournamentId);
  if (!tournament) return empty;

  const staff = staffRows(tournamentId);
  const entries = entryRows(tournamentId);
  const teams = teamRows(tournamentId);
  const username = session?.authenticated ? session.username : null;
  const isAdmin = has('manage_users') || has('manage_roles');
  const isOwner = Boolean(username) && tournament.owner_username === username;
  const isStaffJudge = Boolean(username) && staff.some((row) => row.username === username && row.staffRole === 'judge');
  const isStaff = Boolean(username) && staff.some((row) => row.username === username);
  const entry = username ? entries.find((row) => row.username === username) : null;
  const isApprovedPlayer = entry?.status === 'approved';
  const isPendingPlayer = entry?.status === 'pending';
  const coachesTeam = Boolean(username) && teams.some(
    (team) => team.coachUsername === username || team.members.some((member) => member.username === username && member.memberRole === 'coach'),
  );

  return {
    registered: true,
    tournament: {
      id: tournament.id,
      name: tournament.name,
      ownerUsername: tournament.owner_username,
    },
    staff,
    entries,
    teams,
    rights: {
      canManageAccess: isAdmin || (has('manage_tournament_access') && isOwner),
      canEditResults: isAdmin || isOwner || (isStaffJudge && has('edit_results')),
      canPair: isAdmin || isOwner,
      canPublish: isAdmin || isOwner,
      canManageTeams: isAdmin || (has('manage_teams') && isOwner),
      canManageOwnTeam: has('manage_own_team') && coachesTeam,
      canRequestEntry: has('request_entry') && !isApprovedPlayer && !isPendingPlayer,
      isOwner,
      isStaffJudge,
      isStaff,
      isApprovedPlayer,
      isPendingPlayer,
    },
  };
}

function assignStaff(tournamentId, username, staffRole, assignedBy) {
  const normalized = String(username || '').trim().toLowerCase();
  const user = one('SELECT * FROM users WHERE username = ? AND active = 1', [normalized]);
  if (!user) return { ok: false, error: 'User not found.' };
  if (!['judge', 'organiser'].includes(staffRole)) return { ok: false, error: 'Unknown staff role.' };
  if (staffRole === 'judge' && user.role_id !== 'judge' && user.role_id !== 'admin') {
    return { ok: false, error: 'Only users with the Judge role can be assigned as judge.' };
  }
  run(
    `INSERT INTO tournament_staff (tournament_id, username, staff_role, assigned_by, assigned_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(tournament_id, username) DO UPDATE SET staff_role = excluded.staff_role`,
    [tournamentId, normalized, staffRole, assignedBy || '', new Date().toISOString()],
  );
  persist();
  return { ok: true };
}

function removeStaff(tournamentId, username) {
  run('DELETE FROM tournament_staff WHERE tournament_id = ? AND username = ?', [tournamentId, username]);
  persist();
  return { ok: true };
}

function requestEntry(tournamentId, username) {
  if (!one('SELECT * FROM tournaments WHERE id = ?', [tournamentId])) {
    return { ok: false, error: 'Tournament is not registered.' };
  }
  const existing = one('SELECT * FROM tournament_players WHERE tournament_id = ? AND username = ?', [
    tournamentId,
    username,
  ]);
  const now = new Date().toISOString();
  if (existing) {
    if (existing.status === 'approved') return { ok: true, alreadyApproved: true };
    run("UPDATE tournament_players SET status = 'pending', requested_at = ? WHERE tournament_id = ? AND username = ?", [
      now,
      tournamentId,
      username,
    ]);
  } else {
    run(
      `INSERT INTO tournament_players (tournament_id, username, status, requested_at)
       VALUES (?, ?, 'pending', ?)`,
      [tournamentId, username, now],
    );
  }
  persist();
  return { ok: true };
}

function setEntryStatus(tournamentId, username, status, decidedBy) {
  if (!['pending', 'approved', 'rejected'].includes(status)) {
    return { ok: false, error: 'Unknown entry status.' };
  }
  const existing = one('SELECT * FROM tournament_players WHERE tournament_id = ? AND username = ?', [
    tournamentId,
    username,
  ]);
  if (!existing) return { ok: false, error: 'Entry not found.' };
  run('UPDATE tournament_players SET status = ?, decided_at = ?, decided_by = ? WHERE tournament_id = ? AND username = ?', [
    status,
    new Date().toISOString(),
    decidedBy || '',
    tournamentId,
    username,
  ]);
  persist();
  return { ok: true };
}

/* ------------------------------------------------------------------- teams */

function createTeam({ tournamentId, name, club, coachUsername, createdBy }) {
  if (!String(name || '').trim()) return { ok: false, error: 'Team name is required.' };
  run(
    'INSERT INTO teams (tournament_id, name, club, coach_username, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [
      tournamentId,
      String(name).trim(),
      String(club || '').trim(),
      String(coachUsername || '').trim().toLowerCase(),
      new Date().toISOString(),
      createdBy || '',
    ],
  );
  const row = one('SELECT last_insert_rowid() AS id');
  persist();
  return { ok: true, id: row.id };
}

function updateTeam(teamId, { name, club, coachUsername }) {
  const team = one('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) return { ok: false, error: 'Team not found.' };
  run('UPDATE teams SET name = ?, club = ?, coach_username = ? WHERE id = ?', [
    name === undefined ? team.name : String(name).trim(),
    club === undefined ? team.club : String(club).trim(),
    coachUsername === undefined ? team.coach_username : String(coachUsername).trim().toLowerCase(),
    teamId,
  ]);
  persist();
  return { ok: true };
}

function deleteTeam(teamId) {
  run('DELETE FROM team_members WHERE team_id = ?', [teamId]);
  run('DELETE FROM teams WHERE id = ?', [teamId]);
  persist();
  return { ok: true };
}

function addTeamMember(teamId, username, memberRole = 'player') {
  const team = one('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) return { ok: false, error: 'Team not found.' };
  const normalized = String(username || '').trim().toLowerCase();
  const user = one('SELECT * FROM users WHERE username = ? AND active = 1', [normalized]);
  if (!user) return { ok: false, error: 'User not found.' };
  run(
    `INSERT INTO team_members (team_id, username, member_role, added_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(team_id, username) DO UPDATE SET member_role = excluded.member_role`,
    [teamId, normalized, memberRole === 'coach' ? 'coach' : 'player', new Date().toISOString()],
  );
  persist();
  return { ok: true };
}

function removeTeamMember(teamId, username) {
  run('DELETE FROM team_members WHERE team_id = ? AND username = ?', [teamId, username]);
  persist();
  return { ok: true };
}

function getTeam(teamId) {
  const team = one('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) return null;
  return {
    id: team.id,
    tournamentId: team.tournament_id,
    name: team.name,
    club: team.club,
    coachUsername: team.coach_username,
    members: all('SELECT username, member_role FROM team_members WHERE team_id = ?', [teamId]).map((member) => ({
      username: member.username,
      memberRole: member.member_role,
    })),
  };
}

function listDirectory() {
  return all(
    'SELECT username, display_name, role_id FROM users WHERE active = 1 ORDER BY role_id, username',
  ).map((row) => ({ username: row.username, displayName: row.display_name || row.username, roleId: row.role_id }));
}

function closeDatabase() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = {
  DB_FILE,
  initDatabase,
  closeDatabase,
  login,
  sessionFor,
  getSession,
  listUsers,
  createUser,
  updateUser,
  resetPassword,
  changePassword,
  getAcl,
  setRoleCapability,
  capabilitiesForRole,
  roleRow,
  createJoinRequest,
  listJoinRequests,
  approveJoinRequest,
  rejectJoinRequest,
  registerTournament,
  getTournament,
  tournamentAccess,
  assignStaff,
  removeStaff,
  requestEntry,
  setEntryStatus,
  createTeam,
  updateTeam,
  deleteTeam,
  addTeamMember,
  removeTeamMember,
  getTeam,
  listDirectory,
};
