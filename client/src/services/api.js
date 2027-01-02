const RAW_API_URL =
  typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL
    : '';
const API_BASE = RAW_API_URL
  ? RAW_API_URL.replace(/\/api\/?$/, '').replace(/\/$/, '')
  : '';
const BASE_URL = API_BASE ? `${API_BASE}/api` : '/api';

const isLocal =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '::1');

const SAFE_READ_METHODS = new Set(['GET', 'HEAD']);
const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_RETRY_DELAY_MS = 4000;

let lastUnauthorizedEventAt = 0;

export class ApiError extends Error {
  constructor(message, {
    status = 0,
    code = 'API_ERROR',
    requestId = null,
    retryAfterSeconds = 0,
    isRetryable = false,
    isAmbiguous = false,
    isAborted = false,
    details = null,
    data = null
  } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
    this.isRetryable = isRetryable;
    this.isAmbiguous = isAmbiguous;
    this.isAborted = isAborted;
    this.details = details;
    this.data = data;
  }
}

const getStorage = () => (typeof localStorage !== 'undefined' ? localStorage : null);

export const getToken = () => {
  const store = getStorage();
  return store ? store.getItem('tradejourn_token') : null;
};

const clearStoredToken = () => {
  const store = getStorage();
  if (store) store.removeItem('tradejourn_token');
};

const emitUnauthorized = (code = 'UNAUTHORIZED') => {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastUnauthorizedEventAt < 800) return;
  lastUnauthorizedEventAt = now;
  window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { code } }));
};

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(new ApiError('Request was cancelled.', {
      status: 0,
      code: 'REQUEST_ABORTED',
      isAborted: true
    }));
    return;
  }
  const timer = setTimeout(() => {
    signal?.removeEventListener?.('abort', onAbort);
    resolve();
  }, ms);
  const onAbort = () => {
    clearTimeout(timer);
    reject(new ApiError('Request was cancelled.', {
      status: 0,
      code: 'REQUEST_ABORTED',
      isAborted: true
    }));
  };
  signal?.addEventListener?.('abort', onAbort, { once: true });
});

