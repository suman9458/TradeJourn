const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const TradeAuditLog = require('../models/TradeAuditLog');
const { SecurityConfigError } = require('../utils/cryptoErrors');
const { logEvent, sanitizeForLog } = require('../utils/logger');

const GENESIS_HASH = 'GENESIS';
const AUDIT_SIGNATURE_VERSION = 1;
const userChainQueues = new Map();

function getAuditKeyVersion() {
  const raw = String(process.env.AUDIT_INTEGRITY_KEY_VERSION || process.env.ENCRYPTION_KEY_VERSION || '1').trim();
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new SecurityConfigError(
      'AUDIT_INTEGRITY_KEY_VERSION must be a positive integer.',
      'INVALID_KEY_VERSION'
    );
  }
  return parsed;
}

function decodeAuditKey(rawKey, envName) {
  if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
    throw new SecurityConfigError(
      `Missing required key: ${envName} must be configured.`,
      'MISSING_SECURITY_KEY'
    );
  }
  const trimmed = rawKey.trim();
  const keyBuf = (/^[0-9a-fA-F]{32,}$/.test(trimmed) && trimmed.length % 2 === 0)
    ? Buffer.from(trimmed, 'hex')
    : Buffer.from(trimmed, 'utf8');

  if (keyBuf.length < 16) {
    throw new SecurityConfigError(
      `Invalid ${envName}: key must provide at least 16 bytes.`,
      'INVALID_KEY_LENGTH'
    );
  }
  return keyBuf;
}

function resolveAuditIntegrityKey(keyVersion = getAuditKeyVersion(), { throwIfMissing = true } = {}) {
  const ver = Number.parseInt(String(keyVersion), 10);
  if (!Number.isInteger(ver) || ver < 1) {
    if (throwIfMissing) {
      throw new SecurityConfigError('Invalid audit integrity key version.', 'INVALID_KEY_VERSION');
    }
    return null;
  }

  const versionedEnv = `AUDIT_INTEGRITY_KEY_V${ver}`;
  const raw = (process.env[versionedEnv] && process.env[versionedEnv].trim())
    ? process.env[versionedEnv]
    : process.env.AUDIT_INTEGRITY_KEY;

  if (!raw || !raw.trim()) {
    if (!throwIfMissing) return null;
    return decodeAuditKey(raw, versionedEnv);
  }
  const usedEnv = (process.env[versionedEnv] && process.env[versionedEnv].trim())
    ? versionedEnv
    : 'AUDIT_INTEGRITY_KEY';
  return decodeAuditKey(raw, usedEnv);
}

function canonicalize(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalize(value[key]);
    }
    return sorted;
  }
  return value;
}

function buildCanonicalAuditPayload(entry) {
  return {
    id: String(entry._id),
    tradeId: String(entry.tradeId),
    userId: String(entry.userId),
    sequenceNumber: Number(entry.sequenceNumber),
    eventType: String(entry.eventType),
    authorizedActor: {
      actorId: String(entry.authorizedActor?.actorId || 'system'),
      actorType: String(entry.authorizedActor?.actorType || 'system'),
      role: String(entry.authorizedActor?.role || '')
    },
    previousSignature: String(entry.previousSignature || ''),
    updatedSignature: String(entry.updatedSignature || ''),
    recordVersion: Number(entry.recordVersion || 1),
    changedFields: Array.isArray(entry.changedFields)
      ? [...entry.changedFields].map(String).sort()
      : [],
    metadata: canonicalize(entry.metadata || {}),
    timestamp: entry.timestamp instanceof Date
      ? entry.timestamp.toISOString()
      : new Date(entry.timestamp).toISOString(),
    previousAuditHash: String(entry.previousAuditHash || GENESIS_HASH),
    auditKeyVersion: Number(entry.auditKeyVersion || 1)
  };
}

function computeAuditEntrySignature(entry, { throwIfMissing = true } = {}) {
  const keyVersion = Number(entry.auditKeyVersion || getAuditKeyVersion());
  const key = resolveAuditIntegrityKey(keyVersion, { throwIfMissing });
  if (!key) return null;
  const serialized = JSON.stringify(canonicalize(buildCanonicalAuditPayload(entry)));
  return crypto
    .createHmac('sha256', key)
    .update(`audit:v${AUDIT_SIGNATURE_VERSION}:${serialized}`, 'utf8')
    .digest('hex');
}

