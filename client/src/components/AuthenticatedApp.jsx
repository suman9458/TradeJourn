import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AlertTriangle, Bell, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { ModernPipsDashboard } from './ModernPipsDashboard';
import { CalendarView } from './CalendarView';
import { EquityChart } from './EquityChart';
import { AnalyticsView } from './AnalyticsView';
import { AICoachView } from './AICoachView';
import { ReviewsView } from './ReviewsView';
import { TradesTableView } from './TradesTableView';
import { MT5IntegrationView } from './MT5IntegrationView';
import { CompetitionView } from './CompetitionView';
import { QuickAddTradeModal } from './QuickAddTradeModal';
import { TradeAuditModal } from './tradeAudit/TradeAuditModal';
import { ResetDatasetModal } from './ResetDatasetModal';
import { ExportPDFModal } from './ExportPDFModal';
import { SettingsModal } from './SettingsModal';
import { ProfileModal } from './ProfileModal';
import { SetupPinModal } from './SetupPinModal';
import { FeedbackResponsesView } from './FeedbackResponsesView';
import { UserDetailsView } from './UserDetailsView';
import { FloatingFeedbackWidget } from './FloatingFeedbackWidget';
import { ErrorBoundary } from './ErrorBoundary';
import { api } from '../services/api';
import { exportTradeHistoryPDF } from '../utils/exportPDF';
import { getLocalTodayDateString } from '../utils/tradeClassification';
import {
  getReminderScopeKey,
  loadReminderSettings,
  isDeviceNotificationsSupported,
  getDeviceNotificationPermission,
  registerNotificationServiceWorker,
  requestDeviceNotificationPermission,
  consumePostSignupNotificationPrompt,
  isNotificationPromptDismissed,
  dismissNotificationPrompt
} from '../utils/reminderHelper';

const VALID_TABS = ['overview', 'calendar', 'charts', 'analytics', 'ai-coach', 'reviews', 'database', 'mt5', 'competition', 'settings', 'feedback-responses', 'user-details'];

const TAB_TITLES = {
  overview: 'TradeJourn Own Journal Book - Dashboard',
  calendar: 'TradeJourn Own Journal Book - Calendar',
  charts: 'TradeJourn Own Journal Book - Trajectory',
  analytics: 'TradeJourn Own Journal Book - Deep Analytics',
  'ai-coach': 'TradeJourn Own Journal Book - Ai Coach',
  reviews: 'TradeJourn Own Journal Book - Performance Reviews',
  database: 'TradeJourn Own Journal Book - Trades',
  mt5: 'TradeJourn Own Journal Book - MT5 Integration',
  competition: 'TradeJourn Own Journal Book - Competition',
  settings: 'TradeJourn Own Journal Book - Settings',
  'feedback-responses': 'TradeJourn Own Journal Book - Feedback Responses',
  'user-details': 'TradeJourn Own Journal Book - User Details'
};

