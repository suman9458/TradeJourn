import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bot,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Layers,
  LayoutDashboard,
  Maximize2,
  Play,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X
} from 'lucide-react';
import {
  DEMO_TRADES,
  LANDING_FAQS,
  computeDemoMetrics
} from '../../data/demoLandingData';

const HERO_TABS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    caption: 'Live Equity Curve, KPIs & Win Rate',
    pathLabel: 'tradejourn.com/dashboard',
    getSrc: (mode) => `/showcase/dashboard-${mode}.webp`,
    alt: 'TradeJourn trading dashboard showing net profit, equity curve, win rate donut chart, and monthly performance'
  },
  {
    id: 'analytics',
    label: 'Deep Analytics',
    icon: BarChart3,
    caption: 'Setup Quality, Sessions & Emotional Matrix',
    pathLabel: 'tradejourn.com/analytics',
    getSrc: (mode) => `/showcase/analytics-${mode}.webp`,
    alt: 'TradeJourn deep analytics showing Setup Quality grades A to D, Session win rates, Weekdays bar chart, and Market Bias'
  },
  {
    id: 'calendar',
    label: 'P&L Calendar',
    icon: CalendarDays,
    caption: 'Day-by-Day Heatmap & Weekly Totals',
    pathLabel: 'tradejourn.com/calendar',
    getSrc: (mode) => `/showcase/calendar-${mode}.webp`,
    alt: 'TradeJourn interactive P&L trading calendar showing daily profit heatmaps and weekly performance summaries'
  },
  {
    id: 'coach',
    label: 'AI Coach',
    icon: Bot,
    caption: 'Personalized Trade & Mistake Audits',
    pathLabel: 'tradejourn.com/ai-coach',
    getSrc: (mode) => `/showcase/aicoach-${mode}.webp`,
    alt: 'TradeJourn AI Trading Coach analyzing A vs C setup expectancy and behavioral capital leaks'
  }
];

const BENTO_CARDS = [
  {
    id: 'addtrade',
    badge: '3-Step Guided Entry',
    title: 'Log Trades in Under 20 Seconds',
    description: 'Capture instrument, side, session, A/B/C/D rating, and planned Risk-to-Reward inside a clean, distraction-free workflow.',
    linkLabel: 'See 3-step workflow',
    linkPath: '/how-it-works',
    getSrc: (mode) => `/showcase/addtrade-${mode}.webp`,
    alt: 'TradeJourn 3-step Add Trade modal showing instrument selector, BUY or SELL toggle, session detection, and A B C D setup ratings'
  },
  {
    id: 'audit',
    badge: 'Tamper-Verified Ledger',
    title: 'Audit Every Trade With Complete Context',
    description: 'Inspect net R-multiple, discipline score out of 100, entry triggers, annotated candlestick charts, and structured lesson notes.',
    linkLabel: 'Explore journal tools',
    linkPath: '/trading-journal',
    getSrc: (mode) => `/showcase/audit-${mode}.webp`,
    alt: 'TradeJourn Trade Audit modal showing XAUUSD BUY trade summary, discipline ring score, setup emotion badge, and technical chart preview'
  }
];

const CAPABILITY_PILLS = [
  {
    icon: UploadCloud,
    title: 'MT5 Auto-Sync & CSV',
    text: 'Sync live or funded MT5 terminals automatically or import broker history cleanly.',
    path: '/features'
  },
  {
    icon: Layers,
    title: 'Setup A–D Expectancy',
    text: 'Compare setup grades, sessions, pairs, and weekdays to scale your proven edge.',
    path: '/trading-analytics'
  },
  {
    icon: Bot,
    title: 'Behavioral AI Audits',
    text: 'Pinpoint revenge trades, early exits, and emotional leaks directly from journal data.',
    path: '/ai-trading-coach'
  },
  {
    icon: ShieldCheck,
    title: 'Cryptographic Integrity',
    text: 'HMAC-verified trade records, discipline audits, and encrypted profile security.',
    path: '/about'
  }
];

