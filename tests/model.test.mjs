import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTournament,
  addPlayer,
  updatePlayer,
  removePlayer,
  findPlayer,
  makePlayer,
  validate,
  roundCount,
  isParticipating,
  setParticipating,
  playerKey,
} from '../app/js/core/model.js';
import { isValidRank, rankValue, normalizeRank } from '../app/js/core/ranks.js';

test('rank parsing covers dan, kyu, spaces and rejects garbage', () => {
  assert.equal(isValidRank('4K'), true);
  assert.equal(isValidRank(' 1D '), true);
  assert.equal(isValidRank('30K'), true);
  assert.equal(isValidRank('0K'), false);
  assert.equal(isValidRank('10D'), false);
  assert.equal(isValidRank('K4'), false);
  assert.equal(normalizeRank(' 1d '), '1D');
  assert.equal(rankValue('1D'), 1);
  assert.equal(rankValue('4K'), -4);
  assert.ok(rankValue('1D') > rankValue('1K'));
});

test('a new tournament has usable defaults', () => {
  const model = createTournament();
  assert.equal(roundCount(model), 5);
  assert.equal(model.params.general.komi, '7.5');
  assert.equal(model.params.placement.length, 6);
  assert.equal(model.players.length, 0);
  assert.equal(validate(model).errors.length, 0);
});

test('player keys follow OpenGotha concatenation, including CJK', () => {
  assert.equal(playerKey('Vannier', 'Remi'), 'VANNIERREMI');
  assert.equal(playerKey('马', '超'), '马超');
  const model = createTournament();
  const player = addPlayer(model, { name: 'Vannier', firstName: 'Remi', rank: '2D' });
  assert.equal(player.key, 'VANNIERREMI');
  assert.equal(findPlayer(model, 'VANNIERREMI'), player);
});

test('duplicate names receive a suffix instead of colliding', () => {
  const model = createTournament();
  addPlayer(model, { name: 'Martin', firstName: 'Paul' });
  const second = addPlayer(model, { name: 'Martin', firstName: 'Paul' });
  assert.equal(second.key, 'MARTINPAUL2');
});

test('renaming rewrites game, bye and team references', () => {
  const model = createTournament();
  const player = addPlayer(model, { name: 'Old', firstName: 'Name' });
  addPlayer(model, { name: 'Other', firstName: 'Player' });
  model.games.push({ round: 1, table: 1, white: player.key, black: 'OTHERPLAYER', knownColor: 'true', handicap: '0', result: 'RESULT_UNKNOWN', extra: {} });
  model.byes.push({ round: 2, player: player.key, extra: {} });
  model.teams.push({ teamNumber: 1, teamName: 'A', extra: {}, boards: [{ round: 1, board: 1, player: player.key, extra: {} }] });

  updatePlayer(model, player.key, { name: 'New', firstName: 'Person' });
  assert.equal(findPlayer(model, 'NEWPERSON').name, 'New');
  assert.equal(model.games[0].white, 'NEWPERSON');
  assert.equal(model.byes[0].player, 'NEWPERSON');
  assert.equal(model.teams[0].boards[0].player, 'NEWPERSON');
});

test('removing a player removes their games and byes', () => {
  const model = createTournament();
  const a = addPlayer(model, { name: 'A', firstName: 'One' });
  const b = addPlayer(model, { name: 'B', firstName: 'Two' });
  model.games.push({ round: 1, table: 1, white: a.key, black: b.key, knownColor: 'true', handicap: '0', result: 'RESULT_UNKNOWN', extra: {} });
  model.byes.push({ round: 2, player: a.key, extra: {} });

  const result = removePlayer(model, a.key);
  assert.equal(result.removedGames, 1);
  assert.equal(model.players.length, 1);
  assert.equal(model.games.length, 0);
  assert.equal(model.byes.length, 0);
});

test('validation reports real problems', () => {
  const model = createTournament({ general: { name: '' } });
  model.params.general.beginDate = '2024-05-02';
  model.params.general.endDate = '2024-05-01';
  addPlayer(model, { name: '', firstName: 'Nobody', rank: 'XX' });
  const { errors } = validate(model);
  const text = errors.join('\n');
  assert.match(text, /Tournament name is required/);
  assert.match(text, /Begin date must not be after/);
  assert.match(text, /invalid rank/);
});

test('participation bitmap can be toggled per round', () => {
  const player = makePlayer({ name: 'A', firstName: 'B' });
  assert.equal(isParticipating(player, 1), true);
  setParticipating(player, 3, false);
  assert.equal(isParticipating(player, 3), false);
  assert.equal(isParticipating(player, 4), true);
});
