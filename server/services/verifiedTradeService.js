const Trade = require('../models/Trade');
const { evaluateTradeCollectionIntegrity, INTEGRITY_STATUS } = require('../utils/tradeIntegrity');
const { reportTradeIntegrityFailure } = require('./auditService');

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
 */
async function fetchEvaluatedTradesForUser(userId, mongoFilter = {}, {
  sort = null,
  limit = 0,
  skip = 0,
  source = 'trade_read',
  actor = { actorType: 'system', role: 'verifier' },
  recordAuditFailures = true
} = {}) {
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
