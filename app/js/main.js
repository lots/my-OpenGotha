import {
  createTournament,
  addPlayer,
  updatePlayer,
  removePlayer,
  findPlayer,
  setParam,
  setGameResult,
  roundCount,
  nowStamp,
  makePlayer,
  ensureCategories,
  newTournamentId,
} from './core/model.js';
import { parseTournament, serializeTournament } from './core/xml.js';
import { isValidRank, isValidRating } from './core/ranks.js';
import { pairRound, nextRound } from './core/pairing.js';
import { parsePlayerDatabase, searchRecords, existingIndex } from './core/playerdb.js';
import { createHistory, pushHistory, undoHistory, redoHistory, resetHistory } from './core/history.js';
import { t, applyI18n, setLanguage, getLanguage, LANGUAGES } from './ui/i18n.js';
import { THEMES, getTheme, setTheme, cycleTheme, initTheme } from './ui/theme.js';
import { exportHtml, exportCsv, exportTou, exportH9, exportPrintHtml, buildProjectorState } from './core/export.js';
import { escapeHtml } from './ui/dom.js';
import { renderSetup, renderValidation } from './views/setup.js';
import { renderPlayers, renderPlayerForm, renderDeleteDialog } from './views/players.js';
import { renderPairings } from './views/pairings.js';
import { renderResults } from './views/results.js';
import { renderStandings } from './views/standings.js';
import { renderPublish } from './views/publish.js';
import { renderImportDialog } from './views/importdb.js';
import { renderRecoveryDialog } from './views/recovery.js';
import { renderTournamentAccess } from './views/tournament.js';
import { has, defaultSession } from './core/acl.js';
import { renderAdmin } from './views/admin.js';
import {
  renderLoginDialog,
  renderAccountDialog,
  renderChangePasswordDialog,
  renderNewUserDialog,
  renderResetPasswordDialog,
  renderJoinRequestDialog,
} from './views/auth.js';

const state = {
  model: null,
  filePath: null,
  dirty: false,
  view: 'setup',
  round: 1,
  query: '',
  dialog: null,
  info: null,
  history: createHistory(),
  auditLines: [],
  session: defaultSession(),
  sessionLoaded: false,
  acl: null,
  aclUsers: [],
  joinRequests: [],
  tournamentAccess: null,
  directory: [],
};

const $ = (selector) => document.querySelector(selector);

const viewMeta = {
  setup: 'Tournament identity, schedule, board rules and McMahon parameters.',
  players: 'Registration, ranks and federation identifiers.',
  pairings: 'MacMahon and Swiss pairing with weighted constraints (P2).',
  results: 'Keyboard-first results entry and corrections (P2).',
  standings: 'MMS, SOS, SOSOS, direct confrontation (P2).',
  publish: 'Printable sheets and offline HTML results (P4).',
  tournament: 'Staff, player entries and teams for this tournament.',
  admin: 'Users, roles and the capability matrix.',
  settings: 'Runtime and storage information for this USB copy.',
};

/* -------------------------------------------------------------------- access */

function can(capability) {
  return has(state.session, capability);
}

function accessRights() {
  return state.tournamentAccess?.rights || {};
}

function canEditResultsNow() {
  return can('edit_results') && Boolean(accessRights().canEditResults);
}

function canSaveNow() {
  return can('save_tournament') || (can('edit_results') && Boolean(accessRights().isStaffJudge));
}

function canPairNow() {
  return can('run_pairing') && (Boolean(accessRights().canPair) || !state.model);
}

function canPublishNow() {
  return can('publish') && (Boolean(accessRights().canPublish) || !state.model);
}

function viewAllowed(view) {
  switch (view) {
    case 'setup':
      return can('edit_settings');
    case 'players':
      return can('view_players');
    case 'pairings':
      return can('view_pairings');
    case 'results':
      return can('view_results');
    case 'standings':
      return can('view_standings');
    case 'publish':
      return canPublishNow();
    case 'tournament':
      return (
        state.session.authenticated &&
        (can('manage_tournament_access') ||
          can('manage_teams') ||
          can('manage_own_team') ||
          can('request_entry'))
      );
    case 'admin':
      return can('manage_users') || can('manage_roles');
    case 'settings':
      return Boolean(state.session.authenticated) || can('manage_users');
    default:
      return false;
  }
}

const VIEW_ORDER = [
  'players',
  'results',
  'standings',
  'tournament',
  'setup',
  'pairings',
  'publish',
  'admin',
  'settings',
];

function firstAllowedView() {
  return VIEW_ORDER.find(viewAllowed) || 'settings';
}

function applyAccess() {
  document.querySelectorAll('.nav-item').forEach((element) => {
    if (!element.dataset.view) return;
    element.hidden = !viewAllowed(element.dataset.view);
  });

  const chip = $('#user-chip');
  if (chip) {
    chip.textContent = state.session.authenticated ? state.session.displayName : 'Fan';
    chip.classList.toggle('is-signed-in', state.session.authenticated);
    chip.title = state.session.authenticated
      ? `${state.session.roleName} — account`
      : 'Fan (read-only) — click to sign in';
  }

  const newButton = $('#btn-new');
  if (newButton) newButton.hidden = !(can('save_tournament') && can('edit_settings'));

  const editor =
    can('edit_players') ||
    can('edit_settings') ||
    can('run_pairing') ||
    can('edit_results') ||
    can('save_tournament');
  for (const id of ['#btn-undo', '#btn-redo']) {
    const button = $(id);
    if (button) button.hidden = !editor;
  }

  if (state.sessionLoaded && !viewAllowed(state.view)) {
    state.view = firstAllowedView();
    updateNav();
  }
}

async function loadSession() {
  try {
    const session = await window.og?.authSession?.();
    state.session = session || defaultSession();
  } catch {
    state.session = defaultSession();
  }
  state.sessionLoaded = true;
  applyAccess();
  await refreshTournamentAccess({ renderNow: false });
  render();
  applyI18n();
  checkRecovery();
}

async function refreshTournamentAccess({ renderNow = true } = {}) {
  if (!state.model) {
    state.tournamentAccess = null;
    state.directory = [];
    return;
  }
  const id = state.model.meta.ogTournamentId;
  if (!id) {
    state.tournamentAccess = null;
    return;
  }
  try {
    const access = await window.og?.tournamentAccess?.({
      id,
      name: state.model.params.general.name,
    });
    state.tournamentAccess = access || null;
    state.directory = access?.registered && state.session.authenticated
      ? (await window.og?.directoryList?.()) || []
      : [];
  } catch {
    state.tournamentAccess = null;
  }
  applyAccess();
  if (renderNow) render();
}

