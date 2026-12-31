import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PRESET_INSTRUMENTS,
  SETUP_RATING_OPTIONS,
  SESSION_OPTIONS,
  BIAS_OPTIONS,
  MARKET_REGIME_OPTIONS,
  ENTRY_TRIGGER_OPTIONS,
  CONFIRMATION_OPTIONS,
  EXECUTION_RESULT_PRIMARY,
  EXECUTION_RESULT_SECONDARY,
  EARLY_EXIT_OPTIONS,
  EMOTION_OPTIONS,
  MISTAKE_OPTIONS,
  getInitialFormState,
  buildInitialFormFromTrade,
  createInitialFinancialCache,
  transitionExecutionResult,
  toggleMistakeSelection,
  sanitizeNumericInputString,
  getSignedPreviewMetrics,
  validateStepFields,
  validateAllSteps,
  hasUnsavedTradeChanges,
  buildAutoTradeIdPreview,
  formatDateDDMMYYYYDisplay,
  getSetupRatingDescription
} from '../src/utils/addTradeModalHelpers.js';

test('preserves all existing Add Trade options, defaults, descriptions, and Edit Trade prefill', () => {
  const fixedDate = new Date(2026, 11, 30, 9, 48);
  const initial = getInitialFormState(fixedDate);

  assert.equal(initial.date, '2026-12-30');
  assert.equal(initial.time, '09:48');
  assert.equal(initial.instrument, 'EURUSD');
  assert.equal(initial.direction, 'Buy');
  assert.equal(initial.session, 'London');
  assert.equal(initial.setupRating, 'A');
  assert.deepEqual(initial.mistakes, ['None']);
  assert.equal(initial.reasonEarlyExit, 'None');

  assert.equal(SETUP_RATING_OPTIONS.length, 4);
  assert.deepEqual(SETUP_RATING_OPTIONS.map((o) => o.value), ['A', 'B', 'C', 'D']);
  assert.equal(getSetupRatingDescription('A'), 'Highest Conviction');
  assert.equal(getSetupRatingDescription('B'), 'Solid Playbook');
  assert.equal(getSetupRatingDescription('C'), 'Marginal Edge');
  assert.equal(getSetupRatingDescription('D'), 'Low Edge / Impulse');
  assert.equal(getSetupRatingDescription('A+'), 'Highest Conviction');
  assert.equal(getSetupRatingDescription('No Setup'), 'Low Edge / Impulse');
  assert.ok(SESSION_OPTIONS.some((o) => o.value === 'London + New York'));
  assert.ok(BIAS_OPTIONS.some((o) => o.value === 'Neutral'));
  assert.equal(MARKET_REGIME_OPTIONS.length, 5);
  assert.equal(ENTRY_TRIGGER_OPTIONS.length, 6);
  assert.equal(CONFIRMATION_OPTIONS.length, 3);
  assert.equal(EXECUTION_RESULT_PRIMARY.length, 3);
  assert.equal(EXECUTION_RESULT_SECONDARY.length, 2);
  assert.equal(EARLY_EXIT_OPTIONS.length, 11);
  assert.equal(EMOTION_OPTIONS.length, 14);
  assert.equal(MISTAKE_OPTIONS.length, 17);
  assert.ok(PRESET_INSTRUMENTS.includes('XAUUSD'));

  // Edit trade prefill converts stored negative loss into positive UI magnitude without losing fields
  const prefilledLoss = buildInitialFormFromTrade({
    _id: 'trade_123',
    tradeName: 'xauusd291220261430',
    date: '2026-12-29',
    time: '14:30',
    instrument: 'XAUUSD',
    direction: 'Sell',
    bias: 'Bearish',
    session: 'New York',
    levelTraded: 'Order Block',
    setupRating: 'B+',
    result: 'LOSS',
    rr: 2,
    pips: -25,
    takeProfit: -240,
    reasonEarlyExit: 'Fear',
    mistakes: ['Early Exit', 'Fear'],
    notes: 'Closed before SL trigger',
    images: ['https://res.cloudinary.com/demo/image/upload/v1/chart1.png']
  });

  assert.equal(prefilledLoss.direction, 'Sell');
  assert.equal(prefilledLoss.setupRating, 'B');
  assert.equal(prefilledLoss.result, 'LOSS');
  assert.equal(prefilledLoss.takeProfit, 240);
  assert.equal(prefilledLoss.reasonEarlyExit, 'Fear');
  assert.deepEqual(prefilledLoss.mistakes, ['Early Exit', 'Fear']);
  assert.equal(prefilledLoss.images.length, 1);
});

test('generates canonical Pair + DDMMYYYY + HHmm Auto Trade IDs dynamically', () => {
  assert.equal(
    buildAutoTradeIdPreview({
      isOtherInstrument: false,
      customInstrument: '',
      instrumentQuery: 'EURUSD',
      instrument: 'EURUSD',
      date: '2026-12-30',
      time: '09:48'
    }),
    'eurusd301220260948'
  );

  assert.equal(
    buildAutoTradeIdPreview({
      isOtherInstrument: true,
      customInstrument: 'NIFTY 25000 CE',
      instrumentQuery: 'NIFTY 25000 CE',
      instrument: 'NIFTY 25000 CE',
      date: '2026-12-30',
      time: '13:05'
    }),
    'nifty25000ce301220261305'
  );

  assert.equal(formatDateDDMMYYYYDisplay('2026-12-30'), '30/12/2026');
});

