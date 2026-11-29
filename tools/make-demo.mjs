/**
 * Generates a demo tournament for screenshots and manual testing.
 * Run from webapp/: node tools/make-demo.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createTournament, addPlayer, findPlayer, setGameResult, ensureCategories, RESULT_WHITE_WINS, RESULT_BLACK_WINS } from '../app/js/core/model.js';
import { pairRound, gamesForRound } from '../app/js/core/pairing.js';
import { rankToInt } from '../app/js/core/ranks.js';
import { serializeTournament } from '../app/js/core/xml.js';

const roster = [
  ['Vannier', 'Luc', '3D', '31Ba', 'FR'],
  ['Müller', 'Anna', '1D', '35Re', 'DE'],
  ['马', '超', '2D', 'Beijing', 'CN'],
  ['Dubois', 'Marie', '1K', '75Pa', 'FR'],
  ['Tanaka', 'Kenji', '2K', 'Tokyo', 'JP'],
  ['Rossi', 'Luca', '3K', 'Milano', 'IT'],
  ['Garcia', 'Ana', '5K', 'Madrid', 'ES'],
  ['Nowak', 'Piotr', '6K', 'Kraków', 'PL'],
  ['Kowalski', 'Ewa', '8K', 'Kraków', 'PL'],
  ['陈', '静', '10K', 'Shanghai', 'CN'],
  ['Silva', 'João', '12K', 'Lisboa', 'PT'],
  ['Novak', 'Jan', '15K', 'Praha', 'CZ'],
];

const model = createTournament({
  general: {
    name: 'Coupe de la Rentrée',
    shortName: 'CdR2026',
    location: 'Maison des Associations, Paris',
    director: 'M. Dupont',
    beginDate: '2026-09-12',
    endDate: '2026-09-13',
    numberOfRounds: '5',
    numberOfCategories: '3',
    genMMBar: '1D',
    genMMFloor: '20K',
    genMMZero: '30K',
  },
  handicap: {
    hdBasedOnMMS: 'false',
    hdNoHdRankThreshold: '1D',
    hdCorrection: '1',
    hdCeiling: '9',
  },
});

ensureCategories(model, 2);
model.params.categories[0].lowerLimit = '1D';
model.params.categories[1].lowerLimit = '8K';

for (const [name, firstName, rank, club, country] of roster) {
  addPlayer(model, { name, firstName, rank, club, country, rating: String(1800 - rankToInt(rank) * 50) });
}

for (const round of [1, 2]) {
  pairRound(model, round);
  for (const game of gamesForRound(model, round)) {
    const white = findPlayer(model, game.white);
    const black = findPlayer(model, game.black);
    const whiteWins = rankToInt(white.rank) > rankToInt(black.rank);
    setGameResult(model, round, game.table, whiteWins ? RESULT_WHITE_WINS : RESULT_BLACK_WINS);
  }
}

mkdirSync(path.join(process.cwd(), 'data'), { recursive: true });
const target = path.join(process.cwd(), 'data', 'demo-tournament.xml');
writeFileSync(target, serializeTournament(model));
console.log(`demo tournament written to ${target}`);
