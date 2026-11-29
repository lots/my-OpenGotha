import { intToRank } from './ranks.js';
import { playerKey } from './model.js';

/**
 * Federation rating-list importers.
 *
 * Formats are taken from the lists OpenGotha ships in `ratinglists/`:
 *  - EGF: HTML page containing a <pre> table; fixed-width columns.
 *  - FFG: "#Echelle …" header, then fixed-width rows.
 *  - AGA: tab-separated rows ("Last, First" + id + …).
 *
 * The lists are snapshots for registration convenience; nothing here is
 * authoritative for ratings.
 */

const EGF_LINE =
  /^\s*(\d{5,10})\s+(.+?)\s{2,}([A-Z]{2})\s+(\S+)\s+(\d{1,2}\s*[kKdD]|\d{1,2}\s*[pP])\s+(\S+)\s+(-?\d+)\s+(\d+)\s*(\S*)\s*$/;

const FFG_LINE =
  /^(.*?)\s+(-?\d+)\s+(\S+)\s+(\S{6,7})\s+(\S{3,4})\s+([A-Z]{2})\s*$/;

const AGA_LINE = /^([^,\t]+),\s*(.*?)\t/;

function splitName(fullName) {
  const clean = String(fullName || '')
    .replace(/\(undefined\)\s*/gi, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const space = clean.indexOf(' ');
  if (space === -1) return { name: clean, firstName: '' };
  return { name: clean.slice(0, space), firstName: clean.slice(space + 1) };
}

/** Professional grades (1p…9p) map to OpenGotha's 7D…9D. */
function normalizeGrade(grade) {
  const text = String(grade || '').trim().toLowerCase();
  const pro = /^(\d{1,2})\s*p$/.exec(text);
  if (pro) {
    const n = Number(pro[1]);
    const rankInt = n <= 3 ? 6 : n <= 6 ? 7 : 8;
    return intToRank(rankInt);
  }
  const kd = /^(\d{1,2})\s*([kd])$/.exec(text);
  if (!kd) return null;
  const n = Number(kd[1]);
  return intToRank(kd[2] === 'd' ? n - 1 : -n);
}

function egfRatingToRank(rating) {
  // GoR is roughly 100 points per rank around the dan/kyu boundary.
  return Math.max(-30, Math.min(8, Math.round((Number(rating) - 1500) / 100)));
}

export function parseEgf(text) {
  const preMatch = /<pre[^>]*>([\s\S]*?)<\/pre>/i.exec(text);
  const body = preMatch ? preMatch[1] : text;
  const records = [];
  const warnings = [];
  for (const line of body.split(/\r?\n/)) {
    const match = EGF_LINE.exec(line);
    if (!match) continue;
    const [, pin, fullName, country, club, grade, , gor] = match;
    const name = splitName(fullName);
    const rank = normalizeGrade(grade);
    if (!name.name || !name.firstName || !rank) {
      warnings.push(`Skipped malformed EGF line: ${line.trim().slice(0, 60)}`);
      continue;
    }
    const rating = Number(gor);
    records.push({
      name: name.name,
      firstName: name.firstName,
      country,
      club,
      rank,
      rating: String(Number.isFinite(rating) ? rating : 0),
      ratingOrigin: 'EGF',
      egfPin: pin,
      ffgLicence: '',
      agaId: '',
    });
  }
  return { format: 'EGF', records, warnings };
}

export function parseFfg(text) {
  const records = [];
  const warnings = [];
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim() || line.startsWith('#')) continue;
    const match = FFG_LINE.exec(line);
    if (!match) continue;
    const [, fullName, rawRating, , licence, club, country] = match;
    const name = splitName(fullName);
    if (!name.name || !name.firstName) continue;
    const rating = Number(rawRating);
    // FFG ratings run roughly −3000…3000; use the raw value for the rank hint
    // and OpenGotha's +2050 offset for the stored rating.
    const rankInt = Math.max(-30, Math.min(8, Math.round(rating / 100)));
    records.push({
      name: name.name,
      firstName: name.firstName,
      country,
      club: club === 'xxxx' ? '' : club,
      rank: intToRank(rankInt),
      rating: String(Number.isFinite(rating) ? rating + 2050 : 0),
      ratingOrigin: 'FFG',
      egfPin: '',
      ffgLicence: licence === '-------' ? '' : licence,
      agaId: '',
    });
  }
  return { format: 'FFG', records, warnings };
}

