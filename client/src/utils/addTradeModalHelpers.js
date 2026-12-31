import {
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeDirection,
  normalizeTradeResult,
  normalizeSetupRating,
  getLocalTodayDateString,
  getLocalCurrentTimeString,
  buildBaseTradeIdentifier,
  INSTRUMENT_OPTIONS
} from './tradeClassification.js';
import { formatAuditTradeDate } from './tradeAuditModalMetrics.js';

export const PRESET_INSTRUMENTS = INSTRUMENT_OPTIONS.map((opt) => opt.value);

export const SETUP_RATING_OPTIONS = [
  { value: 'A', label: 'A', description: 'Highest Conviction' },
  { value: 'B', label: 'B', description: 'Solid Playbook' },
  { value: 'C', label: 'C', description: 'Marginal Edge' },
  { value: 'D', label: 'D', description: 'Low Edge / Impulse' }
];

export const SESSION_OPTIONS = [
  { value: 'London', label: 'London' },
  { value: 'New York', label: 'New York' },
  { value: 'Asian', label: 'Asian' },
  { value: 'London + New York', label: 'London – New York' },
  { value: 'Other', label: 'Other' }
];

export const BIAS_OPTIONS = [
  { value: 'Bullish', label: 'Bullish' },
  { value: 'Bearish', label: 'Bearish' },
  { value: 'Neutral', label: 'Neutral' }
];

export const MARKET_REGIME_OPTIONS = [
  { value: 'Trending', label: 'Trending' },
  { value: 'Ranging', label: 'Ranging' },
  { value: 'Choppy', label: 'Choppy' },
  { value: 'Volatile', label: 'Volatile' },
  { value: 'Low Volatility', label: 'Low Volatility' }
];

export const ENTRY_TRIGGER_OPTIONS = [
  { value: 'Confirmation', label: 'Confirmation' },
  { value: 'Retest', label: 'Retest' },
  { value: 'Breakout', label: 'Breakout' },
  { value: 'Liquidity Sweep', label: 'Liquidity Sweep' },
  { value: 'Early Entry', label: 'Early Entry' },
  { value: 'Other', label: 'Other' }
];

export const CONFIRMATION_OPTIONS = [
  { value: 'Yes', label: 'Yes (Confirmed)' },
  { value: 'Partial', label: 'Partial' },
  { value: 'No', label: 'No' }
];

export const EXECUTION_RESULT_PRIMARY = [
  { value: 'WIN', label: 'WIN', sublabel: 'Profit Target' },
  { value: 'LOSS', label: 'LOSS', sublabel: 'Stop Hit' },
  { value: 'BE', label: 'BREAKEVEN', sublabel: 'Flat Exit' }
];

export const EXECUTION_RESULT_SECONDARY = [
  { value: 'PENDING', label: 'PENDING (Open / Running)' },
  { value: 'DRAFT', label: 'DRAFT (Incomplete Setup)' }
];

export const EARLY_EXIT_OPTIONS = [
  { value: 'None', label: 'None — Followed Plan to Target/Stop' },
  { value: 'TP Hit', label: 'TP Hit' },
  { value: 'SL Hit', label: 'SL Hit' },
  { value: 'Fear', label: 'Fear (Panic Closed)' },
  { value: 'Greed', label: 'Greed (Secured Pennies)' },
  { value: 'Impatience', label: 'Impatience' },
  { value: 'News Event', label: 'News Event Approaching' },
  { value: 'Market Structure Changed', label: 'Market Structure Changed' },
  { value: 'Moved SL', label: 'Moved SL Too Soon' },
  { value: 'Moved TP', label: 'Moved TP Greedily' },
  { value: 'Other', label: 'Other' }
];

export const EMOTION_OPTIONS = [
  'Calm',
  'Confident',
  'Focused',
  'Fear',
  'Greed',
  'Impatient',
  'Revenge',
  'FOMO',
  'Overconfident',
  'Frustrated',
  'Anxious',
  'Hesitant',
  'Bored',
  'Other'
];

export const MISTAKE_OPTIONS = [
  'None',
  'FOMO',
  'Early Entry',
  'Late Entry',
  'Early Exit',
  'Late Exit',
  'Revenge Trading',
  'Entered Without Setup',
  'Overtrading',
  'Moved SL',
  'Moved TP',
  'Overleveraged',
  'Ignored Bias',
  'Ignored Confirmation',
  'Poor RR',
  'Traded During News',
  'Emotional Decision'
];

