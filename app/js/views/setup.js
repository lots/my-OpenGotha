import { escapeHtml } from '../ui/dom.js';
import { t } from '../ui/i18n.js';
import { roundCount, validate } from '../core/model.js';

const PLACEMENT_CHOICES = ['MMS', 'SOSM', 'SOSOSM', 'SOS', 'SOSOS', 'DC', 'NBW', 'RATING', 'NULL'];

export function renderSetup(model) {
  const g = model.params.general;
  return `
    <div class="view-head">
      <div>
        <h2>${t('title.setup')}</h2>
        <p>Tournament identity, schedule, board rules and the McMahon / placement parameters.</p>
      </div>
      <div class="head-meta">${roundCount(model)} rounds · ${model.players.length} players</div>
    </div>
    ${renderValidation(model)}
    <form class="card form" id="setup-form" autocomplete="off" novalidate>
      <h3>Identity</h3>
      <div class="form-grid">
        <label class="field span-2">
          <span>Tournament name</span>
          <input data-param="general.name" value="${escapeHtml(g.name)}" required />
        </label>
        <label class="field">
          <span>Short name</span>
          <input data-param="general.shortName" value="${escapeHtml(g.shortName)}" />
        </label>
        <label class="field">
          <span>Director</span>
          <input data-param="general.director" value="${escapeHtml(g.director)}" />
        </label>
        <label class="field span-2">
          <span>Location</span>
          <input data-param="general.location" value="${escapeHtml(g.location)}" />
        </label>
      </div>

      <h3>Schedule and rules</h3>
      <div class="form-grid">
        <label class="field">
          <span>Begin date</span>
          <input type="date" data-param="general.beginDate" value="${escapeHtml(g.beginDate)}" />
        </label>
        <label class="field">
          <span>End date</span>
          <input type="date" data-param="general.endDate" value="${escapeHtml(g.endDate)}" />
        </label>
        <label class="field">
          <span>Rounds</span>
          <input type="number" min="1" max="20" step="1" data-param="general.numberOfRounds" value="${escapeHtml(g.numberOfRounds)}" />
        </label>
        <label class="field">
          <span>Komi</span>
          <input type="number" step="0.5" data-param="general.komi" value="${escapeHtml(g.komi)}" />
        </label>
        <label class="field">
          <span>Board size</span>
          <select data-param="general.size">
            ${['19', '13', '9']
              .map((size) => `<option value="${size}"${String(g.size) === size ? ' selected' : ''}>${size}×${size}</option>`)
              .join('')}
          </select>
        </label>
        <label class="field">
          <span>Categories</span>
          <input type="number" min="1" max="10" step="1" data-param="general.numberOfCategories" value="${escapeHtml(g.numberOfCategories)}" />
        </label>
      </div>

      <h3>McMahon</h3>
      <div class="form-grid">
        <label class="field">
          <span>Bar</span>
          <input data-param="general.genMMBar" value="${escapeHtml(g.genMMBar)}" placeholder="4D" />
        </label>
        <label class="field">
          <span>Floor</span>
          <input data-param="general.genMMFloor" value="${escapeHtml(g.genMMFloor)}" placeholder="20K" />
        </label>
        <label class="field">
          <span>Zero point</span>
          <input data-param="general.genMMZero" value="${escapeHtml(g.genMMZero)}" placeholder="30K" />
        </label>
      </div>

      <h3>Pairing system</h3>
      <div class="form-grid">
        <label class="field">
          <span>System</span>
          <select data-system>
            <option value="MACMAHON"${model.system !== 'SWISS' ? ' selected' : ''}>MacMahon</option>
            <option value="SWISS"${model.system === 'SWISS' ? ' selected' : ''}>Swiss</option>
          </select>
        </label>
        <p class="muted small span-2">
          MacMahon groups players by McMahon score; Swiss groups by number of wins. Both use the same
          weighted matching for the boards.
        </p>
      </div>

      <h3>Handicap</h3>
      <div class="form-grid">
        <label class="field">
          <span>Based on</span>
          <select data-param="handicap.hdBasedOnMMS">
            <option value="true"${model.params.handicap.hdBasedOnMMS === 'true' ? ' selected' : ''}>McMahon score</option>
            <option value="false"${model.params.handicap.hdBasedOnMMS === 'false' ? ' selected' : ''}>Rank</option>
          </select>
        </label>
        <label class="field">
          <span>No handicap at or above</span>
          <input data-param="handicap.hdNoHdRankThreshold" value="${escapeHtml(model.params.handicap.hdNoHdRankThreshold)}" />
        </label>
        <label class="field">
          <span>Correction</span>
          <input type="number" step="1" data-param="handicap.hdCorrection" value="${escapeHtml(model.params.handicap.hdCorrection)}" />
        </label>
        <label class="field">
          <span>Ceiling</span>
          <input type="number" step="1" min="0" max="9" data-param="handicap.hdCeiling" value="${escapeHtml(model.params.handicap.hdCeiling)}" />
        </label>
      </div>

      ${
        model.params.categories.length > 1
          ? `<h3>Category limits</h3>
             <p class="muted small">Players at or above a limit belong to that category.</p>
             <div class="form-grid">
               ${model.params.categories
                 .map(
                   (category, index) => `
                 <label class="field">
                   <span>Category ${index + 1} ≥</span>
                   <input data-category="${index}" value="${escapeHtml(category.lowerLimit)}" placeholder="1D" />
                 </label>`,
                 )
                 .join('')}
             </div>`
          : ''
      }

      <h3>Placement criteria</h3>
      <p class="muted small">Ordered from strongest to weakest tie-breaker.</p>
      <div class="placement-grid">
        ${model.params.placement
          .map(
            (criterion, index) => `
          <label class="field">
            <span>#${index + 1}</span>
            <select data-placement="${index}">
              ${PLACEMENT_CHOICES.map(
                (name) => `<option value="${name}"${criterion.name === name ? ' selected' : ''}>${name}</option>`,
              ).join('')}
            </select>
          </label>`,
          )
          .join('')}
      </div>
    </form>
  `;
}

export function renderValidation(model) {
  const { errors, warnings } = validate(model);
  if (errors.length === 0 && warnings.length === 0) {
    return `
      <div class="validation ok" id="validation-panel">
        <strong>Ready.</strong> <span class="muted">No blocking problems found.</span>
      </div>`;
  }
  return `
    <div class="validation ${errors.length ? 'bad' : 'warn'}" id="validation-panel">
      <strong>${errors.length} problem${errors.length === 1 ? '' : 's'}${warnings.length ? `, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}.</strong>
      <ul>
        ${errors.map((message) => `<li>${escapeHtml(message)}</li>`).join('')}
        ${warnings.slice(0, 6).map((message) => `<li class="faint">${escapeHtml(message)}</li>`).join('')}
      </ul>
    </div>`;
}

export function bindSetup(root, { onParam, onPlacement }) {
  root.querySelectorAll('[data-param]').forEach((input) => {
    const eventName = input.tagName === 'SELECT' || input.type === 'date' ? 'change' : 'input';
    input.addEventListener(eventName, () => onParam(input.dataset.param, input.value));
  });
  root.querySelectorAll('[data-placement]').forEach((select) => {
    select.addEventListener('change', () => onPlacement(Number(select.dataset.placement), select.value));
  });
}
