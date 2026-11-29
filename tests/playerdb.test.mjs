import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseEgf,
  parseFfg,
  parseAga,
  parsePlayerDatabase,
  detectFormat,
  searchRecords,
  existingIndex,
} from '../app/js/core/playerdb.js';
import { createTournament, addPlayer } from '../app/js/core/model.js';

const EGF = `<html><body><pre>
   PIN          Name                              Club     Grade P&D    GoR    NT appearance
 16749645  (undefined) Man_Hai                   XX  xxxx   20k   --    100     1  T130209I
 14986906  Aahs Robert                          SE  Karl    1d   --   2061    31  T200208L
 17033918  Abratis Mathilde                     DE  J      20k   --    100     1  T140315H
 13998017  Abeska David                         CZ  Olo    20k   --    100     1  T030125A
</pre></body></html>`;

const FFG = `#Echelle au 11/01/2021 07:09:39
ABAD Jahin                              -3000 - 2002005 38GJ FR
ABADIA Mickaël                          -1400 - 9728205 94MJ FR
AGATY Wilfried                          -9999 - 9619001 69TJ FR
`;

const AGA = `Aal, Zachary\t15648\tFull\t-20.05711\t7/2/2008\tLIGC\tNY\t1.09198\t8/1/2007
Aarhus, Bob\t9616\tFull\t-21.94348\t1/1/2008\tNOVA\tVA\t0.87341\t11/1/2001
`;

test('EGF list parses fixed-width rows and skips headers', () => {
  const { format, records } = parseEgf(EGF);
  assert.equal(format, 'EGF');
  assert.equal(records.length, 4);
  const man = records[0];
  assert.equal(man.name, 'Man');
  assert.equal(man.firstName, 'Hai');
  assert.equal(man.egfPin, '16749645');
  assert.equal(man.country, 'XX');
  assert.equal(man.rank, '20K');
  assert.equal(man.rating, '100');
  assert.equal(man.ratingOrigin, 'EGF');
});

test('FFG list parses names, licence, club and derived rank', () => {
  const { format, records } = parseFfg(FFG);
  assert.equal(format, 'FFG');
  assert.equal(records.length, 3);
  const jahin = records[0];
  assert.equal(jahin.name, 'ABAD');
  assert.equal(jahin.firstName, 'Jahin');
  assert.equal(jahin.ffgLicence, '2002005');
  assert.equal(jahin.club, '38GJ');
  assert.equal(jahin.country, 'FR');
  assert.equal(jahin.ratingOrigin, 'FFG');
});

test('AGA TSV parses comma-separated names and ids', () => {
  const { format, records } = parseAga(AGA);
  assert.equal(format, 'AGA');
  assert.equal(records.length, 2);
  const zachary = records[0];
  assert.equal(zachary.name, 'Aal');
  assert.equal(zachary.firstName, 'Zachary');
  assert.equal(zachary.agaId, '15648');
  assert.equal(zachary.country, 'US');
  assert.equal(zachary.club, 'LIGC');
});

test('format detection recognises all three lists', () => {
  assert.equal(detectFormat(EGF), 'EGF');
  assert.equal(detectFormat(FFG), 'FFG');
  assert.equal(detectFormat(AGA), 'AGA');
});

test('parsePlayerDatabase trusts the file name, then sniffs', () => {
  const byName = parsePlayerDatabase(AGA, { fileName: 'tdlista.txt' });
  assert.equal(byName.format, 'AGA');
  const sniffed = parsePlayerDatabase(EGF, { fileName: 'mystery.txt' });
  assert.equal(sniffed.format, 'EGF');
  assert.throws(() => parsePlayerDatabase('hello world', { fileName: 'x.txt' }), /Unrecognised/);
});

test('fuzzy search matches name, club and PIN', () => {
  const { records } = parseEgf(EGF);
  const byName = searchRecords(records, 'abeska');
  assert.equal(byName.length, 1);
  assert.equal(byName[0].name, 'Abeska');

  const byClub = searchRecords(records, 'olo');
  assert.equal(byClub.length, 1);

  const byPin = searchRecords(records, '14986906');
  assert.equal(byPin.length, 1);
  assert.equal(byPin[0].name, 'Aahs');
});

test('existingIndex detects duplicates by key and federation id', () => {
  const model = createTournament();
  addPlayer(model, { name: 'Aahs', firstName: 'Robert', egfPin: '14986906' });
  addPlayer(model, { name: 'Abeska', firstName: 'David', egfPin: '' });

  const index = existingIndex(model);
  const { records } = parseEgf(EGF);
  assert.equal(index.has(records[0]), false, 'new player');
  assert.equal(index.has(records[1]), true, 'same EGF PIN');
  assert.equal(index.has(records[3]), true, 'same key');
});

test('a 20k-player EGF list parses and searches within the budget', () => {
  const lines = ['<pre>'];
  for (let i = 0; i < 20000; i += 1) {
    const pin = 10000000 + i;
    lines.push(
      ` ${pin}  Player${i} Test_${i}                   XX  xxxx   10k   --   1500     3  T200101A`,
    );
  }
  lines.push('</pre>');
  const text = lines.join('\n');

  const started = Date.now();
  const { records } = parseEgf(text);
  const parseMs = Date.now() - started;
  assert.equal(records.length, 20000);
  assert.ok(parseMs < 3000, `parsing took ${parseMs}ms`);

  const searchStart = Date.now();
  const found = searchRecords(records, 'player19999');
  const searchMs = Date.now() - searchStart;
  assert.equal(found.length, 1);
  assert.ok(searchMs < 1000, `search took ${searchMs}ms`);
});
