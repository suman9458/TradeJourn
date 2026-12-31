/**
 * Pure presentation, classification, permission, and formatting helpers
 * for the Trade Audit View Modal. Reuses canonical classification/math rules
 * without modifying backend calculations or introducing hardcoded trade values.
 */

import {
  normalizeTradeResult,
  normalizeSetupRating,
  getTradeDisplaySide,
  getTradeProfitUSD,
  getTradeR,
  isValidCalendarDate
} from './tradeClassification.js';
import { getTradeImages } from './imageHelper.js';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const GOLD_PATTERN = /\b(XAU|GOLD|XAG|SILVER|XPT|XPD|WTI|BRENT|CRUDEOIL|USOIL|UKOIL)\b|XAUUSD|XAGUSD/i;
const CRYPTO_PATTERN = /\b(BTC|ETH|SOL|XRP|BNB|DOGE|ADA|AVAX|LTC|DOT|MATIC|SHIB|LINK|USDT|USDC)\b|BTCUSD|ETHUSD|SOLUSD/i;
const INDEX_PATTERN = /\b(NAS100|NDX|US100|US30|DJI|YM|SPX500|SP500|US500|ES|DAX40|DAX|GER40|UK100|FTSE|JP225|NIFTY|NIFTY50|BANKNIFTY|SENSEX|HK50|VIX|DXY)\b/i;
const FX_CURRENCIES = new Set(['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'SGD', 'HKD', 'INR', 'CNH', 'ZAR', 'TRY', 'MXN', 'SEK', 'NOK']);

export const MAX_AUDIT_CHARTS = 3;

export const getInstrumentCategory = (instrument) => {
  const raw = String(instrument || '').trim().toUpperCase();
  if (!raw) return 'other';
  if (GOLD_PATTERN.test(raw)) return 'gold';
  if (CRYPTO_PATTERN.test(raw)) return 'crypto';
  if (INDEX_PATTERN.test(raw)) return 'index';

  const compact = raw.replace(/[^A-Z]/g, '');
  if (compact.length === 6 && FX_CURRENCIES.has(compact.slice(0, 3)) && FX_CURRENCIES.has(compact.slice(3, 6))) {
    return 'forex';
  }
  if (raw.includes('/')) {
    const [base, quote] = raw.split('/').map((s) => s.trim());
    if (FX_CURRENCIES.has(base) && FX_CURRENCIES.has(quote)) return 'forex';
  }
  return 'other';
};

export const formatAuditTradeDate = (dateStr) => {
  const raw = String(dateStr || '').trim();
  if (!raw) return 'Not recorded';

  const isoSlice = raw.slice(0, 10);
  if (isValidCalendarDate(isoSlice)) {
    const [y, m, d] = isoSlice.split('-').map(Number);
    return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getUTCDate()} ${MONTHS_SHORT[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
  }

  return raw;
};

export const getDisciplineGradeFromScore = (score) => {
  if (score >= 90) return 'Elite';
  if (score >= 75) return 'Good';
  if (score >= 60) return 'Average';
  return 'Needs Improvement';
};

export const getDisciplineRingGeometry = (score, radius = 19, strokeWidth = 4) => {
  const clamped = score === null || score === undefined || !Number.isFinite(Number(score))
    ? 0
    : Math.max(0, Math.min(100, Number(score)));
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  return {
    size: (radius + strokeWidth) * 2,
    center: radius + strokeWidth,
    radius,
    strokeWidth,
    circumference,
    dashOffset,
    progressPct: clamped
  };
};

export const getTradeAuditPermissions = (trade, user) => {
  const isDemo = Boolean(user?.isDemo || user?.role === 'demo');
  const isCompromised = trade?.integrityStatus === 'TAMPERED' || trade?.integrityStatus === 'UNVERIFIED';
  const isFromMT5 = Boolean(trade?.isFromMT5);

  return {
    isDemo,
    isCompromised,
    isFromMT5,
    canEditDetails: !isDemo && !isCompromised && !isFromMT5,
    canEditNotes: !isDemo && !isCompromised,
    canEditCharts: !isDemo && !isCompromised
  };
};

export const resolveTradeTakeProfitValue = (trade) => {
  if (!trade) return null;

  const hasTp = trade.takeProfit !== undefined && trade.takeProfit !== null && trade.takeProfit !== '' && Number.isFinite(Number(trade.takeProfit));
  const hasTpUsd = trade.takeProfitUSD !== undefined && trade.takeProfitUSD !== null && trade.takeProfitUSD !== '' && Number.isFinite(Number(trade.takeProfitUSD));

  let raw = hasTp ? Number(trade.takeProfit) : (hasTpUsd ? Number(trade.takeProfitUSD) : null);

  if ((raw === null || raw === 0) && typeof localStorage !== 'undefined') {
    try {
      const overrides = JSON.parse(localStorage.getItem('tradejourn_tp_overrides') || '{}');
      const overrideVal = overrides[trade._id]
        ?? (trade.tradeName && trade.date ? overrides[`${trade.tradeName}_${trade.date}_${trade.time || '00:00'}`] : undefined)
        ?? (trade.date ? overrides[`${trade.date}_${trade.time || '00:00'}`] : undefined);
      if (overrideVal !== undefined && overrideVal !== null && overrideVal !== '' && Number.isFinite(Number(overrideVal))) {
        raw = Number(overrideVal);
      }
    } catch {
      // Ignore storage failures safely
    }
  }

  return raw !== null && Number.isFinite(raw) ? raw : null;
};

export const getTradeAuditModel = (trade) => {
  if (!trade) return null;

  const result = normalizeTradeResult(trade);
  const side = getTradeDisplaySide(trade);
  const isCompleted = result === 'WIN' || result === 'LOSS' || result === 'BE';
  const netPnl = isCompleted ? getTradeProfitUSD(trade) : null;
  const rMultiple = isCompleted ? getTradeR(trade) : null;

  const rawDisc = trade.disciplineScore;
  const hasDisciplineScore = rawDisc !== undefined && rawDisc !== null && rawDisc !== '' && Number.isFinite(Number(rawDisc));
  const disciplineScore = hasDisciplineScore ? Math.max(0, Math.min(100, Math.round(Number(rawDisc)))) : null;
  const disciplineGrade = hasDisciplineScore
    ? (String(trade.tradeGrade || '').trim() || getDisciplineGradeFromScore(disciplineScore))
    : 'Not recorded';
  const disciplineTone = !hasDisciplineScore
    ? 'neutral'
    : disciplineScore >= 75
      ? 'profit'
      : disciplineScore >= 60
        ? 'gold'
        : 'loss';

  const setupRating = normalizeSetupRating(trade.setupRating, '') || 'Not recorded';
  const emotion = String(trade.emotion || '').trim() || 'Not recorded';

  const rawLevel = String(trade.levelTraded || '').trim();
  const technicalLevel = rawLevel && rawLevel !== '-' ? rawLevel : 'Not recorded';
  const marketRegime = String(trade.marketCondition || '').trim() || 'Not recorded';
  const macroBias = String(trade.bias || '').trim() || 'Not recorded';
  const entryTrigger = String(trade.entryType || '').trim() || 'Not recorded';
  const earlyExitCatalyst = String(trade.reasonEarlyExit || '').trim() || 'None';
  const takeProfitValue = resolveTradeTakeProfitValue(trade);

  const mistakes = Array.isArray(trade.mistakes)
    ? trade.mistakes.map((m) => String(m || '').trim()).filter((m) => m && m !== 'None')
    : [];

  const savedNotes = typeof trade.notes === 'string' ? trade.notes : '';
  const hasSavedNotes = savedNotes.trim().length > 0;
  const notesCount = hasSavedNotes ? 1 : 0;

  const charts = getTradeImages(trade);
  const slotsAvailable = Math.max(0, MAX_AUDIT_CHARTS - charts.length);

  const instrument = String(trade.instrument || '').trim() || 'Not recorded';
  const instrumentCategory = getInstrumentCategory(instrument);
  const formattedDate = formatAuditTradeDate(trade.date);
  const timeText = String(trade.time || '').trim() || 'Not recorded';
  const sessionText = String(trade.session || '').trim() || 'Not recorded';
  const tradeIdDisplay = String(trade.tradeName || trade._id || trade.id || '').trim() || 'Not available';

  return {
    instrument,
    instrumentCategory,
    side,
    result,
    isCompleted,
    netPnl,
    rMultiple,
    hasDisciplineScore,
    disciplineScore,
    disciplineGrade,
    disciplineTone,
    setupRating,
    emotion,
    macroBias,
    marketRegime,
    technicalLevel,
    entryTrigger,
    takeProfitValue,
    earlyExitCatalyst,
    mistakes,
    savedNotes,
    hasSavedNotes,
    notesCount,
    charts,
    slotsAvailable,
    formattedDate,
    timeText,
    sessionText,
    tradeIdDisplay
  };
};
