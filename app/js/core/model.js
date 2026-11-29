import { isValidRank, isValidRating } from './ranks.js';

/**
 * Tournament domain model.
 *
 * The model mirrors the OpenGotha file format closely, but with the fields
 * that need semantics (round numbers, tables) as numbers and everything else
 * kept as strings. Unknown attributes and elements are carried along so a
 * read → write cycle never loses data.
 */

export const PARTICIPATION_BITS = 20;

export const RESULT_UNKNOWN = 'RESULT_UNKNOWN';
export const RESULT_WHITE_WINS = 'RESULT_WHITEWINS';
export const RESULT_BLACK_WINS = 'RESULT_BLACKWINS';
export const RESULT_BOTH_WIN = 'RESULT_BOTHWIN';

export const DEFAULT_GENERAL = {
  name: 'New tournament',
  shortName: '',
  location: '',
  director: '',
  beginDate: today(),
  endDate: today(),
  numberOfRounds: '5',
  numberOfCategories: '1',
  size: '19',
  komi: '7.5',
  basicTime: '60',
  complementaryTimeSystem: 'STDBYOYOMI',
  stdByoYomiTime: '30',
  nbMovesCanTime: '15',
  canByoYomiTime: '300',
  fischerTime: '10',
  bInternet: 'false',
  genMMBar: '4D',
  genMMFloor: '20K',
  genMMZero: '30K',
  genNBW2ValueAbsent: '0',
  genNBW2ValueBye: '1',
  genMMS2ValueAbsent: '1',
  genMMS2ValueBye: '1',
  genRoundDownNBWMMS: 'true',
  genCountNotPlayedGamesAsHalfPoint: 'false',
};

export const DEFAULT_HANDICAP = {
  hdBasedOnMMS: 'true',
  hdNoHdRankThreshold: '1D',
  hdCorrection: '1',
  hdCeiling: '9',
};

export const DEFAULT_PAIRING = {
  paiStandardNX1Factor: '0.5',
  paiBaAvoidDuplGame: '500000000000000',
  paiBaRandom: '0',
  paiBaDeterministic: 'true',
  paiBaBalanceWB: '1000',
  paiMaAvoidMixingCategories: '20000000000000',
  paiMaMinimizeScoreDifference: '100000000000',
  paiMaDUDDWeight: '100000000',
  paiMaCompensateDUDD: 'true',
  paiMaDUDDUpperMode: 'MID',
  paiMaDUDDLowerMode: 'MID',
  paiMaMaximizeSeeding: '5000000',
  paiMaLastRoundForSeedSystem1: '2',
  paiMaSeedSystem1: 'SPLITANDRANDOM',
  paiMaSeedSystem2: 'SPLITANDFOLD',
  paiMaAdditionalPlacementCritSystem1: 'RATING',
  paiMaAdditionalPlacementCritSystem2: 'NULL',
  paiSeBarThresholdActive: 'true',
  paiSeRankThreshold: '4D',
  paiSeNbWinsThresholdActive: 'true',
  paiSeDefSecCrit: '100000000000',
  paiSeMinimizeHandicap: '0',
  paiSeAvoidSameGeo: '100000000000',
  paiSePreferMMSDiffRatherThanSameCountry: '1',
  paiSePreferMMSDiffRatherThanSameClub: '3',
};

export const DEFAULT_DP = {
  playerSortType: 'name',
  gameFormat: 'full',
  showPlayerGrade: 'true',
  showPlayerCountry: 'false',
  showPlayerClub: 'true',
  showByePlayer: 'true',
  showNotPairedPlayers: 'true',
  showNotParticipatingPlayers: 'false',
  showNotFinallyRegisteredPlayers: 'false',
  displayNPPlayers: 'false',
  displayNumCol: 'true',
  displayPlCol: 'true',
  displayCoCol: 'true',
  displayClCol: 'true',
  displayIndGamesInMatches: 'true',
};

export const DEFAULT_PUBLISH = {
  print: 'true',
  exportToLocalFile: 'true',
  htmlAutoScroll: 'false',
};

