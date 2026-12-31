/**
 * Canonical Trade Classification, P&L Normalization & Calendar Date Helpers (Backend)
 * Single source of truth used across Trade model, controllers, analytics, reviews, and AI services.
 */

const VALID_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const COMPLETED_RESULTS = new Set(['WIN', 'LOSS', 'BE']);
const NON_COMPLETED_RESULTS = new Set(['PENDING', 'DRAFT', 'UNKNOWN']);
const SETUP_RATINGS = ['A', 'B', 'C', 'D'];

/**
 * Normalizes legacy/free-form setup ratings strictly into canonical grades A, B, C, or D.
 * Preserves compatibility with historical signed records storing A+, B+, or No Setup.
 */
function normalizeSetupRating(val, fallback = 'A') {
  if (val === undefined || val === null || String(val).trim() === '') {
    return fallback;
  }
  const upper = String(val).trim().toUpperCase();
  if (upper === 'A+' || upper === 'A') return 'A';
  if (upper === 'B+' || upper === 'B') return 'B';
  if (upper === 'C') return 'C';
  if (upper === 'D' || upper === 'NO SETUP' || upper === 'NO_SETUP' || upper === 'UNASSIGNED') return 'D';
  return SETUP_RATINGS.includes(upper) ? upper : fallback;
}

/**
 * Validates strict YYYY-MM-DD calendar date including leap-year rules (e.g. rejects 2026-02-31 and 2026-02-29).
 */
function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  if (!VALID_DATE_REGEX.test(trimmed)) return false;

  const [y, m, d] = trimmed.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;

  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Validates strict 24-hour HH:mm time string.
 */
function isValidTimeHHmm(timeStr) {
  if (typeof timeStr !== 'string') return false;
  return VALID_TIME_REGEX.test(timeStr.trim());
}

/**
 * Normalizes trade execution side into canonical 'Buy' | 'Sell'.
 * Returns null if explicitly invalid, or undefined when omitted.
 */
function normalizeDirection(val) {
  if (val === undefined || val === null || val === '') return undefined;
  const raw = String(val).trim().toLowerCase();
  if (raw === 'buy' || raw === 'long') return 'Buy';
  if (raw === 'sell' || raw === 'short') return 'Sell';
  return null;
}

/**
 * Normalizes completed and non-completed trade results safely.
 * Never coerces empty, pending, draft, or unknown inputs into WIN or LOSS.
 */
function normalizeTradeResult(input) {
  const rawVal = input && typeof input === 'object' ? input.result : input;
  const journalStatus = input && typeof input === 'object'
    ? String(input.journalStatus || '').trim().toLowerCase()
    : '';

  if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
    if (journalStatus === 'pending') return 'PENDING';
    if (journalStatus === 'draft') return 'DRAFT';
    return 'UNKNOWN';
  }

  const upper = String(rawVal).trim().toUpperCase();
  if (upper === 'WIN' || upper === 'W' || upper === 'PROFIT') return 'WIN';
  if (upper === 'LOSS' || upper === 'L') return 'LOSS';
  if (upper === 'BE' || upper === 'BREAKEVEN' || upper === 'BREAK-EVEN' || upper === 'BREAK EVEN') return 'BE';
  if (upper === 'PENDING') return 'PENDING';
  if (upper === 'DRAFT') return 'DRAFT';
  return 'UNKNOWN';
}

function isCompletedResult(tradeOrResult) {
  return COMPLETED_RESULTS.has(normalizeTradeResult(tradeOrResult));
}

function isWinningTrade(tradeOrResult) {
  return normalizeTradeResult(tradeOrResult) === 'WIN';
}

function isLosingTrade(tradeOrResult) {
  return normalizeTradeResult(tradeOrResult) === 'LOSS';
}

function isBreakEvenTrade(tradeOrResult) {
  return normalizeTradeResult(tradeOrResult) === 'BE';
}

/**
 * Returns authoritative R-multiple consistent with canonical result.
 * - WIN: positive RR / rResult
 * - LOSS: strictly <= 0 (defaults -1 if positive/zero stored)
 * - BE / PENDING / DRAFT / UNKNOWN: strictly 0
 */
