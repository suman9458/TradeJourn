const mongoose = require('mongoose');
const {
  isValidCalendarDate,
  isValidTimeHHmm,
  normalizeDirection,
  normalizeTradeResult,
  normalizeSetupRating,
  getEffectiveR,
  getEffectivePips,
  getEffectiveProfitUSD
} = require('../utils/tradeClassification');
const {
  INTEGRITY_STATUS,
  signTradeMetadata,
  verifyTradeIntegrity
} = require('../utils/tradeIntegrity');
const { IntegrityViolationError } = require('../utils/cryptoErrors');

const ORIGINAL_TRADE_VERIF_SYM = Symbol('tradejourn_original_integrity');

function getLazyAuditService() {
  return require('../services/auditService');
}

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
      default: 'A'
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
    },
    // Cryptographic Integrity & Audit Metadata (HMAC-SHA256)
    recordVersion: {
      type: Number,
      default: 1,
      min: 1
    },
    integritySignature: {
      type: String,
      default: ''
    },
    integrityVersion: {
      type: Number,
      default: 1
    },
    integrityKeyVersion: {
      type: Number,
      default: 1
    },
    integrityUpdatedAt: {
      type: Date,
      default: null
    },
    integrityBaseline: {
      type: Boolean,
      default: false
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

  if (this.isNew || this.isModified('setupRating')) {
    this.setupRating = normalizeSetupRating(this.setupRating, 'A');
  }
  const setupRating = normalizeSetupRating(this.setupRating, 'D');
  const emotion = this.emotion || 'Calm';
  const confirmation = this.confirmation || 'No';
  const mistakes = Array.isArray(this.mistakes) ? this.mistakes : [];

  // Derive signed R, Pips, Flags strictly from canonical result (positive planned RR/pips never override LOSS or BE)
  this.winFlag = result === 'WIN' ? 1 : 0;
  this.lossFlag = result === 'LOSS' ? 1 : 0;
  this.earlyExitFlag = this.reasonEarlyExit && String(this.reasonEarlyExit).trim() !== '' && String(this.reasonEarlyExit).trim() !== 'None' ? 1 : 0;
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

  const setupScore = ['A', 'B'].includes(setupRating) ? 25 : 0;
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

function hasFullCanonicalFields(doc) {
  if (!doc || typeof doc !== 'object') return false;
  return (
    doc._id !== undefined &&
    doc.entryPrice !== undefined &&
    doc.exitPrice !== undefined &&
    doc.pips !== undefined &&
    doc.lotSize !== undefined &&
    doc.takeProfitUSD !== undefined &&
    doc.integritySignature !== undefined
  );
}

function attachRuntimeIntegrity(doc) {
  if (!hasFullCanonicalFields(doc)) return;
  const verif = verifyTradeIntegrity(doc);
  doc.integrityStatus = verif.status;
  doc.isHistoricalBaseline = Boolean(doc.integrityBaseline);
  if (typeof doc.set === 'function') {
    doc[ORIGINAL_TRADE_VERIF_SYM] = {
      ...verif,
      previousSignature: doc.integritySignature || '',
      previousRecordVersion: Number(doc.recordVersion || 1)
    };
  }
}

function isPlainObj(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date) && !(val instanceof mongoose.Types.ObjectId);
}

