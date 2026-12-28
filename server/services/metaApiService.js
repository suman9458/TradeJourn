/**
 * TradeJourn Cloud MT5 Integration Service (Direct Web Login via MetaApi.cloud)
 * ==============================================================================
 * Connects traders to their broker's MetaTrader 5 trade servers directly in the cloud
 * via MetaApi.cloud REST API. Never fabricates fake balances or connected status when
 * MetaApi is unconfigured, subscription/billing is inactive, or broker sync fails.
 */

const MT5Account = require('../models/MT5Account');
const { logEvent } = require('../utils/logger');
const { computeMt5LoginHash } = require('../utils/blindIndex');
const { AppError } = require('../middleware/errorHandler');

const getMetaApiToken = () => (process.env.META_API_TOKEN || '').trim();
const META_API_PROVISIONING_URL = 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai';
const META_API_DEFAULT_CLIENT_URL = 'https://mt-client-api-v1.agiliumtrade.agiliumtrade.ai';

const crypto = require('crypto');

const getMetaApiClientUrl = (region = '') => {
  const cleanRegion = typeof region === 'string' ? region.trim() : '';
  if (cleanRegion && /^[a-z0-9-]+$/i.test(cleanRegion)) {
    return `https://mt-client-api-v1.${cleanRegion}.agiliumtrade.ai`;
  }
  return META_API_DEFAULT_CLIENT_URL;
};

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const safeReadJson = async (res) => {
  try {
    return await res.json();
  } catch {
    return null;
  }
};

function buildMetaApiHttpError(status, bodyData) {
  const rawMsg = (
    (typeof bodyData?.message === 'string' && bodyData.message.trim()) ||
    (typeof bodyData?.error === 'string' && bodyData.error.trim()) ||
    (typeof bodyData?.details === 'string' && bodyData.details.trim()) ||
    ''
  );

  if (status === 401) {
    return new AppError(
      'MetaApi authentication failed: META_API_TOKEN is invalid or expired. Real broker data cannot be fetched over Cloud API. Update META_API_TOKEN or use the free Desktop / VPS Connector.',
      422,
      'METAAPI_AUTH_FAILED'
    );
  }

  if (
    status === 402 ||
    status === 403 ||
    /billing|subscription|payment|credit|quota|limit|upgrade|plan|undeploy|trial|free/i.test(rawMsg)
  ) {
    const detailSuffix = rawMsg ? ` (${rawMsg})` : '';
    return new AppError(
      `MetaApi Cloud API subscription or account deployment limit is preventing live data${detailSuffix}. Real MT5 data requires an active MetaApi subscription — or use our free Windows Desktop / VPS Connector instead.`,
      402,
      'METAAPI_SUBSCRIPTION_REQUIRED'
    );
  }

  if (status === 400 || status === 404 || status === 422) {
    const detailSuffix = rawMsg ? ` (${rawMsg})` : ` (HTTP ${status})`;
    return new AppError(
      `MetaApi could not connect to your MT5 broker account${detailSuffix}. Verify your Broker Server Name, Account Login Number, and Investor Password.`,
      400,
      'METAAPI_BROKER_ERROR'
    );
  }

  const detailSuffix = rawMsg ? ` (${rawMsg})` : ` (HTTP ${status})`;
  return new AppError(
    `MetaApi Cloud API failed to return live broker data${detailSuffix}. Use the free Desktop / VPS Connector or try again later.`,
    503,
    'METAAPI_UNAVAILABLE'
  );
}

function normalizeMetaApiPositions(rawPositions = []) {
  if (!Array.isArray(rawPositions)) return [];
  return rawPositions.map((pos) => ({
    ticket: Number(pos.id || pos.ticket || 0) || pos.id || 'N/A',
    symbol: pos.symbol || '',
    direction: String(pos.type || '').toUpperCase().includes('SELL') ? 'Sell' : 'Buy',
    volume: Number(pos.volume) || 0,
    price: Number(pos.openPrice ?? pos.price) || 0,
    currentPrice: Number(pos.currentPrice ?? pos.openPrice) || 0,
    sl: Number(pos.stopLoss) || 0,
    tp: Number(pos.takeProfit) || 0,
    swap: Number(pos.swap) || 0,
    profit: Number(pos.profit) || 0,
    openTimeUTC: pos.time || pos.brokerTime || null
  }));
}