function sanitizeAuditMetadata(rawMeta = {}) {
  if (!rawMeta || typeof rawMeta !== 'object') return {};
  const scrubbed = sanitizeForLog(rawMeta);
  const blocked = new Set([
    'name', 'email', 'phone', 'phoneNumber', 'dob',
    'userIdHash', 'emailHash', 'phoneHash',
    'securityPin', 'password', 'pin', 'login', 'apiKeyHash'
  ]);
  const clean = {};
  for (const [k, v] of Object.entries(scrubbed)) {
    if (blocked.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

async function writeExternalCheckpoint(entry) {
  const checkpointFile = (process.env.AUDIT_CHECKPOINT_FILE || '').trim();
  const webhookUrl = (process.env.AUDIT_CHECKPOINT_WEBHOOK_URL || '').trim();

  if (!checkpointFile && !webhookUrl) {
    return { status: 'not_configured', ref: '' };
  }

  const checkpointPayload = {
    logId: String(entry._id),
    userId: String(entry.userId),
    tradeId: String(entry.tradeId),
    sequenceNumber: entry.sequenceNumber,
    eventType: entry.eventType,
    previousAuditHash: entry.previousAuditHash,
    currentAuditSignature: entry.currentAuditSignature,
    timestamp: entry.timestamp instanceof Date ? entry.timestamp.toISOString() : String(entry.timestamp)
  };

  let lastStatus = 'not_configured';
  let lastRef = '';

  if (checkpointFile) {
    try {
      await fs.promises.mkdir(path.dirname(checkpointFile), { recursive: true });
      await fs.promises.appendFile(checkpointFile, `${JSON.stringify(checkpointPayload)}\n`, 'utf8');
      lastStatus = 'synced';
      lastRef = `file:${path.basename(checkpointFile)}#${entry.sequenceNumber}`;
    } catch (err) {
      logEvent('error', 'audit_checkpoint_file_failed', { error: err.message });
      return { status: 'failed', ref: '' };
    }
  }

  if (webhookUrl && typeof fetch === 'function') {
    try {
      const secret = resolveAuditIntegrityKey(entry.auditKeyVersion, { throwIfMissing: false });
      const bodyStr = JSON.stringify(checkpointPayload);
      const sigHeader = secret
        ? crypto.createHmac('sha256', secret).update(bodyStr, 'utf8').digest('hex')
        : '';
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sigHeader ? { 'X-TradeJourn-Checkpoint-Signature': sigHeader } : {})
        },
        body: bodyStr,
        signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined
      });
      if (!res.ok) {
        return { status: 'failed', ref: lastRef };
      }
      lastStatus = 'synced';
      lastRef = lastRef ? `${lastRef},webhook` : 'webhook';
    } catch (err) {
      logEvent('error', 'audit_checkpoint_webhook_failed', { error: err.message });
      return { status: 'failed', ref: lastRef };
    }
  }

  return { status: lastStatus, ref: lastRef };
}

function enqueueForUser(userKey, task) {
  const prev = userChainQueues.get(userKey) || Promise.resolve();
  const next = prev.then(task, task).finally(() => {
    if (userChainQueues.get(userKey) === next) {
      userChainQueues.delete(userKey);
    }
  });
  userChainQueues.set(userKey, next);
  return next;
}

/**
 * Appends a tamper-evident hash-chained TradeAuditLog event.
 */