function getEffectiveR(trade) {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);
  if (result !== 'WIN' && result !== 'LOSS') return 0;

  if (result === 'WIN') {
    const rawR = trade.rResult !== undefined && trade.rResult !== null && !Number.isNaN(Number(trade.rResult)) && Number(trade.rResult) > 0
      ? Number(trade.rResult)
      : (trade.rr !== undefined && trade.rr !== null && !Number.isNaN(Number(trade.rr)) && Number(trade.rr) > 0 ? Number(trade.rr) : 0);
    return Number(Math.abs(rawR).toFixed(4));
  }

  // LOSS
  const rawLossR = trade.rResult !== undefined && trade.rResult !== null && !Number.isNaN(Number(trade.rResult)) && Number(trade.rResult) !== 0
    ? -Math.abs(Number(trade.rResult))
    : -1;
  return Number(rawLossR.toFixed(4));
}

/**
 * Returns signed pips strictly respecting canonical result.
 * Positive pips on a LOSS trade never produce positive outcome.
 */
function getEffectivePips(trade) {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);
  if (result !== 'WIN' && result !== 'LOSS') return 0;

  const rawPips = Number(trade.pips || 0);
  if (Number.isNaN(rawPips) || rawPips === 0) return 0;
  return result === 'WIN' ? Math.abs(rawPips) : -Math.abs(rawPips);
}

/**
 * Returns signed realized USD P&L strictly respecting canonical result.
 * - BE / PENDING / DRAFT / UNKNOWN -> 0
 * - LOSS -> strictly <= 0 (negative)
 * - WIN -> strictly >= 0 (positive)
 */
function getEffectiveProfitUSD(trade) {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);
  if (result !== 'WIN' && result !== 'LOSS') return 0;

  const rawTp = trade.takeProfit !== undefined && trade.takeProfit !== null && trade.takeProfit !== ''
    ? trade.takeProfit
    : (trade.takeProfitUSD !== undefined && trade.takeProfitUSD !== null && trade.takeProfitUSD !== '' ? trade.takeProfitUSD : null);

  if (rawTp !== null && rawTp !== undefined && rawTp !== '') {
    const tp = Number(rawTp);
    if (!Number.isNaN(tp) && tp !== 0) {
      return result === 'WIN' ? Math.abs(tp) : -Math.abs(tp);
    }
  }

  const pips = getEffectivePips(trade);
  if (pips !== 0) {
    return pips;
  }

  return Math.round(getEffectiveR(trade) * 100);
}

/**
 * Computes explicit calendar week (Monday..Today) & calendar month (01..Today) vs rolling periods.
 */
function getReferenceDateWindow(referenceTodayStr = null) {
  const todayStr = isValidCalendarDate(referenceTodayStr)
    ? referenceTodayStr.trim()
    : new Date().toISOString().slice(0, 10);

  const [y, m, d] = todayStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));

  // Monday-start calendar week (ISO weekday: Sun=0 -> shift -6, Mon=1 -> 0, ...)
  const dayOfWeek = utcDate.getUTCDay();
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const weekStartDate = new Date(utcDate);
  weekStartDate.setUTCDate(utcDate.getUTCDate() - daysSinceMonday);
  const calendarWeekStart = weekStartDate.toISOString().slice(0, 10);

  const calendarMonthStart = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  const calendarYearStart = `${String(y).padStart(4, '0')}-01-01`;

  const rolling7Date = new Date(utcDate);
  rolling7Date.setUTCDate(utcDate.getUTCDate() - 7);
  const rolling7Start = rolling7Date.toISOString().slice(0, 10);

  const rolling30Date = new Date(utcDate);
  rolling30Date.setUTCDate(utcDate.getUTCDate() - 30);
  const rolling30Start = rolling30Date.toISOString().slice(0, 10);

  const rolling365Date = new Date(utcDate);
  rolling365Date.setUTCDate(utcDate.getUTCDate() - 365);
  const rolling365Start = rolling365Date.toISOString().slice(0, 10);

  return {
    todayStr,
    calendarWeekStart,
    calendarMonthStart,
    calendarYearStart,
    rolling7Start,
    rolling30Start,
    rolling365Start
  };
}

