const mongoose = require('mongoose');
const Trade = require('../models/Trade');
const { AppError } = require('../middleware/errorHandler');
const {
  normalizeDirection,
  normalizeTradeResult,
  getEffectiveR,
  getEffectivePips,
  getEffectiveProfitUSD,
  getReferenceDateWindow
} = require('../utils/tradeClassification');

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
      view,
      startDate,
      endDate,
      todayDate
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

    if (isValidParam(session)) query.session = session.trim();
    if (isValidParam(setupRating)) query.setupRating = setupRating.trim();
    if (isValidParam(result)) query.result = normalizeTradeResult(result);
    if (isValidParam(instrument)) query.instrument = instrument.trim();
    if (isValidParam(emotion)) query.emotion = emotion.trim();

    // Explicit Date range
    if (isValidParam(startDate) || isValidParam(endDate)) {
      query.date = {};
      if (isValidParam(startDate)) query.date.$gte = startDate.trim();
      if (isValidParam(endDate)) query.date.$lte = endDate.trim();
    }

    const { todayStr, calendarWeekStart, calendarMonthStart } = getReferenceDateWindow(todayDate);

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
      } else if (view === 'A+ Trades') {
        query.setupRating = 'A+';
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

    // Deterministic sorting across pagination
    const sortDir = order === 'asc' ? 1 : -1;
    const sortOptions = { [sortBy]: sortDir };
    if (sortBy !== 'date') sortOptions.date = -1;
    if (sortBy !== 'time') sortOptions.time = -1;
    sortOptions._id = sortDir;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(10000, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const facetMatch = { userId: ownerId };
    if (searchAndConditions.length > 0) {
      facetMatch.$and = searchAndConditions;
    }

    const [trades, totalCount, facetRows] = await Promise.all([
      Trade.find(query).sort(sortOptions).skip(skip).limit(limitNum).lean(),
      Trade.countDocuments(query),
      Trade.aggregate([
        { $match: facetMatch },
        {
          $facet: {
            all: [{ $count: 'n' }],
            today: [{ $match: { date: todayStr } }, { $count: 'n' }],
            thisWeek: [{ $match: { date: { $gte: calendarWeekStart, $lte: todayStr } } }, { $count: 'n' }],
            thisMonth: [{ $match: { date: { $gte: calendarMonthStart, $lte: todayStr } } }, { $count: 'n' }],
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
            aPlus: [{ $match: { setupRating: 'A+' } }, { $count: 'n' }],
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
            asian: [{ $match: { session: 'Asian' } }, { $count: 'n' }]
          }
        }
      ])
    ]);

    const rawCounts = facetRows?.[0] || {};
    const getN = (arr) => (Array.isArray(arr) && arr[0]?.n ? arr[0].n : 0);

    const filterCounts = {
      'All Trades': getN(rawCounts.all),
      Today: getN(rawCounts.today),
      'This Week': getN(rawCounts.thisWeek),
      'This Month': getN(rawCounts.thisMonth),
      'Winning Trades': getN(rawCounts.win),
      'Losing Trades': getN(rawCounts.loss),
      'Breakeven Trades': getN(rawCounts.be),
      'Pending / Draft': getN(rawCounts.pending),
      'A+ Trades': getN(rawCounts.aPlus),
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
      filterCounts,
      dateBoundaries: { todayStr, calendarWeekStart, calendarMonthStart },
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

    res.json({ success: true, trade });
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

    const tradeData = {
      ...req.body,
      takeProfit: rawTp,
      takeProfitUSD: rawTp,
      userId: req.user._id
    };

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

    allowedUpdateFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        trade[field] = req.body[field];
      }
    });

    await trade.save();

    res.json({ success: true, trade });
  } catch (error) {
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
    await Trade.deleteMany({ userId: req.user._id });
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
    const queryObj = Trade.find({ userId: req.user._id }).sort({ date: -1, time: -1, _id: -1 });
    const trades = typeof queryObj.lean === 'function' ? await queryObj.lean() : await queryObj;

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
      'Notes',
      'Chart Image / Screenshot'
    ];

    const rows = trades.map(t => [
      sanitizeCsvCell(t.tradeName || ''),
      sanitizeCsvCell(t.date || ''),
      sanitizeCsvCell(t.time || ''),
      sanitizeCsvCell(t.instrument || ''),
      sanitizeCsvCell(normalizeDirection(t.direction) || (t.bias === 'Bearish' ? 'Sell' : 'Buy')),
      sanitizeCsvCell(t.session || ''),
      sanitizeCsvCell(t.setupRating || ''),
      sanitizeCsvCell(t.bias || ''),
      sanitizeCsvCell(normalizeTradeResult(t)),
      t.rr !== undefined && t.rr !== null ? t.rr : 0,
      getEffectiveR(t),
      getEffectivePips(t),
      getEffectiveProfitUSD(t),
      sanitizeCsvCell(t.entryType || ''),
      sanitizeCsvCell(t.confirmation || ''),
      sanitizeCsvCell(t.emotion || ''),
      sanitizeCsvCell(t.reasonEarlyExit || ''),
      sanitizeCsvCell(t.marketCondition || ''),
      sanitizeCsvCell((t.mistakes || []).join('; ')),
      t.disciplineScore !== undefined && t.disciplineScore !== null ? t.disciplineScore : '',
      sanitizeCsvCell(t.tradeGrade || ''),
      sanitizeCsvCell(t.notes || ''),
      sanitizeCsvCell(Array.isArray(t.images) && t.images.length > 0 ? t.images.join('; ') : t.screenshotUrl || t.imageUrl || '')
    ]);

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
            takeProfitUSD: '$takeProfitUSD',
            tradeName: '$tradeName'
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

