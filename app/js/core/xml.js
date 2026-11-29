import { makePlayer, uniqueKey } from './model.js';

/**
 * OpenGotha XML reader/writer (tournament.dtd, dataVersion 200/201).
 *
 * Design rules:
 *  - Known attributes are modelled; everything else is preserved verbatim and
 *    written back, so a read → write cycle does not lose data.
 *  - Attribute order is alphabetical, matching the original writer's output.
 *  - The reader is tolerant: missing players, empty sections and unknown
 *    parameter sets are all accepted.
 */

const META_FIELDS = ['dataVersion', 'externalIPAddress', 'runningMode', 'fullVersionNumber', 'saveDT', 'ogTournamentId'];

const PLAYER_FIELDS = [
  'agaExpirationDate',
  'agaId',
  'club',
  'country',
  'egfPin',
  'ffgLicence',
  'ffgLicenceStatus',
  'firstName',
  'grade',
  'name',
  'participating',
  'rank',
  'rating',
  'ratingOrigin',
  'registeringStatus',
  'smmsCorrection',
];

const GAME_FIELDS = ['blackPlayer', 'handicap', 'knownColor', 'result', 'roundNumber', 'tableNumber', 'whitePlayer'];

const BYE_FIELDS = ['player', 'roundNumber'];
const TEAM_FIELDS = ['teamName', 'teamNumber'];
const BOARD_FIELDS = ['boardNumber', 'player', 'roundNumber'];

/* ---------------------------------------------------------------- DOM helpers */

function childElements(parent, tag) {
  if (!parent) return [];
  const out = [];
  for (const node of parent.children) {
    if (!node.localName) continue;
    if (node.localName === tag) out.push(node);
  }
  return out;
}

function firstChild(parent, tag) {
  return childElements(parent, tag)[0] || null;
}

function attrsOf(element) {
  const out = {};
  if (!element) return out;
  for (const attribute of element.attributes) out[attribute.name] = attribute.value;
  return out;
}

function splitAttrs(element, knownFields) {
  const all = attrsOf(element);
  const known = {};
  const extra = {};
  for (const [name, value] of Object.entries(all)) {
    if (knownFields.includes(name)) known[name] = value;
    else extra[name] = value;
  }
  return { known, extra };
}

function serializeRaw(element, serializer) {
  try {
    return serializer ? serializer.serializeToString(element) : element.outerHTML;
  } catch {
    return '';
  }
}

/* --------------------------------------------------------------------- reader */

