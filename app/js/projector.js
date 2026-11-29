import { escapeHtml } from './ui/dom.js';

/**
 * Projector window: a read-only, large-type view driven by the main window.
 * State arrives over IPC; no tournament logic runs here.
 */

let state = null;
let tab = 'standings';
let firstState = true;

const $ = (selector) => document.querySelector(selector);

function renderStandings() {
  const rows = state.standings || [];
  if (rows.length === 0) return '<div class="proj-empty">No players yet</div>';
  return `
    <table class="${rows.length > 30 ? 'compact' : ''}">
      <thead>
        <tr>
          <th class="num">#</th><th>Player</th><th class="num">MMS</th>
          <th class="num">SOSM</th><th class="num">SOSOSM</th><th class="num">NBW</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row) => `
          <tr>
            <td class="num place">${row.place}</td>
            <td>${escapeHtml(row.name)} <span class="rank">${escapeHtml(row.rank)}</span></td>
            <td class="num">${row.mms}</td>
            <td class="num">${row.sosm}</td>
            <td class="num">${row.sossm}</td>
            <td class="num">${row.nbw}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`;
}

function renderPairings() {
  const games = state.games || [];
  if (games.length === 0) return '<div class="proj-empty">No pairings for this round</div>';
  return `
    <table class="${games.length > 30 ? 'compact' : ''}">
      <thead><tr><th class="num">Board</th><th>White</th><th class="num">H</th><th>Black</th></tr></thead>
      <tbody>
        ${games
          .map(
            (game) => `
          <tr>
            <td class="num place">${game.table}</td>
            <td>${escapeHtml(game.white)} <span class="rank">${escapeHtml(game.whiteRank)}</span></td>
            <td class="num">${game.handicap && game.handicap !== '0' ? escapeHtml(game.handicap) : ''}</td>
            <td>${escapeHtml(game.black)} <span class="rank">${escapeHtml(game.blackRank)}</span></td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`;
}

function render() {
  const doc = document;
  if (!state) {
    doc.querySelector('#proj-body').innerHTML = '<div class="proj-empty">Waiting for a tournament…</div>';
    return;
  }
  doc.querySelector('#proj-title').textContent = state.tournament;
  doc.querySelector('#proj-sub').textContent = `${state.system} · round ${state.round} of ${
    state.totalRounds
  } · scores after round ${state.round}`;
  doc.querySelectorAll('[data-tab]').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.tab === tab);
  });
  doc.querySelector('#proj-body').innerHTML = tab === 'pairings' ? renderPairings() : renderStandings();
}

function tick() {
  const now = new Date();
  document.querySelector('#proj-clock').textContent = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-tab]');
  if (!button) return;
  tab = button.dataset.tab;
  render();
});

document.addEventListener('keydown', (event) => {
  if (event.key === '1') {
    tab = 'standings';
    render();
  }
  if (event.key === '2') {
    tab = 'pairings';
    render();
  }
});

window.og?.onProjectorState?.((incoming) => {
  state = incoming;
  if (firstState && incoming.view) tab = incoming.view;
  firstState = false;
  render();
});

tick();
window.setInterval(tick, 1000);
render();
