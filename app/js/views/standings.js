import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';
import { roundCount } from '../core/model.js';
import { computeStandings, sortStandings, formatHalf, categoryOf } from '../core/standings.js';
import { renderRoundSelect } from './pairings.js';

export function renderStandings(model, { round }) {
  const total = roundCount(model);
  const { rows } = computeStandings(model, round);
  const sorted = sortStandings(model, [...rows.values()]);
  const withCategories = (model.params.categories || []).length > 1;

  return `
    <div class="view-head">
      <div>
        <h2>${t('title.standings')}</h2>
        <p>After round ${round} of ${total}. Order follows the placement criteria configured in Setup.</p>
      </div>
      <div class="toolbar">
        ${renderRoundSelect(total, round)}
        <button class="btn" type="button" data-action="open-projector">Projector</button>
      </div>
    </div>
    ${
      sorted.length === 0
        ? `<div class="card"><h3>No players</h3><p class="muted">Register players to see standings.</p></div>`
        : `<div class="card table-card">
             <table class="table standings">
               <thead>
                 <tr>
                   <th class="num">#</th>
                   <th>Player</th>
                   <th class="num">MMS</th>
                   <th class="num">SOSM</th>
                   <th class="num">SOSOSM</th>
                   <th class="num">DC</th>
                   <th class="num">NBW</th>
                   ${withCategories ? '<th class="num">Cat</th>' : ''}
                   <th class="num">Rating</th>
                 </tr>
               </thead>
               <tbody>
                 ${sorted
                   .map(
                     (row) => `
                   <tr>
                     <td class="num">${row.place}</td>
                     <td>
                       <span class="player-name">${escapeHtml(row.player.name)} ${escapeHtml(row.player.firstName)}</span>
                       <span class="player-meta">${escapeHtml(row.player.rank)}${row.player.club ? ` · ${escapeHtml(row.player.club)}` : ''}</span>
                     </td>
                     <td class="num strong">${formatHalf(row.mmsX2)}</td>
                     <td class="num">${formatHalf(row.sosmX2)}</td>
                     <td class="num">${formatHalf(row.sossmX2)}</td>
                     <td class="num">${row.dc}</td>
                     <td class="num">${formatHalf(row.nbwX2)}</td>
                     ${withCategories ? `<td class="num faint">${categoryOf(row.player, model.params) + 1}</td>` : ''}
                     <td class="num faint">${escapeHtml(row.player.rating)}</td>
                   </tr>`,
                   )
                   .join('')}
               </tbody>
             </table>
           </div>
           <p class="muted small">MMS = McMahon score, SOSM = sum of opponents' McMahon scores, SOSOSM = sum of opponents' SOSM, DC = direct confrontation, NBW = wins.</p>`
    }
  `;
}
