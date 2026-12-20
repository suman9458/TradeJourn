/**
 * Migration 002: Normalize Legacy Trade Directions/Results/Dates & Sync Optimized Compound Indexes
 * Supports { dryRun: true } without mutating any records or indexes.
 * Never deletes user trade documents.
 */

const Trade = require('../models/Trade');
const {
  normalizeDirection,
  normalizeTradeResult,
  isValidCalendarDate
} = require('../utils/tradeClassification');

async function up(db, { dryRun = false } = {}) {
  const collection = db.collection('trades');
  const totalDocs = await collection.countDocuments({});
  console.log(`  [002 UP] Scanning ${totalDocs} trade records (dryRun=${dryRun})...`);

  const cursor = collection.find({}, {
    projection: {
      _id: 1,
      date: 1,
      time: 1,
      direction: 1,
      result: 1,
      rr: 1,
      rResult: 1,
      pips: 1,
      winFlag: 1,
      lossFlag: 1,
      journalStatus: 1
    }
  });

  const invalidDateIds = [];
  const ops = [];

  for await (const doc of cursor) {
    const updates = {};

    if (!isValidCalendarDate(doc.date)) {
      const isoPrefix = typeof doc.date === 'string' ? doc.date.trim().slice(0, 10) : '';
      if (isValidCalendarDate(isoPrefix)) {
        updates.date = isoPrefix;
      } else {
        invalidDateIds.push(String(doc._id));
      }
    }

    const normDir = normalizeDirection(doc.direction);
    if (normDir && normDir !== doc.direction) {
      updates.direction = normDir;
    }

    const normRes = normalizeTradeResult(doc);
    if (normRes !== doc.result) {
      updates.result = normRes;
    }

    const expectedWin = normRes === 'WIN' ? 1 : 0;
    const expectedLoss = normRes === 'LOSS' ? 1 : 0;
    if (doc.winFlag !== expectedWin) updates.winFlag = expectedWin;
    if (doc.lossFlag !== expectedLoss) updates.lossFlag = expectedLoss;

    if (Object.keys(updates).length > 0) {
      ops.push({
        updateOne: {
          filter: { _id: doc._id },
          update: { $set: updates }
        }
      });
    }
  }

  console.log(`  [002 UP] Documents needing field normalization: ${ops.length}`);
  if (invalidDateIds.length > 0) {
    console.warn(`  [002 UP] Non-ISO/invalid dates flagged for manual review (preserved unchanged): ${invalidDateIds.length}`);
  }

  if (!dryRun) {
    if (ops.length > 0) {
      await collection.bulkWrite(ops, { ordered: false });
    }
    await Trade.syncIndexes();
    console.log('  [002 UP] Applied non-destructive normalizations and synced Trade compound indexes.');
  } else {
    console.log('  [002 UP] DRY-RUN complete. No database writes or index changes applied.');
  }

  return {
    success: true,
    dryRun,
    totalScanned: totalDocs,
    wouldUpdate: ops.length,
    invalidDateCount: invalidDateIds.length
  };
}

async function down(db, { dryRun = false } = {}) {
  console.log(`  [002 DOWN] Preserving all trade records safely (dryRun=${dryRun}). No data removed.`);
  return { success: true, dryRun, message: 'No destructive rollback needed; trades preserved.' };
}

module.exports = { id: '002_trade_schema_and_indexes', up, down };
