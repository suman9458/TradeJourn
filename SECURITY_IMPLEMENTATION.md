# TradeJourn Preventive Database Security & Integrity Implementation

> **Security Posture Statement:** These controls provide defense-in-depth assuming MongoDB database credentials or backups are exposed while backend compute infrastructure, application source code, and server-side environment secrets remain protected. No system achieves 100% security; see Sections 11 and 12 for residual risks and required external configuration.

---

## Status Summary (Implemented vs. Tested vs. Pending)

| Feature | Implementation Status | Automated Test Status | Production Rollout Status |
| :--- | :--- | :--- | :--- |
| User PII AES-256-GCM encryption (`name`, `userId`, `email`, `phoneNumber`, `dob`) | **Implemented** | **Tested** (isolated MongoMemoryServer) | **Pending** Render/prod env keys + manual migration |
| Blind indexes (HMAC-SHA256 via `BLIND_INDEX_KEY`) for search & auth | **Implemented** | **Tested** (register, login, OTP, OAuth, profile update, admin search) | **Pending** Render/prod env keys + manual index migration |
| Hardened 4-digit Security PIN (`PIN_PEPPER` + salted `bcrypt` cost 12, legacy upgrade, no `'1234'` fallback) | **Implemented** | **Tested** (leading zeros, v1 upgrade, no double-hash, lockout) | **Implemented** (`v1` legacy PINs upgrade on next verified PIN entry) |
| MT5 sensitive field encryption (`login`, decimal `balance`, decimal `equity`, `apiKeyHash`) + `loginHash` blind index | **Implemented** | **Tested** (Python HMAC auth, heartbeat, deal sync, decimal precision) | **Pending** Render/prod env keys + manual migration |
| Trade integrity HMAC-SHA256 signatures across `save`, `create`, `insertMany`, `updateOne`, `findOneAndUpdate`, `bulkWrite` | **Implemented** | **Tested** (tamper detection, update rejection, analytics/AI/CSV exclusion) | **Pending** Render/prod env keys + baseline signing via migration |
| Tamper-evident hash-chained `TradeAuditLog` | **Implemented** | **Tested** (all 6 events, chain tampering & deletion detection) | **Implemented** (active once `AUDIT_INTEGRITY_KEY` configured) |
| External audit checkpoint sink (`AUDIT_CHECKPOINT_FILE` / `AUDIT_CHECKPOINT_WEBHOOK_URL`) | **Implemented (Support Built)** | **Tested** (`AUDIT_CHECKPOINT_FILE` tail deletion & rollback detection) | **Pending External Configuration** (persistent external storage / webhook) |
| Resumable migration & rollback tooling (`003_encrypt_and_integrity_migration.js`) | **Implemented** | **Tested** (dry-run, batch=1 apply, verification, idempotency, rollback) | **Pending Manual Execution** (after Atlas snapshot backup) |
| Non-intrusive UI tamper alert & PDF exclusion warning | **Implemented** | **Tested** (`oxlint` + Vite client & SSR build) | Ready upon frontend deploy |

---

## 1. Modified Files