async function recordTradeAuditEvent({
  tradeId,
  userId,
  eventType,
  authorizedActor = {},
  previousSignature = '',
  updatedSignature = '',
  recordVersion = 1,
  changedFields = [],
  metadata = {},
  timestamp = new Date()
}) {
  if (!tradeId || !userId || !eventType) {
    throw new Error('recordTradeAuditEvent requires tradeId, userId, and eventType.');
  }

  const userKey = String(userId);
  return enqueueForUser(userKey, async () => {
    const keyVersion = getAuditKeyVersion();
    const safeMetadata = sanitizeAuditMetadata(metadata);
    const cleanChangedFields = Array.isArray(changedFields)
      ? Array.from(new Set(changedFields.map(String))).sort()
      : [];

    for (let attempt = 0; attempt < 5; attempt++) {
      const lastEntry = await TradeAuditLog.findOne({ userId })
        .sort({ sequenceNumber: -1 })
        .lean();

      const sequenceNumber = lastEntry ? Number(lastEntry.sequenceNumber) + 1 : 1;
      const previousAuditHash = lastEntry ? String(lastEntry.currentAuditSignature) : GENESIS_HASH;
      const logId = new mongoose.Types.ObjectId();

      const candidate = {
        _id: logId,
        tradeId,
        userId,
        sequenceNumber,
        eventType,
        authorizedActor: {
          actorId: String(authorizedActor?.actorId || userId || 'system'),
          actorType: authorizedActor?.actorType || 'user',
          role: String(authorizedActor?.role || '')
        },
        previousSignature: String(previousSignature || ''),
        updatedSignature: String(updatedSignature || ''),
        recordVersion: Number(recordVersion || 1),
        changedFields: cleanChangedFields,
        metadata: safeMetadata,
        timestamp: timestamp instanceof Date ? timestamp : new Date(timestamp),
        previousAuditHash,
        auditKeyVersion: keyVersion
      };

      candidate.currentAuditSignature = computeAuditEntrySignature(candidate);
      const checkpoint = await writeExternalCheckpoint(candidate);
      candidate.checkpointStatus = checkpoint.status;
      candidate.checkpointRef = checkpoint.ref;

      try {
        const created = await TradeAuditLog.create(candidate);
        return created;
      } catch (err) {
        if (err && err.code === 11000 && attempt < 4) {
          continue;
        }
        throw err;
      }
    }
    throw new Error('Failed to append audit event due to sequence contention.');
  });
}

function buildTamperFingerprint(trade) {
  const sig = String(trade?.integritySignature || '');
  const updated = trade?.integrityUpdatedAt ? new Date(trade.integrityUpdatedAt).toISOString() : '';
  const valSig = `${trade?.exitPrice}:${trade?.pips}:${trade?.lotSize}:${trade?.result}:${trade?.recordVersion}:${sig}:${updated}`;
  return crypto.createHash('sha256').update(valSig).digest('hex').slice(0, 16);
}

/**
 * Generates an 'Integrity Verification Failed' security event when tampered trade data is detected,
 * deduplicating identical unchanged tampered states within a 10-minute window unless forced.
 */
async function reportTradeIntegrityFailure({
  trade,
  userId,
  reason = 'signature_mismatch',
  actor = { actorType: 'system', role: 'verifier' },
  source = 'read_verification',
  forceLog = false
}) {
  if (!trade || !trade._id || !userId) return null;

  const stateFingerprint = buildTamperFingerprint(trade);
  if (!forceLog) {
    const recentCutoff = new Date(Date.now() - 10 * 60 * 1000);
    const existing = await TradeAuditLog.findOne({
      tradeId: trade._id,
      userId,
      eventType: 'Integrity Verification Failed',
      timestamp: { $gte: recentCutoff },
      'metadata.stateFingerprint': stateFingerprint
    }).lean();
    if (existing) {
      return existing;
    }
  }

  logEvent('warn', 'trade_integrity_verification_failed', {
    tradeId: String(trade._id),
    userId: String(userId),
    reason,
    source
  });

  return recordTradeAuditEvent({
    tradeId: trade._id,
    userId,
    eventType: 'Integrity Verification Failed',
    authorizedActor: actor,
    previousSignature: String(trade.integritySignature || ''),
    updatedSignature: '',
    recordVersion: Number(trade.recordVersion || 1),
    changedFields: [],
    metadata: {
      reason,
      source,
      stateFingerprint
    }
  });
}

