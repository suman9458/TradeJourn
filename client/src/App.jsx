import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { PublicRouter } from './components/public/PublicRouter';
import { SeoHead } from './seo/SeoHead';
import { normalizePathname } from './seo/seoHelpers';
import { initializeAnalyticsIfConsented, trackPublicPageView } from './utils/analytics';
import './styles/public.css';

// Code-split heavy authenticated dashboard, PDF, chart, and auth image bundles away from public landing pages
const LazyAuthenticatedApp = lazy(() => import('./components/AuthenticatedApp'));
const LazyAuthPage = lazy(() => import('./components/AuthPage').then((mod) => ({ default: mod.AuthPage })));

const WorkspaceFallback = ({ label = 'LOADING TRADEJOURN...' }) => (
  <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg-core)' }}>
    <div style={{ textAlign: 'center' }}>
      <div
        className="spin"
        style={{
          width: '40px',
          height: '40px',
          border: '3px solid rgba(0, 245, 155, 0.15)',
          borderTopColor: 'var(--profit)',
          borderRadius: '50%',
          margin: '0 auto 16px'
        }}
      />
      <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', letterSpacing: '0.1em', fontWeight: '700' }}>
        {label}
      </p>
    </div>
  </div>
);

const AppShell = () => {
  const { token, loading, demoLogin } = useAuth();
  const { showToast } = useToast();

  const [currentUrl, setCurrentUrl] = useState(() => {
    if (typeof window !== 'undefined') {
      return `${window.location.pathname}${window.location.search}${window.location.hash}`;
    }
    return '/';
  });

  const [demoLoading, setDemoLoading] = useState(false);

  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('theme')) return params.get('theme');
      return localStorage.getItem('tradejourn_theme') || 'dark';
    }
    return 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('tradejourn_theme', theme);
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPopState = () => {
      setCurrentUrl(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((target) => {
    if (typeof window === 'undefined' || !target) return;
    const [rawPathAndSearch, hashPart] = String(target).split('#');
    const nextUrl = rawPathAndSearch || '/';
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== nextUrl || hashPart) {
      window.history.pushState({}, '', target);
    }
    setCurrentUrl(target);

    if (hashPart) {
      setTimeout(() => {
        const el = document.getElementById(hashPart);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const pathname = normalizePathname(currentUrl);

  // Initialize optional analytics strictly if configured & consented, tracking public routes only
  useEffect(() => {
    if (!initializeAnalyticsIfConsented()) return;
    if (!token && pathname !== '/dashboard') {
      trackPublicPageView(pathname);
    }
  }, [pathname, token]);

  const handleExploreDemo = useCallback(async () => {
    if (demoLoading) return;
    setDemoLoading(true);
    try {
      await demoLogin();
      navigate('/dashboard');
    } catch (err) {
      showToast(err?.message || 'Unable to open live demo right now. Please try again.', 'error', {
        dedupeKey: 'landing-demo-err'
      });
    } finally {
      setDemoLoading(false);
    }
  }, [demoLoading, demoLogin, navigate, showToast]);

  // Redirect already-authenticated sessions away from auth-only screens seamlessly
  useEffect(() => {
    if (!loading && token && (pathname === '/login' || pathname === '/signup')) {
      navigate('/dashboard');
    }
  }, [loading, token, pathname, navigate]);

  const isAuthPath = pathname === '/login' || pathname === '/signup';
  const isWorkspacePath = pathname === '/dashboard' || (pathname === '/' && Boolean(token));

  if (loading && (isWorkspacePath || isAuthPath)) {
    return <WorkspaceFallback label="CONNECTING TO INSTITUTIONAL LEDGER..." />;
  }

  // Authenticated Workspace on / or /dashboard (preserves complete existing experience)
  if (token && isWorkspacePath) {
    return (
      <Suspense fallback={<WorkspaceFallback label="LOADING WORKSPACE..." />}>
        <LazyAuthenticatedApp theme={theme} toggleTheme={toggleTheme} />
      </Suspense>
    );
  }

  // Standalone Auth Routes (/login, /signup) + protected /dashboard fallback for logged-out visitors
  if (!token && (isAuthPath || pathname === '/dashboard')) {
    const mode = pathname === '/signup' ? 'register' : 'login';
    const seoRoute = isAuthPath ? pathname : '/dashboard';
    return (
      <>
        <SeoHead pathname={seoRoute} indexable={false} />
        <Suspense fallback={<WorkspaceFallback label="LOADING SIGN IN..." />}>
          <LazyAuthPage
            initialMode={mode}
            onDemoAccess={() => navigate('/dashboard')}
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigate={navigate}
          />
        </Suspense>
      </>
    );
  }

  // Public Marketing, Features, Blog, Legal & 404 Website (works both before login & when authenticated user browses docs)
  return (
    <PublicRouter
      currentPath={pathname}
      onNavigate={navigate}
      theme={theme}
      onToggleTheme={toggleTheme}
      isAuthenticated={Boolean(token)}
      onExploreDemo={handleExploreDemo}
      demoLoading={demoLoading}
    />
  );
};

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <CurrencyProvider>
          <AppShell />
        </CurrencyProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