async function fetchMetaApiLiveSnapshot(metaApiToken, metaApiAccountId, knownRegion = '') {
  // 1. Inspect provisioning metadata (state, connectionStatus, region)
  const provRes = await fetchWithTimeout(`${META_API_PROVISIONING_URL}/users/current/accounts/${metaApiAccountId}`, {
    headers: { 'auth-token': metaApiToken, Accept: 'application/json' }
  });
  if (!provRes.ok) {
    const errBody = await safeReadJson(provRes);
    throw buildMetaApiHttpError(provRes.status, errBody);
  }

  const provData = await safeReadJson(provRes);
  if (!provData || typeof provData !== 'object') {
    throw new AppError('MetaApi returned an empty provisioning response.', 503, 'METAAPI_UNAVAILABLE');
  }

  const state = String(provData.state || '').toUpperCase();
  const connStatus = String(provData.connectionStatus || '').toUpperCase();
  const effectiveRegion = (typeof provData.region === 'string' && provData.region.trim())
    ? provData.region.trim()
    : knownRegion;

  if (state === 'UNDEPLOYED' || state === 'DRAFT') {
    throw new AppError(
      `Your MetaApi account is currently ${state} (${connStatus || 'DISCONNECTED'}). MetaApi cannot send live broker data until a paid MetaApi subscription is active and the account is deployed — or use the free Desktop / VPS Connector instead.`,
      402,
      'METAAPI_UNDEPLOYED'
    );
  }

  if (connStatus === 'DISCONNECTED_FROM_BROKER' || connStatus === 'DISCONNECTED') {
    throw new AppError(
      `MetaApi account is deployed but disconnected from the broker (${connStatus}). Verify your MetaApi subscription/deployment status, broker server name, and Investor Password — or use the free Desktop / VPS Connector.`,
      422,
      'METAAPI_BROKER_DISCONNECTED'
    );
  }

  // 2. Fetch authentic real-time account information from MetaApi Client API
  const clientBase = getMetaApiClientUrl(effectiveRegion);
  let infoRes = await fetchWithTimeout(`${clientBase}/users/current/accounts/${metaApiAccountId}/account-information`, {
    headers: { 'auth-token': metaApiToken, Accept: 'application/json' }
  });

  if (infoRes.status === 404) {
    // Fallback check for gateways exposing /state
    infoRes = await fetchWithTimeout(`${clientBase}/users/current/accounts/${metaApiAccountId}/state`, {
      headers: { 'auth-token': metaApiToken, Accept: 'application/json' }
    });
  }

  if (!infoRes.ok) {
    const errBody = await safeReadJson(infoRes);
    if (state === 'DEPLOYING' || connStatus === 'CONNECTING') {
      throw new AppError(
        `MetaApi account is still ${state || 'DEPLOYING'} (${connStatus || 'CONNECTING'}) and has not received live broker data yet. Ensure your MetaApi subscription is active and retry in a few seconds, or use the free Desktop / VPS Connector.`,
        503,
        'METAAPI_STILL_CONNECTING'
      );
    }
    throw buildMetaApiHttpError(infoRes.status, errBody);
  }

  const rawInfo = await safeReadJson(infoRes);
  const info = rawInfo?.accountInformation && typeof rawInfo.accountInformation === 'object'
    ? rawInfo.accountInformation
    : rawInfo;

  if (!info || info.balance === undefined || info.balance === null || !Number.isFinite(Number(info.balance))) {
    throw new AppError(
      `MetaApi did not return a live account balance (${state || 'UNKNOWN'}/${connStatus || 'UNKNOWN'}). Verify your MetaApi subscription or switch to the free Desktop / VPS Connector.`,
      422,
      'METAAPI_NO_LIVE_BALANCE'
    );
  }

  // 3. Fetch live open positions from MetaApi Client API
  let positions = [];
  try {
    const posRes = await fetchWithTimeout(`${clientBase}/users/current/accounts/${metaApiAccountId}/positions`, {
      headers: { 'auth-token': metaApiToken, Accept: 'application/json' }
    });
    if (posRes.ok) {
      const posData = await safeReadJson(posRes);
      positions = normalizeMetaApiPositions(posData);
    }
  } catch (posErr) {
    logEvent('warn', 'METAAPI_POSITIONS_FETCH_WARN', { error: posErr });
  }

  const balance = Number(info.balance);
  const equity = info.equity !== undefined && Number.isFinite(Number(info.equity)) ? Number(info.equity) : balance;
  const margin = Number(info.margin) || 0;
  const freeMargin = info.freeMargin !== undefined && Number.isFinite(Number(info.freeMargin))
    ? Number(info.freeMargin)
    : Number((equity - margin).toFixed(2));
  const marginLevel = Number(info.marginLevel) || 0;
  const floatingProfit = Number((equity - balance).toFixed(2));

  return {
    region: effectiveRegion,
    balance,
    equity,
    margin,
    freeMargin,
    marginLevel,
    floatingProfit,
    currency: info.currency || undefined,
    leverage: info.leverage ? Number(info.leverage) : undefined,
    positions
  };
}

