import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';

export function renderJoinRequestDialog(dialog) {
  const roles = ['organiser', 'judge', 'coach', 'player'];
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="join-title" data-modal>
        <form id="join-request-form" autocomplete="off" novalidate>
          <header class="modal-head">
            <h2 id="join-title">Request access</h2>
            <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
          </header>
          <p class="modal-body">Your request goes to the Admin, who approves it and assigns the final role.</p>
          ${dialog.error ? `<div class="validation bad compact"><ul><li>${escapeHtml(dialog.error)}</li></ul></div>` : ''}
          <div class="form-grid modal-grid">
            <label class="field">
              <span>User id</span>
              <input name="username" value="${escapeHtml(dialog.username || '')}" required autofocus />
            </label>
            <label class="field">
              <span>Display name</span>
              <input name="displayName" value="${escapeHtml(dialog.displayName || '')}" />
            </label>
            <label class="field">
              <span>Requested role</span>
              <select name="requestedRole">
                ${roles
                  .map(
                    (role) =>
                      `<option value="${role}"${dialog.requestedRole === role ? ' selected' : ''}>${role[0].toUpperCase()}${role.slice(1)}</option>`,
                  )
                  .join('')}
              </select>
            </label>
            <label class="field">
              <span>Password</span>
              <input name="password" type="password" minlength="4" required />
            </label>
            <label class="field span-2">
              <span>Message (optional)</span>
              <input name="message" value="${escapeHtml(dialog.message || '')}" />
            </label>
          </div>
          <footer class="modal-foot">
            <span class="faint tiny">The Admin can change the role when approving.</span>
            <div class="modal-actions">
              <button class="btn" type="button" data-action="close-dialog">${t('action.cancel')}</button>
              <button class="btn btn-primary" type="submit">Send request</button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  `;
}

export function renderLoginDialog(dialog) {
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="login-title" data-modal>
        <form id="login-form" autocomplete="off" novalidate>
          <header class="modal-head">
            <h2 id="login-title">Sign in</h2>
            <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
          </header>
          <p class="modal-body">Fan access needs no account. Sign in for Organiser, Judge, Coach, Player or Admin.</p>
          ${dialog.error ? `<div class="validation bad compact"><ul><li>${escapeHtml(dialog.error)}</li></ul></div>` : ''}
          <div class="form-grid modal-grid">
            <label class="field">
              <span>User id</span>
              <input name="username" value="${escapeHtml(dialog.username || '')}" autocomplete="username" required autofocus />
            </label>
            <label class="field">
              <span>Password</span>
              <input name="password" type="password" autocomplete="current-password" required />
            </label>
          </div>
          <footer class="modal-foot">
            <button class="btn btn-ghost" type="button" data-action="open-join-request">Request access</button>
            <div class="modal-actions">
              <button class="btn" type="button" data-action="continue-as-fan">Continue as fan</button>
              <button class="btn btn-primary" type="submit">Sign in</button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  `;
}

export function renderAccountDialog(dialog) {
  const session = dialog.session;
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="account-title" data-modal>
        <header class="modal-head">
          <h2 id="account-title">Account</h2>
          <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
        </header>
        <dl class="kv">
          <dt>User</dt><dd>${escapeHtml(session.username)}</dd>
          <dt>Name</dt><dd>${escapeHtml(session.displayName)}</dd>
          <dt>Role</dt><dd>${escapeHtml(session.roleName)}</dd>
        </dl>
        ${
          session.mustChangePassword
            ? '<p class="validation warn compact">You are still using the initial password. Change it.</p>'
            : ''
        }
        <div class="export-actions" style="margin-top:14px">
          <button class="btn" type="button" data-action="open-change-password">Change password</button>
          <button class="btn btn-danger" type="button" data-action="sign-out">Sign out</button>
        </div>
        <footer class="modal-foot">
          <span class="faint tiny">Signed in</span>
          <div class="modal-actions">
            <button class="btn" type="button" data-action="close-dialog">${t('action.close')}</button>
          </div>
        </footer>
      </div>
    </div>
  `;
}

export function renderChangePasswordDialog(dialog) {
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="change-password-title" data-modal>
        <form id="change-password-form" autocomplete="off" novalidate>
          <header class="modal-head">
            <h2 id="change-password-title">Change password</h2>
            <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
          </header>
          ${dialog.error ? `<div class="validation bad compact"><ul><li>${escapeHtml(dialog.error)}</li></ul></div>` : ''}
          <div class="form-grid modal-grid">
            <label class="field">
              <span>Current password</span>
              <input name="currentPassword" type="password" required autofocus />
            </label>
            <label class="field">
              <span>New password</span>
              <input name="newPassword" type="password" minlength="4" required />
            </label>
          </div>
          <footer class="modal-foot">
            <span class="faint tiny">At least 4 characters</span>
            <div class="modal-actions">
              <button class="btn" type="button" data-action="close-dialog">${t('action.cancel')}</button>
              <button class="btn btn-primary" type="submit">Change password</button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  `;
}

export function renderNewUserDialog(dialog, roles) {
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="new-user-title" data-modal>
        <form id="new-user-form" autocomplete="off" novalidate>
          <header class="modal-head">
            <h2 id="new-user-title">Add user</h2>
            <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
          </header>
          ${dialog.error ? `<div class="validation bad compact"><ul><li>${escapeHtml(dialog.error)}</li></ul></div>` : ''}
          <div class="form-grid modal-grid">
            <label class="field">
              <span>User id</span>
              <input name="username" value="${escapeHtml(dialog.username || '')}" required autofocus />
            </label>
            <label class="field">
              <span>Display name</span>
              <input name="displayName" value="${escapeHtml(dialog.displayName || '')}" />
            </label>
            <label class="field">
              <span>Role</span>
              <select name="roleId">
                ${roles
                  .map(
                    (role) =>
                      `<option value="${role.id}"${dialog.roleId === role.id ? ' selected' : ''}>${escapeHtml(role.name)}</option>`,
                  )
                  .join('')}
              </select>
            </label>
            <label class="field">
              <span>Initial password</span>
              <input name="password" type="password" minlength="4" required />
            </label>
          </div>
          <footer class="modal-foot">
            <span class="faint tiny">The user should change it after the first sign-in.</span>
            <div class="modal-actions">
              <button class="btn" type="button" data-action="close-dialog">${t('action.cancel')}</button>
              <button class="btn btn-primary" type="submit">Create user</button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  `;
}

export function renderResetPasswordDialog(dialog) {
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="reset-password-title" data-modal>
        <form id="reset-password-form" autocomplete="off" novalidate>
          <header class="modal-head">
            <h2 id="reset-password-title">Reset password</h2>
            <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
          </header>
          <p class="modal-body">Set a new password for <strong>${escapeHtml(dialog.username)}</strong>.</p>
          ${dialog.error ? `<div class="validation bad compact"><ul><li>${escapeHtml(dialog.error)}</li></ul></div>` : ''}
          <div class="form-grid">
            <label class="field">
              <span>New password</span>
              <input name="password" type="password" minlength="4" required autofocus />
            </label>
          </div>
          <footer class="modal-foot">
            <span class="faint tiny">At least 4 characters</span>
            <div class="modal-actions">
              <button class="btn" type="button" data-action="close-dialog">${t('action.cancel')}</button>
              <button class="btn btn-primary" type="submit">Reset password</button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  `;
}