async function readExternalCheckpointsForUser(userId) {
  const checkpointFile = (process.env.AUDIT_CHECKPOINT_FILE || '').trim();
  if (!checkpointFile) return null;
  try {
    const raw = await fs.promises.readFile(checkpointFile, 'utf8');
    const lines = raw.split(/\r?\n/).filter(Boolean);
    const entries = [];
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        if (String(parsed.userId) === String(userId)) {
          entries.push(parsed);
        }
      } catch {
        entries.push({ corruptedLine: true });
      }
    }
    return entries;
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    return null;
  }
}

/**
 * Verifies the tamper-evident hash chain and HMAC signatures for a user's TradeAuditLog.
 * Cross-checks against external checkpoints when configured to detect tail deletion/rollback.
 */
async function verifyAuditLogChain(userId, { externalCheckpoints = null } = {}) {
  const logs = await TradeAuditLog.find({ userId })
    .sort({ sequenceNumber: 1, _id: 1 })
    .lean();

  const issues = [];
  let expectedPrevHash = GENESIS_HASH;
  let expectedSeq = 1;

  for (const log of logs) {
    if (Number(log.sequenceNumber) !== expectedSeq) {
      issues.push({
        type: 'SEQUENCE_GAP_OR_DELETION',
        expectedSequence: expectedSeq,
        actualSequence: log.sequenceNumber,
        logId: String(log._id)
      });
    }

    if (String(log.previousAuditHash) !== expectedPrevHash) {
      issues.push({
        type: 'BROKEN_HASH_CHAIN',
        sequenceNumber: log.sequenceNumber,
        expectedPrevHash,
        actualPrevHash: log.previousAuditHash,
        logId: String(log._id)
      });
    }

    const expectedSig = computeAuditEntrySignature(log, { throwIfMissing: false });
    if (!expectedSig) {
      issues.push({
        type: 'MISSING_AUDIT_KEY',
        sequenceNumber: log.sequenceNumber,
        logId: String(log._id)
      });
    } else {
      const actualBuf = Buffer.from(String(log.currentAuditSignature || '').toLowerCase(), 'hex');
      const expectedBuf = Buffer.from(expectedSig.toLowerCase(), 'hex');
      if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
        issues.push({
          type: 'AUDIT_SIGNATURE_MISMATCH',
          sequenceNumber: log.sequenceNumber,
          logId: String(log._id)
        });
      }
    }

    expectedPrevHash = String(log.currentAuditSignature || '');
    expectedSeq = Number(log.sequenceNumber) + 1;
  }

  const resolvedExternal = externalCheckpoints !== null
    ? externalCheckpoints
    : await readExternalCheckpointsForUser(userId);

  let externalCheckpointVerified = false;
  if (Array.isArray(resolvedExternal)) {
    externalCheckpointVerified = true;
    const bySeq = new Map(logs.map((l) => [Number(l.sequenceNumber), l]));
    for (const cp of resolvedExternal) {
      if (cp.corruptedLine) {
        issues.push({ type: 'EXTERNAL_CHECKPOINT_CORRUPTED' });
        continue;
      }
      const match = bySeq.get(Number(cp.sequenceNumber));
      if (!match) {
        issues.push({
          type: 'MISSING_ENTRY_DETECTED_BY_CHECKPOINT',
          sequenceNumber: cp.sequenceNumber,
          logId: cp.logId
        });
      } else if (
        String(match.currentAuditSignature) !== String(cp.currentAuditSignature) ||
        String(match._id) !== String(cp.logId)
      ) {
        issues.push({
          type: 'ROLLBACK_OR_MODIFICATION_DETECTED_BY_CHECKPOINT',
          sequenceNumber: cp.sequenceNumber,
          logId: cp.logId
        });
      }
    }
  }

  return {
    valid: issues.length === 0,
    totalEntries: logs.length,
    latestSequence: logs.length > 0 ? Number(logs[logs.length - 1].sequenceNumber) : 0,
    issues,
    externalCheckpointVerified
  };
}

module.exports = {
  GENESIS_HASH,
  AUDIT_SIGNATURE_VERSION,
  getAuditKeyVersion,
  resolveAuditIntegrityKey,
  computeAuditEntrySignature,
  recordTradeAuditEvent,
  reportTradeIntegrityFailure,
  verifyAuditLogChain,
  readExternalCheckpointsForUser
};
