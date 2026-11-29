import blossom from '../vendor/blossom.js';
import { computeStandings, colourHistory, categoryOf } from './standings.js';
import { rankToInt } from './ranks.js';
import { roundCount, isParticipating, setParticipating, RESULT_UNKNOWN } from './model.js';

/**
 * Pairing engine: MacMahon and Swiss.
 *
 * Both systems are expressed as a weighted matching. The difference is the
 * score used for grouping (McMahon score vs number of wins) and how hard the
 * engine pushes players towards the same score.
 *
 * Weights (higher is better, base 1e9):
 *   - repeat of an earlier game                         4e8
 *   - score difference                                 2e6/pt (MacMahon)
 *                                                      8e6/pt (Swiss)
 *   - mixing categories                                   6e6 (if enabled)
 *   - colour clash                                      1.5e5
 *   - same club                                           5e4
 *   - DUDD float imbalance                                6e4 per prior float
 *   - deterministic tie-break                             0…999
 */

const MAX_FIELD = 400;
const BASE_WEIGHT = 1_000_000_000;

export function gamesForRound(model, round) {
  return model.games.filter((game) => game.round === round);
}

export function byesForRound(model, round) {
  return model.byes.filter((bye) => bye.round === round);
}

export function roundHasPairing(model, round) {
  return gamesForRound(model, round).length > 0;
}