async function loadJoinRequests() {
  if (!can('manage_users')) {
    state.joinRequests = [];
    return;
  }
  try {
    state.joinRequests = (await window.og?.joinList?.('pending')) || [];
  } catch {
    state.joinRequests = [];
  }
  if (state.view === 'admin') render();
}

/* ---------------------------------------------------------------- utilities */

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('is-visible');
  window.clearTimeout(toast._timer);
  toast._timer = window.setTimeout(() => el.classList.remove('is-visible'), 2600);
}

function setStatus(message) {
  $('#status-text').textContent = message;
}

let autosaveTimer = null;

function audit(action, details = '') {
  try {
    window.og?.audit?.({ action, details: String(details) });
  } catch {
    /* auditing is best effort */
  }
}

function snapshot(label, options) {
  if (state.model) pushHistory(state.history, state.model, label, options);
}

function scheduleAutosave() {
  if (!state.model) return;
  if (autosaveTimer) window.clearTimeout(autosaveTimer);
  autosaveTimer = window.setTimeout(() => {
    autosaveTimer = null;
    if (!state.model || !state.dirty) return;
    window.og
      ?.autosave?.({
        content: serializeTournament(state.model),
        filePath: state.filePath,
        name: state.model.params.general.name,
      })
      ?.catch?.(() => {});
  }, 1200);
}