const COMPACT_WORKFLOW = [
  {
    num: '01',
    title: 'Log or Auto-Sync Trades',
    text: 'Connect MT5 terminals or capture executions in 3 fast steps with screenshots and emotions.'
  },
  {
    num: '02',
    title: 'Spot Hidden Leaks Fast',
    text: 'Break down win rate, R-multiples, sessions, and mistake costs in interactive charts.'
  },
  {
    num: '03',
    title: 'Compound Your Best Edge',
    text: 'Turn weekly AI reviews and A-grade setup data into repeatable daily discipline.'
  }
];

export const LandingPage = ({
  onNavigate,
  onExploreDemo,
  demoLoading = false,
  theme = 'dark'
}) => {
  const mode = theme === 'light' ? 'light' : 'dark';
  const [heroTabId, setHeroTabId] = useState('dashboard');
  const [openFaqIdx, setOpenFaqIdx] = useState(0);
  const [showAllFaqs, setShowAllFaqs] = useState(false);
  const [lightboxShot, setLightboxShot] = useState(null);

  const demoMetrics = useMemo(() => computeDemoMetrics(DEMO_TRADES), []);
  const activeHeroTab = useMemo(
    () => HERO_TABS.find((t) => t.id === heroTabId) || HERO_TABS[0],
    [heroTabId]
  );

  const visibleFaqs = showAllFaqs ? LANDING_FAQS : LANDING_FAQS.slice(0, 5);

  useEffect(() => {
    if (!lightboxShot) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setLightboxShot(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxShot]);

  const handleNav = (e, path) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="pub-landing pub-hv2-root">
      {/* 1. ATMOSPHERIC HERO + LIVE SCREENSHOT STAGE */}
      <section className="pub-hv2-hero">
        <div className="pub-hv2-hero-glow" aria-hidden="true" />
        <div className="pub-hv2-hero-grid-bg" aria-hidden="true" />

        <div className="pub-container pub-hv2-hero-layout">
          <div className="pub-hv2-hero-copy">
            <div className="pub-hv2-eyebrow">
              <Sparkles size={14} aria-hidden="true" />
              <span>Trading Journal, Deep Analytics &amp; AI Coach</span>
            </div>

            <h1 className="pub-hero-h1 pub-hv2-h1">Turn Every Trade Into a Lesson.</h1>

            <p className="pub-hv2-hero-desc">
              Log executions cleanly, audit discipline across sessions and setups, and spot the exact behavioral leaks costing you money — all in one fast workspace.
            </p>

            <div className="pub-hero-actions pub-hv2-hero-actions">
              <a
                href="/signup"
                onClick={(e) => handleNav(e, '/signup')}
                className="pub-btn pub-btn-primary pub-hv2-cta-primary"
              >
                <span>Start Free Journal</span>
                <ArrowRight size={16} />
              </a>
              <button
                type="button"
                className="pub-btn pub-btn-outline pub-hv2-cta-secondary"
                onClick={onExploreDemo}
                disabled={demoLoading}
              >
                <Play size={15} />
                <span>{demoLoading ? 'Opening Demo...' : 'Explore Live Demo'}</span>
              </button>
            </div>

            <div className="pub-hv2-trust-pills" aria-label="Platform capabilities">
              <span>
                <CheckCircle2 size={14} aria-hidden="true" />
                MT5 Auto-Sync &amp; CSV
              </span>
              <span>
                <CheckCircle2 size={14} aria-hidden="true" />
                {demoMetrics.totalTrades}+ Demo Metrics Live
              </span>
              <span>
                <CheckCircle2 size={14} aria-hidden="true" />
                Dark &amp; Light Modes
              </span>
            </div>
          </div>

          {/* RIGHT: Interactive Real-Page Browser Stage */}
          <div className="pub-hv2-stage-wrap">
            <div className="pub-hv2-stage-aura" aria-hidden="true" />
            <div className="pub-hv2-stage-card">
              <div className="pub-hv2-browser-bar">
                <div className="pub-hv2-window-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="pub-hv2-url-pill mono">{activeHeroTab.pathLabel}</div>
                <button
                  type="button"
                  className="pub-hv2-zoom-btn"
                  onClick={() => setLightboxShot(activeHeroTab)}
                  aria-label={`Expand ${activeHeroTab.label} preview`}
                  title="Inspect full view"
                >
                  <Maximize2 size={14} />
                </button>
              </div>

              <div className="pub-hv2-stage-tabs" role="tablist" aria-label="TradeJourn live screen views">
                {HERO_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = tab.id === activeHeroTab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`pub-hv2-stage-tab ${active ? 'is-active' : ''}`}
                      onClick={() => setHeroTabId(tab.id)}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="pub-hv2-shot-trigger"
                onClick={() => setLightboxShot(activeHeroTab)}
                aria-label={`Open full preview of ${activeHeroTab.label}`}
              >
                <img
                  src={activeHeroTab.getSrc(mode)}
                  alt={activeHeroTab.alt}
                  width="1800"
                  height="1125"
                  className="pub-hv2-shot-img"
                  loading="eager"
                  fetchPriority="high"
                  decoding="sync"
                />
                <span className="pub-hv2-shot-caption">
                  <span>{activeHeroTab.caption}</span>
                  <Maximize2 size={13} aria-hidden="true" />
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. REAL PRODUCT BENTO SHOWCASE */}
      <section className="pub-hv2-section">
        <div className="pub-container">
          <div className="pub-hv2-section-head">
            <span className="pub-section-label">Inside the Platform</span>
            <h2>Designed Around Fast Logging and Honest Execution Reviews</h2>
          </div>

          <div className="pub-hv2-bento-grid">
            {BENTO_CARDS.map((card) => (
              <article key={card.id} className="pub-hv2-bento-card">
                <div className="pub-hv2-bento-top">
                  <span className="pub-hv2-bento-badge">{card.badge}</span>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                </div>

                <button
                  type="button"
                  className="pub-hv2-bento-frame"
                  onClick={() => setLightboxShot(card)}
                  aria-label={`Enlarge ${card.title} screenshot`}
                >
                  <img
                    src={card.getSrc(mode)}
                    alt={card.alt}
                    width="1800"
                    height="1125"
                    className="pub-hv2-bento-img"
                    loading="eager"
                    decoding="sync"
                  />
                </button>

                <div className="pub-hv2-bento-foot">
                  <a
                    href={card.linkPath}
                    onClick={(e) => handleNav(e, card.linkPath)}
                    className="pub-inline-link"
                  >
                    <span>{card.linkLabel}</span>
                    <ArrowRight size={14} />
                  </a>
                </div>
              </article>
            ))}
          </div>

          <div className="pub-hv2-cap-strip">
            {CAPABILITY_PILLS.map((cap) => {
              const Icon = cap.icon;
              return (
                <a
                  key={cap.title}
                  href={cap.path}
                  onClick={(e) => handleNav(e, cap.path)}
                  className="pub-hv2-cap-card"
                >
                  <div className="pub-hv2-cap-icon">
                    <Icon size={17} aria-hidden="true" />
                  </div>
                  <div className="pub-hv2-cap-body">
                    <strong>{cap.title}</strong>
                    <p>{cap.text}</p>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. COMPACT 3-STEP DAILY WORKFLOW */}
      <section className="pub-hv2-section pub-hv2-section-tinted">
        <div className="pub-container">
          <div className="pub-hv2-workflow-wrap">
            <div className="pub-hv2-workflow-header">
              <div>
                <span className="pub-section-label">Your Daily Habit Loop</span>
                <h2>From Raw Executions to Consistent Discipline in Three Steps</h2>
              </div>
              <a
                href="/how-it-works"
                onClick={(e) => handleNav(e, '/how-it-works')}
                className="pub-btn pub-btn-ghost"
              >
                <span>See full walkthrough</span>
                <ArrowRight size={15} />
              </a>
            </div>

            <div className="pub-hv2-steps-row">
              {COMPACT_WORKFLOW.map((step) => (
                <article key={step.num} className="pub-hv2-step-card">
                  <span className="pub-hv2-step-num mono">{step.num}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. STREAMLINED FAQ */}
      <section id="faq" className="pub-hv2-section">
        <div className="pub-container pub-faq-wrap">
          <div className="pub-hv2-faq-head">
            <span className="pub-section-label">Frequently Asked Questions</span>
            <h2>Quick Answers Before You Start</h2>
          </div>

          <div className="pub-faq-list">
            {visibleFaqs.map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={faq.question} className={`pub-faq-item ${isOpen ? 'open' : ''}`}>
                  <button
                    type="button"
                    className="pub-faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                  >
                    <span>{faq.question}</span>
                    <ChevronDown size={18} className="pub-faq-chevron" />
                  </button>
                  {isOpen && (
                    <div className="pub-faq-panel">
                      <p>{faq.answer}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {LANDING_FAQS.length > 5 && (
            <div className="pub-hv2-faq-more">
              <button
                type="button"
                className="pub-btn pub-btn-ghost"
                onClick={() => setShowAllFaqs((prev) => !prev)}
              >
                {showAllFaqs ? 'Show fewer questions' : `View all ${LANDING_FAQS.length} questions`}
              </button>
            </div>
          )}

          <p className="pub-hv2-faq-support">
            Still have questions? Email{' '}
            <a href="mailto:support.tradejourn@gmail.com" className="pub-inline-link">
              support.tradejourn@gmail.com
            </a>
          </p>
        </div>
      </section>

      {/* 5. GRADIENT FINAL CTA */}
      <section className="pub-hv2-cta-band">
        <div className="pub-container">
          <div className="pub-hv2-final-card">
            <div className="pub-hv2-final-glow" aria-hidden="true" />
            <div className="pub-hv2-final-copy">
              <span className="pub-hv2-final-tag">Ready to Build Consistency?</span>
              <h2>Start Understanding Your Trading Performance Today.</h2>
              <p>
                Join traders replacing messy spreadsheets with structured audits, live MT5 tracking, and rule-grounded AI feedback.
              </p>
            </div>
            <div className="pub-hero-actions pub-hv2-final-actions">
              <a
                href="/signup"
                onClick={(e) => handleNav(e, '/signup')}
                className="pub-btn pub-btn-primary pub-hv2-cta-primary"
              >
                <span>Create Free Account</span>
                <ArrowRight size={16} />
              </a>
              <button
                type="button"
                className="pub-btn pub-btn-outline pub-hv2-final-demo"
                onClick={onExploreDemo}
                disabled={demoLoading}
              >
                <Play size={15} />
                <span>{demoLoading ? 'Launching...' : 'Try Instant Demo'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* IMAGE ZOOM LIGHTBOX MODAL */}
      {lightboxShot && (
        <div
          className="pub-hv2-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxShot.title || lightboxShot.label}
          onClick={() => setLightboxShot(null)}
        >
          <div className="pub-hv2-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <div className="pub-hv2-lightbox-head">
              <div>
                <strong>{lightboxShot.title || lightboxShot.label}</strong>
                <span>{lightboxShot.caption || lightboxShot.badge}</span>
              </div>
              <button
                type="button"
                className="pub-hv2-lightbox-close"
                onClick={() => setLightboxShot(null)}
                aria-label="Close enlarged screenshot"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={lightboxShot.getSrc(mode)}
              alt={lightboxShot.alt}
              className="pub-hv2-lightbox-img"
            />
          </div>
        </div>
      )}
    </div>
  );
};
