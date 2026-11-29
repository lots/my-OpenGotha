import { escapeHtml } from '../ui/dom.js';

function options(list, selected = '') {
  return list
    .map(
      (user) =>
        `<option value="${escapeHtml(user.username)}"${user.username === selected ? ' selected' : ''}>${escapeHtml(
          user.displayName,
        )} (${escapeHtml(user.roleId)})</option>`,
    )
    .join('');
}

function teamCard(team, access, directory) {
  const rights = access.rights;
  const session = access.session || {};
  const isOwnCoach =
    rights.canManageOwnTeam &&
    (team.coachUsername === session.username ||
      team.members.some((member) => member.username === session.username && member.memberRole === 'coach'));
  const canEdit = rights.canManageTeams || isOwnCoach;
  if (!canEdit) {
    return `
      <div class="card">
        <h3>${escapeHtml(team.name)}${team.club ? ` · ${escapeHtml(team.club)}` : ''}</h3>
        <p class="muted small">Coach: ${escapeHtml(team.coachUsername || '—')}</p>
        <ul class="plain-list">
          ${team.members.map((member) => `<li>${escapeHtml(member.displayName)} — ${escapeHtml(member.memberRole)}</li>`).join('') || '<li>No members yet.</li>'}
        </ul>
      </div>`;
  }

  const coaches = directory.filter((user) => user.roleId === 'coach');
  const players = directory.filter((user) => user.roleId === 'player' || user.roleId === 'coach');
  return `
    <div class="card">
      <form data-team-form data-team-id="${team.id}">
        <h3>Team</h3>
        <div class="form-grid">
          <label class="field"><span>Name</span><input name="name" value="${escapeHtml(team.name)}" /></label>
          <label class="field"><span>Club</span><input name="club" value="${escapeHtml(team.club)}" /></label>
          ${
            rights.canManageTeams
              ? `<label class="field"><span>Coach</span><select name="coachUsername">${options(
                  coaches,
                  team.coachUsername,
                )}</select></label>`
              : ''
          }
        </div>
        <div class="export-actions">
          <button class="btn btn-small" type="submit">Save team</button>
          ${
            rights.canManageTeams
              ? `<button class="btn btn-small btn-danger" type="button" data-action="delete-team" data-team-id="${team.id}">Delete team</button>`
              : ''
          }
        </div>
      </form>
      <h4>Members</h4>
      <ul class="plain-list">
        ${
          team.members
            .map(
              (member) => `<li>${escapeHtml(member.displayName)} — ${escapeHtml(member.memberRole)}
              <button class="btn btn-small btn-ghost" type="button" data-action="remove-team-member" data-team-id="${team.id}" data-username="${escapeHtml(member.username)}">Remove</button></li>`,
            )
            .join('') || '<li>No members yet.</li>'
        }
      </ul>
      <form data-team-member-form data-team-id="${team.id}" class="import-toolbar">
        <select name="username">${options(players.filter((user) => !team.members.some((member) => member.username === user.username)))}</select>
        <button class="btn btn-small" type="submit">Add member</button>
      </form>
    </div>`;
}

