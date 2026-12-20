import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { Sidebar } from './components/Sidebar';
import { Navbar } from './components/Navbar';
import { TopTradingHero } from './components/TopTradingHero';
import { ModernPipsDashboard } from './components/ModernPipsDashboard';
import { KPICards } from './components/KPICards';
import { SummaryCards } from './components/SummaryCards';
import { EquityChart } from './components/EquityChart';
import { AnalyticsView } from './components/AnalyticsView';
import { AICoachView } from './components/AICoachView';
import { ReviewsView } from './components/ReviewsView';
import { GoalsView } from './components/GoalsView';
import { TradesTableView } from './components/TradesTableView';
import { MT5IntegrationView } from './components/MT5IntegrationView';
import { QuickAddTradeModal } from './components/QuickAddTradeModal';
import { ResetDatasetModal } from './components/ResetDatasetModal';
import { ExportPDFModal } from './components/ExportPDFModal';
import { AuthModal } from './components/AuthModal';
import { AuthPage } from './components/AuthPage';
import { SettingsModal } from './components/SettingsModal';
import { SetupPinModal } from './components/SetupPinModal';
import { FeedbackResponsesView } from './components/FeedbackResponsesView';
import { UserDetailsView } from './components/UserDetailsView';
import { FloatingFeedbackWidget } from './components/FloatingFeedbackWidget';
import { ErrorBoundary } from './components/ErrorBoundary';
import { api } from './services/api';
import { exportTradeHistoryPDF } from './utils/exportPDF';
import { getLocalTodayDateString } from './utils/tradeClassification';

const VALID_TABS = ['overview', 'charts', 'analytics', 'ai-coach', 'reviews', 'goals', 'database', 'mt5', 'feedback-responses', 'user-details'];

const TAB_TITLES = {
  overview: 'TradeJourn - Command Overview',
  charts: 'TradeJourn - Pips & Profit Trajectory',
  analytics: 'TradeJourn - Deep Analytics',
  'ai-coach': 'TradeJourn - AI Trading Coach',
  reviews: 'TradeJourn - Performance Reviews',
  goals: 'TradeJourn - Prop Goals & Milestones',
  database: 'TradeJourn - Database Ledger',
  mt5: 'TradeJourn - MT5 Integration',
  'feedback-responses': 'TradeJourn - Feedback Responses',
  'user-details': 'TradeJourn - User Details'
};