test('preserves financial inputs per execution result state across switches and normalizes preview signs', () => {
  const formStart = {
    ...getInitialFormState(),
    result: 'WIN',
    takeProfit: 320,
    pips: 42,
    rr: 2.5
  };
  let cache = createInitialFinancialCache(formStart);

  // Switch WIN -> BE (zeros display without wiping WIN's cached numbers)
  const toBe = transitionExecutionResult({ form: formStart, nextResult: 'BE', financialCache: cache });
  cache = toBe.nextCache;
  assert.equal(toBe.nextForm.result, 'BE');
  assert.equal(toBe.nextForm.takeProfit, 0);

  // Switch BE -> LOSS and customize LOSS figures
  const toLoss = transitionExecutionResult({ form: toBe.nextForm, nextResult: 'LOSS', financialCache: cache });
  cache = toLoss.nextCache;
  const customizedLossForm = { ...toLoss.nextForm, takeProfit: 95, pips: 18, rr: 1.5 };

  // Switch LOSS -> WIN -> restores exact $320, 42 pips, 2.5R!
  const backToWin = transitionExecutionResult({ form: customizedLossForm, nextResult: 'WIN', financialCache: cache });
  assert.equal(backToWin.nextForm.result, 'WIN');
  assert.equal(backToWin.nextForm.takeProfit, 320);
  assert.equal(backToWin.nextForm.pips, 42);
  assert.equal(backToWin.nextForm.rr, 2.5);

  // Switch WIN -> LOSS -> restores exact $95, 18 pips!
  const backToLoss = transitionExecutionResult({ form: backToWin.nextForm, nextResult: 'LOSS', financialCache: backToWin.nextCache });
  assert.equal(backToLoss.nextForm.takeProfit, 95);
  assert.equal(backToLoss.nextForm.pips, 18);

  // Signed preview calculations prevent double-negation
  const lossMetricsPos = getSignedPreviewMetrics({ result: 'LOSS', takeProfit: '150', pips: '20', rr: '2' });
  const lossMetricsNeg = getSignedPreviewMetrics({ result: 'LOSS', takeProfit: '-150', pips: '-20', rr: '2' });
  assert.equal(lossMetricsPos.signedProfit, -150);
  assert.equal(lossMetricsNeg.signedProfit, -150);
  assert.equal(lossMetricsPos.signedPips, -20);
  assert.equal(lossMetricsPos.displayR, -1);

  const beMetrics = getSignedPreviewMetrics({ result: 'BE', takeProfit: '150', pips: '20', rr: '2' });
  assert.equal(beMetrics.signedProfit, 0);
  assert.equal(beMetrics.signedPips, 0);
  assert.equal(beMetrics.displayR, 0);

  assert.equal(sanitizeNumericInputString('0150'), '150');
});

test('manages mistake multi-select chips cleanly with None mutual exclusion', () => {
  let mistakes = ['None'];

  mistakes = toggleMistakeSelection(mistakes, 'FOMO');
  assert.deepEqual(mistakes, ['FOMO']);

  mistakes = toggleMistakeSelection(mistakes, 'Early Entry');
  assert.deepEqual(mistakes, ['FOMO', 'Early Entry']);

  // Deselecting all returns to ['None']
  mistakes = toggleMistakeSelection(mistakes, 'FOMO');
  mistakes = toggleMistakeSelection(mistakes, 'Early Entry');
  assert.deepEqual(mistakes, ['None']);

  // Clicking None clears all active mistakes
  mistakes = toggleMistakeSelection(['FOMO', 'Moved SL'], 'None');
  assert.deepEqual(mistakes, ['None']);
});

test('validates fields across all 3 steps and tracks unsaved changes accurately', () => {
  const baseForm = getInitialFormState(new Date(2026, 11, 30, 9, 48));

  // Invalid date in Step 1 caught
  const badDate = validateStepFields(1, {
    form: { ...baseForm, date: '2026-02-31' },
    isOtherInstrument: false,
    customInstrument: '',
    instrumentQuery: 'EURUSD'
  });
  assert.equal(badDate.valid, false);
  assert.equal(badDate.step, 1);
  assert.equal(badDate.fieldId, 'at-date-input');

  // Empty custom instrument caught
  const badCustom = validateStepFields(1, {
    form: baseForm,
    isOtherInstrument: true,
    customInstrument: '',
    instrumentQuery: 'CUSTOMX'
  });
  assert.equal(badCustom.valid, false);
  assert.equal(badCustom.fieldId, 'at-custom-instrument');

  // Negative RR caught on Step 2 / full validation
  const badRr = validateAllSteps({
    form: { ...baseForm, rr: -2 },
    isOtherInstrument: false,
    customInstrument: '',
    instrumentQuery: 'EURUSD'
  });
  assert.equal(badRr.valid, false);
  assert.equal(badRr.step, 2);
  assert.equal(badRr.fieldId, 'at-rr-input');

  // Unsaved changes guard stays false when untouched and true when modified
  assert.equal(hasUnsavedTradeChanges(baseForm, { ...baseForm }), false);
  assert.equal(hasUnsavedTradeChanges({ ...baseForm, notes: 'Waited for sweep' }, baseForm), true);
  assert.equal(
    hasUnsavedTradeChanges(baseForm, baseForm, {
      customInstrument: 'RELIANCE',
      baselineCustomInstrument: 'RELIANCE'
    }),
    false
  );
  assert.equal(
    hasUnsavedTradeChanges(baseForm, baseForm, {
      customInstrument: 'INFY',
      baselineCustomInstrument: 'RELIANCE'
    }),
    true
  );
});