/**
 * Connect account directly via Cloud MT5 API (requires active MetaApi token + subscription/deployment)
 */
async function connectCloudAccount(userId, { serverName, login, password, accountName, tradeMode = 'demo', currency = 'USD', leverage = 100, demoSessionKey = null }) {
  if (!serverName || !String(serverName).trim() || !login || !password) {
    throw new AppError('Please provide Server Name, Login Number, and Investor Password.', 400, 'MISSING_MT5_CREDENTIALS');
  }

  const cleanServer = String(serverName).trim();
  const rawLoginStr = String(login).trim();
  if (!/^\d{1,18}$/.test(rawLoginStr)) {
    throw new AppError('Please enter a valid positive numeric MT5 Account Login Number.', 400, 'INVALID_MT5_LOGIN');
  }
  const cleanLogin = Number(rawLoginStr);
  if (!Number.isSafeInteger(cleanLogin) || cleanLogin <= 0) {
    throw new AppError('Please enter a valid positive numeric MT5 Account Login Number.', 400, 'INVALID_MT5_LOGIN');
  }

  const metaApiToken = getMetaApiToken();
  if (!metaApiToken) {
    throw new AppError(
      'Cloud MT5 API is not configured on this server (missing META_API_TOKEN) and requires a paid MetaApi subscription to fetch real broker data. Use the free Windows Desktop / VPS Connector instead.',
      422,
      'METAAPI_NOT_CONFIGURED'
    );
  }

  let metaApiAccountId = '';
  let metaApiRegion = '';
  let existingState = '';

  try {
    // 1. Check existing provisioned accounts in MetaApi
    const listRes = await fetchWithTimeout(`${META_API_PROVISIONING_URL}/users/current/accounts`, {
      headers: { 'auth-token': metaApiToken, Accept: 'application/json' }
    });
    if (!listRes.ok) {
      throw buildMetaApiHttpError(listRes.status, await safeReadJson(listRes));
    }
    const existingList = await safeReadJson(listRes);
    const found = Array.isArray(existingList)
      && existingList.find((a) => String(a.login) === String(cleanLogin));

    if (found && found.id) {
      metaApiAccountId = found.id;
      metaApiRegion = found.region || '';
      existingState = String(found.state || '').toUpperCase();
      logEvent('info', 'METAAPI_ACCOUNT_LINKED', { accountId: found.id });
    } else {
      // 2. Provision new Cloud MT5 account on MetaApi
      const createRes = await fetchWithTimeout(`${META_API_PROVISIONING_URL}/users/current/accounts`, {
        method: 'POST',
        headers: {
          'auth-token': metaApiToken,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          name: accountName || `${cleanServer} #${cleanLogin}`,
          type: 'cloud',
          login: String(cleanLogin),
          password: password,
          server: cleanServer,
          platform: 'mt5',
          magic: 0
        })
      });

      const createdData = await safeReadJson(createRes);
      if (!createRes.ok || !createdData || !createdData.id) {
        throw buildMetaApiHttpError(createRes.status, createdData);
      }
      metaApiAccountId = createdData.id;
      metaApiRegion = createdData.region || '';
      logEvent('info', 'METAAPI_ACCOUNT_CREATED', { accountId: createdData.id });
    }

    // 3. Ensure account is deployed in MetaApi
    if (existingState !== 'DEPLOYED') {
      const deployRes = await fetchWithTimeout(`${META_API_PROVISIONING_URL}/users/current/accounts/${metaApiAccountId}/deploy`, {
        method: 'POST',
        headers: {
          'auth-token': metaApiToken,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        }
      });
      if (!deployRes.ok) {
        throw buildMetaApiHttpError(deployRes.status, await safeReadJson(deployRes));
      }
    }

    // 4. Verify live authentic broker data before storing/displaying connected account
    let snapshot = null;
    let lastSnapshotErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        snapshot = await fetchMetaApiLiveSnapshot(metaApiToken, metaApiAccountId, metaApiRegion);
        break;
      } catch (err) {
        lastSnapshotErr = err;
        if (err?.code === 'METAAPI_STILL_CONNECTING' && attempt < 2) {
          await delay(1500);
          continue;
        }
        throw err;
      }
    }

    if (!snapshot) {
      throw lastSnapshotErr || new AppError('MetaApi did not return live MT5 account telemetry.', 422, 'METAAPI_NO_LIVE_BALANCE');
    }

    // 5. Save authentic MetaApi telemetry in MongoDB
    const loginHash = computeMt5LoginHash(cleanLogin);
    let account = await MT5Account.findOne({
      userId,
      serverName: cleanServer,
      $or: [
        ...(loginHash ? [{ loginHash }] : []),
        { $and: [{ $or: [{ loginHash: { $exists: false } }, { loginHash: null }] }, { login: cleanLogin }] }
      ]
    });

    const isLive = tradeMode === 'live' || cleanServer.toLowerCase().includes('real') || cleanServer.toLowerCase().includes('live');
    const now = new Date();

    if (!account) {
      account = new MT5Account({
        userId,
        serverName: cleanServer,
        login: cleanLogin,
        accountName: accountName || `${cleanServer} #${cleanLogin}`,
        tradeMode: isLive ? 'live' : 'demo',
        accountType: 'hedging',
        connectionMethod: 'cloud',
        metaApiAccountId,
        metaApiRegion: snapshot.region || metaApiRegion,
        syncError: '',
        currency: snapshot.currency || currency || 'USD',
        leverage: snapshot.leverage || Number(leverage) || 100,
        balance: snapshot.balance,
        equity: snapshot.equity,
        margin: snapshot.margin,
        freeMargin: snapshot.freeMargin,
        marginLevel: snapshot.marginLevel,
        floatingProfit: snapshot.floatingProfit,
        status: 'connected',
        apiKeyId: 'mt5_key_' + crypto.randomBytes(8).toString('hex'),
        apiKeyHash: crypto.randomBytes(32).toString('hex'),
        demoSessionKey: demoSessionKey || null,
        lastHeartbeat: now,
        lastSyncTime: now
      });
    } else {
      const crossDemoSessionClaim = Boolean(demoSessionKey && account.demoSessionKey !== demoSessionKey);
      account.accountName = accountName || account.accountName;
      account.tradeMode = isLive ? 'live' : 'demo';
      account.status = 'connected';
      account.isActive = true;
      account.connectionMethod = 'cloud';
      account.metaApiAccountId = metaApiAccountId;
      account.metaApiRegion = snapshot.region || metaApiRegion || account.metaApiRegion;
      account.syncError = '';
      account.demoSessionKey = demoSessionKey || null;
      account.balance = snapshot.balance;
      account.equity = snapshot.equity;
      account.margin = snapshot.margin;
      account.freeMargin = snapshot.freeMargin;
      account.marginLevel = snapshot.marginLevel;
      account.floatingProfit = snapshot.floatingProfit;
      if (snapshot.currency) account.currency = snapshot.currency;
      if (snapshot.leverage) account.leverage = snapshot.leverage;
      if (crossDemoSessionClaim || !account.apiKeyId) {
        account.apiKeyId = 'mt5_key_' + crypto.randomBytes(8).toString('hex');
        account.apiKeyHash = crypto.randomBytes(32).toString('hex');
      }
      account.lastHeartbeat = now;
      account.lastSyncTime = now;
    }

    await account.save();

    return {
      account,
      positions: snapshot.positions || [],
      message: 'MetaTrader 5 connected cleanly with live broker telemetry!'
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    logEvent('warn', 'METAAPI_CONNECTION_ERROR', { error: err });
    throw new AppError(
      'Unable to reach MetaApi Cloud servers right now. Please verify your internet connection or use the free Desktop / VPS Connector.',
      503,
      'METAAPI_UNREACHABLE'
    );
  }
}