export const DEFAULT_PLACEMENT = [
  { name: 'MMS', number: '1' },
  { name: 'SOSM', number: '2' },
  { name: 'SOSOSM', number: '3' },
  { name: 'DC', number: '4' },
  { name: 'NBW', number: '5' },
  { name: 'NULL', number: '6' },
];

export const DEFAULT_TEAM_GENERAL = { teamSize: '4' };

export function nowStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

export function newTournamentId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `og-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function today(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function createTournament(overrides = {}) {
  return {
    system: overrides.system === 'SWISS' ? 'SWISS' : 'MACMAHON',
    meta: {
      dataVersion: '201',
      ogTournamentId: newTournamentId(),
      externalIPAddress: '127.0.0.1',
      runningMode: '---',
      fullVersionNumber: '3.52.03-web',
      saveDT: nowStamp(),
      extra: {},
      ...(overrides.meta || {}),
    },
    params: {
      general: { ...DEFAULT_GENERAL, ...(overrides.general || {}) },
      handicap: { ...DEFAULT_HANDICAP, ...(overrides.handicap || {}) },
      pairing: { ...DEFAULT_PAIRING, ...(overrides.pairing || {}) },
      dp: { ...DEFAULT_DP, ...(overrides.dp || {}) },
      publish: { ...DEFAULT_PUBLISH, ...(overrides.publish || {}) },
      placement: (overrides.placement || DEFAULT_PLACEMENT).map((c, i) => ({
        name: c.name,
        number: String(c.number ?? i + 1),
        extra: c.extra || {},
      })),
      categories: (overrides.categories || []).map((c) => ({ ...c })),
      unknown: [],
    },
    team: {
      general: { ...DEFAULT_TEAM_GENERAL, ...((overrides.team && overrides.team.general) || {}) },
      placement: ((overrides.team && overrides.team.placement) || []).map((c) => ({ ...c })),
      extra: {},
    },
    players: [],
    games: [],
    byes: [],
    teams: [],
    unknown: [],
    diagnostics: [],
  };
}

/* ------------------------------------------------------------------ players */

export function playerKey(name, firstName) {
  // OpenGotha removes spaces before upper-casing (Player.computeKeyString).
  return `${String(name ?? '')}${String(firstName ?? '')}`.replace(/\s+/g, '').toUpperCase();
}

/* ------------------------------------------------------------------ results */

export const GAME_RESULTS = [
  { value: RESULT_WHITE_WINS, label: 'White wins', short: 'W' },
  { value: RESULT_BLACK_WINS, label: 'Black wins', short: 'B' },
  { value: 'RESULT_EQUAL', label: 'Draw', short: '=' },
  { value: RESULT_BOTH_WIN, label: 'Both win', short: 'WW' },
  { value: 'RESULT_BOTHLOSE', label: 'Both lose', short: 'LL' },
  { value: RESULT_UNKNOWN, label: 'Not played yet', short: '?' },
];

/** Strip the _BYDEF suffix used for forfeited games. */
export function baseResult(result) {
  return String(result || '').replace(/_BYDEF$/, '');
}

/** Points on OpenGotha's half-point scale: win = 2, draw = 1, loss = 0. */
export function pointsFor(result, isWhite) {
  const base = baseResult(result);
  switch (base) {
    case RESULT_WHITE_WINS:
      return isWhite ? 2 : 0;
    case RESULT_BLACK_WINS:
      return isWhite ? 0 : 2;
    case 'RESULT_EQUAL':
      return 1;
    case RESULT_BOTH_WIN:
      return 2;
    case 'RESULT_BOTHLOSE':
      return 0;
    default:
      return null;
  }
}

export function makePlayer(data = {}) {
  const name = String(data.name ?? '').trim();
  const firstName = String(data.firstName ?? '').trim();
  return {
    key: data.key || playerKey(name, firstName),
    name,
    firstName,
    country: data.country ?? '',
    club: data.club ?? '',
    egfPin: data.egfPin ?? '',
    ffgLicence: data.ffgLicence ?? '',
    ffgLicenceStatus: data.ffgLicenceStatus ?? '',
    agaId: data.agaId ?? '',
    agaExpirationDate: data.agaExpirationDate ?? '',
    rank: data.rank ?? '30K',
    grade: data.grade ?? '',
    rating: data.rating ?? '0',
    ratingOrigin: data.ratingOrigin ?? 'INI',
    smmsCorrection: data.smmsCorrection ?? '0',
    participating: data.participating ?? '1'.repeat(PARTICIPATION_BITS),
    registeringStatus: data.registeringStatus ?? 'FIN',
    extra: data.extra || {},
  };
}

export function findPlayer(model, key) {
  return model.players.find((player) => player.key === key) || null;
}

export function uniqueKey(model, base, ignoreKey = null) {
  const baseKey = String(base || 'PLAYER').toUpperCase();
  const taken = new Set(model.players.filter((p) => p.key !== ignoreKey).map((p) => p.key));
  if (!taken.has(baseKey)) return baseKey;
  let suffix = 2;
  while (taken.has(`${baseKey}${suffix}`)) suffix += 1;
  return `${baseKey}${suffix}`;
}

export function addPlayer(model, data) {
  const key = uniqueKey(model, playerKey(data.name, data.firstName));
  const player = makePlayer({ ...data, key });
  model.players.push(player);
  return player;
}

/**
 * Update a player. Renaming also rewrites every game, bye and team board that
 * referenced the old key, so the file stays consistent.
 */
export function updatePlayer(model, oldKey, patch) {
  const player = findPlayer(model, oldKey);
  if (!player) throw new Error(`Unknown player: ${oldKey}`);

  const nextName = patch.name !== undefined ? String(patch.name).trim() : player.name;
  const nextFirst = patch.firstName !== undefined ? String(patch.firstName).trim() : player.firstName;
  const nameChanged = nextName !== player.name || nextFirst !== player.firstName;
  const nextKey = nameChanged ? uniqueKey(model, playerKey(nextName, nextFirst), oldKey) : oldKey;

  Object.assign(player, patch, { name: nextName, firstName: nextFirst, key: nextKey });
  if (patch.extra) player.extra = { ...player.extra, ...patch.extra };

  if (nextKey !== oldKey) {
    for (const game of model.games) {
      if (game.white === oldKey) game.white = nextKey;
      if (game.black === oldKey) game.black = nextKey;
    }
    for (const bye of model.byes) {
      if (bye.player === oldKey) bye.player = nextKey;
    }
    for (const team of model.teams) {
      for (const board of team.boards) {
        if (board.player === oldKey) board.player = nextKey;
      }
    }
  }
  return player;
}

export function removePlayer(model, key) {
  const gamesBefore = model.games.length;
  model.players = model.players.filter((player) => player.key !== key);
  model.games = model.games.filter((game) => game.white !== key && game.black !== key);
  model.byes = model.byes.filter((bye) => bye.player !== key);
  for (const team of model.teams) {
    team.boards = team.boards.filter((board) => board.player !== key);
  }
  return { removedGames: gamesBefore - model.games.length };
}

/* --------------------------------------------------------------- parameters */

export function roundCount(model) {
  const n = Number(model.params.general.numberOfRounds);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function getParam(model, path) {
  return path.split('.').reduce((node, part) => (node ? node[part] : undefined), model.params);
}

export function setParam(model, path, value) {
  const parts = path.split('.');
  const last = parts.pop();
  const target = parts.reduce((node, part) => node[part], model.params);
  target[last] = value;
}

export function isParticipating(player, round) {
  const bits = String(player.participating || '');
  if (round < 1 || round > bits.length) return true;
  return bits[round - 1] !== '0';
}

export function ensureCategories(model, count) {
  const n = Math.max(0, Math.min(10, Number(count) || 0));
  const defaults = ['1D', '5K', '10K', '15K', '20K'];
  const current = model.params.categories || [];
  if (current.length === n) return current;
  const next = [];
  for (let i = 0; i < n; i += 1) {
    next.push(current[i] || { number: String(i + 1), lowerLimit: defaults[i] || '20K', label: '', extra: {} });
  }
  model.params.categories = next;
  return next;
}

export function setParticipating(player, round, value) {
  const bits = String(player.participating || '').padEnd(PARTICIPATION_BITS, '1').split('');
  if (round >= 1 && round <= PARTICIPATION_BITS) bits[round - 1] = value ? '1' : '0';
  player.participating = bits.join('');
}

export function setGameResult(model, round, table, result) {
  const game = model.games.find((entry) => entry.round === round && entry.table === table);
  if (!game) throw new Error(`No game at round ${round}, table ${table}.`);
  game.result = result;
  return game;
}

/* --------------------------------------------------------------- validation */

export function validate(model) {
  const errors = [];
  const warnings = [];
  const general = model.params.general;

  if (!String(general.name || '').trim()) errors.push('Tournament name is required.');
  const rounds = roundCount(model);
  if (rounds < 1 || rounds > 20) errors.push('Number of rounds must be between 1 and 20.');
  if (!general.beginDate) errors.push('Begin date is required.');
  if (!general.endDate) errors.push('End date is required.');
  if (general.beginDate && general.endDate && general.beginDate > general.endDate) {
    errors.push('Begin date must not be after the end date.');
  }
  if (general.komi !== '' && !Number.isFinite(Number(general.komi))) {
    errors.push('Komi must be a number.');
  }
  if (!['9', '13', '19'].includes(String(general.size))) {
    warnings.push('Board size is unusual (expected 9, 13 or 19).');
  }
  if (!isValidRank(general.genMMBar)) errors.push(`McMahon bar "${general.genMMBar}" is not a valid rank.`);
  if (!isValidRank(general.genMMFloor)) errors.push(`McMahon floor "${general.genMMFloor}" is not a valid rank.`);
  if (!isValidRank(general.genMMZero)) errors.push(`McMahon zero "${general.genMMZero}" is not a valid rank.`);

  const seenKeys = new Set();
  const seenPins = new Map();
  for (const player of model.players) {
    const label = `${player.firstName} ${player.name}`.trim() || '(unnamed)';
    if (!player.name.trim()) errors.push(`Player ${label}: family name is required.`);
    if (!player.firstName.trim()) errors.push(`Player ${label}: given name is required.`);
    if (!isValidRank(player.rank)) errors.push(`Player ${label}: invalid rank "${player.rank}".`);
    if (!isValidRating(player.rating)) errors.push(`Player ${label}: rating must be an integer.`);
    if (seenKeys.has(player.key)) errors.push(`Duplicate player key "${player.key}".`);
    seenKeys.add(player.key);

    if (player.egfPin) {
      if (seenPins.has(player.egfPin)) {
        warnings.push(`EGF PIN ${player.egfPin} is used by ${label} and ${seenPins.get(player.egfPin)}.`);
      } else {
        seenPins.set(player.egfPin, label);
      }
      if (!/^\d{5,10}$/.test(player.egfPin)) warnings.push(`Player ${label}: EGF PIN looks unusual.`);
    }
    if (String(player.participating || '').length < rounds) {
      warnings.push(`Player ${label}: participation bitmap is shorter than the tournament.`);
    }
  }

  const tables = new Set();
  for (const game of model.games) {
    const label = `Round ${game.round}, table ${game.table}`;
    if (!(game.round >= 1 && game.round <= rounds)) errors.push(`${label}: round outside 1–${rounds}.`);
    if (!game.white || !game.black) errors.push(`${label}: both players are required.`);
    if (game.white && game.white === game.black) errors.push(`${label}: a player cannot play themself.`);
    if (game.white && !findPlayer(model, game.white)) errors.push(`${label}: white player "${game.white}" is not registered.`);
    if (game.black && !findPlayer(model, game.black)) errors.push(`${label}: black player "${game.black}" is not registered.`);
    const tableKey = `${game.round}:${game.table}`;
    if (tables.has(tableKey)) errors.push(`${label}: table number is duplicated in this round.`);
    tables.add(tableKey);
  }

  return { errors, warnings };
}
/** Round-trip helper: deep clone that is safe for structuredClone-less environments. */
export function cloneModel(model) {
  return JSON.parse(JSON.stringify(model));
}
