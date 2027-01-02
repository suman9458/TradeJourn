import React, { useState, useEffect } from 'react';
import { Menu, X, Sun, Moon, ArrowRight, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { getAnalyticsConsent, setAnalyticsConsent, isAnalyticsEnabled } from '../../utils/analytics';

export const PublicLayout = ({
  children,
  currentPath = '/',
  onNavigate,
  theme = 'dark',
  onToggleTheme,
  isAuthenticated = false,
  onExploreDemo,
  demoLoading = false
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [consentState, setConsentState] = useState('decided');
  const [analyticsConfigured, setAnalyticsConfigured] = useState(false);

  useEffect(() => {
    setAnalyticsConfigured(isAnalyticsEnabled());
    setConsentState(getAnalyticsConsent());
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.documentElement.setAttribute('data-page-mode', 'public');
    return () => {
      document.documentElement.removeAttribute('data-page-mode');
    };
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [currentPath]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleLinkClick = (e, to) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setMobileMenuOpen(false);
    onNavigate(to);
  };

  const handleConsent = (decision) => {
    setAnalyticsConsent(decision);
    setConsentState(decision);
  };

  const navItems = [
    { label: 'Features', href: '/features' },
    { label: 'Analytics', href: '/trading-analytics' },
    { label: 'AI Coach', href: '/ai-trading-coach' },
    { label: 'How It Works', href: '/how-it-works' },
    { label: 'Resources', href: '/blog' },
    { label: 'FAQ', href: '/#faq' }
  ];

  return (
    <div className="pub-shell">
      <a href="#main-content" className="pub-skip-link">
        Skip to content
      </a>

      <header className="pub-header" role="banner">
        <div className="pub-container pub-nav-inner">
          <a
            href="/"
            className="pub-brand"
            onClick={(e) => handleLinkClick(e, '/')}
            aria-label="TradeJourn Home"
          >
            <img
              src="/logo.png"
              alt="TradeJourn logo"
              width="34"
              height="34"
              className="pub-brand-logo"
              decoding="async"
            />
            <span className="pub-brand-name">TradeJourn</span>
          </a>

          <nav className="pub-desktop-nav" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const isActive =
                item.href === '/blog'
                  ? currentPath.startsWith('/blog')
                  : currentPath === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  className={`pub-nav-link ${isActive ? 'active' : ''}`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="pub-nav-actions">
            {onToggleTheme && (
              <button
                type="button"
                className="pub-theme-btn"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {theme === 'dark' ? (
                  <Sun size={17} strokeWidth={2.2} className="pub-theme-icon sun" />
                ) : (
                  <Moon size={17} strokeWidth={2.2} className="pub-theme-icon moon" />
                )}
              </button>
            )}

            {isAuthenticated ? (
              <a
                href="/dashboard"
                onClick={(e) => handleLinkClick(e, '/dashboard')}
                className="pub-btn pub-btn-primary"
              >
                <LayoutDashboard size={15} />
                <span>Open Dashboard</span>
              </a>
            ) : (
              <>
                <a
                  href="/login"
                  onClick={(e) => handleLinkClick(e, '/login')}
                  className="pub-btn pub-btn-ghost pub-desktop-only"
                >
                  Login
                </a>
                <a
                  href="/signup"
                  onClick={(e) => handleLinkClick(e, '/signup')}
                  className="pub-btn pub-btn-primary pub-desktop-only"
                >
                  <span>Get Started</span>
                  <ArrowRight size={15} />
                </a>
              </>
            )}

            <button
              type="button"
              className="pub-mobile-toggle"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="pub-mobile-drawer"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div id="pub-mobile-drawer" className="pub-mobile-drawer">
            <nav className="pub-mobile-links" aria-label="Mobile Navigation">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleLinkClick(e, item.href)}
                  className="pub-mobile-link"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="pub-mobile-cta-group">
              {isAuthenticated ? (
                <a
                  href="/dashboard"
                  onClick={(e) => handleLinkClick(e, '/dashboard')}
                  className="pub-btn pub-btn-primary"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  Open Dashboard
                </a>
              ) : (
                <>
                  <a
                    href="/login"
                    onClick={(e) => handleLinkClick(e, '/login')}
                    className="pub-btn pub-btn-secondary"
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    Login
                  </a>
                  <a
                    href="/signup"
                    onClick={(e) => handleLinkClick(e, '/signup')}
                    className="pub-btn pub-btn-primary"
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    Get Started
                  </a>
                  {onExploreDemo && (
                    <button
                      type="button"
                      className="pub-btn pub-btn-ghost"
                      style={{ width: '100%', justifyContent: 'center' }}
                      disabled={demoLoading}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onExploreDemo();
                      }}
                    >
                      {demoLoading ? 'Launching Demo...' : 'Explore Live Demo'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="main-content" className="pub-main">
        {children}
      </main>

      <footer className="pub-footer" role="contentinfo">
        <div className="pub-container">
          <div className="pub-footer-grid">
            <div className="pub-footer-brand">
              <a
                href="/"
                className="pub-brand"
                onClick={(e) => handleLinkClick(e, '/')}
              >
                <img
                  src="/logo.png"
                  alt="TradeJourn logo"
                  width="32"
                  height="32"
                  className="pub-brand-logo"
                  loading="lazy"
                  decoding="async"
                />
                <span className="pub-brand-name">TradeJourn</span>
              </a>
              <p className="pub-footer-tagline">
                Structured trading journal, performance analytics, prop firm risk tracking, and AI-assisted execution review for Forex, crypto, stock, index, and commodity traders.
              </p>
              <div className="pub-footer-contact-pill">
                <ShieldCheck size={14} />
                <a href="mailto:support.tradejourn@gmail.com">support.tradejourn@gmail.com</a>
              </div>
            </div>

            <div className="pub-footer-col">
              <h4>Product</h4>
              <ul>
                <li><a href="/features" onClick={(e) => handleLinkClick(e, '/features')}>All Features</a></li>
                <li><a href="/trading-journal" onClick={(e) => handleLinkClick(e, '/trading-journal')}>Digital Trading Journal</a></li>
                <li><a href="/trading-analytics" onClick={(e) => handleLinkClick(e, '/trading-analytics')}>Trading Analytics</a></li>
                <li><a href="/ai-trading-coach" onClick={(e) => handleLinkClick(e, '/ai-trading-coach')}>AI Trading Coach</a></li>
                <li><a href="/how-it-works" onClick={(e) => handleLinkClick(e, '/how-it-works')}>How It Works</a></li>
              </ul>
            </div>

            <div className="pub-footer-col">
              <h4>Resources</h4>
              <ul>
                <li><a href="/blog" onClick={(e) => handleLinkClick(e, '/blog')}>Trading Blog</a></li>
                <li><a href="/blog/what-is-a-trading-journal-and-how-to-maintain-one" onClick={(e) => handleLinkClick(e, '/blog/what-is-a-trading-journal-and-how-to-maintain-one')}>Trading Journal Guide</a></li>
                <li><a href="/blog/how-to-calculate-your-trading-win-rate" onClick={(e) => handleLinkClick(e, '/blog/how-to-calculate-your-trading-win-rate')}>Win Rate Formula</a></li>
                <li><a href="/blog/how-to-calculate-risk-to-reward-ratio" onClick={(e) => handleLinkClick(e, '/blog/how-to-calculate-risk-to-reward-ratio')}>Risk-to-Reward Ratio</a></li>
                <li><a href="/blog/how-to-identify-overtrading-using-a-trading-journal" onClick={(e) => handleLinkClick(e, '/blog/how-to-identify-overtrading-using-a-trading-journal')}>Identify Overtrading</a></li>
              </ul>
            </div>

            <div className="pub-footer-col">
              <h4>Company &amp; Legal</h4>
              <ul>
                <li><a href="/about" onClick={(e) => handleLinkClick(e, '/about')}>About Us</a></li>
                <li><a href="/contact" onClick={(e) => handleLinkClick(e, '/contact')}>Contact Us</a></li>
                <li><a href="/privacy-policy" onClick={(e) => handleLinkClick(e, '/privacy-policy')}>Privacy Policy</a></li>
                <li><a href="/terms-and-conditions" onClick={(e) => handleLinkClick(e, '/terms-and-conditions')}>Terms &amp; Conditions</a></li>
                <li><a href="/risk-disclaimer" onClick={(e) => handleLinkClick(e, '/risk-disclaimer')}>Risk Disclaimer</a></li>
              </ul>
            </div>
          </div>

          <div className="pub-footer-bottom">
            <p>© {new Date().getFullYear()} TradeJourn. All rights reserved.</p>
            <p className="pub-footer-disclaimer">
              Recordkeeping and analytics software only — never personalized investment advice or guaranteed returns.
            </p>
          </div>
        </div>
      </footer>

      {analyticsConfigured && consentState === 'unset' && (
        <aside className="pub-consent-banner" role="dialog" aria-label="Analytics privacy preference">
          <p>
            TradeJourn can measure anonymous public page visits with Google Analytics. Private journal entries and trading records are never tracked.
          </p>
          <div className="pub-consent-actions">
            <button type="button" className="pub-btn pub-btn-ghost" onClick={() => handleConsent('denied')}>
              Decline
            </button>
            <button type="button" className="pub-btn pub-btn-primary" onClick={() => handleConsent('granted')}>
              Accept Analytics
            </button>
          </div>
        </aside>
      )}
    </div>
  );
};