export function parseAga(text) {
  const records = [];
  const warnings = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const fields = line.split('\t');
    if (fields.length < 3) continue;
    const [, id, status, rating] = fields;
    if (!/^\d+$/.test(id)) continue;
    const match = AGA_LINE.exec(line);
    if (!match) continue;
    const name = String(match[1]).trim();
    const firstName = String(match[2]).trim();
    const value = Number(rating);
    records.push({
      name,
      firstName,
      country: 'US',
      club: fields[5] ? String(fields[5]).trim() : '',
      rank: '30K',
      rating: String(Number.isFinite(value) ? Math.round(value * 100) : 0),
      ratingOrigin: 'AGA',
      egfPin: '',
      ffgLicence: '',
      agaId: id,
    });
    if (status && !/^(Full|Life|Youth|Non|Spons|Forgn)$/i.test(status)) {
      warnings.push(`Unknown AGA membership status "${status}" for ${name}.`);
    }
  }
  return { format: 'AGA', records, warnings };
}

export function detectFormat(text) {
  if (/<pre[\s>]/i.test(text) || /\bGoR\b/.test(text) || /Notation:/i.test(text)) return 'EGF';
  if (/^#Echelle/im.test(text) || /\r?\n[A-Z][A-Z _-]{2,}\s+-?\d+\s+\S\s+\S{6,7}\s+\S{3,4}\s+[A-Z]{2}\r?\n/.test(text)) {
    return 'FFG';
  }
  if (/\t/.test(text) && /\d+\t(Full|Life|Youth|Non|Spons|Forgn)\t/i.test(text)) return 'AGA';
  return null;
}

export function parsePlayerDatabase(text, { fileName = '' } = {}) {
  if (!text || !text.trim()) throw new Error('The database file is empty.');

  // Trust the file name first, then sniff.
  const lower = fileName.toLowerCase();
  let format = null;
  if (lower.includes('egf')) format = 'EGF';
  else if (lower.includes('ffg') || lower.includes('ech_')) format = 'FFG';
  else if (lower.includes('tdlist') || lower.includes('aga')) format = 'AGA';

  if (!format) format = detectFormat(text);
  if (!format) throw new Error('Unrecognised player database format (expected EGF, FFG or AGA).');

  const parsed =
    format === 'EGF' ? parseEgf(text) : format === 'FFG' ? parseFfg(text) : parseAga(text);
  if (parsed.records.length === 0) throw new Error(`No players found — is this really an ${format} list?`);
  return parsed;
}

/** Token-based fuzzy search; every token must match somewhere. */
export function searchRecords(records, query, { limit = 80 } = {}) {
  const tokens = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return records.slice(0, limit);

  const scored = [];
  for (const record of records) {
    const name = `${record.name} ${record.firstName}`.toLowerCase();
    const haystack = [name, record.club, record.country, record.egfPin, record.ffgLicence, record.agaId]
      .join(' ')
      .toLowerCase();

    let score = 0;
    let ok = true;
    for (const token of tokens) {
      if (!haystack.includes(token)) {
        ok = false;
        break;
      }
      if (name.startsWith(token)) score += 4;
      else if (name.includes(token)) score += 2;
      else score += 1;
    }
    if (ok) scored.push({ record, score });
  }

  scored.sort((a, b) => b.score - a.score || `${a.record.name}`.localeCompare(`${b.record.name}`));
  return scored.slice(0, limit).map((entry) => entry.record);
}

/** Existing model keys and federation ids, for duplicate detection. */
export function existingIndex(model) {
  const keys = new Set(model.players.map((player) => player.key));
  const pins = new Set(model.players.map((player) => player.egfPin).filter(Boolean));
  const ffg = new Set(model.players.map((player) => player.ffgLicence).filter(Boolean));
  const aga = new Set(model.players.map((player) => player.agaId).filter(Boolean));
  return {
    has(record) {
      if (record.egfPin && pins.has(record.egfPin)) return true;
      if (record.ffgLicence && ffg.has(record.ffgLicence)) return true;
      if (record.agaId && aga.has(record.agaId)) return true;
      return keys.has(playerKey(record.name, record.firstName));
    },
  };
}
