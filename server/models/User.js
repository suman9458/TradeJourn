const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { applyEncryptedFieldsPlugin } = require('../utils/mongooseCryptoHooks');
const {
  computeUserIdHash,
  computeRawHandleHash,
  computeEmailHash,
  computePhoneHashes,
  normalizeUserHandle,
  normalizeEmail
} = require('../utils/blindIndex');
const {
  hashSecurityPin,
  verifySecurityPin,
  isBcryptHash,
  PIN_HASH_VERSION_PEPPERED
} = require('../utils/pinSecurity');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please provide a name'],
      trim: true
    },
    userId: {
      type: String,
      required: [true, 'Please provide a unique User ID'],
      trim: true
    },
    userIdHash: {
      type: String
    },
    userIdRawHash: {
      type: String,
      index: true
    },
    dob: {
      type: String,
      default: ''
    },
    tradingExperience: {
      type: String,
      enum: ['Beginner', 'Intermediate', 'Expert'],
      default: 'Intermediate'
    },
    email: {
      type: String,
      required: false,
      trim: true
    },
    emailHash: {
      type: String,
      index: true
    },
    phoneNumber: {
      type: String,
      required: false,
      trim: true,
      default: ''
    },
    phoneHash: {
      type: String,
      index: true
    },
    phoneLast10Hash: {
      type: String,
      index: true
    },
    securityPin: {
      type: String,
      select: false,
      default: ''
    },
    pinHashVersion: {
      type: Number,
      default: 0
    },
    hasSecurityPin: {
      type: Boolean,
      default: false
    },
    pinAttempts: {
      type: Number,
      default: 0
    },
    pinLockedUntil: {
      type: Date,
      default: null
    },
    password: {
      type: String,
      required: [true, 'Please provide a password'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local'
    },
    hasLocalPassword: {
      type: Boolean,
      default: true
    },
    sensitiveAuthExpiresAt: {
      type: Date,
      select: false,
      default: null
    },
    sensitiveAuthMethod: {
      type: String,
      select: false,
      default: ''
    },
    sensitiveAuthSessionId: {
      type: String,
      select: false,
      default: ''
    },
    sensitiveAuthTokenVersion: {
      type: Number,
      select: false,
      default: null
    },
    avatar: {
      type: String,
      default: ''
    },
    role: {
      type: String,
      enum: ['user', 'admin', 'pro', 'demo'],
      default: 'pro'
    },
    tokenVersion: {
      type: Number,
      default: 0,
      required: true
    },
    activeSessions: {
      type: [
        {
          sessionId: { type: String, required: true },
          device: { type: String, default: 'Browser' },
          browser: { type: String, default: 'Web App' },
          ipMasked: { type: String, default: 'Protected' },
          createdAt: { type: Date, default: Date.now },
          lastActiveAt: { type: Date, default: Date.now }
        }
      ],
      default: []
    },
    revokedSessionIds: {
      type: [String],
      select: false,
      default: []
    },
    settings: {
      currency: { type: String, default: 'USD' },
      riskPerTrade: { type: Number, default: 1 },
      defaultInstrument: { type: String, default: 'EURUSD' },
      aiProvider: { type: String, default: 'gemini' },
      geminiApiKey: { type: String, default: '' },
      aiApiKey: { type: String, default: '' },
      aiModel: { type: String, default: 'gemini-2.0-flash' }
    }
  },
  {
    timestamps: true
  }
);

userSchema.index(
  { userIdHash: 1 },
  { unique: true, partialFilterExpression: { userIdHash: { $type: 'string' } } }
);

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.securityPin;
    delete ret.pinHashVersion;
    delete ret.userIdHash;
    delete ret.userIdRawHash;
    delete ret.emailHash;
    delete ret.phoneHash;
    delete ret.phoneLast10Hash;
    delete ret.revokedSessionIds;
    delete ret.sensitiveAuthExpiresAt;
    delete ret.sensitiveAuthMethod;
    delete ret.sensitiveAuthSessionId;
    delete ret.sensitiveAuthTokenVersion;
    return ret;
  }
});

function syncUserBlindIndexes(plaintextSnapshot, _doc, { isPartialUpdate }) {
  const updates = {};

  if (!isPartialUpdate || Object.prototype.hasOwnProperty.call(plaintextSnapshot, 'userId')) {
    const uVal = plaintextSnapshot.userId;
    if (uVal) {
      const uidHash = computeUserIdHash(uVal);
      const rawHash = computeRawHandleHash(uVal);
      if (uidHash) updates.userIdHash = uidHash;
      if (rawHash) updates.userIdRawHash = rawHash;
    } else if (isPartialUpdate) {
      updates.userIdHash = undefined;
      updates.userIdRawHash = undefined;
    }
  }

  if (!isPartialUpdate || Object.prototype.hasOwnProperty.call(plaintextSnapshot, 'email')) {
    const eVal = plaintextSnapshot.email;
    const eHash = eVal ? computeEmailHash(eVal) : undefined;
    if (eHash) updates.emailHash = eHash;
    else if (isPartialUpdate && eVal === '') updates.emailHash = null;
  }

  if (!isPartialUpdate || Object.prototype.hasOwnProperty.call(plaintextSnapshot, 'phoneNumber')) {
    const pVal = plaintextSnapshot.phoneNumber;
    if (pVal) {
      const { phoneHash, phoneLast10Hash } = computePhoneHashes(pVal);
      if (phoneHash) updates.phoneHash = phoneHash;
      if (phoneLast10Hash) updates.phoneLast10Hash = phoneLast10Hash;
    } else if (isPartialUpdate && pVal === '') {
      updates.phoneHash = null;
      updates.phoneLast10Hash = null;
    }
  }

  return updates;
}

