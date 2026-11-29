import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';
import { roundCount } from '../core/model.js';
import { renderRoundSelect } from './pairings.js';

export function renderPublish(model, { round }) {
  const total = roundCount(model);
  return `
    <div class="view-head">
      <div>
        <h2>${t('title.publish')}</h2>
        <p>Offline HTML results, spreadsheet export, federation files and printable sheets for round ${round}.</p>
      </div>
      <div class="toolbar">${renderRoundSelect(total, round)}</div>
    </div>

    <div class="card">
      <h3>Web publication</h3>
      <p class="muted">One self-contained HTML file: standings plus every round played. No server, no external assets.</p>
      <div class="export-actions">
        <button class="btn btn-primary" type="button" data-action="export-html">Export HTML</button>
        <button class="btn" type="button" data-action="export-csv">Export CSV</button>
      </div>
    </div>

    <div class="card">
      <h3>Federation files</h3>
      <p class="muted">Rating-submission formats used by the FFG and the AGA. Best effort: verify with the federation before sending.</p>
      <div class="export-actions">
        <button class="btn" type="button" data-action="export-tou">FFG .tou</button>
        <button class="btn" type="button" data-action="export-h9">AGA .h9</button>
      </div>
    </div>

    <div class="card">
      <h3>Print</h3>
      <p class="muted">A4 sheets: standings in portrait, boards in landscape.</p>
      <div class="export-actions">
        <button class="btn" type="button" data-action="print-standings">Standings sheet</button>
        <button class="btn" type="button" data-action="print-pairings">Pairing sheet</button>
        <button class="btn" type="button" data-action="print-results">Result sheet</button>
      </div>
    </div>

    <div class="card">
      <h3>Projector</h3>
      <p class="muted">A second window for the tournament hall: large standings and pairings, refreshed as you work.</p>
      <div class="export-actions">
        <button class="btn" type="button" data-action="open-projector">Open projector window</button>
        <button class="btn btn-ghost" type="button" data-action="close-projector">Close projector</button>
      </div>
    </div>

    <div class="card">
      <h3>Current file</h3>
      <dl class="kv">
        <dt>Tournament</dt><dd>${escapeHtml(model.params.general.name)}</dd>
        <dt>System</dt><dd>${model.system === 'SWISS' ? 'Swiss' : 'MacMahon'}</dd>
        <dt>Rounds</dt><dd>${total}</dd>
        <dt>Players</dt><dd>${model.players.length}</dd>
      </dl>
    </div>
  `;
}
