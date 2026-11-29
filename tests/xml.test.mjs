import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { parseTournament, serializeTournament } from '../app/js/core/xml.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => fs.readFileSync(path.join(here, 'fixtures', name), 'utf8');

const dom = new JSDOM('');
const impl = { DOMParserImpl: dom.window.DOMParser, XMLSerializerImpl: dom.window.XMLSerializer };

const parse = (text) => parseTournament(text, impl);

test('reads a full tournament file', () => {
  const model = parse(fixture('sample-tournament.xml'));
  assert.equal(model.meta.dataVersion, '201');
  assert.equal(model.params.general.name, 'Test Open');
  assert.equal(model.params.general.numberOfRounds, '5');
  assert.equal(model.params.general.komi, '7.5');
  assert.equal(model.players.length, 6);
  assert.equal(model.games.length, 3);
  assert.equal(model.byes.length, 1);

  const remi = model.players.find((player) => player.firstName === 'Remi');
  assert.equal(remi.key, 'VANNIERREMI');
  assert.equal(remi.rank, '2D');
  assert.equal(remi.rating, '2153');
  assert.equal(remi.egfPin, '10598830');

  const cjk = model.players.find((player) => player.name === '马');
  assert.equal(cjk.key, '马超');
  assert.equal(cjk.firstName, '超');

  assert.equal(model.games[0].white, 'VANNIERREMI');
  assert.equal(model.games[0].result, 'RESULT_WHITEWINS');
  assert.deepEqual(
    model.params.placement.map((criterion) => criterion.name),
    ['MMS', 'SOSM', 'SOSOSM', 'DC', 'NBW', 'NULL'],
  );
  assert.equal(model.players.find((p) => p.key === '马雪艳').grade, '12K');
});

test('writes a file that parses back to the same model', () => {
  const original = parse(fixture('sample-tournament.xml'));
  const written = serializeTournament(original);
  assert.match(written, /^<\?xml version="1\.0" encoding="UTF-8"/);
  assert.match(written, /<Tournament /);
  assert.match(written, /<Player /);

  const reparsed = parse(written);
  assert.deepEqual(reparsed, original);
});

test('round-trips the real upstream file with zero players', () => {
  const original = parse(fixture('real-shortname.xml'));
  assert.equal(original.players.length, 0);
  assert.equal(original.params.general.name, 'Tournament name');
  assert.equal(original.params.pairing.paiBaBalanceWB, '1000000');

  const reparsed = parse(serializeTournament(original));
  assert.deepEqual(reparsed, original);
});

test('preserves unknown attributes and sections', () => {
  const text = fixture('sample-tournament.xml')
    .replace('firstName="Luc"', 'firstName="Luc" dataVendorField="keep-me"')
    .replace('</Players>', '</Players>\n<ClubsGroups><ClubsGroup name="C"><Club name="31Ba"/></ClubsGroup></ClubsGroups>');

  const model = parse(text);
  const luc = model.players.find((player) => player.firstName === 'Luc');
  assert.equal(luc.extra.dataVendorField, 'keep-me');
  assert.equal(model.unknown.length, 1);
  assert.equal(model.unknown[0].tag, 'ClubsGroups');

  const written = serializeTournament(model);
  assert.match(written, /dataVendorField="keep-me"/);
  assert.match(written, /<ClubsGroups>/);
  assert.match(written, /<Club name="31Ba"\/>/);
});

test('keeps team sections and parameters', () => {
  const model = parse(fixture('sample-tournament.xml'));
  model.teams.push({
    teamNumber: 1,
    teamName: 'France',
    extra: {},
    boards: [{ round: 1, board: 1, player: 'VANNIERREMI', extra: {} }],
  });
  model.team.placement = [{ name: 'TEAMP', number: '1', extra: {} }];
  model.team.general = { teamSize: '4' };

  const written = serializeTournament(model);
  assert.match(written, /<TeamTournamentParameterSet>/);
  assert.match(written, /<Team teamName="France" teamNumber="1">/);
  assert.match(written, /<Board boardNumber="1" player="VANNIERREMI" roundNumber="1"\/>/);
  assert.deepEqual(parse(written).teams, model.teams);
});

test('rejects malformed and non-tournament documents', () => {
  assert.throws(() => parse('<not-a-tournament/>'), /Expected a <Tournament> root/);
  assert.throws(() => parse('<Tournament><Players></Tournament>'), /Not well-formed XML/);
});

test('accepts an empty tournament', () => {
  const model = parse('<Tournament dataVersion="200"><Players/><Games/></Tournament>');
  assert.equal(model.players.length, 0);
  const reparsed = parse(serializeTournament(model));
  assert.equal(reparsed.meta.dataVersion, '200');
});

test('tournament system survives a write/read cycle', () => {
  const model = parse(fixture('sample-tournament.xml'));
  assert.equal(model.system, 'MACMAHON');

  model.system = 'SWISS';
  const written = serializeTournament(model);
  assert.match(written, /ogSystem="SWISS"/);
  assert.equal(parse(written).system, 'SWISS');
});
