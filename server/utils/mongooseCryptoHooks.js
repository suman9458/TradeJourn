const mongoose = require('mongoose');
const {
  encryptValue,
  decryptValue,
  isEncryptedValue,
  hasEnvelopePrefix
} = require('./encryption');
const { CryptoOperationError } = require('./cryptoErrors');

const RAW_CIPHER_SYM = Symbol('tradejourn_raw_ciphertexts');

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date) && !(val instanceof mongoose.Types.ObjectId);
}

function normalizeScalarRecordId(val) {
  if (!val) return null;
  if (typeof val === 'string' && mongoose.Types.ObjectId.isValid(val)) return val;
  if (val instanceof mongoose.Types.ObjectId) return String(val);
  if (typeof val === 'object' && !Array.isArray(val) && val.$eq) {
    return normalizeScalarRecordId(val.$eq);
  }
  return null;
}

/**
 * Hydrates/decrypts all configured encrypted fields on a document or plain lean object.
 * Caches raw ciphertexts on Mongoose documents via `RAW_CIPHER_SYM` so unrelated `.save()`
 * calls preserve original ciphertexts without leaking plaintext or re-encrypting untouched fields.
 */
function decryptEntityFields(target, { domain, fields, allowLegacyPlaintext = true }) {
  if (!target || typeof target !== 'object') return target;

  const isDoc = typeof target.set === 'function' && typeof target.toObject === 'function';
  const recordId = target._id ? String(target._id) : null;
  const rawCache = isDoc ? (target[RAW_CIPHER_SYM] || {}) : {};

  let anyEncryptedFieldPresent = false;
  for (const cfg of fields) {
    const rawVal = target[cfg.field];
    if (rawVal === undefined || rawVal === null || rawVal === '') continue;
    anyEncryptedFieldPresent = true;
    if (typeof rawVal === 'string' && (isEncryptedValue(rawVal) || hasEnvelopePrefix(rawVal)) && !recordId) {
      throw new CryptoOperationError(
        `Cannot decrypt ${domain}.${cfg.field} without record _id for AAD verification.`,
        'MISSING_RECORD_ID'
      );
    }
  }

  if (!anyEncryptedFieldPresent) return target;

  for (const cfg of fields) {
    const val = target[cfg.field];
    if (val === undefined || val === null) continue;

    if (typeof val === 'string' && (isEncryptedValue(val) || hasEnvelopePrefix(val))) {
      rawCache[cfg.field] = val;
      const decryptedStr = decryptValue(val, {
        domain,
        field: cfg.field,
        recordId,
        allowLegacyPlaintext
      });

      const hydrated = cfg.type === 'number' && decryptedStr !== ''
        ? Number(decryptedStr)
        : decryptedStr;

      target[cfg.field] = hydrated;
      if (isDoc && typeof target.unmarkModified === 'function') {
        target.unmarkModified(cfg.field);
      }
    } else if (cfg.type === 'number' && typeof val === 'string' && val.trim() !== '') {
      const n = Number(val);
      if (Number.isFinite(n)) target[cfg.field] = n;
    }
  }

  if (isDoc) {
    target[RAW_CIPHER_SYM] = rawCache;
  }
  return target;
}

/**
 * Prepares a plain input value for storage, running custom plaintext validation/normalization
 * BEFORE AES-256-GCM encryption so constraints like `lowercase` or `maxlength` never see ciphertext.
 */
function preparePlaintextFieldValue(rawValue, cfg) {
  if (rawValue === null || rawValue === undefined) return { plaintext: rawValue, normalizedForHash: rawValue };

  if (typeof rawValue === 'string' && isEncryptedValue(rawValue)) {
    return { alreadyEncrypted: true, plaintext: rawValue, normalizedForHash: null };
  }

  let val = rawValue;
  if (cfg.type === 'number') {
    if (val === '') return { plaintext: null, normalizedForHash: null };
    const num = Number(val);
    if (!Number.isFinite(num)) {
      throw new Error(`${cfg.field} must be a finite number.`);
    }
    val = String(cfg.integerOnly ? Math.trunc(num) : num);
  } else {
    val = typeof val === 'string' ? val : String(val);
    if (typeof cfg.preNormalize === 'function') {
      val = cfg.preNormalize(val);
    }
    if (cfg.maxLength && val.length > cfg.maxLength) {
      throw new Error(`${cfg.label || cfg.field} cannot exceed ${cfg.maxLength} characters.`);
    }
  }

  return { plaintext: val, normalizedForHash: val, alreadyEncrypted: false };
}

