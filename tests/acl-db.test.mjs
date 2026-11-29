import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const db = require('../electron/db.js');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'opengotha-acl-'));
}

async function fresh() {
  const dir = tempDir();
  await db.initDatabase(dir);
  return dir;
}

test('seeds the five initial users with their user id as password', async () => {
  const dir = await fresh();
  try {
    for (const username of ['admin', 'organiser', 'judge', 'coach', 'player']) {
      const result = db.login(username, username);
      assert.equal(result.ok, true, `${username} should sign in`);
      assert.equal(result.session.username, username);
    }
    assert.equal(db.login('admin', 'wrong').ok, false);
    assert.equal(db.login('fan', 'fan').ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('unknown roles and fan sessions carry the intended capabilities', async () => {
  const dir = await fresh();
  try {
    const fan = db.sessionFor(null);
    assert.equal(fan.authenticated, false);
    assert.deepEqual(fan.capabilities.sort(), ['view_players', 'view_results', 'view_standings']);

    const admin = db.login('admin', 'admin').session;
    assert.ok(admin.capabilities.includes('manage_users'));
    assert.ok(admin.capabilities.includes('manage_roles'));
    assert.ok(admin.capabilities.includes('edit_settings'));

    const coach = db.login('coach', 'coach').session;
    assert.ok(coach.capabilities.includes('view_players'));
    assert.ok(!coach.capabilities.includes('edit_results'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('creates users, assigns roles and enforces unique ids', async () => {
  const dir = await fresh();
  try {
    const created = db.createUser({
      username: 'helper',
      password: 'helper',
      roleId: 'judge',
      displayName: 'Helper',
    });
    assert.equal(created.ok, true);
    assert.equal(db.login('helper', 'helper').session.roleName, 'Judge');
    assert.equal(db.createUser({ username: 'helper', password: 'x1234', roleId: 'judge' }).ok, false);
    assert.equal(db.createUser({ username: 'x', password: 'x1234', roleId: 'judge' }).ok, false);
    assert.equal(db.listUsers().some((user) => user.username === 'helper'), true);
    assert.ok(!('password_hash' in db.listUsers()[0]));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('capability matrix can be toggled per role, except admin management', async () => {
  const dir = await fresh();
  try {
    const before = db.getAcl();
    assert.equal(before.matrix.coach.edit_results, false);

    assert.equal(db.setRoleCapability('coach', 'edit_results', true).ok, true);
    assert.equal(db.getAcl().matrix.coach.edit_results, true);
    assert.ok(db.login('coach', 'coach').session.capabilities.includes('edit_results'));

    assert.equal(db.setRoleCapability('coach', 'edit_results', false).ok, true);
    assert.ok(!db.login('coach', 'coach').session.capabilities.includes('edit_results'));

    const guarded = db.setRoleCapability('admin', 'manage_users', false);
    assert.equal(guarded.ok, false);
    assert.match(guarded.error, /must keep/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('password change and reset work', async () => {
  const dir = await fresh();
  try {
    const admin = db.login('admin', 'admin').session;
    assert.equal(db.changePassword(admin.userId, 'admin', 'changed').ok, true);
    assert.equal(db.login('admin', 'admin').ok, false);
    assert.equal(db.login('admin', 'changed').ok, true);

    const player = db.login('player', 'player').session;
    assert.equal(db.resetPassword(player.userId, 'temp123').ok, true);
    const afterReset = db.login('player', 'temp123').session;
    assert.equal(afterReset.mustChangePassword, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the database persists across restarts', async () => {
  const dir = await fresh();
  try {
    db.createUser({ username: 'persisted', password: 'secret', roleId: 'coach' });
    db.closeDatabase();
    await db.initDatabase(dir);
    assert.equal(db.login('persisted', 'secret').ok, true);
    assert.equal(db.login('admin', 'admin').ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the last active admin cannot be disabled or demoted', async () => {
  const dir = await fresh();
  try {
    const admin = db.login('admin', 'admin').session;
    assert.equal(db.updateUser(admin.userId, { active: false }).ok, false);
    assert.equal(db.updateUser(admin.userId, { roleId: 'player' }).ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('anonymous join requests can be approved or rejected', async () => {
  const dir = await fresh();
  try {
    const request = db.createJoinRequest({
      username: 'newjudge',
      displayName: 'New Judge',
      requestedRole: 'judge',
      password: 'secret1',
      message: 'I can help',
    });
    assert.equal(request.ok, true);
    assert.equal(db.createJoinRequest({
      username: 'newjudge',
      displayName: 'Duplicate',
      requestedRole: 'judge',
      password: 'secret1',
    }).ok, false);

    const pending = db.listJoinRequests('pending');
    assert.equal(pending.length, 1);
    assert.equal(pending[0].username, 'newjudge');

    const approved = db.approveJoinRequest(pending[0].id, 'judge', 'admin');
    assert.equal(approved.ok, true);
    assert.equal(db.login('newjudge', 'secret1').session.roleName, 'Judge');
    assert.equal(db.listJoinRequests('pending').length, 0);

    db.createJoinRequest({ username: 'spam', displayName: 'Spam', requestedRole: 'player', password: 'secret1' });
    const spam = db.listJoinRequests('pending')[0];
    assert.equal(db.rejectJoinRequest(spam.id, 'admin').ok, true);
    assert.equal(db.login('spam', 'secret1').ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tournament ownership, staff assignment and scoped result rights', async () => {
  const dir = await fresh();
  try {
    const organiser = db.login('organiser', 'organiser').session;
    const judge = db.login('judge', 'judge').session;

    db.registerTournament({ id: 'T-1', name: 'Test Open', ownerUsername: 'organiser' });

    let access = db.tournamentAccess('T-1', organiser);
    assert.equal(access.rights.isOwner, true);
    assert.equal(access.rights.canEditResults, true);
    assert.equal(access.rights.canManageAccess, true);

    access = db.tournamentAccess('T-1', judge);
    assert.equal(access.rights.isOwner, false);
    assert.equal(access.rights.canEditResults, false, 'unassigned judge cannot edit');

    assert.equal(db.assignStaff('T-1', 'judge', 'judge', 'organiser').ok, true);
    access = db.tournamentAccess('T-1', judge);
    assert.equal(access.rights.isStaffJudge, true);
    assert.equal(access.rights.canEditResults, true);
    assert.equal(access.rights.canManageAccess, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('player entry requests are approved by the organiser', async () => {
  const dir = await fresh();
  try {
    const player = db.login('player', 'player').session;
    db.registerTournament({ id: 'T-2', name: 'Entry Cup', ownerUsername: 'organiser' });
    assert.equal(db.requestEntry('T-2', 'player').ok, true);
    let access = db.tournamentAccess('T-2', player);
    assert.equal(access.rights.isPendingPlayer, true);
    assert.equal(access.rights.isApprovedPlayer, false);

    assert.equal(db.setEntryStatus('T-2', 'player', 'approved', 'organiser').ok, true);
    access = db.tournamentAccess('T-2', player);
    assert.equal(access.rights.isApprovedPlayer, true);
    assert.equal(access.rights.canRequestEntry, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('coaches manage only their own team', async () => {
  const dir = await fresh();
  try {
    const coach = db.login('coach', 'coach').session;
    const player = db.login('player', 'player').session;
    db.registerTournament({ id: 'T-3', name: 'Team Cup', ownerUsername: 'organiser' });
    const created = db.createTeam({
      tournamentId: 'T-3',
      name: 'Team Alpha',
      club: 'Club A',
      coachUsername: 'coach',
      createdBy: 'organiser',
    });
    assert.equal(created.ok, true);

    let access = db.tournamentAccess('T-3', coach);
    assert.equal(access.rights.canManageOwnTeam, true);
    assert.equal(access.rights.canManageTeams, false);

    access = db.tournamentAccess('T-3', player);
    assert.equal(access.rights.canManageOwnTeam, false);

    assert.equal(db.addTeamMember(created.id, 'player', 'player').ok, true);
    const team = db.getTeam(created.id);
    assert.equal(team.members.length, 1);
    assert.equal(team.members[0].username, 'player');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
