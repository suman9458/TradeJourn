const mongoose = require('mongoose');
const { applyEncryptedFieldsPlugin } = require('../utils/mongooseCryptoHooks');

const otpTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    identifier: {
      type: String,
      required: true,
      trim: true
    },
    channel: {
      type: String,
      enum: ['sms', 'email', 'dev'],
      default: 'email'
    },
    destination: {
      type: String,
      required: true
    },
    otpHash: {
      type: String,
      required: true
    },
    purpose: {
      type: String,
      enum: ['forgot_password', 'reauth'],
      default: 'forgot_password',
      index: true
    },
    attempts: {
      type: Number,
      default: 0
    },
    verified: {
      type: Boolean,
      default: false
    },
    resetToken: {
      type: String,
      default: null,
      index: true
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 } // MongoDB TTL index: automatically deletes document on expiry
    }
  },
  {
    timestamps: true
  }
);

applyEncryptedFieldsPlugin(otpTokenSchema, {
  domain: 'otp',
  fields: [
    { field: 'identifier', label: 'OTP Identifier', preNormalize: (v) => v.trim().toLowerCase() },
    { field: 'destination', label: 'OTP Destination', preNormalize: (v) => v.trim() }
  ]
});

module.exports = mongoose.model('OtpToken', otpTokenSchema);
