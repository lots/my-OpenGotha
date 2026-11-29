import { escapeHtml } from '../ui/dom.js';
import { has } from '../core/acl.js';

function formatDate(value) {
  if (!value) return '<span class="faint">never</span>';
  try {
    return escapeHtml(new Date(value).toLocaleString());
  } catch {
    return escapeHtml(value);
  }
}

export function renderAdmin(state) {
  const session = state.session;
  const acl = state.acl;
  const canUsers = has(session, 'manage_users');
  const canRoles = has(session, 'manage_roles');

  if (!acl) {
    return `
      <div class="view-head"><div><h2>Access control</h2><p>Users, roles and capabilities.</p></div></div>
      <div class="card"><p class="muted">Loading ACL data…</p></div>`;
  }

  const users = state.aclUsers || [];
  const requests = state.joinRequests || [];
  const roleOptions = (selected) =>
    acl.roles
      .map(
        (role) =>
          `<option value="${role.id}"${role.id === selected ? ' selected' : ''}>${escapeHtml(role.name)}</option>`,
      )
      .join('');

  return `
    <div class="view-head">
      <div>
        <h2>Access control</h2>
        <p>Users, roles and the capability matrix. Changes take effect immediately.</p>
      </div>
      ${canUsers ? `<button class="btn btn-primary" type="button" data-action="add-user">Add user</button>` : ''}
    </div>

    ${
      canUsers
        ? `<div class="card">
             <h3>Join requests</h3>
             ${
               requests.length === 0
                 ? '<p class="muted">No pending requests. Anonymous users can request access from the sign-in dialog.</p>'
                 : `<table class="table">
                      <thead><tr><th>User id</th><th>Name</th><th>Requested role</th><th>Message</th><th>Approve as</th><th></th></tr></thead>
                      <tbody>
                        ${requests
                          .map(
                            (request) => `
                          <tr>
                            <td class="mono">${escapeHtml(request.username)}</td>
                            <td>${escapeHtml(request.displayName)}</td>
                            <td>${escapeHtml(request.requestedRole)}</td>
                            <td class="faint tiny">${escapeHtml(request.message || '—')}</td>
                            <td>
                              <select data-join-role data-id="${request.id}">
                                ${roleOptions(request.requestedRole)}
                              </select>
                            </td>
                            <td class="actions-col">
                              <button class="btn btn-small btn-primary" type="button" data-action="approve-join" data-id="${request.id}">Approve</button>
                              <button class="btn btn-small btn-danger" type="button" data-action="reject-join" data-id="${request.id}">Reject</button>
                            </td>
                          </tr>`,
                          )
                          .join('')}
                      </tbody>
                    </table>`
             }
           </div>`
        : ''
    }

    ${
      canUsers
        ? `<div class="card table-card">
             <table class="table acl-users">
               <thead>
                 <tr><th>User id</th><th>Name</th><th>Role</th><th>Active</th><th>Password</th><th>Last sign-in</th><th></th></tr>
               </thead>
               <tbody>
                 ${users
                   .map(
                     (user) => `
                   <tr data-user-id="${user.id}">
                     <td class="mono">${escapeHtml(user.username)}</td>
                     <td>${escapeHtml(user.displayName)}</td>
                     <td>
                       <select data-user-role data-id="${user.id}" aria-label="Role of ${escapeHtml(user.username)}">
                         ${roleOptions(user.roleId)}
                       </select>
                     </td>
                     <td><input type="checkbox" data-user-active data-id="${user.id}" ${user.active ? 'checked' : ''} aria-label="Active" /></td>
                     <td>${user.mustChangePassword ? '<span class="badge warn">initial</span>' : '<span class="badge ok">set</span>'}</td>
                     <td class="faint tiny">${formatDate(user.lastLoginAt)}</td>
                     <td class="actions-col">
                       <button class="btn btn-small" type="button" data-action="reset-user-password" data-id="${user.id}" data-username="${escapeHtml(user.username)}">Reset password</button>
                     </td>
                   </tr>`,
                   )
                   .join('')}
               </tbody>
             </table>
           </div>`
        : '<div class="card"><p class="muted">You can manage roles but not users.</p></div>'
    }

    ${
      canRoles
        ? `<div class="card">
             <h3>Role capabilities</h3>
             <p class="muted small">Tick what each role may do. Admin must keep user and role management.</p>
             <div class="acl-matrix-wrap">
               <table class="table acl-matrix">
                 <thead>
                   <tr>
                     <th>Capability</th>
                     ${acl.roles.map((role) => `<th class="num">${escapeHtml(role.name)}</th>`).join('')}
                   </tr>
                 </thead>
                 <tbody>
                   ${acl.capabilities
                     .map((capability) => {
                       const locked =
                         capability.id === 'manage_users' || capability.id === 'manage_roles';
                       const adminLocked = locked;
                       return `<tr>
                         <td>
                           <strong>${escapeHtml(capability.name)}</strong>
                           <span class="player-meta">${escapeHtml(capability.group)} · ${escapeHtml(capability.description || '')}</span>
                         </td>
                         ${acl.roles
                           .map((role) => {
                             const checked = Boolean(acl.matrix[role.id]?.[capability.id]);
                             const disabled = !role.id || (role.id === 'admin' && adminLocked);
                             return `<td class="num">
                               <input type="checkbox"
                                      data-cap-role="${role.id}"
                                      data-capability="${capability.id}"
                                      ${checked ? 'checked' : ''}
                                      ${disabled ? 'disabled' : ''}
                                      aria-label="${escapeHtml(capability.name)} for ${escapeHtml(role.name)}" />
                             </td>`;
                           })
                           .join('')}
                       </tr>`;
                     })
                     .join('')}
                 </tbody>
               </table>
             </div>
           </div>`
        : ''
    }

    <div class="card">
      <h3>Roles</h3>
      <ul class="plain-list">
        ${acl.roles
          .map(
            (role) =>
              `<li><strong>${escapeHtml(role.name)}</strong> — ${escapeHtml(role.description || '')}</li>`,
          )
          .join('')}
      </ul>
    </div>
  `;
}