- `.env.example` — Added placeholder environment variable names for encryption, blind indexing, PIN peppering, trade integrity, and audit checkpointing.
- `server/.env.example` — Added detailed server environment variable placeholders and key-generation guidance.
- `server/package.json` — Included `tests/dataProtectionSecurity.test.js` in the `test` script.
- `server/models/User.js` — Replaced plaintext schema constraints (`lowercase`, `maxlength`, raw `unique` on ciphertext) with blind-index fields (`userIdHash` unique partial filter, `userIdRawHash`, `emailHash`, `phoneHash`, `phoneLast10Hash`), `pinHashVersion`, `toJSON` hash redaction, AES-256-GCM field hooks, and peppered PIN verification with transparent legacy `v1 -> v2` upgrade.
- `server/models/Feedback.js` — Applied AES-256-GCM encryption to `userName`, `userHandle`, and `userEmail` so PII is not duplicated in plaintext.
- `server/models/OtpToken.js` — Applied AES-256-GCM encryption to `identifier` and `destination`.
- `server/models/MT5Account.js` — Encrypted `login`, `balance`, `equity`, and `apiKeyHash` (`Schema.Types.Mixed` for encrypted string storage with numeric decimal hydration), added `loginHash` unique compound index `{ userId: 1, serverName: 1, loginHash: 1 }`, and added `toJSON` secret/hash stripping.
- `server/models/Trade.js` — Added `recordVersion`, `integritySignature`, `integrityVersion`, `integrityKeyVersion`, `integrityUpdatedAt`, `integrityBaseline`, plus verification/signing hooks across `init`, `find`, `findOne`, `save`, `insertMany`, `updateOne`, `updateMany`, `findOneAndUpdate`, and `bulkWrite`.
- `server/controllers/authController.js` — Migrated user queries to keyed blind indexes via shared lookup helpers, removed hardcoded demo PIN assumptions, enforced PIN attempt lockouts on OTP password resets, and stripped hash metadata from responses.
- `server/controllers/adminController.js` — Added decrypted admin user search (`?search=`), excluded compromised trades from admin deep analytics, and stripped MT5 `apiKeyHash`/`loginHash` fields.
- `server/controllers/tradeController.js` — Added `TradeAuditLog` recording (`Trade Created`, `Trade Updated`, `Trade Deleted`, `Trade Imported`, `Integrity Verification Failed`), `409` tamper guards on updates, `integritySummary` in ledger responses, `importTradesCSV`, `getTradeAuditLogs`, and `TAMPERED_EXCLUDED` CSV export quarantine + `X-TradeJourn-Integrity-Warning` header.
- `server/controllers/analyticsController.js` — Filtered KPIs, Breakdowns (`$facet`), Calendar stats, Early Exit analytics, and Equity Curve through `fetchEvaluatedTradesForUser` to exclude `TAMPERED`/`UNVERIFIED` trades and attach `integritySummary`.
- `server/controllers/reviewController.js` — Verified trades via `fetchEvaluatedTradesForUser` before calculating Daily/Weekly/Monthly/Yearly reviews and matrices.
- `server/controllers/aiController.js` — Excluded compromised trades from rule-based AI review calculations and exposed `integritySummary`.
- `server/controllers/mt5Controller.js` — Replaced raw `login: 0` queries with `loginHash` blind-index queries, removed plaintext `login` from `MT5AuditLog.details`, blocked updates on tampered journals, excluded tampered trades from pending journals, and recorded `TradeAuditLog` updates/deletions.
- `server/routes/tradeRoutes.js` — Mounted `POST /api/trades/import/csv` and `GET /api/trades/audit-logs`.
- `server/services/metaApiService.js` — Migrated MT5 account duplicate detection to `loginHash`.
- `server/services/mt5SyncService.js` — Scrubbed sensitive keys (`login`, `apiSecret`, `password`, `email`, `balance`, `equity`, etc.) from `MT5Deal.rawPayload` and recorded `MT5 Trade Synced` audit events.
- `server/services/otpService.js` — Removed plaintext `userName` from dev OTP console output.
- `server/services/tradeIdentifierService.js` — Stopped partial projections on re-sequencing queries so full integrity signatures are checked before updates and tampered trades are left untouched.
- `server/services/ai/aiCoachService.js` & `server/services/ai/journalTools.js` — Routed AI queries through verified trade helpers and single-trade signature checks to block tampered trades from AI reasoning.
- `server/utils/logger.js` — Expanded `SENSITIVE_KEY_PATTERN` to redact PII keys, blind indexes, PIN metadata, MT5 financial fields, and encryption environment variable names.
- `server/utils/seedData.js` — Switched lookups to blind indexes, scrubbed PII from console logs, and removed all hardcoded `'1234'` default PIN fallbacks.
- `client/src/components/AuthenticatedApp.jsx` — Displays a security alert banner when backend `integritySummary.hasSecurityWarning` is true.
- `client/src/components/TradesTableView.jsx` — Shows a concise inline `Tampered` / `Unverified` badge on flagged rows.
- `client/src/utils/exportPDF.js` — Excludes `TAMPERED`/`UNVERIFIED` trades from PDF summary metrics/rows and adds a PDF security warning banner when present.
- Existing test files wired with `server/tests/helpers/testSecurityEnv.js`: `demo1000AndCalculations.test.js`, `errorHandling.test.js`, `mt5.test.js`, `mt5Unrealized.test.js`, `phaseVerification.test.js`, `securityHardening.test.js`, `tradeIdentifier.test.js`.

