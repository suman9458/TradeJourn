import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  Brain,
  CheckCircle2,
  Cpu,
  Mail,
  Send,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingUp
} from 'lucide-react';
import { api } from '../../services/api';
import {
  CORE_FEATURES,
  FEATURED_EXAMPLE_TRADE,
  HOW_IT_WORKS_STEPS,
  TRADER_PROBLEMS
} from '../../data/demoLandingData';
import { InteractiveDemoPreview } from './InteractiveDemoPreview';

const NavHelper = ({ onNavigate, children, className, to }) => {
  const handleClick = (e) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };
  return (
    <a href={to} onClick={handleClick} className={className}>
      {children}
    </a>
  );
};

export const FeaturesPage = ({ onNavigate, onExploreDemo, demoLoading }) => (
  <div className="pub-page-wrap">
    <section className="pub-page-hero">
      <div className="pub-container">
        <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
          <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Features</span>
        </nav>
        <span className="pub-kicker">Complete Feature Architecture</span>
        <h1>Purpose-Built Tools to Audit Every Trade and Habit</h1>
        <p className="pub-page-lead">
          Every feature documented below is implemented and live inside TradeJourn across our React dashboard, MongoDB analytics pipelines, MT5 connector, and AI Coach endpoints.
        </p>
      </div>
    </section>

    <section className="pub-section">
      <div className="pub-container">
        <div className="pub-features-grid">
          {CORE_FEATURES.map((feat) => (
            <article key={feat.id} className="pub-feature-card">
              <div className="pub-feature-icon-row">
                <div className="pub-feature-icon"><CheckCircle2 size={18} /></div>
                <span className="pub-feature-tag">{feat.tag}</span>
              </div>
              <h2>{feat.title}</h2>
              <p>{feat.summary}</p>
            </article>
          ))}
        </div>
      </div>
    </section>

    <section className="pub-section pub-section-surface">
      <div className="pub-container">
        <div className="pub-section-header">
          <h2>Explore by Workflow Area</h2>
          <p>Dive deeper into TradeJourn’s specialized execution modules.</p>
        </div>
        <div className="pub-hub-links-grid">
          <NavHelper to="/trading-journal" onNavigate={onNavigate} className="pub-hub-card">
            <h3>Digital Trading Journal</h3>
            <p>Manual logging, mistake tracking, preset instruments, and up to 3 chart screenshots per entry.</p>
            <span className="pub-inline-cta">Learn more <ArrowRight size={14} /></span>
          </NavHelper>
          <NavHelper to="/trading-analytics" onNavigate={onNavigate} className="pub-hub-card">
            <h3>Trading Analytics Engine</h3>
            <p>Server-side Win Rate, Profit Factor, R-Multiple buckets, weekday stats, and equity curves.</p>
            <span className="pub-inline-cta">Learn more <ArrowRight size={14} /></span>
          </NavHelper>
          <NavHelper to="/ai-trading-coach" onNavigate={onNavigate} className="pub-hub-card">
            <h3>AI Trading Coach</h3>
            <p>Grounded historical behavioral audits with deterministic math and transparent non-advisory rules.</p>
            <span className="pub-inline-cta">Learn more <ArrowRight size={14} /></span>
          </NavHelper>
        </div>

        <div className="pub-final-cta-card" style={{ marginTop: '48px' }}>
          <h2>Test Every Feature Inside the Live Demo</h2>
          <div className="pub-hero-actions" style={{ justifyContent: 'center' }}>
            <NavHelper to="/signup" onNavigate={onNavigate} className="pub-btn pub-btn-primary pub-btn-lg">
              <span>Create Free Account</span>
              <ArrowRight size={16} />
            </NavHelper>
            <button type="button" className="pub-btn pub-btn-secondary pub-btn-lg" onClick={onExploreDemo} disabled={demoLoading}>
              <span>{demoLoading ? 'Opening Demo...' : 'Explore Live Demo'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
);

export const TradingJournalPage = ({ onNavigate, onExploreDemo, demoLoading }) => (
  <div className="pub-page-wrap">
    <section className="pub-page-hero">
      <div className="pub-container">
        <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
          <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Digital Trading Journal</span>
        </nav>
        <span className="pub-kicker">Online &amp; Forex Trading Journal</span>
        <h1>A Digital Trading Journal Built for Structured Trade Reviews</h1>
        <p className="pub-page-lead">
          Record Forex, precious metals, crypto, global indices, and Indian equity trades cleanly—alongside emotions, setup grades, chart screenshots, and MetaTrader 5 sync.
        </p>
      </div>
    </section>

    <section className="pub-section">
      <div className="pub-container pub-showcase-split">
        <div>
          <h2>Supported Markets &amp; Trade Metadata</h2>
          <p className="pub-showcase-lead">
            TradeJourn includes built-in instrument presets across major asset classes as well as custom symbol support.
          </p>
          <ul className="pub-check-list">
            <li><CheckCircle2 size={16} /> <span><strong>Forex Pairs:</strong> EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CAD, USD/CHF, NZD/USD, GBP/JPY, EUR/GBP, EUR/JPY</span></li>
            <li><CheckCircle2 size={16} /> <span><strong>Commodities &amp; Metals:</strong> XAU/USD (Gold), XAG/USD (Silver), Crude Oil</span></li>
            <li><CheckCircle2 size={16} /> <span><strong>Global &amp; Indian Indices:</strong> NAS100, US30, SPX500, DAX40, NIFTY50, BANKNIFTY, SENSEX, FINNIFTY</span></li>
            <li><CheckCircle2 size={16} /> <span><strong>Crypto Assets:</strong> BTC/USD, ETH/USD, SOL/USD and custom pairs</span></li>
          </ul>
          <h3 style={{ marginTop: '24px' }}>Built for MetaTrader 5 Sync &amp; Portable Exports</h3>
          <p style={{ marginTop: '8px', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            Sync closed positions automatically via TradeJourn’s MT5 connector or cloud account bridge, review pending items inside your ledger, and export sanitized CSV or formatted PDF reports whenever needed.
          </p>
        </div>

        <div className="pub-showcase-aside">
          <span className="pub-demo-badge">Example Logged Entry</span>
          <h3 style={{ marginTop: '10px' }}>{FEATURED_EXAMPLE_TRADE.instrument} ({FEATURED_EXAMPLE_TRADE.direction})</h3>
          <div className="pub-trade-spec-grid" style={{ marginTop: '14px' }}>
            <div><span>Entry</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.entry}</strong></div>
            <div><span>Stop Loss</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.stopLoss}</strong></div>
            <div><span>Take Profit</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.takeProfit}</strong></div>
            <div><span>Exit</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.exit}</strong></div>
            <div><span>Risk / Profit</span><strong className="mono profit">${FEATURED_EXAMPLE_TRADE.riskUSD} / +${FEATURED_EXAMPLE_TRADE.profitUSD}</strong></div>
            <div><span>Result</span><strong className="mono profit">+{FEATURED_EXAMPLE_TRADE.rResult}R</strong></div>
          </div>
          <p className="pub-aside-note">{FEATURED_EXAMPLE_TRADE.notes}</p>
          <div className="pub-hero-actions" style={{ marginTop: '16px' }}>
            <NavHelper to="/signup" onNavigate={onNavigate} className="pub-btn pub-btn-primary">
              Start Journaling
            </NavHelper>
            <button type="button" className="pub-btn pub-btn-secondary" onClick={onExploreDemo} disabled={demoLoading}>
              Explore Demo
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
);

