import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';

export function renderRecoveryDialog(dialog) {
  const when = dialog.savedAt ? new Date(dialog.savedAt).toLocaleString() : '—';
  return `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="recovery-title" data-modal>
        <header class="modal-head">
          <h2 id="recovery-title">${t('recovery.title')}</h2>
          <button class="btn btn-ghost" type="button" data-action="close-dialog" aria-label="Close">✕</button>
        </header>
        <p class="modal-body">${t('recovery.body')}</p>
        <dl class="kv">
          <dt>Tournament</dt><dd>${escapeHtml(dialog.name || '—')}</dd>
          <dt>Saved</dt><dd>${escapeHtml(when)}</dd>
          <dt>File</dt><dd>${escapeHtml(dialog.filePath || 'never saved')}</dd>
        </dl>
        <footer class="modal-foot">
          <span class="faint tiny">Autosave</span>
          <div class="modal-actions">
            <button class="btn btn-ghost" type="button" data-action="discard-recovery">${t('recovery.discard')}</button>
            <button class="btn btn-primary" type="button" data-action="recover-session">${t('recovery.recover')}</button>
          </div>
        </footer>
      </div>
    </div>
  `;
}