export function parseTournament(text, dom = {}) {
  const Parser = dom.DOMParserImpl || globalThis.DOMParser;
  const Serializer = dom.XMLSerializerImpl || globalThis.XMLSerializer;
  if (!Parser) throw new Error('No DOMParser available in this environment.');

  const doc = new Parser().parseFromString(text, 'application/xml');
  const serializer = Serializer ? new Serializer() : null;
  const parseError = doc.getElementsByTagName ? doc.getElementsByTagName('parsererror')[0] : null;
  if (parseError) {
    throw new Error(`Not well-formed XML: ${String(parseError.textContent || '').trim().slice(0, 160)}`);
  }

  const root = doc.documentElement;
  if (!root || root.localName !== 'Tournament') {
    throw new Error(`Expected a <Tournament> root element, found <${root ? root.localName : 'nothing'}>.`);
  }

  const metaSplit = splitAttrs(root, META_FIELDS);
  const ogSystem = metaSplit.extra.ogSystem;
  delete metaSplit.extra.ogSystem;
  const model = {
    system: ogSystem === 'SWISS' ? 'SWISS' : 'MACMAHON',
    meta: { ...metaSplit.known, extra: metaSplit.extra },
    params: {
      general: {},
      handicap: {},
      pairing: {},
      dp: {},
      publish: {},
      placement: [],
      categories: [],
      unknown: [],
    },
    team: { general: {}, placement: [], extra: {} },
    players: [],
    games: [],
    byes: [],
    teams: [],
    unknown: [],
    diagnostics: [],
  };

  // Players
  const playersEl = firstChild(root, 'Players');
  for (const element of childElements(playersEl, 'Player')) {
    const { known, extra } = splitAttrs(element, PLAYER_FIELDS);
    const player = makePlayer(known);
    player.extra = extra;
    const resolved = uniqueKey({ players: model.players }, player.key);
    if (resolved !== player.key) {
      model.diagnostics.push(`Duplicate player key "${player.key}" renamed to "${resolved}".`);
      player.key = resolved;
    }
    model.players.push(player);
  }

  // Games
  const gamesEl = firstChild(root, 'Games');
  for (const element of childElements(gamesEl, 'Game')) {
    const { known, extra } = splitAttrs(element, GAME_FIELDS);
    model.games.push({
      round: Number(known.roundNumber) || 0,
      table: Number(known.tableNumber) || 0,
      white: known.whitePlayer || '',
      black: known.blackPlayer || '',
      knownColor: known.knownColor ?? 'true',
      handicap: known.handicap ?? '0',
      result: known.result ?? 'RESULT_UNKNOWN',
      extra,
    });
  }

  // Byes
  const byesEl = firstChild(root, 'ByePlayers');
  for (const element of childElements(byesEl, 'ByePlayer')) {
    const { known, extra } = splitAttrs(element, BYE_FIELDS);
    model.byes.push({ round: Number(known.roundNumber) || 0, player: known.player || '', extra });
  }

  // Teams
  const teamsEl = firstChild(root, 'Teams');
  for (const element of childElements(teamsEl, 'Team')) {
    const { known, extra } = splitAttrs(element, TEAM_FIELDS);
    const boards = childElements(element, 'Board').map((boardElement) => {
      const board = splitAttrs(boardElement, BOARD_FIELDS);
      return {
        round: Number(board.known.roundNumber) || 0,
        board: Number(board.known.boardNumber) || 0,
        player: board.known.player || '',
        extra: board.extra,
      };
    });
    model.teams.push({
      teamNumber: Number(known.teamNumber) || 0,
      teamName: known.teamName || '',
      boards,
      extra,
    });
  }

  // Tournament parameters
  const paramsEl = firstChild(root, 'TournamentParameterSet');
  if (paramsEl) {
    for (const element of paramsEl.children) {
      switch (element.localName) {
        case 'GeneralParameterSet':
          model.params.general = attrsOf(element);
          model.params.categories = childElements(firstChild(element, 'Categories'), 'Category').map((category) => {
            const { known, extra } = splitAttrs(category, ['number', 'lowerLimit']);
            return { ...known, label: category.textContent.trim(), extra };
          });
          break;
        case 'HandicapParameterSet':
          model.params.handicap = attrsOf(element);
          break;
        case 'PairingParameterSet':
          model.params.pairing = attrsOf(element);
          break;
        case 'DPParameterSet':
          model.params.dp = attrsOf(element);
          break;
        case 'PublishParameterSet':
          model.params.publish = attrsOf(element);
          break;
        case 'PlacementParameterSet':
          model.params.placement = childElements(firstChild(element, 'PlacementCriteria'), 'PlacementCriterion').map(
            (criterion) => {
              const { known, extra } = splitAttrs(criterion, ['name', 'number']);
              return { name: known.name || 'NULL', number: known.number || '1', extra };
            },
          );
          break;
        default: {
          const raw = serializeRaw(element, serializer);
          if (raw) model.params.unknown.push({ tag: element.localName, xml: raw });
        }
      }
    }
  }

  // Team parameters
  const teamParamsEl = firstChild(root, 'TeamTournamentParameterSet');
  if (teamParamsEl) {
    const teamGeneral = firstChild(teamParamsEl, 'TeamGeneralParameterSet');
    if (teamGeneral) model.team.general = attrsOf(teamGeneral);
    const teamPlacement = firstChild(teamParamsEl, 'TeamPlacementParameterSet');
    if (teamPlacement) {
      model.team.placement = childElements(firstChild(teamPlacement, 'PlacementCriteria'), 'PlacementCriterion').map(
        (criterion) => {
          const { known, extra } = splitAttrs(criterion, ['name', 'number']);
          return { name: known.name || 'NULL', number: known.number || '1', extra };
        },
      );
    }
    const teamExtra = splitAttrs(teamParamsEl, []).extra;
    if (Object.keys(teamExtra).length) model.team.extra = teamExtra;
  }

  // Unknown top-level sections (e.g. ClubsGroups)
  const knownTopLevel = new Set([
    'Players',
    'Games',
    'ByePlayers',
    'Teams',
    'TournamentParameterSet',
    'TeamTournamentParameterSet',
  ]);
  for (const element of root.children) {
    if (!element.localName || knownTopLevel.has(element.localName)) continue;
    const raw = serializeRaw(element, serializer);
    if (raw) model.unknown.push({ tag: element.localName, xml: raw });
  }

  return model;
}