/**
 * Encrypts configured fields and synchronizes blind indexes on a plain object or Mongoose document.
 */
function encryptDocumentInPlace(doc, config, { isLeanObj = false } = {}) {
  if (!doc || typeof doc !== 'object') return doc;
  const { domain, fields, syncHashes } = config;

  if (!doc._id) {
    doc._id = new mongoose.Types.ObjectId();
  }
  const recordId = String(doc._id);
  const rawCache = !isLeanObj && doc[RAW_CIPHER_SYM] ? doc[RAW_CIPHER_SYM] : {};
  const isMongooseDoc = !isLeanObj && typeof doc.isModified === 'function';
  const plaintextSnapshot = {};

  for (const cfg of fields) {
    const val = doc[cfg.field];
    if (val === undefined || val === null) {
      plaintextSnapshot[cfg.field] = val;
      continue;
    }

    // If Mongoose doc wasn't modified and we already captured its original DB ciphertext,
    // restore exact ciphertext without re-encrypting or corrupting plaintext cache.
    if (isMongooseDoc && !doc.isNew && !doc.isModified(cfg.field) && rawCache[cfg.field]) {
      plaintextSnapshot[cfg.field] = val;
      doc[cfg.field] = rawCache[cfg.field];
      doc.unmarkModified(cfg.field);
      continue;
    }

    const prep = preparePlaintextFieldValue(val, cfg);
    if (prep.alreadyEncrypted) {
      doc[cfg.field] = prep.plaintext;
      rawCache[cfg.field] = prep.plaintext;
      continue;
    }

    plaintextSnapshot[cfg.field] = cfg.type === 'number' && prep.plaintext !== '' && prep.plaintext !== null
      ? Number(prep.plaintext)
      : prep.plaintext;

    if (!cfg.encryptEmpty && (prep.plaintext === '' || prep.plaintext === null)) {
      doc[cfg.field] = prep.plaintext;
      continue;
    }

    const cipher = encryptValue(prep.plaintext, {
      domain,
      field: cfg.field,
      recordId,
      encryptEmpty: Boolean(cfg.encryptEmpty)
    });
    doc[cfg.field] = cipher;
    rawCache[cfg.field] = cipher;
  }

  if (typeof syncHashes === 'function') {
    const updates = syncHashes(plaintextSnapshot, doc, { isPartialUpdate: false });
    if (updates && typeof updates === 'object') {
      for (const [k, v] of Object.entries(updates)) {
        if (v !== undefined) {
          doc[k] = v;
        }
      }
    }
  }

  if (!isLeanObj) {
    doc[RAW_CIPHER_SYM] = rawCache;
  }
  return doc;
}

/**
 * Transforms an update payload (`$set`, `$setOnInsert`, or flat update fields) for `updateOne`,
 * `findOneAndUpdate`, and `bulkWrite`, ensuring encrypted fields bind to the resolved target `_id` AAD
 * and blind indexes remain synchronized.
 */
