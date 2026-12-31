const crypto = require('crypto');
const mongoose = require('mongoose');
const MT5Account = require('../models/MT5Account');
const MT5Deal = require('../models/MT5Deal');
const MT5Position = require('../models/MT5Position');
const MT5AuditLog = require('../models/MT5AuditLog');
const Trade = require('../models/Trade');
const { processDealsBatch } = require('../services/mt5SyncService');
const { resequenceMinuteBuckets } = require('../services/tradeIdentifierService');
const {
  buildBaseTradeIdentifier,
  isCanonicalTradeIdentifier,
  normalizeTimeHHmm,
  normalizeSetupRating
} = require('../utils/tradeClassification');
const { AppError, errorHandler } = require('../middleware/errorHandler');
const { isDemoAccount } = require('../middleware/auth');
const { computeMt5LoginHash } = require('../utils/blindIndex');
const { fetchEvaluatedTradesForUser } = require('../services/verifiedTradeService');
const { recordTradeAuditEvent, reportTradeIntegrityFailure } = require('../services/auditService');
const {
  connectCloudAccount,
  syncCloudAccount,
  getCloudOpenPositions
} = require('../services/metaApiService');

const forwardMt5Error = (err, req, res, next) => (
  typeof next === 'function' ? next(err) : errorHandler(err, req, res, () => {})
);

