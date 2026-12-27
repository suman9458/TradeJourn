const fs = require('fs');
const path = require('path');
const {
  encryptValue,
  decryptValue,
  isEncryptedValue
} = require('../utils/encryption');
const {
  computeUserIdHash,
  computeRawHandleHash,
  computeEmailHash,
  computePhoneHashes,
  computeMt5LoginHash,
  normalizeUserHandle,
  normalizeEmail
} = require('../utils/blindIndex');
const { isBcryptHash } = require('../utils/pinSecurity');
const {
  INTEGRITY_STATUS,
  signTradeMetadata,
  verifyTradeIntegrity
} = require('../utils/tradeIntegrity');

const DEFAULT_STATE_FILE = path.join(__dirname, '.migration-state-003.json');

function createEmptyReport(dryRun) {
  return {
    version: '003_encrypt_and_integrity_migration',
    dryRun: Boolean(dryRun),
    startedAt: new Date().toISOString(),
    completedAt: null,
    collections: {
      users: { scanned: 0, migrated: 0, alreadyEncrypted: 0, skipped: 0, verified: 0, errors: 0 },
      feedbacks: { scanned: 0, migrated: 0, alreadyEncrypted: 0, skipped: 0, verified: 0, errors: 0 },
      otptokens: { scanned: 0, migrated: 0, alreadyEncrypted: 0, skipped: 0, verified: 0, errors: 0 },
      mt5accounts: { scanned: 0, migrated: 0, alreadyEncrypted: 0, skipped: 0, verified: 0, errors: 0 },
      trades: { scanned: 0, baselineSigned: 0, alreadyVerified: 0, tamperedPreserved: 0, errors: 0 }
    },
    indexes: {
      created: [],
      droppedLegacy: [],
      warnings: []
    },
    consistency: null
  };
}

