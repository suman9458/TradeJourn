/**
 * Canonical Trade Classification, P&L Normalization & Calendar Date Helpers (Frontend)
 * Single source of truth shared across Ledger, Dashboard, Analytics, Reviews, Goals, Modals & Exports.
 */

const VALID_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const COMPLETED_RESULTS = new Set(['WIN', 'LOSS', 'BE']);
export const NON_COMPLETED_RESULTS = new Set(['PENDING', 'DRAFT', 'UNKNOWN']);
export const SETUP_RATINGS = ['A', 'B', 'C', 'D'];

/**
 * Normalizes any setup rating (including legacy A+, B+, No Setup) strictly into A, B, C, or D.
 */
export const normalizeSetupRating = (val, fallback = '') => {
  if (val === undefined || val === null || String(val).trim() === '') {
    return fallback;
  }
  const upper = String(val).trim().toUpperCase();
  if (upper === 'A+' || upper === 'A') return 'A';
  if (upper === 'B+' || upper === 'B') return 'B';
  if (upper === 'C') return 'C';
  if (upper === 'D' || upper === 'NO SETUP' || upper === 'NO_SETUP' || upper === 'UNASSIGNED') return 'D';
  return SETUP_RATINGS.includes(upper) ? upper : (fallback || upper);
};

export const isValidCalendarDate = (dateStr) => {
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
};

export const isValidTimeHHmm = (timeStr) => {
  if (typeof timeStr !== 'string') return false;
  return VALID_TIME_REGEX.test(timeStr.trim());
};

export const normalizeDirection = (val) => {
  if (val === undefined || val === null || val === '') return undefined;
  const raw = String(val).trim().toLowerCase();
  if (raw === 'buy' || raw === 'long') return 'Buy';
  if (raw === 'sell' || raw === 'short') return 'Sell';
  return null;
};

/**
 * Normalizes trade result strictly using canonical execution result:
 * WIN | LOSS | BE | PENDING | DRAFT | UNKNOWN.
 * Never infers WIN from positive planned RR or positive pips, and never silently defaults unknown to WIN.
 */
export const normalizeTradeResult = (tradeOrResult) => {
  const rawVal = tradeOrResult && typeof tradeOrResult === 'object' ? tradeOrResult.result : tradeOrResult;
  const journalStatus = tradeOrResult && typeof tradeOrResult === 'object'
    ? String(tradeOrResult.journalStatus || '').trim().toLowerCase()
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
};

export const isCompletedTrade = (trade) => COMPLETED_RESULTS.has(normalizeTradeResult(trade));
export const isWinningTrade = (trade) => normalizeTradeResult(trade) === 'WIN';
export const isLosingTrade = (trade) => normalizeTradeResult(trade) === 'LOSS';
export const isBreakEvenTrade = (trade) => normalizeTradeResult(trade) === 'BE';

export const getTradeDisplaySide = (trade) => {
  const dir = normalizeDirection(trade?.direction);
  if (dir) return dir;
  if (trade?.bias === 'Bearish') return 'Sell';
  return 'Buy';
};

export const getTradeR = (trade) => {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);
  if (result !== 'WIN' && result !== 'LOSS') return 0;

  if (result === 'WIN') {
    if (
      trade.rResult !== undefined &&
      trade.rResult !== null &&
      trade.rResult !== '' &&
      !Number.isNaN(Number(trade.rResult)) &&
      Number(trade.rResult) > 0
    ) {
      return Math.abs(Number(trade.rResult));
    }
    const rr = Number(trade.rr);
    return !Number.isNaN(rr) && rr > 0 ? rr : 0;
  }

  // LOSS
  if (
    trade.rResult !== undefined &&
    trade.rResult !== null &&
    trade.rResult !== '' &&
    !Number.isNaN(Number(trade.rResult)) &&
    Number(trade.rResult) !== 0
  ) {
    return -Math.abs(Number(trade.rResult));
  }
  return -1;
};

export const getTradePips = (trade) => {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);
  if (result !== 'WIN' && result !== 'LOSS') return 0;

  const rawPips = Number(trade.pips || 0);
  if (Number.isNaN(rawPips) || rawPips === 0) return 0;
  return result === 'WIN' ? Math.abs(rawPips) : -Math.abs(rawPips);
};