export function nextRound(model) {
  const total = roundCount(model);
  for (let round = 1; round <= total; round += 1) {
    if (!roundHasPairing(model, round)) return round;
  }
  return total;
}

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function hash32(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function colourPreference(history, key) {
  const entry = history.get(key) || { white: 0, black: 0 };
  return { white: entry.white, black: entry.black, pref: entry.black - entry.white };
}

function pickBye(players, standings, previousByes, isSwiss) {
  const scoreOf = (player) => {
    const row = standings.byKey.get(player.key);
    return row ? (isSwiss ? row.nbwX2 : row.mmsX2) : 0;
  };
  const sorted = [...players].sort((a, b) => {
    const sa = scoreOf(a);
    const sb = scoreOf(b);
    if (sa !== sb) return sa - sb;
    const ra = rankToInt(a.rank);
    const rb = rankToInt(b.rank);
    if (ra !== rb) return ra - rb;
    return a.key.localeCompare(b.key);
  });
  return sorted.find((player) => !previousByes.has(player.key)) || sorted[0];
}

/** Draw-ups / draw-downs per player over the rounds played so far. */
export function computeFloatHistory(model, beforeRound) {
  const counts = new Map();
  const ensure = (key) => {
    if (!counts.has(key)) counts.set(key, { du: 0, dd: 0 });
    return counts.get(key);
  };

  for (let round = 1; round < beforeRound; round += 1) {
    const standings = computeStandings(model, round - 1);
    for (const game of gamesForRound(model, round)) {
      if (!game.white || !game.black) continue;
      const whiteScore = standings.byKey.get(game.white)?.mmsX2 ?? 0;
      const blackScore = standings.byKey.get(game.black)?.mmsX2 ?? 0;
      if (whiteScore === blackScore) continue;
      const up = whiteScore < blackScore ? game.white : game.black;
      const down = up === game.white ? game.black : game.white;
      ensure(up).du += 1;
      ensure(down).dd += 1;
    }
  }
  return counts;
}

/**
 * Handicap stones for a board. Mirrors the `hd*` parameters:
 * no handicap at or above `hdNoHdRankThreshold`, difference measured in rank
 * (or McMahon score when `hdBasedOnMMS`), reduced by `hdCorrection`, capped by
 * `hdCeiling`.
 */
export function computeHandicap(model, a, b, scoreA, scoreB) {
  const hd = model.params.handicap || {};
  const ceiling = Math.max(0, Number(hd.hdCeiling) || 0);
  const correction = Number(hd.hdCorrection) || 0;
  const threshold = rankToInt(hd.hdNoHdRankThreshold);
  const rankA = rankToInt(a.rank);
  const rankB = rankToInt(b.rank);
  const hasThreshold = Number.isFinite(threshold) && threshold >= -30;

  if (hasThreshold && Math.max(rankA, rankB) >= threshold) return 0;

  const diff = hd.hdBasedOnMMS === 'true' ? Math.abs(scoreA - scoreB) / 2 : Math.abs(rankA - rankB);
  const stones = Math.round(diff - correction);
  return Math.max(0, Math.min(ceiling, stones));
}

/**
 * Pair a round and write games/byes into the model.
 * @returns {{pairs: Array, bye: object|null, games: Array, warnings: string[]}}
 */
export function pairRound(model, round, { force = false } = {}) {
  const total = roundCount(model);
  if (!(round >= 1 && round <= total)) {
    throw new Error(`Round ${round} is outside 1–${total}.`);
  }
  if (roundHasPairing(model, round) && !force) {
    throw new Error(`Round ${round} is already paired.`);
  }

  if (force) {
    model.games = model.games.filter((game) => game.round !== round);
    model.byes = model.byes.filter((bye) => bye.round !== round);
  }

  const isSwiss = model.system === 'SWISS';
  const standings = computeStandings(model, round - 1);
  const scoreOf = (key) => {
    const row = standings.byKey.get(key);
    return row ? (isSwiss ? row.nbwX2 : row.mmsX2) : 0;
  };

  const players = model.players.filter((player) => isParticipating(player, round));
  if (players.length < 2) throw new Error('At least two participating players are required.');
  if (players.length > MAX_FIELD) {
    throw new Error(`Pairing is currently limited to ${MAX_FIELD} players per round.`);
  }

  const previousByes = new Set(model.byes.filter((bye) => bye.round !== round).map((bye) => bye.player));
  let bye = null;
  let field = players;
  if (players.length % 2 === 1) {
    bye = pickBye(players, standings, previousByes, isSwiss);
    field = players.filter((player) => player.key !== bye.key);
  }

  const history = colourHistory(model, round);
  const floats = computeFloatHistory(model, round);
  const played = new Set();
  for (const game of model.games) {
    if (game.round >= round) continue;
    if (game.white && game.black) played.add(pairKey(game.white, game.black));
  }

  const params = model.params;
  const avoidMixingCategories = Number(params.pairing.paiMaAvoidMixingCategories) > 0;
  const scoreWeight = isSwiss ? 8_000_000 : 2_000_000;
  const n = field.length;
  const scores = field.map((player) => scoreOf(player.key));
  const categories = field.map((player) => categoryOf(player, params));
  const seed = hash32(`${params.general.name}|${params.general.shortName}|${round}`);
  const edges = [];

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const a = field[i];
      const b = field[j];
      let penalty = 0;
      if (played.has(pairKey(a.key, b.key))) penalty += 400_000_000;
      penalty += scoreWeight * Math.abs(scores[i] - scores[j]);
      if (avoidMixingCategories && categories[i] !== categories[j]) penalty += 6_000_000;
      if (a.club && b.club && a.club === b.club) penalty += 50_000;

      const ca = colourPreference(history, a.key);
      const cb = colourPreference(history, b.key);
      if ((ca.pref > 0 && cb.pref > 0) || (ca.pref < 0 && cb.pref < 0)) penalty += 150_000;

      // DUDD: penalise repeatedly floating the same player in the same direction.
      if (scores[i] !== scores[j]) {
        const up = scores[i] < scores[j] ? i : j;
        const down = up === i ? j : i;
        const fa = floats.get(field[up].key) || { du: 0, dd: 0 };
        const fb = floats.get(field[down].key) || { du: 0, dd: 0 };
        penalty += 60_000 * (fa.du + fb.dd);
      }

      penalty += hash32(`${seed}|${a.key}|${b.key}`) % 1000;
      edges.push([i, j, BASE_WEIGHT - penalty]);
    }
  }

  const mate = blossom(edges, true);
  const pairs = [];
  for (let i = 0; i < n; i += 1) {
    const j = mate[i];
    if (j > i) pairs.push([field[i], field[j]]);
  }
  if (pairs.length !== n / 2) {
    throw new Error('The matching engine could not pair the whole field.');
  }

  const coloured = pairs
    .map(([a, b]) => {
      const ca = colourPreference(history, a.key);
      const cb = colourPreference(history, b.key);
      let white;
      let black;
      if (ca.pref > cb.pref) {
        [white, black] = [a, b];
      } else if (cb.pref > ca.pref) {
        [white, black] = [b, a];
      } else if (rankToInt(a.rank) >= rankToInt(b.rank)) {
        [white, black] = [a, b];
      } else {
        [white, black] = [b, a];
      }

      const handicap = computeHandicap(model, a, b, scoreOf(a.key), scoreOf(b.key));
      if (handicap > 0 && rankToInt(black.rank) > rankToInt(white.rank)) {
        [white, black] = [black, white];
      }

      const average = (scoreOf(a.key) + scoreOf(b.key)) / 2;
      return { white, black, average, handicap };
    })
    .sort((x, y) => y.average - x.average || x.white.key.localeCompare(y.white.key));

  const games = coloured.map((pair, index) => ({
    round,
    table: index + 1,
    white: pair.white.key,
    black: pair.black.key,
    knownColor: 'true',
    handicap: String(pair.handicap),
    result: RESULT_UNKNOWN,
    extra: {},
  }));

  model.games.push(...games);
  if (bye) model.byes.push({ round, player: bye.key, extra: {} });
  for (const player of players) setParticipating(player, round, true);

  const warnings = [];
  for (const game of games) {
    if (played.has(pairKey(game.white, game.black))) {
      warnings.push(`Table ${game.table}: repeat of an earlier game.`);
    }
  }

  const pairsOut = coloured.map((pair, index) => ({
    table: index + 1,
    white: pair.white,
    black: pair.black,
    handicap: pair.handicap,
    whiteScore: scoreOf(pair.white.key),
    blackScore: scoreOf(pair.black.key),
  }));

  return { pairs: pairsOut, bye, games, warnings };
}
