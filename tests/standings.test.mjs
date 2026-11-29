import test from 'node:test';
import assert from 'node:assert/strict';
import { createTournament, addPlayer, RESULT_WHITE_WINS, RESULT_BLACK_WINS, roundCount } from '../app/js/core/model.js';
import { smms, computeStandings, sortStandings, formatHalf } from '../app/js/core/standings.js';

function tournament(ranks) {
  const model = createTournament({
    general: {
      name: 'Standings test',
      numberOfRounds: '5',
      genMMBar: '4D',
      genMMFloor: '20K',
      genMMZero: '30K',
    },
  });
  ranks.forEach((rank, index) => addPlayer(model, { name: `P${index}`, firstName: 'X', rank }));
  return model;
}

test('initial McMahon scores follow the bar/floor/zero formula', () => {
  const model = tournament(['9D', '4D', '1D', '1K', '20K', '30K']);
  const byRank = Object.fromEntries(model.players.map((player) => [player.rank, smms(model, player)]));
  assert.equal(byRank['9D'], 33);
  assert.equal(byRank['4D'], 33);
  assert.equal(byRank['1D'], 30);
  assert.equal(byRank['1K'], 29);
  assert.equal(byRank['20K'], 10);
  assert.equal(byRank['30K'], 10);
});

test('a win adds one point and SOSM sums opponent scores', () => {
  const model = tournament(['4D', '3D', '2D', '1D']);
  model.games.push(
    { round: 1, table: 1, white: model.players[0].key, black: model.players[1].key, knownColor: 'true', handicap: '0', result: RESULT_WHITE_WINS, extra: {} },
    { round: 1, table: 2, white: model.players[2].key, black: model.players[3].key, knownColor: 'true', handicap: '0', result: RESULT_BLACK_WINS, extra: {} },
  );

  const { rows } = computeStandings(model, 1);
  const winner = rows.get(model.players[0].key);
  assert.equal(winner.mmsX2, 68, '33 + 1 win = 34 points (68 half-points)');
  assert.equal(formatHalf(winner.mmsX2), '34');
  assert.equal(winner.nbwX2, 2);

  const loser = rows.get(model.players[1].key);
  assert.equal(loser.mmsX2, 64, '32 + no win');
  assert.equal(formatHalf(loser.mmsX2), '32');

  // Winner's SOSM is the loser's McMahon score (32).
  assert.equal(formatHalf(winner.sosmX2), '32');
});

test('SOSOSM sums the opponents own SOSM', () => {
  const model = tournament(['4D', '3D', '2D', '1D']);
  model.games.push(
    { round: 1, table: 1, white: model.players[0].key, black: model.players[1].key, knownColor: 'true', handicap: '0', result: RESULT_WHITE_WINS, extra: {} },
    { round: 1, table: 2, white: model.players[2].key, black: model.players[3].key, knownColor: 'true', handicap: '0', result: RESULT_WHITE_WINS, extra: {} },
  );
  const { rows } = computeStandings(model, 1);
  const row = rows.get(model.players[0].key);
  assert.equal(row.sossmX2, rows.get(model.players[1].key).sosmX2);
});

test('placements sort by MMS and then by the configured tie-breakers', () => {
  const model = tournament(['4D', '3D', '2D', '1D']);
  model.games.push(
    { round: 1, table: 1, white: model.players[0].key, black: model.players[1].key, knownColor: 'true', handicap: '0', result: RESULT_BLACK_WINS, extra: {} },
    { round: 1, table: 2, white: model.players[2].key, black: model.players[3].key, knownColor: 'true', handicap: '0', result: RESULT_WHITE_WINS, extra: {} },
  );
  const { rows } = computeStandings(model, 1);
  const sorted = sortStandings(model, [...rows.values()]);
  assert.equal(sorted[0].key, model.players[1].key, '3D with a win leads');
  assert.equal(sorted[0].place, 1);
  assert.equal(sorted.at(-1).place, 4);
});

test('unplayed games do not award points', () => {
  const model = tournament(['4D', '4D']);
  model.games.push({
    round: 1, table: 1, white: model.players[0].key, black: model.players[1].key,
    knownColor: 'true', handicap: '0', result: 'RESULT_UNKNOWN', extra: {},
  });
  const { rows } = computeStandings(model, 1);
  assert.equal(rows.get(model.players[0].key).nbwX2, 0);
  assert.equal(rows.get(model.players[0].key).mmsX2, 66);
});

test('a bye adds the configured half-point value', () => {
  const model = tournament(['4D', '3D', '2D']);
  model.byes.push({ round: 1, player: model.players[0].key, extra: {} });
  const { rows } = computeStandings(model, 1);
  // genMMS2ValueBye defaults to 1 (a draw) on the half-point scale.
  assert.equal(rows.get(model.players[0].key).nbwX2, 1);
  assert.equal(formatHalf(rows.get(model.players[0].key).mmsX2), '33½');
});

test('formatHalf renders halves as a single glyph', () => {
  assert.equal(formatHalf(0), '0');
  assert.equal(formatHalf(67), '33½');
  assert.equal(formatHalf(68), '34');
});

test('standings can be computed for any intermediate round', () => {
  const model = tournament(['4D', '3D', '2D', '1D']);
  model.games.push(
    { round: 1, table: 1, white: model.players[0].key, black: model.players[1].key, knownColor: 'true', handicap: '0', result: RESULT_WHITE_WINS, extra: {} },
    { round: 2, table: 1, white: model.players[0].key, black: model.players[2].key, knownColor: 'true', handicap: '0', result: RESULT_WHITE_WINS, extra: {} },
  );
  assert.equal(computeStandings(model, 1).rows.get(model.players[0].key).nbwX2, 2);
  assert.equal(computeStandings(model, 2).rows.get(model.players[0].key).nbwX2, 4);
  assert.equal(roundCount(model), 5);
});