export const TradingAnalyticsPage = ({ onNavigate }) => (
  <div className="pub-page-wrap">
    <section className="pub-page-hero">
      <div className="pub-container">
        <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
          <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Trading Analytics</span>
        </nav>
        <span className="pub-kicker">Quantitative Trading Analytics Software</span>
        <h1>Institutional-Grade Trading Performance Analytics</h1>
        <p className="pub-page-lead">
          Full-history server-side MongoDB aggregations ensure accurate KPIs, Profit Factor, equity curves, and behavioral attribution even past 10,000+ logged trades.
        </p>
      </div>
    </section>

    <section className="pub-section">
      <div className="pub-container">
        <InteractiveDemoPreview initialTab="overview" />

        <div className="pub-problem-grid" style={{ marginTop: '48px' }}>
          <article className="pub-feature-card">
            <h2>Canonical Outcome Separation</h2>
            <p>
              Completed trades are classified cleanly as <strong>WIN</strong>, <strong>LOSS</strong>, or <strong>BE</strong>. Breakeven setups never pollute Win Rate or average profit metrics, while positive pips never override a realized loss.
            </p>
          </article>
          <article className="pub-feature-card">
            <h2>Session, Weekday &amp; Setup Edge</h2>
            <p>
              Inspect win rate, average pips, and net profit grouped across London, New York, and Asian sessions, Mondays through Fridays, market bias, setup grades (A through D), and execution mistakes.
            </p>
          </article>
          <article className="pub-feature-card">
            <h2>Prop Firm Risk &amp; Drawdown Shield</h2>
            <p>
              Track Prop Challenge rules live: target profit remaining, maximum overall loss ceiling, daily loss ceiling, consistency rule share, and minimum active trading days.
            </p>
          </article>
          <article className="pub-feature-card">
            <h2>Read Our Formula Guides</h2>
            <p>
              Want to verify the math behind every KPI? Read our step-by-step guides on Win Rate and Risk-to-Reward ratios.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
              <NavHelper to="/blog/how-to-calculate-your-trading-win-rate" onNavigate={onNavigate} className="pub-inline-cta">
                <span>Win Rate Formula Guide</span><ArrowRight size={14} />
              </NavHelper>
              <NavHelper to="/blog/how-to-calculate-risk-to-reward-ratio" onNavigate={onNavigate} className="pub-inline-cta">
                <span>Risk-to-Reward &amp; R-Multiple Guide</span><ArrowRight size={14} />
              </NavHelper>
            </div>
          </article>
        </div>
      </div>
    </section>
  </div>
);