function applyMongoUpdateSimulation(existing, update) {
  const clone = {
    ...existing,
    images: Array.isArray(existing.images) ? [...existing.images] : []
  };
  if (!update || typeof update !== 'object' || Array.isArray(update)) return clone;

  const hasOps = Object.keys(update).some((k) => k.startsWith('$'));
  if (!hasOps) {
    Object.assign(clone, update);
    return clone;
  }

  if (isPlainObj(update.$set)) {
    Object.assign(clone, update.$set);
  }
  if (isPlainObj(update.$unset)) {
    for (const k of Object.keys(update.$unset)) {
      delete clone[k];
    }
  }
  if (isPlainObj(update.$inc)) {
    for (const [k, delta] of Object.entries(update.$inc)) {
      clone[k] = Number(clone[k] || 0) + Number(delta || 0);
    }
  }
  if (isPlainObj(update.$push) && update.$push.images !== undefined) {
    const val = update.$push.images;
    if (isPlainObj(val) && Array.isArray(val.$each)) {
      clone.images.push(...val.$each);
    } else {
      clone.images.push(val);
    }
  }
  if (isPlainObj(update.$addToSet) && update.$addToSet.images !== undefined) {
    const val = update.$addToSet.images;
    const toAdd = isPlainObj(val) && Array.isArray(val.$each) ? val.$each : [val];
    for (const item of toAdd) {
      if (!clone.images.includes(item)) clone.images.push(item);
    }
  }
  return clone;
}

