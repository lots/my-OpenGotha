import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';
import { searchRecords, existingIndex } from '../core/playerdb.js';

export function renderImportDialog(model, dialog) {
  const existing = existingIndex(model);
  const filtered = searchRecords(dialog.records, dialog.query, { limit: 80 });
  const selectedCount = dialog.selected.size;

  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="import-title" data-modal>
        <header class="modal-head">
          <h2 id="import-title">${t('title.import')}</h2>
          <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
        </header>
        <p class="modal-body">
          <strong>${escapeHtml(dialog.format)}</strong> list · ${dialog.records.length} players · source
          <code>${escapeHtml(dialog.source)}</code>
        </p>
        ${dialog.warnings?.length ? `<p class="muted small">${dialog.warnings.length} warning(s) while parsing.</p>` : ''}
        <div class="import-toolbar">
          <input id="import-search" class="search" type="search" placeholder="Search name, club, country, PIN…" value="${escapeHtml(dialog.query)}" />
          <button class="btn btn-small" type="button" data-action="select-all-import">Select shown</button>
          <button class="btn btn-small btn-ghost" type="button" data-action="clear-import-selection">Clear</button>
          <span class="faint tiny">${selectedCount} selected</span>
        </div>
        <div class="import-list">
          ${
            filtered.length === 0
              ? '<p class="muted" style="padding:14px">No match.</p>'
              : `<table class="table import-table">
                  <thead><tr><th></th><th>Name</th><th>Rank</th><th>Club</th><th>Country</th><th>Federation id</th><th></th></tr></thead>
                  <tbody>
                    ${filtered
                      .map((record) => {
                        const duplicate = existing.has(record);
                        const checked = dialog.selected.has(record._index);
                        return `
                        <tr class="${duplicate ? 'is-existing' : ''}">
                          <td><input type="checkbox" data-import-index="${record._index}" ${checked ? 'checked' : ''} /></td>
                          <td>${escapeHtml(record.name)} ${escapeHtml(record.firstName)}</td>
                          <td class="mono">${escapeHtml(record.rank)}</td>
                          <td>${escapeHtml(record.club) || '<span class="faint">—</span>'}</td>
                          <td>${escapeHtml(record.country)}</td>
                          <td class="mono faint">${escapeHtml(record.egfPin || record.ffgLicence || record.agaId || '')}</td>
                          <td>${duplicate ? '<span class="badge warn">registered</span>' : ''}</td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>`
          }
        </div>
        <footer class="modal-foot">
          <span class="faint tiny">${filtered.length} shown · duplicates are skipped on import</span>
          <div class="modal-actions">
            <button class="btn" type="button" data-action="close-dialog">Cancel</button>
            <button class="btn btn-primary" type="button" data-action="confirm-import" ${selectedCount ? '' : 'disabled'}>
              Add ${selectedCount} player${selectedCount === 1 ? '' : 's'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  `;
}