---

## 2. Newly Created Files

- `server/utils/cryptoErrors.js` — Typed fail-closed errors (`SecurityConfigError`, `CryptoOperationError`, `IntegrityViolationError`).
- `server/utils/encryption.js` — Centralized versioned AES-256-GCM encryption/decryption with 12-byte random IVs, 16-byte GCM tags, context-bound AAD, double-encryption guard, and `<ENV>_V<N>` key rotation resolution.
- `server/utils/blindIndex.js` — Dedicated keyed HMAC-SHA256 blind indexes (`BLIND_INDEX_KEY`) for normalized handles, emails, phones (full digits + last 10 digits), and MT5 login numbers.
- `server/utils/pinSecurity.js` — Dedicated 4-digit PIN security using HMAC-SHA256 (`PIN_PEPPER`) + salted `bcrypt` (cost 12), leading-zero preservation, no-double-hash guard, and legacy hash upgrade detection.
- `server/utils/mongooseCryptoHooks.js` — Reusable Mongoose plugin covering `validate`, `save`, `insertMany`, `updateOne`, `updateMany`, `findOneAndUpdate`, `bulkWrite`, `find`, `findOne`, and `.lean()`.
- `server/utils/userLookup.js` — Shared blind-index user lookup helpers and response sanitizer (`stripSensitiveUserFields`).
- `server/utils/tradeIntegrity.js` — Deterministic canonical trade payload serialization and HMAC-SHA256 signing/verification (`VERIFIED`, `TAMPERED`, `UNVERIFIED`, `LEGACY_PENDING_VERIFICATION`).
- `server/models/TradeAuditLog.js` — Append-only hash-chained audit model enforcing update/replace rejection.
- `server/services/auditService.js` — Sequential per-user audit writer (`AUDIT_INTEGRITY_KEY`), failure reporter, chain verifier, and optional external checkpoint writer (`AUDIT_CHECKPOINT_FILE`, `AUDIT_CHECKPOINT_WEBHOOK_URL`).
- `server/services/verifiedTradeService.js` — Centralized trade evaluation and compromised-record exclusion helper used across analytics, reviews, exports, and AI services.
- `server/migrations/003_encrypt_and_integrity_migration.js` — Resumable batched migration, index creator, legacy baseline signer, verification suite, and rollback engine.
- `server/scripts/migrateDataProtection.js` — Manual CLI script with mandatory `--backup-verified` safety gate.
- `server/tests/helpers/testSecurityEnv.js` — Test-only synthetic cryptographic environment keys.
- `server/tests/dataProtectionSecurity.test.js` — Comprehensive isolated integration test suite.
- `SECURITY_IMPLEMENTATION.md` — This implementation & security operations report.

---

## 3. Security Improvements Implemented

