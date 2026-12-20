const mongoose = require('mongoose');
const {
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeDirection,
  normalizeTradeResult,
  getEffectiveR,
  getEffectivePips,
  getEffectiveProfitUSD
} = require('../utils/tradeClassification');

const emotionalRiskSet = new Set([
  'Fear',
  'Greed',
  'Impatient',
  'Revenge',
  'FOMO',
  'Frustrated',
  'Anxious',
  'Overconfident'
]);

const tradeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    tradeName: {
      type: String,
      required: [true, 'Please provide a trade name'],
      trim: true,
      maxlength: 160
    },
    date: {
      type: String,
      required: [true, 'Please provide a trade date (YYYY-MM-DD)'],
      trim: true,
      validate: {
        validator: (val) => isValidCalendarDate(val),
        message: 'Trade date must be a valid calendar date in YYYY-MM-DD format.'
      }
    },
    time: {
      type: String,
      default: '00:00',
      trim: true,
      validate: {
        validator: (val) => !val || isValidTimeHHmm(val),
        message: 'Trade time must be a valid 24-hour time in HH:mm format.'
      }
    },
    instrument: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
      default: 'EURUSD'
    },
    levelTraded: {
      type: String,
      trim: true,
      maxlength: 160,
      default: 'Support'
    },
    session: {
      type: String,
      enum: ['Asian', 'London', 'New York', 'London + New York', 'Other'],
      default: 'London'
    },
    direction: {
      type: String,
      enum: ['Buy', 'Sell'],
      default: 'Buy'
    },
    bias: {
      type: String,
      enum: ['Bullish', 'Bearish', 'Neutral'],
      default: 'Bullish'
    },
    result: {
      type: String,
      enum: ['WIN', 'LOSS', 'BE', 'PENDING', 'DRAFT', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    rr: {
      type: Number,
      default: 1.5
    },
    rResult: {
      type: Number,
      default: 0
    },
    pips: {
      type: Number,
      default: 0
    },
    takeProfit: {
      type: Number,
      default: 0
    },
    takeProfitUSD: {
      type: Number,
      default: 0
    },
    setupRating: {
      type: String,
      enum: ['A+', 'A', 'B+', 'B', 'C', 'D', 'No Setup'],
      default: 'A+'
    },
    entryType: {
      type: String,
      enum: [
        'Confirmation',
        'Early Entry',
        'Retest',
        'Breakout',
        'Liquidity Sweep',
        'Other'
      ],
      default: 'Confirmation'
    },
    confirmation: {
      type: String,
      enum: ['Yes', 'No', 'Partial'],
      default: 'Yes'
    },
    emotion: {
      type: String,
      enum: [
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
      ],
      default: 'Calm'
    },
    reasonEarlyExit: {
      type: String,
      trim: true,
      maxlength: 120,
      default: 'None'
    },
    marketCondition: {
      type: String,
      enum: ['Trending', 'Ranging', 'Choppy', 'Volatile', 'Low Volatility'],
      default: 'Trending'
    },
    isPropTrade: {
      type: Boolean,
      default: true
    },
    mistakes: {
      type: [String],
      default: ['None']
    },
    notes: {
      type: String,
      maxlength: 5000,
      default: ''
    },
    screenshotUrl: {
      type: String,
      default: ''
    },
    imageUrl: {
      type: String,
      default: ''
    },
    images: {
      type: [String],
      default: []
    },
    // Derived Analytics & Scores
    disciplineScore: {
      type: Number,
      default: 100
    },
    tradeGrade: {
      type: String,
      enum: ['Elite', 'Good', 'Average', 'Needs Improvement'],
      default: 'Elite'
    },
    winFlag: { type: Number, default: 0 },
    lossFlag: { type: Number, default: 0 },
    earlyExitFlag: { type: Number, default: 0 },
    emotionalTradeFlag: { type: Number, default: 0 },
    // MT5 Automated Integration Fields
    mt5PositionId: {
      type: Number,
      default: null
    },
    mt5AccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MT5Account',
      default: null
    },
    isFromMT5: {
      type: Boolean,
      default: false
    },
    journalStatus: {
      type: String,
      enum: ['pending', 'draft', 'completed'],
      default: 'completed'
    },
    mt5DataChanged: {
      type: Boolean,
      default: false
    },
    lotSize: {
      type: Number,
      default: 0
    },
    commission: {
      type: Number,
      default: 0
    },
    swap: {
      type: Number,
      default: 0
    },
    entryPrice: {
      type: Number,
      default: 0
    },
    exitPrice: {
      type: Number,
      default: 0
    },
    stopLoss: {
      type: Number,
      default: 0
    },
    clientRequestId: {
      type: String,
      trim: true,
      maxlength: 128
    }
  },
  {
    timestamps: true,
    strict: true
  }
);

// Targeted User-Scoped Compound Indexes (eliminates redundant single-field indexes while accelerating queries & sorts)
tradeSchema.index({ userId: 1, date: -1, time: -1, _id: -1 });
tradeSchema.index({ userId: 1, result: 1, date: -1, time: -1 });
tradeSchema.index({ userId: 1, setupRating: 1, date: -1 });
tradeSchema.index({ userId: 1, session: 1, date: -1 });
tradeSchema.index({ userId: 1, instrument: 1, date: -1 });
tradeSchema.index({ userId: 1, emotion: 1 });
tradeSchema.index({ userId: 1, isFromMT5: 1, journalStatus: 1 });
tradeSchema.index({ userId: 1, mt5PositionId: 1, mt5AccountId: 1 });
tradeSchema.index({ userId: 1, isPropTrade: 1, date: -1 });
tradeSchema.index(
  { userId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } }
  }
);

