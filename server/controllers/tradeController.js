const mongoose = require('mongoose');
const Trade = require('../models/Trade');
const TradeAuditLog = require('../models/TradeAuditLog');
const {
  resequenceMinuteBuckets,
  standardizeUserTradeIdentifiers
} = require('../services/tradeIdentifierService');
const { AppError } = require('../middleware/errorHandler');
const { fetchEvaluatedTradesForUser, recordIntegrityFailuresForEvaluated } = require('../services/verifiedTradeService');
const { verifyTradeIntegrity, evaluateTradeCollectionIntegrity, INTEGRITY_STATUS } = require('../utils/tradeIntegrity');
const {
  recordTradeAuditEvent,
  reportTradeIntegrityFailure,
  verifyAuditLogChain
} = require('../services/auditService');
const { IntegrityViolationError } = require('../utils/cryptoErrors');
const {
  normalizeDirection,
  normalizeTradeResult,
  normalizeSetupRating,
  normalizeTimeHHmm,
  buildBaseTradeIdentifier,
  getEffectiveR,
  getEffectivePips,
  getEffectiveProfitUSD,
  getReferenceDateWindow
} = require('../utils/tradeClassification');

const expandSetupFilterValues = (raw) => {
  const norm = normalizeSetupRating(raw, '');
  if (norm === 'A') return ['A', 'A+'];
  if (norm === 'B') return ['B', 'B+'];
  if (norm === 'C') return ['C'];
  if (norm === 'D') return ['D', 'No Setup'];
  return [String(raw || '').trim()];
};

const {
  DEMO_TRADE_COUNT,
  generateDemoTrades,
  buildTradeDocumentsForInsert
} = require('../utils/demoTradeGenerator');

const toObjectId = (id) => (
  mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(String(id)) : id
);