/* --------------------------------------------------------------------- writer */

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeText(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function attrString(attributes) {
  return Object.keys(attributes)
    .filter((name) => attributes[name] !== undefined && attributes[name] !== null)
    .sort()
    .map((name) => ` ${name}="${escapeAttr(attributes[name])}"`)
    .join('');
}

function playerAttrs(player) {
  return {
    agaExpirationDate: player.agaExpirationDate,
    agaId: player.agaId,
    club: player.club,
    country: player.country,
    egfPin: player.egfPin,
    ffgLicence: player.ffgLicence,
    ffgLicenceStatus: player.ffgLicenceStatus,
    firstName: player.firstName,
    grade: player.grade,
    name: player.name,
    participating: player.participating,
    rank: player.rank,
    rating: player.rating,
    ratingOrigin: player.ratingOrigin,
    registeringStatus: player.registeringStatus,
    smmsCorrection: player.smmsCorrection,
    ...player.extra,
  };
}

function gameAttrs(game) {
  return {
    blackPlayer: game.black,
    handicap: game.handicap,
    knownColor: game.knownColor,
    result: game.result,
    roundNumber: String(game.round),
    tableNumber: String(game.table),
    whitePlayer: game.white,
    ...game.extra,
  };
}

export function serializeTournament(model) {
  const lines = ['<?xml version="1.0" encoding="UTF-8" standalone="no"?>'];
  const meta = { ...model.meta.extra, ...model.meta };
  delete meta.extra;
  if (model.system === 'SWISS') meta.ogSystem = 'SWISS';
  lines.push(`<Tournament${attrString(meta)}>`);

  if (model.players.length === 0) {
    lines.push('<Players/>');
  } else {
    lines.push('<Players>');
    for (const player of model.players) {
      lines.push(`<Player${attrString(playerAttrs(player))}/>`);
    }
    lines.push('</Players>');
  }

  if (model.games.length === 0) {
    lines.push('<Games/>');
  } else {
    lines.push('<Games>');
    const games = [...model.games].sort((a, b) => a.round - b.round || a.table - b.table);
    for (const game of games) {
      lines.push(`<Game${attrString(gameAttrs(game))}/>`);
    }
    lines.push('</Games>');
  }

  if (model.byes.length > 0) {
    lines.push('<ByePlayers>');
    for (const bye of model.byes) {
      lines.push(
        `<ByePlayer${attrString({ player: bye.player, roundNumber: String(bye.round), ...bye.extra })}/>`,
      );
    }
    lines.push('</ByePlayers>');
  }

  if (model.teams.length > 0) {
    lines.push('<Teams>');
    for (const team of model.teams) {
      lines.push(
        `<Team${attrString({
          teamName: team.teamName,
          teamNumber: String(team.teamNumber),
          ...team.extra,
        })}>`,
      );
      for (const board of team.boards) {
        lines.push(
          `<Board${attrString({
            boardNumber: String(board.board),
            player: board.player,
            roundNumber: String(board.round),
            ...board.extra,
          })}/>`,
        );
      }
      lines.push('</Team>');
    }
    lines.push('</Teams>');
  }

  lines.push('<TournamentParameterSet>');
  const general = model.params.general;
  if (model.params.categories.length === 0) {
    lines.push(`<GeneralParameterSet${attrString(general)}/>`);
  } else {
    lines.push(`<GeneralParameterSet${attrString(general)}>`);
    lines.push('<Categories>');
    for (const category of model.params.categories) {
      const attributes = attrString({ number: category.number, lowerLimit: category.lowerLimit, ...category.extra });
      lines.push(`<Category${attributes}>${escapeText(category.label ?? '')}</Category>`);
    }
    lines.push('</Categories>');
    lines.push('</GeneralParameterSet>');
  }

  lines.push(`<HandicapParameterSet${attrString(model.params.handicap)}/>`);
  if (model.params.placement.length > 0) {
    lines.push('<PlacementParameterSet>');
    lines.push('<PlacementCriteria>');
    for (const criterion of model.params.placement) {
      lines.push(
        `<PlacementCriterion${attrString({
          name: criterion.name,
          number: criterion.number,
          ...criterion.extra,
        })}/>`,
      );
    }
    lines.push('</PlacementCriteria>');
    lines.push('</PlacementParameterSet>');
  }
  lines.push(`<PairingParameterSet${attrString(model.params.pairing)}/>`);
  lines.push(`<DPParameterSet${attrString(model.params.dp)}/>`);
  lines.push(`<PublishParameterSet${attrString(model.params.publish)}/>`);
  for (const unknown of model.params.unknown) lines.push(unknown.xml);
  lines.push('</TournamentParameterSet>');

  if (model.team.placement.length > 0 || model.teams.length > 0) {
    lines.push(`<TeamTournamentParameterSet${attrString(model.team.extra)}>`);
    lines.push(`<TeamGeneralParameterSet${attrString(model.team.general)}/>`);
    lines.push('<TeamPlacementParameterSet>');
    lines.push('<PlacementCriteria>');
    for (const criterion of model.team.placement) {
      lines.push(`<PlacementCriterion${attrString({ name: criterion.name, number: criterion.number })}/>`);
    }
    lines.push('</PlacementCriteria>');
    lines.push('</TeamPlacementParameterSet>');
    lines.push('</TeamTournamentParameterSet>');
  }

  for (const unknown of model.unknown) lines.push(unknown.xml);
  lines.push('</Tournament>');
  return `${lines.join('\n')}\n`;
}
