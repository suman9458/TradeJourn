const mongoose = require('mongoose');
const { applyEncryptedFieldsPlugin } = require('../utils/mongooseCryptoHooks');

const feedbackSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      index: true
    },
    userName: {
      type: String,
      default: 'Anonymous Trader',
      trim: true
    },
    userHandle: {
      type: String,
      default: '@trader',
      trim: true
    },
    userEmail: {
      type: String,
      default: '',
      trim: true
    },
    type: {
      type: String,
      enum: ['Feedback', 'Bug'],
      default: 'Feedback',
      index: true
    },
    message: {
      type: String,
      required: [true, 'Please provide feedback or bug details'],
      trim: true,
      maxlength: [2000, 'Feedback message cannot exceed 2000 characters']
    },
    page: {
      type: String,
      default: 'Overview',
      trim: true
    },
    status: {
      type: String,
      enum: ['New', 'In Review', 'Resolved'],
      default: 'New',
      index: true
    },
    adminNotes: {
      type: String,
      default: '',
      trim: true
    }
  },
  {
    timestamps: true
  }
);

feedbackSchema.index({ createdAt: -1 });

applyEncryptedFieldsPlugin(feedbackSchema, {
  domain: 'feedback',
  fields: [
    { field: 'userName', label: 'Feedback User Name', preNormalize: (v) => v.trim() },
    { field: 'userHandle', label: 'Feedback User Handle', preNormalize: (v) => v.trim() },
    { field: 'userEmail', label: 'Feedback User Email', preNormalize: (v) => v.trim().toLowerCase() }
  ]
});

module.exports = mongoose.model('Feedback', feedbackSchema);