export const getTradeProfitUSD = (trade) => {
  if (!trade) return 0;
  const result = normalizeTradeResult(trade);
  if (result !== 'WIN' && result !== 'LOSS') return 0;

  let rawTp =
    trade.takeProfit !== undefined && trade.takeProfit !== null && trade.takeProfit !== ''
      ? trade.takeProfit
      : trade.takeProfitUSD !== undefined && trade.takeProfitUSD !== null && trade.takeProfitUSD !== ''
        ? trade.takeProfitUSD
        : null;

  if ((rawTp === null || Number(rawTp) === 0) && typeof localStorage !== 'undefined') {
    try {
      const overrides = JSON.parse(localStorage.getItem('tradejourn_tp_overrides') || '{}');
      if (trade._id && overrides[trade._id] !== undefined) {
        rawTp = overrides[trade._id];
      } else if (trade.tradeName && trade.date) {
        const sig = `${trade.tradeName}_${trade.date}_${trade.time || '00:00'}`;
        if (overrides[sig] !== undefined) {
          rawTp = overrides[sig];
        }
      } else if (trade.date) {
        const dateKey = `${trade.date}_${trade.time || '00:00'}`;
        if (overrides[dateKey] !== undefined) {
          rawTp = overrides[dateKey];
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  if (rawTp !== null && rawTp !== undefined && rawTp !== '') {
    const tp = Number(rawTp);
    if (!Number.isNaN(tp) && tp !== 0) {
      return result === 'WIN' ? Math.abs(tp) : -Math.abs(tp);
    }
  }

  const pips = getTradePips(trade);
  if (pips !== 0) return pips;

  return Math.round(getTradeR(trade) * 100);
};

export const getLocalTodayDateString = (nowDate = new Date()) => {
  const y = nowDate.getFullYear();
  const m = String(nowDate.getMonth() + 1).padStart(2, '0');
  const d = String(nowDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const getLocalCurrentTimeString = (nowDate = new Date()) => {
  const hh = String(nowDate.getHours()).padStart(2, '0');
  const mm = String(nowDate.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
};

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const formatShortDayDate = (nowDate = new Date()) => {
  const dt = nowDate instanceof Date ? nowDate : new Date(nowDate);
  if (Number.isNaN(dt.getTime())) return '';
  return `${SHORT_WEEKDAYS[dt.getDay()]}, ${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}`;
};

export const getTimeOfDayGreeting = (nowDate = new Date()) => {
  const dt = nowDate instanceof Date ? nowDate : new Date(nowDate);
  const hour = Number.isNaN(dt.getTime()) ? new Date().getHours() : dt.getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
};

export const getCalendarWeekStartDate = (todayStr = getLocalTodayDateString()) => {
  if (!isValidCalendarDate(todayStr)) return getLocalTodayDateString();
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  dt.setUTCDate(dt.getUTCDate() - daysSinceMonday);
  return dt.toISOString().slice(0, 10);
};

export const getCalendarMonthStartDate = (todayStr = getLocalTodayDateString()) => {
  if (!isValidCalendarDate(todayStr)) return `${getLocalTodayDateString().slice(0, 7)}-01`;
  return `${todayStr.slice(0, 7)}-01`;
};

export const getCalendarYearStartDate = (todayStr = getLocalTodayDateString()) => {
  if (!isValidCalendarDate(todayStr)) return `${getLocalTodayDateString().slice(0, 4)}-01-01`;
  return `${todayStr.slice(0, 4)}-01-01`;
};

export const buildCalendarWeekRows = (calendarDays = []) => {
  if (!Array.isArray(calendarDays) || calendarDays.length === 0) return [];
  const rows = [];
  for (let i = 0; i < calendarDays.length; i += 7) {
    const days = calendarDays.slice(i, i + 7);
    const tradesCount = days.reduce((sum, d) => sum + Number(d?.tradesCount || 0), 0);
    const profitUSD = Number(
      days.reduce((sum, d) => sum + Number(d?.profitUSD || 0), 0).toFixed(2)
    );
    const pips = Number(
      days.reduce((sum, d) => sum + Number(d?.pipsNum ?? (Number.isFinite(Number(d?.pips)) ? Number(d.pips) : 0)), 0).toFixed(1)
    );

    let status = 'none';
    if (tradesCount > 0) {
      if (profitUSD > 0 || (profitUSD === 0 && pips > 0)) status = 'win';
      else if (profitUSD < 0 || (profitUSD === 0 && pips < 0)) status = 'loss';
      else status = 'be';
    }

    rows.push({
      weekIndex: Math.floor(i / 7) + 1,
      days,
      tradesCount,
      profitUSD,
      pips,
      status
    });
  }
  return rows;
};

export const summarizeCalendarMonth = (calendarDays = []) => {
  if (!Array.isArray(calendarDays) || calendarDays.length === 0) {
    return {
      winDays: 0,
      lossDays: 0,
      beDays: 0,
      totalActive: 0,
      dayWinRate: 0,
      monthlyProfitUSD: 0,
      monthlyPips: 0,
      monthlyTradesCount: 0,
      monthlyStatus: 'none'
    };
  }

  const monthDays = calendarDays.filter((d) => d && !d.isOtherMonth);
  const activeDays = monthDays.filter((d) => Number(d.tradesCount || 0) > 0);

  let winDays = 0;
  let lossDays = 0;
  let beDays = 0;
  for (const d of activeDays) {
    if (d.dayResult === 'win') winDays += 1;
    else if (d.dayResult === 'loss') lossDays += 1;
    else if (d.dayResult === 'be') beDays += 1;
  }

  const totalActive = activeDays.length;
  const dayWinRate = totalActive > 0 ? Number(((winDays / totalActive) * 100).toFixed(1)) : 0;
  const monthlyProfitUSD = Number(
    monthDays.reduce((sum, d) => sum + Number(d.profitUSD || 0), 0).toFixed(2)
  );
  const monthlyPips = Number(
    monthDays.reduce((sum, d) => sum + Number(d.pipsNum ?? 0), 0).toFixed(1)
  );
  const monthlyTradesCount = monthDays.reduce((sum, d) => sum + Number(d.tradesCount || 0), 0);

  let monthlyStatus = 'none';
  if (monthlyTradesCount > 0) {
    if (monthlyProfitUSD > 0 || (monthlyProfitUSD === 0 && monthlyPips > 0)) monthlyStatus = 'win';
    else if (monthlyProfitUSD < 0 || (monthlyProfitUSD === 0 && monthlyPips < 0)) monthlyStatus = 'loss';
    else monthlyStatus = 'be';
  }

  return {
    winDays,
    lossDays,
    beDays,
    totalActive,
    dayWinRate,
    monthlyProfitUSD,
    monthlyPips,
    monthlyTradesCount,
    monthlyStatus
  };
};

export const readStoredOption = (key, allowedValues = [], fallback = '') => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    return Array.isArray(allowedValues) && allowedValues.includes(raw) ? raw : fallback;
  } catch {
    return fallback;
  }
};

export const writeStoredOption = (key, value) => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage access errors in restricted contexts
  }
};

const EMOTIONAL_RISK_SET = new Set([
  'Fear', 'Greed', 'Impatient', 'Revenge', 'FOMO', 'Overconfident', 'Frustrated', 'Anxious', 'Hesitant', 'Bored'
]);

const EMOTIONAL_MISTAKE_SET = new Set([
  'FOMO', 'Revenge Trading', 'Emotional Execution', 'Greed'
]);

export const INITIAL_LEDGER_FILTERS = {
  timeframe: '',
  session: '',
  result: '',
  setupRating: '',
  emotion: ''
};

export const LEDGER_FILTER_GROUPS = [
  {
    key: 'timeframe',
    label: 'Time frames',
    options: [
      { value: 'today', label: 'Today' },
      { value: 'week', label: 'Week' },
      { value: 'month', label: 'Month' },
      { value: 'year', label: 'Year' }
    ]
  },
  {
    key: 'session',
    label: 'Sessions',
    options: [
      { value: 'London', label: 'London' },
      { value: 'New York', label: 'New York' },
      { value: 'Asian', label: 'Asian' },
      { value: 'London + New York', label: 'London + New York' },
      { value: 'Other', label: 'Other' }
    ]
  },
  {
    key: 'result',
    label: 'Win / Loss / BE',
    options: [
      { value: 'WIN', label: 'Win' },
      { value: 'LOSS', label: 'Loss' },
      { value: 'BE', label: 'BE' },
      { value: 'PENDING', label: 'Pending / Draft' }
    ]
  },
  {
    key: 'setupRating',
    label: 'Setup',
    options: [
      { value: 'A', label: 'A' },
      { value: 'B', label: 'B' },
      { value: 'C', label: 'C' },
      { value: 'D', label: 'D' }
    ]
  },
  {
    key: 'emotion',
    label: 'Emotional',
    options: [
      { value: 'EMOTIONAL_ALL', label: 'Emotional Trades (All)' },
      { value: 'Calm', label: 'Calm' },
      { value: 'Confident', label: 'Confident' },
      { value: 'Focused', label: 'Focused' },
      { value: 'Fear', label: 'Fear' },
      { value: 'Greed', label: 'Greed' },
      { value: 'FOMO', label: 'FOMO' },
      { value: 'Revenge', label: 'Revenge' },
      { value: 'Impatient', label: 'Impatient' },
      { value: 'Overconfident', label: 'Overconfident' },
      { value: 'Frustrated', label: 'Frustrated' },
      { value: 'Anxious', label: 'Anxious' },
      { value: 'Hesitant', label: 'Hesitant' },
      { value: 'Bored', label: 'Bored' },
      { value: 'Other', label: 'Other' }
    ]
  }
];

export const matchesStructuredTradeFilters = (trade, filters = INITIAL_LEDGER_FILTERS, refTodayStr = getLocalTodayDateString()) => {
  if (!trade) return false;
  const f = filters || INITIAL_LEDGER_FILTERS;
  const tradeDate = String(trade.date || '').slice(0, 10);

  if (f.timeframe) {
    if (f.timeframe === 'today' && tradeDate !== refTodayStr) return false;
    if (f.timeframe === 'week') {
      const weekStart = getCalendarWeekStartDate(refTodayStr);
      if (tradeDate < weekStart || tradeDate > refTodayStr) return false;
    }
    if (f.timeframe === 'month') {
      const monthStart = getCalendarMonthStartDate(refTodayStr);
      if (tradeDate < monthStart || tradeDate > refTodayStr) return false;
    }
    if (f.timeframe === 'year') {
      const yearStart = getCalendarYearStartDate(refTodayStr);
      if (tradeDate < yearStart || tradeDate > refTodayStr) return false;
    }
  }

  if (f.session && trade.session !== f.session) {
    return false;
  }

  if (f.result) {
    const normRes = normalizeTradeResult(trade);
    if (f.result === 'PENDING') {
      if (COMPLETED_RESULTS.has(normRes)) return false;
    } else if (normRes !== f.result) {
      return false;
    }
  }

  if (f.setupRating) {
    const grade = normalizeSetupRating(trade.setupRating, '');
    const targetGrade = normalizeSetupRating(f.setupRating, '');
    if (!grade || grade !== targetGrade) return false;
  }

  if (f.emotion) {
    if (f.emotion === 'EMOTIONAL_ALL') {
      const hasRiskyEmotion = EMOTIONAL_RISK_SET.has(trade.emotion);
      const hasEmotionalMistake = Array.isArray(trade.mistakes) && trade.mistakes.some((m) => EMOTIONAL_MISTAKE_SET.has(m));
      if (!hasRiskyEmotion && !hasEmotionalMistake) return false;
    } else if (trade.emotion !== f.emotion) {
      return false;
    }
  }

  return true;
};

export const computeStructuredFilterCounts = (trades = [], refTodayStr = getLocalTodayDateString()) => {
  const counts = {
    all: Array.isArray(trades) ? trades.length : 0,
    timeframe: { today: 0, week: 0, month: 0, year: 0 },
    session: {},
    result: { WIN: 0, LOSS: 0, BE: 0, PENDING: 0 },
    setupRating: {},
    emotion: { EMOTIONAL_ALL: 0 }
  };
  if (!Array.isArray(trades) || trades.length === 0) return counts;

  const weekStart = getCalendarWeekStartDate(refTodayStr);
  const monthStart = getCalendarMonthStartDate(refTodayStr);
  const yearStart = getCalendarYearStartDate(refTodayStr);

  for (const t of trades) {
    if (!t) continue;
    const tradeDate = String(t.date || '').slice(0, 10);
    if (tradeDate === refTodayStr) counts.timeframe.today += 1;
    if (tradeDate >= weekStart && tradeDate <= refTodayStr) counts.timeframe.week += 1;
    if (tradeDate >= monthStart && tradeDate <= refTodayStr) counts.timeframe.month += 1;
    if (tradeDate >= yearStart && tradeDate <= refTodayStr) counts.timeframe.year += 1;

    if (t.session) counts.session[t.session] = (counts.session[t.session] || 0) + 1;

    const normRes = normalizeTradeResult(t);
    if (normRes === 'WIN' || normRes === 'LOSS' || normRes === 'BE') counts.result[normRes] += 1;
    else counts.result.PENDING += 1;

    const setup = normalizeSetupRating(t.setupRating, '');
    if (setup) counts.setupRating[setup] = (counts.setupRating[setup] || 0) + 1;

    if (t.emotion) counts.emotion[t.emotion] = (counts.emotion[t.emotion] || 0) + 1;
    const isEmoRisk = EMOTIONAL_RISK_SET.has(t.emotion)
      || (Array.isArray(t.mistakes) && t.mistakes.some((m) => EMOTIONAL_MISTAKE_SET.has(m)));
    if (isEmoRisk) counts.emotion.EMOTIONAL_ALL += 1;
  }

  return counts;
};

export const INSTRUMENT_OPTIONS = [
  { value: 'XAUUSD', keywords: 'gold xau bullion' },
  { value: 'XAGUSD', keywords: 'silver xag' },
  { value: 'CRUDEOIL', keywords: 'crude oil wti brent' },
  { value: 'EURUSD', keywords: 'euro dollar' },
  { value: 'GBPUSD', keywords: 'pound cable sterling dollar' },
  { value: 'USDJPY', keywords: 'yen dollar' },
  { value: 'AUDUSD', keywords: 'aussie dollar' },
  { value: 'USDCAD', keywords: 'loonie cad dollar' },
  { value: 'USDCHF', keywords: 'swissie franc chf' },
  { value: 'NZDUSD', keywords: 'kiwi dollar' },
  { value: 'GBPJPY', keywords: 'gj pound yen' },
  { value: 'EURGBP', keywords: 'euro pound' },
  { value: 'EURJPY', keywords: 'ej euro yen' },
  { value: 'NAS100', keywords: 'nasdaq ndx us100' },
  { value: 'US30', keywords: 'dow jones djia ym' },
  { value: 'SPX500', keywords: 'sp500 s&p es' },
  { value: 'DAX40', keywords: 'dax ger40' },
  { value: 'BTCUSD', keywords: 'bitcoin btc' },
  { value: 'ETHUSD', keywords: 'ethereum eth' },
  { value: 'SOLUSD', keywords: 'solana sol' },
  { value: 'NIFTY50', keywords: 'nifty 50 nse' },
  { value: 'BANKNIFTY', keywords: 'bank nifty nse' },
  { value: 'SENSEX', keywords: 'bse sensex' },
  { value: 'MIDCAP', keywords: 'nifty midcap midcpnifty' },
  { value: 'FINNIFTY', keywords: 'fin nifty financial' }
];

export const filterInstrumentSymbols = (query = '') => {
  const raw = String(query || '').trim().toLowerCase();
  if (!raw) return [];

  const compact = raw.replace(/[\s/_-]+/g, '');
  return INSTRUMENT_OPTIONS.filter((opt) => {
    const valLow = opt.value.toLowerCase();
    const kwLow = (opt.keywords || '').toLowerCase();
    return (
      valLow.includes(raw) ||
      valLow.includes(compact) ||
      kwLow.includes(raw)
    );
  });
};

export const normalizeTimeHHmm = (timeStr) => {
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
};

const normalizePairForIdentifier = (instrument) => {
  const cleaned = String(instrument || 'trade')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return cleaned || 'trade';
};

const formatDateDDMMYYYY = (dateStr) => {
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
};

/**
 * Builds canonical base identifier: <pair><DD><MM><YYYY><HH><mm>
 * Example: ("GOLD", "2026-12-26", "16:19") -> "gold261220261619"
 */
export const buildBaseTradeIdentifier = (instrument, dateStr, timeStr) => {
  const pairPart = normalizePairForIdentifier(instrument);
  const datePart = formatDateDDMMYYYY(dateStr);
  const timePart = normalizeTimeHHmm(timeStr).replace(':', '');
  return `${pairPart}${datePart}${timePart}`;
};

export const isCanonicalTradeIdentifier = (tradeName, instrument, dateStr, timeStr) => {
  if (typeof tradeName !== 'string' || !tradeName.trim()) return false;
  const base = buildBaseTradeIdentifier(instrument, dateStr, timeStr);
  if (tradeName === base) return true;
  if (!tradeName.startsWith(base)) return false;
  const suffix = tradeName.slice(base.length);
  return /^[1-9]\d*$/.test(suffix);
};

export const compareTradesChronologicalAsc = (a, b) => {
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
};

export const compareTradesChronologicalDesc = (a, b) => compareTradesChronologicalAsc(b, a);

export const hasNonCanonicalTradeIdentifiers = (tradesList = []) => {
  if (!Array.isArray(tradesList) || tradesList.length === 0) return false;
  const seenNames = new Set();
  for (const t of tradesList) {
    if (!t) continue;
    if (!isCanonicalTradeIdentifier(t.tradeName, t.instrument, t.date, t.time)) {
      return true;
    }
    if (seenNames.has(t.tradeName)) {
      return true;
    }
    seenNames.add(t.tradeName);
  }
  return false;
};

/**
 * Computes how many traded day cells should be revealed at elapsedMs
 * during the 1-second day-by-day Monthly Calendar fill sweep.
 */
export const computeCalendarRevealCount = (totalTradedCells, elapsedMs, durationMs = 1000) => {
  const total = Math.max(0, Math.floor(Number(totalTradedCells) || 0));
  if (total === 0) return 0;
  const elapsed = Number(elapsedMs) || 0;
  if (elapsed <= 0) return 0;
  if (durationMs <= 0 || elapsed >= durationMs) return total;
  const progress = Math.max(0, Math.min(1, elapsed / durationMs));
  return Math.min(total, Math.floor(progress * total));
};

/**
 * Masks unrevealed traded day cells back to neutral empty cells while preserving
 * empty calendar days so added trades appear sequentially day by day.
 */
export const maskCalendarDaysForReveal = (calendarDays = [], revealedTradedCount = 0) => {
  if (!Array.isArray(calendarDays) || calendarDays.length === 0) return [];
  const cap = Math.max(0, Math.floor(Number(revealedTradedCount) || 0));
  let seenTraded = 0;

  return calendarDays.map((cell) => {
    if (!cell) return cell;
    const hasTrades = Number(cell.tradesCount || 0) > 0;
    if (!hasTrades) return cell;

    const myRank = seenTraded;
    seenTraded += 1;

    if (myRank < cap) {
      return {
        ...cell,
        isRevealed: true
      };
    }

    const neutralStatus = [
      'none',
      cell.isOtherMonth ? 'other-month' : '',
      cell.isToday ? 'is-today' : ''
    ].filter(Boolean).join(' ');

    return {
      ...cell,
      dayResult: 'none',
      status: neutralStatus,
      pipsNum: 0,
      pips: '0',
      profitUSD: 0,
      profitText: null,
      tradesCount: 0,
      isRevealed: false
    };
  });
};

export const formatCalendarDateHeading = (dateStr) => {
  if (!isValidCalendarDate(dateStr)) return String(dateStr || '');
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const weekday = SHORT_WEEKDAYS[utcDate.getUTCDay()];
  const month = SHORT_MONTHS[utcDate.getUTCMonth()];
  return `${weekday}, ${month} ${utcDate.getUTCDate()}, ${utcDate.getUTCFullYear()}`;
};

export const filterAndSortTradesForDate = (tradesList = [], dateKey = '') => {
  if (!Array.isArray(tradesList) || !dateKey) return [];
  const seen = new Set();
  const matched = [];
  for (const trade of tradesList) {
    if (!trade || trade.date !== dateKey) continue;
    const dedupeKey = trade._id || trade.id;
    if (dedupeKey) {
      const idStr = String(dedupeKey);
      if (seen.has(idStr)) continue;
      seen.add(idStr);
    }
    matched.push(trade);
  }
  return matched.sort(compareTradesChronologicalAsc);
};