const escapeRegex = (string) => {
  if (typeof string !== 'string') return '';
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const sanitizeCsvCell = (val) => {
  if (val === null || val === undefined) return '""';
  let str = String(val);
  // SEC-12: Neutralize spreadsheet formula injection characters (=, +, -, @, TAB, CR)
  if (/^[=+@\-\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

// @desc    Get all trades for logged-in user with filtering, pagination & search
// @route   GET /api/trades
// @access  Private
const getTrades = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 50,
      sortBy = 'date',
      order = 'desc',
      search,
      session,
      setupRating,
      result,
      instrument,
      emotion,
      timeframe,
      view,
      startDate,
      endDate,
      todayDate,
      includeFacets
    } = req.query;

    const ownerId = toObjectId(req.user._id);
    const andConditions = [];
    const searchAndConditions = [];

    // SEC-10: Search query sanitized against ReDoS attacks
    if (search && search !== 'undefined' && search !== 'null' && search.trim()) {
      const cleanSearch = escapeRegex(search.trim());
      const searchClause = {
        $or: [
          { tradeName: { $regex: cleanSearch, $options: 'i' } },
          { instrument: { $regex: cleanSearch, $options: 'i' } },
          { notes: { $regex: cleanSearch, $options: 'i' } },
          { levelTraded: { $regex: cleanSearch, $options: 'i' } }
        ]
      };
      andConditions.push(searchClause);
      searchAndConditions.push(searchClause);
    }

    const query = { userId: ownerId };

    // Explicit Filters
    const isValidParam = (v) => v && v !== 'undefined' && v !== 'null' && v !== 'All' && v.trim() !== '';

    const {
      todayStr,
      calendarWeekStart,
      calendarMonthStart,
      calendarYearStart
    } = getReferenceDateWindow(todayDate);

    if (isValidParam(session)) query.session = session.trim();
    if (isValidParam(setupRating)) {
      const expanded = expandSetupFilterValues(setupRating);
      query.setupRating = expanded.length === 1 ? expanded[0] : { $in: expanded };
    }
    if (isValidParam(result)) {
      const resUpper = result.trim().toUpperCase();
      if (resUpper === 'PENDING' || resUpper === 'DRAFT') {
        andConditions.push({
          $or: [
            { result: { $in: ['PENDING', 'DRAFT', 'UNKNOWN', '', null] } },
            { result: { $exists: false } }
          ]
        });
      } else {
        query.result = normalizeTradeResult(result);
      }
    }
    if (isValidParam(instrument)) query.instrument = instrument.trim();
    if (isValidParam(emotion)) {
      const emTrim = emotion.trim();
      if (emTrim === 'EMOTIONAL_ALL') {
        andConditions.push({
          $or: [
            { emotion: { $in: ['Fear', 'Greed', 'Impatient', 'Revenge', 'FOMO', 'Overconfident', 'Frustrated', 'Anxious', 'Hesitant', 'Bored'] } },
            { mistakes: { $in: ['FOMO', 'Revenge Trading', 'Emotional Execution', 'Greed'] } }
          ]
        });
      } else {
        query.emotion = emTrim;
      }
    }

    // Explicit Date range or structured timeframe (Today / Week / Month / Year)
    if (isValidParam(timeframe)) {
      const tfNorm = timeframe.trim().toLowerCase();
      if (tfNorm === 'today') {
        query.date = todayStr;
      } else if (tfNorm === 'week') {
        query.date = { $gte: calendarWeekStart, $lte: todayStr };
      } else if (tfNorm === 'month') {
        query.date = { $gte: calendarMonthStart, $lte: todayStr };
      } else if (tfNorm === 'year') {
        query.date = { $gte: calendarYearStart, $lte: todayStr };
      }
    } else if (isValidParam(startDate) || isValidParam(endDate)) {
      query.date = {};
      if (isValidParam(startDate)) query.date.$gte = startDate.trim();
      if (isValidParam(endDate)) query.date.$lte = endDate.trim();
    }

    // Quick View Filters (strict canonical results & explicit calendar ranges)
    if (view && view !== 'undefined' && view !== 'null' && view !== 'All Trades') {
      if (view === 'Today') {
        query.date = todayStr;
      } else if (view === 'This Week') {
        query.date = { $gte: calendarWeekStart, $lte: todayStr };
      } else if (view === 'This Month') {
        query.date = { $gte: calendarMonthStart, $lte: todayStr };
      } else if (view === 'Winning Trades') {
        query.result = 'WIN';
      } else if (view === 'Losing Trades') {
        query.result = 'LOSS';
      } else if (view === 'Breakeven Trades' || view === 'BE Trades') {
        query.result = 'BE';
      } else if (view === 'Pending / Draft') {
        andConditions.push({
          $or: [
            { result: { $in: ['PENDING', 'DRAFT', 'UNKNOWN', '', null] } },
            { result: { $exists: false } }
          ]
        });
      } else if (view === 'A Trades' || view === 'A+ Trades') {
        query.setupRating = { $in: ['A', 'A+'] };
      } else if (view === 'Early Exits') {
        andConditions.push({
          $or: [
            { reasonEarlyExit: { $nin: ['None', '', null] } },
            { mistakes: { $in: ['Early Exit', 'Moved SL', 'Cut Winner Early'] } }
          ]
        });
      } else if (view === 'Emotional Trades') {
        andConditions.push({
          $or: [
            { emotion: { $in: ['Fear', 'Greed', 'Impatient', 'Revenge', 'FOMO', 'Overconfident', 'Frustrated', 'Anxious', 'Hesitant', 'Bored'] } },
            { mistakes: { $in: ['FOMO', 'Revenge Trading', 'Emotional Execution', 'Greed'] } }
          ]
        });
      } else if (view === 'Mistake Trades') {
        query.mistakes = { $elemMatch: { $nin: ['None', ''] } };
      } else if (view === 'London Session') {
        query.session = { $in: ['London', 'London + New York'] };
      } else if (view === 'New York Session') {
        query.session = { $in: ['New York', 'London + New York'] };
      } else if (view === 'Asian Session') {
        query.session = 'Asian';
      }
    }

    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    // Deterministic chronological sorting across pagination
    const sortDir = order === 'asc' ? 1 : -1;
    const sortOptions = { [sortBy]: sortDir };
    if (sortBy !== 'date') sortOptions.date = sortDir;
    if (sortBy !== 'time') sortOptions.time = sortDir;
    sortOptions._id = sortDir;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(10000, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const facetMatch = { userId: ownerId };
    if (searchAndConditions.length > 0) {
      facetMatch.$and = searchAndConditions;
    }

    const shouldIncludeFacets = includeFacets !== 'false';

    const [trades, totalCount, facetRows] = await Promise.all([
      Trade.find(query).sort(sortOptions).skip(skip).limit(limitNum).lean(),
      Trade.countDocuments(query),
      shouldIncludeFacets
        ? Trade.aggregate([
            { $match: facetMatch },
            {
              $facet: {
                all: [{ $count: 'n' }],
                today: [{ $match: { date: todayStr } }, { $count: 'n' }],
                thisWeek: [{ $match: { date: { $gte: calendarWeekStart, $lte: todayStr } } }, { $count: 'n' }],
                thisMonth: [{ $match: { date: { $gte: calendarMonthStart, $lte: todayStr } } }, { $count: 'n' }],
                thisYear: [{ $match: { date: { $gte: calendarYearStart, $lte: todayStr } } }, { $count: 'n' }],
                win: [{ $match: { result: 'WIN' } }, { $count: 'n' }],
                loss: [{ $match: { result: 'LOSS' } }, { $count: 'n' }],
                be: [{ $match: { result: 'BE' } }, { $count: 'n' }],
                pending: [{
                  $match: {
                    $or: [
                      { result: { $in: ['PENDING', 'DRAFT', 'UNKNOWN', '', null] } },
                      { result: { $exists: false } }
                    ]
                  }
                }, { $count: 'n' }],
                aPlus: [{ $match: { setupRating: { $in: ['A', 'A+'] } } }, { $count: 'n' }],
                earlyExits: [{
                  $match: {
                    $or: [
                      { reasonEarlyExit: { $nin: ['None', '', null] } },
                      { mistakes: { $in: ['Early Exit', 'Moved SL', 'Cut Winner Early'] } }
                    ]
                  }
                }, { $count: 'n' }],
                emotional: [{
                  $match: {
                    $or: [
                      { emotion: { $in: ['Fear', 'Greed', 'Impatient', 'Revenge', 'FOMO', 'Overconfident', 'Frustrated', 'Anxious', 'Hesitant', 'Bored'] } },
                      { mistakes: { $in: ['FOMO', 'Revenge Trading', 'Emotional Execution', 'Greed'] } }
                    ]
                  }
                }, { $count: 'n' }],
                mistakes: [{ $match: { mistakes: { $elemMatch: { $nin: ['None', ''] } } } }, { $count: 'n' }],
                london: [{ $match: { session: { $in: ['London', 'London + New York'] } } }, { $count: 'n' }],
                newYork: [{ $match: { session: { $in: ['New York', 'London + New York'] } } }, { $count: 'n' }],
                asian: [{ $match: { session: 'Asian' } }, { $count: 'n' }],
                bySession: [{ $group: { _id: '$session', n: { $sum: 1 } } }],
                bySetup: [{ $group: { _id: '$setupRating', n: { $sum: 1 } } }],
                byEmotion: [{ $group: { _id: '$emotion', n: { $sum: 1 } } }]
              }
            }
          ])
        : Promise.resolve([])
    ]);

    const evaluatedPage = evaluateTradeCollectionIntegrity(trades);
    if (evaluatedPage.tamperedTrades.length > 0 || evaluatedPage.unverifiedTrades.length > 0) {
      await recordIntegrityFailuresForEvaluated(evaluatedPage, { userId: req.user._id, source: 'trades_list_page' });
    }

    const rawCounts = facetRows?.[0] || {};
    const getN = (arr) => (Array.isArray(arr) && arr[0]?.n ? arr[0].n : 0);
    const toGroupMap = (arr) => {
      const map = {};
      if (!Array.isArray(arr)) return map;
      for (const item of arr) {
        if (item?._id) map[item._id] = item.n || 0;
      }
      return map;
    };

    const sessionMap = toGroupMap(rawCounts.bySession);
    const setupMap = toGroupMap(rawCounts.bySetup);
    const emotionMap = toGroupMap(rawCounts.byEmotion);

    const structuredCounts = {
      all: getN(rawCounts.all),
      timeframe: {
        today: getN(rawCounts.today),
        week: getN(rawCounts.thisWeek),
        month: getN(rawCounts.thisMonth),
        year: getN(rawCounts.thisYear)
      },
      session: {
        London: sessionMap.London || 0,
        'New York': sessionMap['New York'] || 0,
        Asian: sessionMap.Asian || 0,
        'London + New York': sessionMap['London + New York'] || 0,
        Other: sessionMap.Other || 0
      },
      result: {
        WIN: getN(rawCounts.win),
        LOSS: getN(rawCounts.loss),
        BE: getN(rawCounts.be),
        PENDING: getN(rawCounts.pending)
      },
      setupRating: {
        A: (setupMap.A || 0) + (setupMap['A+'] || 0),
        B: (setupMap.B || 0) + (setupMap['B+'] || 0),
        C: setupMap.C || 0,
        D: (setupMap.D || 0) + (setupMap['No Setup'] || 0)
      },
      emotion: {
        EMOTIONAL_ALL: getN(rawCounts.emotional),
        ...emotionMap
      }
    };

    const filterCounts = {
      'All Trades': getN(rawCounts.all),
      Today: getN(rawCounts.today),
      'This Week': getN(rawCounts.thisWeek),
      'This Month': getN(rawCounts.thisMonth),
      'This Year': getN(rawCounts.thisYear),
      'Winning Trades': getN(rawCounts.win),
      'Losing Trades': getN(rawCounts.loss),
      'Breakeven Trades': getN(rawCounts.be),
      'Pending / Draft': getN(rawCounts.pending),
      'A Trades': getN(rawCounts.aPlus),
      'Early Exits': getN(rawCounts.earlyExits),
      'Emotional Trades': getN(rawCounts.emotional),
      'Mistake Trades': getN(rawCounts.mistakes),
      'London Session': getN(rawCounts.london),
      'New York Session': getN(rawCounts.newYork),
      'Asian Session': getN(rawCounts.asian)
    };

    res.json({
      success: true,
      count: trades.length,
      totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limitNum)),
      currentPage: pageNum,
      filterCounts: shouldIncludeFacets ? filterCounts : null,
      structuredCounts: shouldIncludeFacets ? structuredCounts : null,
      dateBoundaries: { todayStr, calendarWeekStart, calendarMonthStart, calendarYearStart },
      integritySummary: evaluatedPage.integritySummary,
      trades
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single trade by ID
// @route   GET /api/trades/:id
// @access  Private
const getTradeById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new AppError('Invalid trade ID format.', 400, 'INVALID_ID'));
    }

    const trade = await Trade.findOne({
      _id: req.params.id,
      userId: req.user._id
    }).lean();

    if (!trade) {
      return res.status(404).json({ success: false, message: 'Trade not found' });
    }

    const verif = verifyTradeIntegrity(trade);
    trade.integrityStatus = verif.status;
    trade.isHistoricalBaseline = Boolean(trade.integrityBaseline);
    if (verif.status === INTEGRITY_STATUS.TAMPERED || verif.status === INTEGRITY_STATUS.UNVERIFIED) {
      await reportTradeIntegrityFailure({
        trade,
        userId: req.user._id,
        reason: verif.reason || 'signature_mismatch',
        actor: { actorId: String(req.user._id), actorType: 'user', role: req.user.role || '' },
        source: 'get_trade_by_id'
      }).catch(() => {});
    }

    res.json({
      success: true,
      securityWarning: verif.status === INTEGRITY_STATUS.TAMPERED || verif.status === INTEGRITY_STATUS.UNVERIFIED,
      trade
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create new trade
// @route   POST /api/trades
// @desc    Create new trade
// @route   POST /api/trades
// @access  Private
const createTrade = async (req, res, next) => {
  const rawKey = (typeof req.get === 'function' && req.get('Idempotency-Key')) || req.body?.clientRequestId;
  const clientRequestId = typeof rawKey === 'string' && rawKey.trim()
    ? rawKey.trim().slice(0, 128)
    : undefined;

  try {
    if (clientRequestId) {
      const existingTrade = await Trade.findOne({
        userId: req.user._id,
        clientRequestId
      }).maxTimeMS(5000);
      if (existingTrade) {
        return res.status(200).json({
          success: true,
          deduplicated: true,
          trade: existingTrade
        });
      }
    }

    const rawTp = req.body.takeProfit !== undefined && req.body.takeProfit !== null && req.body.takeProfit !== ''
      ? Number(req.body.takeProfit)
      : (req.body.takeProfitUSD !== undefined && req.body.takeProfitUSD !== null && req.body.takeProfitUSD !== '' ? Number(req.body.takeProfitUSD) : 0);

    const shouldAutoIdentify = req.body.autoIdentifier === true || !String(req.body.tradeName || '').trim();
    const tradeData = {
      ...req.body,
      takeProfit: rawTp,
      takeProfitUSD: rawTp,
      userId: req.user._id
    };
    delete tradeData.autoIdentifier;

    if (shouldAutoIdentify) {
      tradeData.time = normalizeTimeHHmm(tradeData.time || '00:00');
      tradeData.tradeName = buildBaseTradeIdentifier(tradeData.instrument, tradeData.date, tradeData.time);
    }

    if (clientRequestId) {
      tradeData.clientRequestId = clientRequestId;
    } else {
      delete tradeData.clientRequestId;
    }

    if (req.body.images !== undefined) {
      tradeData.images = Array.isArray(req.body.images)
        ? req.body.images.filter((img) => typeof img === 'string' && img.trim() !== '').slice(0, 3)
        : [req.body.images].filter(Boolean).slice(0, 3);
    }

    const trade = new Trade(tradeData);
    await trade.save();

    if (shouldAutoIdentify) {
      const assignedMap = await resequenceMinuteBuckets(req.user._id, [
        { instrument: trade.instrument, date: trade.date, time: trade.time }
      ]);
      const finalName = assignedMap.get(String(trade._id));
      if (finalName && finalName !== trade.tradeName) {
        const refreshed = await Trade.findById(trade._id).lean();
        if (refreshed) {
          trade.tradeName = refreshed.tradeName;
          trade.integritySignature = refreshed.integritySignature;
          trade.recordVersion = refreshed.recordVersion;
        } else {
          trade.tradeName = finalName;
        }
      }
    }

    await recordTradeAuditEvent({
      tradeId: trade._id,
      userId: req.user._id,
      eventType: 'Trade Created',
      authorizedActor: {
        actorId: String(req.user._id),
        actorType: 'user',
        role: req.user.role || ''
      },
      previousSignature: '',
      updatedSignature: trade.integritySignature || '',
      recordVersion: trade.recordVersion || 1,
      changedFields: Object.keys(tradeData),
      metadata: { source: 'manual_create', instrument: trade.instrument }
    }).catch(() => {});

    res.status(201).json({ success: true, trade });
  } catch (error) {
    if (clientRequestId && error?.code === 11000) {
      try {
        const existingTrade = await Trade.findOne({
          userId: req.user._id,
          clientRequestId
        }).maxTimeMS(5000);
        if (existingTrade) {
          return res.status(200).json({
            success: true,
            deduplicated: true,
            trade: existingTrade
          });
        }
      } catch (lookupError) {
        return next(lookupError);
      }
    }
    next(error);
  }
};

// @desc    Update existing trade
// @route   PUT /api/trades/:id
// @access  Private
const updateTrade = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new AppError('Invalid trade ID format.', 400, 'INVALID_ID'));
    }

    let trade = await Trade.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!trade) {
      return res.status(404).json({ success: false, message: 'Trade not found' });
    }

    if (trade.integrityStatus === INTEGRITY_STATUS.TAMPERED || trade.integrityStatus === INTEGRITY_STATUS.UNVERIFIED) {
      await reportTradeIntegrityFailure({
        trade,
        userId: req.user._id,
        reason: 'update_blocked_compromised_trade',
        actor: { actorId: String(req.user._id), actorType: 'user', role: req.user.role || '' },
        source: 'update_trade',
        forceLog: true
      }).catch(() => {});
      return res.status(409).json({
        success: false,
        code: 'TRADE_TAMPERED',
        message: 'Security Violation: This trade failed cryptographic integrity verification and cannot be modified. Original database evidence is preserved.'
      });
    }

    const previousSignature = trade.integritySignature || '';

    if (req.body.direction !== undefined) {
      const normalizedDir = normalizeDirection(req.body.direction);
      if (!normalizedDir) {
        return next(new AppError('Direction must be Buy or Sell.', 422, 'VALIDATION_ERROR'));
      }
      req.body.direction = normalizedDir;
    }

    if (req.body.result !== undefined) {
      req.body.result = normalizeTradeResult(req.body.result);
    }

    if (req.body.takeProfit !== undefined || req.body.takeProfitUSD !== undefined) {
      const rawTp = req.body.takeProfit !== undefined && req.body.takeProfit !== null && req.body.takeProfit !== ''
        ? Number(req.body.takeProfit)
        : (req.body.takeProfitUSD !== undefined && req.body.takeProfitUSD !== null && req.body.takeProfitUSD !== '' ? Number(req.body.takeProfitUSD) : 0);
      req.body.takeProfit = rawTp;
      req.body.takeProfitUSD = rawTp;
    }

    if (req.body.images !== undefined) {
      req.body.images = Array.isArray(req.body.images)
        ? req.body.images.filter((img) => typeof img === 'string' && img.trim() !== '').slice(0, 3)
        : [req.body.images].filter(Boolean).slice(0, 3);
      req.body.screenshotUrl = req.body.images[0] || '';
      req.body.imageUrl = req.body.images[0] || '';
    }

    // SEC-11: Whitelist allowed fields cleanly while supporting direction, isPropTrade, and preserving independent bias unless explicitly supplied
    const allowedUpdateFields = [
      'tradeName', 'date', 'time', 'instrument', 'session', 'setupRating',
      'direction', 'bias', 'result', 'entryType', 'rr', 'rResult', 'pips', 'takeProfit',
      'takeProfitUSD', 'confirmation', 'emotion', 'reasonEarlyExit',
      'marketCondition', 'isPropTrade', 'mistakes', 'notes', 'levelTraded',
      'entryPrice', 'exitPrice', 'stopLoss', 'journalStatus',
      'images', 'screenshotUrl', 'imageUrl'
    ];

    const prevBucket = {
      instrument: trade.instrument,
      date: trade.date,
      time: trade.time
    };
    const didKeyFieldsChange =
      (req.body.date !== undefined && req.body.date !== trade.date) ||
      (req.body.time !== undefined && normalizeTimeHHmm(req.body.time) !== normalizeTimeHHmm(trade.time)) ||
      (req.body.instrument !== undefined && String(req.body.instrument).trim().toLowerCase() !== String(trade.instrument || '').trim().toLowerCase());
    const hasExplicitManualTradeName =
      req.body.tradeName !== undefined &&
      String(req.body.tradeName).trim() !== '' &&
      req.body.autoIdentifier !== true;
    const shouldAutoReidentify =
      req.body.autoIdentifier === true ||
      (!hasExplicitManualTradeName && (didKeyFieldsChange || !String(trade.tradeName || '').trim()));

    const changedFields = [];
    allowedUpdateFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        changedFields.push(field);
        trade[field] = req.body[field];
      }
    });

    if (shouldAutoReidentify) {
      trade.time = normalizeTimeHHmm(trade.time || '00:00');
      trade.tradeName = buildBaseTradeIdentifier(trade.instrument, trade.date, trade.time);
      if (!changedFields.includes('tradeName')) changedFields.push('tradeName');
    }

    await trade.save();

    if (shouldAutoReidentify) {
      const assignedMap = await resequenceMinuteBuckets(req.user._id, [
        prevBucket,
        { instrument: trade.instrument, date: trade.date, time: trade.time }
      ]);
      const finalName = assignedMap.get(String(trade._id));
      if (finalName && finalName !== trade.tradeName) {
        const refreshed = await Trade.findById(trade._id).lean();
        if (refreshed) {
          trade.tradeName = refreshed.tradeName;
          trade.integritySignature = refreshed.integritySignature;
          trade.recordVersion = refreshed.recordVersion;
        } else {
          trade.tradeName = finalName;
        }
      }
    }

    await recordTradeAuditEvent({
      tradeId: trade._id,
      userId: req.user._id,
      eventType: 'Trade Updated',
      authorizedActor: {
        actorId: String(req.user._id),
        actorType: 'user',
        role: req.user.role || ''
      },
      previousSignature,
      updatedSignature: trade.integritySignature || '',
      recordVersion: trade.recordVersion || 1,
      changedFields,
      metadata: { source: 'manual_update' }
    }).catch(() => {});

    res.json({ success: true, trade });
  } catch (error) {
    if (error instanceof IntegrityViolationError || error?.code === 'TRADE_TAMPERED') {
      return res.status(409).json({
        success: false,
        code: 'TRADE_TAMPERED',
        message: error.message
      });
    }
    next(error);
  }
};