// Normalize canonical direction, result, dates/times before Mongoose schema validation runs
tradeSchema.pre('validate', function (next) {
  if (this.direction !== undefined && this.direction !== null && this.direction !== '') {
    const normDir = normalizeDirection(this.direction);
    if (normDir) this.direction = normDir;
  }

  if (this.time === undefined || this.time === null || String(this.time).trim() === '') {
    this.time = '00:00';
  }

  if (this.result !== undefined && this.result !== null && String(this.result).trim() !== '') {
    this.result = normalizeTradeResult(this);
  } else {
    this.result = this.journalStatus === 'pending'
      ? 'PENDING'
      : (this.journalStatus === 'draft' ? 'DRAFT' : 'UNKNOWN');
  }

  next();
});

// Automatically compute trusted derived analytics, consistent signs, image sync, and discipline score
tradeSchema.pre('save', function (next) {
  const result = normalizeTradeResult(this);
  this.result = result;

  const setupRating = this.setupRating || 'No Setup';
  const emotion = this.emotion || 'Calm';
  const confirmation = this.confirmation || 'No';
  const mistakes = Array.isArray(this.mistakes) ? this.mistakes : [];

  // Derive signed R, Pips, Flags strictly from canonical result (positive planned RR/pips never override LOSS or BE)
  this.winFlag = result === 'WIN' ? 1 : 0;
  this.lossFlag = result === 'LOSS' ? 1 : 0;
  this.earlyExitFlag = this.reasonEarlyExit && this.reasonEarlyExit !== 'None' ? 1 : 0;
  this.emotionalTradeFlag = emotionalRiskSet.has(emotion) ? 1 : 0;

  // Normalize and synchronize up to 3 images per trade
  if (Array.isArray(this.images)) {
    this.images = this.images
      .filter((img) => typeof img === 'string' && img.trim() !== '')
      .slice(0, 3);
  } else if (typeof this.images === 'string' && this.images.trim() !== '') {
    this.images = [this.images.trim()];
  } else {
    this.images = [];
  }

  // Fallback to legacy single image if images array is empty
  if (this.images.length === 0) {
    const legacyUrl = this.screenshotUrl || this.imageUrl;
    if (legacyUrl && typeof legacyUrl === 'string' && legacyUrl.trim() !== '') {
      this.images = [legacyUrl.trim()];
    }
  }

  // Ensure first image is mirrored to legacy fields for backward compatibility
  if (this.images.length > 0) {
    this.screenshotUrl = this.images[0];
    this.imageUrl = this.images[0];
  } else {
    this.screenshotUrl = '';
    this.imageUrl = '';
  }

  if (this.takeProfit !== undefined && this.takeProfit !== null) {
    this.takeProfit = Number(this.takeProfit) || 0;
  }
  if (this.takeProfitUSD !== undefined && this.takeProfitUSD !== null) {
    this.takeProfitUSD = Number(this.takeProfitUSD) || 0;
  }

  if (this.takeProfit && (!this.takeProfitUSD || this.takeProfitUSD === 0)) {
    this.takeProfitUSD = this.takeProfit;
  } else if (this.takeProfitUSD && (!this.takeProfit || this.takeProfit === 0)) {
    this.takeProfit = this.takeProfitUSD;
  }

  if (result === 'BE' || result === 'PENDING' || result === 'DRAFT' || result === 'UNKNOWN') {
    this.rResult = 0;
    this.pips = 0;
    this.takeProfit = 0;
    this.takeProfitUSD = 0;
  } else {
    // Recompute rResult from planned rr unless LOSS/WIN already carried valid signed execution value
    if (result === 'WIN') {
      const rrNum = Number(this.rr || 0);
      this.rResult = Number((rrNum >= 0 ? rrNum : Math.abs(rrNum)).toFixed(4));
    } else if (result === 'LOSS') {
      this.rResult = -1;
    }

    if (this.pips !== undefined && this.pips !== null) {
      this.pips = getEffectivePips(this);
    }

    const signedProfit = getEffectiveProfitUSD(this);
    if (this.takeProfit !== 0 || this.takeProfitUSD !== 0) {
      this.takeProfit = signedProfit;
      this.takeProfitUSD = signedProfit;
    }
  }

  const setupScore = ['A+', 'A', 'B+', 'B'].includes(setupRating) ? 25 : 0;
  const confirmationScore = confirmation === 'Yes' ? 25 : confirmation === 'Partial' ? 12.5 : 0;
  const emotionalScore = this.emotionalTradeFlag === 0 ? 25 : 0;
  const mistakeScore = mistakes.length === 0 || mistakes.includes('None') ? 25 : 0;

  const score = Math.min(100, setupScore + confirmationScore + emotionalScore + mistakeScore);
  this.disciplineScore = score;

  if (score >= 90) this.tradeGrade = 'Elite';
  else if (score >= 75) this.tradeGrade = 'Good';
  else if (score >= 60) this.tradeGrade = 'Average';
  else this.tradeGrade = 'Needs Improvement';

  next();
});

module.exports = mongoose.model('Trade', tradeSchema);