export const AiTradingCoachPage = ({ onNavigate, onExploreDemo, demoLoading }) => (
  <div className="pub-page-wrap">
    <section className="pub-page-hero">
      <div className="pub-container">
        <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
          <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
          <span aria-hidden="true">/</span>
          <span aria-current="page">AI Trading Coach</span>
        </nav>
        <span className="pub-kicker">Grounded Behavioral Review</span>
        <h1>An AI Trading Coach Grounded in Your Own Ledger</h1>
        <p className="pub-page-lead">
          Ask plain-English questions about your trading habits. TradeJourn runs deterministic statistics on your historical ledger first—never hallucinating balances or generating buy/sell signals.
        </p>
      </div>
    </section>

    <section className="pub-section">
      <div className="pub-container pub-showcase-split">
        <div>
          <h2>What TradeJourn AI Coach Evaluates</h2>
          <ul className="pub-check-list">
            <li><CheckCircle2 size={16} /> <span><strong>Session Profitability:</strong> Compares London, New York, and Asian net R and win rates.</span></li>
            <li><CheckCircle2 size={16} /> <span><strong>Consecutive Loss Drawdowns:</strong> Identifies whether worst losses happen after 2+ losing executions.</span></li>
            <li><CheckCircle2 size={16} /> <span><strong>Setup Expectancy:</strong> Contrasts A setups against C or D setups.</span></li>
            <li><CheckCircle2 size={16} /> <span><strong>Mistake Cost Quantification:</strong> Totals exact dollar/R drain from FOMO, Revenge Trading, or early exits.</span></li>
          </ul>

          <h3 style={{ marginTop: '24px' }}>Strict Non-Advisory Policy</h3>
          <p style={{ marginTop: '8px', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            AI Trading Coach strictly reviews your historical execution data for educational self-evaluation. It never gives entry signals, directional market forecasts, or profit guarantees.
          </p>
        </div>

        <div className="pub-ai-panel">
          <div className="pub-ai-panel-top">
            <span className="pub-demo-badge">AI Coach Sample Output</span>
            <span className="pub-ai-tag">Historical Audit Only</span>
          </div>
          <div className="pub-ai-response">
            <strong>TradeJourn AI Coach:</strong>
            <p>
              &ldquo;Your recent trading history shows that trades taken during the London session performed better than your New York session trades. Your largest losses occurred after consecutive losing trades.&rdquo;
            </p>
            <div className="pub-ai-evidence-grid">
              <div><span>London Net P&amp;L</span><strong className="mono profit">+$600</strong></div>
              <div><span>New York Net P&amp;L</span><strong className="mono loss">-$20</strong></div>
            </div>
          </div>
          <div className="pub-hero-actions" style={{ marginTop: '18px' }}>
            <button type="button" className="pub-btn pub-btn-primary" onClick={onExploreDemo} disabled={demoLoading}>
              Try AI Coach in Live Demo
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
);

export const HowItWorksPage = ({ onNavigate, onExploreDemo, demoLoading }) => (
  <div className="pub-page-wrap">
    <section className="pub-page-hero">
      <div className="pub-container">
        <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
          <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
          <span aria-hidden="true">/</span>
          <span aria-current="page">How It Works</span>
        </nav>
        <span className="pub-kicker">4-Step Process</span>
        <h1>From Raw Executions to Repeatable Trading Habits</h1>
        <p className="pub-page-lead">
          Turn daily executions into an objective feedback loop across manual trade logging, MT5 synchronization, analytics, and weekly reviews.
        </p>
      </div>
    </section>

    <section className="pub-section">
      <div className="pub-container">
        <div className="pub-steps-grid">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <article key={item.step} className="pub-step-card">
              <span className="pub-step-num mono">{item.step}</span>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
            </article>
          ))}
        </div>

        <div className="pub-problem-grid" style={{ marginTop: '48px' }}>
          {TRADER_PROBLEMS.map((p, idx) => (
            <article key={idx} className="pub-problem-card">
              <div className="pub-problem-top">
                <span className="pub-tag-problem">Problem</span>
                <h3>{p.problem}</h3>
                <p>{p.impact}</p>
              </div>
              <div className="pub-problem-divider" />
              <div className="pub-problem-bottom">
                <span className="pub-tag-solution">Solution</span>
                <h4>{p.solutionTitle}</h4>
                <p>{p.solutionDetail}</p>
              </div>
            </article>
          ))}
        </div>

        <div className="pub-final-cta-card" style={{ marginTop: '48px' }}>
          <h2>Ready to Build a Structured Trading Ledger?</h2>
          <div className="pub-hero-actions" style={{ justifyContent: 'center' }}>
            <NavHelper to="/signup" onNavigate={onNavigate} className="pub-btn pub-btn-primary pub-btn-lg">
              <span>Get Started</span>
              <ArrowRight size={16} />
            </NavHelper>
            <button type="button" className="pub-btn pub-btn-secondary pub-btn-lg" onClick={onExploreDemo} disabled={demoLoading}>
              <span>{demoLoading ? 'Launching...' : 'Explore Live Demo'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
);