// @desc    Delete trade
// @route   DELETE /api/trades/:id
// @access  Private
const deleteTrade = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new AppError('Invalid trade ID format.', 400, 'INVALID_ID'));
    }

    const trade = await Trade.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!trade) {
      return res.status(404).json({ success: false, message: 'Trade not found' });
    }

    await recordTradeAuditEvent({
      tradeId: trade._id,
      userId: req.user._id,
      eventType: 'Trade Deleted',
      authorizedActor: {
        actorId: String(req.user._id),
        actorType: 'user',
        role: req.user.role || ''
      },
      previousSignature: trade.integritySignature || '',
      updatedSignature: '',
      recordVersion: trade.recordVersion || 1,
      changedFields: [],
      metadata: { source: 'manual_delete', instrument: trade.instrument || '' }
    }).catch(() => {});

    await resequenceMinuteBuckets(req.user._id, [
      { instrument: trade.instrument, date: trade.date, time: trade.time }
    ]);

    res.json({ success: true, message: 'Trade removed successfully' });
  } catch (error) {
    next(error);
  }
};

// @desc    Clear all trades for logged in user
// @route   DELETE /api/trades
// @access  Private
const clearAllTrades = async (req, res, next) => {
  try {
    const existingTrades = await Trade.find({ userId: req.user._id })
      .select('_id integritySignature recordVersion')
      .lean();
    await Trade.deleteMany({ userId: req.user._id });
    for (const item of existingTrades.slice(0, 200)) {
      await recordTradeAuditEvent({
        tradeId: item._id,
        userId: req.user._id,
        eventType: 'Trade Deleted',
        authorizedActor: {
          actorId: String(req.user._id),
          actorType: 'user',
          role: req.user.role || ''
        },
        previousSignature: item.integritySignature || '',
        updatedSignature: '',
        recordVersion: item.recordVersion || 1,
        changedFields: [],
        metadata: { source: 'clear_all_trades' }
      }).catch(() => {});
    }
    res.json({ success: true, message: 'All trades cleared successfully' });
  } catch (error) {
    next(error);
  }
};