const assertValidObjectId = (id, label = 'Resource') => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${label} ID format.`, 400, 'INVALID_ID');
  }
};

const sanitizeMt5Account = (acc) => {
  if (!acc) return acc;
  const obj = typeof acc.toObject === 'function' ? acc.toObject() : { ...acc };
  delete obj.apiKeyHash;
  delete obj.investorPassword;
  delete obj.loginHash;
  delete obj.demoSessionKey;
  return obj;
};

const resolveMt5DemoScope = (req) => {
  if (!isDemoAccount(req?.user)) {
    return { isDemoUser: false, demoSessionKey: null, scopeFilter: {} };
  }
  const rawToken = typeof req.authToken === 'string' && req.authToken.trim()
    ? req.authToken.trim()
    : '';
  const sessionBasis = req.tokenSessionId
    || rawToken
    || String(req.user?._id || 'demo');
  const demoSessionKey = crypto
    .createHash('sha256')
    .update(`mt5_demo_scope:${sessionBasis}`)
    .digest('hex');

  return {
    isDemoUser: true,
    demoSessionKey,
    scopeFilter: { demoSessionKey }
  };
};

/**
 * In-memory store for currently active open positions snapshot per account
 * (Allows sub-second rendering without database write fatigue on every tick)
 */
const activeOpenPositionsCache = new Map();

// ----------------------------------------------------------------------------
// 1. CLOUD MT5 DIRECT WEB LOGIN
// ----------------------------------------------------------------------------

/**
 * Direct Cloud Web Login (No download, no VPS, no EA needed)
 * POST /api/mt5/cloud/connect
 */
exports.connectDirectCloudAccount = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { isDemoUser, demoSessionKey } = resolveMt5DemoScope(req);
    const { serverName, login, password, accountName, tradeMode, initialBalance, currency, leverage } = req.body;

    if (!serverName || !login || !password) {
      return res.status(400).json({
        success: false,
        message: 'Broker Server, Login number, and Investor Password are required.'
      });
    }

    const result = await connectCloudAccount(userId, {
      serverName,
      login,
      password,
      accountName,
      tradeMode,
      initialBalance,
      currency,
      leverage,
      demoSessionKey,
      isDemoUser
    });

    if (Array.isArray(result.positions)) {
      activeOpenPositionsCache.set(result.account._id.toString(), {
        updatedAt: new Date(),
        positions: result.positions
      });
    }

    await MT5AuditLog.create({
      userId,
      accountId: result.account._id,
      event: 'cloud_account_connected',
      details: {
        serverName: result.account.serverName,
        method: 'cloud'
      },
      ipAddress: req.ip
    });

    const sanitizedAccount = sanitizeMt5Account(result.account);
    sanitizedAccount.hasLiveBrokerData = true;
    res.status(200).json({
      success: true,
      account: sanitizedAccount,
      hasLiveBrokerData: true,
      message: result.message
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};




// ----------------------------------------------------------------------------
// 2. CONNECTOR INGESTION & TELEMETRY (HMAC AUTHENTICATED)
// ----------------------------------------------------------------------------

/**
 * Connector Heartbeat (Every 5-10s)
 * POST /api/mt5/telemetry/heartbeat
 */
exports.receiveHeartbeat = async (req, res, next) => {
  try {
    const account = req.mt5Account;
    const { balance, equity, margin, freeMargin, marginLevel, floatingProfit, serverName, login, currency, leverage } = req.body;

    account.balance = Number(balance) || account.balance;
    account.equity = Number(equity) || account.equity;
    account.margin = Number(margin) || account.margin;
    account.freeMargin = Number(freeMargin) || account.freeMargin;
    account.marginLevel = Number(marginLevel) || account.marginLevel;
    account.floatingProfit = Number(floatingProfit) || account.floatingProfit;
    if (serverName && (account.login === 0 || !account.serverName)) account.serverName = serverName;
    if (login && (account.login === 0 || !account.login)) account.login = Number(login);
    if (currency) account.currency = currency;
    if (leverage) account.leverage = Number(leverage);
    account.status = 'connected';
    account.lastHeartbeat = new Date();
    await account.save();

    res.status(200).json({ success: true, status: 'ok', serverTimeUTC: new Date().toISOString() });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Connector Open Positions Snapshot
 * POST /api/mt5/sync/positions
 */
exports.receiveOpenPositions = async (req, res, next) => {
  try {
    const account = req.mt5Account;
    const { positions } = req.body;

    const positionsList = Array.isArray(positions) ? positions : [];
    activeOpenPositionsCache.set(account._id.toString(), {
      updatedAt: new Date(),
      positions: positionsList
    });

    res.status(200).json({
      success: true,
      receivedCount: positionsList.length,
      serverTimeUTC: new Date().toISOString()
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Connector Deals Batch Ingestion
 * POST /api/mt5/sync/deals
 */
exports.receiveDeals = async (req, res, next) => {
  try {
    const account = req.mt5Account;
    const { deals } = req.body;

    if (!Array.isArray(deals) || deals.length === 0) {
      return res.status(200).json({ success: true, processedCount: 0 });
    }

    const result = await processDealsBatch(account, req.user._id, deals);

    await MT5AuditLog.create({
      userId: req.user._id,
      accountId: account._id,
      event: 'sync_deals',
      details: {
        receivedCount: deals.length,
        insertedCount: result.insertedCount,
        positionsUpdated: result.positionsUpdated,
        closedPositionsCount: result.closedPositions.length
      },
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      insertedCount: result.insertedCount,
      positionsUpdated: result.positionsUpdated,
      closedPositionsCount: result.closedPositions.length
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Periodic History Reconciliation
 * POST /api/mt5/sync/reconciliation
 */
exports.reconcileHistory = async (req, res, next) => {
  try {
    const account = req.mt5Account;
    const { dealTickets } = req.body;

    if (!Array.isArray(dealTickets)) {
      return res.status(400).json({ success: false, message: 'dealTickets array is required' });
    }

    // Find which deal tickets are already in the database
    const existingDeals = await MT5Deal.find({
      accountId: account._id,
      dealTicket: { $in: dealTickets }
    }).select('dealTicket');

    const existingSet = new Set(existingDeals.map(d => d.dealTicket));
    const missingTickets = dealTickets.filter(ticket => !existingSet.has(ticket));

    res.status(200).json({
      success: true,
      totalChecked: dealTickets.length,
      matchedCount: existingSet.size,
      missingCount: missingTickets.length,
      missingTickets
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

// ----------------------------------------------------------------------------
// 3. TRADER WEB CLIENT ENDPOINTS (USER JWT AUTHENTICATED)
// ----------------------------------------------------------------------------

/**
 * Get all linked MT5 accounts for trader
 * GET /api/mt5/accounts
 */
exports.getAccounts = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { scopeFilter } = resolveMt5DemoScope(req);
    // Exclude pre-provisioned VPS bridge placeholders until the connector sends its first heartbeat
    const zeroLoginHash = computeMt5LoginHash(0);
    const accounts = await MT5Account.find({
      userId,
      isActive: true,
      ...scopeFilter,
      $nor: [
        {
          connectionMethod: 'vps',
          serverName: 'MT5 Terminal (Local)',
          loginHash: zeroLoginHash,
          lastHeartbeat: null,
          status: 'standby'
        },
        {
          connectionMethod: 'vps',
          serverName: 'MT5 Terminal (Local)',
          login: 0,
          lastHeartbeat: null,
          status: 'standby'
        }
      ]
    }).sort({ createdAt: -1 });

    // Check heartbeat stale status
    const timeoutSec = Number(process.env.MT5_HEARTBEAT_TIMEOUT_SEC) || 30;
    const now = Date.now();

    const accountsWithLiveStatus = await Promise.all(accounts.map(async acc => {
      // Sync cloud account state if direct cloud connection
      let cloudSyncResult = null;
      if (acc.connectionMethod === 'cloud') {
        cloudSyncResult = await syncCloudAccount(acc, activeOpenPositionsCache);
      }

      const accObj = acc.toObject();
      if (acc.connectionMethod === 'cloud') {
        const hasLive = Boolean(cloudSyncResult?.hasLiveBrokerData && acc.status === 'connected');
        accObj.hasLiveBrokerData = hasLive;
        if (!hasLive) {
          accObj.status = 'error';
          accObj.syncError = cloudSyncResult?.error || acc.syncError || 'Live Cloud MT5 data unavailable.';
          accObj.balance = null;
          accObj.equity = null;
          accObj.floatingProfit = null;
          accObj.margin = null;
          accObj.freeMargin = null;
          accObj.marginLevel = null;
          accObj.openPositionsCount = 0;
          accObj.liveFloatingProfit = 0;
          accObj.secondsSinceHeartbeat = null;
          return sanitizeMt5Account(accObj);
        }
      } else {
        accObj.hasLiveBrokerData = Boolean(acc.lastHeartbeat);
      }

      if (acc.lastHeartbeat) {
        const diffSec = (now - new Date(acc.lastHeartbeat).getTime()) / 1000;
        if (diffSec > timeoutSec) {
          accObj.status = diffSec > (timeoutSec * 3) ? 'disconnected' : 'stale';
        }
        accObj.secondsSinceHeartbeat = Math.round(diffSec);
      } else {
        accObj.status = accObj.status || 'standby';
        accObj.secondsSinceHeartbeat = null;
      }

      if (accObj.status === 'connected') {
        const cached = activeOpenPositionsCache.get(acc._id.toString());
        let livePositions = cached && Array.isArray(cached.positions) ? cached.positions : null;
        if ((!livePositions || livePositions.length === 0) && acc.connectionMethod === 'cloud') {
          try {
            const cloudPos = getCloudOpenPositions(acc, activeOpenPositionsCache);
            if (Array.isArray(cloudPos) && cloudPos.length > 0) {
              livePositions = cloudPos;
            }
          } catch (e) {}
        }

        if (Array.isArray(livePositions)) {
          accObj.openPositionsCount = livePositions.length;
          if (livePositions.length > 0) {
            const posProfitSum = livePositions.reduce((s, p) => s + (Number(p?.profit) || 0), 0);
            accObj.liveFloatingProfit = Math.abs(posProfitSum) > 0
              ? Number(posProfitSum.toFixed(2))
              : Number(accObj.floatingProfit || 0);
          } else if (cached?.updatedAt && acc.lastHeartbeat && new Date(cached.updatedAt) >= new Date(acc.lastHeartbeat)) {
            accObj.liveFloatingProfit = 0;
          } else {
            accObj.liveFloatingProfit = Number(accObj.floatingProfit || 0);
          }
        } else {
          accObj.openPositionsCount = 0;
          accObj.liveFloatingProfit = Number(accObj.floatingProfit || 0);
        }
      } else {
        accObj.openPositionsCount = 0;
        accObj.liveFloatingProfit = 0;
      }

      return sanitizeMt5Account(accObj);
    }));

    res.status(200).json({ success: true, accounts: accountsWithLiveStatus });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Get open positions snapshot for an account
 * GET /api/mt5/accounts/:id/positions
 */
exports.getOpenPositions = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { scopeFilter } = resolveMt5DemoScope(req);
    assertValidObjectId(req.params.id, 'MT5 account');
    const account = await MT5Account.findOne({ _id: req.params.id, userId, ...scopeFilter });
    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }

    const cached = activeOpenPositionsCache.get(account._id.toString());
    let positions = cached ? cached.positions : [];
    let updatedAt = cached ? cached.updatedAt : null;

    if (account.connectionMethod === 'cloud') {
      const cloudSync = await syncCloudAccount(account, activeOpenPositionsCache);
      if (!cloudSync?.hasLiveBrokerData) {
        return res.status(200).json({
          success: true,
          hasLiveBrokerData: false,
          syncError: cloudSync?.error || 'Live Cloud MT5 data unavailable.',
          account: {
            serverName: account.serverName,
            login: account.login,
            balance: null,
            equity: null,
            floatingProfit: null,
            margin: null,
            freeMargin: null,
            status: 'error',
            syncError: cloudSync?.error || 'Live Cloud MT5 data unavailable.'
          },
          updatedAt: null,
          positions: []
        });
      }
      positions = cloudSync.positions || getCloudOpenPositions(account, activeOpenPositionsCache);
      updatedAt = new Date();
    }

    res.status(200).json({
      success: true,
      hasLiveBrokerData: true,
      account: {
        serverName: account.serverName,
        login: account.login,
        balance: account.balance,
        equity: account.equity,
        floatingProfit: account.floatingProfit,
        margin: account.margin,
        freeMargin: account.freeMargin,
        status: account.status
      },
      updatedAt,
      positions
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Get pending trade journals (closed positions awaiting user review)
 * GET /api/mt5/pending-journals
 */
exports.getPendingJournals = async (req, res, next) => {
  try {
    const userId = req.user._id;

    const evaluated = await fetchEvaluatedTradesForUser(userId, {
      userId,
      isFromMT5: true,
      journalStatus: { $in: ['pending', 'draft'] }
    }, {
      sort: { date: -1, time: -1 },
      source: 'mt5_pending_journals'
    });

    res.status(200).json({
      success: true,
      count: evaluated.trustedTrades.length,
      trades: evaluated.trustedTrades,
      integritySummary: evaluated.integritySummary
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Complete or save draft of an MT5 journal entry
 * POST /api/mt5/positions/:id/journal
 */
exports.updateJournal = async (req, res, next) => {
  try {
    const userId = req.user._id;
    assertValidObjectId(req.params.id, 'trade');
    const trade = await Trade.findOne({ _id: req.params.id, userId });
    if (!trade) {
      return res.status(404).json({ success: false, message: 'Trade record not found' });
    }
    if (trade.integrityStatus === 'TAMPERED' || trade.integrityStatus === 'UNVERIFIED') {
      await reportTradeIntegrityFailure({
        trade,
        userId,
        reason: 'mt5_journal_update_blocked_tampered',
        actor: { actorId: String(userId), actorType: 'user', role: req.user?.role || '' },
        source: 'mt5_update_journal',
        forceLog: true
      }).catch(() => {});
      return res.status(409).json({
        success: false,
        code: 'TRADE_TAMPERED',
        message: 'This trade failed cryptographic integrity verification and cannot be modified.'
      });
    }
    const prevSignature = trade.integritySignature || '';

    const {
      instrument,
      date,
      time,
      setupRating,
      session,
      entryType,
      confirmation,
      emotion,
      reasonEarlyExit,
      marketCondition,
      mistakes,
      notes,
      screenshotUrl,
      images,
      journalStatus
    } = req.body;

    const prevBucket = {
      instrument: trade.instrument,
      date: trade.date,
      time: trade.time
    };
    const nextInstrument = instrument !== undefined && String(instrument).trim()
      ? String(instrument).trim().toUpperCase()
      : trade.instrument;
    const nextDate = date !== undefined && String(date).trim() ? String(date).trim() : trade.date;
    const nextTime = time !== undefined && String(time).trim()
      ? normalizeTimeHHmm(String(time).trim())
      : normalizeTimeHHmm(trade.time || '00:00');

    trade.instrument = nextInstrument;
    trade.date = nextDate;
    trade.time = nextTime;

    const shouldConvertIdentifier = !isCanonicalTradeIdentifier(
      trade.tradeName,
      trade.instrument,
      trade.date,
      trade.time
    );
    if (shouldConvertIdentifier) {
      trade.tradeName = buildBaseTradeIdentifier(trade.instrument, trade.date, trade.time);
    }

    if (setupRating) trade.setupRating = normalizeSetupRating(setupRating, 'A');
    if (session) trade.session = session;
    if (entryType) trade.entryType = entryType;
    if (confirmation) trade.confirmation = confirmation;
    if (emotion) trade.emotion = emotion;
    if (reasonEarlyExit !== undefined) trade.reasonEarlyExit = reasonEarlyExit;
    if (marketCondition) trade.marketCondition = marketCondition;
    if (Array.isArray(mistakes)) trade.mistakes = mistakes;
    if (notes !== undefined) trade.notes = notes;
    if (images !== undefined) {
      trade.images = Array.isArray(images)
        ? images.filter(img => typeof img === 'string' && img.trim() !== '').slice(0, 3)
        : [images].filter(Boolean).slice(0, 3);
      trade.screenshotUrl = trade.images[0] || '';
      trade.imageUrl = trade.images[0] || '';
    } else if (screenshotUrl) {
      trade.screenshotUrl = screenshotUrl;
      trade.imageUrl = screenshotUrl;
      if (!trade.images || trade.images.length === 0) {
        trade.images = [screenshotUrl];
      }
    }
    if (journalStatus) trade.journalStatus = journalStatus;

    await trade.save();

    if (shouldConvertIdentifier) {
      const assignedMap = await resequenceMinuteBuckets(userId, [
        prevBucket,
        { instrument: trade.instrument, date: trade.date, time: trade.time }
      ]);
      const finalName = assignedMap.get(String(trade._id));
      if (finalName && finalName !== trade.tradeName) {
        const refreshed = await Trade.findById(trade._id).lean();
        if (refreshed) {
          trade.tradeName = refreshed.tradeName;
          trade.integritySignature = refreshed.integritySignature;
          trade.recordVersion = refreshed.recordVersion;
        } else {
          trade.tradeName = finalName;
        }
      }
    }

    await recordTradeAuditEvent({
      tradeId: trade._id,
      userId,
      eventType: 'Trade Updated',
      authorizedActor: { actorId: String(userId), actorType: 'user', role: req.user?.role || '' },
      previousSignature: prevSignature,
      updatedSignature: trade.integritySignature || '',
      recordVersion: trade.recordVersion || 1,
      changedFields: Object.keys(req.body || {}).filter((k) => req.body[k] !== undefined),
      metadata: { source: 'mt5_update_journal', journalStatus: trade.journalStatus }
    }).catch(() => {});

    // If trade completed, sync position record
    if (trade.mt5PositionId && trade.mt5AccountId) {
      await MT5Position.findOneAndUpdate(
        { accountId: trade.mt5AccountId, positionId: trade.mt5PositionId },
        { journalStatus: trade.journalStatus }
      );
    }

    res.status(200).json({
      success: true,
      trade,
      message: trade.journalStatus === 'completed' ? 'Trade journal completed successfully' : 'Draft saved'
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Link an imported MT5 position to an existing manual trade record
 * POST /api/mt5/positions/:id/link-trade
 */
exports.linkManualTrade = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { manualTradeId } = req.body;
    assertValidObjectId(req.params.id, 'MT5 trade');

    const mt5Trade = await Trade.findOne({ _id: req.params.id, userId, isFromMT5: true });
    if (!mt5Trade) {
      return res.status(404).json({ success: false, message: 'MT5 trade record not found' });
    }
    if (mt5Trade.integrityStatus === 'TAMPERED' || mt5Trade.integrityStatus === 'UNVERIFIED') {
      return res.status(409).json({
        success: false,
        code: 'TRADE_TAMPERED',
        message: 'MT5 trade failed cryptographic integrity verification and cannot be linked.'
      });
    }

    const manualTrade = await Trade.findOne({ _id: manualTradeId, userId, isFromMT5: false });
    if (!manualTrade) {
      return res.status(404).json({ success: false, message: 'Manual trade not found to link' });
    }
    if (manualTrade.integrityStatus === 'TAMPERED' || manualTrade.integrityStatus === 'UNVERIFIED') {
      return res.status(409).json({
        success: false,
        code: 'TRADE_TAMPERED',
        message: 'Manual trade failed cryptographic integrity verification and cannot be modified.'
      });
    }

    const manualPrevSig = manualTrade.integritySignature || '';
    const deletedMt5Sig = mt5Trade.integritySignature || '';
    const deletedMt5Ver = mt5Trade.recordVersion || 1;

    // Merge MT5 execution data into manual trade
    manualTrade.mt5PositionId = mt5Trade.mt5PositionId;
    manualTrade.mt5AccountId = mt5Trade.mt5AccountId;
    manualTrade.isFromMT5 = true;
    manualTrade.lotSize = mt5Trade.lotSize;
    manualTrade.commission = mt5Trade.commission;
    manualTrade.swap = mt5Trade.swap;
    manualTrade.entryPrice = mt5Trade.entryPrice;
    manualTrade.exitPrice = mt5Trade.exitPrice;
    manualTrade.takeProfitUSD = mt5Trade.takeProfitUSD;
    manualTrade.takeProfit = mt5Trade.takeProfit;
    manualTrade.journalStatus = 'completed';
    await manualTrade.save();

    // Remove the duplicate MT5 entry
    await Trade.findByIdAndDelete(mt5Trade._id);

    await recordTradeAuditEvent({
      tradeId: manualTrade._id,
      userId,
      eventType: 'Trade Updated',
      authorizedActor: { actorId: String(userId), actorType: 'user', role: req.user?.role || '' },
      previousSignature: manualPrevSig,
      updatedSignature: manualTrade.integritySignature || '',
      recordVersion: manualTrade.recordVersion || 1,
      changedFields: ['mt5PositionId', 'mt5AccountId', 'isFromMT5', 'lotSize', 'commission', 'swap', 'entryPrice', 'exitPrice', 'takeProfitUSD', 'takeProfit', 'journalStatus'],
      metadata: { source: 'link_manual_trade', mergedFromTradeId: String(mt5Trade._id) }
    }).catch(() => {});

    await recordTradeAuditEvent({
      tradeId: mt5Trade._id,
      userId,
      eventType: 'Trade Deleted',
      authorizedActor: { actorId: String(userId), actorType: 'user', role: req.user?.role || '' },
      previousSignature: deletedMt5Sig,
      updatedSignature: '',
      recordVersion: deletedMt5Ver,
      changedFields: [],
      metadata: { source: 'link_manual_trade_merged_into', targetTradeId: String(manualTrade._id) }
    }).catch(() => {});

    // Update position link
    await MT5Position.findOneAndUpdate(
      { accountId: mt5Trade.mt5AccountId, positionId: mt5Trade.mt5PositionId },
      { journalId: manualTrade._id, journalStatus: 'completed' }
    );

    res.status(200).json({
      success: true,
      linkedTrade: manualTrade,
      message: 'Successfully linked MT5 position to existing manual trade record.'
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Disconnect MT5 account and optionally delete imported data
 * DELETE /api/mt5/accounts/:id
 */
exports.disconnectAccount = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { scopeFilter } = resolveMt5DemoScope(req);
    const { deleteData } = req.query;
    assertValidObjectId(req.params.id, 'MT5 account');

    const account = await MT5Account.findOne({ _id: req.params.id, userId, ...scopeFilter });
    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }

    account.isActive = false;
    account.status = 'disconnected';
    account.apiKeyHash = null;
    await account.save();

    activeOpenPositionsCache.delete(account._id.toString());

    if (deleteData === 'true') {
      await MT5Deal.deleteMany({ accountId: account._id });
      await MT5Position.deleteMany({ accountId: account._id });
      await Trade.deleteMany({ mt5AccountId: account._id });
    }

    await MT5AuditLog.create({
      userId,
      accountId: account._id,
      event: 'account_disconnected',
      details: { deleteData: deleteData === 'true' },
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      message: deleteData === 'true'
        ? 'Account disconnected and all MT5 imported trade data permanently purged.'
        : 'Account disconnected and connector credentials revoked.'
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Get credentials/config for local Windows Python MT5 connector
 * GET /api/mt5/connector-config
 * GET /api/mt5/accounts/:id/connector-config
 */
exports.getConnectorConfig = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { demoSessionKey, scopeFilter } = resolveMt5DemoScope(req);
    let account = null;

    if (req.params.id && mongoose.Types.ObjectId.isValid(req.params.id)) {
      account = await MT5Account.findOne({ _id: req.params.id, userId, ...scopeFilter }).select('+apiKeyHash');
    }

    if (!account) {
      account = await MT5Account.findOne({ userId, connectionMethod: 'vps', isActive: true, ...scopeFilter }).select('+apiKeyHash');
    }

    if (!account) {
      // Reuse any previously disconnected local bridge placeholder to satisfy unique (userId, serverName, loginHash) index
      const zeroLoginHash = computeMt5LoginHash(0);
      account = await MT5Account.findOne({
        userId,
        serverName: 'MT5 Terminal (Local)',
        ...scopeFilter,
        $or: [
          { loginHash: zeroLoginHash },
          { $and: [{ $or: [{ loginHash: { $exists: false } }, { loginHash: null }] }, { login: 0 }] }
        ]
      }).select('+apiKeyHash');
    }

    if (!account) {
      // Provision a dedicated VPS / Desktop connector account for this user
      const apiKeyId = 'mt5_key_' + crypto.randomBytes(8).toString('hex');
      const apiKeyHash = crypto.randomBytes(32).toString('hex');
      try {
        account = await MT5Account.create({
          userId,
          serverName: 'MT5 Terminal (Local)',
          login: 0,
          accountName: 'Desktop / VPS MT5 Bridge',
          tradeMode: 'demo',
          currency: 'USD',
          leverage: 100,
          balance: 0,
          equity: 0,
          status: 'standby',
          connectionMethod: 'vps',
          apiKeyId,
          apiKeyHash,
          demoSessionKey: demoSessionKey || null,
          isActive: true
        });
      } catch (createErr) {
        if (createErr?.code === 11000) {
          const zeroLoginHash = computeMt5LoginHash(0);
          account = await MT5Account.findOne({
            userId,
            serverName: 'MT5 Terminal (Local)',
            $or: [
              { loginHash: zeroLoginHash },
              { $and: [{ $or: [{ loginHash: { $exists: false } }, { loginHash: null }] }, { login: 0 }] }
            ]
          }).select('+apiKeyHash');
        }
        if (!account) throw createErr;
      }
    }

    let needsSave = false;
    if (demoSessionKey && account.demoSessionKey !== demoSessionKey) {
      // Rotate connector credentials when claiming a demo VPS slot from another session
      account.demoSessionKey = demoSessionKey;
      account.apiKeyId = 'mt5_key_' + crypto.randomBytes(8).toString('hex');
      account.apiKeyHash = crypto.randomBytes(32).toString('hex');
      account.status = 'standby';
      account.lastHeartbeat = null;
      account.isActive = true;
      needsSave = true;
    }
    if (!account.isActive) {
      account.isActive = true;
      account.status = 'standby';
      account.connectionMethod = 'vps';
      needsSave = true;
    }
    if (!account.apiKeyId || !account.apiKeyHash) {
      account.apiKeyId = account.apiKeyId || ('mt5_key_' + crypto.randomBytes(8).toString('hex'));
      account.apiKeyHash = crypto.randomBytes(32).toString('hex');
      needsSave = true;
    }
    if (needsSave) {
      await account.save();
    }

    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.get('host') || 'tradejourn.onrender.com';
    const backendUrl = `${protocol}://${host}`;

    const hasCustomLogin = account.login && account.login > 0 && account.login !== 434413217;
    const hasCustomServer = account.serverName && account.serverName !== 'Exness-MT5Trial7' && account.serverName !== 'MT5 Terminal (Local)';

    const safeAccount = sanitizeMt5Account(account);

    res.status(200).json({
      success: true,
      account: safeAccount,
      config: {
        backend_url: backendUrl,
        api_key_id: account.apiKeyId,
        api_secret: account.apiKeyHash,
        polling_interval_sec: 5,
        history_backfill_days: 30,
        mt5: {
          login: hasCustomLogin ? account.login : "YOUR_MT5_LOGIN_NUMBER",
          password: "YOUR_INVESTOR_PASSWORD",
          server: hasCustomServer ? account.serverName : "YOUR_BROKER_SERVER_NAME",
          path: ""
        }
      }
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};

/**
 * Update MT5 account capital / balance / settings
 * PUT /api/mt5/accounts/:id
 */
exports.updateAccount = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { scopeFilter } = resolveMt5DemoScope(req);
    const { balance, currency, leverage, serverName, accountName, tradeMode } = req.body;
    assertValidObjectId(req.params.id, 'MT5 account');

    const account = await MT5Account.findOne({ _id: req.params.id, userId, ...scopeFilter });
    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }

    if (balance !== undefined && !isNaN(Number(balance))) {
      account.balance = Number(balance);
      account.equity = Number((account.balance + (account.floatingProfit || 0)).toFixed(2));
      account.freeMargin = Number((account.equity - (account.margin || 0)).toFixed(2));
    }
    if (currency) account.currency = currency;
    if (leverage) account.leverage = Number(leverage);
    if (serverName) account.serverName = serverName;
    if (accountName) account.accountName = accountName;
    if (tradeMode) account.tradeMode = tradeMode;

    await account.save();

    res.status(200).json({
      success: true,
      account: sanitizeMt5Account(account),
      message: 'Account updated successfully'
    });
  } catch (err) {
    return forwardMt5Error(err, req, res, next);
  }
};