async function applyPinSecurityOnSave(doc) {
  const isDocModified = typeof doc.isModified === 'function';
  const pinChanged = isDocModified ? doc.isModified('securityPin') : Object.prototype.hasOwnProperty.call(doc, 'securityPin');

  if (pinChanged) {
    const rawPin = doc.securityPin !== undefined && doc.securityPin !== null ? String(doc.securityPin).trim() : '';
    if (rawPin) {
      if (isBcryptHash(rawPin)) {
        doc.hasSecurityPin = true;
        if (!doc.pinHashVersion) doc.pinHashVersion = 1;
      } else {
        const { hash, pinHashVersion } = await hashSecurityPin(rawPin);
        doc.securityPin = hash;
        doc.pinHashVersion = pinHashVersion;
        doc.hasSecurityPin = true;
      }
    } else {
      doc.securityPin = '';
      doc.pinHashVersion = 0;
      doc.hasSecurityPin = false;
    }
  } else if (doc.securityPin) {
    doc.hasSecurityPin = true;
  }
}

async function applyPinSecurityOnUpdate(update) {
  if (!update || typeof update !== 'object' || Array.isArray(update)) return update;

  const processPinValue = async (targetObj) => {
    if (!targetObj || !Object.prototype.hasOwnProperty.call(targetObj, 'securityPin')) return;
    const rawPin = targetObj.securityPin !== undefined && targetObj.securityPin !== null
      ? String(targetObj.securityPin).trim()
      : '';
    if (!rawPin) {
      targetObj.securityPin = '';
      targetObj.pinHashVersion = 0;
      targetObj.hasSecurityPin = false;
      return;
    }
    if (isBcryptHash(rawPin)) {
      targetObj.hasSecurityPin = true;
      return;
    }
    const { hash, pinHashVersion } = await hashSecurityPin(rawPin);
    targetObj.securityPin = hash;
    targetObj.pinHashVersion = pinHashVersion;
    targetObj.hasSecurityPin = true;
  };

  await processPinValue(update);
  await processPinValue(update.$set);
  await processPinValue(update.$setOnInsert);

  if (update.$unset && Object.prototype.hasOwnProperty.call(update.$unset, 'securityPin')) {
    update.$set = { ...(update.$set || {}), hasSecurityPin: false, pinHashVersion: 0 };
  }
  return update;
}

applyEncryptedFieldsPlugin(userSchema, {
  domain: 'user',
  fields: [
    { field: 'name', label: 'Name', maxLength: 50, preNormalize: (v) => v.trim() },
    { field: 'userId', label: 'User ID', preNormalize: (v) => normalizeUserHandle(v, { forceLeadingAt: true }) },
    { field: 'email', label: 'Email', preNormalize: (v) => normalizeEmail(v) },
    { field: 'phoneNumber', label: 'Phone Number', preNormalize: (v) => v.trim() },
    { field: 'dob', label: 'Date of Birth', preNormalize: (v) => v.trim() }
  ],
  syncHashes: syncUserBlindIndexes,
  extraPreSave: applyPinSecurityOnSave,
  extraPreUpdate: applyPinSecurityOnUpdate
});

// Preserve existing login password hashing (do not alter password hashing mechanism)
userSchema.pre('save', async function () {
  if (this.isModified('password')) {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
  }
});

// Compare input password to hashed password
userSchema.methods.comparePassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Compare input security PIN to hashed PIN and transparently upgrade legacy hashes when verified
userSchema.methods.comparePin = async function (enteredPin) {
  if (!this.securityPin) return false;
  const { matched, needsUpgrade } = await verifySecurityPin(
    enteredPin,
    this.securityPin,
    this.pinHashVersion
  );

  if (matched && needsUpgrade) {
    try {
      const upgraded = await hashSecurityPin(String(enteredPin).trim());
      if (upgraded && upgraded.hash && !upgraded.skippedDoubleHash) {
        await this.constructor.updateOne(
          { _id: this._id },
          {
            $set: {
              securityPin: upgraded.hash,
              pinHashVersion: PIN_HASH_VERSION_PEPPERED,
              hasSecurityPin: true
            }
          }
        );
        this.securityPin = upgraded.hash;
        this.pinHashVersion = PIN_HASH_VERSION_PEPPERED;
        this.hasSecurityPin = true;
        if (typeof this.unmarkModified === 'function') {
          this.unmarkModified('securityPin');
        }
      }
    } catch {
      // Verification succeeded; upgrade retry can happen on next successful PIN verification
    }
  }

  return Boolean(matched);
};

module.exports = mongoose.model('User', userSchema);