const DashboardContent = () => {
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
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isExportPDFOpen, setIsExportPDFOpen] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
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
  const [refreshKey, setRefreshKey] = useState(0);
  const fetchSeqRef = useRef(0);
  const prevUserScopeRef = useRef(null);

  // Global Theme State: dark | light
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('theme')) return params.get('theme');
    }
    return localStorage.getItem('tradejourn_theme') || 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tradejourn_theme', theme);
  }, [theme]);

  // Auto-prompt to set 4-digit Security PIN on login or restart ONLY if genuinely not yet configured
  useEffect(() => {
    if (!loading && token && user) {
      const isDemo = user.role === 'demo' || user.isDemo || user.email === 'protrader@tradejourn.com';
      const userKey = user._id || user.id || user.userId || 'current_user';
      const localPinSet = localStorage.getItem(`tradejourn_pin_set_${userKey}`) === 'true';
      const isDismissed = localStorage.getItem(`tradejourn_pin_dismissed_${userKey}`) === 'true' ||
                          sessionStorage.getItem('tradejourn_dismissed_pin_prompt') === 'true';

      // If user has already configured PIN in DB or local record, record it permanently and DO NOT pop up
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
    if (user) {
      const userKey = user._id || user.id || user.userId || 'current_user';
      localStorage.setItem(`tradejourn_pin_dismissed_${userKey}`, 'true');
    }
    sessionStorage.setItem('tradejourn_dismissed_pin_prompt', 'true');
    setIsSetupPinOpen(false);
  };

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  const clearCachedDashboardData = useCallback(() => {
    setStats(null);
    setBreakdowns(null);
    setEarlyExits(null);
    setEquityCurve([]);
    setReviews(null);
    setRecentTrades([]);
    setDashboardError(null);
    setDashboardWarning(null);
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
        api.getTrades({ limit: 8, sortBy: 'date', order: 'desc', todayDate })
      ]);

      // Ignore superseded responses or post-logout state
      if (seq !== fetchSeqRef.current || !localStorage.getItem('tradejourn_token')) return;

      const [kpiRes, breakdownRes, earlyRes, curveRes, reviewRes, recentRes] = results;
      let successCount = 0;

      if (kpiRes.status === 'fulfilled' && kpiRes.value?.success) {
        setStats(kpiRes.value.stats);
        successCount += 1;
      }
      if (breakdownRes.status === 'fulfilled' && breakdownRes.value?.success) {
        setBreakdowns(breakdownRes.value.data);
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
        successCount += 1;
      }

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

  // History-aware navigation handler (supports browser Back / Forward on a single click)
  const handleTabChange = useCallback((nextTab, pushHistory = true) => {
    const valid = VALID_TABS.includes(nextTab) ? nextTab : 'overview';
    if (valid === activeTabRef.current) return;

    activeTabRef.current = valid;
    setActiveTab(valid);

    const url = new URL(window.location.href);
    url.searchParams.set('tab', valid);

    // Prevent duplicate consecutive entries in history
    const currentHistoryTab = window.history.state?.tab;
    if (pushHistory && currentHistoryTab !== valid) {
      window.history.pushState({ tab: valid }, '', url.toString());
    } else {
      window.history.replaceState({ tab: valid }, '', url.toString());
    }

    document.title = TAB_TITLES[valid] || 'TradeJourn';
  }, []);

  // Synchronize browser history and listen for Back / Forward (popstate) events
  useEffect(() => {
    // 1. Sync initial history entry on first load so Back button has an anchor state
    const params = new URLSearchParams(window.location.search);
    const initialTabFromUrl = params.get('tab');
    const initialTab = (initialTabFromUrl && VALID_TABS.includes(initialTabFromUrl)) ? initialTabFromUrl : activeTab;
    const url = new URL(window.location.href);
    url.searchParams.set('tab', initialTab);
    window.history.replaceState({ tab: initialTab }, '', url.toString());
    document.title = TAB_TITLES[initialTab] || 'TradeJourn';

    // 2. Handle popstate when user clicks browser Back / Forward or mouse Back button
    const handlePopState = (event) => {
      // Dismiss any open modal overlays
      setIsAddTradeOpen(false);
      setIsResetModalOpen(false);
      setIsExportPDFOpen(false);
      setIsSettingsOpen(false);
      setIsAuthOpen(false);
      setIsMobileNavOpen(false);

      const urlParams = new URLSearchParams(window.location.search);
      const targetTab = event.state?.tab || urlParams.get('tab') || 'overview';
      const valid = VALID_TABS.includes(targetTab) ? targetTab : 'overview';

      activeTabRef.current = valid;
      setActiveTab(valid);
      document.title = TAB_TITLES[valid] || 'TradeJourn';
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

      // Immediately reset client-side dataset state to 0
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
        daily: { hasData: false, message: 'No trades recorded yet for review.' },
        weekly: { hasData: false, message: 'No trades recorded yet for review.' },
        monthly: { hasData: false, message: 'No trades recorded yet for review.' }
      });

      // Sync across dashboard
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

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg-core)' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="spin" style={{ width: '40px', height: '40px', border: '3px solid rgba(0, 245, 155, 0.15)', borderTopColor: 'var(--profit)', borderRadius: '50%', margin: '0 auto 16px' }} />
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', letterSpacing: '0.1em', fontWeight: '700' }}>
            CONNECTING TO INSTITUTIONAL LEDGER...
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return <AuthPage onDemoAccess={fetchDashboardData} theme={theme} onToggleTheme={toggleTheme} />;
  }

  return (
    <div className="app-container">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        stats={stats}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        isOpen={isMobileNavOpen}
        onClose={() => setIsMobileNavOpen(false)}
      />

      <main className="main-wrapper">
        <Navbar
          onOpenAddTrade={() => setIsAddTradeOpen(true)}
          onExportPDF={() => setIsExportPDFOpen(true)}
          onRefresh={() => setIsResetModalOpen(true)}
          onResetDataset={() => setIsResetModalOpen(true)}
          onToggleSidebar={() => setIsMobileNavOpen(prev => !prev)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenAuth={() => setIsAuthOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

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

          {activeTab === 'charts' && (
            <EquityChart curve={equityCurve} />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView breakdowns={breakdowns} trades={recentTrades} />
          )}

          {activeTab === 'ai-coach' && (
            <AICoachView trades={recentTrades} />
          )}

          {activeTab === 'reviews' && (
            <ReviewsView reviews={reviews} trades={recentTrades} />
          )}


          {activeTab === 'goals' && (
            <GoalsView stats={stats} trades={recentTrades} />
          )}

          {activeTab === 'database' && (
            <div className="poppins-page">
              <TradesTableView
                initialTrades={recentTrades}
                onTradeDeleted={handleRefresh}
                onTradeUpdated={handleRefresh}
                title="Database Views & Complete Trade Ledger"
              />
            </div>
          )}

          {activeTab === 'mt5' && (
            <MT5IntegrationView trades={recentTrades} stats={stats} />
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
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      <SetupPinModal
        isOpen={isSetupPinOpen}
        onClose={handleCloseSetupPin}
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

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CurrencyProvider>
          <DashboardContent />
        </CurrencyProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
