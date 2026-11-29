import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';
import { roundCount, findPlayer, GAME_RESULTS, baseResult } from '../core/model.js';
import { gamesForRound, byesForRound } from '../core/pairing.js';
import { renderRoundSelect } from './pairings.js';

export function renderResults(model, { round, readOnly = false }) {
  const total = roundCount(model);
  const games = gamesForRound(model, round).sort((a, b) => a.table - b.table);
  const byes = byesForRound(model, round);
  const played = games.filter((game) => baseResult(game.result) !== 'RESULT_UNKNOWN').length;

  return `
    <div class="view-head">
      <div>
        <h2>${t('title.results')}</h2>
        <p>Round ${round} of ${total} · ${played}/${games.length} results entered${byes.length ? ` · ${byes.length} bye` : ''}.</p>
      </div>
      <div class="toolbar">${renderRoundSelect(total, round)}</div>
    </div>
    ${
      games.length === 0
        ? `<div class="card">
             <h3>No pairings for round ${round}</h3>
             <p class="muted">Generate the pairings first, then return here to enter results.</p>
             <button class="btn" type="button" data-action="goto-pairings" data-round="${round}">Go to Pairings</button>
           </div>`
        : `<div class="card table-card">
             <table class="table results">
               <thead>
                 <tr><th class="num">Board</th><th>White</th><th>Result</th><th>Black</th></tr>
               </thead>
               <tbody>
                 ${games
                   .map((game) => {
                     const white = findPlayer(model, game.white);
                     const black = findPlayer(model, game.black);
                     return `
                       <tr>
                         <td class="num">${game.table}</td>
                         <td>${escapeHtml(white ? `${white.name} ${white.firstName}` : game.white)} <span class="faint tiny">${escapeHtml(white?.rank || '')}</span>${
                           game.handicap && game.handicap !== '0' ? ` <span class="badge">H${escapeHtml(game.handicap)}</span>` : ''
                         }</td>
                         <td>
                           <select class="result-select" data-result data-round="${game.round}" data-table="${game.table}" ${readOnly ? 'disabled' : ''} aria-label="Result board ${game.table}">
                             ${GAME_RESULTS.map(
                               (result) =>
                                 `<option value="${result.value}"${
                                   baseResult(game.result) === result.value ? ' selected' : ''
                                 }>${result.label}</option>`,
                             ).join('')}
                           </select>
                         </td>
                         <td>${escapeHtml(black ? `${black.name} ${black.firstName}` : game.black)} <span class="faint tiny">${escapeHtml(black?.rank || '')}</span></td>
                       </tr>`;
                   })
                   .join('')}
               </tbody>
             </table>
           </div>
           ${
             byes.length
               ? `<div class="card"><h3>Byes</h3>${byes
                   .map((bye) => {
                     const player = findPlayer(model, bye.player);
                     return `<p>${escapeHtml(player ? `${player.name} ${player.firstName}` : bye.player)}</p>`;
                   })
                   .join('')}</div>`
               : ''
           }`
    }
  `;
}
