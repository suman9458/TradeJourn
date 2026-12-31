const User = require('../models/User');
const {
  computeUserIdHash,
  computeRawHandleHash,
  computeEmailHash,
  computePhoneHashes,
  normalizeUserHandle,
  normalizeEmail,
  normalizePhoneDigits
} = require('./blindIndex');

function buildHandleOrClauses(rawHandle) {
  const withAt = normalizeUserHandle(rawHandle, { forceLeadingAt: true });
  const withoutAt = normalizeUserHandle(rawHandle, { forceLeadingAt: false }).replace(/^@/, '');
  if (!withoutAt) return [];

  const clauses = [];
  const uHash = computeUserIdHash(withAt);
  const rawHash = computeRawHandleHash(withoutAt);
  if (uHash) clauses.push({ userIdHash: uHash });
  if (rawHash) clauses.push({ userIdRawHash: rawHash });

  // Safe unmigrated legacy fallback (only matches docs created before blind-index migration)
  clauses.push({
    $and: [
      { $or: [{ userIdHash: { $exists: false } }, { userIdHash: null }] },
      { userId: { $in: [withAt, withoutAt] } }
    ]
  });

  return clauses;
}

function buildEmailOrClauses(rawEmail) {
  const normEmail = normalizeEmail(rawEmail);
  if (!normEmail) return [];

  const clauses = [];
  const eHash = computeEmailHash(normEmail);
  if (eHash) clauses.push({ emailHash: eHash });

  clauses.push({
    $and: [
      { $or: [{ emailHash: { $exists: false } }, { emailHash: null }] },
      { email: normEmail }
    ]
  });
  return clauses;
}

function buildIdentifierOrClauses(rawIdentifier) {
  const clean = typeof rawIdentifier === 'string' ? rawIdentifier.trim().toLowerCase() : '';
  if (!clean) return [];

  const clauses = [
    ...buildHandleOrClauses(clean),
    ...buildEmailOrClauses(clean)
  ];

  const { fullDigits, last10 } = normalizePhoneDigits(clean);
  if (fullDigits) {
    const { phoneHash, phoneLast10Hash } = computePhoneHashes(clean);
    if (phoneHash) clauses.push({ phoneHash });
    if (phoneLast10Hash) clauses.push({ phoneLast10Hash });
    if (last10 && last10.length >= 7) {
      clauses.push({
        $and: [
          { $or: [{ phoneHash: { $exists: false } }, { phoneHash: null }] },
          { phoneNumber: clean }
        ]
      });
    }
  }

  return clauses;
}

async function findUserByIdentifier(identifier, { select = '', maxTimeMS = 5000 } = {}) {
  const orClauses = buildIdentifierOrClauses(identifier);
  if (orClauses.length === 0) return null;

  let q = User.findOne({ $or: orClauses });
  if (select) q = q.select(select);
  if (maxTimeMS) q = q.maxTimeMS(maxTimeMS);
  return q;
}

async function findUserByEmail(email, { excludeUserId = null, select = '', maxTimeMS = 5000 } = {}) {
  const orClauses = buildEmailOrClauses(email);
  if (orClauses.length === 0) return null;

  const filter = excludeUserId
    ? { _id: { $ne: excludeUserId }, $or: orClauses }
    : { $or: orClauses };

  let q = User.findOne(filter);
  if (select) q = q.select(select);
  if (maxTimeMS) q = q.maxTimeMS(maxTimeMS);
  return q;
}

async function findUserByHandle(handle, { excludeUserId = null, select = '', maxTimeMS = 5000 } = {}) {
  const orClauses = buildHandleOrClauses(handle);
  if (orClauses.length === 0) return null;

  const filter = excludeUserId
    ? { _id: { $ne: excludeUserId }, $or: orClauses }
    : { $or: orClauses };

  let q = User.findOne(filter);
  if (select) q = q.select(select);
  if (maxTimeMS) q = q.maxTimeMS(maxTimeMS);
  return q;
}

function stripSensitiveUserFields(userObj) {
  if (!userObj || typeof userObj !== 'object') return userObj;
  const copy = { ...userObj };
  delete copy.password;
  delete copy.securityPin;
  delete copy.pinHashVersion;
  delete copy.userIdHash;
  delete copy.userIdRawHash;
  delete copy.emailHash;
  delete copy.phoneHash;
  delete copy.phoneLast10Hash;
  delete copy.revokedSessionIds;
  delete copy.sensitiveAuthExpiresAt;
  delete copy.sensitiveAuthMethod;
  delete copy.sensitiveAuthSessionId;
  delete copy.sensitiveAuthTokenVersion;
  return copy;
}

module.exports = {
  buildHandleOrClauses,
  buildEmailOrClauses,
  buildIdentifierOrClauses,
  findUserByIdentifier,
  findUserByEmail,
  findUserByHandle,
  stripSensitiveUserFields
};
