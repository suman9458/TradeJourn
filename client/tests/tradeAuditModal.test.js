import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_AUDIT_CHARTS,
  getInstrumentCategory,
  formatAuditTradeDate,
  getDisciplineGradeFromScore,
  getDisciplineRingGeometry,
  getTradeAuditPermissions,
  resolveTradeTakeProfitValue,
  getTradeAuditModel
} from '../src/utils/tradeAuditModalMetrics.js';

describe('tradeAuditModalMetrics helpers', () => {
  it('classifies gold/metals, crypto, indices, forex, and fallback instruments accurately', () => {
    assert.equal(getInstrumentCategory('XAUUSD'), 'gold');
    assert.equal(getInstrumentCategory('GOLD'), 'gold');
    assert.equal(getInstrumentCategory('XAGUSD'), 'gold');
    assert.equal(getInstrumentCategory('USOIL'), 'gold');

    assert.equal(getInstrumentCategory('BTCUSD'), 'crypto');
    assert.equal(getInstrumentCategory('ETH/USD'), 'crypto');
    assert.equal(getInstrumentCategory('SOLUSDT'), 'crypto');

    assert.equal(getInstrumentCategory('NAS100'), 'index');
    assert.equal(getInstrumentCategory('SPX500'), 'index');
    assert.equal(getInstrumentCategory('NIFTY50'), 'index');
    assert.equal(getInstrumentCategory('DAX40'), 'index');

    assert.equal(getInstrumentCategory('EURUSD'), 'forex');
    assert.equal(getInstrumentCategory('USD/JPY'), 'forex');
    assert.equal(getInstrumentCategory('GBPUSD'), 'forex');

    assert.equal(getInstrumentCategory('AAPL'), 'other');
    assert.equal(getInstrumentCategory(''), 'other');
    assert.equal(getInstrumentCategory(null), 'other');
  });

  it('formats trade dates into readable "DD Mon YYYY" format safely', () => {
    assert.equal(formatAuditTradeDate('2026-12-26'), '26 Dec 2026');
    assert.equal(formatAuditTradeDate('2026-01-05T14:20:00.000Z'), '5 Jan 2026');
    assert.equal(formatAuditTradeDate(''), 'Not recorded');
    assert.equal(formatAuditTradeDate('Invalid-Date'), 'Invalid-Date');
  });

  it('computes discipline grade thresholds and SVG progress ring geometry without NaN', () => {
    assert.equal(getDisciplineGradeFromScore(100), 'Elite');
    assert.equal(getDisciplineGradeFromScore(90), 'Elite');
    assert.equal(getDisciplineGradeFromScore(75), 'Good');
    assert.equal(getDisciplineGradeFromScore(60), 'Average');
    assert.equal(getDisciplineGradeFromScore(45), 'Needs Improvement');

    const full = getDisciplineRingGeometry(100, 19, 4);
    assert.equal(full.size, 46);
    assert.equal(full.dashOffset, 0);

    const half = getDisciplineRingGeometry(50, 19, 4);
    assert.ok(Math.abs(half.dashOffset - half.circumference * 0.5) < 1e-9);

    const empty = getDisciplineRingGeometry(null, 19, 4);
    assert.equal(empty.progressPct, 0);
    assert.equal(empty.dashOffset, empty.circumference);
    assert.ok(Number.isFinite(empty.dashOffset));

    const clamped = getDisciplineRingGeometry(250, 19, 4);
    assert.equal(clamped.progressPct, 100);
    assert.equal(clamped.dashOffset, 0);
  });

  it('enforces editing permissions for standard, MT5, tampered, and demo accounts', () => {
    const standardUser = { _id: 'u1', isDemo: false, role: 'user' };
    const demoUser = { _id: 'demo', isDemo: true, role: 'demo' };

    const manualTrade = { _id: 't1', isFromMT5: false, integrityStatus: 'VERIFIED' };
    assert.deepEqual(getTradeAuditPermissions(manualTrade, standardUser), {
      isDemo: false,
      isCompromised: false,
      isFromMT5: false,
      canEditDetails: true,
      canEditNotes: true,
      canEditCharts: true
    });

    const mt5Trade = { _id: 't2', isFromMT5: true, integrityStatus: 'VERIFIED' };
    assert.deepEqual(getTradeAuditPermissions(mt5Trade, standardUser), {
      isDemo: false,
      isCompromised: false,
      isFromMT5: true,
      canEditDetails: false,
      canEditNotes: true,
      canEditCharts: true
    });

    const tamperedTrade = { _id: 't3', isFromMT5: false, integrityStatus: 'TAMPERED' };
    assert.deepEqual(getTradeAuditPermissions(tamperedTrade, standardUser), {
      isDemo: false,
      isCompromised: true,
      isFromMT5: false,
      canEditDetails: false,
      canEditNotes: false,
      canEditCharts: false
    });

    assert.deepEqual(getTradeAuditPermissions(manualTrade, demoUser), {
      isDemo: true,
      isCompromised: false,
      isFromMT5: false,
      canEditDetails: false,
      canEditNotes: false,
      canEditCharts: false
    });
  });

  it('preserves distinction between realized P&L and take profit across LOSS, BE, and pip-based outcomes', () => {
    const winTrade = {
      _id: 'trade_123',
      tradeName: 'xauusd261220261843',
      instrument: 'XAUUSD',
      direction: 'Buy',
      date: '2026-12-26',
      time: '18:43',
      session: 'New York',
      result: 'WIN',
      takeProfit: 320,
      rResult: 1.5,
      disciplineScore: 95,
      setupRating: 'A+',
      emotion: 'Calm',
      bias: 'Bullish',
      marketCondition: 'Trending',
      levelTraded: '1 min H2',
      entryType: 'Confirmation',
      reasonEarlyExit: '',
      mistakes: ['None', 'Early Exit'],
      notes: 'Waited cleanly for NY open sweep.',
      images: ['https://cdn.example.com/1.png', 'https://cdn.example.com/2.png']
    };

    const model = getTradeAuditModel(winTrade);
    assert.equal(model.instrument, 'XAUUSD');
    assert.equal(model.instrumentCategory, 'gold');
    assert.equal(model.side, 'Buy');
    assert.equal(model.result, 'WIN');
    assert.equal(model.setupRating, 'A');
    assert.equal(model.netPnl, 320);
    assert.equal(model.takeProfitValue, 320);
    assert.equal(resolveTradeTakeProfitValue(winTrade), 320);
    assert.equal(model.rMultiple, 1.5);
    assert.equal(model.disciplineScore, 95);
    assert.equal(model.disciplineGrade, 'Elite');
    assert.equal(model.disciplineTone, 'profit');
    assert.equal(model.earlyExitCatalyst, 'None');
    assert.deepEqual(model.mistakes, ['Early Exit']);
    assert.equal(model.notesCount, 1);
    assert.equal(model.charts.length, 2);
    assert.equal(model.slotsAvailable, MAX_AUDIT_CHARTS - 2);
    assert.equal(model.tradeIdDisplay, 'xauusd261220261843');
    assert.equal(model.formattedDate, '26 Dec 2026');

    const lossModel = getTradeAuditModel({ ...winTrade, result: 'LOSS', takeProfit: 150, rResult: -1 });
    assert.equal(lossModel.netPnl, -150);
    assert.equal(lossModel.takeProfitValue, 150);
    assert.equal(lossModel.rMultiple, -1);

    const beModel = getTradeAuditModel({ ...winTrade, result: 'BE', takeProfit: 200, rResult: 0 });
    assert.equal(beModel.netPnl, 0);
    assert.equal(beModel.takeProfitValue, 200);
    assert.equal(beModel.rMultiple, 0);

    const pipFallbackModel = getTradeAuditModel({ ...winTrade, result: 'WIN', takeProfit: 0, pips: 230 });
    assert.equal(pipFallbackModel.netPnl, 230);
    assert.equal(pipFallbackModel.takeProfitValue, 0);
  });

  it('handles missing, zero, pending, and legacy fields without NaN or undefined strings', () => {
    const emptyPendingTrade = {
      _id: 't_empty',
      instrument: '',
      result: 'PENDING',
      levelTraded: '-',
      mistakes: ['None', '  ']
    };

    const model = getTradeAuditModel(emptyPendingTrade);
    assert.equal(model.instrument, 'Not recorded');
    assert.equal(model.netPnl, null);
    assert.equal(model.rMultiple, null);
    assert.equal(model.hasDisciplineScore, false);
    assert.equal(model.disciplineScore, null);
    assert.equal(model.disciplineGrade, 'Not recorded');
    assert.equal(model.disciplineTone, 'neutral');
    assert.equal(model.technicalLevel, 'Not recorded');
    assert.equal(model.takeProfitValue, null);
    assert.equal(model.mistakes.length, 0);
    assert.equal(model.notesCount, 0);
    assert.equal(model.charts.length, 0);
    assert.equal(model.slotsAvailable, 3);
    assert.equal(model.tradeIdDisplay, 't_empty');
  });
});
