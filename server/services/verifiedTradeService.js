const Trade = require('../models/Trade');
const { evaluateTradeCollectionIntegrity, INTEGRITY_STATUS } = require('../utils/tradeIntegrity');
const { reportTradeIntegrityFailure } = require('./auditService');

// Coalesces concurrent full-ledger reads per userId within the same request burst
// without caching past completion so direct DB tampering is detected immediately.
const inflightUserEvaluations = new Map();

function isPlainUserIdFilter(mongoFilter) {
  if (!mongoFilter || typeof mongoFilter !== 'object') return false;
  const keys = Object.keys(mongoFilter);
  return keys.length === 1 && keys[0] === 'userId' && Boolean(mongoFilter.userId);
}

function compareFieldValues(a, b) {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function sortTradesBySpec(list, sortSpec) {
  if (!Array.isArray(list) || !sortSpec || typeof sortSpec !== 'object') {
    return Array.isArray(list) ? list : [];
  }
  const entries = Object.entries(sortSpec);
  if (entries.length === 0) return list;

  return [...list].sort((a, b) => {
    for (const [field, rawDir] of entries) {
      const dir = Number(rawDir) < 0 ? -1 : 1;
      const valA = field === '_id' ? String(a?._id || '') : a?.[field];
      const valB = field === '_id' ? String(b?._id || '') : b?.[field];
      const cmp = compareFieldValues(valA, valB);
      if (cmp !== 0) return cmp * dir;
    }
    return 0;
  });
}

function shapeSortedEvaluationResult(baseResult, sort) {
  if (!sort || typeof sort !== 'object' || Object.keys(sort).length === 0) {
    return baseResult;
  }
  return {
    allTrades: sortTradesBySpec(baseResult.allTrades, sort),
    trustedTrades: sortTradesBySpec(baseResult.trustedTrades, sort),
    tamperedTrades: sortTradesBySpec(baseResult.tamperedTrades, sort),
    unverifiedTrades: sortTradesBySpec(baseResult.unverifiedTrades, sort),
    legacyTrades: sortTradesBySpec(baseResult.legacyTrades, sort),
    excludedIds: baseResult.excludedIds,
    integritySummary: baseResult.integritySummary
  };
}

/**
 * Persists deduplicated 'Integrity Verification Failed' security audit events
 * for any trades flagged as TAMPERED or UNVERIFIED during evaluation.
 */
async function recordIntegrityFailuresForEvaluated(evaluated, {
  userId,
  source = 'analytics_read',
  actor = { actorType: 'system', role: 'verifier' }
} = {}) {
  const flagged = [
    ...(evaluated?.tamperedTrades || []),
    ...(evaluated?.unverifiedTrades || [])
  ];
  if (flagged.length === 0) return;

  for (const trade of flagged) {
    try {
      await reportTradeIntegrityFailure({
        trade,
        userId: userId || trade.userId,
        reason: trade.integrityStatus === INTEGRITY_STATUS.TAMPERED ? 'signature_mismatch' : 'unverified_record',
        actor,
        source
      });
    } catch {
      // Never swallow silently without continuing to evaluate other trades; evidence remains preserved in DB
    }
  }
}

/**
 * Shared helper to fetch trades for a user, run cryptographic integrity verification,
 * generate security events for tampered rows, and separate trusted trades from tampered ones.
 * Coalesces concurrent unfiltered user reads to eliminate duplicate Atlas transfers on dashboard bursts.
 */
async function fetchEvaluatedTradesForUser(userId, mongoFilter = {}, {
  sort = null,
  limit = 0,
  skip = 0,
  source = 'trade_read',
  actor = { actorType: 'system', role: 'verifier' },
  recordAuditFailures = true
} = {}) {
  const canCoalesce = Boolean(userId) && isPlainUserIdFilter(mongoFilter) && !limit && !skip && recordAuditFailures !== false;

  if (canCoalesce) {
    const cacheKey = String(userId);
    let sharedPromise = inflightUserEvaluations.get(cacheKey);

    if (!sharedPromise) {
      sharedPromise = (async () => {
        let q = Trade.find({ userId: mongoFilter.userId });
        if (typeof q?.select === 'function') q = q.select('-__v');
        if (sort && typeof q?.sort === 'function') q = q.sort(sort);
        const docs = typeof q?.lean === 'function' ? await q.lean() : await q;
        const evaluated = evaluateTradeCollectionIntegrity(docs || []);

        if (evaluated.tamperedTrades.length > 0 || evaluated.unverifiedTrades.length > 0) {
          await recordIntegrityFailuresForEvaluated(evaluated, { userId, source, actor });
        }

        return {
          allTrades: docs || [],
          ...evaluated
        };
      })();

      inflightUserEvaluations.set(cacheKey, sharedPromise);
    }

    let baseResult;
    try {
      baseResult = await sharedPromise;
    } finally {
      if (inflightUserEvaluations.get(cacheKey) === sharedPromise) {
        inflightUserEvaluations.delete(cacheKey);
      }
    }
    return shapeSortedEvaluationResult(baseResult, sort);
  }

  let q = Trade.find(mongoFilter);
  if (sort && typeof q.sort === 'function') q = q.sort(sort);
  if (skip && typeof q.skip === 'function') q = q.skip(skip);
  if (limit && typeof q.limit === 'function') q = q.limit(limit);

  const docs = typeof q.lean === 'function' ? await q.lean() : await q;
  const evaluated = evaluateTradeCollectionIntegrity(docs || []);

  if (recordAuditFailures && (evaluated.tamperedTrades.length > 0 || evaluated.unverifiedTrades.length > 0)) {
    await recordIntegrityFailuresForEvaluated(evaluated, { userId, source, actor });
  }

  return {
    allTrades: docs || [],
    ...evaluated
  };
}

module.exports = {
  recordIntegrityFailuresForEvaluated,
  fetchEvaluatedTradesForUser
};
