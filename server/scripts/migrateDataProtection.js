#!/usr/bin/env node
/**
 * Manual CLI runner for Data Protection Migration (003).
 * Never executes automatically during application startup.
 *
 * Usage examples:
 *   node server/scripts/migrateDataProtection.js --dry-run
 *   node server/scripts/migrateDataProtection.js --apply --backup-verified --batch-size=100
 *   node server/scripts/migrateDataProtection.js --apply --backup-verified --resume
 *   node server/scripts/migrateDataProtection.js --verify-only
 *   node server/scripts/migrateDataProtection.js --rollback --backup-verified
 */

const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const {
  runDataProtectionMigration,
  rollbackDataProtectionMigration,
  verifyMigrationConsistency
} = require('../migrations/003_encrypt_and_integrity_migration');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

function parseArgs(argv) {
  const flags = {
    apply: argv.includes('--apply'),
    dryRun: !argv.includes('--apply') || argv.includes('--dry-run'),
    backupVerified: argv.includes('--backup-verified'),
    resume: argv.includes('--resume'),
    verifyOnly: argv.includes('--verify-only'),
    rollback: argv.includes('--rollback'),
    batchSize: 100
  };
  const batchArg = argv.find((a) => a.startsWith('--batch-size='));
  if (batchArg) {
    flags.batchSize = Math.max(1, Number.parseInt(batchArg.split('=')[1], 10) || 100);
  }
  return flags;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required to run migration.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  const db = mongoose.connection.db;

  try {
    if (args.verifyOnly) {
      const report = await verifyMigrationConsistency(db);
      console.log('=== Data Protection Consistency Verification Report ===');
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = report.passed ? 0 : 2;
      return;
    }

    if (args.rollback) {
      const rollbackReport = await rollbackDataProtectionMigration(db, {
        dryRun: args.dryRun && !args.apply,
        backupVerified: args.backupVerified
      });
      console.log('=== Data Protection Rollback Report ===');
      console.log(JSON.stringify(rollbackReport, null, 2));
      return;
    }

    const report = await runDataProtectionMigration(db, {
      dryRun: args.dryRun,
      backupVerified: args.backupVerified,
      batchSize: args.batchSize,
      resume: args.resume
    });

    console.log('=== Data Protection Migration Report (Redacted — Counts Only) ===');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Migration failed safely:', err.message);
  process.exit(1);
});