export const AuthenticatedApp = ({ theme, toggleTheme }) => {
  const { user, token, loading } = useAuth();
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab && VALID_TABS.includes(tab)) {
        return tab;
      }
    }
    return 'overview';
  });

  // Modals & Navigation
  const [isAddTradeOpen, setIsAddTradeOpen] = useState(false);
  const [inspectedAddedTrade, setInspectedAddedTrade] = useState(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isExportPDFOpen, setIsExportPDFOpen] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSetupPinOpen, setIsSetupPinOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  // Data state
  const { showToast, isOnline } = useToast();
  const [stats, setStats] = useState(null);
  const [breakdowns, setBreakdowns] = useState(null);
  const [earlyExits, setEarlyExits] = useState(null);
  const [equityCurve, setEquityCurve] = useState([]);
  const [reviews, setReviews] = useState(null);
  const [recentTrades, setRecentTrades] = useState([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState(null);
  const [dashboardWarning, setDashboardWarning] = useState(null);
  const [securityIntegrityWarning, setSecurityIntegrityWarning] = useState(null);
  const [showNotifPermissionBanner, setShowNotifPermissionBanner] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const fetchSeqRef = useRef(0);
  const prevUserScopeRef = useRef(null);

  // Ensure private workspace pages apply noindex & clean title without mutating public routes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = TAB_TITLES[activeTab] || 'TradeJourn Own Journal Book';
    let robotsMeta = document.head.querySelector('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.setAttribute('name', 'robots');
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.setAttribute('content', 'noindex, nofollow');
  }, [activeTab]);

  // Auto-prompt to set 4-digit Security PIN on login or restart ONLY if genuinely not yet configured
  useEffect(() => {
    if (!loading && token && user) {
      const isDemo = user.role === 'demo' || user.isDemo || user.email === 'protrader@tradejourn.com';
      const userKey = user._id || user.id || user.userId || 'current_user';
      const localPinSet = localStorage.getItem(`tradejourn_pin_set_${userKey}`) === 'true';
      const isDismissed = localStorage.getItem(`tradejourn_pin_dismissed_${userKey}`) === 'true' ||
                          sessionStorage.getItem('tradejourn_dismissed_pin_prompt') === 'true';

      if (user.hasSecurityPin || localPinSet) {
        localStorage.setItem(`tradejourn_pin_set_${userKey}`, 'true');
        setIsSetupPinOpen(false);
        return;
      }

      if (!isDemo && !isDismissed) {
        const timer = setTimeout(() => {
          setIsSetupPinOpen(true);
        }, 700);
        return () => clearTimeout(timer);
      }
    }
  }, [loading, token, user?._id, user?.userId, user?.hasSecurityPin]);

  const handleCloseSetupPin = () => {
    const userKey = user?._id || user?.id || user?.userId || 'current_user';
    localStorage.setItem(`tradejourn_pin_dismissed_${userKey}`, 'true');
    sessionStorage.setItem('tradejourn_dismissed_pin_prompt', 'true');
    setIsSetupPinOpen(false);
  };

  // Register Service Worker & ask browser / phone APK notification permission after signup or first browser open
  useEffect(() => {
    if (loading || !token || !user) return undefined;
    let cancelled = false;
    const scopeKey = getReminderScopeKey(user);

    const evaluatePermissionPrompt = async () => {
      await registerNotificationServiceWorker();
      if (cancelled || !isDeviceNotificationsSupported()) return;

      const settings = loadReminderSettings(scopeKey);
      if (!settings.enabled) {
        if (!cancelled) setShowNotifPermissionBanner(false);
        return;
      }

      let perm = await getDeviceNotificationPermission();
      const justSignedUp = consumePostSignupNotificationPrompt(scopeKey);
      if (justSignedUp && perm === 'default') {
        perm = await requestDeviceNotificationPermission();
        window.dispatchEvent(new CustomEvent('tradejourn:notif-permission-updated'));
      }

      if (!cancelled) {
        const dismissed = isNotificationPromptDismissed(scopeKey);
        setShowNotifPermissionBanner(perm === 'default' && !dismissed);
      }
    };

    evaluatePermissionPrompt();

    const onPermSync = async () => {
      const perm = await getDeviceNotificationPermission();
      if (!cancelled && perm !== 'default') {
        setShowNotifPermissionBanner(false);
      }
    };
    window.addEventListener('tradejourn:notif-permission-updated', onPermSync);
    return () => {
      cancelled = true;
      window.removeEventListener('tradejourn:notif-permission-updated', onPermSync);
    };
  }, [loading, token, user]);

  const handleAllowNotifPermission = async () => {
    const perm = await requestDeviceNotificationPermission();
    window.dispatchEvent(new CustomEvent('tradejourn:notif-permission-updated'));
    setShowNotifPermissionBanner(false);
    if (perm === 'granted') {
      showToast('Browser & phone notifications enabled for your daily reminder.', 'success', {
        dedupeKey: 'notif-perm-granted'
      });
    } else if (perm === 'denied') {
      const scopeKey = getReminderScopeKey(user);
      dismissNotificationPrompt(scopeKey);
    }
  };

  const handleDismissNotifBanner = () => {
    dismissNotificationPrompt(getReminderScopeKey(user));
    setShowNotifPermissionBanner(false);
  };

  // Land on Add Trade modal when opening or clicking a daily reminder notification (Web, PWA, or Phone APK)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    let openTimer = null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add-trade') {
      params.delete('action');
      const cleaned = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', cleaned);
      openTimer = setTimeout(() => setIsAddTradeOpen(true), 120);
    }

    const onSwMessage = (event) => {
      if (event?.data?.type === 'OPEN_ADD_TRADE') {
        setIsAddTradeOpen(true);
      }
    };
    const swContainer = navigator?.serviceWorker;
    if (swContainer && typeof swContainer.addEventListener === 'function') {
      swContainer.addEventListener('message', onSwMessage);
    }

    let capListenerPromise = null;
    const localNotifs = window.Capacitor?.Plugins?.LocalNotifications;
    if (localNotifs && typeof localNotifs.addListener === 'function') {
      capListenerPromise = localNotifs.addListener('localNotificationActionPerformed', () => {
        setIsAddTradeOpen(true);
      });
    }

    return () => {
      if (openTimer) clearTimeout(openTimer);
      if (swContainer && typeof swContainer.removeEventListener === 'function') {
        swContainer.removeEventListener('message', onSwMessage);
      }
      if (capListenerPromise && typeof capListenerPromise.then === 'function') {
        capListenerPromise.then((handle) => handle?.remove?.()).catch(() => {});
      }
    };
  }, []);

  const clearCachedDashboardData = useCallback(() => {
    setStats(null);
    setBreakdowns(null);
    setEarlyExits(null);
    setEquityCurve([]);
    setReviews(null);
    setRecentTrades([]);
    setDashboardError(null);
    setDashboardWarning(null);
    setSecurityIntegrityWarning(null);
  }, []);

  // Ensure cached data never leaks across logouts or user account switches
  useEffect(() => {
    const currentScope = token ? (user?._id || user?.id || 'authenticated') : null;
    if (!currentScope) {
      prevUserScopeRef.current = null;
      clearCachedDashboardData();
      return;
    }
    if (prevUserScopeRef.current && prevUserScopeRef.current !== currentScope) {
      clearCachedDashboardData();
    }
    prevUserScopeRef.current = currentScope;
  }, [token, user?._id, user?.id, clearCachedDashboardData]);

  const fetchDashboardData = useCallback(async () => {
    if (!token) return;
    const seq = ++fetchSeqRef.current;
    setDashboardLoading(true);
    const todayDate = getLocalTodayDateString();

    try {
      const results = await Promise.allSettled([
        api.getKPIs(),
        api.getBreakdowns({ todayDate }),
        api.getEarlyExits(),
        api.getEquityCurve(),
        api.getReviews({ todayDate }),
        api.getTrades({ limit: 8, sortBy: 'date', order: 'desc', todayDate, includeFacets: 'false' })
      ]);

      if (seq !== fetchSeqRef.current || !localStorage.getItem('tradejourn_token')) return;

      const [kpiRes, breakdownRes, earlyRes, curveRes, reviewRes, recentRes] = results;
      let successCount = 0;

      let nextSecurityWarning = null;
      if (kpiRes.status === 'fulfilled' && kpiRes.value?.success) {
        setStats(kpiRes.value.stats);
        if (kpiRes.value?.integritySummary?.hasSecurityWarning) {
          nextSecurityWarning = kpiRes.value.integritySummary.warningMessage;
        }
        successCount += 1;
      }
      if (breakdownRes.status === 'fulfilled' && breakdownRes.value?.success) {
        setBreakdowns(breakdownRes.value.data);
        if (!nextSecurityWarning && breakdownRes.value?.integritySummary?.hasSecurityWarning) {
          nextSecurityWarning = breakdownRes.value.integritySummary.warningMessage;
        }
        successCount += 1;
      }
      if (earlyRes.status === 'fulfilled' && earlyRes.value?.success) {
        setEarlyExits(earlyRes.value.data);
        successCount += 1;
      }
      if (curveRes.status === 'fulfilled' && curveRes.value?.success) {
        setEquityCurve(Array.isArray(curveRes.value.curve) ? curveRes.value.curve : []);
        successCount += 1;
      }
      if (reviewRes.status === 'fulfilled' && reviewRes.value?.success) {
        setReviews(reviewRes.value.reviews);
        successCount += 1;
      }
      if (recentRes.status === 'fulfilled' && recentRes.value?.success) {
        setRecentTrades(Array.isArray(recentRes.value.trades) ? recentRes.value.trades : []);
        if (!nextSecurityWarning && recentRes.value?.integritySummary?.hasSecurityWarning) {
          nextSecurityWarning = recentRes.value.integritySummary.warningMessage;
        }
        successCount += 1;
      }
      setSecurityIntegrityWarning(nextSecurityWarning);

      if (successCount === results.length) {
        setDashboardError(null);
        setDashboardWarning(null);
      } else if (successCount === 0) {
        const firstErr = results.find((r) => r.status === 'rejected')?.reason;
        const friendlyMsg = firstErr?.code === 'NETWORK_ERROR'
          ? 'Unable to connect. Please check your internet connection.'
          : 'Unable to load dashboard data. Please try again.';

        if (!stats) {
          setDashboardError(friendlyMsg);
          setDashboardWarning(null);
        } else {
          setDashboardWarning('Unable to refresh dashboard data. Showing last loaded metrics.');
          setDashboardError(null);
        }

        if (isOnline && firstErr?.status !== 401 && !firstErr?.isAborted) {
          showToast({
            type: 'error',
            message: friendlyMsg,
            dedupeKey: 'dashboard-refresh-failed'
          });
        }
      } else {
        setDashboardError(null);
        setDashboardWarning('Some dashboard panels could not be refreshed right now. Showing last loaded data.');
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setDashboardLoading(false);
      }
    }
  }, [token, isOnline, showToast, stats]);

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  // History-aware dashboard tab switching (never pushes ?tab=overview onto public root)
  const handleTabChange = useCallback((nextTab, pushHistory = true) => {
    const valid = VALID_TABS.includes(nextTab) ? nextTab : 'overview';
    if (valid === activeTabRef.current) return;

    activeTabRef.current = valid;
    setActiveTab(valid);

    const url = new URL(window.location.href);
    if (valid === 'overview') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', valid);
    }

    const currentHistoryTab = window.history.state?.tab;
    if (pushHistory && currentHistoryTab !== valid) {
      window.history.pushState({ tab: valid }, '', url.toString());
    } else {
      window.history.replaceState({ tab: valid }, '', url.toString());
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialTabFromUrl = params.get('tab');
    const initialTab = (initialTabFromUrl && VALID_TABS.includes(initialTabFromUrl)) ? initialTabFromUrl : activeTab;

    // Preserve clean URL when on default overview unless another tab query exists
    if (initialTab !== 'overview') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', initialTab);
      window.history.replaceState({ tab: initialTab }, '', url.toString());
    }

    const handlePopState = (event) => {
      setIsAddTradeOpen(false);
      setIsResetModalOpen(false);
      setIsExportPDFOpen(false);
      setIsProfileOpen(false);
      setIsMobileNavOpen(false);

      const urlParams = new URLSearchParams(window.location.search);
      const targetTab = event.state?.tab || urlParams.get('tab') || 'overview';
      const valid = VALID_TABS.includes(targetTab) ? targetTab : 'overview';

      activeTabRef.current = valid;
      setActiveTab(valid);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [token, refreshKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onReconnect = () => {
      if (localStorage.getItem('tradejourn_token')) {
        setRefreshKey((k) => k + 1);
      }
    };
    window.addEventListener('network:reconnected', onReconnect);
    return () => window.removeEventListener('network:reconnected', onReconnect);
  }, []);

  const handleRefresh = () => {
    setRefreshKey(k => k + 1);
  };

  const handleConfirmReset = async () => {
    try {
      setIsResetting(true);
      await api.clearAllTrades();

      setRecentTrades([]);
      setEquityCurve([]);
      setStats({
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        breakEvenTrades: 0,
        winRate: 0,
        lossRate: 0,
        totalR: 0,
        avgR: 0,
        avgWin: 0,
        avgLoss: 0,
        profitFactor: 0,
        totalPips: 0,
        pipsGain: 0,
        loosePips: 0,
        avgPips: 0,
        bestTrade: 0,
        worstTrade: 0,
        currentWinStreak: 0,
        currentLossStreak: 0,
        maxWinStreak: 0,
        maxLossStreak: 0,
        aPlusWinRate: 0,
        earlyExitCount: 0,
        emotionalTradeCount: 0,
        disciplineScoreAverage: 0
      });
      setBreakdowns({ setups: [], sessions: [], biases: [], emotions: [], mistakes: [] });
      setEarlyExits({ earlyExits: [], breakdown: [] });
      setReviews({
        daily: { hasData: false, tradeCount: 0, message: 'No trades recorded yet for review.' },
        weekly: { hasData: false, tradeCount: 0, message: 'No trades recorded yet for review.' },
        monthly: { hasData: false, tradeCount: 0, message: 'No trades recorded yet for review.' },
        yearly: { hasData: false, tradeCount: 0, message: 'No trades recorded yet for review.' },
        matrices: null
      });

      setRefreshKey(k => k + 1);
      setIsResetModalOpen(false);
      showToast('Trading ledger reset successfully.', 'success', { dedupeKey: 'dataset-reset-ok' });
    } catch (err) {
      showToast(err.message || 'Failed to reset dataset. Please try again.', 'error', { dedupeKey: 'dataset-reset-err' });
    } finally {
      setIsResetting(false);
    }
  };

  const handleExecuteExportPDF = async (options) => {
    try {
      setIsGeneratingPDF(true);
      let tradesToExport = [];
      try {
        tradesToExport = await api.getAllTradesForExport({ sortBy: 'date', order: 'desc' });
      } catch (e) {
        console.warn('API paginated export failed:', e);
      }
      if (tradesToExport.length === 0 && Array.isArray(recentTrades) && recentTrades.length > 0) {
        tradesToExport = recentTrades;
      }

      exportTradeHistoryPDF({
        trades: tradesToExport || [],
        user,
        stats,
        options
      });
      setIsExportPDFOpen(false);
      showToast('PDF trade history exported.', 'success', { dedupeKey: 'pdf-export-ok' });
    } catch (err) {
      showToast(err.message || 'Could not generate PDF export. Please try again.', 'error', { dedupeKey: 'pdf-export-err' });
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  return (
    <div className="app-container">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        stats={stats}
        isOpen={isMobileNavOpen}
        onClose={() => setIsMobileNavOpen(false)}
      />

      <main className="main-wrapper">
        <Navbar
          onOpenAddTrade={() => setIsAddTradeOpen(true)}
          onExportPDF={() => setIsExportPDFOpen(true)}
          onToggleSidebar={() => setIsMobileNavOpen(prev => !prev)}
          onOpenProfile={() => setIsProfileOpen(true)}
          onOpenSettings={() => handleTabChange('settings')}
          onNavigateTab={handleTabChange}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

        {securityIntegrityWarning && (
          <div className="tj-data-banner tj-data-banner-error" role="alert">
            <div className="tj-data-banner-left">
              <AlertTriangle size={17} style={{ flexShrink: 0 }} />
              <span>{securityIntegrityWarning}</span>
            </div>
          </div>
        )}

        {(dashboardError || dashboardWarning) && (
          <div
            className={`tj-data-banner ${dashboardError ? 'tj-data-banner-error' : ''}`}
            role={dashboardError ? 'alert' : 'status'}
          >
            <div className="tj-data-banner-left">
              <AlertTriangle size={17} style={{ flexShrink: 0 }} />
              <span>{dashboardError || dashboardWarning}</span>
            </div>
            <button
              type="button"
              className="tj-data-banner-retry"
              onClick={fetchDashboardData}
              disabled={dashboardLoading}
            >
              <RefreshCw size={14} className={dashboardLoading ? 'spin' : ''} />
              <span>{dashboardLoading ? 'Retrying...' : 'Retry'}</span>
            </button>
          </div>
        )}

        {showNotifPermissionBanner && (
          <div className="tj-data-banner tj-notif-perm-banner" role="status">
            <div className="tj-data-banner-left">
              <Bell size={16} style={{ flexShrink: 0 }} />
              <span>Allow notifications on this browser &amp; phone APK so you never miss your daily trade journal reminder.</span>
            </div>
            <div className="tj-notif-banner-actions">
              <button
                type="button"
                className="tj-data-banner-retry tj-notif-allow-cta"
                onClick={handleAllowNotifPermission}
              >
                Allow
              </button>
              <button
                type="button"
                className="notif-header-icon-btn"
                onClick={handleDismissNotifBanner}
                aria-label="Dismiss notification permission prompt"
                title="Not now"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <ErrorBoundary key={activeTab} onReset={handleRefresh}>
          {activeTab === 'overview' && (
            <ModernPipsDashboard
              stats={stats}
              trades={recentTrades}
              recentTrades={recentTrades}
              breakdowns={breakdowns}
              curve={equityCurve}
              onOpenAddTrade={() => setIsAddTradeOpen(true)}
              onTradeUpdated={handleRefresh}
              onNavigateTab={handleTabChange}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              stats={stats}
              trades={recentTrades}
              recentTrades={recentTrades}
              breakdowns={breakdowns}
            />
          )}

          {activeTab === 'charts' && (
            <EquityChart curve={equityCurve} />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              stats={stats}
              breakdowns={breakdowns}
              trades={recentTrades}
              loading={dashboardLoading}
            />
          )}

          {activeTab === 'ai-coach' && (
            <AICoachView trades={recentTrades} />
          )}

          {activeTab === 'reviews' && (
            <ReviewsView
              reviews={reviews}
              trades={recentTrades}
              loading={dashboardLoading}
              onTradeUpdated={handleRefresh}
            />
          )}

          {activeTab === 'database' && (
            <div className="poppins-page">
              <TradesTableView
                initialTrades={recentTrades}
                onTradeDeleted={handleRefresh}
                onTradeUpdated={handleRefresh}
                title="Trades"
              />
            </div>
          )}

          {activeTab === 'mt5' && (
            <MT5IntegrationView trades={recentTrades} stats={stats} />
          )}

          {activeTab === 'competition' && (
            <CompetitionView refreshKey={refreshKey} theme={theme} />
          )}

          {activeTab === 'settings' && (
            <SettingsModal
              isPage
              isOpen
              onClearData={() => setIsResetModalOpen(true)}
            />
          )}

          {activeTab === 'feedback-responses' && (
            <FeedbackResponsesView theme={theme} />
          )}

          {activeTab === 'user-details' && (
            <UserDetailsView theme={theme} />
          )}
        </ErrorBoundary>
      </main>

      <FloatingFeedbackWidget
        activeTab={activeTab}
        onNavigateTab={handleTabChange}
        theme={theme}
      />

      <QuickAddTradeModal
        isOpen={isAddTradeOpen}
        onClose={() => setIsAddTradeOpen(false)}
        onTradeSaved={handleRefresh}
        onViewTrade={(createdTrade) => setInspectedAddedTrade(createdTrade)}
      />

      <TradeAuditModal
        trade={inspectedAddedTrade}
        user={user}
        onClose={() => setInspectedAddedTrade(null)}
        onTradeSynced={(updatedTrade) => {
          setInspectedAddedTrade(updatedTrade);
          handleRefresh();
        }}
      />

      <SetupPinModal
        isOpen={isSetupPinOpen}
        onClose={handleCloseSetupPin}
      />

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        onOpenSettings={() => {
          setIsProfileOpen(false);
          handleTabChange('settings');
        }}
      />

      <ResetDatasetModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirm={handleConfirmReset}
        loading={isResetting}
      />

      <ExportPDFModal
        isOpen={isExportPDFOpen}
        onClose={() => setIsExportPDFOpen(false)}
        onExport={handleExecuteExportPDF}
        loading={isGeneratingPDF}
        totalTradesCount={stats?.totalTrades ?? recentTrades.length}
      />
    </div>
  );
};

export default AuthenticatedApp;