export const TECHNICAL_LEVEL_SUGGESTIONS = [
  'Support',
  'Resistance',
  'Order Block',
  'Trendline',
  'Breakout',
  'Previous Day High',
  'Previous Day Low',
  'Fair Value Gap',
  'Liquidity Sweep'
];

export const getSetupRatingDescription = (rating) => {
  const normalized = normalizeSetupRating(rating, '');
  const match = SETUP_RATING_OPTIONS.find((opt) => opt.value === normalized);
  return match ? match.description : '';
};

export const getSessionDisplayLabel = (sessionVal) => {
  const match = SESSION_OPTIONS.find((opt) => opt.value === sessionVal);
  return match ? match.label : (sessionVal || 'London');
};

export const getInitialFormState = (now = new Date()) => ({
  tradeName: '',
  date: getLocalTodayDateString(now),
  time: getLocalCurrentTimeString(now),
  direction: 'Buy',
  instrument: 'EURUSD',
  levelTraded: 'Support',
  session: 'London',
  bias: 'Bullish',
  result: 'WIN',
  rr: 1.5,
  pips: 20,
  takeProfit: 150,
  setupRating: 'A',
  entryType: 'Confirmation',
  confirmation: 'Yes',
  emotion: 'Calm',
  reasonEarlyExit: 'None',
  marketCondition: 'Trending',
  mistakes: ['None'],
  notes: '',
  screenshotUrl: '',
  images: []
});

export const buildInitialFormFromTrade = (trade, displayProfitValue = null) => {
  if (!trade) return getInitialFormState();
  const normDir = normalizeDirection(trade.direction) || 'Buy';
  const normRes = normalizeTradeResult(trade);
  const resolvedRes = ['WIN', 'LOSS', 'BE', 'PENDING', 'DRAFT'].includes(normRes) ? normRes : 'WIN';
  const rawProfit = displayProfitValue !== null
    ? displayProfitValue
    : Number(trade.takeProfit ?? trade.takeProfitUSD ?? 0);
  const rawImages = Array.isArray(trade.images) && trade.images.length > 0
    ? trade.images.filter((img) => typeof img === 'string' && img.trim() !== '').slice(0, 3)
    : (trade.screenshotUrl || trade.imageUrl ? [trade.screenshotUrl || trade.imageUrl] : []);

  const mistakes = Array.isArray(trade.mistakes) && trade.mistakes.length > 0
    ? trade.mistakes
    : ['None'];

  return {
    tradeName: trade.tradeName || '',
    date: trade.date || getLocalTodayDateString(),
    time: trade.time || '00:00',
    direction: normDir,
    instrument: String(trade.instrument || 'EURUSD').trim().toUpperCase(),
    levelTraded: trade.levelTraded || 'Support',
    session: trade.session || 'London',
    bias: trade.bias || 'Bullish',
    result: resolvedRes,
    rr: trade.rr !== undefined && trade.rr !== null ? Number(trade.rr) : 1.5,
    pips: trade.pips !== undefined && trade.pips !== null ? Number(trade.pips) : 0,
    takeProfit: resolvedRes === 'LOSS' ? Math.abs(rawProfit) : rawProfit,
    setupRating: normalizeSetupRating(trade.setupRating, 'A'),
    entryType: trade.entryType || 'Confirmation',
    confirmation: trade.confirmation || 'Yes',
    emotion: trade.emotion || 'Calm',
    reasonEarlyExit: trade.reasonEarlyExit || 'None',
    marketCondition: trade.marketCondition || 'Trending',
    mistakes,
    notes: typeof trade.notes === 'string' ? trade.notes : '',
    screenshotUrl: rawImages[0] || '',
    images: rawImages
  };
};

export const createInitialFinancialCache = (form) => ({
  WIN: {
    rr: form?.result === 'WIN' ? (form.rr ?? 1.5) : 1.5,
    pips: form?.result === 'WIN' ? (form.pips ?? 20) : 20,
    takeProfit: form?.result === 'WIN' ? (form.takeProfit ?? 150) : 150
  },
  LOSS: {
    rr: form?.result === 'LOSS' ? (form.rr ?? 1) : 1,
    pips: form?.result === 'LOSS' ? Math.abs(Number(form.pips ?? 15)) : 15,
    takeProfit: form?.result === 'LOSS' ? Math.abs(Number(form.takeProfit ?? 100)) : 100
  },
  BE: { rr: 0, pips: 0, takeProfit: 0 },
  PENDING: {
    rr: form?.result === 'PENDING' ? (form.rr ?? 1.5) : 1.5,
    pips: 0,
    takeProfit: 0
  },
  DRAFT: {
    rr: form?.result === 'DRAFT' ? (form.rr ?? 1.5) : 1.5,
    pips: 0,
    takeProfit: 0
  }
});

