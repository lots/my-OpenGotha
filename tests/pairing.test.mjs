import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTournament,
  addPlayer,
  ensureCategories,
  RESULT_WHITE_WINS,
  RESULT_BLACK_WINS,
} from '../app/js/core/model.js';
import { rankValue } from '../app/js/core/ranks.js';
import { pairRound, gamesForRound, byesForRound, nextRound, computeHandicap, computeFloatHistory } from '../app/js/core/pairing.js';
import { computeStandings } from '../app/js/core/standings.js';

function field(ranks) {
  const model = createTournament({ general: { name: 'P2 test', numberOfRounds: '5' } });
  ranks.forEach((rank, index) => addPlayer(model, { name: `Player${index + 1}`, firstName: 'X', rank }));
  return model;
}

test('round 1 pairs everyone exactly once with table numbers', () => {
  const model = field(['1D', '2D', '3D', '4D', '5D', '6K', '8K', '10K']);
  const result = pairRound(model, 1);

  assert.equal(result.games.length, 4);
  assert.equal(result.bye, null);
  assert.deepEqual(
    gamesForRound(model, 1).map((game) => game.table),
    [1, 2, 3, 4],
  );

  const seen = new Set();
  for (const game of gamesForRound(model, 1)) {
    assert.notEqual(game.white, game.black);
    assert.ok(!seen.has(game.white), 'white appears twice');
    assert.ok(!seen.has(game.black), 'black appears twice');
    seen.add(game.white);
    seen.add(game.black);
    assert.equal(game.result, 'RESULT_UNKNOWN');
  }
  assert.equal(seen.size, 8);
});

test('round 2 pairs winners together and avoids repeats', () => {
  const model = field(['1D', '2D', '3D', '4D', '5D', '6K', '8K', '10K']);
  pairRound(model, 1);

  // Higher-ranked player wins every board.
  for (const game of gamesForRound(model, 1)) {
    const white = model.players.find((p) => p.key === game.white);
    const black = model.players.find((p) => p.key === game.black);
    game.result = rankValue(white.rank) >= rankValue(black.rank) ? RESULT_WHITE_WINS : RESULT_BLACK_WINS;
  }

  pairRound(model, 2);
  const firstRound = new Set(
    gamesForRound(model, 1).map((game) => [game.white, game.black].sort().join('|')),
  );
  for (const game of gamesForRound(model, 2)) {
    const key = [game.white, game.black].sort().join('|');
    assert.ok(!firstRound.has(key), `repeat pairing ${key}`);
  }
  assert.equal(gamesForRound(model, 2).length, 4);
});

test('an odd field produces exactly one bye and no duplicate player', () => {
  const model = field(['1D', '2D', '3D', '4D', '5D', '6K', '8K']);
  const result = pairRound(model, 1);

  assert.ok(result.bye, 'a bye is assigned');
  assert.equal(byesForRound(model, 1).length, 1);
  assert.equal(gamesForRound(model, 1).length, 3);

  const participants = new Set();
  for (const game of gamesForRound(model, 1)) {
    participants.add(game.white);
    participants.add(game.black);
  }
  assert.equal(participants.size, 6);
  assert.ok(!participants.has(result.bye.key));
});

test('bye players are not given two byes while alternatives exist', () => {
  const model = field(['1D', '2D', '3D', '4D', '5D', '6K', '8K']);
  pairRound(model, 1);
  for (const game of gamesForRound(model, 1)) game.result = RESULT_WHITE_WINS;
  const firstBye = byesForRound(model, 1)[0].player;

  pairRound(model, 2);
  const secondBye = byesForRound(model, 2)[0]?.player;
  assert.ok(secondBye, 'round 2 has a bye');
  assert.notEqual(secondBye, firstBye);
});

test('re-pairing replaces the previous round instead of duplicating it', () => {
  const model = field(['1D', '2D', '3D', '4D', '5D', '6K']);
  pairRound(model, 1);
  const first = gamesForRound(model, 1).map((g) => `${g.white}|${g.black}`).sort();

  pairRound(model, 1, { force: true });
  const second = gamesForRound(model, 1).map((g) => `${g.white}|${g.black}`).sort();
  assert.equal(second.length, 3);
  assert.deepEqual(second, first, 'same deterministic field yields the same pairing');
  assert.equal(model.byes.filter((bye) => bye.round === 1).length, 0);
});

test('pairing refuses to overwrite a round without force', () => {
  const model = field(['1D', '2D', '3D', '4D']);
  pairRound(model, 1);
  assert.throws(() => pairRound(model, 1), /already paired/);
});

test('nextRound walks forward to the first unpaired round', () => {
  const model = field(['1D', '2D', '3D', '4D']);
  assert.equal(nextRound(model), 1);
  pairRound(model, 1);
  assert.equal(nextRound(model), 2);
});

test('players who are not participating in a round are left out', () => {
  const model = field(['1D', '2D', '3D', '4D']);
  model.players[0].participating = '0' + '1'.repeat(19);
  const result = pairRound(model, 1);
  assert.equal(result.games.length, 1);
  assert.equal(result.bye.key, model.players[1].key, 'weakest remaining player takes the bye');
});