/**
 * Sync Cloud Account (Telemetry + Open Positions) — never fabricates data on failure
 */
async function syncCloudAccount(account, positionsCache = null) {
  if (!account || !account.isActive) {
    return { hasLiveBrokerData: false, error: 'Account is inactive.' };
  }

  const metaApiToken = getMetaApiToken();
  if (!metaApiToken || !account.metaApiAccountId) {
    const reason = !metaApiToken
      ? 'Cloud MT5 API cannot retrieve live broker data because META_API_TOKEN is missing on the server (requires an active MetaApi subscription). Use the free Desktop / VPS Connector instead.'
      : 'This Cloud MT5 record has no active MetaApi deployment or subscription, so live broker balance cannot be retrieved. Remove this entry and use the free Desktop / VPS Connector or connect with an active MetaApi plan.';
    if (account.status !== 'error' || account.syncError !== reason) {
      account.status = 'error';
      account.syncError = reason;
      await account.save().catch(() => {});
    }
    return { hasLiveBrokerData: false, error: reason };
  }

  try {
    const snapshot = await fetchMetaApiLiveSnapshot(metaApiToken, account.metaApiAccountId, account.metaApiRegion || '');
    const now = new Date();
    account.balance = snapshot.balance;
    account.equity = snapshot.equity;
    account.margin = snapshot.margin;
    account.freeMargin = snapshot.freeMargin;
    account.marginLevel = snapshot.marginLevel;
    account.floatingProfit = snapshot.floatingProfit;
    if (snapshot.currency) account.currency = snapshot.currency;
    if (snapshot.leverage) account.leverage = snapshot.leverage;
    if (snapshot.region) account.metaApiRegion = snapshot.region;
    account.syncError = '';
    account.lastHeartbeat = now;
    account.lastSyncTime = now;
    account.status = 'connected';
    await account.save();

    if (positionsCache && typeof positionsCache.set === 'function') {
      positionsCache.set(account._id.toString(), {
        updatedAt: now,
        positions: snapshot.positions || []
      });
    }

    return {
      hasLiveBrokerData: true,
      balance: account.balance,
      equity: account.equity,
      floatingProfit: account.floatingProfit,
      status: account.status,
      positions: snapshot.positions || []
    };
  } catch (err) {
    const reason = err?.message || 'Unable to fetch live broker telemetry from MetaApi Cloud.';
    logEvent('warn', 'METAAPI_STATE_SYNC_ERROR', { error: err });
    if (account.status !== 'error' || account.syncError !== reason) {
      account.status = 'error';
      account.syncError = reason;
      await account.save().catch(() => {});
    }
    return { hasLiveBrokerData: false, error: reason };
  }
}

/**
 * Returns live open positions for cloud accounts from cache (never hardcoded mock trades)
 */
function getCloudOpenPositions(account, positionsCache = null) {
  if (!account || account.status !== 'connected' || account.syncError) {
    return [];
  }
  if (positionsCache && typeof positionsCache.get === 'function') {
    const cached = positionsCache.get(account._id.toString());
    if (cached && Array.isArray(cached.positions)) {
      return cached.positions;
    }
  }
  return [];
}

module.exports = {
  connectCloudAccount,
  syncCloudAccount,
  getCloudOpenPositions,
  fetchMetaApiLiveSnapshot
};