function normalizeTimeHHmm(timeStr) {
  if (typeof timeStr !== 'string') return '00:00';
  const trimmed = timeStr.trim();
  const match = /^(\d{1,2}):(\d{2})/.exec(trimmed);
  if (!match) return '00:00';
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return '00:00';
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizePairForIdentifier(instrument) {
  const cleaned = String(instrument || 'trade')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return cleaned || 'trade';
}

function formatDateDDMMYYYY(dateStr) {
  if (typeof dateStr === 'string') {
    const trimmed = dateStr.trim();
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
    if (isoMatch) {
      return `${isoMatch[3]}${isoMatch[2]}${isoMatch[1]}`;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const dd = String(parsed.getUTCDate()).padStart(2, '0');
      const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
      const yyyy = String(parsed.getUTCFullYear()).padStart(4, '0');
      return `${dd}${mm}${yyyy}`;
    }
  } else if (dateStr instanceof Date && !Number.isNaN(dateStr.getTime())) {
    const dd = String(dateStr.getUTCDate()).padStart(2, '0');
    const mm = String(dateStr.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = String(dateStr.getUTCFullYear()).padStart(4, '0');
    return `${dd}${mm}${yyyy}`;
  }
  return '00000000';
}

/**
 * Builds canonical base identifier: <pair><DD><MM><YYYY><HH><mm>
 * Example: ("GOLD", "2026-12-26", "16:19") -> "gold261220261619"
 */
function buildBaseTradeIdentifier(instrument, dateStr, timeStr) {
  const pairPart = normalizePairForIdentifier(instrument);
  const datePart = formatDateDDMMYYYY(dateStr);
  const timePart = normalizeTimeHHmm(timeStr).replace(':', '');
  return `${pairPart}${datePart}${timePart}`;
}

function isCanonicalTradeIdentifier(tradeName, instrument, dateStr, timeStr) {
  if (typeof tradeName !== 'string' || !tradeName.trim()) return false;
  const base = buildBaseTradeIdentifier(instrument, dateStr, timeStr);
  if (tradeName === base) return true;
  if (!tradeName.startsWith(base)) return false;
  const suffix = tradeName.slice(base.length);
  return /^[1-9]\d*$/.test(suffix);
}

function compareTradesChronologicalAsc(a, b) {
  const dateA = String(a?.date || '');
  const dateB = String(b?.date || '');
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const timeA = normalizeTimeHHmm(a?.time);
  const timeB = normalizeTimeHHmm(b?.time);
  if (timeA !== timeB) return timeA.localeCompare(timeB);

  const createdA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const createdB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  const safeCA = Number.isFinite(createdA) ? createdA : 0;
  const safeCB = Number.isFinite(createdB) ? createdB : 0;
  if (safeCA !== safeCB) return safeCA - safeCB;

  return String(a?._id || '').localeCompare(String(b?._id || ''));
}

function assignSequentialTradeIdentifiers(tradesList = [], options = {}) {
  const { mutate = false, sortChronological = false } = options;
  if (!Array.isArray(tradesList) || tradesList.length === 0) return [];

  const sorted = [...tradesList].sort(compareTradesChronologicalAsc);
  const buckets = new Map();
  for (const trade of sorted) {
    if (!trade) continue;
    const base = buildBaseTradeIdentifier(trade.instrument, trade.date, trade.time);
    if (!buckets.has(base)) buckets.set(base, []);
    buckets.get(base).push({ trade, base });
  }

  const assignedMap = new Map();
  for (const items of buckets.values()) {
    const multiple = items.length > 1;
    items.forEach((item, idx) => {
      const nextName = multiple ? `${item.base}${idx + 1}` : item.base;
      assignedMap.set(item.trade, nextName);
    });
  }

  const targetList = sortChronological ? sorted : tradesList;
  return targetList.map((trade) => {
    const nextName = assignedMap.get(trade) ?? buildBaseTradeIdentifier(trade?.instrument, trade?.date, trade?.time);
    if (mutate && trade && typeof trade === 'object') {
      trade.tradeName = nextName;
      return trade;
    }
    return { ...trade, tradeName: nextName };
  });
}

module.exports = {
  VALID_DATE_REGEX,
  VALID_TIME_REGEX,
  COMPLETED_RESULTS,
  NON_COMPLETED_RESULTS,
  SETUP_RATINGS,
  normalizeSetupRating,
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeTimeHHmm,
  buildBaseTradeIdentifier,
  isCanonicalTradeIdentifier,
  compareTradesChronologicalAsc,
  assignSequentialTradeIdentifiers,
  normalizeDirection,
  normalizeTradeResult,
  isCompletedResult,
  isWinningTrade,
  isLosingTrade,
  isBreakEvenTrade,
  getEffectiveR,
  getEffectivePips,
  getEffectiveProfitUSD,
  getReferenceDateWindow
};