- **Field-Level PII Encryption (`USER_ENCRYPTION_KEY`)**: All User PII (`name`, `userId`, `email`, `phoneNumber`, `dob`), `Feedback` contact copies, and `OtpToken` identifiers/destinations are encrypted at rest with AES-256-GCM before MongoDB writes. Ciphertext binds to `tradejourn:<domain>:<recordId>:<field>` AAD so records or fields cannot be swapped.
- **Blind Index Authentication & Search (`BLIND_INDEX_KEY`)**: Separate HMAC-SHA256 blind indexes allow exact handle/email/phone/MT5 login lookup without storing searchable plaintext.
- **Hardened 4-Digit Security PIN (`PIN_PEPPER`)**: Combined with an out-of-DB pepper and individual random `bcrypt` salts (cost 12). Leading zeros are preserved strictly as 4-character strings; legacy hashes verify safely without double-hashing and automatically upgrade to `pinHashVersion: 2` after a verified match. Hardcoded `'1234'` PIN fallbacks were removed. Login password hashing (`bcrypt` 12 rounds) was left untouched.
- **MT5 Sensitive Data Encryption (`MT5_ENCRYPTION_KEY`)**: Account login numbers, decimal balance/equity values, and reusable HMAC connector secrets (`apiKeyHash`) are encrypted at rest while keeping Python HMAC authentication and real-time balance/equity precision intact.
- **Trade Integrity Verification (`TRADE_INTEGRITY_KEY`)**: Every manual, CSV-imported, seeded, or MT5-synced trade receives an HMAC-SHA256 signature over deterministic canonical fields. Compromised trades trigger `Integrity Verification Failed` events, reject updates with `409 Conflict` / `IntegrityViolationError` (preserving forensic evidence), and are excluded from trusted KPIs, Breakdowns, Calendar, Early Exits, Equity Curve, Reviews, AI Coach, CSV Exports, and PDF Exports.
- **Tamper-Evident Audit Chain (`AUDIT_INTEGRITY_KEY`)**: Every `Trade Created`, `Trade Updated`, `Trade Deleted`, `MT5 Trade Synced`, `Trade Imported`, and `Integrity Verification Failed` event chains `previousAuditHash` -> `currentAuditSignature` sequentially per user, with optional external checkpointing.

---

## 4. Before and After Security Comparison

| Data Asset / Capability | Before Enhancement | After Preventive Enhancement |
| :--- | :--- | :--- |
| User Name, Handle, Email, Phone, DOB | Plaintext strings in `users`, `feedbacks`, `otptokens` | AES-256-GCM ciphertext (`enc:v1:...`) with per-record AAD; blind-index HMAC hashes for lookup |
| Security PIN (4-digit) | Unpeppered `bcrypt` (cost 10) + hardcoded `'1234'` seed fallbacks | Salted `bcrypt` (cost 12) + external `PIN_PEPPER`; no `'1234'` default; transparent legacy upgrade on match |
| MT5 Login, Balance, Equity, `apiKeyHash` | Plaintext numbers (`login`, `balance`, `equity`) + plaintext hex `apiKeyHash` in DB & audit logs | AES-256-GCM ciphertext at rest with exact decimal hydration + `loginHash` index; secrets redacted from logs/JSON |
| Audited / Synced Trade Records | Unauthenticated plain fields (undetectable direct DB edits) | Canonical HMAC-SHA256 signature (`integritySignature`) + `recordVersion` verified across reads & all Mongoose write APIs |
| Trade Change & Security History | No immutable per-trade cryptographic audit trail | Append-only per-user hash-chained `TradeAuditLog` + optional external checkpoint sink |
| Server Startup & Dev Seed | Printed emails/handles in logs; injected `'1234'` PIN | Redacted logs via `logger.js`; zero `'1234'` fallback; existing credentials untouched |

---

## 5. Additional Environment Variables Required

Configure these server-only environment variables (never expose via `VITE_*`, never commit real secrets to Git, never reuse `JWT_SECRET` or `MONGODB_URI`):

- `ENCRYPTION_KEY_VERSION=1`
- `USER_ENCRYPTION_KEY=<64-hex-char 256-bit key>`
- `MT5_ENCRYPTION_KEY=<64-hex-char 256-bit key>`
- `BLIND_INDEX_KEY=<64-hex-char independent HMAC secret>`
- `PIN_PEPPER=<64-hex-char independent server-side pepper>`
- `TRADE_INTEGRITY_KEY=<64-hex-char independent HMAC key>`
- `AUDIT_INTEGRITY_KEY=<64-hex-char independent HMAC key>`
- Optional key-rotation variables when bumping `ENCRYPTION_KEY_VERSION`: `USER_ENCRYPTION_KEY_V2`, `MT5_ENCRYPTION_KEY_V2`, `TRADE_INTEGRITY_KEY_V2`, `AUDIT_INTEGRITY_KEY_V2`.
- Optional external audit sink: `AUDIT_CHECKPOINT_FILE` or `AUDIT_CHECKPOINT_WEBHOOK_URL`.

---

