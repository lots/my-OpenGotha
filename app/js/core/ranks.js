/**
 * Go rank helpers.
 *
 * OpenGotha stores ranks as strings ("4K", "1D", sometimes with a leading
 * space). Internally we keep the string for lossless round-tripping and only
 * convert for sorting and validation.
 */

const RANK_RE = /^(\d{1,2})\s*([KD])$/i;

export function parseRank(raw) {
  const text = String(raw ?? '').trim().toUpperCase();
  const match = RANK_RE.exec(text);
  if (!match) return null;
  const n = Number(match[1]);
  const dan = match[2] === 'D';
  if (dan && (n < 1 || n > 9)) return null;
  if (!dan && (n < 1 || n > 30)) return null;
  return { dan, n };
}

export function isValidRank(raw) {
  return parseRank(raw) !== null;
}

export function normalizeRank(raw) {
  const parsed = parseRank(raw);
  return parsed ? `${parsed.n}${parsed.dan ? 'D' : 'K'}` : String(raw ?? '').trim();
}

/** Dan is positive, kyu is negative (1K = -1, 1D = 1). */
export function rankValue(raw) {
  const parsed = parseRank(raw);
  if (!parsed) return 0;
  return parsed.dan ? parsed.n : -parsed.n;
}

export function isValidRating(raw) {
  if (raw === '' || raw === undefined || raw === null) return true;
  const n = Number(raw);
  return Number.isFinite(n) && n >= -3000 && n <= 3000 && Number.isInteger(n);
}

export function ratingValue(raw) {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function compareRank(a, b) {
  return rankValue(a) - rankValue(b);
}

/**
 * OpenGotha's internal rank scale: 1D = 0, 2D = 1, … 9D = 8, 1K = -1 … 30K = -30.
 */
export function rankToInt(raw) {
  const parsed = parseRank(raw);
  if (!parsed) return -99;
  return parsed.dan ? parsed.n - 1 : -parsed.n;
}

export function intToRank(value) {
  if (value >= 0) return `${value + 1}D`;
  return `${-value}K`;
}