function loadState(stateFile) {
  if (!stateFile) return null;
  try {
    const raw = fs.readFileSync(stateFile, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveState(stateFile, state) {
  if (!stateFile) return;
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
}

function toNumberString(val) {
  if (val === null || val === undefined || val === '') return '0';
  return typeof val === 'number' ? String(val) : String(val).trim();
}

async function migrateUsersCollection(db, { dryRun, batchSize, startAfterId, report, onProgress }) {
  const col = db.collection('users');
  let cursorId = startAfterId || null;
  const stats = report.collections.users;

  while (true) {
    const query = cursorId ? { _id: { $gt: cursorId } } : {};
    const docs = await col.find(query).sort({ _id: 1 }).limit(batchSize).toArray();
    if (!docs.length) break;

    for (const doc of docs) {
      cursorId = doc._id;
      stats.scanned++;
      const recordId = String(doc._id);
      const updates = {};
      const verifyPairs = [];
      let allFieldsAlreadyEncrypted = true;

      try {
        const plainFields = [
          { field: 'name', norm: (v) => String(v).trim() },
          { field: 'userId', norm: (v) => normalizeUserHandle(v, { forceLeadingAt: true }) },
          { field: 'email', norm: (v) => normalizeEmail(v) },
          { field: 'phoneNumber', norm: (v) => String(v).trim() },
          { field: 'dob', norm: (v) => String(v).trim() }
        ];

        const resolvedPlain = {};
        for (const item of plainFields) {
          const val = doc[item.field];
          if (val === undefined || val === null || val === '') {
            resolvedPlain[item.field] = val || '';
            continue;
          }
          if (isEncryptedValue(val)) {
            resolvedPlain[item.field] = decryptValue(val, { domain: 'user', field: item.field, recordId });
          } else {
            allFieldsAlreadyEncrypted = false;
            const clean = item.norm(val);
            resolvedPlain[item.field] = clean;
            const enc = encryptValue(clean, { domain: 'user', field: item.field, recordId });
            updates[item.field] = enc;
            verifyPairs.push({ field: item.field, cipher: enc, expected: clean });
          }
        }

        // Sync blind indexes from decrypted/plain fields without storing searchable plaintext
        if (resolvedPlain.userId) {
          const uHash = computeUserIdHash(resolvedPlain.userId);
          const rHash = computeRawHandleHash(resolvedPlain.userId);
          if (uHash && doc.userIdHash !== uHash) updates.userIdHash = uHash;
          if (rHash && doc.userIdRawHash !== rHash) updates.userIdRawHash = rHash;
        }
        if (resolvedPlain.email) {
          const eHash = computeEmailHash(resolvedPlain.email);
          if (eHash && doc.emailHash !== eHash) updates.emailHash = eHash;
        }
        if (resolvedPlain.phoneNumber) {
          const { phoneHash, phoneLast10Hash } = computePhoneHashes(resolvedPlain.phoneNumber);
          if (phoneHash && doc.phoneHash !== phoneHash) updates.phoneHash = phoneHash;
          if (phoneLast10Hash && doc.phoneLast10Hash !== phoneLast10Hash) updates.phoneLast10Hash = phoneLast10Hash;
        }

        // Preserve existing securityPin bcrypt hash safely without double-hashing or wiping
        if (doc.securityPin && isBcryptHash(doc.securityPin)) {
          if (!doc.pinHashVersion) updates.pinHashVersion = 1;
          if (!doc.hasSecurityPin) updates.hasSecurityPin = true;
        }

        if (Object.keys(updates).length > 0) {
          if (!dryRun) {
            await col.updateOne({ _id: doc._id }, { $set: updates });
            const reloaded = await col.findOne({ _id: doc._id });
            for (const pair of verifyPairs) {
              const dec = decryptValue(reloaded[pair.field], {
                domain: 'user',
                field: pair.field,
                recordId,
                allowLegacyPlaintext: false
              });
              if (dec !== pair.expected) {
                throw new Error(`Decryption consistency check failed for user ${recordId}.${pair.field}`);
              }
            }
            stats.verified++;
          }
          stats.migrated++;
        } else if (allFieldsAlreadyEncrypted) {
          stats.alreadyEncrypted++;
        } else {
          stats.skipped++;
        }
      } catch {
        stats.errors++;
      }
    }

    if (onProgress) onProgress('users', cursorId);
  }
}

async function migrateSimpleEncryptedCollection(db, {
  collectionName,
  domain,
  fields,
  dryRun,
  batchSize,
  startAfterId,
  reportStats,
  onProgress
}) {
  const col = db.collection(collectionName);
  let cursorId = startAfterId || null;

  while (true) {
    const query = cursorId ? { _id: { $gt: cursorId } } : {};
    const docs = await col.find(query).sort({ _id: 1 }).limit(batchSize).toArray();
    if (!docs.length) break;

    for (const doc of docs) {
      cursorId = doc._id;
      reportStats.scanned++;
      const recordId = String(doc._id);
      const updates = {};
      const verifyPairs = [];
      let allEncrypted = true;

      try {
        for (const f of fields) {
          const val = doc[f];
          if (val === undefined || val === null || val === '') continue;
          if (isEncryptedValue(val)) {
            decryptValue(val, { domain, field: f, recordId, allowLegacyPlaintext: false });
          } else {
            allEncrypted = false;
            const plainStr = String(val).trim();
            const enc = encryptValue(plainStr, { domain, field: f, recordId });
            updates[f] = enc;
            verifyPairs.push({ field: f, expected: plainStr });
          }
        }

        if (Object.keys(updates).length > 0) {
          if (!dryRun) {
            await col.updateOne({ _id: doc._id }, { $set: updates });
            const reloaded = await col.findOne({ _id: doc._id });
            for (const pair of verifyPairs) {
              const dec = decryptValue(reloaded[pair.field], {
                domain,
                field: pair.field,
                recordId,
                allowLegacyPlaintext: false
              });
              if (dec !== pair.expected) {
                throw new Error(`Decryption consistency check failed for ${collectionName} ${recordId}.${pair.field}`);
              }
            }
            reportStats.verified++;
          }
          reportStats.migrated++;
        } else if (allEncrypted) {
          reportStats.alreadyEncrypted++;
        } else {
          reportStats.skipped++;
        }
      } catch {
        reportStats.errors++;
      }
    }

    if (onProgress) onProgress(collectionName, cursorId);
  }
}

async function migrateMt5AccountsCollection(db, { dryRun, batchSize, startAfterId, report, onProgress }) {
  const col = db.collection('mt5accounts');
  let cursorId = startAfterId || null;
  const stats = report.collections.mt5accounts;

  while (true) {
    const query = cursorId ? { _id: { $gt: cursorId } } : {};
    const docs = await col.find(query).sort({ _id: 1 }).limit(batchSize).toArray();
    if (!docs.length) break;

    for (const doc of docs) {
      cursorId = doc._id;
      stats.scanned++;
      const recordId = String(doc._id);
      const updates = {};
      const verifyPairs = [];
      let allEncrypted = true;

      try {
        let plainLogin = null;
        for (const f of ['login', 'balance', 'equity', 'apiKeyHash']) {
          const val = doc[f];
          if (val === undefined || val === null) continue;
          if (f === 'apiKeyHash' && val === '') continue;

          if (isEncryptedValue(val)) {
            const dec = decryptValue(val, { domain: 'mt5', field: f, recordId, allowLegacyPlaintext: false });
            if (f === 'login') plainLogin = Number(dec);
          } else {
            allEncrypted = false;
            const plainStr = f === 'apiKeyHash'
              ? String(val).trim()
              : (f === 'login' ? String(Math.trunc(Number(val))) : toNumberString(val));
            if (f === 'login') plainLogin = Number(plainStr);
            const enc = encryptValue(plainStr, {
              domain: 'mt5',
              field: f,
              recordId,
              encryptEmpty: f !== 'apiKeyHash'
            });
            updates[f] = enc;
            verifyPairs.push({ field: f, expected: plainStr });
          }
        }

        if (plainLogin !== null && !Number.isNaN(plainLogin)) {
          const lHash = computeMt5LoginHash(plainLogin);
          if (lHash && doc.loginHash !== lHash) updates.loginHash = lHash;
        }

        // Remove any lingering plaintext investor password
        if (doc.investorPassword) {
          updates.investorPassword = '';
        }

        if (Object.keys(updates).length > 0) {
          if (!dryRun) {
            await col.updateOne({ _id: doc._id }, { $set: updates });
            const reloaded = await col.findOne({ _id: doc._id });
            for (const pair of verifyPairs) {
              const dec = decryptValue(reloaded[pair.field], {
                domain: 'mt5',
                field: pair.field,
                recordId,
                allowLegacyPlaintext: false
              });
              if (dec !== pair.expected) {
                throw new Error(`MT5 decryption consistency mismatch on ${recordId}.${pair.field}`);
              }
            }
            stats.verified++;
          }
          stats.migrated++;
        } else if (allEncrypted) {
          stats.alreadyEncrypted++;
        } else {
          stats.skipped++;
        }
      } catch {
        stats.errors++;
      }
    }

    if (onProgress) onProgress('mt5accounts', cursorId);
  }
}

async function migrateTradesIntegrityBaseline(db, { dryRun, batchSize, startAfterId, report, onProgress }) {
  const col = db.collection('trades');
  let cursorId = startAfterId || null;
  const stats = report.collections.trades;

  while (true) {
    const query = cursorId ? { _id: { $gt: cursorId } } : {};
    const docs = await col.find(query).sort({ _id: 1 }).limit(batchSize).toArray();
    if (!docs.length) break;

    for (const doc of docs) {
      cursorId = doc._id;
      stats.scanned++;
      try {
        const verif = verifyTradeIntegrity(doc);
        if (verif.status === INTEGRITY_STATUS.VERIFIED) {
          stats.alreadyVerified++;
          continue;
        }
        if (verif.status === INTEGRITY_STATUS.TAMPERED || verif.status === INTEGRITY_STATUS.UNVERIFIED) {
          // Never auto-resign compromised evidence
          stats.tamperedPreserved++;
          continue;
        }

        // Legacy unsigned trade -> establish historical baseline signature without touching numeric values
        const signed = signTradeMetadata({ ...doc }, { now: new Date(), isBaseline: true });
        if (!dryRun) {
          await col.updateOne(
            { _id: doc._id },
            {
              $set: {
                createdAt: signed.createdAt,
                recordVersion: signed.recordVersion,
                integritySignature: signed.integritySignature,
                integrityVersion: signed.integrityVersion,
                integrityKeyVersion: signed.integrityKeyVersion,
                integrityUpdatedAt: signed.integrityUpdatedAt,
                integrityBaseline: true
              }
            }
          );
        }
        stats.baselineSigned++;
      } catch {
        stats.errors++;
      }
    }

    if (onProgress) onProgress('trades', cursorId);
  }
}

async function ensureSafeIndexes(db, { dryRun, report }) {
  const usersCol = db.collection('users');
  const mt5Col = db.collection('mt5accounts');

  const safeActions = [
    {
      col: usersCol,
      name: 'users.userIdHash_1',
      spec: { userIdHash: 1 },
      opts: { unique: true, partialFilterExpression: { userIdHash: { $type: 'string' } } }
    },
    { col: usersCol, name: 'users.emailHash_1', spec: { emailHash: 1 }, opts: {} },
    { col: usersCol, name: 'users.userIdRawHash_1', spec: { userIdRawHash: 1 }, opts: {} },
    { col: usersCol, name: 'users.phoneHash_1', spec: { phoneHash: 1 }, opts: {} },
    { col: usersCol, name: 'users.phoneLast10Hash_1', spec: { phoneLast10Hash: 1 }, opts: {} },
    {
      col: mt5Col,
      name: 'mt5accounts.userId_1_serverName_1_loginHash_1',
      spec: { userId: 1, serverName: 1, loginHash: 1 },
      opts: { unique: true, partialFilterExpression: { loginHash: { $type: 'string' } } }
    }
  ];

  for (const act of safeActions) {
    if (!dryRun) {
      await act.col.createIndex(act.spec, act.opts);
    }
    report.indexes.created.push(act.name);
  }

  // Safely drop conflicting legacy plaintext unique indexes once hashes exist
  if (!dryRun) {
    const userIndexes = await usersCol.indexes().catch(() => []);
    for (const idx of userIndexes) {
      if (idx.name === 'userId_1' || (idx.name === 'email_1' && idx.unique)) {
        await usersCol.dropIndex(idx.name).catch(() => {});
        report.indexes.droppedLegacy.push(`users.${idx.name}`);
      }
    }

    const mt5Indexes = await mt5Col.indexes().catch(() => []);
    for (const idx of mt5Indexes) {
      if (idx.name === 'userId_1_serverName_1_login_1') {
        await mt5Col.dropIndex(idx.name).catch(() => {});
        report.indexes.droppedLegacy.push(`mt5accounts.${idx.name}`);
      }
    }
  }
}

async function verifyMigrationConsistency(db) {
  const [users, mt5s, trades] = await Promise.all([
    db.collection('users').find({}).toArray(),
    db.collection('mt5accounts').find({}).toArray(),
    db.collection('trades').find({}).toArray()
  ]);

  let unencryptedUserFields = 0;
  let missingUserHashes = 0;
  for (const u of users) {
    const recordId = String(u._id);
    for (const f of ['name', 'userId', 'email', 'phoneNumber', 'dob']) {
      if (u[f] && !isEncryptedValue(u[f])) unencryptedUserFields++;
      if (u[f] && isEncryptedValue(u[f])) {
        decryptValue(u[f], { domain: 'user', field: f, recordId, allowLegacyPlaintext: false });
      }
    }
    if (!u.userIdHash) missingUserHashes++;
  }

  let unencryptedMt5Fields = 0;
  let missingMt5Hashes = 0;
  for (const a of mt5s) {
    const recordId = String(a._id);
    for (const f of ['login', 'balance', 'equity', 'apiKeyHash']) {
      if (a[f] !== undefined && a[f] !== null && !(f === 'apiKeyHash' && a[f] === '') && !isEncryptedValue(a[f])) {
        unencryptedMt5Fields++;
      }
      if (a[f] && isEncryptedValue(a[f])) {
        decryptValue(a[f], { domain: 'mt5', field: f, recordId, allowLegacyPlaintext: false });
      }
    }
    if (!a.loginHash) missingMt5Hashes++;
  }

  let signedTrades = 0;
  let baselineTrades = 0;
  let tamperedTrades = 0;
  for (const t of trades) {
    const v = verifyTradeIntegrity(t);
    if (v.status === INTEGRITY_STATUS.VERIFIED) {
      signedTrades++;
      if (t.integrityBaseline) baselineTrades++;
    } else if (v.status === INTEGRITY_STATUS.TAMPERED || v.status === INTEGRITY_STATUS.UNVERIFIED) {
      tamperedTrades++;
    }
  }

  return {
    totalUsers: users.length,
    unencryptedUserFields,
    missingUserHashes,
    totalMt5Accounts: mt5s.length,
    unencryptedMt5Fields,
    missingMt5Hashes,
    totalTrades: trades.length,
    signedTrades,
    baselineTrades,
    tamperedTrades,
    passed: unencryptedUserFields === 0 && unencryptedMt5Fields === 0 && missingUserHashes === 0 && missingMt5Hashes === 0
  };
}

/**
 * Main entrypoint for migration execution (dry-run by default; requires `backupVerified: true` to write).
 */
async function runDataProtectionMigration(db, options = {}) {
  const dryRun = options.dryRun !== false;
  const batchSize = Math.max(1, Math.min(1000, Number(options.batchSize || 100)));
  const resume = Boolean(options.resume);
  const stateFile = options.stateFile || (options.disableStateFile ? null : DEFAULT_STATE_FILE);
  const backupVerified = Boolean(options.backupVerified || process.env.MIGRATION_BACKUP_VERIFIED === 'true');

  if (!dryRun && !backupVerified) {
    throw new Error(
      'SAFETY GATE: Verified database backup is required before applying production/live migration. Pass --backup-verified after completing a MongoDB snapshot.'
    );
  }

  const report = createEmptyReport(dryRun);
  const priorState = resume && stateFile ? loadState(stateFile) : null;
  const cursors = { ...(priorState?.cursors || {}) };

  const recordProgress = (colName, lastId) => {
    cursors[colName] = lastId;
    if (stateFile) {
      saveState(stateFile, {
        version: '003',
        dryRun,
        updatedAt: new Date().toISOString(),
        cursors
      });
    }
  };

  await migrateUsersCollection(db, {
    dryRun,
    batchSize,
    startAfterId: resume ? cursors.users : null,
    report,
    onProgress: recordProgress
  });

  await migrateSimpleEncryptedCollection(db, {
    collectionName: 'feedbacks',
    domain: 'feedback',
    fields: ['userName', 'userHandle', 'userEmail'],
    dryRun,
    batchSize,
    startAfterId: resume ? cursors.feedbacks : null,
    reportStats: report.collections.feedbacks,
    onProgress: recordProgress
  });

  await migrateSimpleEncryptedCollection(db, {
    collectionName: 'otptokens',
    domain: 'otp',
    fields: ['identifier', 'destination'],
    dryRun,
    batchSize,
    startAfterId: resume ? cursors.otptokens : null,
    reportStats: report.collections.otptokens,
    onProgress: recordProgress
  });

  await migrateMt5AccountsCollection(db, {
    dryRun,
    batchSize,
    startAfterId: resume ? cursors.mt5accounts : null,
    report,
    onProgress: recordProgress
  });

  await migrateTradesIntegrityBaseline(db, {
    dryRun,
    batchSize,
    startAfterId: resume ? cursors.trades : null,
    report,
    onProgress: recordProgress
  });

  await ensureSafeIndexes(db, { dryRun, report });

  if (!dryRun && options.verifyConsistency !== false) {
    report.consistency = await verifyMigrationConsistency(db);
  }

  report.completedAt = new Date().toISOString();
  return report;
}

/**
 * Reverses field encryption cleanly in an emergency rollback (requires backupVerified: true).
 */
async function rollbackDataProtectionMigration(db, { backupVerified = false, dryRun = true } = {}) {
  if (!dryRun && !backupVerified) {
    throw new Error('SAFETY GATE: Pass --backup-verified before running rollback writes.');
  }

  const summary = {
    dryRun,
    usersRestored: 0,
    feedbacksRestored: 0,
    otptokensRestored: 0,
    mt5Restored: 0
  };

  for (const user of await db.collection('users').find({}).toArray()) {
    const upd = {};
    const recordId = String(user._id);
    for (const f of ['name', 'userId', 'email', 'phoneNumber', 'dob']) {
      if (isEncryptedValue(user[f])) {
        upd[f] = decryptValue(user[f], { domain: 'user', field: f, recordId });
      }
    }
    if (Object.keys(upd).length > 0) {
      if (!dryRun) await db.collection('users').updateOne({ _id: user._id }, { $set: upd });
      summary.usersRestored++;
    }
  }

  for (const fb of await db.collection('feedbacks').find({}).toArray()) {
    const upd = {};
    const recordId = String(fb._id);
    for (const f of ['userName', 'userHandle', 'userEmail']) {
      if (isEncryptedValue(fb[f])) {
        upd[f] = decryptValue(fb[f], { domain: 'feedback', field: f, recordId });
      }
    }
    if (Object.keys(upd).length > 0) {
      if (!dryRun) await db.collection('feedbacks').updateOne({ _id: fb._id }, { $set: upd });
      summary.feedbacksRestored++;
    }
  }

  for (const otp of await db.collection('otptokens').find({}).toArray()) {
    const upd = {};
    const recordId = String(otp._id);
    for (const f of ['identifier', 'destination']) {
      if (isEncryptedValue(otp[f])) {
        upd[f] = decryptValue(otp[f], { domain: 'otp', field: f, recordId });
      }
    }
    if (Object.keys(upd).length > 0) {
      if (!dryRun) await db.collection('otptokens').updateOne({ _id: otp._id }, { $set: upd });
      summary.otptokensRestored++;
    }
  }

  for (const acc of await db.collection('mt5accounts').find({}).toArray()) {
    const upd = {};
    const recordId = String(acc._id);
    for (const f of ['login', 'balance', 'equity', 'apiKeyHash']) {
      if (isEncryptedValue(acc[f])) {
        const plain = decryptValue(acc[f], { domain: 'mt5', field: f, recordId });
        upd[f] = f === 'apiKeyHash' ? plain : Number(plain);
      }
    }
    if (Object.keys(upd).length > 0) {
      if (!dryRun) await db.collection('mt5accounts').updateOne({ _id: acc._id }, { $set: upd });
      summary.mt5Restored++;
    }
  }

  return summary;
}

module.exports = {
  runDataProtectionMigration,
  rollbackDataProtectionMigration,
  verifyMigrationConsistency
};