export const AboutPage = ({ onNavigate }) => (
  <div className="pub-page-wrap">
    <section className="pub-page-hero">
      <div className="pub-container pub-article-container">
        <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
          <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
          <span aria-hidden="true">/</span>
          <span aria-current="page">About Us</span>
        </nav>
        <span className="pub-kicker">About TradeJourn</span>
        <h1>Built to Turn Execution Data Into Trading Discipline</h1>
        <p className="pub-page-lead">
          TradeJourn is a trading recordkeeping, quantitative analytics, and psychological review platform built for active discretionary and prop firm traders.
        </p>
      </div>
    </section>

    <section className="pub-section">
      <div className="pub-container pub-article-container">
        <div className="pub-legal-doc">
          <h2>Why TradeJourn Exists</h2>
          <p>
            Too many traders spend years fine-tuning chart entries without ever reviewing the exact behavioral patterns causing drawdowns. Spreadsheets quickly break under multi-currency conversions, breakeven math, and chart images. TradeJourn combines fast logging, MT5 account connectivity, server-verified analytics, and AI coaching in one focused terminal workspace.
          </p>

          <h2>Accuracy &amp; Transparency First</h2>
          <p>
            Every calculation displayed inside TradeJourn—from Win Rate and Profit Factor to R-Multiples and drawdown exposure—follows strict canonical formulas. Unknown or breakeven outcomes never inflate win totals, demo data is always separated from real user records, and analytics never promise profitable trading returns.
          </p>

          <h2>Get in Touch</h2>
          <p>
            Have feedback or technical questions? Email <a href="mailto:support.tradejourn@gmail.com">support.tradejourn@gmail.com</a> or visit our <NavHelper to="/contact" onNavigate={onNavigate}>Contact page</NavHelper>.
          </p>
        </div>
      </div>
    </section>
  </div>
);