async function transformUpdateForRecord(update, recordId, config) {
  if (!update || typeof update !== 'object') return update;

  // Aggregation-pipeline updates cannot safely carry plaintext updates without rewrite
  if (Array.isArray(update)) {
    throw new CryptoOperationError(
      `Pipeline updates are not supported on encrypted ${config.domain} fields; pass plain update object.`,
      'UNSUPPORTED_PIPELINE_UPDATE'
    );
  }

  const nextUpdate = { ...update };
  const fieldNames = new Set(config.fields.map((f) => f.field));
  const fieldMap = new Map(config.fields.map((f) => [f.field, f]));

  const hasOperatorKeys = Object.keys(nextUpdate).some((k) => k.startsWith('$'));
  if (!hasOperatorKeys) {
    // Implicit $set update object
    const snapshot = {};
    for (const [k, v] of Object.entries(nextUpdate)) {
      if (!fieldNames.has(k) || v === undefined || v === null) continue;
      const cfg = fieldMap.get(k);
      const prep = preparePlaintextFieldValue(v, cfg);
      if (prep.alreadyEncrypted) continue;
      snapshot[k] = cfg.type === 'number' && prep.plaintext !== null && prep.plaintext !== ''
        ? Number(prep.plaintext)
        : prep.plaintext;
      if (!cfg.encryptEmpty && (prep.plaintext === '' || prep.plaintext === null)) {
        nextUpdate[k] = prep.plaintext;
      } else {
        nextUpdate[k] = encryptValue(prep.plaintext, {
          domain: config.domain,
          field: k,
          recordId: String(recordId),
          encryptEmpty: Boolean(cfg.encryptEmpty)
        });
      }
    }
    if (typeof config.syncHashes === 'function' && Object.keys(snapshot).length > 0) {
      const hashUpdates = config.syncHashes(snapshot, nextUpdate, { isPartialUpdate: true });
      if (hashUpdates) Object.assign(nextUpdate, hashUpdates);
    }
    return nextUpdate;
  }

  for (const opKey of ['$set', '$setOnInsert']) {
    if (!isPlainObject(nextUpdate[opKey])) continue;
    const section = { ...nextUpdate[opKey] };
    const snapshot = {};
    for (const [k, v] of Object.entries(section)) {
      if (!fieldNames.has(k) || v === undefined || v === null) continue;
      const cfg = fieldMap.get(k);
      const prep = preparePlaintextFieldValue(v, cfg);
      if (prep.alreadyEncrypted) continue;
      snapshot[k] = cfg.type === 'number' && prep.plaintext !== null && prep.plaintext !== ''
        ? Number(prep.plaintext)
        : prep.plaintext;
      if (!cfg.encryptEmpty && (prep.plaintext === '' || prep.plaintext === null)) {
        section[k] = prep.plaintext;
      } else {
        section[k] = encryptValue(prep.plaintext, {
          domain: config.domain,
          field: k,
          recordId: String(recordId),
          encryptEmpty: Boolean(cfg.encryptEmpty)
        });
      }
    }
    if (typeof config.syncHashes === 'function' && Object.keys(snapshot).length > 0) {
      const hashUpdates = config.syncHashes(snapshot, section, { isPartialUpdate: true });
      if (hashUpdates) Object.assign(section, hashUpdates);
    }
    nextUpdate[opKey] = section;
  }

  return nextUpdate;
}

function updateTouchesConfiguredFields(update, config) {
  if (!update || typeof update !== 'object') return false;
  if (Array.isArray(update)) return true;
  const fieldNames = new Set(config.fields.map((f) => f.field));
  const keysToCheck = [
    ...Object.keys(update),
    ...(isPlainObject(update.$set) ? Object.keys(update.$set) : []),
    ...(isPlainObject(update.$setOnInsert) ? Object.keys(update.$setOnInsert) : []),
    ...(isPlainObject(update.$unset) ? Object.keys(update.$unset) : [])
  ];
  return keysToCheck.some((k) => fieldNames.has(k));
}

