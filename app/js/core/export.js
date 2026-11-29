import { roundCount, findPlayer, pointsFor, GAME_RESULTS, baseResult } from './model.js';
import { computeStandings, sortStandings, formatHalf } from './standings.js';
import { gamesForRound, byesForRound } from './pairing.js';

/**
 * Publication and export formats.
 *
 * HTML/CSV/print output is fully specified by us and tested. The FFG `.tou`
 * and AGA `.h9` writers reproduce the layouts of OpenGotha's own export files
 * as observed in the upstream repository; they are best-effort and should be
 * validated against the federations' importers before submission.
 */

const VERSION = '0.4.0';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function displayName(player) {
  return `${player.name} ${player.firstName}`.trim();
}

function rankLabel(player) {
  return String(player.rank || '').trim();
}

function standingsRows(model, round) {
  const { rows } = computeStandings(model, round);
  return sortStandings(model, [...rows.values()]);
}

function roundList(model) {
  return Array.from({ length: roundCount(model) }, (_, index) => index + 1);
}

function resultLabel(result) {
  const entry = GAME_RESULTS.find((item) => item.value === baseResult(result));
  return entry ? entry.short : '?';
}

/* ----------------------------------------------------------------------- CSV */

function csvField(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function exportCsv(model, { round = roundCount(model) } = {}) {
  const header = [
    'Place',
    'Name',
    'First name',
    'Rank',
    'Rating',
    'Club',
    'Country',
    'EGF PIN',
    'MMS',
    'SOSM',
    'SOSOSM',
    'DC',
    'NBW',
  ];
  const lines = [header.join(',')];
  for (const row of standingsRows(model, round)) {
    lines.push(
      [
        row.place,
        row.player.name,
        row.player.firstName,
        rankLabel(row.player),
        row.player.rating,
        row.player.club,
        row.player.country,
        row.player.egfPin,
        formatHalf(row.mmsX2),
        formatHalf(row.sosmX2),
        formatHalf(row.sossmX2),
        row.dc,
        formatHalf(row.nbwX2),
      ]
        .map(csvField)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/* ---------------------------------------------------------------------- HTML */

const PUBLISH_CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#f3f1ec;color:#1e242b;font:15px/1.45 "Segoe UI",system-ui,sans-serif}
.wrap{max-width:1040px;margin:0 auto;padding:32px 24px 60px}
header h1{margin:0 0 4px;font-size:30px;letter-spacing:-.02em}
.meta{color:#5c6672;font-size:14px;margin-bottom:6px}
.badge{display:inline-block;border:1px solid #bdb5a5;border-radius:999px;padding:1px 9px;font-size:12px;color:#5c6672}
h2{margin:34px 0 10px;font-size:18px;text-transform:uppercase;letter-spacing:.06em;color:#5c6672}
table{width:100%;border-collapse:collapse;background:#fff;box-shadow:0 2px 8px rgb(40 35 25 / 8%)}
th,td{padding:7px 10px;border-bottom:1px solid #e4dfd5;text-align:left;vertical-align:top}
th{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#8a929c;font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;font-family:ui-monospace,Consolas,monospace}
tr:nth-child(-n+4) td:first-child{font-weight:700;color:#9a6c15}
.sub{display:block;font-size:11px;color:#8a929c;font-family:ui-monospace,Consolas,monospace}
footer{margin-top:36px;color:#8a929c;font-size:12px}
@media print{
  body{background:#fff}
  .wrap{max-width:none;padding:0}
  table{box-shadow:none}
  h2{break-after:avoid}
  tr{break-inside:avoid}
}
`;

function standingsTableHtml(rows, withCategories) {
  return `
    <table>
      <thead>
        <tr>
          <th class="num">#</th><th>Player</th><th class="num">MMS</th><th class="num">SOSM</th>
          <th class="num">SOSOSM</th><th class="num">DC</th><th class="num">NBW</th>
          ${withCategories ? '<th class="num">Cat</th>' : ''}
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row) => `
          <tr>
            <td class="num">${row.place}</td>
            <td>${escapeHtml(displayName(row.player))}<span class="sub">${escapeHtml(rankLabel(row.player))}${
              row.player.club ? ` · ${escapeHtml(row.player.club)}` : ''
            }</span></td>
            <td class="num">${formatHalf(row.mmsX2)}</td>
            <td class="num">${formatHalf(row.sosmX2)}</td>
            <td class="num">${formatHalf(row.sossmX2)}</td>
            <td class="num">${row.dc}</td>
            <td class="num">${formatHalf(row.nbwX2)}</td>
            ${withCategories ? `<td class="num">${row.__category !== undefined ? row.__category + 1 : ''}</td>` : ''}
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`;
}

function roundTableHtml(model, round) {
  const games = gamesForRound(model, round).sort((a, b) => a.table - b.table);
  const byes = byesForRound(model, round);
  if (games.length === 0) return '';
  return `
    <h2>Round ${round}</h2>
    <table>
      <thead><tr><th class="num">Board</th><th>White</th><th class="num">H</th><th>Result</th><th>Black</th></tr></thead>
      <tbody>
        ${games
          .map((game) => {
            const white = findPlayer(model, game.white);
            const black = findPlayer(model, game.black);
            return `<tr>
              <td class="num">${game.table}</td>
              <td>${escapeHtml(white ? displayName(white) : game.white)}<span class="sub">${escapeHtml(white?.rank || '')}</span></td>
              <td class="num">${game.handicap && game.handicap !== '0' ? escapeHtml(game.handicap) : '—'}</td>
              <td>${resultLabel(game.result)}</td>
              <td>${escapeHtml(black ? displayName(black) : game.black)}<span class="sub">${escapeHtml(black?.rank || '')}</span></td>
            </tr>`;
          })
          .join('')}
      </tbody>
    </table>
    ${byes.map((bye) => `<p class="meta">Bye: ${escapeHtml(displayName(findPlayer(model, bye.player) || { name: bye.player, firstName: '' }))}</p>`).join('')}`;
}

export function exportHtml(model, { round = roundCount(model) } = {}) {
  const general = model.params.general;
  const rows = standingsRows(model, round);
  const withCategories = (model.params.categories || []).length > 1;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(general.name)} — results</title>
<style>${PUBLISH_CSS}</style>
</head><body><div class="wrap">
<header>
  <h1>${escapeHtml(general.name)}</h1>
  <div class="meta">${escapeHtml(general.location || '')}${
    general.location ? ' · ' : ''
  }${escapeHtml(general.beginDate)}${general.endDate && general.endDate !== general.beginDate ? ` – ${escapeHtml(general.endDate)}` : ''}</div>
  <div class="meta">Director: ${escapeHtml(general.director || '—')} <span class="badge">${
    model.system === 'SWISS' ? 'Swiss' : 'MacMahon'
  }</span> <span class="badge">${rows.length} players</span></div>
</header>
<h2>Standings after round ${round}</h2>
${standingsTableHtml(rows, withCategories)}
${roundList(model)
  .filter((number) => gamesForRound(model, number).length > 0)
  .map((number) => roundTableHtml(model, number))
  .join('')}
<footer>Generated by my-OpenGotha ${VERSION} · ${escapeHtml(new Date().toISOString().slice(0, 16).replace('T', ' '))}</footer>
</div></body></html>`;
}

/* ------------------------------------------------------------------- printing */

export function exportPrintHtml(model, { view = 'standings', round = roundCount(model) } = {}) {
  const general = model.params.general;
  const base = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(
    general.name,
  )} — ${view}</title><style>
    @page{size:A4 ${view === 'pairings' || view === 'results' ? 'landscape' : 'portrait'};margin:14mm}
    *{box-sizing:border-box}
    body{margin:0;color:#111;font:13px/1.4 "Segoe UI",system-ui,sans-serif}
    h1{margin:0 0 2px;font-size:22px}
    .meta{color:#555;font-size:12px;margin-bottom:12px}
    table{width:100%;border-collapse:collapse}
    th,td{padding:5px 6px;border-bottom:1px solid #bbb;text-align:left}
    th{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#555}
    td.num{text-align:right}
    .board{font-weight:700}
    .blank{height:22px}
    footer{margin-top:14px;color:#666;font-size:10px}
  </style></head><body>`;

  const header = `<h1>${escapeHtml(general.name)}</h1>
    <div class="meta">${escapeHtml(general.location || '')} · round ${round} of ${roundCount(model)} · ${
      model.system === 'SWISS' ? 'Swiss' : 'MacMahon'
    }</div>`;

  let body = '';
  if (view === 'standings') {
    const rows = standingsRows(model, round);
    body = `<table><thead><tr><th>#</th><th>Player</th><th>Rank</th><th>Club</th><th>MMS</th><th>SOSM</th><th>SOSOSM</th><th>DC</th><th>NBW</th></tr></thead><tbody>
      ${rows
        .map(
          (row) => `<tr><td>${row.place}</td><td>${escapeHtml(displayName(row.player))}</td><td>${escapeHtml(
            rankLabel(row.player),
          )}</td><td>${escapeHtml(row.player.club)}</td><td>${formatHalf(row.mmsX2)}</td><td>${formatHalf(
            row.sosmX2,
          )}</td><td>${formatHalf(row.sossmX2)}</td><td>${row.dc}</td><td>${formatHalf(row.nbwX2)}</td></tr>`,
        )
        .join('')}
    </tbody></table>`;
  } else {
    const games = gamesForRound(model, round).sort((a, b) => a.table - b.table);
    body = `<table><thead><tr><th>Board</th><th>White</th><th>H</th><th>Result</th><th>Black</th></tr></thead><tbody>
      ${games
        .map((game) => {
          const white = findPlayer(model, game.white);
          const black = findPlayer(model, game.black);
          return `<tr><td class="board">${game.table}</td><td>${escapeHtml(
            white ? displayName(white) : game.white,
          )} <small>${escapeHtml(white?.rank || '')}</small></td><td>${
            game.handicap && game.handicap !== '0' ? escapeHtml(game.handicap) : ''
          }</td><td class="blank">${view === 'results' ? resultLabel(game.result) : ''}</td><td>${escapeHtml(
            black ? displayName(black) : game.black,
          )} <small>${escapeHtml(black?.rank || '')}</small></td></tr>`;
        })
        .join('')}
    </tbody></table>
    ${byesForRound(model, round)
      .map((bye) => `<p>Bye: ${escapeHtml(displayName(findPlayer(model, bye.player) || { name: bye.player, firstName: '' }))}</p>`)
      .join('')}`;
  }

  return `${base}${header}${body}<footer>my-OpenGotha ${VERSION}</footer></body></html>`;
}

/* ------------------------------------------------------------------ FFG .tou */

function touResult(model, player, game, position) {
  if (!game) return '0=';
  const isWhite = game.white === player.key;
  const points = pointsFor(game.result, isWhite);
  const resultChar = points === 2 ? '+' : points === 1 ? '=' : points === null ? '?' : '-';
  const colour = game.knownColor === 'false' ? '?' : isWhite ? 'w' : 'b';
  const handicap = String(game.handicap || '0').slice(0, 1);
  return `${position}${resultChar}${colour}${handicap}`;
}

function gamesByPlayer(model) {
  const map = new Map();
  for (const game of model.games) {
    if (!map.has(game.white)) map.set(game.white, new Map());
    if (!map.has(game.black)) map.set(game.black, new Map());
    map.get(game.white).set(game.round, game);
    map.get(game.black).set(game.round, game);
  }
  return map;
}

export function exportTou(model) {
  const general = model.params.general;
  const rows = standingsRows(model, roundCount(model));
  const positions = new Map(rows.map((row, index) => [row.key, index + 1]));
  const index = gamesByPlayer(model);
  const totalRounds = roundCount(model);

  const lines = [
    `;name=${general.name}`,
    `;date=${(general.beginDate || '').split('-').reverse().join('/')}`,
    `;vill=${general.location || ''}`,
    `;comm=${general.name}`,
    `;prog=my-OpenGotha ${VERSION}`,
    `;size=${general.size || '19'}`,
    `;time=${general.basicTime || '60'}+b`,
    `;komi=${general.komi || '7.5'}`,
    `; Generated by my-OpenGotha ${VERSION}`,
    ';Num Nom Prenom               Niv Licence Club',
  ];

  const width = 25;
  for (const row of rows) {
    const player = row.player;
    const place = String(row.place).padStart(4);
    const name = displayName(player).slice(0, width).padEnd(width);
    const rank = rankLabel(player).padStart(3);
    const licence = String(player.ffgLicence || player.egfPin || '').slice(0, 7).padEnd(7);
    const club = String(player.club || '').slice(0, 4).padEnd(4);
    let results = '';
    for (let round = 1; round <= totalRounds; round += 1) {
      const game = index.get(player.key)?.get(round);
      if (!game) {
        results += '0='.padStart(8);
        continue;
      }
      const opponentKey = game.white === player.key ? game.black : game.white;
      const opponentPosition = positions.get(opponentKey) || 0;
      results += touResult(model, player, game, opponentPosition).padStart(8);
    }
    lines.push(`${place} ${name}${rank} ${licence} ${club}${results}`.trimEnd());
  }
  return `${lines.join('\r\n')}\r\n`;
}

/* -------------------------------------------------------------------- AGA .h9 */

function h9Game(game, player, position) {
  if (!game) return '0-';
  const isWhite = game.white === player.key;
  const points = pointsFor(game.result, isWhite);
  const resultChar = points === 2 ? '+' : points === 1 ? '=' : points === null ? '?' : '-';
  const colour = isWhite ? 'w' : 'b';
  return `${position}${resultChar}/${colour}${String(game.handicap || '0').slice(0, 1)}`;
}

export function exportH9(model) {
  const general = model.params.general;
  const rounds = roundCount(model);
  const rows = standingsRows(model, rounds);
  const positions = new Map(rows.map((row, index) => [row.key, index + 1]));
  const index = gamesByPlayer(model);
  const totalRounds = rounds;

  const lines = [
    '; CL[A]',
    `; EV[${general.name}]`,
    `; PC[${general.location ? `,${general.location}` : ''}]`,
    `; DT[${general.beginDate},${general.endDate}]`,
    '; HA[h1]',
    `; KM[${general.komi || '7.5'}]`,
    `; TM[${general.basicTime || '120'}]`,
    '; CM[Standard byo-yomi]',
    `; Generated by my-OpenGotha ${VERSION}`,
    ';',
    '; Pl Name                            Rk Co Club  MMS  SOSSOSOS',
  ];

  for (const row of rows) {
    const player = row.player;
    const place = String(row.place).padStart(4);
    const name = displayName(player).slice(0, 32).padEnd(32);
    const rank = rankLabel(player).slice(0, 3).padStart(2);
    const country = String(player.country || 'XX').slice(0, 2).padEnd(2);
    const club = String(player.club || 'xxxx').slice(0, 4).padEnd(4);
    const mms = String(Math.floor(row.mmsX2 / 2)).padStart(4);
    const sos = String(row.sosmX2).padStart(5);
    const sosos = String(row.sossmX2).padStart(5);
    const dc = String(row.dc).padStart(2);
    let games = '';
    for (let round = 1; round <= totalRounds; round += 1) {
      const game = index.get(player.key)?.get(round);
      const opponentKey = game ? (game.white === player.key ? game.black : game.white) : null;
      games += (game ? h9Game(game, player, positions.get(opponentKey) || 0) : '0-').padStart(9);
    }
    lines.push(`${place} ${name}${rank} ${country} ${club}${mms}${sos}${sosos}${dc}${games}`.trimEnd());
  }
  return `${lines.join('\r\n')}\r\n`;
}

/* ---------------------------------------------------------------- projector */

export function buildProjectorState(model, { round = roundCount(model), view = 'standings' } = {}) {
  if (!model) return null;
  const rows = standingsRows(model, round);
  const games = gamesForRound(model, round)
    .sort((a, b) => a.table - b.table)
    .map((game) => {
      const white = findPlayer(model, game.white);
      const black = findPlayer(model, game.black);
      return {
        table: game.table,
        white: white ? displayName(white) : game.white,
        whiteRank: white ? rankLabel(white) : '',
        black: black ? displayName(black) : game.black,
        blackRank: black ? rankLabel(black) : '',
        handicap: game.handicap,
        result: resultLabel(game.result),
      };
    });
  return {
    tournament: model.params.general.name,
    system: model.system === 'SWISS' ? 'Swiss' : 'MacMahon',
    round,
    totalRounds: roundCount(model),
    view: view === 'pairings' ? 'pairings' : 'standings',
    generatedAt: Date.now(),
    standings: rows.map((row) => ({
      place: row.place,
      name: displayName(row.player),
      rank: rankLabel(row.player),
      club: row.player.club,
      mms: formatHalf(row.mmsX2),
      sosm: formatHalf(row.sosmX2),
      sossm: formatHalf(row.sossmX2),
      dc: row.dc,
      nbw: formatHalf(row.nbwX2),
    })),
    games,
  };
}