const parseRetryAfterSeconds = (response, data) => {
  if (data && Number(data.retryAfterSeconds) > 0) {
    return Number(data.retryAfterSeconds);
  }
  const headerVal = response?.headers?.get?.('Retry-After');
  if (!headerVal) return 0;
  const numeric = Number(headerVal);
  if (!Number.isNaN(numeric) && numeric > 0) {
    return Math.ceil(numeric);
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return 0;
};

const formatValidationDetails = (data) => {
  const list = Array.isArray(data?.details)
    ? data.details
    : (Array.isArray(data?.errors) ? data.errors : []);
  if (!list.length) return '';
  return list
    .map((item) => (item?.field ? `${item.field}: ${item.message}` : item?.message))
    .filter(Boolean)
    .join(', ');
};

export function normalizeHttpError(status, data, response = null, endpoint = '', method = 'GET') {
  const requestId = data?.requestId || response?.headers?.get?.('X-Request-Id') || null;
  const retryAfterSeconds = parseRetryAfterSeconds(response, data);
  const serverMessage = typeof data?.message === 'string' && data.message.trim()
    ? data.message.trim()
    : '';
  const detailsText = formatValidationDetails(data);

  switch (status) {
    case 400:
      return new ApiError(serverMessage || 'Invalid request. Please check your input.', {
        status: 400,
        code: data?.code || 'INVALID_REQUEST',
        requestId,
        details: data?.details || data?.errors || null,
        data
      });
    case 401: {
      const isAuthRoute = endpoint.startsWith('/auth/login')
        || endpoint.startsWith('/auth/register')
        || endpoint.startsWith('/auth/forgot-password')
        || endpoint.startsWith('/auth/social')
        || endpoint.startsWith('/auth/reauthenticate')
        || endpoint.startsWith('/auth/security-pin')
        || endpoint.startsWith('/auth/password');
      return new ApiError(
        isAuthRoute
          ? (serverMessage || 'Invalid credentials. Please try again.')
          : (serverMessage || 'Your session has expired. Please sign in again.'),
        {
          status: 401,
          code: data?.code || (isAuthRoute ? 'INVALID_CREDENTIALS' : 'SESSION_EXPIRED'),
          requestId,
          data
        }
      );
    }
    case 403:
      return new ApiError(serverMessage || 'Permission denied for this action.', {
        status: 403,
        code: data?.code || 'FORBIDDEN',
        requestId,
        data
      });
    case 404:
      return new ApiError(serverMessage || 'Requested resource was not found.', {
        status: 404,
        code: data?.code || 'NOT_FOUND',
        requestId,
        data
      });
    case 409:
      return new ApiError(serverMessage || 'A conflicting record already exists.', {
        status: 409,
        code: data?.code || 'CONFLICT',
        requestId,
        data
      });
    case 413:
      return new ApiError(serverMessage || 'File or request is too large. Please upload a smaller file.', {
        status: 413,
        code: data?.code || 'PAYLOAD_TOO_LARGE',
        requestId,
        data
      });
    case 422: {
      const msg = serverMessage
        || (detailsText ? `Please check highlighted fields (${detailsText}).` : 'Please review your form entries.');
      return new ApiError(msg, {
        status: 422,
        code: data?.code || 'VALIDATION_ERROR',
        requestId,
        details: data?.details || data?.errors || null,
        data
      });
    }
    case 429: {
      const waitMsg = retryAfterSeconds > 0
        ? `Too many requests. Please wait ${retryAfterSeconds} seconds before trying again.`
        : (serverMessage || 'Too many requests. Please wait a moment before trying again.');
      return new ApiError(waitMsg, {
        status: 429,
        code: data?.code || 'RATE_LIMIT_EXCEEDED',
        requestId,
        retryAfterSeconds,
        isRetryable: SAFE_READ_METHODS.has(method),
        data
      });
    }
    case 502:
      return new ApiError('Server gateway is temporarily unreachable. Please try again.', {
        status: 502,
        code: data?.code || 'BAD_GATEWAY',
        requestId,
        isRetryable: SAFE_READ_METHODS.has(method),
        data
      });
    case 503:
      return new ApiError(serverMessage || 'Service temporarily unavailable. Please try again shortly.', {
        status: 503,
        code: data?.code || 'SERVICE_UNAVAILABLE',
        requestId,
        isRetryable: SAFE_READ_METHODS.has(method),
        data
      });
    case 504:
      return new ApiError(
        SAFE_READ_METHODS.has(method)
          ? 'The server took too long to respond. Please try again.'
          : 'We could not confirm whether your changes were saved. Please refresh before trying again.',
        {
          status: 504,
          code: data?.code || 'GATEWAY_TIMEOUT',
          requestId,
          isRetryable: SAFE_READ_METHODS.has(method),
          isAmbiguous: !SAFE_READ_METHODS.has(method),
          data
        }
      );
    default:
      return new ApiError(
        status >= 500
          ? (serverMessage || 'Something went wrong on our end. Please try again.')
          : (serverMessage || `Request failed (${status}).`),
        {
          status,
          code: data?.code || (status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'UNEXPECTED_RESPONSE'),
          requestId,
          data
        }
      );
  }
}

const createAttemptFetch = async (url, config, timeoutMs, externalSignal) => {
  const controller = new AbortController();
  let timedOut = false;
  let externalAborted = false;

  const onExternalAbort = () => {
    externalAborted = true;
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new ApiError('Request was cancelled.', {
        status: 0,
        code: 'REQUEST_ABORTED',
        isAborted: true
      });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = timeoutMs > 0
    ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs)
    : null;

  try {
    return await fetch(url, {
      ...config,
      signal: controller.signal
    });
  } catch (err) {
    if (externalAborted || (err?.name === 'AbortError' && !timedOut)) {
      throw new ApiError('Request was cancelled.', {
        status: 0,
        code: 'REQUEST_ABORTED',
        isAborted: true
      });
    }
    if (timedOut || err?.name === 'AbortError') {
      throw new ApiError('Request timed out. Please try again.', {
        status: 0,
        code: 'REQUEST_TIMEOUT',
        isRetryable: true,
        isAmbiguous: true
      });
    }
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    throw new ApiError(
      isOffline
        ? 'Unable to connect. Please check your internet connection.'
        : 'Unable to reach the server. Please check your connection and try again.',
      {
        status: 0,
        code: 'NETWORK_ERROR',
        isRetryable: true
      }
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
};

export const request = async (endpoint, options = {}) => {
  const method = (options.method || 'GET').toUpperCase();
  const isSafeRead = SAFE_READ_METHODS.has(method);
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const maxRetries = options.retry === false
    ? 0
    : (isSafeRead || options.idempotentRetry === true ? (Number(options.maxRetries ?? 2)) : 0);
  const responseType = options.responseType || 'json';

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError('Unable to connect. Please check your internet connection.', {
      status: 0,
      code: 'NETWORK_ERROR',
      isRetryable: false
    });
  }

  let attempt = 0;
  let lastError = null;

  while (attempt <= maxRetries) {
    const token = getToken();
    const headers = {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.idempotencyKey ? { 'Idempotency-Key': String(options.idempotencyKey) } : {}),
      ...(options.headers || {})
    };

    const config = {
      method,
      headers,
      ...(options.body !== undefined ? { body: options.body } : {})
    };

    try {
      let response;
      try {
        response = await createAttemptFetch(`${BASE_URL}${endpoint}`, config, timeoutMs, options.signal);
      } catch (primaryErr) {
        // Local Vite proxy dev fallback ONLY on safe reads or idempotent requests when primary Vite origin failed with network error
        if (
          !primaryErr.isAborted &&
          primaryErr.code === 'NETWORK_ERROR' &&
          !API_BASE &&
          isLocal &&
          (isSafeRead || Boolean(options.idempotencyKey))
        ) {
          response = await createAttemptFetch(`http://127.0.0.1:5000/api${endpoint}`, config, timeoutMs, options.signal);
        } else {
          throw primaryErr;
        }
      }

      if (responseType === 'text' && response.ok) {
        return await response.text();
      }
      if (responseType === 'blob' && response.ok) {
        return await response.blob();
      }

      const rawText = await response.text();
      let data = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          if (response.ok) {
            throw new ApiError('Received an invalid response from the server. Please try again.', {
              status: response.status,
              code: 'INVALID_JSON',
              requestId: response.headers?.get?.('X-Request-Id') || null
            });
          }
        }
      }

      // Handle HTTP 401 cleanly without ever switching users into demo mode
      if (response.status === 401) {
        const apiErr = normalizeHttpError(401, data, response, endpoint, method);
        const isSessionInvalidationCode = new Set([
          'UNAUTHORIZED',
          'INVALID_TOKEN',
          'SESSION_EXPIRED',
          'TOKEN_INVALIDATED',
          'USER_NOT_FOUND'
        ]).has(apiErr.code);
        const isAuthCredentialCheck = endpoint.startsWith('/auth/login')
          || endpoint.startsWith('/auth/register')
          || endpoint.startsWith('/auth/forgot-password')
          || endpoint.startsWith('/auth/social');
        if (!isAuthCredentialCheck && isSessionInvalidationCode) {
          clearStoredToken();
          emitUnauthorized(apiErr.code);
        }
        throw apiErr;
      }

      if (!response.ok) {
        const apiErr = normalizeHttpError(response.status, data, response, endpoint, method);
        // Special-case lost/timed-out trade creation ambiguity copy
        if (!isSafeRead && endpoint.startsWith('/trades') && (response.status === 504 || response.status === 502)) {
          apiErr.isAmbiguous = true;
          apiErr.message = 'We could not confirm whether your trade was saved. Please check your journal before submitting again.';
        }
        throw apiErr;
      }

      if (data === null && response.status !== 204) {
        throw new ApiError('Unexpected empty response from server.', {
          status: response.status,
          code: 'UNEXPECTED_RESPONSE'
        });
      }

      return data ?? { success: true };
    } catch (err) {
      const apiErr = err instanceof ApiError
        ? err
        : new ApiError('An unexpected error occurred.', { status: 0, code: 'UNEXPECTED_RESPONSE' });

      // Never retry aborted calls, client errors (except 429), or non-idempotent mutations
      if (!isSafeRead && options.idempotentRetry !== true) {
        if (endpoint.startsWith('/trades') && method === 'POST' && apiErr.code === 'REQUEST_TIMEOUT') {
          apiErr.isAmbiguous = true;
          apiErr.message = 'We could not confirm whether your trade was saved. Please check your journal before submitting again.';
        }
        throw apiErr;
      }

      const canRetry = !apiErr.isAborted && (
        apiErr.code === 'NETWORK_ERROR' ||
        apiErr.code === 'REQUEST_TIMEOUT' ||
        RETRYABLE_HTTP_STATUSES.has(apiErr.status)
      );

      if (!canRetry || attempt >= maxRetries) {
        throw apiErr;
      }

      lastError = apiErr;
      const retryAfterMs = apiErr.retryAfterSeconds > 0
        ? Math.min(MAX_RETRY_DELAY_MS, apiErr.retryAfterSeconds * 1000)
        : 0;
      const backoffMs = retryAfterMs || Math.min(MAX_RETRY_DELAY_MS, 400 * (2 ** attempt));
      attempt += 1;
      await sleep(backoffMs, options.signal);
    }
  }

  throw lastError || new ApiError('Request failed after retries.', { status: 0, code: 'NETWORK_ERROR' });
};

