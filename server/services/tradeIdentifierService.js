const Trade = require('../models/Trade');
const {
  buildBaseTradeIdentifier,
  compareTradesChronologicalAsc,
  assignSequentialTradeIdentifiers
} = require('../utils/tradeClassification');

const BATCH_SIZE = 500;

async function commitBulkTradeNameUpdates(ops) {
  for (let i = 0; i < ops.length; i += BATCH_SIZE) {
    const chunk = ops.slice(i, i + BATCH_SIZE);
    await Trade.bulkWrite(chunk, { ordered: false });
  }
}

/**
 * Re-sequences all trades for a user sharing any of the given (instrument, date, time) minute slots.
 * Ensures singletons use `<base>` and multiple trades in the same minute use `<base>1`, `<base>2`, ...
 * Returns a Map<string, string> mapping trade `_id` string to its updated canonical `tradeName`.
 */
async function resequenceMinuteBuckets(userId, bucketSpecs = []) {
  const resultMap = new Map();
  if (!userId || !Array.isArray(bucketSpecs) || bucketSpecs.length === 0) {
    return resultMap;
  }

  const datesToBases = new Map();
  for (const spec of bucketSpecs) {
    if (!spec || !spec.date) continue;
    const base = buildBaseTradeIdentifier(spec.instrument, spec.date, spec.time);
    if (!datesToBases.has(spec.date)) {
      datesToBases.set(spec.date, new Set());
    }
    datesToBases.get(spec.date).add(base);
  }

  const bulkOps = [];

  for (const [dateStr, targetBases] of datesToBases.entries()) {
    const dayTrades = await Trade.find({ userId, date: dateStr }).lean();

    if (!dayTrades || dayTrades.length === 0) continue;

    const grouped = new Map();
    for (const trade of dayTrades) {
      const base = buildBaseTradeIdentifier(trade.instrument, trade.date, trade.time);
      if (!targetBases.has(base)) continue;
      if (!grouped.has(base)) grouped.set(base, []);
      grouped.get(base).push(trade);
    }

    for (const [base, matchingTrades] of grouped.entries()) {
      matchingTrades.sort(compareTradesChronologicalAsc);
      const multiple = matchingTrades.length > 1;

      matchingTrades.forEach((trade, idx) => {
        const expectedName = multiple ? `${base}${idx + 1}` : base;
        const idStr = String(trade._id);
        resultMap.set(idStr, expectedName);
        if (trade.tradeName !== expectedName) {
          if (trade.integrityStatus === 'TAMPERED' || trade.integrityStatus === 'UNVERIFIED') {
            return;
          }
          bulkOps.push({
            updateOne: {
              filter: { _id: trade._id, userId },
              update: { $set: { tradeName: expectedName } }
            }
          });
        }
      });
    }
  }

  if (bulkOps.length > 0) {
    await commitBulkTradeNameUpdates(bulkOps);
  }

  return resultMap;
}

/**
 * Standardizes EVERY trade belonging to `userId` into canonical `<pair><DD><MM><YYYY><HH><mm>`
 * with chronological `1, 2, 3` sequencing for same-minute collisions.
 */
async function standardizeUserTradeIdentifiers(userId) {
  if (!userId) return { totalTrades: 0, updatedCount: 0 };

  const trades = await Trade.find({ userId }).lean();

  if (!trades || trades.length === 0) {
    return { totalTrades: 0, updatedCount: 0 };
  }

  const standardized = assignSequentialTradeIdentifiers(trades);
  const bulkOps = [];

  for (let i = 0; i < trades.length; i += 1) {
    const current = trades[i];
    const nextName = standardized[i].tradeName;
    if (current.tradeName !== nextName) {
      if (current.integrityStatus === 'TAMPERED' || current.integrityStatus === 'UNVERIFIED') {
        continue;
      }
      bulkOps.push({
        updateOne: {
          filter: { _id: current._id, userId },
          update: { $set: { tradeName: nextName } }
        }
      });
    }
  }

  if (bulkOps.length > 0) {
    await commitBulkTradeNameUpdates(bulkOps);
  }

  return {
    totalTrades: trades.length,
    updatedCount: bulkOps.length
  };
}

module.exports = {
  resequenceMinuteBuckets,
  standardizeUserTradeIdentifiers
};