// @desc    Export all trades as CSV
// @route   GET /api/trades/export/csv
// @access  Private
const exportTradesCSV = async (req, res, next) => {
  try {
    const evaluated = await fetchEvaluatedTradesForUser(
      req.user._id,
      { userId: req.user._id },
      { sort: { date: -1, time: -1, _id: -1 }, source: 'csv_export' }
    );
    const trades = evaluated.allTrades || [];

    const headers = [
      'Trade Name',
      'Date',
      'Time',
      'Instrument',
      'Direction',
      'Session',
      'Setup Rating',
      'Bias',
      'Result',
      'RR',
      'R Result',
      'Pips',
      'Take Profit (USD)',
      'Entry Type',
      'Confirmation',
      'Emotion',
      'Reason Early Exit',
      'Market Condition',
      'Mistakes',
      'Discipline Score',
      'Grade',
      'Integrity Status',
      'Notes',
      'Chart Image / Screenshot'
    ];

    const rows = trades.map(t => {
      const isCompromised =
        t.integrityStatus === INTEGRITY_STATUS.TAMPERED ||
        t.integrityStatus === INTEGRITY_STATUS.UNVERIFIED;
      return [
        sanitizeCsvCell(t.tradeName || ''),
        sanitizeCsvCell(t.date || ''),
        sanitizeCsvCell(t.time || ''),
        sanitizeCsvCell(t.instrument || ''),
        sanitizeCsvCell(normalizeDirection(t.direction) || (t.bias === 'Bearish' ? 'Sell' : 'Buy')),
        sanitizeCsvCell(t.session || ''),
        sanitizeCsvCell(normalizeSetupRating(t.setupRating, 'D')),
        sanitizeCsvCell(t.bias || ''),
        sanitizeCsvCell(isCompromised ? 'TAMPERED_EXCLUDED' : normalizeTradeResult(t)),
        isCompromised ? '' : (t.rr !== undefined && t.rr !== null ? t.rr : 0),
        isCompromised ? '' : getEffectiveR(t),
        isCompromised ? '' : getEffectivePips(t),
        isCompromised ? '' : getEffectiveProfitUSD(t),
        sanitizeCsvCell(t.entryType || ''),
        sanitizeCsvCell(t.confirmation || ''),
        sanitizeCsvCell(t.emotion || ''),
        sanitizeCsvCell(t.reasonEarlyExit || ''),
        sanitizeCsvCell(t.marketCondition || ''),
        sanitizeCsvCell((t.mistakes || []).join('; ')),
        isCompromised ? '' : (t.disciplineScore !== undefined && t.disciplineScore !== null ? t.disciplineScore : ''),
        sanitizeCsvCell(t.tradeGrade || ''),
        sanitizeCsvCell(t.integrityStatus || INTEGRITY_STATUS.LEGACY_PENDING_VERIFICATION),
        sanitizeCsvCell(t.notes || ''),
        sanitizeCsvCell(Array.isArray(t.images) && t.images.length > 0 ? t.images.join('; ') : t.screenshotUrl || t.imageUrl || '')
      ];
    });

    if (evaluated.integritySummary?.hasSecurityWarning) {
      res.setHeader('X-TradeJourn-Integrity-Warning', String(evaluated.integritySummary.warningMessage || 'Tampered records excluded'));
    }

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="tradejourn_export.csv"');
    res.status(200).send(csvContent);
  } catch (error) {
    next(error);
  }
};