function castKnownObjectIds(filter = {}, schema) {
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) return filter;
  const out = {};
  for (const [k, v] of Object.entries(filter)) {
    const pathType = schema?.path(k)?.instance;
    if ((k === '_id' || pathType === 'ObjectId') && typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)) {
      out[k] = new mongoose.Types.ObjectId(v);
    } else if (isPlainObj(v) && (k === '_id' || pathType === 'ObjectId')) {
      out[k] = { ...v };
      if (typeof out[k].$eq === 'string' && mongoose.Types.ObjectId.isValid(out[k].$eq)) {
        out[k].$eq = new mongoose.Types.ObjectId(out[k].$eq);
      }
      if (Array.isArray(out[k].$in)) {
        out[k].$in = out[k].$in.map((x) => (typeof x === 'string' && mongoose.Types.ObjectId.isValid(x) ? new mongoose.Types.ObjectId(x) : x));
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function verifyAndPrepareTradeUpdate(model, filter, rawUpdate, options = {}, stagedExisting = null) {
  if (!rawUpdate || typeof rawUpdate !== 'object') return rawUpdate;
  if (Array.isArray(rawUpdate)) {
    throw new IntegrityViolationError('Pipeline updates on Trade records are disabled for cryptographic integrity protection.');
  }

  const castedFilter = castKnownObjectIds(filter || {}, model.schema);
  const existing = stagedExisting || await model.collection.findOne(castedFilter, { session: options?.session });

  if (!existing) {
    if (!options?.upsert) return rawUpdate;

    const now = new Date();
    const nextUpd = { ...rawUpdate };
    const flatDoc = !Object.keys(nextUpd).some((k) => k.startsWith('$'));
    const baseDoc = {
      ...(isPlainObj(filter) ? filter : {}),
      ...(flatDoc ? nextUpd : {}),
      ...(isPlainObj(nextUpd.$setOnInsert) ? nextUpd.$setOnInsert : {}),
      ...(isPlainObj(nextUpd.$set) ? nextUpd.$set : {})
    };
    if (!baseDoc._id) baseDoc._id = new mongoose.Types.ObjectId();
    if (!baseDoc.createdAt) baseDoc.createdAt = now;
    baseDoc.recordVersion = 1;
    signTradeMetadata(baseDoc, { now });

    if (flatDoc) {
      return baseDoc;
    }
    nextUpd.$setOnInsert = {
      ...(nextUpd.$setOnInsert || {}),
      _id: baseDoc._id,
      createdAt: baseDoc.createdAt
    };
    nextUpd.$set = {
      ...(nextUpd.$set || {}),
      recordVersion: baseDoc.recordVersion,
      integritySignature: baseDoc.integritySignature,
      integrityVersion: baseDoc.integrityVersion,
      integrityKeyVersion: baseDoc.integrityKeyVersion,
      integrityUpdatedAt: baseDoc.integrityUpdatedAt,
      integrityBaseline: false
    };
    return nextUpd;
  }

  const origVerif = verifyTradeIntegrity(existing);
  if (origVerif.status === INTEGRITY_STATUS.TAMPERED || origVerif.status === INTEGRITY_STATUS.UNVERIFIED) {
    try {
      await getLazyAuditService().reportTradeIntegrityFailure({
        trade: existing,
        userId: existing.userId,
        reason: origVerif.reason || origVerif.status.toLowerCase(),
        source: 'blocked_update_operation',
        forceLog: true
      });
    } catch {
      // Preserve evidence and fail closed regardless of auxiliary audit write
    }
    throw new IntegrityViolationError(
      `Blocked modification of compromised trade record (${origVerif.status}). Original database evidence preserved.`
    );
  }

  const now = new Date();
  const nextVersion = Math.max(1, Number(existing.recordVersion || 1)) + 1;
  const candidate = applyMongoUpdateSimulation(existing, rawUpdate);
  candidate.recordVersion = nextVersion;
  candidate.integrityBaseline = false;
  signTradeMetadata(candidate, { now });

  const hasOps = Object.keys(rawUpdate).some((k) => k.startsWith('$'));
  if (!hasOps) {
    return {
      ...rawUpdate,
      recordVersion: candidate.recordVersion,
      integritySignature: candidate.integritySignature,
      integrityVersion: candidate.integrityVersion,
      integrityKeyVersion: candidate.integrityKeyVersion,
      integrityUpdatedAt: candidate.integrityUpdatedAt,
      integrityBaseline: false
    };
  }

  const nextUpdate = { ...rawUpdate };
  nextUpdate.$set = {
    ...(isPlainObj(nextUpdate.$set) ? nextUpdate.$set : {}),
    recordVersion: candidate.recordVersion,
    integritySignature: candidate.integritySignature,
    integrityVersion: candidate.integrityVersion,
    integrityKeyVersion: candidate.integrityKeyVersion,
    integrityUpdatedAt: candidate.integrityUpdatedAt,
    integrityBaseline: false
  };
  return nextUpdate;
}

tradeSchema.post('init', function postInitIntegrity(doc) {
  attachRuntimeIntegrity(doc);
});

tradeSchema.post('find', function postFindIntegrity(docs) {
  if (Array.isArray(docs)) {
    for (const d of docs) {
      attachRuntimeIntegrity(d);
    }
  }
});

tradeSchema.post('findOne', function postFindOneIntegrity(doc) {
  attachRuntimeIntegrity(doc);
});

tradeSchema.post('findOneAndUpdate', function postFindOneAndUpdateIntegrity(doc) {
  attachRuntimeIntegrity(doc);
});

tradeSchema.pre('save', async function preSaveTradeIntegrity() {
  if (!this._id) {
    this._id = new mongoose.Types.ObjectId();
  }
  const now = new Date();
  if (!this.createdAt) {
    this.createdAt = now;
  }

  if (this.$locals?._leaveLegacyUnsigned) {
    return;
  }

  if (this.isNew) {
    this.recordVersion = Math.max(1, Math.floor(Number(this.recordVersion || 1)));
    signTradeMetadata(this, {
      now,
      isBaseline: Boolean(this.$locals?._migrationBaselineSign)
    });
    return;
  }

  let origVerif = this[ORIGINAL_TRADE_VERIF_SYM];
  if (!origVerif) {
    const existingRaw = await this.constructor.collection.findOne({ _id: this._id });
    if (existingRaw) {
      const checked = verifyTradeIntegrity(existingRaw);
      origVerif = {
        ...checked,
        previousSignature: existingRaw.integritySignature || '',
        previousRecordVersion: Number(existingRaw.recordVersion || 1)
      };
    } else {
      origVerif = { status: INTEGRITY_STATUS.VERIFIED, trusted: true, previousSignature: '', previousRecordVersion: 1 };
    }
  }

  if (origVerif.status === INTEGRITY_STATUS.TAMPERED || origVerif.status === INTEGRITY_STATUS.UNVERIFIED) {
    try {
      await getLazyAuditService().reportTradeIntegrityFailure({
        trade: { ...this.toObject({ transform: false }), integritySignature: origVerif.previousSignature },
        userId: this.userId,
        reason: origVerif.reason || origVerif.status.toLowerCase(),
        source: 'blocked_save_operation',
        forceLog: true
      });
    } catch {
      // Fail closed cleanly
    }
    throw new IntegrityViolationError(
      `Blocked save on compromised trade record (${origVerif.status}). Original evidence preserved.`
    );
  }

  this.$locals._previousIntegritySignature = origVerif.previousSignature || '';
  this.$locals._previousRecordVersion = Number(origVerif.previousRecordVersion || 1);

  if (this.$locals?._migrationBaselineSign && origVerif.isLegacy) {
    this.recordVersion = Math.max(1, Number(this.recordVersion || 1));
    signTradeMetadata(this, { now, isBaseline: true });
    return;
  }

  this.recordVersion = Math.max(1, Number(origVerif.previousRecordVersion || this.recordVersion || 1)) + 1;
  this.integrityBaseline = false;
  signTradeMetadata(this, { now });
});

tradeSchema.post('save', function postSaveIntegrity(doc) {
  attachRuntimeIntegrity(doc);
});

tradeSchema.pre('insertMany', function preInsertManyTradeIntegrity(next, docs) {
  const model = this;
  Promise.resolve()
    .then(() => {
      if (!Array.isArray(docs)) return;
      const now = new Date();
      for (let i = 0; i < docs.length; i++) {
        const raw = docs[i];
        if (!raw || typeof raw !== 'object') continue;
        const d = raw instanceof model ? raw : new model(raw);
        if (!d._id) d._id = new mongoose.Types.ObjectId();
        if (!d.createdAt) d.createdAt = now;
        if (d.$locals?._leaveLegacyUnsigned) {
          docs[i] = d;
          continue;
        }
        d.recordVersion = Math.max(1, Math.floor(Number(d.recordVersion || 1)));
        signTradeMetadata(d, { now: d.createdAt instanceof Date ? d.createdAt : now });
        docs[i] = d;
      }
    })
    .then(() => next(), next);
});

tradeSchema.post('insertMany', function postInsertManyIntegrity(docs) {
  if (Array.isArray(docs)) {
    for (const d of docs) {
      attachRuntimeIntegrity(d);
    }
  }
});

tradeSchema.pre('updateOne', async function preUpdateOneIntegrity() {
  const filter = this.getFilter() || {};
  const options = this.getOptions ? this.getOptions() : {};
  const nextUpdate = await verifyAndPrepareTradeUpdate(this.model, filter, this.getUpdate(), options);
  this.setUpdate(nextUpdate);
});

tradeSchema.pre('findOneAndUpdate', async function preFindOneAndUpdateIntegrity() {
  const filter = this.getFilter() || {};
  const options = this.getOptions ? this.getOptions() : {};
  const nextUpdate = await verifyAndPrepareTradeUpdate(this.model, filter, this.getUpdate(), options);
  this.setUpdate(nextUpdate);
});

tradeSchema.pre('updateMany', async function preUpdateManyIntegrity() {
  const filter = this.getFilter() || {};
  const options = this.getOptions ? this.getOptions() : {};
  const rawUpdate = this.getUpdate();
  const matches = await this.model.collection.find(filter, { session: options?.session }).toArray();
  if (matches.length === 0) return;

  for (const m of matches) {
    const perDocUpdate = await verifyAndPrepareTradeUpdate(this.model, { _id: m._id }, rawUpdate, options);
    await this.model.collection.updateOne({ _id: m._id }, perDocUpdate, { session: options?.session });
  }
  this.setQuery({ _id: { $in: [] } });
});

tradeSchema.pre('bulkWrite', function preBulkWriteTradeIntegrity(next, ops, options) {
  const model = this;
  Promise.resolve()
    .then(async () => {
      if (!Array.isArray(ops)) return;
      const now = new Date();
      const stagedById = new Map();
      for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        if (!op || typeof op !== 'object') continue;

        if (op.insertOne && op.insertOne.document) {
          const hydrated = op.insertOne.document instanceof model
            ? op.insertOne.document
            : new model(op.insertOne.document);
          if (!hydrated._id) hydrated._id = new mongoose.Types.ObjectId();
          if (!hydrated.createdAt) hydrated.createdAt = now;
          const cloneDoc = hydrated.toObject({ transform: false });
          cloneDoc.recordVersion = Math.max(1, Math.floor(Number(cloneDoc.recordVersion || 1)));
          signTradeMetadata(cloneDoc, { now: cloneDoc.createdAt instanceof Date ? cloneDoc.createdAt : now });
          stagedById.set(String(cloneDoc._id), cloneDoc);
          ops[i] = { insertOne: { document: cloneDoc } };
        } else if (op.updateOne && op.updateOne.update) {
          const rawId = op.updateOne.filter?._id ? String(op.updateOne.filter._id) : null;
          const staged = rawId ? stagedById.get(rawId) : null;
          const prepared = await verifyAndPrepareTradeUpdate(
            model,
            op.updateOne.filter || {},
            op.updateOne.update,
            { upsert: Boolean(op.updateOne.upsert), session: options?.session },
            staged
          );
          if (staged) {
            stagedById.set(rawId, applyMongoUpdateSimulation(staged, prepared));
          }
          ops[i] = { updateOne: { ...op.updateOne, update: prepared } };
        } else if (op.replaceOne && op.replaceOne.replacement) {
          const existing = await model.collection.findOne(castKnownObjectIds(op.replaceOne.filter || {}, model.schema), { session: options?.session });
          if (existing) {
            const origVerif = verifyTradeIntegrity(existing);
            if (origVerif.status === INTEGRITY_STATUS.TAMPERED || origVerif.status === INTEGRITY_STATUS.UNVERIFIED) {
              throw new IntegrityViolationError(`Blocked replaceOne on compromised trade (${origVerif.status}).`);
            }
          }
          const hydratedRep = new model(op.replaceOne.replacement);
          const rep = hydratedRep.toObject({ transform: false });
          if (!rep._id && existing?._id) rep._id = existing._id;
          if (!rep.createdAt) rep.createdAt = existing?.createdAt || now;
          rep.recordVersion = existing ? Math.max(1, Number(existing.recordVersion || 1)) + 1 : 1;
          rep.integrityBaseline = false;
          signTradeMetadata(rep, { now });
          ops[i] = { replaceOne: { ...op.replaceOne, replacement: rep } };
        } else if (op.updateMany && op.updateMany.update) {
          const matches = await model.collection.find(op.updateMany.filter || {}, { session: options?.session }).toArray();
          const expanded = [];
          for (const m of matches) {
            const prepared = await verifyAndPrepareTradeUpdate(
              model,
              { _id: m._id },
              op.updateMany.update,
              { session: options?.session }
            );
            expanded.push({ updateOne: { filter: { _id: m._id }, update: prepared } });
          }
          ops.splice(i, 1, ...expanded);
          i += Math.max(0, expanded.length - 1);
        }
      }
    })
    .then(() => next(), next);
});

const applyRuntimeIntegrityTransform = (doc, ret) => {
  const status = doc?.[ORIGINAL_TRADE_VERIF_SYM]?.status || doc?.integrityStatus || (hasFullCanonicalFields(ret) ? verifyTradeIntegrity(ret).status : undefined);
  if (status) {
    ret.integrityStatus = status;
    ret.isHistoricalBaseline = Boolean(ret.integrityBaseline);
  }
  return ret;
};

tradeSchema.set('toJSON', { transform: applyRuntimeIntegrityTransform });
tradeSchema.set('toObject', { transform: applyRuntimeIntegrityTransform });

module.exports = mongoose.model('Trade', tradeSchema);
