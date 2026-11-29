import test from 'node:test';
import assert from 'node:assert/strict';
import { createTournament, addPlayer, RESULT_WHITE_WINS, RESULT_BLACK_WINS } from '../app/js/core/model.js';
import { pairRound, gamesForRound } from '../app/js/core/pairing.js';
import { exportCsv, exportHtml, exportTou, exportH9, exportPrintHtml, buildProjectorState } from '../app/js/core/export.js';

function sampleModel() {
  const model = createTournament({
    system: 'SWISS',
    general: {
      name: 'Export & Test <Cup>',
      shortName: 'ExportTest',
      location: 'Salle «A»',
      director: 'A. Director',
      beginDate: '2026-01-01',
      endDate: '2026-01-02',
      numberOfRounds: '3',
      genMMBar: '1D',
      komi: '7.5',
    },
  });
  const roster = [
    ['Vannier', 'Luc', '2D'],
    ['马', '超', '1D'],
    ['Müller', 'Anna', '3K'],
    ['Novak', 'Jan', '8K'],
  ];
  for (const [name, firstName, rank] of roster) {
    addPlayer(model, { name, firstName, rank, club: 'ClubA', country: 'FR', rating: '1900' });
  }
  pairRound(model, 1);
  for (const game of gamesForRound(model, 1)) game.result = RESULT_WHITE_WINS;
  return model;
}

test('CSV has a BOM, a header and one row per player', () => {
  const csv = exportCsv(sampleModel(), { round: 1 });
  assert.ok(csv.startsWith('\uFEFFPlace,Name,First name'));
  const lines = csv.trim().split(/\r\n/);
  assert.equal(lines.length, 5, 'header + 4 players');
  assert.match(csv, /Vannier/);
  assert.match(csv, /马/);
});

test('HTML publication is self-contained and includes standings and rounds', () => {
  const html = exportHtml(sampleModel(), { round: 1 });
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /Export &amp; Test &lt;Cup&gt;/);
  assert.match(html, /Standings after round 1/);
  assert.match(html, /Round 1/);
  assert.match(html, /Vannier/);
  assert.match(html, /马/);
  assert.ok(!/https?:\/\//.test(html), 'no external assets');
});

test('FFG .tou has the expected header and one fixed-width row per player', () => {
  const tou = exportTou(sampleModel());
  assert.match(tou, /^;name=Export & Test <Cup>/m);
  assert.match(tou, /^;date=01\/01\/2026/m);
  assert.match(tou, /^;Num Nom Prenom/m);
  const rows = tou.split(/\r\n/).filter((line) => /^\s{0,4}\d+ \S/.test(line) && !line.startsWith(';'));
  assert.equal(rows.length, 4);
  assert.ok(rows.every((row) => row.length > 40));
  assert.match(tou, /\d[+-=][wb]\d/, 'contains a game result token');
});

test('AGA .h9 has the command header and game strings', () => {
  const h9 = exportH9(sampleModel());
  assert.match(h9, /^; CL\[A\]/);
  assert.match(h9, /^; EV\[Export & Test <Cup>\]/m);
  assert.match(h9, /^; DT\[2026-01-01,2026-01-02\]/m);
  assert.match(h9, /^; Pl Name/m);
  assert.match(h9, /\d[+-=]\/[wb]\d/, 'contains a game token');
});

test('print sheets are standalone A4 documents', () => {
  const standings = exportPrintHtml(sampleModel(), { view: 'standings', round: 1 });
  assert.match(standings, /@page\{size:A4 portrait/);
  assert.match(standings, /SOSM/);

  const pairings = exportPrintHtml(sampleModel(), { view: 'pairings', round: 1 });
  assert.match(pairings, /@page\{size:A4 landscape/);
  assert.match(pairings, /Board/);
  assert.match(pairings, /Vannier/);
});

test('projector state carries standings and games', () => {
  const state = buildProjectorState(sampleModel(), { round: 1, view: 'pairings' });
  assert.equal(state.tournament, 'Export & Test <Cup>');
  assert.equal(state.system, 'Swiss');
  assert.equal(state.standings.length, 4);
  assert.equal(state.games.length, 2);
  assert.ok(state.standings[0].mms);
  assert.ok(state.games[0].white);
});