function castObjectIdFilter(filter = {}, schema) {
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) return filter;
  const out = {};
  for (const [k, v] of Object.entries(filter)) {
    const pathType = schema?.path(k)?.instance;
    if ((k === '_id' || pathType === 'ObjectId') && typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)) {
      out[k] = new mongoose.Types.ObjectId(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function resolveTargetRecordId(model, filter, options = {}) {
  const fromFilter = normalizeScalarRecordId(filter?._id);
  if (fromFilter) return fromFilter;

  const castedFilter = castObjectIdFilter(filter || {}, model.schema);
  const existing = await model.collection.findOne(castedFilter, {
    projection: { _id: 1 },
    session: options?.session
  });
  if (existing?._id) return String(existing._id);

  if (options?.upsert) {
    return String(new mongoose.Types.ObjectId());
  }
  return null;
}

/**
 * Attaches complete read/write AES-256-GCM encryption + blind-index synchronization hooks
 * across `save`, `create`, `insertMany`, `updateOne`, `updateMany`, `findOneAndUpdate`,
 * `bulkWrite`, `find`, `findOne`, and `.lean()` queries.
 */
function applyEncryptedFieldsPlugin(schema, config) {
  const { domain, fields, extraPreSave, extraPreUpdate } = config;

  // Validate plaintext and generate deterministic _id before Mongoose schema save validation
  schema.pre('validate', function preValidateCrypto() {
    if (!this._id) {
      this._id = new mongoose.Types.ObjectId();
    }
    for (const cfg of fields) {
      const val = this[cfg.field];
      if (val === undefined || val === null) continue;
      if (typeof val === 'string' && isEncryptedValue(val)) continue;
      // Validate/normalize without mutating raw cache yet
      const prep = preparePlaintextFieldValue(val, cfg);
      if (!prep.alreadyEncrypted && cfg.type !== 'number' && typeof cfg.preNormalize === 'function') {
        this[cfg.field] = prep.plaintext;
      }
    }
  });

  schema.pre('save', async function preSaveCrypto() {
    if (typeof extraPreSave === 'function') {
      await extraPreSave(this);
    }
    encryptDocumentInPlace(this, config, { isLeanObj: false });
  });

  schema.post('save', function postSaveCrypto(doc) {
    if (doc) {
      decryptEntityFields(doc, { domain, fields, allowLegacyPlaintext: true });
    }
  });

  schema.pre('insertMany', function preInsertManyCrypto(next, docs) {
    Promise.resolve()
      .then(async () => {
        if (!Array.isArray(docs)) return;
        for (const d of docs) {
          if (!d || typeof d !== 'object') continue;
          if (!d._id) d._id = new mongoose.Types.ObjectId();
          if (typeof extraPreSave === 'function') {
            await extraPreSave(d);
          }
          encryptDocumentInPlace(d, config, { isLeanObj: !(typeof d.isModified === 'function') });
        }
      })
      .then(() => next(), next);
  });

  schema.post('insertMany', function postInsertManyCrypto(docs) {
    if (Array.isArray(docs)) {
      for (const d of docs) {
        decryptEntityFields(d, { domain, fields, allowLegacyPlaintext: true });
      }
    }
  });

  async function handleQueryUpdate(queryCtx) {
    let update = queryCtx.getUpdate();
    if (!update) return;

    if (typeof extraPreUpdate === 'function') {
      update = await extraPreUpdate(update, queryCtx);
      queryCtx.setUpdate(update);
    }

    if (!updateTouchesConfiguredFields(update, config)) {
      return;
    }

    const filter = queryCtx.getFilter() || {};
    const options = queryCtx.getOptions ? queryCtx.getOptions() : {};
    const recordId = await resolveTargetRecordId(queryCtx.model, filter, options);

    if (!recordId) {
      // No matching doc exists and not an upsert -> nothing to modify
      return;
    }

    const transformed = await transformUpdateForRecord(update, recordId, config);
    if (options?.upsert && !filter._id) {
      transformed.$setOnInsert = { ...(transformed.$setOnInsert || {}), _id: new mongoose.Types.ObjectId(recordId) };
    }
    queryCtx.setUpdate(transformed);
  }

  schema.pre('findOneAndUpdate', async function preFindOneAndUpdateCrypto() {
    await handleQueryUpdate(this);
  });

  schema.pre('updateOne', async function preUpdateOneCrypto() {
    await handleQueryUpdate(this);
  });

  schema.pre('updateMany', async function preUpdateManyCrypto() {
    let update = this.getUpdate();
    if (typeof extraPreUpdate === 'function') {
      update = await extraPreUpdate(update, this);
      this.setUpdate(update);
    }
    if (!updateTouchesConfiguredFields(update, config)) {
      return;
    }

    // Because each record binds AAD to its own `_id`, multi-doc updates touching encrypted
    // fields fan out safely per matching document `_id` and skip the unsafe shared update.
    const filter = this.getFilter() || {};
    const options = this.getOptions ? this.getOptions() : {};
    const matches = await this.model.collection.find(filter, {
      projection: { _id: 1 },
      session: options?.session
    }).toArray();

    for (const match of matches) {
      const perDocUpdate = await transformUpdateForRecord(update, String(match._id), config);
      await this.model.collection.updateOne(
        { _id: match._id },
        perDocUpdate,
        { session: options?.session }
      );
    }

    // Signal Mongoose updateMany to skip its underlying batch op by returning early with no-op filter?
    // Even safer: setImpossibleFilter so original updateMany updates 0 extra rows without re-applying plaintext.
    this.setQuery({ _id: { $in: [] } });
  });

  schema.pre('bulkWrite', function preBulkWriteCrypto(next, ops, options) {
    const model = this;
    Promise.resolve()
      .then(async () => {
        if (!Array.isArray(ops)) return;
        for (let i = 0; i < ops.length; i++) {
          const op = ops[i];
          if (!op || typeof op !== 'object') continue;

          if (op.insertOne && op.insertOne.document) {
            const cloneDoc = { ...op.insertOne.document };
            if (!cloneDoc._id) cloneDoc._id = new mongoose.Types.ObjectId();
            if (typeof extraPreSave === 'function') {
              await extraPreSave(cloneDoc);
            }
            encryptDocumentInPlace(cloneDoc, config, { isLeanObj: true });
            ops[i] = { insertOne: { document: cloneDoc } };
          } else if (op.replaceOne && op.replaceOne.replacement) {
            const rep = { ...op.replaceOne.replacement };
            const recordId = await resolveTargetRecordId(model, op.replaceOne.filter || {}, {
              upsert: Boolean(op.replaceOne.upsert),
              session: options?.session
            });
            if (recordId) {
              if (!rep._id) rep._id = new mongoose.Types.ObjectId(recordId);
              if (typeof extraPreSave === 'function') {
                await extraPreSave(rep);
              }
              encryptDocumentInPlace(rep, config, { isLeanObj: true });
              ops[i] = { replaceOne: { ...op.replaceOne, replacement: rep } };
            }
          } else if (op.updateOne && op.updateOne.update) {
            let upd = op.updateOne.update;
            if (typeof extraPreUpdate === 'function') {
              upd = await extraPreUpdate(upd, { model, options });
            }
            if (updateTouchesConfiguredFields(upd, config)) {
              const recordId = await resolveTargetRecordId(model, op.updateOne.filter || {}, {
                upsert: Boolean(op.updateOne.upsert),
                session: options?.session
              });
              if (recordId) {
                upd = await transformUpdateForRecord(upd, recordId, config);
                if (op.updateOne.upsert && !op.updateOne.filter?._id) {
                  upd.$setOnInsert = { ...(upd.$setOnInsert || {}), _id: new mongoose.Types.ObjectId(recordId) };
                }
              }
            }
            ops[i] = { updateOne: { ...op.updateOne, update: upd } };
          } else if (op.updateMany && op.updateMany.update) {
            let upd = op.updateMany.update;
            if (typeof extraPreUpdate === 'function') {
              upd = await extraPreUpdate(upd, { model, options });
            }
            if (updateTouchesConfiguredFields(upd, config)) {
              const matches = await model.collection.find(op.updateMany.filter || {}, {
                projection: { _id: 1 },
                session: options?.session
              }).toArray();
              const expandedOps = [];
              for (const m of matches) {
                const perDocUpd = await transformUpdateForRecord(upd, String(m._id), config);
                expandedOps.push({
                  updateOne: { filter: { _id: m._id }, update: perDocUpd }
                });
              }
              ops.splice(i, 1, ...expandedOps);
              i += Math.max(0, expandedOps.length - 1);
            } else {
              ops[i] = { updateMany: { ...op.updateMany, update: upd } };
            }
          }
        }
      })
      .then(() => next(), next);
  });

  schema.post('find', function postFindCrypto(docs) {
    if (Array.isArray(docs)) {
      for (const d of docs) {
        decryptEntityFields(d, { domain, fields, allowLegacyPlaintext: true });
      }
    }
  });

  schema.post('findOne', function postFindOneCrypto(doc) {
    if (doc) {
      decryptEntityFields(doc, { domain, fields, allowLegacyPlaintext: true });
    }
  });

  schema.post('findOneAndUpdate', function postFindOneAndUpdateCrypto(doc) {
    if (doc) {
      decryptEntityFields(doc, { domain, fields, allowLegacyPlaintext: true });
    }
  });
}

module.exports = {
  RAW_CIPHER_SYM,
  decryptEntityFields,
  encryptDocumentInPlace,
  applyEncryptedFieldsPlugin
};