test('a 120-player field pairs in reasonable time', () => {
  const model = createTournament({ general: { name: 'Large', numberOfRounds: '5' } });
  for (let i = 0; i < 120; i += 1) {
    addPlayer(model, { name: `P${i}`, firstName: 'X', rank: i % 2 ? '5K' : '3K' });
  }
  const started = Date.now();
  const result = pairRound(model, 1);
  const elapsed = Date.now() - started;
  assert.equal(result.games.length, 60);
  assert.ok(elapsed < 5000, `pairing took ${elapsed}ms`);
});

test('Swiss pairing keeps players with the same number of wins together', () => {
  const model = createTournament({
    system: 'SWISS',
    general: { name: 'Swiss test', numberOfRounds: '5', genMMBar: '4D' },
  });
  ['1D', '2D', '3D', '4D', '1K', '3K', '6K', '10K'].forEach((rank, index) => {
    addPlayer(model, { name: `S${index}`, firstName: 'X', rank });
  });

  pairRound(model, 1);
  for (const game of gamesForRound(model, 1)) {
    const white = model.players.find((player) => player.key === game.white);
    const black = model.players.find((player) => player.key === game.black);
    game.result = rankValue(white.rank) >= rankValue(black.rank) ? RESULT_WHITE_WINS : RESULT_BLACK_WINS;
  }

  pairRound(model, 2);
  const before = computeStandings(model, 1);
  for (const game of gamesForRound(model, 2)) {
    const whiteWins = before.byKey.get(game.white).nbwX2;
    const blackWins = before.byKey.get(game.black).nbwX2;
    assert.equal(whiteWins, blackWins, `board ${game.table} mixes ${whiteWins} and ${blackWins} wins`);
  }
});

test('handicap stones follow rank difference, threshold and correction', () => {
  const model = createTournament({
    general: { name: 'Handicap', numberOfRounds: '5', genMMBar: '4D' },
    handicap: { hdBasedOnMMS: 'false', hdNoHdRankThreshold: '1D', hdCorrection: '1', hdCeiling: '9' },
  });
  const strong = addPlayer(model, { name: 'Strong', firstName: 'A', rank: '1K' });
  const weak = addPlayer(model, { name: 'Weak', firstName: 'B', rank: '5K' });
  const dan = addPlayer(model, { name: 'Dan', firstName: 'C', rank: '1D' });

  assert.equal(computeHandicap(model, strong, weak, 0, 0), 3, '4 ranks apart, minus correction 1');
  assert.equal(computeHandicap(model, dan, weak, 0, 0), 0, 'no handicap at or above the threshold');
});

test('handicap games give White to the stronger player', () => {
  const model = createTournament({
    general: { name: 'Handicap board', numberOfRounds: '5', genMMBar: '4D' },
    handicap: { hdBasedOnMMS: 'false', hdNoHdRankThreshold: '1D', hdCorrection: '1', hdCeiling: '9' },
  });
  addPlayer(model, { name: 'Strong', firstName: 'A', rank: '1K' });
  addPlayer(model, { name: 'Weak', firstName: 'B', rank: '5K' });
  pairRound(model, 1);

  const game = gamesForRound(model, 1)[0];
  assert.equal(game.handicap, '3');
  assert.equal(model.players.find((player) => player.key === game.white).rank, '1K');
});

test('category mixing is avoided when the scores are equal', () => {
  const model = createTournament({
    general: {
      name: 'Categories',
      numberOfRounds: '5',
      genMMBar: '30K',
      genMMFloor: '30K',
      genMMZero: '30K',
      numberOfCategories: '2',
    },
  });
  ensureCategories(model, 2);
  model.params.categories[0].lowerLimit = '1D';
  model.params.categories[1].lowerLimit = '5K';
  addPlayer(model, { name: 'D1', firstName: 'A', rank: '1D' });
  addPlayer(model, { name: 'K1', firstName: 'B', rank: '1K' });
  addPlayer(model, { name: 'K10', firstName: 'C', rank: '10K' });
  addPlayer(model, { name: 'K12', firstName: 'D', rank: '12K' });

  pairRound(model, 1);
  const categories = new Map(
    model.players.map((player) => [player.key, ['1D', '1K'].includes(player.rank) ? 0 : 1]),
  );
  for (const game of gamesForRound(model, 1)) {
    assert.equal(categories.get(game.white), categories.get(game.black), 'categories should match');
  }
});

test('float history counts draw-ups and draw-downs', () => {
  const model = field(['4D', '3D', '2D', '1D']);
  pairRound(model, 1);
  const floats = computeFloatHistory(model, 2);
  const totals = [...floats.values()].reduce(
    (sum, entry) => ({ du: sum.du + entry.du, dd: sum.dd + entry.dd }),
    { du: 0, dd: 0 },
  );
  assert.equal(totals.du, 2, 'every unequal-score board has one draw-up');
  assert.equal(totals.dd, 2, 'every unequal-score board has one draw-down');
});

test('a 200-player field stays within the performance budget', () => {
  const model = createTournament({ general: { name: 'XL', numberOfRounds: '5' } });
  for (let i = 0; i < 200; i += 1) {
    addPlayer(model, { name: `X${i}`, firstName: 'Y', rank: `${1 + (i % 20)}K` });
  }
  const started = Date.now();
  const result = pairRound(model, 1);
  const elapsed = Date.now() - started;
  assert.equal(result.games.length, 100);
  assert.ok(elapsed < 20000, `200-player pairing took ${elapsed}ms`);
});
