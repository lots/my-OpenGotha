import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';
import { roundCount, findPlayer, GAME_RESULTS, baseResult } from '../core/model.js';
import { gamesForRound, byesForRound } from '../core/pairing.js';
import { computeStandings, formatHalf } from '../core/standings.js';

function playerCell(model, standings, key) {
  const player = findPlayer(model, key);
  if (!player) return `<span class="faint">${escapeHtml(key)}</span>`;
  const score = standings.byKey.get(key);
  return `
    <span class="player-name">${escapeHtml(player.name)} ${escapeHtml(player.firstName)}</span>
    <span class="player-meta">${escapeHtml(player.rank)}${player.club ? ` · ${escapeHtml(player.club)}` : ''}${
      score ? ` · ${formatHalf(score.mmsX2)}` : ''
    }</span>`;
}

function resultLabel(game) {
  const entry = GAME_RESULTS.find((result) => result.value === baseResult(game.result));
  return entry ? entry.short : '?';
}

export function renderPairings(model, { round, canPair = true }) {
  const total = roundCount(model);
  const games = gamesForRound(model, round).sort((a, b) => a.table - b.table);
  const byes = byesForRound(model, round);
  const standings = computeStandings(model, round - 1);
  const paired = games.length > 0;

  return `
    <div class="view-head">
      <div>
        <h2>${t('title.pairings')}</h2>
        <p>${model.system === 'SWISS' ? 'Swiss' : 'MacMahon'} pairing for round ${round} of ${total}. Weights favour close scores, fresh opponents and colour balance.</p>
      </div>
      <div class="toolbar">
        ${renderRoundSelect(total, round)}
        ${
          canPair
            ? `<button class="btn ${paired ? '' : 'btn-primary'}" type="button" data-action="pair-round" data-round="${round}" data-force="${paired}">
          ${paired ? t('action.repairRound') : `${t('action.pairRound')} ${round}`}
        </button>`
            : '<span class="badge">read-only</span>'
        }
      </div>
    </div>
    ${
      model.players.length === 0
        ? `<div class="card"><h3>No players</h3><p class="muted">Register players before pairing.</p></div>`
        : !paired
          ? `<div class="card">
               <h3>Round ${round} is not paired yet</h3>
               <p class="muted">Scores are computed from rounds 1–${round - 1}. Pairing will create ${Math.floor(
                 model.players.length / 2,
               )} boards${model.players.length % 2 ? ' and one bye' : ''}.</p>
             </div>`
          : `<div class="card table-card">
               <table class="table pairings">
                 <thead>
                   <tr><th class="num">Board</th><th class="num">H</th><th>White</th><th class="result-col">Result</th><th>Black</th></tr>
                 </thead>
                 <tbody>
                   ${games
                     .map(
                       (game) => `
                     <tr>
                       <td class="num">${game.table}</td>
                       <td class="num faint">${game.handicap && game.handicap !== '0' ? escapeHtml(game.handicap) : '—'}</td>
                       <td>${playerCell(model, standings, game.white)}</td>
                       <td class="result-col"><span class="badge">${resultLabel(game)}</span></td>
                       <td>${playerCell(model, standings, game.black)}</td>
                     </tr>`,
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>
             ${
               byes.length
                 ? `<div class="card"><h3>Bye</h3>${byes
                     .map((bye) => `<p>${playerCell(model, standings, bye.player)}</p>`)
                     .join('')}</div>`
                 : ''
             }
             <div class="card">
               <h3>Checks</h3>
               <p class="muted">Repeat games are highlighted below; if one appears, the engine had no legal alternative.</p>
               <ul class="plain-list">
                 ${repeatChecks(model, round, games)
                   .map((message) => `<li>${escapeHtml(message)}</li>`)
                   .join('') || '<li>No repeat games in this round.</li>'}
               </ul>
             </div>`
    }
  `;
}

function repeatChecks(model, round, games) {
  const earlier = new Set();
  for (const game of model.games) {
    if (game.round < round && game.white && game.black) {
      earlier.add([game.white, game.black].sort().join('|'));
    }
  }
  return games
    .filter((game) => earlier.has([game.white, game.black].sort().join('|')))
    .map((game) => `Table ${game.table}: ${game.white} vs ${game.black} already met`);
}

export function renderRoundSelect(total, active) {
  return `
    <label class="inline-field">
      <span class="faint tiny">Round</span>
      <select id="round-select">
        ${Array.from({ length: total }, (_, index) => index + 1)
          .map((round) => `<option value="${round}"${round === active ? ' selected' : ''}>${round}</option>`)
          .join('')}
      </select>
    </label>`;
}