export const api = {
  // Auth (extended timeout to survive cold-start server wake-ups cleanly)
  login: (credentials) => request('/auth/login', { method: 'POST', timeoutMs: 45000, body: JSON.stringify(credentials) }),
  register: (userData) => request('/auth/register', { method: 'POST', timeoutMs: 45000, body: JSON.stringify(userData) }),
  demoLogin: () => request('/auth/demo', { method: 'POST', timeoutMs: 45000 }),
  socialLogin: (payload) => request('/auth/social', { method: 'POST', timeoutMs: 45000, body: JSON.stringify(payload) }),
  forgotPasswordSendOtp: (payload) => request('/auth/forgot-password/send-otp', { method: 'POST', body: JSON.stringify(payload) }),
  forgotPasswordVerifyOtp: (payload) => request('/auth/forgot-password/verify-otp', { method: 'POST', body: JSON.stringify(payload) }),
  forgotPasswordReset: (payload) => request('/auth/forgot-password/reset-password', { method: 'POST', body: JSON.stringify(payload) }),
  forgotPasswordResetWithPin: (payload) => request('/auth/forgot-password/reset-with-pin', { method: 'POST', body: JSON.stringify(payload) }),
  getMe: (options = {}) => request('/auth/me', options),
  logout: () => request('/auth/logout', { method: 'POST', timeoutMs: 5000 }),
  getLoginSessions: () => request('/auth/sessions'),
  revokeLoginSession: (sessionId) => request(`/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  logoutAllSessions: () => request('/auth/logout-all', { method: 'POST', timeoutMs: 5000 }),
  sendReauthOtp: () => request('/auth/reauthenticate/send-otp', { method: 'POST' }),
  reauthenticate: (payload) => request('/auth/reauthenticate', { method: 'POST', body: JSON.stringify(payload) }),
  changeSecurityPin: (payload) => request('/auth/security-pin', { method: 'PUT', body: JSON.stringify(payload) }),
  changePassword: (payload) => request('/auth/password', { method: 'PUT', body: JSON.stringify(payload) }),
  updateSettings: (payload) => {
    const body = (
      payload?.settings
      || payload?.name
      || payload?.dob
      || payload?.email
      || payload?.userId
      || payload?.tradingExperience
      || payload?.avatar !== undefined
      || payload?.securityPin !== undefined
      || payload?.newPin !== undefined
      || payload?.currentPin !== undefined
      || payload?.password !== undefined
      || payload?.newPassword !== undefined
      || payload?.currentPassword !== undefined
      || payload?.otp !== undefined
      || payload?.idToken !== undefined
    )
      ? payload
      : { settings: payload };
    return request('/auth/settings', { method: 'PUT', body: JSON.stringify(body) });
  },

  // Trades
  getTrades: (params = {}, options = {}) => {
    const cleanParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'undefined' && val !== 'null') {
        cleanParams.append(key, val);
      }
    });
    const query = cleanParams.toString();
    return request(`/trades${query ? `?${query}` : ''}`, options);
  },
  getAllTradesForExport: async (params = {}, options = {}) => {
    const pageSize = 2000;
    let page = 1;
    let all = [];
    let totalPages = 1;
    do {
      const res = await api.getTrades({ ...params, page, limit: pageSize }, { ...options, timeoutMs: 30000 });
      if (!res?.success || !Array.isArray(res.trades)) break;
      all = all.concat(res.trades);
      totalPages = Number(res.totalPages) || 1;
      page += 1;
    } while (page <= totalPages && page <= 50);
    return all;
  },
  getSuspectedDuplicates: (options = {}) => request('/trades/duplicates', options),
  getTradeById: (id, options = {}) => request(`/trades/${id}`, options),
  createTrade: (trade, options = {}) => {
    const idempotencyKey = options.idempotencyKey || trade?.clientRequestId;
    return request('/trades', {
      ...options,
      method: 'POST',
      idempotencyKey,
      body: JSON.stringify(trade)
    });
  },
  updateTrade: (id, trade) => request(`/trades/${id}`, { method: 'PUT', body: JSON.stringify(trade) }),
  deleteTrade: (id) => request(`/trades/${id}`, { method: 'DELETE' }),
  clearAllTrades: () => request('/trades', { method: 'DELETE' }),
  seedSampleTrades: () => request('/trades/seed', { method: 'POST' }),
  standardizeTrades: () => request('/trades/standardize', { method: 'POST' }),
  exportTradesCSV: () => request('/trades/export/csv', { responseType: 'text', timeoutMs: 30000 }),

  // Analytics
  getKPIs: (options = {}) => request('/analytics/kpis', options),
  getBreakdowns: (params = {}, options = {}) => {
    const isReqOpts = params && ('signal' in params || 'timeoutMs' in params || 'retry' in params);
    const queryParams = isReqOpts ? {} : (params || {});
    const reqOpts = isReqOpts ? params : options;
    const qs = new URLSearchParams(
      Object.entries(queryParams).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return request(`/analytics/breakdowns${qs ? `?${qs}` : ''}`, reqOpts);
  },
  getCalendarStats: (params = {}, options = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return request(`/analytics/calendar${qs ? `?${qs}` : ''}`, options);
  },
  getEarlyExits: (options = {}) => request('/analytics/early-exits', options),
  getEquityCurve: (options = {}) => request('/analytics/equity-curve', options),

  // Reviews
  getReviews: (params = {}, options = {}) => {
    const isReqOpts = params && ('signal' in params || 'timeoutMs' in params || 'retry' in params);
    const queryParams = isReqOpts ? {} : (params || {});
    const reqOpts = isReqOpts ? params : options;
    const qs = new URLSearchParams(
      Object.entries(queryParams).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return request(`/reviews${qs ? `?${qs}` : ''}`, reqOpts);
  },

  // Playbook
  getPlaybook: (options = {}) => request('/playbook', options),
  updatePlaybook: (data) => request('/playbook', { method: 'PUT', body: JSON.stringify(data) }),

  // AI Coach
  getRuleBasedCoach: (options = {}) => request('/ai/coach', options),
  askAiCoach: (payload, options = {}) => request('/ai/chat', { ...options, method: 'POST', timeoutMs: 25000, body: JSON.stringify(payload) }),
  getAiConversations: (options = {}) => request('/ai/conversations', options),
  getAiConversation: (id, options = {}) => request(`/ai/conversations/${id}`, options),
  deleteAiConversation: (id) => request(`/ai/conversations/${id}`, { method: 'DELETE' }),

  // MetaTrader 5 (MT5) Integration
  connectMT5CloudAccount: (payload) => request('/mt5/cloud/connect', { method: 'POST', timeoutMs: 25000, body: JSON.stringify(payload) }),
  getMT5Accounts: (options = {}) => request('/mt5/accounts', options),
  getMT5OpenPositions: (id, options = {}) => request(`/mt5/accounts/${id}/positions`, options),
  getMT5ConnectorConfig: (id, options = {}) => request(id ? `/mt5/accounts/${id}/connector-config` : '/mt5/connector-config', options),
  updateMT5Account: (id, payload) => request(`/mt5/accounts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  getMT5PendingJournals: (options = {}) => request('/mt5/pending-journals', options),
  updateMT5Journal: (id, payload) => request(`/mt5/positions/${id}/journal`, { method: 'POST', body: JSON.stringify(payload) }),
  linkMT5ManualTrade: (id, payload) => request(`/mt5/positions/${id}/link-trade`, { method: 'POST', body: JSON.stringify(payload) }),
  disconnectMT5Account: (id, deleteData = false) => request(`/mt5/accounts/${id}?deleteData=${deleteData}`, { method: 'DELETE' }),

  // Competition Leaderboard (Live Top 100 by Net Profit)
  getCompetitionLeaderboard: (params = {}, options = {}) => {
    const isReqOpts = params && ('signal' in params || 'timeoutMs' in params || 'retry' in params);
    const queryParams = isReqOpts ? {} : (params || {});
    const reqOpts = isReqOpts ? params : options;
    const qs = new URLSearchParams(
      Object.entries(queryParams).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return request(`/competition/leaderboard${qs ? `?${qs}` : ''}`, reqOpts);
  },

  // Health
  checkHealth: (options = {}) => request('/health', options),

  // Cloudinary Image Storage
  uploadImage: (base64OrDataUrl) => request('/upload/image', {
    method: 'POST',
    timeoutMs: 30000,
    body: JSON.stringify({ image: base64OrDataUrl })
  }),
  deleteUploadedImage: (publicId) => request('/upload/image', {
    method: 'DELETE',
    body: JSON.stringify({ publicId })
  }),

  // Feedback & Bug Reporting
  sendFeedback: (payload) => request('/feedback', { method: 'POST', body: JSON.stringify(payload) }),
  getFeedbacks: (options = {}) => request('/feedback', options),
  updateFeedbackStatus: (id, payload) => request(`/feedback/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteFeedback: (id) => request(`/feedback/${id}`, { method: 'DELETE' }),

  // Admin User Directory
  getAdminUsers: (options = {}) => request('/admin/users', options),
  getAdminUserDetails: (id, options = {}) => request(`/admin/users/${id}`, options),
  updateAdminUserRole: (id, role) => request(`/admin/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  deleteAdminUser: (id) => request(`/admin/users/${id}`, { method: 'DELETE' }),
  getAdminDeletedUsers: (options = {}) => request('/admin/deleted-users', options),
  getAdminDeletedUserDetails: (id, options = {}) => request(`/admin/deleted-users/${id}`, options),
  purgeAdminDeletedUser: (id) => request(`/admin/deleted-users/${id}`, { method: 'DELETE' }),

  // Self-service account deletion (requires mandatory 4-digit PIN)
  deleteOwnAccount: (payload) => request('/auth/account', {
    method: 'DELETE',
    body: JSON.stringify(payload)
  })
};