function cancelAutosave() {
  if (autosaveTimer) {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
}

function updateHistoryButtons() {
  const undoButton = $('#btn-undo');
  const redoButton = $('#btn-redo');
  if (undoButton) undoButton.disabled = state.history.past.length === 0;
  if (redoButton) redoButton.disabled = state.history.future.length === 0;
}

function undo() {
  if (!state.model) return;
  if (!can('edit_players') && !can('edit_settings') && !can('run_pairing') && !can('edit_results')) {
    toast('Not permitted: undo is restricted.');
    return;
  }
  const entry = undoHistory(state.history, state.model);
  if (!entry) {
    toast('Nothing to undo');
    return;
  }
  state.model = entry.model;
  state.dirty = true;
  render();
  toast(`Undo: ${entry.label}`);
  audit('undo', entry.label);
  scheduleAutosave();
}

function redo() {
  if (!state.model) return;
  if (!can('edit_players') && !can('edit_settings') && !can('run_pairing') && !can('edit_results')) {
    toast('Not permitted: redo is restricted.');
    return;
  }
  const entry = redoHistory(state.history, state.model);
  if (!entry) {
    toast('Nothing to redo');
    return;
  }
  state.model = entry.model;
  state.dirty = true;
  render();
  toast(`Redo: ${entry.label}`);
  audit('redo', entry.label);
  scheduleAutosave();
}

function markDirty() {
  state.dirty = true;
  updateChrome();
  refreshValidation();
  scheduleAutosave();
}

function tournamentName() {
  return state.model?.params?.general?.name?.trim() || 'Untitled tournament';
}

function baseName(filePath) {
  if (!filePath) return 'not saved';
  return filePath.split(/[\\/]/).pop();
}

function updateChrome() {
  $('#tournament-name').textContent = state.model ? tournamentName() : 'No tournament open';
  document.title = state.model ? `${tournamentName()} — my-OpenGotha` : 'my-OpenGotha';

  if (!state.model) {
    setStatus('Ready');
    $('#status-right').textContent = '';
    return;
  }

  const players = state.model.players.length;
  const rounds = roundCount(state.model);
  setStatus(
    `${players} player${players === 1 ? '' : 's'} · ${rounds} round${rounds === 1 ? '' : 's'}` +
      (state.dirty ? ' · unsaved changes' : ''),
  );
  $('#status-right').textContent = baseName(state.filePath);
  updateHistoryButtons();
}

function refreshValidation() {
  const panel = $('#validation-panel');
  if (!panel || !state.model) return;
  panel.outerHTML = renderValidation(state.model);
}

/* -------------------------------------------------------------------- views */

function render() {
  const content = $('#content');
  if (!state.model) {
    if (state.view === 'admin') content.innerHTML = renderAdmin(state);
    else if (state.view === 'settings') content.innerHTML = renderSettings();
    else content.innerHTML = renderWelcome();
    updateChrome();
    applyI18n();
    broadcastProjector();
    return;
  }

  switch (state.view) {
    case 'setup':
      content.innerHTML = renderSetup(state.model);
      if (!can('edit_settings')) {
        content.querySelectorAll('input, select').forEach((element) => {
          element.disabled = true;
        });
      }
      break;
    case 'players':
      content.innerHTML = renderPlayers(state.model, {
        query: state.query,
        canEdit: can('edit_players'),
        canSeePrivate: can('view_player_private'),
        canImport: can('import_players'),
      });
      break;
    case 'pairings':
      content.innerHTML = renderPairings(state.model, { round: state.round, canPair: canPairNow() });
      break;
    case 'results':
      content.innerHTML = renderResults(state.model, { round: state.round, readOnly: !canEditResultsNow() });
      break;
    case 'standings':
      content.innerHTML = renderStandings(state.model, { round: state.round });
      break;
    case 'publish':
      content.innerHTML = renderPublish(state.model, { round: state.round });
      break;
    case 'tournament':
      content.innerHTML = renderTournamentAccess(state);
      break;
    case 'admin':
      content.innerHTML = renderAdmin(state);
      break;
    case 'settings':
      content.innerHTML = renderSettings();
      break;
    default:
      content.innerHTML = renderPlaceholder(state.view);
      break;
  }
  updateChrome();
  applyI18n();
  broadcastProjector();
}

function renderWelcome() {
  return `
    <div class="empty">
      <div class="glyph" aria-hidden="true">碁</div>
      <h2>Start or open a tournament</h2>
      <p>
        OpenGotha reads the original XML tournament format (DTD dataVersion&nbsp;200/201), so your
        existing files keep working. Everything is stored on this USB stick — nothing is installed
        on the host machine.
      </p>
      <div class="empty-actions">
        <button class="btn btn-primary" type="button" data-action="new-tournament">New tournament</button>
        <button class="btn" type="button" data-action="open-tournament">Open tournament file…</button>
      </div>
    </div>
  `;
}

function renderPlaceholder(view) {
  return `
    <div class="view-head">
      <div>
        <h2>${escapeHtml(capitalise(view))}</h2>
        <p>${escapeHtml(viewMeta[view] || '')}</p>
      </div>
    </div>
    <div class="card">
      <h3>Scheduled</h3>
      <p class="muted">This section arrives in a later phase. Setup and Players are live now.</p>
    </div>
  `;
}

function capitalise(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function renderSettings() {
  const i = state.info;
  if (!i) return '<p class="muted">Loading…</p>';
  const auditItems = state.auditLines
    .map((line) => {
      try {
        const entry = JSON.parse(line);
        const when = new Date(entry.at).toLocaleTimeString();
        return `<li><code>${escapeHtml(when)}</code> ${escapeHtml(entry.action)}${
          entry.details ? ` — ${escapeHtml(entry.details)}` : ''
        }</li>`;
      } catch {
        return '';
      }
    })
    .filter(Boolean)
    .join('');

  return `
    <div class="view-head">
      <div>
        <h2>${t('title.settings')}</h2>
        <p>Runtime and storage information for this USB copy.</p>
      </div>
    </div>
    <div class="card">
      <h3>Account</h3>
      <dl class="kv">
        <dt>User</dt><dd>${escapeHtml(state.session.username)}</dd>
        <dt>Role</dt><dd>${escapeHtml(state.session.roleName)}</dd>
        <dt>Password</dt><dd>${state.session.mustChangePassword ? 'initial (change it)' : 'custom'}</dd>
      </dl>
      <div class="export-actions">
        <button class="btn" type="button" data-action="open-change-password">Change password</button>
        <button class="btn btn-danger" type="button" data-action="sign-out">Sign out</button>
      </div>
    </div>
    <div class="card">
      <h3>Appearance</h3>
      <div class="theme-choices" role="radiogroup" aria-label="${t('theme.label')}">
        ${THEMES.map(
          (name) => `
          <button class="theme-choice${getTheme() === name ? ' is-active' : ''}" type="button"
                  role="radio" aria-checked="${getTheme() === name}"
                  data-action="set-theme" data-theme="${name}">
            <span class="theme-swatch" data-swatch="${name}" aria-hidden="true"></span>
            ${t(`theme.${name}`)}
          </button>`,
        ).join('')}
      </div>
      <p class="muted small" style="margin-top:10px">Dark, Medium and Light. The sidebar button also cycles through them.</p>
    </div>
    <div class="card">
      <h3>Interface</h3>
      <label class="field" style="max-width:260px">
        <span>${t('language.label')}</span>
        <select data-language>
          ${LANGUAGES.map(
            (language) =>
              `<option value="${language.code}"${language.code === getLanguage() ? ' selected' : ''}>${language.label}</option>`,
          ).join('')}
        </select>
      </label>
      <p class="muted small" style="margin-top:10px">Navigation and main actions are translated; detailed help stays in English for now.</p>
    </div>
    <div class="card">
      <h3>Audit log</h3>
      ${
        auditItems
          ? `<ul class="plain-list">${auditItems}</ul>`
          : '<p class="muted">No entries yet. Actions are appended to <code>data/logs/audit.log</code>.</p>'
      }
    </div>
    <div class="card">
      <h3>Portable storage</h3>
      <dl class="kv">
        <dt>Mode</dt><dd>${escapeHtml(i.mode)}</dd>
        <dt>Root</dt><dd>${escapeHtml(i.portableRoot)}</dd>
        <dt>Data folder</dt><dd>${escapeHtml(i.dataDir)}</dd>
        <dt>Writable</dt><dd>${i.writable ? 'yes' : 'NO — read-only medium'}</dd>
      </dl>
      <div class="empty-actions" style="justify-content:flex-start;margin-top:14px">
        <button class="btn" type="button" data-action="open-data-folder">Open data folder</button>
        <button class="btn btn-ghost" type="button" data-action="quit">Quit</button>
      </div>
    </div>
    <div class="card">
      <h3>Runtime</h3>
      <dl class="kv">
        <dt>Version</dt><dd>${escapeHtml(i.appVersion)}</dd>
        <dt>Electron</dt><dd>${escapeHtml(i.electron)}</dd>
        <dt>Chromium</dt><dd>${escapeHtml(i.chrome)}</dd>
        <dt>Node</dt><dd>${escapeHtml(i.node)}</dd>
        <dt>Platform</dt><dd>${escapeHtml(i.platform)} / ${escapeHtml(i.arch)}</dd>
      </dl>
    </div>
  `;
}

async function loadAudit() {
  const lines = await window.og?.auditTail?.(20);
  state.auditLines = Array.isArray(lines) ? lines : [];
  if (state.view === 'settings') render();
}

/* ------------------------------------------------------------------- actions */

async function newTournament() {
  if (!can('save_tournament') || !can('edit_settings')) {
    toast('Not permitted: creating tournaments is restricted.');
    return;
  }
  if (state.dirty && !window.confirm('Discard unsaved changes and start a new tournament?')) return;
  state.model = createTournament();
  state.filePath = null;
  state.dirty = false;
  state.dialog = null;
  state.query = '';
  state.round = 1;
  resetHistory(state.history);
  cancelAutosave();
  window.og?.clearAutosave?.();
  audit('new', 'tournament');
  setView('setup');
  render();
  void refreshTournamentAccess();
  toast('New tournament started');
}

async function openTournament() {
  if (state.dirty && !window.confirm('Discard unsaved changes and open another tournament?')) return;
  const result = await window.og?.openTournament?.();
  if (result) loadTournament(result);
}

function loadTournament(result) {
  try {
    const model = parseTournament(result.content);
    if (!model.meta.ogTournamentId) model.meta.ogTournamentId = newTournamentId();
    state.model = model;
    state.filePath = result.filePath || null;
    state.dirty = false;
    state.dialog = null;
    state.query = '';
    state.round = nextRound(model);
    if (result.round && Number.isFinite(Number(result.round))) {
      state.round = Math.min(Math.max(1, Number(result.round)), roundCount(model));
    }
    if (result.view && viewMeta[result.view]) state.view = result.view;
    updateNav();
    applyAccess();
    render();
    resetHistory(state.history);
    cancelAutosave();
    window.og?.clearAutosave?.();
    audit('open', result.filePath || 'untitled');
    void refreshTournamentAccess();
    if (state.view === 'settings') loadAudit();
    const diagnostic = model.diagnostics.length ? ` (${model.diagnostics.length} diagnostics)` : '';
    toast(`Opened ${model.params.general.name || 'tournament'}${diagnostic}`);
  } catch (error) {
    toast(`Cannot read file: ${error.message}`);
    setStatus('Import failed');
  }
}

async function save({ forceDialog = false } = {}) {
  if (!state.model) return;
  if (!canSaveNow()) {
    toast('Not permitted: saving is restricted.');
    return;
  }
  state.model.meta.saveDT = nowStamp();
  const xml = serializeTournament(state.model);
  const suggestion = `${(state.model.params.general.shortName || state.model.params.general.name || 'tournament')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'tournament'}.xml`;

  try {
    if (window.og?.saveTournament) {
      const result = await window.og.saveTournament({
        filePath: state.filePath,
        content: xml,
        forceDialog,
        suggestedName: suggestion,
        firstSave: !state.filePath,
        tournamentId: state.model.meta.ogTournamentId,
        tournamentName: state.model.params.general.name,
      });
      if (!result) return;
      state.filePath = result.filePath;
    } else {
      const blob = new Blob([xml], { type: 'application/xml' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = suggestion;
      link.click();
      URL.revokeObjectURL(link.href);
    }
    state.dirty = false;
    updateChrome();
    cancelAutosave();
    window.og?.clearAutosave?.();
    audit('save', state.filePath || 'exported');
    void refreshTournamentAccess();
    toast('Saved');
  } catch (error) {
    toast(`Save failed: ${error.message}`);
  }
}

/* ---------------------------------------------------------------- dialog flow */

function openPlayerDialog(mode, key = null) {
  if (!can('edit_players')) {
    toast('Not permitted: player editing is restricted.');
    return;
  }
  if (!state.dialog) state.preDialogFocus = document.activeElement;
  const existing = key ? findPlayer(state.model, key) : null;
  state.dialog = {
    type: 'player',
    mode,
    key,
    errors: [],
    draft: existing ? { ...existing } : makePlayer({ rank: '10K', rating: '0' }),
  };
  renderDialog();
}

function openDeleteDialog(key) {
  if (!state.dialog) state.preDialogFocus = document.activeElement;
  state.dialog = { type: 'delete', key };
  renderDialog();
}

async function openImportDatabase() {
  if (!can('import_players')) {
    toast('Not permitted: player import is restricted.');
    return;
  }
  try {
    if (!state.dialog) state.preDialogFocus = document.activeElement;
    const result = await window.og?.importDatabase?.();
    if (result) loadDatabaseFile(result);
  } catch (error) {
    toast(`Import failed: ${error.message}`);
  }
}

function loadDatabaseFile(result) {
  if (!can('import_players')) {
    toast('Not permitted: player import is restricted.');
    return;
  }
  try {
    const parsed = parsePlayerDatabase(result.content, { fileName: result.filePath });
    parsed.records.forEach((record, index) => {
      record._index = index;
    });
    state.dialog = {
      type: 'import',
      source: result.filePath.split(/[\\/]/).pop(),
      format: parsed.format,
      records: parsed.records,
      query: '',
      selected: new Set(),
      warnings: parsed.warnings,
    };
    renderDialog();
  } catch (error) {
    toast(`Import failed: ${error.message}`);
  }
}

function selectAllImport() {
  const dialog = state.dialog;
  if (!dialog) return;
  for (const record of searchRecords(dialog.records, dialog.query, { limit: 80 })) {
    dialog.selected.add(record._index);
  }
  renderDialog();
}

function updateImportFooter() {
  const dialog = state.dialog;
  if (!dialog || dialog.type !== 'import') return;
  const count = dialog.selected.size;
  const label = document.querySelector('#modal-root .import-toolbar .tiny');
  if (label) label.textContent = `${count} selected`;
  const button = document.querySelector('#modal-root [data-action="confirm-import"]');
  if (button) {
    button.disabled = count === 0;
    button.textContent = `Add ${count} player${count === 1 ? '' : 's'}`;
  }
}

function confirmImport() {
  const dialog = state.dialog;
  if (!dialog || dialog.type !== 'import') return;
  const existing = existingIndex(state.model);
  let added = 0;
  let skipped = 0;

  snapshot('Import players');
  for (const record of dialog.records) {
    if (!dialog.selected.has(record._index)) continue;
    if (existing.has(record)) {
      skipped += 1;
      continue;
    }
    addPlayer(state.model, {
      name: record.name,
      firstName: record.firstName,
      rank: record.rank,
      rating: record.rating,
      ratingOrigin: record.ratingOrigin,
      country: record.country,
      club: record.club,
      egfPin: record.egfPin,
      ffgLicence: record.ffgLicence,
      agaId: record.agaId,
    });
    added += 1;
  }

  closeDialog();
  markDirty();
  render();
  audit('import', `${added} players from ${dialog.format}`);
  toast(
    `${added} player${added === 1 ? '' : 's'} imported${skipped ? `, ${skipped} already registered` : ''}`,
  );
}

function checkRecovery() {
  window.og
    ?.checkRecovery?.()
    ?.then((result) => {
      if (!result?.available) return;
      state.dialog = { type: 'recovery', ...result };
      renderDialog();
    })
    ?.catch?.(() => {});
}

function recoverSession() {
  const dialog = state.dialog;
  if (!dialog || dialog.type !== 'recovery') return;
  try {
    const model = parseTournament(dialog.content);
    state.model = model;
    state.filePath = dialog.filePath || null;
    state.dirty = true;
    resetHistory(state.history);
    state.round = nextRound(model);
    closeDialog();
    render();
    audit('recover', model.params.general.name);
    toast('Recovered unsaved tournament');
    scheduleAutosave();
  } catch (error) {
    toast(`Recovery failed: ${error.message}`);
  }
}

function discardRecovery() {
  window.og?.discardRecovery?.();
  closeDialog();
  toast('Recovery discarded');
}

function closeDialog() {
  state.dialog = null;
  renderDialog();
  const previous = state.preDialogFocus;
  state.preDialogFocus = null;
  previous?.focus?.();
}

function trapFocus(container) {
  container.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = [...container.querySelectorAll('button, input, select, textarea, a[href]')].filter(
      (element) => !element.disabled && element.offsetParent !== null,
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

function renderDialog() {
  const root = $('#modal-root');
  if (!root) return;
  if (!state.dialog) {
    root.innerHTML = '';
    return;
  }
  if (!state.preDialogFocus) state.preDialogFocus = document.activeElement;
  if (state.dialog.type === 'player') {
    root.innerHTML = renderPlayerForm(state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
    root.querySelector('input[name="name"]')?.focus();
  } else if (state.dialog.type === 'delete') {
    root.innerHTML = renderDeleteDialog(state.model, state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
  } else if (state.dialog.type === 'import') {
    root.innerHTML = renderImportDialog(state.model, state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
    root.querySelector('#import-search')?.focus();
  } else if (state.dialog.type === 'recovery') {
    root.innerHTML = renderRecoveryDialog(state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
  } else if (state.dialog.type === 'login') {
    root.innerHTML = renderLoginDialog(state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
    root.querySelector('input[name="username"]')?.focus();
  } else if (state.dialog.type === 'account') {
    root.innerHTML = renderAccountDialog(state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
  } else if (state.dialog.type === 'change-password') {
    root.innerHTML = renderChangePasswordDialog(state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
    root.querySelector('input[name="currentPassword"]')?.focus();
  } else if (state.dialog.type === 'new-user') {
    root.innerHTML = renderNewUserDialog(state.dialog, state.acl?.roles || []);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
    root.querySelector('input[name="username"]')?.focus();
  } else if (state.dialog.type === 'reset-password') {
    root.innerHTML = renderResetPasswordDialog(state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
    root.querySelector('input[name="password"]')?.focus();
  } else if (state.dialog.type === 'join-request') {
    root.innerHTML = renderJoinRequestDialog(state.dialog);
    root.querySelector('[data-backdrop]')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeDialog();
    });
    root.querySelector('input[name="username"]')?.focus();
  }
  if (!root.dataset.trapped) {
    trapFocus(root);
    root.dataset.trapped = '1';
  }
}

function submitPlayerForm(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  const dialog = state.dialog;
  dialog.draft = { ...dialog.draft, ...data };

  const errors = [];
  if (!String(data.name || '').trim()) errors.push('Family name is required.');
  if (!String(data.firstName || '').trim()) errors.push('Given name is required.');
  if (!isValidRank(data.rank)) errors.push(`Rank "${data.rank}" is not valid (examples: 4K, 1D).`);
  if (!isValidRating(data.rating)) errors.push('Rating must be an integer.');

  if (errors.length) {
    dialog.errors = errors;
    renderDialog();
    return;
  }

  if (dialog.mode === 'add') {
    snapshot('Add player');
    addPlayer(state.model, data);
    audit('player.add', `${data.firstName} ${data.name}`);
    toast(`${data.firstName} ${data.name} added`);
  } else {
    snapshot('Edit player');
    updatePlayer(state.model, dialog.key, data);
    audit('player.edit', `${data.firstName} ${data.name}`);
    toast('Player updated');
  }
  closeDialog();
  markDirty();
  render();
}

function confirmDelete() {
  if (!can('edit_players')) {
    toast('Not permitted: player editing is restricted.');
    return;
  }
  const dialog = state.dialog;
  if (!dialog) return;
  const player = findPlayer(state.model, dialog.key);
  snapshot('Delete player');
  const { removedGames } = removePlayer(state.model, dialog.key);
  audit('player.delete', player ? `${player.firstName} ${player.name}` : dialog.key);
  closeDialog();
  markDirty();
  render();
  toast(`Removed ${player ? `${player.firstName} ${player.name}` : 'player'}${removedGames ? ` and ${removedGames} game(s)` : ''}`);
}

/* -------------------------------------------------------------------- events */

function updateNav() {
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('is-active', el.dataset.view === state.view);
  });
}

function setView(view) {
  if (!viewMeta[view] || !viewAllowed(view)) return;
  state.view = view;
  updateNav();
  state.dialog = null;
  renderDialog();
  render();
  if (view === 'settings') loadAudit();
  if (view === 'admin') loadAclData();
  if (view === 'tournament') refreshTournamentAccess();
}

function runPairing(round, force) {
  if (!canPairNow()) {
    toast('Not permitted: pairing is restricted to the tournament organiser.');
    return;
  }
  if (force && !window.confirm(`Round ${round} is already paired. Replace its pairings and results?`)) return;
  try {
    snapshot(`Pair round ${round}`);
    const result = pairRound(state.model, round, { force });
    audit('pair', `round ${round}${force ? ' (re-pair)' : ''}`);
    markDirty();
    render();
    const bye = result.bye ? ` · bye ${result.bye.firstName} ${result.bye.name}` : '';
    const repeat = result.warnings.length ? ` · ${result.warnings.length} repeat warning(s)` : '';
    toast(`Round ${round} paired${bye}${repeat}`);
  } catch (error) {
    toast(`Pairing failed: ${error.message}`);
  }
}

function broadcastProjector() {
  if (!state.model) return;
  try {
    const payload = buildProjectorState(state.model, {
      round: state.round,
      view: state.view === 'pairings' ? 'pairings' : 'standings',
    });
    window.og?.sendProjectorState?.(payload);
  } catch {
    /* projector is optional */
  }
}

function exportSlug() {
  const general = state.model.params.general;
  return (
    (general.shortName || general.name || 'tournament')
      .replace(/[^\w.-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'tournament'
  );
}

async function exportTournament(kind) {
  if (!state.model) return;
  if (!canPublishNow()) {
    toast('Not permitted: publishing is restricted to the tournament organiser.');
    return;
  }
  const round = state.round;
  const slug = exportSlug();
  let content;
  let suggestedName;
  switch (kind) {
    case 'html':
      content = exportHtml(state.model, { round });
      suggestedName = `${slug}-results.html`;
      break;
    case 'csv':
      content = exportCsv(state.model, { round });
      suggestedName = `${slug}-standings.csv`;
      break;
    case 'tou':
      content = exportTou(state.model);
      suggestedName = `${slug}.tou`;
      break;
    case 'h9':
      content = exportH9(state.model);
      suggestedName = `${slug}.h9`;
      break;
    default:
      return;
  }
  try {
    const result = await window.og?.saveExport?.({ kind, content, suggestedName });
    if (result?.filePath) {
      toast(`Exported ${result.filePath.split(/[\\/]/).pop()}`);
    } else {
      toast('Export cancelled');
    }
  } catch (error) {
    toast(`Export failed: ${error.message}`);
  }
}

async function printSheet(view) {
  if (!state.model) return;
  if (!canPublishNow()) {
    toast('Not permitted: printing is restricted to the tournament organiser.');
    return;
  }
  const html = exportPrintHtml(state.model, { view, round: state.round });
  try {
    const result = await window.og?.printHtml?.({ html });
    if (result?.success) toast('Sent to printer');
    else if (result?.reason) toast(`Print: ${result.reason}`);
  } catch (error) {
    toast(`Print failed: ${error.message}`);
  }
}

async function openProjector() {
  if (!can('view_standings')) {
    toast('Not permitted: projector access is restricted.');
    return;
  }
  const result = await window.og?.openProjector?.();
  if (result?.ok) {
    broadcastProjector();
    toast('Projector opened');
  }
}

async function closeProjector() {
  await window.og?.closeProjector?.();
  toast('Projector closed');
}

function openJoinRequest() {
  state.dialog = { type: 'join-request', username: '', displayName: '', requestedRole: 'judge', error: null };
  renderDialog();
}

async function submitJoinRequest(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await window.og?.joinCreate?.({
      username: data.username,
      displayName: data.displayName,
      requestedRole: data.requestedRole,
      password: data.password,
      message: data.message,
    });
    if (!result?.ok) {
      state.dialog.error = result?.error || 'Could not send the request.';
      state.dialog.username = data.username;
      state.dialog.displayName = data.displayName;
      state.dialog.requestedRole = data.requestedRole;
      renderDialog();
      return;
    }
    closeDialog();
    toast('Request sent. An Admin will review it.');
  } catch (error) {
    state.dialog.error = error.message;
    renderDialog();
  }
}

async function approveJoin(id) {
  const select = document.querySelector(`[data-join-role][data-id="${id}"]`);
  try {
    const result = await window.og?.joinApprove?.({ id: Number(id), roleId: select?.value });
    if (!result?.ok) {
      toast(result?.error || 'Could not approve the request.');
      return;
    }
    toast(`Approved ${result.username}`);
    await loadJoinRequests();
    await loadAclData();
  } catch (error) {
    toast(error.message);
  }
}

async function rejectJoin(id) {
  try {
    const result = await window.og?.joinReject?.({ id: Number(id) });
    if (!result?.ok) {
      toast(result?.error || 'Could not reject the request.');
      return;
    }
    toast('Request rejected');
    await loadJoinRequests();
  } catch (error) {
    toast(error.message);
  }
}

async function requestTournamentEntry() {
  if (!state.model?.meta.ogTournamentId) return;
  try {
    const result = await window.og?.tournamentRequestEntry?.({ id: state.model.meta.ogTournamentId });
    if (!result?.ok) {
      toast(result?.error || 'Could not request entry.');
      return;
    }
    toast('Entry request sent to the organiser');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function setEntry(username, status) {
  if (!state.model?.meta.ogTournamentId) return;
  try {
    const result = await window.og?.tournamentSetEntry?.({
      id: state.model.meta.ogTournamentId,
      username,
      status,
    });
    if (!result?.ok) {
      toast(result?.error || 'Could not update the entry.');
      return;
    }
    toast(`Entry ${status}`);
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function addEntry(username) {
  if (!state.model?.meta.ogTournamentId) return;
  try {
    const result = await window.og?.tournamentAddEntry?.({
      id: state.model.meta.ogTournamentId,
      username,
    });
    if (!result?.ok) {
      toast(result?.error || 'Could not add the entry.');
      return;
    }
    toast('Entry approved');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function removeStaff(username) {
  if (!state.model?.meta.ogTournamentId) return;
  try {
    const result = await window.og?.tournamentRemoveStaff?.({
      id: state.model.meta.ogTournamentId,
      username,
    });
    if (!result?.ok) {
      toast(result?.error || 'Could not remove the staff member.');
      return;
    }
    toast('Staff removed');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function submitAssignStaff(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  if (!data.username) return;
  try {
    const result = await window.og?.tournamentAssignStaff?.({
      id: state.model.meta.ogTournamentId,
      username: data.username,
      staffRole: data.staffRole || 'judge',
    });
    if (!result?.ok) {
      toast(result?.error || 'Could not assign staff.');
      return;
    }
    toast('Staff assigned');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function submitCreateTeam(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await window.og?.tournamentCreateTeam?.({
      tournamentId: state.model.meta.ogTournamentId,
      name: data.name,
      club: data.club,
      coachUsername: data.coachUsername,
    });
    if (!result?.ok) {
      toast(result?.error || 'Could not create the team.');
      return;
    }
    toast('Team created');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function submitTeamUpdate(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  const patch = { name: data.name, club: data.club };
  if (data.coachUsername !== undefined) patch.coachUsername = data.coachUsername;
  try {
    const result = await window.og?.tournamentUpdateTeam?.({
      teamId: Number(form.dataset.teamId),
      patch,
    });
    if (!result?.ok) {
      toast(result?.error || 'Could not update the team.');
      return;
    }
    toast('Team saved');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function submitTeamMember(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await window.og?.tournamentAddTeamMember?.({
      teamId: Number(form.dataset.teamId),
      username: data.username,
      memberRole: 'player',
    });
    if (!result?.ok) {
      toast(result?.error || 'Could not add the member.');
      return;
    }
    toast('Member added');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function removeTeamMember(teamId, username) {
  try {
    const result = await window.og?.tournamentRemoveTeamMember?.({ teamId: Number(teamId), username });
    if (!result?.ok) {
      toast(result?.error || 'Could not remove the member.');
      return;
    }
    toast('Member removed');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

async function deleteTeam(teamId) {
  try {
    const result = await window.og?.tournamentDeleteTeam?.({ teamId: Number(teamId) });
    if (!result?.ok) {
      toast(result?.error || 'Could not delete the team.');
      return;
    }
    toast('Team deleted');
    await refreshTournamentAccess();
  } catch (error) {
    toast(error.message);
  }
}

function openLogin() {
  state.preDialogFocus = document.activeElement;
  state.dialog = { type: 'login', username: '', error: null };
  renderDialog();
}

function openAccount() {
  state.preDialogFocus = document.activeElement;
  state.dialog = { type: 'account', session: state.session };
  renderDialog();
}

function openChangePassword() {
  state.dialog = { type: 'change-password', error: null };
  renderDialog();
}

function openNewUser() {
  state.preDialogFocus = document.activeElement;
  state.dialog = { type: 'new-user', username: '', displayName: '', roleId: 'organiser', error: null };
  renderDialog();
}

function openResetPassword(id, username) {
  state.preDialogFocus = document.activeElement;
  state.dialog = { type: 'reset-password', id: Number(id), username, error: null };
  renderDialog();
}

async function refreshSession() {
  try {
    state.session = (await window.og?.authSession?.()) || defaultSession();
  } catch {
    state.session = defaultSession();
  }
  applyAccess();
  render();
  applyI18n();
  void refreshTournamentAccess();
}

async function submitLogin(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await window.og?.authLogin?.({
      username: data.username,
      password: data.password,
    });
    if (!result?.ok) {
      state.dialog.error = result?.error || 'Sign-in failed.';
      state.dialog.username = data.username;
      renderDialog();
      return;
    }
    state.session = result.session;
    closeDialog();
    applyAccess();
    render();
    applyI18n();
    void refreshTournamentAccess();
    toast(`Signed in as ${state.session.displayName} (${state.session.roleName})`);
    if (state.session.mustChangePassword) {
      toast('You are using the initial password. Change it in Account.');
    }
  } catch (error) {
    state.dialog.error = error.message;
    renderDialog();
  }
}

async function submitChangePassword(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await window.og?.authChangePassword?.({
      currentPassword: data.currentPassword,
      newPassword: data.newPassword,
    });
    if (!result?.ok) {
      state.dialog.error = result?.error || 'Could not change the password.';
      renderDialog();
      return;
    }
    await refreshSession();
    closeDialog();
    toast('Password changed');
  } catch (error) {
    state.dialog.error = error.message;
    renderDialog();
  }
}

async function submitNewUser(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await window.og?.aclCreateUser?.({
      username: data.username,
      displayName: data.displayName,
      roleId: data.roleId,
      password: data.password,
    });
    if (!result?.ok) {
      state.dialog.error = result?.error || 'Could not create the user.';
      state.dialog.username = data.username;
      state.dialog.displayName = data.displayName;
      state.dialog.roleId = data.roleId;
      renderDialog();
      return;
    }
    closeDialog();
    toast('User created');
    await loadAclData();
  } catch (error) {
    state.dialog.error = error.message;
    renderDialog();
  }
}

async function submitResetPassword(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await window.og?.aclResetPassword?.({
      id: state.dialog.id,
      password: data.password,
    });
    if (!result?.ok) {
      state.dialog.error = result?.error || 'Could not reset the password.';
      renderDialog();
      return;
    }
    closeDialog();
    toast('Password reset');
    await loadAclData();
  } catch (error) {
    state.dialog.error = error.message;
    renderDialog();
  }
}

async function signOut() {
  try {
    const result = await window.og?.authLogout?.();
    state.session = result?.session || defaultSession();
  } catch {
    state.session = defaultSession();
  }
  closeDialog();
  applyAccess();
  render();
  applyI18n();
  void refreshTournamentAccess();
  toast('Signed out');
}

async function loadAclData() {
  if (!can('manage_users') && !can('manage_roles')) return;
  try {
    state.acl = await window.og?.aclState?.();
    if (can('manage_users')) {
      state.aclUsers = (await window.og?.aclUsers?.()) || [];
      state.joinRequests = (await window.og?.joinList?.('pending')) || [];
    }
  } catch (error) {
    toast(`Access data unavailable: ${error.message}`);
    return;
  }
  if (state.view === 'admin') render();
}

async function reloadAclUsers() {
  try {
    state.aclUsers = (await window.og?.aclUsers?.()) || [];
  } catch {
    /* keep current list */
  }
  if (state.view === 'admin') render();
}

async function handleCapabilityChange(target) {
  const roleId = target.dataset.capRole;
  const capabilityId = target.dataset.capability;
  const enabled = target.checked;
  try {
    const result = await window.og?.aclSetCapability?.({ roleId, capabilityId, enabled });
    if (!result?.ok) {
      target.checked = !enabled;
      toast(result?.error || 'Could not change the capability.');
      return;
    }
    if (state.acl) state.acl.matrix[roleId][capabilityId] = enabled;
    await refreshSession();
    toast(`${capabilityId} ${enabled ? 'enabled' : 'disabled'} for ${roleId}`);
  } catch (error) {
    target.checked = !enabled;
    toast(error.message);
  }
}

async function handleUserRoleChange(target) {
  const result = await window.og?.aclUpdateUser?.({
    id: Number(target.dataset.id),
    patch: { roleId: target.value },
  });
  if (!result?.ok) {
    toast(result?.error || 'Could not change the role.');
    await reloadAclUsers();
    return;
  }
  toast('Role updated');
  await reloadAclUsers();
  await refreshSession();
}

async function handleUserActiveChange(target) {
  const result = await window.og?.aclUpdateUser?.({
    id: Number(target.dataset.id),
    patch: { active: target.checked },
  });
  if (!result?.ok) {
    target.checked = !target.checked;
    toast(result?.error || 'Could not change the account state.');
    return;
  }
  toast(target.checked ? 'Account enabled' : 'Account disabled');
  await reloadAclUsers();
  await refreshSession();
}

function handleAction(action, element) {
  switch (action) {
    case 'new-tournament':
      newTournament();
      break;
    case 'open-tournament':
      openTournament();
      break;
    case 'add-player':
      openPlayerDialog('add');
      break;
    case 'import-db':
      openImportDatabase();
      break;
    case 'select-all-import':
      selectAllImport();
      break;
    case 'clear-import-selection':
      if (state.dialog?.type === 'import') {
        state.dialog.selected.clear();
        renderDialog();
      }
      break;
    case 'confirm-import':
      confirmImport();
      break;
    case 'add-user':
      openNewUser();
      break;
    case 'reset-user-password':
      openResetPassword(element.dataset.id, element.dataset.username);
      break;
    case 'open-change-password':
      openChangePassword();
      break;
    case 'open-join-request':
      openJoinRequest();
      break;
    case 'approve-join':
      approveJoin(element.dataset.id);
      break;
    case 'reject-join':
      rejectJoin(element.dataset.id);
      break;
    case 'request-entry':
      requestTournamentEntry();
      break;
    case 'approve-entry':
      setEntry(element.dataset.username, 'approved');
      break;
    case 'reject-entry':
      setEntry(element.dataset.username, 'rejected');
      break;
    case 'remove-staff':
      removeStaff(element.dataset.username);
      break;
    case 'remove-team-member':
      removeTeamMember(element.dataset.teamId, element.dataset.username);
      break;
    case 'delete-team':
      deleteTeam(element.dataset.teamId);
      break;
    case 'sign-out':
      signOut();
      break;
    case 'continue-as-fan':
      closeDialog();
      break;
    case 'edit-player':
      openPlayerDialog('edit', element.dataset.key);
      break;
    case 'delete-player':
      openDeleteDialog(element.dataset.key);
      break;
    case 'pair-round':
      runPairing(Number(element.dataset.round), element.dataset.force === 'true');
      break;
    case 'goto-pairings':
      setView('pairings');
      break;
    case 'export-html':
      exportTournament('html');
      break;
    case 'export-csv':
      exportTournament('csv');
      break;
    case 'export-tou':
      exportTournament('tou');
      break;
    case 'export-h9':
      exportTournament('h9');
      break;
    case 'print-standings':
      printSheet('standings');
      break;
    case 'print-pairings':
      printSheet('pairings');
      break;
    case 'print-results':
      printSheet('results');
      break;
    case 'open-projector':
      openProjector();
      break;
    case 'close-projector':
      closeProjector();
      break;
    case 'set-theme':
      setTheme(element.dataset.theme);
      render();
      break;
    case 'close-dialog':
      closeDialog();
      break;
    case 'confirm-delete':
      confirmDelete();
      break;
    case 'recover-session':
      recoverSession();
      break;
    case 'discard-recovery':
      discardRecovery();
      break;
    case 'open-data-folder':
      window.og?.openDataFolder?.();
      break;
    case 'quit':
      window.og?.quit?.();
      break;
    default:
      break;
  }
}

function wireEvents() {
  $('#theme-toggle')?.addEventListener('click', () => {
    cycleTheme();
    if (state.view === 'settings') render();
  });

  $('#user-chip')?.addEventListener('click', () => {
    if (state.session.authenticated) openAccount();
    else openLogin();
  });

  document.querySelectorAll('.nav-item').forEach((el) => {
    el.addEventListener('click', () => setView(el.dataset.view));
  });

  $('#btn-new')?.addEventListener('click', newTournament);
  $('#btn-open')?.addEventListener('click', openTournament);
  $('#btn-undo')?.addEventListener('click', undo);
  $('#btn-redo')?.addEventListener('click', redo);

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    handleAction(trigger.dataset.action, trigger);
  });

  document.addEventListener('input', (event) => {
    const target = event.target;
    if (target.id === 'import-search') {
      if (state.dialog?.type !== 'import') return;
      state.dialog.query = target.value;
      const caret = target.selectionStart;
      renderDialog();
      const search = $('#import-search');
      if (search) {
        search.focus();
        search.setSelectionRange(caret, caret);
      }
      return;
    }
    if (target.id === 'player-search') {
      state.query = target.value;
      const caret = target.selectionStart;
      render();
      const search = $('#player-search');
      if (search) {
        search.focus();
        search.setSelectionRange(caret, caret);
      }
      return;
    }
    if (target.dataset.param) {
      if (!can('edit_settings')) {
        toast('Not permitted: tournament settings are restricted.');
        return;
      }
      snapshot('Edit setup', { coalesceMs: 1500 });
      setParam(state.model, target.dataset.param, target.value);
      if (target.dataset.param === 'general.numberOfCategories') {
        ensureCategories(state.model, target.value);
        markDirty();
        render();
        return;
      }
      markDirty();
    }
  });

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (target.dataset.capRole && target.dataset.capability) {
      handleCapabilityChange(target);
      return;
    }
    if (target.dataset.userRole !== undefined) {
      handleUserRoleChange(target);
      return;
    }
    if (target.dataset.userActive !== undefined) {
      handleUserActiveChange(target);
      return;
    }
    if (target.dataset.importIndex !== undefined) {
      const index = Number(target.dataset.importIndex);
      if (target.checked) state.dialog.selected.add(index);
      else state.dialog.selected.delete(index);
      updateImportFooter();
      return;
    }
    if (target.id === 'round-select') {
      state.round = Number(target.value) || 1;
      render();
      return;
    }
    if (target.dataset.result !== undefined) {
      if (!canEditResultsNow()) {
        toast('Not permitted: only the organiser or an assigned judge can edit results.');
        return;
      }
      snapshot(`Result board ${target.dataset.table}`);
      setGameResult(state.model, Number(target.dataset.round), Number(target.dataset.table), target.value);
      audit('result', `round ${target.dataset.round} board ${target.dataset.table}: ${target.value}`);
      markDirty();
      broadcastProjector();
      return;
    }
    if (target.dataset.system) {
      if (!can('edit_settings')) {
        toast('Not permitted: tournament settings are restricted.');
        return;
      }
      snapshot('Change pairing system');
      state.model.system = target.value;
      audit('system', target.value);
      markDirty();
      return;
    }
    if (target.dataset.category !== undefined) {
      if (!can('edit_settings')) {
        toast('Not permitted: tournament settings are restricted.');
        return;
      }
      snapshot('Edit categories');
      const index = Number(target.dataset.category);
      ensureCategories(state.model, state.model.params.categories.length);
      state.model.params.categories[index].lowerLimit = target.value;
      markDirty();
      return;
    }
    if (target.dataset.language) {
      setLanguage(target.value);
      applyI18n();
      render();
      return;
    }
    if (target.dataset.param) {
      if (!can('edit_settings')) {
        toast('Not permitted: tournament settings are restricted.');
        return;
      }
      snapshot('Edit setup', { coalesceMs: 1500 });
      setParam(state.model, target.dataset.param, target.value);
      markDirty();
    }
    if (target.dataset.placement !== undefined) {
      if (!can('edit_settings')) {
        toast('Not permitted: tournament settings are restricted.');
        return;
      }
      snapshot('Edit placement criteria', { coalesceMs: 1500 });
      const index = Number(target.dataset.placement);
      state.model.params.placement[index].name = target.value;
      markDirty();
    }
  });

  document.addEventListener('submit', (event) => {
    if (event.target.dataset.teamForm !== undefined) {
      event.preventDefault();
      submitTeamUpdate(event.target);
      return;
    }
    if (event.target.dataset.teamMemberForm !== undefined) {
      event.preventDefault();
      submitTeamMember(event.target);
      return;
    }
    const submitHandlers = {
      'player-form': submitPlayerForm,
      'login-form': submitLogin,
      'change-password-form': submitChangePassword,
      'new-user-form': submitNewUser,
      'reset-password-form': submitResetPassword,
      'join-request-form': submitJoinRequest,
      'assign-staff-form': submitAssignStaff,
      'create-team-form': submitCreateTeam,
      'add-entry-form': (form) => addEntry(new FormData(form).get('username')),
    };
    const handler = submitHandlers[event.target.id];
    if (!handler) return;
    event.preventDefault();
    handler(event.target);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.dialog) {
      closeDialog();
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        save({ forceDialog: event.shiftKey });
      }
      if (event.key.toLowerCase() === 'o') {
        event.preventDefault();
        openTournament();
      }
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        newTournament();
      }
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
      if (event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
      return;
    }
    if (event.altKey) return;
    const map = {
      1: 'setup',
      2: 'players',
      3: 'pairings',
      4: 'results',
      5: 'standings',
      6: 'publish',
      7: 'admin',
      8: 'tournament',
    };
    if (map[event.key]) setView(map[event.key]);
  });

  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', async (event) => {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    loadTournament({ filePath: file.name, content: await file.text() });
  });

  window.og?.onMenu?.((action) => {
    if (action === 'file:open') openTournament();
    if (action === 'file:new') newTournament();
    if (action === 'file:save') save();
    if (action === 'file:save-as') save({ forceDialog: true });
  });

  window.og?.onOpenFile?.(loadTournament);
  window.og?.onImportFile?.((payload) => loadDatabaseFile(payload));
}

function boot() {
  try {
    setLanguage(window.localStorage?.getItem('og.lang') || 'en');
  } catch {
    setLanguage('en');
  }
  initTheme();
  wireEvents();
  applyAccess();
  render();
  applyI18n();
  loadSession();

  window.og
    ?.info?.()
    .then((info) => {
      state.info = info;
      $('#mode-pill').textContent = info.mode;
      $('#mode-pill').title = info.dataDir;
      if (info.startTheme) {
        setTheme(info.startTheme, { persist: false });
        render();
      }
      if (state.view === 'settings') render();
    })
    .catch(() => {
      $('#mode-pill').textContent = 'browser';
    });
}

boot();