// @desc    Detect suspected duplicate trades for non-destructive user review
// @route   GET /api/trades/duplicates
// @access  Private
const checkSuspectedDuplicates = async (req, res, next) => {
  try {
    const ownerId = toObjectId(req.user._id);
    const groups = await Trade.aggregate([
      { $match: { userId: ownerId } },
      {
        $group: {
          _id: {
            date: '$date',
            time: '$time',
            instrument: '$instrument',
            direction: '$direction',
            result: '$result',
            takeProfitUSD: '$takeProfitUSD'
          },
          count: { $sum: 1 },
          ids: { $push: '$_id' },
          createdAts: { $push: '$createdAt' }
        }
      },
      { $match: { count: { $gt: 1 } } },
      { $sort: { '_id.date': -1, '_id.time': -1 } },
      { $limit: 50 }
    ]);

    res.json({
      success: true,
      totalSuspectedGroups: groups.length,
      duplicateGroups: groups.map((g) => ({
        date: g._id.date,
        time: g._id.time,
        instrument: g._id.instrument,
        direction: g._id.direction,
        result: g._id.result,
        takeProfitUSD: g._id.takeProfitUSD,
        tradeName: g._id.tradeName,
        count: g.count,
        tradeIds: g.ids
      }))
    });
  } catch (error) {
    next(error);
  }
};