export function renderTournamentAccess(state) {
  const access = state.tournamentAccess;
  if (!state.model) {
    return `<div class="view-head"><div><h2>Tournament</h2><p>Staff, entries and teams.</p></div></div>
      <div class="card"><p class="muted">Open or create a tournament first.</p></div>`;
  }

  if (!access || !access.registered) {
    return `
      <div class="view-head"><div><h2>Tournament</h2><p>Staff, entries and teams.</p></div></div>
      <div class="card">
        <h3>Not registered</h3>
        <p class="muted">This tournament has no access record yet. The organiser who saves it becomes its owner.</p>
      </div>`;
  }

  const rights = access.rights;
  const session = state.session;
  const directory = state.directory || [];
  const staff = access.staff || [];
  const entries = access.entries || [];
  const pending = entries.filter((entry) => entry.status === 'pending');
  const approved = entries.filter((entry) => entry.status === 'approved');
  const teams = access.teams || [];

  const staffCandidates = directory.filter(
    (user) =>
      (user.roleId === 'judge' || user.roleId === 'organiser') &&
      !staff.some((row) => row.username === user.username),
  );
  const entryCandidates = directory.filter(
    (user) =>
      (user.roleId === 'player' || user.roleId === 'coach') &&
      !entries.some((row) => row.username === user.username),
  );

  return `
    <div class="view-head">
      <div>
        <h2>Tournament access</h2>
        <p>${escapeHtml(access.tournament.name || state.model.params.general.name)} · owner: ${escapeHtml(
          access.tournament.ownerUsername || 'unassigned',
        )}</p>
      </div>
      <div class="toolbar">
        <span class="badge">${escapeHtml(session.roleName)}</span>
        ${rights.isOwner ? '<span class="badge ok">owner</span>' : ''}
        ${rights.isStaffJudge ? '<span class="badge ok">judge</span>' : ''}
        ${rights.isApprovedPlayer ? '<span class="badge ok">approved player</span>' : ''}
        ${rights.isPendingPlayer ? '<span class="badge warn">entry pending</span>' : ''}
      </div>
    </div>

    ${
      rights.canRequestEntry || rights.isPendingPlayer
        ? `<div class="card">
             <h3>Your entry</h3>
             ${
               rights.isPendingPlayer
                 ? '<p class="muted">Your request is waiting for the organiser.</p>'
                 : rights.canRequestEntry
                   ? '<button class="btn btn-primary" type="button" data-action="request-entry">Request tournament entry</button>'
                   : ''
             }
           </div>`
        : ''
    }

    ${
      rights.canManageAccess
        ? `<div class="card">
             <h3>Staff</h3>
             <p class="muted small">Assign a judge to this tournament. Assigned judges can enter results.</p>
             <ul class="plain-list">
               ${staff
                 .map(
                   (row) => `<li>${escapeHtml(row.displayName)} — ${escapeHtml(row.staffRole)}
                   <button class="btn btn-small btn-ghost" type="button" data-action="remove-staff" data-username="${escapeHtml(row.username)}">Remove</button></li>`,
                 )
                 .join('') || '<li>No staff assigned yet.</li>'}
             </ul>
             <form id="assign-staff-form" class="import-toolbar">
               <select name="username">${options(staffCandidates)}</select>
               <select name="staffRole"><option value="judge">Judge</option></select>
               <button class="btn btn-small" type="submit">Assign</button>
             </form>
           </div>

           <div class="card">
             <h3>Player entries</h3>
             <p class="muted small">Approve or reject entry requests.</p>
             ${
               pending.length
                 ? `<table class="table">
                      <thead><tr><th>Player</th><th>Requested</th><th></th></tr></thead>
                      <tbody>
                        ${pending
                          .map(
                            (entry) => `<tr>
                              <td>${escapeHtml(entry.displayName)} <span class="faint tiny">${escapeHtml(entry.username)}</span></td>
                              <td class="faint tiny">${escapeHtml(new Date(entry.requestedAt).toLocaleString())}</td>
                              <td class="actions-col">
                                <button class="btn btn-small btn-primary" type="button" data-action="approve-entry" data-username="${escapeHtml(entry.username)}">Approve</button>
                                <button class="btn btn-small btn-danger" type="button" data-action="reject-entry" data-username="${escapeHtml(entry.username)}">Reject</button>
                              </td>
                            </tr>`,
                          )
                          .join('')}
                      </tbody>
                    </table>`
                 : '<p class="muted">No pending entry requests.</p>'
             }
             <h4>Approved</h4>
             <ul class="plain-list">
               ${approved.map((entry) => `<li>${escapeHtml(entry.displayName)} <span class="faint tiny">${escapeHtml(entry.username)}</span></li>`).join('') || '<li>Nobody approved yet.</li>'}
             </ul>
             <form id="add-entry-form" class="import-toolbar">
               <select name="username">${options(entryCandidates)}</select>
               <button class="btn btn-small" type="submit">Add approved player</button>
             </form>
           </div>`
        : ''
    }

    ${
      rights.canManageTeams || rights.canManageOwnTeam
        ? `<div class="view-head" style="margin-top:26px">
             <div><h3>Teams</h3><p class="muted small">Optional: use teams or clubs for team events; individual events can skip this.</p></div>
           </div>
           ${
             rights.canManageTeams
               ? `<div class="card">
                    <form id="create-team-form">
                      <h3>New team</h3>
                      <div class="form-grid">
                        <label class="field"><span>Name</span><input name="name" required /></label>
                        <label class="field"><span>Club</span><input name="club" /></label>
                        <label class="field"><span>Coach</span><select name="coachUsername">${options(directory.filter((user) => user.roleId === 'coach'))}</select></label>
                      </div>
                      <div class="export-actions"><button class="btn btn-small btn-primary" type="submit">Create team</button></div>
                    </form>
                  </div>`
               : ''
           }
           ${teams.map((team) => teamCard(team, { ...access, session: state.session }, directory)).join('')}`
        : ''
    }
  `;
}
