/**
 * Canonical Trade Classification, P&L Normalization & Calendar Date Helpers (Frontend)
 * Single source of truth shared across Ledger, Dashboard, Analytics, Reviews, Goals, Modals & Exports.
 */

const VALID_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const COMPLETED_RESULTS = new Set(['WIN', 'LOSS', 'BE']);
export const NON_COMPLETED_RESULTS = new Set(['PENDING', 'DRAFT', 'UNKNOWN']);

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