const seedTradesForUser = async (userId, count = DEMO_TRADE_COUNT) => {
  await Trade.deleteMany({ userId });
  const sampleTrades = generateDemoTrades(count);
  const docs = buildTradeDocumentsForInsert(userId, sampleTrades);
  const createdTrades = await Trade.insertMany(docs, { ordered: true });
  return createdTrades;
};

function parseCsvLines(csvText) {
  const lines = String(csvText || '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const parseLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = parseLine(lines[0]).map((h) => h.toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseLine(lines[i]);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cells[idx] ?? '';
    });
    rows.push(row);
  }
  return rows;
}

// @desc    Import trades from CSV or validated JSON rows with backend integrity signing
// @route   POST /api/trades/import/csv
// @access  Private
const importTradesCSV = async (req, res, next) => {
  try {
    const { csv, rows: inputRows } = req.body || {};
    const parsedRows = Array.isArray(inputRows)
      ? inputRows
      : (typeof csv === 'string' && csv.trim() ? parseCsvLines(csv) : []);

    if (!parsedRows.length) {
      return next(new AppError('Provide non-empty CSV text or rows array for import.', 400, 'EMPTY_IMPORT'));
    }
    if (parsedRows.length > 500) {
      return next(new AppError('CSV import is limited to 500 rows per batch.', 400, 'IMPORT_LIMIT_EXCEEDED'));
    }

    const docs = parsedRows.map((r) => {
      const dateVal = String(r.date || r.Date || new Date().toISOString().slice(0, 10)).trim();
      const timeVal = normalizeTimeHHmm(String(r.time || r.Time || '00:00').trim());
      const instrumentVal = String(r.instrument || r.Instrument || 'EURUSD').trim().toUpperCase();
      const dirVal = normalizeDirection(r.direction || r.Direction || 'Buy') || 'Buy';
      const tpVal = Number(r['take profit (usd)'] ?? r.takeProfitUSD ?? r.takeProfit ?? 0) || 0;
      const rrVal = Number(r.rr ?? r.RR ?? 1) || 1;
      const pipsVal = Number(r.pips ?? r.Pips ?? 0) || 0;
      const rawRes = r.result || r.Result || (tpVal > 0 ? 'WIN' : tpVal < 0 ? 'LOSS' : 'BE');
      const resultVal = normalizeTradeResult(rawRes);
      const baseName = buildBaseTradeIdentifier(instrumentVal, dateVal, timeVal);

      return {
        userId: req.user._id,
        tradeName: String(r.tradeName || r['trade name'] || '').trim() || baseName,
        date: dateVal,
        time: timeVal,
        instrument: instrumentVal,
        direction: dirVal,
        session: String(r.session || r.Session || 'London').trim() || 'London',
        setupRating: normalizeSetupRating(r.setupRating || r['setup rating'], 'A'),
        bias: String(r.bias || r.Bias || (dirVal === 'Sell' ? 'Bearish' : 'Bullish')).trim(),
        result: resultVal,
        rr: rrVal,
        rResult: Number(r.rResult ?? r['r result'] ?? (resultVal === 'WIN' ? rrVal : resultVal === 'LOSS' ? -1 : 0)) || 0,
        pips: pipsVal,
        takeProfit: tpVal,
        takeProfitUSD: tpVal,
        entryPrice: Number(r.entryPrice || 0) || 0,
        exitPrice: Number(r.exitPrice || 0) || 0,
        stopLoss: Number(r.stopLoss || 0) || 0,
        lotSize: Number(r.lotSize || 0) || 0,
        commission: Number(r.commission || 0) || 0,
        swap: Number(r.swap || 0) || 0,
        emotion: String(r.emotion || r.Emotion || 'Calm').trim() || 'Calm',
        notes: String(r.notes || r.Notes || '').trim(),
        journalStatus: 'completed'
      };
    });

    const createdTrades = await Trade.insertMany(docs, { ordered: true });
    const buckets = createdTrades.map((t) => ({ instrument: t.instrument, date: t.date, time: t.time }));
    await resequenceMinuteBuckets(req.user._id, buckets);

    const refreshed = await Trade.find({ _id: { $in: createdTrades.map((t) => t._id) } }).lean();
    for (const tr of refreshed) {
      await recordTradeAuditEvent({
        tradeId: tr._id,
        userId: req.user._id,
        eventType: 'Trade Imported',
        authorizedActor: { actorId: String(req.user._id), actorType: 'user', role: req.user.role || '' },
        previousSignature: '',
        updatedSignature: tr.integritySignature || '',
        recordVersion: tr.recordVersion || 1,
        changedFields: ['*'],
        metadata: { source: 'csv_import', instrument: tr.instrument }
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      count: refreshed.length,
      trades: refreshed
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Fetch tamper-evident TradeAuditLog entries & chain verification for user
// @route   GET /api/trades/audit-logs
// @access  Private
const getTradeAuditLogs = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query?.tradeId && mongoose.Types.ObjectId.isValid(req.query.tradeId)) {
      filter.tradeId = req.query.tradeId;
    }
    const [logs, chainVerification] = await Promise.all([
      TradeAuditLog.find(filter).sort({ sequenceNumber: -1 }).limit(100).lean(),
      verifyAuditLogChain(req.user._id)
    ]);
    res.json({
      success: true,
      chainVerification,
      logs
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Seed realistic sample trades for the currently logged in user
// @route   POST /api/trades/seed
// @access  Private
const seedSampleTrades = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const requestedCount = Number(req.body?.count || req.query?.count) || DEMO_TRADE_COUNT;
    const safeCount = Math.max(1, Math.min(2000, Math.floor(requestedCount)));
    const createdTrades = await seedTradesForUser(userId, safeCount);

    res.status(201).json({
      success: true,
      message: `Successfully seeded ${createdTrades.length} sample trades.`,
      count: createdTrades.length,
      trades: createdTrades
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Standardize all trade identifiers for the logged in user
// @route   POST /api/trades/standardize
// @access  Private
const standardizeTrades = async (req, res, next) => {
  try {
    const summary = await standardizeUserTradeIdentifiers(req.user._id);
    res.json({
      success: true,
      ...summary
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getTrades,
  getTradeById,
  createTrade,
  updateTrade,
  deleteTrade,
  clearAllTrades,
  exportTradesCSV,
  importTradesCSV,
  getTradeAuditLogs,
  seedSampleTrades,
  seedTradesForUser,
  checkSuspectedDuplicates,
  standardizeTrades
};