## 6. Secure Encryption Key Generation Instructions

Generate six completely independent random 256-bit (32-byte) secrets locally using Node.js CSPRNG:

```bash
node -e "for (const k of ['USER_ENCRYPTION_KEY','MT5_ENCRYPTION_KEY','BLIND_INDEX_KEY','PIN_PEPPER','TRADE_INTEGRITY_KEY','AUDIT_INTEGRITY_KEY']) console.log(k + '=' + require('crypto').randomBytes(32).toString('hex'))"
```

Store the generated values in `server/.env` (local) and Render Environment Variables (production). Store an offline encrypted backup copy of the key set in your password manager / KMS — losing encryption keys makes encrypted fields unrecoverable.

---

## 7. Existing Data Migration Procedure

> **CRITICAL:** Do NOT run `--apply` until a verified MongoDB Atlas backup snapshot is complete and all 6 security environment variables are set.

1. **Create & Verify Backup**: Take an on-demand MongoDB Atlas snapshot (or `mongodump --archive=... --gzip`) and verify restore integrity.
2. **Ensure New Code & Keys Are Configured**: Populate `server/.env` (or maintenance environment) with the exact production keys that Render will run.
3. **Run Dry-Run First** (read-only audit, writes zero changes):
   ```bash
   node server/scripts/migrateDataProtection.js --dry-run --batch-size=100
   ```
4. **Apply Migration After Confirmed Backup**:
   ```bash
   node server/scripts/migrateDataProtection.js --apply --backup-verified --batch-size=100
   ```
   If interrupted, resume safely from saved cursor state:
   ```bash
   node server/scripts/migrateDataProtection.js --apply --backup-verified --resume --batch-size=100
   ```
5. **Run Standalone Consistency Verification**:
   ```bash
   node server/scripts/migrateDataProtection.js --verify-only
   ```
6. **Historical Trades Note**: Legacy trades created before this upgrade receive `integrityBaseline: true` alongside their signature (`VERIFY` baseline from current DB state). This prevents false tamper warnings going forward without falsely claiming independent pre-migration verification.

---

## 8. Render Deployment Configuration Steps