/**
 * Transitions between execution results without losing previously entered financial inputs.
 */
export const transitionExecutionResult = ({
  form,
  nextResult,
  financialCache
}) => {
  const prevResult = form.result || 'WIN';
  if (prevResult === nextResult) {
    return { nextForm: form, nextCache: financialCache };
  }

  const updatedCache = {
    ...financialCache,
    [prevResult]: {
      rr: form.rr,
      pips: form.pips,
      takeProfit: form.takeProfit
    }
  };

  const restored = updatedCache[nextResult] || { rr: form.rr, pips: form.pips, takeProfit: form.takeProfit };
  return {
    nextForm: {
      ...form,
      result: nextResult,
      rr: restored.rr,
      pips: restored.pips,
      takeProfit: restored.takeProfit
    },
    nextCache: updatedCache
  };
};

export const formatDateDDMMYYYYDisplay = (dateStr) => {
  if (!isValidCalendarDate(String(dateStr || '').trim())) return '';
  const [y, m, d] = String(dateStr).trim().split('-');
  return `${d}/${m}/${y}`;
};

export const formatSummaryDateDisplay = (dateStr) => formatAuditTradeDate(dateStr);

export const toggleMistakeSelection = (currentMistakes = ['None'], value) => {
  if (value === 'None') return ['None'];
  const withoutNone = (Array.isArray(currentMistakes) ? currentMistakes : []).filter((m) => m !== 'None');
  const next = withoutNone.includes(value)
    ? withoutNone.filter((m) => m !== value)
    : [...withoutNone, value];
  return next.length === 0 ? ['None'] : next;
};

export const sanitizeNumericInputString = (value) => {
  if (typeof value === 'string' && /^0[0-9]+/.test(value)) {
    return value.replace(/^0+/, '');
  }
  return value;
};

/**
 * Computes signed preview P&L, signed Pips, and displayed R consistently with backend Trade normalization.
 */
export const getSignedPreviewMetrics = (form) => {
  const result = normalizeTradeResult(form?.result || 'WIN');
  const rawTp = form?.takeProfit === '' || form?.takeProfit === undefined || form?.takeProfit === null
    ? 0
    : Number(form.takeProfit);
  const rawPips = form?.pips === '' || form?.pips === undefined || form?.pips === null
    ? 0
    : Number(form.pips);
  const rawRr = form?.rr === '' || form?.rr === undefined || form?.rr === null
    ? 0
    : Number(form.rr);

  const safeTp = Number.isFinite(rawTp) ? rawTp : 0;
  const safePips = Number.isFinite(rawPips) ? rawPips : 0;
  const safeRr = Number.isFinite(rawRr) ? rawRr : 0;

  if (result === 'BE' || result === 'PENDING' || result === 'DRAFT' || result === 'UNKNOWN') {
    return {
      result,
      signedProfit: 0,
      signedPips: 0,
      displayR: result === 'BE' ? 0 : safeRr,
      isCompleted: result === 'BE'
    };
  }

  return {
    result,
    signedProfit: result === 'WIN' ? Math.abs(safeTp) : -Math.abs(safeTp),
    signedPips: result === 'WIN' ? Math.abs(safePips) : -Math.abs(safePips),
    displayR: result === 'LOSS' ? -1 : Math.abs(safeRr),
    isCompleted: true
  };
};

