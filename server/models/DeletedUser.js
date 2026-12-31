const mongoose = require('mongoose');
const { applyEncryptedFieldsPlugin } = require('../utils/mongooseCryptoHooks');
const { normalizeUserHandle, normalizeEmail } = require('../utils/blindIndex');

const deletedUserSchema = new mongoose.Schema(
  {
    originalUserId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    userId: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      default: '',
      trim: true
    },
    phoneNumber: {
      type: String,
      default: '',
      trim: true
    },
    dob: {
      type: String,
      default: '',
      trim: true
    },
    role: {
      type: String,
      default: 'user'
    },
    tradingExperience: {
      type: String,
      default: 'Intermediate'
    },
    avatar: {
      type: String,
      default: ''
    },
    hasSecurityPin: {
      type: Boolean,
      default: false
    },
    settings: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    accountCreatedAt: {
      type: Date,
      default: null
    },
    accountUpdatedAt: {
      type: Date,
      default: null
    },
    deletedAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    deletionType: {
      type: String,
      enum: ['self', 'admin'],
      required: true,
      default: 'self',
      index: true
    },
    deletedBy: {
      type: String,
      default: ''
    },
    deletionReason: {
      type: String,
      default: '',
      maxlength: 300
    },
    verifiedWithPin: {
      type: Boolean,
      default: false
    },
    performanceSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    integritySummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    archivedTrades: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    archivedTradesTotal: {
      type: Number,
      default: 0
    },
    archivedTradesTruncated: {
      type: Boolean,
      default: false
    },
    playbookSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    goalsSnapshot: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    mt5AccountsSnapshot: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    feedbacksSnapshot: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    counts: {
      trades: { type: Number, default: 0 },
      goals: { type: Number, default: 0 },
      playbooks: { type: Number, default: 0 },
      feedbacks: { type: Number, default: 0 },
      mt5Accounts: { type: Number, default: 0 },
      auditLogs: { type: Number, default: 0 },
      conversations: { type: Number, default: 0 },
      otpTokens: { type: Number, default: 0 }
    }
  },
  {
    timestamps: true
  }
);

applyEncryptedFieldsPlugin(deletedUserSchema, {
  domain: 'deleted_user',
  fields: [
    { field: 'name', label: 'Name', maxLength: 80, preNormalize: (v) => v.trim() },
    { field: 'userId', label: 'User ID', preNormalize: (v) => normalizeUserHandle(v, { forceLeadingAt: true }) },
    { field: 'email', label: 'Email', preNormalize: (v) => normalizeEmail(v) },
    { field: 'phoneNumber', label: 'Phone Number', preNormalize: (v) => v.trim() },
    { field: 'dob', label: 'Date of Birth', preNormalize: (v) => v.trim() }
  ]
});

module.exports = mongoose.model('DeletedUser', deletedUserSchema);
