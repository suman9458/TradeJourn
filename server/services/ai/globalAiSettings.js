const mongoose = require('mongoose');
const User = require('../../models/User');
const { sanitizeUserSettings } = require('../../utils/logger');

const DEFAULT_GLOBAL_AI_MODEL = 'gemini-2.0-flash';
const DEFAULT_GLOBAL_AI_PROVIDER = 'gemini';
const CACHE_TTL_MS = 5000;

let cachedEntry = null;

function getCacheScope() {
  const conn = mongoose.connection;
  return `${conn?.name || 'default'}:${conn?.host || 'local'}:${conn?.port || ''}`;
}

function invalidateGlobalAiSettingsCache() {
  cachedEntry = null;
}

function seedGlobalAiSettingsCache({ aiModel, aiProvider, hasAdminConfig = true } = {}) {
  if (typeof aiModel === 'string' && aiModel.trim()) {
    cachedEntry = {
      scope: getCacheScope(),
      expiresAt: Date.now() + CACHE_TTL_MS,
      value: {
        aiModel: aiModel.trim(),
        aiProvider: typeof aiProvider === 'string' && aiProvider.trim()
          ? aiProvider.trim()
          : DEFAULT_GLOBAL_AI_PROVIDER,
        hasAdminConfig: Boolean(hasAdminConfig)
      }
    };
  }
}

/**
 * Resolves the active workspace AI model & provider chosen by the Admin.
 * All non-admin users automatically inherit this Admin-selected configuration.
 */
async function resolveGlobalAiSettings({ forceRefresh = false } = {}) {
  const isTestEnv = process.env.NODE_ENV === 'test';
  const scope = getCacheScope();
  const now = Date.now();

  if (!isTestEnv && !forceRefresh && cachedEntry && cachedEntry.scope === scope && now < cachedEntry.expiresAt) {
    return cachedEntry.value;
  }

  let resolved = {
    aiModel: DEFAULT_GLOBAL_AI_MODEL,
    aiProvider: DEFAULT_GLOBAL_AI_PROVIDER,
    hasAdminConfig: false
  };

  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    try {
      const admins = await User.find({ role: 'admin' })
        .select('settings updatedAt')
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean();

      const configuredAdmin = Array.isArray(admins)
        ? admins.find((admin) => typeof admin?.settings?.aiModel === 'string' && admin.settings.aiModel.trim())
        : null;

      if (configuredAdmin) {
        resolved = {
          aiModel: configuredAdmin.settings.aiModel.trim(),
          aiProvider: typeof configuredAdmin.settings?.aiProvider === 'string' && configuredAdmin.settings.aiProvider.trim()
            ? configuredAdmin.settings.aiProvider.trim()
            : DEFAULT_GLOBAL_AI_PROVIDER,
          hasAdminConfig: true
        };
      }
    } catch {
      // Fall back cleanly to default config if lookup encounters a transient DB error
    }
  }

  if (!isTestEnv) {
    cachedEntry = {
      scope,
      expiresAt: now + CACHE_TTL_MS,
      value: resolved
    };
  }

  return resolved;
}

/**
 * Returns sanitized user settings with non-admins inheriting the Admin-selected AI model.
 */
async function sanitizeSettingsWithGlobalAi(rawSettings, userRole, globalAiOverride = null) {
  const sanitized = sanitizeUserSettings(rawSettings);
  if (userRole === 'admin') {
    return sanitized;
  }

  const globalAi = globalAiOverride || await resolveGlobalAiSettings();
  if (globalAi && globalAi.hasAdminConfig) {
    sanitized.aiModel = globalAi.aiModel;
    sanitized.aiProvider = globalAi.aiProvider;
  } else {
    sanitized.aiModel = DEFAULT_GLOBAL_AI_MODEL;
    sanitized.aiProvider = DEFAULT_GLOBAL_AI_PROVIDER;
  }

  return sanitized;
}

module.exports = {
  DEFAULT_GLOBAL_AI_MODEL,
  DEFAULT_GLOBAL_AI_PROVIDER,
  invalidateGlobalAiSettingsCache,
  seedGlobalAiSettingsCache,
  resolveGlobalAiSettings,
  sanitizeSettingsWithGlobalAi
};