const getOffsetDate = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getDynamicSampleTrades = () => [
  {
    tradeName: 'EURUSD London Liquidity Reversal',
    date: getOffsetDate(0),
    time: '08:30',
    instrument: 'EURUSD',
    levelTraded: 'Previous Day Low Sweep',
    session: 'London',
    bias: 'Bullish',
    result: 'WIN',
    rr: 2.4,
    pips: 32,
    setupRating: 'A+',
    entryType: 'Confirmation',
    confirmation: 'Yes',
    emotion: 'Calm',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None'],
    notes: 'Clean sweep of Asian low followed by 5m MSS.'
  },
  {
    tradeName: 'XAUUSD NY Open Breakout',
    date: getOffsetDate(0),
    time: '14:45',
    instrument: 'XAUUSD',
    levelTraded: 'Daily Resistance 2640',
    session: 'New York',
    bias: 'Bullish',
    result: 'WIN',
    rr: 1.8,
    pips: 85,
    setupRating: 'A',
    entryType: 'Breakout',
    confirmation: 'Yes',
    emotion: 'Confident',
    reasonEarlyExit: 'None',
    marketCondition: 'Volatile',
    mistakes: ['None'],
    notes: 'Entered on retest of 2640 level.'
  },
  {
    tradeName: 'GBPUSD Early Impulse Chasing',
    date: getOffsetDate(1),
    time: '07:15',
    instrument: 'GBPUSD',
    levelTraded: 'Mid-range Pivot',
    session: 'Asian',
    bias: 'Bearish',
    result: 'LOSS',
    rr: 1.5,
    pips: -18,
    setupRating: 'C',
    entryType: 'Early Entry',
    confirmation: 'No',
    emotion: 'FOMO',
    reasonEarlyExit: 'Impatience',
    marketCondition: 'Choppy',
    mistakes: ['Early Entry', 'FOMO', 'Entered Without Setup'],
    notes: 'Chased candle before London open.'
  },
  {
    tradeName: 'NAS100 London Rejection',
    date: getOffsetDate(2),
    time: '09:15',
    instrument: 'NAS100',
    levelTraded: 'H4 Order Block',
    session: 'London',
    bias: 'Bearish',
    result: 'WIN',
    rr: 3.1,
    pips: 110,
    setupRating: 'A+',
    entryType: 'Liquidity Sweep',
    confirmation: 'Yes',
    emotion: 'Focused',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None'],
    notes: 'Patience paid off.'
  },
  {
    tradeName: 'USDJPY Retest Fear Exit',
    date: getOffsetDate(3),
    time: '13:30',
    instrument: 'USDJPY',
    levelTraded: '152.00 Psychological Level',
    session: 'London + New York',
    bias: 'Bullish',
    result: 'WIN',
    rr: 0.8,
    pips: 14,
    setupRating: 'B+',
    entryType: 'Retest',
    confirmation: 'Yes',
    emotion: 'Fear',
    reasonEarlyExit: 'Fear',
    marketCondition: 'Ranging',
    mistakes: ['Early Exit'],
    notes: 'Exited early because 1m candle showed wick rejection.'
  },
  {
    tradeName: 'XAUUSD Post-Loss Revenge',
    date: getOffsetDate(4),
    time: '16:00',
    instrument: 'XAUUSD',
    levelTraded: 'Random 1m Support',
    session: 'New York',
    bias: 'Bullish',
    result: 'LOSS',
    rr: 1.2,
    pips: -45,
    setupRating: 'D',
    entryType: 'Other',
    confirmation: 'No',
    emotion: 'Revenge',
    reasonEarlyExit: 'None',
    marketCondition: 'Choppy',
    mistakes: ['Revenge Trading', 'Entered Without Setup'],
    notes: 'Took trade right after losing stop-out.'
  },
  {
    tradeName: 'EURUSD New York Continuation',
    date: getOffsetDate(5),
    time: '15:15',
    instrument: 'EURUSD',
    levelTraded: '1.0850 Demand Zone',
    session: 'New York',
    bias: 'Bullish',
    result: 'WIN',
    rr: 2.0,
    pips: 26,
    setupRating: 'A',
    entryType: 'Confirmation',
    confirmation: 'Yes',
    emotion: 'Calm',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None'],
    notes: 'Respected trend continuation.'
  },
  {
    tradeName: 'US30 Breakout Hesitation',
    date: getOffsetDate(7),
    time: '14:30',
    instrument: 'US30',
    levelTraded: 'Opening Range High',
    session: 'New York',
    bias: 'Bullish',
    result: 'BE',
    rr: 1.5,
    pips: 5,
    setupRating: 'B',
    entryType: 'Breakout',
    confirmation: 'Partial',
    emotion: 'Hesitant',
    reasonEarlyExit: 'Moved SL',
    marketCondition: 'Volatile',
    mistakes: ['Moved SL'],
    notes: 'Moved stop loss to breakeven too fast.'
  },
  {
    tradeName: 'GBPUSD Asian Range Expansion',
    date: getOffsetDate(10),
    time: '02:30',
    instrument: 'GBPUSD',
    levelTraded: 'Tokyo High Sweep',
    session: 'Asian',
    bias: 'Bearish',
    result: 'WIN',
    rr: 1.6,
    pips: 20,
    setupRating: 'B+',
    entryType: 'Liquidity Sweep',
    confirmation: 'Yes',
    emotion: 'Calm',
    reasonEarlyExit: 'None',
    marketCondition: 'Ranging',
    mistakes: ['None']
  },
  {
    tradeName: 'EURUSD London Continuation',
    date: getOffsetDate(14),
    time: '08:45',
    instrument: 'EURUSD',
    levelTraded: '1.0810 Order Block',
    session: 'London',
    bias: 'Bullish',
    result: 'WIN',
    rr: 2.2,
    pips: 28,
    setupRating: 'A+',
    entryType: 'Confirmation',
    confirmation: 'Yes',
    emotion: 'Confident',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None']
  },
  {
    tradeName: 'XAUUSD August Macro Rally',
    date: getOffsetDate(18),
    time: '14:00',
    instrument: 'XAUUSD',
    levelTraded: '2600 Breakout',
    session: 'New York',
    bias: 'Bullish',
    result: 'WIN',
    rr: 2.8,
    pips: 140,
    setupRating: 'A+',
    entryType: 'Breakout',
    confirmation: 'Yes',
    emotion: 'Focused',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None']
  },
  {
    tradeName: 'EURUSD Jackson Hole Sweep',
    date: getOffsetDate(24),
    time: '13:00',
    instrument: 'EURUSD',
    levelTraded: 'Daily Fair Value Gap',
    session: 'New York',
    bias: 'Bearish',
    result: 'WIN',
    rr: 2.1,
    pips: 45,
    setupRating: 'A',
    entryType: 'Liquidity Sweep',
    confirmation: 'Yes',
    emotion: 'Calm',
    reasonEarlyExit: 'None',
    marketCondition: 'Volatile',
    mistakes: ['None']
  },
  {
    tradeName: 'GBPUSD Support Breakdown',
    date: getOffsetDate(32),
    time: '09:00',
    instrument: 'GBPUSD',
    levelTraded: '1.2950 Support',
    session: 'London',
    bias: 'Bearish',
    result: 'LOSS',
    rr: 1.5,
    pips: -25,
    setupRating: 'C',
    entryType: 'Breakout',
    confirmation: 'Partial',
    emotion: 'Anxious',
    reasonEarlyExit: 'None',
    marketCondition: 'Choppy',
    mistakes: ['Late Entry']
  },
  {
    tradeName: 'US30 July Index Ramp',
    date: getOffsetDate(42),
    time: '15:30',
    instrument: 'US30',
    levelTraded: '41,500 Support',
    session: 'New York',
    bias: 'Bullish',
    result: 'WIN',
    rr: 2.5,
    pips: 95,
    setupRating: 'A',
    entryType: 'Retest',
    confirmation: 'Yes',
    emotion: 'Confident',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None']
  },
  {
    tradeName: 'EURUSD Mid-Summer Range',
    date: getOffsetDate(55),
    time: '10:15',
    instrument: 'EURUSD',
    levelTraded: 'Weekly Range EQ',
    session: 'London',
    bias: 'Bearish',
    result: 'WIN',
    rr: 1.7,
    pips: 24,
    setupRating: 'B+',
    entryType: 'Confirmation',
    confirmation: 'Yes',
    emotion: 'Calm',
    reasonEarlyExit: 'None',
    marketCondition: 'Ranging',
    mistakes: ['None']
  },
  {
    tradeName: 'XAUUSD June Pullback',
    date: getOffsetDate(75),
    time: '11:00',
    instrument: 'XAUUSD',
    levelTraded: '2540 Resistance',
    session: 'Asian',
    bias: 'Bearish',
    result: 'LOSS',
    rr: 1.5,
    pips: -35,
    setupRating: 'B',
    entryType: 'Early Entry',
    confirmation: 'No',
    emotion: 'Impatient',
    reasonEarlyExit: 'Greed',
    marketCondition: 'Choppy',
    mistakes: ['Early Entry']
  },
  {
    tradeName: 'EURUSD May Liquidity Cleanse',
    date: getOffsetDate(95),
    time: '08:15',
    instrument: 'EURUSD',
    levelTraded: 'Asian Low Sweep',
    session: 'London',
    bias: 'Bullish',
    result: 'WIN',
    rr: 2.3,
    pips: 38,
    setupRating: 'A+',
    entryType: 'Liquidity Sweep',
    confirmation: 'Yes',
    emotion: 'Calm',
    reasonEarlyExit: 'None',
    marketCondition: 'Trending',
    mistakes: ['None']
  }
];

const seedTradesForUser = async (userId) => {
  await Trade.deleteMany({ userId });
  const sampleTrades = getDynamicSampleTrades();
  const createdTrades = [];
  for (const item of sampleTrades) {
    const trade = new Trade({
      ...item,
      userId
    });
    await trade.save();
    createdTrades.push(trade);
  }
  return createdTrades;
};

    // @desc    Seed realistic sample trades for the currently logged in user
    // @route   POST /api/trades/seed
    // @access  Private
    const seedSampleTrades = async (req, res, next) => {
      try {
        const userId = req.user._id;
        const createdTrades = await seedTradesForUser(userId);

        res.status(201).json({
          success: true,
          message: `Successfully seeded ${createdTrades.length} institutional sample trades.`,
          count: createdTrades.length,
          trades: createdTrades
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
  seedSampleTrades,
  seedTradesForUser,
  checkSuspectedDuplicates
};