1. Open **Render Dashboard -> Your Backend Web Service (`TradeJourn`) -> Environment**.
2. Do **NOT** modify `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, or MT5 credentials.
3. Add each new secret variable cleanly:
   - `ENCRYPTION_KEY_VERSION=1`
   - `USER_ENCRYPTION_KEY`
   - `MT5_ENCRYPTION_KEY`
   - `BLIND_INDEX_KEY`
   - `PIN_PEPPER`
   - `TRADE_INTEGRITY_KEY`
   - `AUDIT_INTEGRITY_KEY`
4. Optional for external deletion/rollback detection on Render: mount a persistent Render Disk (e.g. `/var/data`) or configure an external append-only log sink webhook (`AUDIT_CHECKPOINT_FILE` or `AUDIT_CHECKPOINT_WEBHOOK_URL`).
5. Deploy updated backend code (Render restarts with keys active; legacy unmigrated records read safely via backwards-compatible lookup/plaintext fallbacks until Step 7 migration runs).
6. Run the migration script (Section 7) once keys are live, then verify `/api/trades`, `/api/auth/me`, and `/api/analytics/kpis`.
7. Never configure any encryption or HMAC key inside Vercel or `client/.env*` (`VITE_*` variables are publicly bundled).

---

## 9. Backup and Rollback Instructions

- **Recommended Rollback (Database Snapshot Restore)**:
  1. In MongoDB Atlas **Backup -> Snapshots**, restore the pre-migration snapshot to the cluster (or restore `mongodump` archive).
  2. Redeploy previous backend commit if needed.
- **Controlled Field-Level Decryption Rollback (without dropping new indexes)**:
  1. Ensure the exact same `USER_ENCRYPTION_KEY` and `MT5_ENCRYPTION_KEY` remain configured.
  2. Run:
     ```bash
     node server/scripts/migrateDataProtection.js --rollback --backup-verified
     ```
  3. This decrypts `users`, `feedbacks`, `otptokens`, and `mt5accounts` back to plaintext and returns a non-sensitive count summary.

---

## 10. Automated Test Results

All tests ran in isolated in-memory databases (`mongodb-memory-server`) and unit harnesses using synthetic test-only keys (`server/tests/helpers/testSecurityEnv.js`). Zero production data or credentials were touched.

- **`npm --prefix server test`** (`securityHardening.test.js`, `dataProtectionSecurity.test.js`, `knowledgeRetrieval.test.js`, `proTraderCurriculum.test.js`, `aiCoachAudited50.test.js`): **111/111 passed**, 37 suites, 0 failed, 0 skipped.
- **Core Backend, MT5 & Scale Suites** (`mt5.test.js`, `mt5Unrealized.test.js`, `errorHandling.test.js`, `tradeIdentifier.test.js`, `phaseVerification.test.js`, `demo1000AndCalculations.test.js`): **37/37 passed**, 16 suites, 0 failed, 0 skipped.
- **AI Coach, Analytics & SEO Suites** (`aiCoach.test.js`, `journalAnalytics.test.js`, `marketAnalysis.test.js`, `multiTurnConversation.test.js`, `seoRouting.test.js`): **90/90 passed**, 4 suites, 0 failed, 0 skipped.
- **Client Unit Suites** (`client/tests/errorHandling.test.js`, `reminderHelper.test.js`, `reviewMetrics.test.js`, `seoAndDemo.test.js`): **36/36 passed**, 0 failed, 0 skipped.
- **Client Linter** (`npm --prefix client run lint` / `oxlint`): **0 errors** across 61 files (warnings only, exit code 0).
- **Client Build** (`npm --prefix client run build`): **Passed** (Vite bundle + SSR bundle + 21 prerendered routes).

---

## 11. Remaining Security Limitations

1. **Key Compromise = Ciphertext Exposure Boundary**: Application-level AES-256-GCM and HMAC protect data ONLY if an attacker compromises MongoDB alone. If an attacker gains shell/environment access to the Render backend host or `.env` keys, encryption and HMAC keys would be exposed too.
2. **Ordinary Trade Fields Unencrypted by Design**: Ordinary trade metrics (`instrument`, `date`, `entryPrice`, `exitPrice`, `lotSize`, `pips`, `takeProfitUSD`, `notes`, etc.) remain unencrypted (per scope) and are integrity-protected via HMAC rather than confidentiality-encrypted.
3. **MongoDB-Only Audit Storage Without External Sink**: While `TradeAuditLog` detects single-record tampering and middle-sequence deletions internally via cryptographic chaining, an attacker with MongoDB write access can drop the entire `tradeauditlogs` collection or truncate tail entries unless `AUDIT_CHECKPOINT_FILE` (on separate persistent/write-once storage) or `AUDIT_CHECKPOINT_WEBHOOK_URL` (external append-only service) is actively configured and verified.
4. **In-Memory OTP Rate Limiter & Substring Admin Search**: Admin `?search=` substring queries decrypt authorized user profiles in backend memory; high user counts (100k+) will eventually benefit from tokenized n-gram blind indexes or encrypted search shards.
5. **Client Browser LocalStorage**: Client UI tokens and theme/reminder preferences stored in browser `localStorage`/`sessionStorage` remain subject to standard browser XSS defenses.

---

## 12. Features Requiring External Configuration

- **Production Cryptographic Secrets**: All 6 secret keys + `ENCRYPTION_KEY_VERSION=1` must be provisioned in Render and `server/.env`.
- **Atlas Snapshot Backup & Maintenance Window**: Must be created manually before executing `migrateDataProtection.js --apply --backup-verified`.
- **Independent Audit Deletion/Rollback Protection**: Requires setting `AUDIT_CHECKPOINT_FILE` (separate append-only storage/volume) or `AUDIT_CHECKPOINT_WEBHOOK_URL` (external tamper-evident log receiver).
- **Email/SMS OTP & Google OAuth Production Credentials**: Live `SMTP_*`, `TWILIO_*`, and `GOOGLE_CLIENT_ID` must remain configured in Render for real-world OTP/OAuth flows.