export const ContactPage = ({ onNavigate }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('Feedback');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    if (message.trim().length < 5) {
      setStatus({ type: 'error', text: 'Please enter at least 5 characters in your message.' });
      return;
    }

    setSubmitting(true);
    try {
      const payloadMessage = `[Public Contact] From: ${name.trim() || 'Visitor'} (${email.trim() || 'no email provided'}) — ${message.trim()}`;
      const res = await api.sendFeedback({
        type: topic === 'Bug' ? 'Bug' : 'Feedback',
        message: payloadMessage,
        page: 'Public Contact Page'
      });
      setStatus({
        type: 'success',
        text: res?.message || 'Message received. Our team will review your inquiry shortly.'
      });
      setName('');
      setEmail('');
      setMessage('');
    } catch (err) {
      setStatus({
        type: 'error',
        text: err?.message || 'Unable to submit right now. Please email support.tradejourn@gmail.com directly.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pub-page-wrap">
      <section className="pub-page-hero">
        <div className="pub-container pub-article-container">
          <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
            <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Contact Us</span>
          </nav>
          <span className="pub-kicker">Support &amp; Feedback</span>
          <h1>Contact TradeJourn Support</h1>
          <p className="pub-page-lead">
            Reach out for account support, MT5 connector questions, bug reports, or product suggestions.
          </p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container pub-showcase-split">
          <form onSubmit={handleSubmit} className="pub-contact-form">
            <h2>Send a Message</h2>

            {status.text && (
              <div className={`pub-form-status ${status.type}`} role="alert">
                {status.text}
              </div>
            )}

            <div className="pub-form-field">
              <label htmlFor="contact-name">Your Name</label>
              <input
                id="contact-name"
                type="text"
                placeholder="Trader name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="pub-form-field">
              <label htmlFor="contact-email">Email Address</label>
              <input
                id="contact-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="pub-form-field">
              <label htmlFor="contact-topic">Topic</label>
              <select id="contact-topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
                <option value="Feedback">General Question / Feedback</option>
                <option value="Bug">Bug Report / Technical Issue</option>
              </select>
            </div>

            <div className="pub-form-field">
              <label htmlFor="contact-message">Message</label>
              <textarea
                id="contact-message"
                rows={5}
                required
                minLength={5}
                placeholder="Describe how we can help..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            <button type="submit" className="pub-btn pub-btn-primary pub-btn-lg" disabled={submitting}>
              <Send size={15} />
              <span>{submitting ? 'Sending...' : 'Send Message'}</span>
            </button>
          </form>

          <div className="pub-showcase-aside">
            <div className="pub-feature-icon" style={{ marginBottom: '12px' }}>
              <Mail size={19} />
            </div>
            <h3>Direct Support Email</h3>
            <p className="pub-aside-note">
              For account assistance, data privacy inquiries, or MT5 setup support, contact us directly at:
            </p>
            <p style={{ marginTop: '10px', fontWeight: 700 }}>
              <a href="mailto:support.tradejourn@gmail.com" className="pub-inline-cta">support.tradejourn@gmail.com</a>
            </p>
            <div style={{ marginTop: '24px' }}>
              <h4>Helpful Links</h4>
              <ul className="pub-check-list" style={{ marginTop: '10px' }}>
                <li><NavHelper to="/how-it-works" onNavigate={onNavigate}>How TradeJourn Works</NavHelper></li>
                <li><NavHelper to="/privacy-policy" onNavigate={onNavigate}>Privacy Policy</NavHelper></li>
                <li><NavHelper to="/terms-and-conditions" onNavigate={onNavigate}>Terms &amp; Conditions</NavHelper></li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export const LegalPage = ({ type, onNavigate }) => {
  const titleMap = {
    privacy: 'Privacy Policy',
    terms: 'Terms and Conditions',
    risk: 'Trading Risk Disclaimer'
  };

  return (
    <div className="pub-page-wrap">
      <section className="pub-page-hero">
        <div className="pub-container pub-article-container">
          <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
            <NavHelper to="/" onNavigate={onNavigate}>Home</NavHelper>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{titleMap[type]}</span>
          </nav>
          <span className="pub-kicker">Legal &amp; Disclosures</span>
          <h1>{titleMap[type]}</h1>
          <p className="pub-page-lead">Last updated: December 20, 2026 • Contact: support.tradejourn@gmail.com</p>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container pub-article-container">
          <div className="pub-legal-doc">
            {type === 'privacy' && (
              <>
                <h2>1. Information You Provide</h2>
                <p>
                  When creating a TradeJourn account, we store your chosen display name, User ID handle, optional email or phone number for password recovery, hashed password and optional 4-digit PIN, and the trade logs, notes, playbook rules, and chart screenshots you submit.
                </p>
                <h2>2. Data Protection &amp; Isolation</h2>
                <p>
                  All authenticated database queries scope strictly to your user ID. Passwords and PINs are hashed with bcrypt, session tokens support server-side token-version invalidation, uploaded screenshots are stored via Cloudinary, and authentication endpoints enforce rate limiting against brute-force attempts.
                </p>
                <h2>3. Analytics &amp; Telemetry Boundaries</h2>
                <p>
                  Public pages only load Google Analytics if configured and explicitly accepted through the visitor consent banner. TradeJourn never sends private trade logs, balances, screenshots, API keys, or authentication tokens to public analytics services.
                </p>
                <h2>4. Your Controls</h2>
                <p>
                  You can export your full trading history to CSV or PDF, delete individual trades or dataset records, disconnect MetaTrader 5 accounts with optional purge, or contact <a href="mailto:support.tradejourn@gmail.com">support.tradejourn@gmail.com</a> for account inquiries.
                </p>
              </>
            )}

            {type === 'terms' && (
              <>
                <h2>1. Acceptance &amp; Platform Purpose</h2>
                <p>
                  By registering for or using TradeJourn, you agree to these Terms and Conditions. TradeJourn provides recordkeeping, trade analytics, psychology tagging, MT5 synchronization, and AI-assisted historical evaluation tools for educational and self-review purposes.
                </p>
                <h2>2. No Personalized Financial Advice</h2>
                <p>
                  Nothing displayed inside TradeJourn—including statistics, Profit Factor, AI Coach summaries, or educational blog guides—constitutes investment advice, a recommendation to buy or sell financial instruments, or any promise of profitability.
                </p>
                <h2>3. User Accounts &amp; Responsibilities</h2>
                <p>
                  Users are responsible for safeguarding credentials and API keys, providing accurate information, and ensuring compliance with applicable local laws. Accounts must not be shared, abused, or used for unauthorized scraping or security bypass attempts.
                </p>
                <h2>4. Third-Party Services &amp; Limitation</h2>
                <p>
                  Optional integrations including MetaTrader 5 connectors, Cloudinary image storage, market quote feeds, and Gemini/OpenAI services remain subject to their respective provider terms and network availability.
                </p>
              </>
            )}

            {type === 'risk' && (
              <>
                <h2>Substantial Risk of Loss</h2>
                <p>
                  Trading Forex, futures, commodities, equities, indices, options, and cryptocurrencies involves significant risk of financial loss and is not suitable for every investor. Leveraged products can amplify both gains and losses beyond initial deposits.
                </p>
                <h2>Historical Metrics Are Not Future Guarantees</h2>
                <p>
                  Win rates, R-multiples, profit factors, equity curves, backtests, and demo results displayed on TradeJourn reflect past or simulated sample entries only. Future market liquidity, spreads, slippage, and macroeconomic volatility differ continuously.
                </p>
                <h2>Independent Responsibility</h2>
                <p>
                  TradeJourn functions strictly as a trading journal and analytics workspace. Consult a licensed financial advisor before making investment decisions if needed.
                </p>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export const NotFoundPage = ({ onNavigate }) => (
  <div className="pub-page-wrap">
    <section className="pub-section" style={{ minHeight: '60vh', display: 'grid', placeItems: 'center' }}>
      <div className="pub-container">
        <div className="pub-empty-box" style={{ maxWidth: '580px', margin: '0 auto' }}>
          <ShieldAlert size={36} color="var(--warning)" />
          <span className="pub-kicker">Error 404</span>
          <h1>Page Not Found</h1>
          <p>
            The page you requested does not exist or may have moved. Use the links below to return to TradeJourn.
          </p>
          <div className="pub-hero-actions" style={{ justifyContent: 'center', marginTop: '12px' }}>
            <NavHelper to="/" onNavigate={onNavigate} className="pub-btn pub-btn-primary">
              <span>Back to Homepage</span>
            </NavHelper>
            <NavHelper to="/features" onNavigate={onNavigate} className="pub-btn pub-btn-secondary">
              <span>Explore Features</span>
            </NavHelper>
            <NavHelper to="/blog" onNavigate={onNavigate} className="pub-btn pub-btn-ghost">
              <span>Read Blog Guides</span>
            </NavHelper>
          </div>
        </div>
      </div>
    </section>
  </div>
);
