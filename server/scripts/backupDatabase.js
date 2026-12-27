#!/usr/bin/env node
/**
 * Verified Pre-Migration MongoDB Backup Script (Extended JSON + Gzip)
 * Exports every collection and its indexes to server/data/backups/ (gitignored)
 * and immediately verifies decompression and document counts on disk.
 *
 * Usage:
 *   node server/scripts/backupDatabase.js
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function backupAllCollections() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required in server/.env.');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(__dirname, '..', 'data', 'backups', `backup-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });

  await mongoose.connect(uri);
  const { EJSON } = mongoose.mongo.BSON;
  const db = mongoose.connection.db;

  try {
    const collections = await db.listCollections().toArray();
    const manifest = {
      createdAt: new Date().toISOString(),
      database: db.databaseName,
      collections: [],
      verified: true
    };

    for (const colInfo of collections) {
      if (!colInfo.name || colInfo.name.startsWith('system.')) continue;
      const col = db.collection(colInfo.name);
      const [docs, indexes] = await Promise.all([
        col.find({}).toArray(),
        col.indexes().catch(() => [])
      ]);

      const payload = EJSON.stringify({ collection: colInfo.name, indexes, documents: docs }, { relaxed: false });
      const gzBuffer = zlib.gzipSync(Buffer.from(payload, 'utf8'));
      const fileName = `${colInfo.name}.ejson.gz`;
      const outFile = path.join(backupDir, fileName);
      fs.writeFileSync(outFile, gzBuffer);

      // Verify written archive by reading back and parsing Extended JSON
      const roundTrip = EJSON.parse(zlib.gunzipSync(fs.readFileSync(outFile)).toString('utf8'), { relaxed: false });
      const countMatched = Array.isArray(roundTrip.documents) && roundTrip.documents.length === docs.length;
      if (!countMatched) {
        manifest.verified = false;
      }

      manifest.collections.push({
        name: colInfo.name,
        documents: docs.length,
        indexes: indexes.length,
        bytes: gzBuffer.length,
        verified: countMatched
      });
    }

    fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    console.log('=== MongoDB Local Backup & Verification Report ===');
    console.log('Backup Directory:', backupDir);
    console.log(JSON.stringify(manifest, null, 2));

    if (!manifest.verified) {
      process.exitCode = 1;
    }
  } finally {
    await mongoose.disconnect();
  }
}

backupAllCollections().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exit(1);
});
