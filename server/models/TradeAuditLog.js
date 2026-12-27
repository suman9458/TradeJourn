const mongoose = require('mongoose');

const AUDIT_EVENT_TYPES = [
  'Trade Created',
  'Trade Updated',
  'Trade Deleted',
  'MT5 Trade Synced',
  'Trade Imported',
  'Integrity Verification Failed'
];

const tradeAuditLogSchema = new mongoose.Schema({
  tradeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Trade',
    required: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  sequenceNumber: {
    type: Number,
    required: true
  },
  eventType: {
    type: String,
    enum: AUDIT_EVENT_TYPES,
    required: true,
    index: true
  },
  authorizedActor: {
    actorId: { type: String, default: 'system' },
    actorType: {
      type: String,
      enum: ['user', 'admin', 'system', 'mt5_connector', 'migration'],
      default: 'system'
    },
    role: { type: String, default: '' }
  },
  previousSignature: {
    type: String,
    default: ''
  },
  updatedSignature: {
    type: String,
    default: ''
  },
  recordVersion: {
    type: Number,
    default: 1
  },
  changedFields: {
    type: [String],
    default: []
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  timestamp: {
    type: Date,
    default: Date.now,
    required: true,
    index: true
  },
  previousAuditHash: {
    type: String,
    required: true
  },
  currentAuditSignature: {
    type: String,
    required: true
  },
  auditKeyVersion: {
    type: Number,
    default: 1
  },
  checkpointStatus: {
    type: String,
    enum: ['not_configured', 'synced', 'failed'],
    default: 'not_configured'
  },
  checkpointRef: {
    type: String,
    default: ''
  }
}, {
  timestamps: false,
  versionKey: false
});

tradeAuditLogSchema.index({ userId: 1, sequenceNumber: 1 }, { unique: true });
tradeAuditLogSchema.index({ userId: 1, timestamp: -1 });
tradeAuditLogSchema.index({ tradeId: 1, timestamp: -1 });

function rejectMutation(next) {
  next(new Error('TradeAuditLog records are append-only and cannot be modified after creation.'));
}

tradeAuditLogSchema.pre('updateOne', rejectMutation);
tradeAuditLogSchema.pre('updateMany', rejectMutation);
tradeAuditLogSchema.pre('findOneAndUpdate', rejectMutation);
tradeAuditLogSchema.pre('replaceOne', rejectMutation);

module.exports = mongoose.model('TradeAuditLog', tradeAuditLogSchema);
module.exports.AUDIT_EVENT_TYPES = AUDIT_EVENT_TYPES;