export const validateStepFields = (
  step,
  { form, isOtherInstrument, customInstrument, instrumentQuery }
) => {
  if (step === 1) {
    if (isOtherInstrument) {
      const cleanedCustom = String(customInstrument || '').trim().toUpperCase();
      if (!cleanedCustom || cleanedCustom === 'OTHER') {
        return {
          valid: false,
          step: 1,
          fieldId: 'at-custom-instrument',
          message: 'Please enter your custom market name (e.g. RELIANCE, NIFTY 25000 CE, MIDCAP).'
        };
      }
    } else {
      const typedSymbol = String(instrumentQuery || '').trim().toUpperCase();
      const matchedPreset = PRESET_INSTRUMENTS.find((sym) => sym === typedSymbol);
      if (!matchedPreset) {
        return {
          valid: false,
          step: 1,
          fieldId: 'at-instrument-input',
          message: 'Please select a matching pair/symbol from the dropdown list or add it as a custom symbol.'
        };
      }
    }

    if (!form?.date || !isValidCalendarDate(String(form.date).trim())) {
      return {
        valid: false,
        step: 1,
        fieldId: 'at-date-input',
        message: 'Please enter a valid calendar date in YYYY-MM-DD format.'
      };
    }

    if (form?.time && !isValidTimeHHmm(String(form.time).trim())) {
      return {
        valid: false,
        step: 1,
        fieldId: 'at-time-input',
        message: 'Please enter a valid 24-hour execution time in HH:mm format (00:00 to 23:59).'
      };
    }
  }

  if (step === 2) {
    const rrNum = form?.rr === '' || form?.rr === undefined ? 0 : Number(form.rr);
    const pipsNum = form?.pips === '' || form?.pips === undefined ? 0 : Number(form.pips);
    const tpNum = form?.takeProfit === '' || form?.takeProfit === undefined ? 0 : Number(form.takeProfit);

    if (!Number.isFinite(rrNum)) {
      return {
        valid: false,
        step: 2,
        fieldId: 'at-rr-input',
        message: 'Please enter a valid numeric Risk-to-Reward ratio.'
      };
    }
    if (rrNum < 0 || rrNum > 1000) {
      return {
        valid: false,
        step: 2,
        fieldId: 'at-rr-input',
        message: 'Planned / Realized RR must be between 0 and 1000.'
      };
    }
    if (!Number.isFinite(pipsNum)) {
      return {
        valid: false,
        step: 2,
        fieldId: 'at-pips-input',
        message: 'Please enter a valid numeric value for Pips Captured.'
      };
    }
    if (!Number.isFinite(tpNum)) {
      return {
        valid: false,
        step: 2,
        fieldId: 'at-pnl-input',
        message: 'Please enter a valid numeric amount for Trade P&L.'
      };
    }
  }

  return { valid: true, step, fieldId: '', message: '' };
};

export const validateAllSteps = (state) => {
  const s1 = validateStepFields(1, state);
  if (!s1.valid) return s1;
  const s2 = validateStepFields(2, state);
  if (!s2.valid) return s2;
  return { valid: true, step: 3, fieldId: '', message: '' };
};

/**
 * Checks whether user modified any trade fields beyond automatic background clock sync.
 */
export const hasUnsavedTradeChanges = (
  form,
  baselineForm,
  { customInstrument = '', baselineCustomInstrument = '', urlInput = '' } = {}
) => {
  if (!form || !baselineForm) return false;
  if (String(urlInput || '').trim() !== '') return true;
  if (String(customInstrument || '').trim() !== String(baselineCustomInstrument || '').trim()) return true;

  const keysToCompare = [
    'date',
    'time',
    'direction',
    'instrument',
    'levelTraded',
    'session',
    'bias',
    'result',
    'setupRating',
    'entryType',
    'confirmation',
    'emotion',
    'reasonEarlyExit',
    'marketCondition',
    'notes'
  ];

  for (const key of keysToCompare) {
    if (String(form[key] ?? '') !== String(baselineForm[key] ?? '')) {
      return true;
    }
  }

  if (Number(form.rr ?? 0) !== Number(baselineForm.rr ?? 0)) return true;
  if (Number(form.pips ?? 0) !== Number(baselineForm.pips ?? 0)) return true;
  if (Number(form.takeProfit ?? 0) !== Number(baselineForm.takeProfit ?? 0)) return true;

  const curMistakes = Array.isArray(form.mistakes) ? form.mistakes : ['None'];
  const baseMistakes = Array.isArray(baselineForm.mistakes) ? baselineForm.mistakes : ['None'];
  if (curMistakes.length !== baseMistakes.length || curMistakes.some((m, idx) => m !== baseMistakes[idx])) {
    return true;
  }

  const curImages = Array.isArray(form.images) ? form.images : [];
  const baseImages = Array.isArray(baselineForm.images) ? baselineForm.images : [];
  if (curImages.length !== baseImages.length || curImages.some((img, idx) => img !== baseImages[idx])) {
    return true;
  }

  return false;
};

export const buildAutoTradeIdPreview = ({
  isOtherInstrument,
  customInstrument,
  instrumentQuery,
  instrument,
  date,
  time
}) => {
  const pair = isOtherInstrument
    ? (String(customInstrument || '').trim() || 'TRADE')
    : (String(instrumentQuery || '').trim() || String(instrument || '').trim() || 'EURUSD');
  return buildBaseTradeIdentifier(pair, date, time);
};
