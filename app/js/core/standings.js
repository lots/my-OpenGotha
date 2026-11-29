import { roundCount, pointsFor, isParticipating } from './model.js';
import { rankToInt } from './ranks.js';

/**
 * Standings and McMahon scores.
 *
 * Scores are kept on OpenGotha's half-point scale (win = 2, draw = 1) so that
 * byes and absences (which come from parameters as 0/1/2 half-points) add
 * without rounding. UI formatting divides by two.
 */

export function smms(model, player) {
  const general = model.params.general;
  const zero = rankToInt(general.genMMZero);
  const floor = rankToInt(general.genMMFloor);
  const bar = rankToInt(general.genMMBar);
  const correction = Number(player.smmsCorrection) || 0;

  let value = rankToInt(player.rank) - zero;
  if (Number.isFinite(floor) && value < floor - zero) value = floor - zero;
  if (Number.isFinite(bar) && value > bar - zero) value = bar - zero;
  return value + correction;
}

/** player key -> { white, black } colour history before `round`. */
export function colourHistory(model, round) {
  const stats = new Map();
  const ensure = (key) => {
    if (!stats.has(key)) stats.set(key, { white: 0, black: 0 });
    return stats.get(key);
  };
  for (const game of model.games) {
    if (game.round >= round) continue;
    if (game.white) ensure(game.white).white += 1;
    if (game.black) ensure(game.black).black += 1;
  }
  return stats;
}

function gameIndex(model, uptoRound) {
  const byRound = new Map();
  const byes = new Map();
  const ensureRound = (round) => {
    if (!byRound.has(round)) byRound.set(round, new Map());
    return byRound.get(round);
  };

  for (const game of model.games) {
    if (game.round > uptoRound) continue;
    const entries = ensureRound(game.round);
    if (game.white) entries.set(game.white, { opponent: game.black, isWhite: true, result: game.result });
    if (game.black) entries.set(game.black, { opponent: game.white, isWhite: false, result: game.result });
  }
  for (const bye of model.byes) {
    if (bye.round > uptoRound) continue;
    if (!byes.has(bye.round)) byes.set(bye.round, new Set());
    byes.get(bye.round).add(bye.player);
  }
  return { byRound, byes };
}

export function computeStandings(model, uptoRound = roundCount(model)) {
  const rounds = Math.max(0, Math.min(uptoRound, roundCount(model)));
  const index = gameIndex(model, rounds);
  const general = model.params.general;
  const byeValue = Number(general.genMMS2ValueBye) || 0;
  const absentValue = Number(general.genMMS2ValueAbsent) || 0;

  const rows = new Map();
  for (const player of model.players) {
    const row = {
      key: player.key,
      player,
      start: smms(model, player),
      nbwX2: 0,
      mmsX2: 0,
      sosmX2: 0,
      sossmX2: 0,
      dc: 0,
      opponents: [],
      results: [],
    };

    for (let round = 1; round <= rounds; round += 1) {
      const entry = index.byRound.get(round)?.get(player.key);
      if (entry) {
        const points = pointsFor(entry.result, entry.isWhite);
        if (points === null) continue; // game not played yet
        row.nbwX2 += points;
        if (entry.opponent) row.opponents.push(entry.opponent);
        row.results.push({ round, opponent: entry.opponent, points });
      } else if (index.byes.get(round)?.has(player.key)) {
        row.nbwX2 += byeValue;
      } else if (!isParticipating(player, round)) {
        row.nbwX2 += absentValue;
      }
    }

    row.mmsX2 = 2 * row.start + row.nbwX2;
    rows.set(player.key, row);
  }

  // Opponent-based tie-breakers need every player's MMS first.
  for (const row of rows.values()) {
    row.sosmX2 = row.opponents.reduce((sum, key) => sum + (rows.get(key)?.mmsX2 ?? 0), 0);
  }
  for (const row of rows.values()) {
    row.sossmX2 = row.opponents.reduce((sum, key) => sum + (rows.get(key)?.sosmX2 ?? 0), 0);
  }

  // Direct confrontation among players tied on MMS.
  for (const row of rows.values()) {
    row.dc = row.results.reduce((count, result) => {
      if (result.points !== 2) return count;
      const opponent = rows.get(result.opponent);
      return opponent && opponent.mmsX2 === row.mmsX2 ? count + 1 : count;
    }, 0);
  }

  return { rows, byKey: rows };
}

const CRITERIA = {
  MMS: (row) => row.mmsX2,
  SOSM: (row) => row.sosmX2,
  SOSOSM: (row) => row.sossmX2,
  DC: (row) => row.dc,
  NBW: (row) => row.nbwX2,
  RATING: (row) => Number(row.player.rating) || 0,
  RANK: (row) => rankToInt(row.player.rank),
};

export function categoryOf(player, general) {
  const categories = general?.categories || [];
  if (categories.length <= 1) return 0;
  const rank = rankToInt(player.rank);
  for (let i = 0; i < categories.length; i += 1) {
    const limit = rankToInt(categories[i].lowerLimit);
    if (Number.isFinite(limit) && rank >= limit) return i;
  }
  return categories.length;
}

export function sortStandings(model, rows) {
  const criteria = (model.params.placement || [])
    .map((criterion) => String(criterion.name || '').toUpperCase())
    .filter((name) => name && name !== 'NULL' && (name === 'CAT' || CRITERIA[name]));

  const list = [...rows].map((row) => ({
    ...row,
    __category: categoryOf(row.player, model.params),
  }));

  list.sort((a, b) => {
    for (const name of criteria) {
      let av;
      let bv;
      if (name === 'CAT') {
        av = -a.__category;
        bv = -b.__category;
      } else {
        av = CRITERIA[name](a);
        bv = CRITERIA[name](b);
      }
      if (av !== bv) return bv - av;
    }
    return `${a.player.name} ${a.player.firstName}`.localeCompare(`${b.player.name} ${b.player.firstName}`);
  });

  return list.map((row, index) => ({ ...row, place: index + 1 }));
}

/** "4½" style formatting for half-point values. */
export function formatHalf(value) {
  const whole = Math.trunc(value / 2);
  const half = value % 2 !== 0;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
}
