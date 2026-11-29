import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';
import { isParticipating, roundCount } from '../core/model.js';

export function filterPlayers(model, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return model.players;
  return model.players.filter((player) =>
    [player.name, player.firstName, player.club, player.country, player.egfPin, player.rank]
      .join(' ')
      .toLowerCase()
      .includes(q),
  );
}

export function renderPlayers(model, { query = '', canEdit = true, canSeePrivate = true, canImport = true } = {}) {
  const rounds = roundCount(model);
  const players = filterPlayers(model, query);
  return `
    <div class="view-head">
      <div>
        <h2>${t('title.players')}</h2>
        <p>Registration, ranks and federation identifiers. ${model.players.length} registered${
          rounds ? ` · ${rounds} rounds` : ''
        }.</p>
      </div>
      <div class="toolbar">
        <input id="player-search" class="search" type="search" placeholder="Search name, club, PIN…" value="${escapeHtml(query)}" />
        ${canImport ? `<button class="btn" type="button" data-action="import-db">${t('action.importList')}</button>` : ''}
        ${canEdit ? `<button class="btn btn-primary" type="button" data-action="add-player">${t('action.addPlayer')}</button>` : ''}
      </div>
    </div>
    ${
      model.players.length === 0
        ? `<div class="empty">
             <div class="glyph" aria-hidden="true">碁</div>
             <h2>No players yet</h2>
             <p>Add the first player, or import a federation database in a later phase.</p>
             ${
               canEdit
                 ? '<div class="empty-actions"><button class="btn btn-primary" type="button" data-action="add-player">Add player</button></div>'
                 : ''
             }
           </div>`
        : `<div class="card table-card">
             <table class="table players">
               <thead>
                 <tr>
                   <th class="num">#</th>
                   <th>Name</th>
                   <th>Rank</th>
                   <th class="num">Rating</th>
                   <th>Club</th>
                   <th>Country</th>
                   <th>Status</th>
                   ${canSeePrivate ? '<th>EGF PIN</th>' : ''}
                   ${canEdit ? '<th class="actions-col">Actions</th>' : ''}
                 </tr>
               </thead>
               <tbody>
                 ${players
                   .map((player, index) => {
                     const activeRounds = Array.from({ length: rounds || 0 }, (_, i) => i + 1).filter((round) =>
                       isParticipating(player, round),
                     );
                     return `
                       <tr data-key="${escapeHtml(player.key)}">
                         <td class="num faint">${index + 1}</td>
                         <td>
                           <strong>${escapeHtml(player.name)}</strong>
                           ${player.firstName ? `<span class="muted"> ${escapeHtml(player.firstName)}</span>` : ''}
                           <div class="faint tiny">${activeRounds.length}/${rounds || '—'} rounds</div>
                         </td>
                         <td class="mono">${escapeHtml(player.rank)}</td>
                         <td class="num">${escapeHtml(player.rating)}</td>
                         <td>${escapeHtml(player.club) || '<span class="faint">—</span>'}</td>
                         <td>${escapeHtml(player.country) || '<span class="faint">—</span>'}</td>
                         <td><span class="badge ${player.registeringStatus === 'FIN' ? 'ok' : 'warn'}">${escapeHtml(player.registeringStatus || '—')}</span></td>
                         ${canSeePrivate ? `<td class="mono faint">${escapeHtml(player.egfPin) || '—'}</td>` : ''}
                         ${
                           canEdit
                             ? `<td class="actions-col">
                           <button class="btn btn-small" type="button" data-action="edit-player" data-key="${escapeHtml(player.key)}">Edit</button>
                           <button class="btn btn-small btn-danger" type="button" data-action="delete-player" data-key="${escapeHtml(player.key)}">Delete</button>
                         </td>`
                             : ''
                         }
                       </tr>`;
                   })
                   .join('')}
               </tbody>
             </table>
             ${players.length === 0 ? '<p class="muted empty-filter">No player matches this search.</p>' : ''}
           </div>`
    }
  `;
}

const RANK_OPTIONS = [
  ...Array.from({ length: 9 }, (_, i) => `${i + 1}D`),
  ...Array.from({ length: 30 }, (_, i) => `${i + 1}K`),
];

export function renderPlayerForm(dialog) {
  const player = dialog.draft;
  const title = dialog.mode === 'add' ? 'Add player' : 'Edit player';
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="player-dialog-title" data-modal>
        <form id="player-form" autocomplete="off" novalidate>
          <header class="modal-head">
            <h2 id="player-dialog-title">${title}</h2>
            <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
          </header>
          ${
            dialog.errors?.length
              ? `<div class="validation bad compact"><ul>${dialog.errors
                  .map((message) => `<li>${escapeHtml(message)}</li>`)
                  .join('')}</ul></div>`
              : ''
          }
          <div class="form-grid modal-grid">
            <label class="field">
              <span>Family name</span>
              <input name="name" value="${escapeHtml(player.name)}" required autofocus />
            </label>
            <label class="field">
              <span>Given name</span>
              <input name="firstName" value="${escapeHtml(player.firstName)}" required />
            </label>
            <label class="field">
              <span>Rank</span>
              <input name="rank" list="rank-options" value="${escapeHtml(player.rank)}" required />
              <datalist id="rank-options">
                ${RANK_OPTIONS.map((rank) => `<option value="${rank}"></option>`).join('')}
              </datalist>
            </label>
            <label class="field">
              <span>Rating</span>
              <input name="rating" type="number" step="1" value="${escapeHtml(player.rating)}" />
            </label>
            <label class="field">
              <span>Club</span>
              <input name="club" value="${escapeHtml(player.club)}" />
            </label>
            <label class="field">
              <span>Country</span>
              <input name="country" maxlength="3" value="${escapeHtml(player.country)}" placeholder="FR" />
            </label>
            <label class="field">
              <span>EGF PIN</span>
              <input name="egfPin" value="${escapeHtml(player.egfPin)}" inputmode="numeric" />
            </label>
            <label class="field">
              <span>Registration status</span>
              <input name="registeringStatus" value="${escapeHtml(player.registeringStatus)}" placeholder="FIN" />
            </label>
          </div>
          <footer class="modal-foot">
            <span class="faint tiny">Key: <code>${escapeHtml(player.name || '…')}${escapeHtml(player.firstName || '')}</code></span>
            <div class="modal-actions">
              <button class="btn" type="button" data-action="close-dialog">Cancel</button>
              <button class="btn btn-primary" type="submit">${dialog.mode === 'add' ? 'Add player' : 'Save changes'}</button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  `;
}

export function renderDeleteDialog(model, dialog) {
  const player = model.players.find((entry) => entry.key === dialog.key);
  if (!player) return '';
  const games = model.games.filter((game) => game.white === player.key || game.black === player.key).length;
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="delete-title" data-modal>
        <header class="modal-head">
          <h2 id="delete-title">Remove player</h2>
          <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
        </header>
        <p class="modal-body">
          Remove <strong>${escapeHtml(player.name)} ${escapeHtml(player.firstName)}</strong>?
          ${games ? `This also removes ${games} game${games === 1 ? '' : 's'} that reference this player.` : 'This player has no games.'}
        </p>
        <footer class="modal-foot">
          <span class="faint tiny">Key: <code>${escapeHtml(player.key)}</code></span>
          <div class="modal-actions">
            <button class="btn" type="button" data-action="close-dialog">Cancel</button>
            <button class="btn btn-danger" type="button" data-action="confirm-delete">Remove player</button>
          </div>
        </footer>
      </div>
    </div>
  `;
}
