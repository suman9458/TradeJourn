const mongoose = require('mongoose');
const { applyEncryptedFieldsPlugin } = require('../utils/mongooseCryptoHooks');
const { computeMt5LoginHash } = require('../utils/blindIndex');

const mt5AccountSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    serverName: {
      type: String,
      required: [true, 'Broker server name is required'],
      trim: true
    },
    login: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'MT5 account login number is required']
    },
    loginHash: {
      type: String,
      index: true
    },
    accountName: {
      type: String,
      trim: true,
      default: ''
    },
    tradeMode: {
      type: String,
      enum: ['demo', 'live'],
      default: 'demo',
      index: true
    },
    accountType: {
      type: String,
      enum: ['hedging', 'netting'],
      default: 'hedging'
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true
    },
    leverage: {
      type: Number,
      default: 100
    },
    balance: {
      type: mongoose.Schema.Types.Mixed,
      default: 0
    },
    equity: {
      type: mongoose.Schema.Types.Mixed,
      default: 0
    },
    margin: {
      type: Number,
      default: 0
    },
    freeMargin: {
      type: Number,
      default: 0
    },
    marginLevel: {
      type: Number,
      default: 0
    },
    floatingProfit: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['connected', 'stale', 'disconnected', 'error', 'standby'],
      default: 'standby',
      index: true
    },
    lastHeartbeat: {
      type: Date,
      default: null
    },
    lastSyncTime: {
      type: Date,
      default: null
    },
    // Connector API authentication
    apiKeyId: {
      type: String,
      unique: true,
      sparse: true,
      index: true
    },
    apiKeyHash: {
      type: String,
      select: false
    },
    // Cloud MT5 Direct Web Login Fields
    connectionMethod: {
      type: String,
      enum: ['cloud', 'vps'],
      default: 'cloud',
      index: true
    },
    metaApiAccountId: {
      type: String,
      default: ''
    },
    metaApiRegion: {
      type: String,
      default: ''
    },
    syncError: {
      type: String,
      default: ''
    },
    investorPassword: {
      type: String,
      select: false,
      default: ''
    },
    demoSessionKey: {
      type: String,
      default: null,
      index: true
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

// Account identity is strictly (userId + serverName + loginHash) without storing plaintext searchable login
mt5AccountSchema.index(
  { userId: 1, serverName: 1, loginHash: 1 },
  { unique: true, partialFilterExpression: { loginHash: { $type: 'string' } } }
);

mt5AccountSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.apiKeyHash;
    delete ret.investorPassword;
    delete ret.loginHash;
    delete ret.demoSessionKey;
    return ret;
  }
});

function syncMt5BlindIndexes(plaintextSnapshot, _doc, { isPartialUpdate }) {
  const updates = {};
  if (!isPartialUpdate || Object.prototype.hasOwnProperty.call(plaintextSnapshot, 'login')) {
    const loginVal = plaintextSnapshot.login;
    if (loginVal !== undefined && loginVal !== null && loginVal !== '') {
      const lHash = computeMt5LoginHash(loginVal);
      if (lHash) updates.loginHash = lHash;
    } else if (isPartialUpdate) {
      updates.loginHash = null;
    }
  }
  return updates;
}

applyEncryptedFieldsPlugin(mt5AccountSchema, {
  domain: 'mt5',
  fields: [
    { field: 'login', label: 'MT5 Login', type: 'number', integerOnly: true, encryptEmpty: true },
    { field: 'balance', label: 'MT5 Balance', type: 'number', encryptEmpty: true },
    { field: 'equity', label: 'MT5 Equity', type: 'number', encryptEmpty: true },
    { field: 'apiKeyHash', label: 'MT5 Connector Secret', preNormalize: (v) => v.trim() }
  ],
  syncHashes: syncMt5BlindIndexes
});

module.exports = mongoose.model('MT5Account', mt5AccountSchema);
