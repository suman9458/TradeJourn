import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  Brain,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  FileSpreadsheet,
  Flame,
  Layers,
  Play,
  Scale,
  ShieldCheck,
  Target,
  TrendingUp
} from 'lucide-react';
import {
  CORE_FEATURES,
  DEMO_TRADES,
  FEATURED_EXAMPLE_TRADE,
  HOW_IT_WORKS_STEPS,
  LANDING_FAQS,
  TRADER_PROBLEMS,
  computeDemoMetrics
} from '../../data/demoLandingData';
import { InteractiveDemoPreview } from './InteractiveDemoPreview';

const FEATURE_ICONS = {
  'digital-journal': FileSpreadsheet,
  'advanced-analytics': BarChart2,
  'ai-coach': Brain,
  screenshots: Camera,
  psychology: Flame,
  'risk-drawdown': ShieldCheck,
  reviews: Target,
  calendar: Calendar,
  'strategy-playbook': Layers,
  'mt5-sync': Cpu,
  'export-reports': Download,
  'multi-currency': Scale
};

export const LandingPage = ({ onNavigate, onExploreDemo, demoLoading = false }) => {
  const [showcaseTab, setShowcaseTab] = useState('entry');
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  const demoMetrics = useMemo(() => computeDemoMetrics(DEMO_TRADES), []);

  const handleNav = (e, path) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="pub-landing">
      {/* B. HERO SECTION */}
      <section className="pub-hero-section">
        <div className="pub-container pub-hero-grid">
          <div className="pub-hero-copy">
            <div className="pub-eyebrow">
              <span>Digital Trading Journal &amp; Performance Analytics</span>
            </div>
            <h1 className="pub-hero-h1">Turn Every Trade Into a Lesson.</h1>
            <p className="pub-hero-desc">
              Journal your trades, analyze your performance, identify costly mistakes and build better trading habits with TradeJourn.
            </p>
            <div className="pub-hero-actions">
              <a
                href="/signup"
                onClick={(e) => handleNav(e, '/signup')}
                className="pub-btn pub-btn-primary pub-btn-lg"
              >
                <span>Get Started</span>
                <ArrowRight size={17} />
              </a>
              <button
                type="button"
                className="pub-btn pub-btn-secondary pub-btn-lg"
                onClick={onExploreDemo}
                disabled={demoLoading}
              >
                <Play size={16} />
                <span>{demoLoading ? 'Opening Demo...' : 'Explore Live Demo'}</span>
              </button>
            </div>
            <div className="pub-hero-meta-row">
              <span>Forex, Crypto, Stocks, Indices &amp; Prop Firms</span>
              <span aria-hidden="true">•</span>
              <span>MT5 Sync + CSV &amp; PDF Exports</span>
              <span aria-hidden="true">•</span>
              <span>AI Behavioral Audit</span>
            </div>
          </div>

          <div className="pub-hero-preview-wrap">
            <InteractiveDemoPreview compact initialTab="overview" />
          </div>
        </div>
      </section>

      {/* C. INTERACTIVE DASHBOARD PREVIEW SECTION */}
      <section id="dashboard-preview" className="pub-section pub-section-surface">
        <div className="pub-container">
          <div className="pub-section-header">
            <span className="pub-kicker">Interactive Product Preview</span>
            <h2>Built Around the Numbers That Actually Matter</h2>
            <p>
              Inspect how TradeJourn tracks Net Profit, Win Rate, Profit Factor, Risk-to-Reward, Max Drawdown, Trading Calendar heatmaps, and Session edge using realistic sample demo data.
            </p>
          </div>
          <InteractiveDemoPreview initialTab="overview" />
        </div>
      </section>

      {/* D. PROBLEM AND SOLUTION SECTION */}
      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-section-header">
            <span className="pub-kicker">Problem &amp; Solution</span>
            <h2>Why Unreviewed Habits Cost More Than Bad Strategies</h2>
            <p>
              Most drawdowns trace back to repeating emotional leaks rather than missing indicators. TradeJourn turns vague frustrations into structured review workflows.
            </p>
          </div>

          <div className="pub-problem-grid">
            {TRADER_PROBLEMS.map((item, idx) => (
              <article key={idx} className="pub-problem-card">
                <div className="pub-problem-top">
                  <span className="pub-tag-problem">Common Mistake</span>
                  <h3>{item.problem}</h3>
                  <p>{item.impact}</p>
                </div>
                <div className="pub-problem-divider" />
                <div className="pub-problem-bottom">
                  <span className="pub-tag-solution">TradeJourn Solution</span>
                  <h4>{item.solutionTitle}</h4>
                  <p>{item.solutionDetail}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* E. CORE FEATURES SECTION */}
      <section id="features" className="pub-section pub-section-surface">
        <div className="pub-container">
          <div className="pub-section-header">
            <span className="pub-kicker">Core Capabilities</span>
            <h2>Every Tool Verified in Production — No Vaporware</h2>
            <p>
              From Quick Add Trade logging and MetaTrader 5 synchronization to drawdown analysis and formatted PDF reporting.
            </p>
          </div>

          <div className="pub-features-grid">
            {CORE_FEATURES.map((feat) => {
              const IconComp = FEATURE_ICONS[feat.id] || BarChart2;
              return (
                <article key={feat.id} className="pub-feature-card">
                  <div className="pub-feature-icon-row">
                    <div className="pub-feature-icon">
                      <IconComp size={19} />
                    </div>
                    <span className="pub-feature-tag">{feat.tag}</span>
                  </div>
                  <h3>{feat.title}</h3>
                  <p>{feat.summary}</p>
                </article>
              );
            })}
          </div>

          <div className="pub-center-link-row">
            <a href="/features" onClick={(e) => handleNav(e, '/features')} className="pub-inline-cta">
              <span>Explore full feature documentation</span>
              <ArrowRight size={15} />
            </a>
          </div>
        </div>
      </section>

      {/* F. PRODUCT SHOWCASE SECTION */}
      <section className="pub-section">
        <div className="pub-container">
          <div className="pub-section-header">
            <span className="pub-kicker">Product Showcase</span>
            <h2>See a Complete Trade Execution Breakdown</h2>
            <p>
              Walk through how a structured entry is logged, scored, compared by strategy, reviewed by calendar date, and audited visually.
            </p>
          </div>

          <div className="pub-showcase-tabs" role="tablist" aria-label="Product showcase areas">
            {[
              { id: 'entry', label: 'Journal Entry Example' },
              { id: 'analytics', label: 'Strategy & Session Analytics' },
              { id: 'screenshots', label: 'Screenshot & Execution Audit' },
              { id: 'review', label: 'AI Review & Prop Rules' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={showcaseTab === tab.id}
                className={`pub-showcase-tab ${showcaseTab === tab.id ? 'active' : ''}`}
                onClick={() => setShowcaseTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="pub-showcase-card">
            {showcaseTab === 'entry' && (
              <div className="pub-showcase-split">
                <div>
                  <span className="pub-demo-badge">Example Trade Entry (Demo Data)</span>
                  <h3>EUR/USD Breakout and Retest Execution</h3>
                  <p className="pub-showcase-lead">
                    Instead of recording only a dollar total, TradeJourn ties entry timing, invalidation risk, session liquidity, setup grade, and trader mindset together.
                  </p>
                  <div className="pub-trade-spec-grid">
                    <div><span>Instrument</span><strong>{FEATURED_EXAMPLE_TRADE.instrument}</strong></div>
                    <div><span>Direction</span><strong className="profit">{FEATURED_EXAMPLE_TRADE.direction}</strong></div>
                    <div><span>Entry Price</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.entry}</strong></div>
                    <div><span>Stop Loss</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.stopLoss}</strong></div>
                    <div><span>Take Profit</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.takeProfit}</strong></div>
                    <div><span>Exit Price</span><strong className="mono">{FEATURED_EXAMPLE_TRADE.exit}</strong></div>
                    <div><span>Risk</span><strong className="mono">${FEATURED_EXAMPLE_TRADE.riskUSD}</strong></div>
                    <div><span>Gross Profit</span><strong className="mono profit">+${FEATURED_EXAMPLE_TRADE.profitUSD}</strong></div>
                    <div><span>Result</span><strong className="mono profit">+{FEATURED_EXAMPLE_TRADE.rResult}R</strong></div>
                    <div><span>Session</span><strong>{FEATURED_EXAMPLE_TRADE.session}</strong></div>
                    <div><span>Strategy</span><strong>{FEATURED_EXAMPLE_TRADE.strategy}</strong></div>
                    <div><span>Emotion</span><strong>{FEATURED_EXAMPLE_TRADE.emotion}</strong></div>
                  </div>
                </div>
                <div className="pub-showcase-aside">
                  <h4>Real-Time Discipline Audit</h4>
                  <p className="pub-discipline-score">
                    <span>Discipline Score</span>
                    <strong className="mono profit">100 / 100</strong>
                  </p>
                  <ul className="pub-check-list">
                    <li><CheckCircle2 size={16} /> <span>Planned setup matched playbook rule</span></li>
                    <li><CheckCircle2 size={16} /> <span>Entry confirmed before execution</span></li>
                    <li><CheckCircle2 size={16} /> <span>Fixed $100 risk with hard stop loss</span></li>
                    <li><CheckCircle2 size={16} /> <span>Zero mistake tags recorded</span></li>
                  </ul>
                  <p className="pub-aside-note">
                    {FEATURED_EXAMPLE_TRADE.notes}
                  </p>
                </div>
              </div>
            )}

            {showcaseTab === 'analytics' && (
              <div className="pub-showcase-split">
                <div>
                  <span className="pub-demo-badge">Strategy Breakdown (Demo Data)</span>
                  <h3>Separate Your Highest-Expectancy Setups</h3>
                  <p className="pub-showcase-lead">
                    Deep Analytics groups every trade by setup rating, market bias, weekday, emotion, and mistake category across 100% of your database history.
                  </p>
                  <table className="pub-demo-table">
                    <thead>
                      <tr>
                        <th>Strategy / Setup</th>
                        <th>Trades</th>
                        <th>Win Rate</th>
                        <th>Total R</th>
                        <th>Net P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {demoMetrics.strategies.map((st) => (
                        <tr key={st.strategy}>
                          <td><strong>{st.strategy}</strong></td>
                          <td className="mono">{st.count}</td>
                          <td className="mono">{st.winRate}%</td>
                          <td className={`mono ${st.totalR >= 0 ? 'profit' : 'loss'}`}>
                            {st.totalR >= 0 ? '+' : ''}{st.totalR}R
                          </td>
                          <td className={`mono ${st.netProfit >= 0 ? 'profit' : 'loss'}`}>
                            {st.netProfit >= 0 ? `+$${st.netProfit}` : `-$${Math.abs(st.netProfit)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="pub-showcase-aside">
                  <h4>Why Breakeven Separation Matters</h4>
                  <p className="pub-aside-note">
                    TradeJourn classifies completed outcomes strictly as <strong>WIN</strong>, <strong>LOSS</strong>, or <strong>BE</strong>. Breakeven setups never inflate win-loss averages or profit factor calculations.
                  </p>
                  <a href="/trading-analytics" onClick={(e) => handleNav(e, '/trading-analytics')} className="pub-inline-cta">
                    <span>Read Analytics Documentation</span>
                    <ArrowRight size={15} />
                  </a>
                </div>
              </div>
            )}

            {showcaseTab === 'screenshots' && (
              <div className="pub-showcase-split">
                <div>
                  <span className="pub-demo-badge">Visual Journal Verification</span>
                  <h3>Up to 3 Chart Screenshots Per Execution</h3>
                  <p className="pub-showcase-lead">
                    Attach higher-timeframe context, entry trigger screenshots, and post-exit follow-through images via upload, drag-and-drop, Ctrl+V paste, or image URLs.
                  </p>
                  <ul className="pub-check-list">
                    <li><CheckCircle2 size={16} /> <span>Automatic client compression before Cloudinary CDN storage</span></li>
                    <li><CheckCircle2 size={16} /> <span>Side-by-side table thumbnails and visual gallery view in Database Ledger</span></li>
                    <li><CheckCircle2 size={16} /> <span>Interactive zoom controls (60% to 300%) and keyboard navigation</span></li>
                  </ul>
                </div>
                <div className="pub-showcase-aside">
                  <div className="pub-chart-mock-box">
                    <div className="pub-chart-mock-head">
                      <span>EUR/USD • M15 Breakout &amp; Retest</span>
                      <span className="mono profit">+1.5R (+30 Pips)</span>
                    </div>
                    <svg viewBox="0 0 360 150" className="pub-mini-candle-svg" role="img" aria-label="Illustrative price breakout and retest chart diagram">
                      <line x1="20" y1="88" x2="340" y2="88" stroke="var(--accent-cyan)" strokeDasharray="4 4" />
                      <line x1="20" y1="115" x2="340" y2="115" stroke="var(--loss)" strokeDasharray="3 3" />
                      <line x1="20" y1="34" x2="340" y2="34" stroke="var(--profit)" strokeDasharray="3 3" />
                      <text x="24" y="83" fill="var(--accent-cyan)" fontSize="9" fontFamily="var(--font-mono)">Entry 1.08400</text>
                      <text x="24" y="127" fill="var(--loss)" fontSize="9" fontFamily="var(--font-mono)">SL 1.08200</text>
                      <text x="24" y="29" fill="var(--profit)" fontSize="9" fontFamily="var(--font-mono)">TP 1.08800</text>
                      <path
                        d="M 28 112 L 62 104 L 96 96 L 130 74 L 164 88 L 198 68 L 232 56 L 266 48 L 308 42"
                        fill="none"
                        stroke="var(--text-primary)"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      <circle cx="164" cy="88" r="5" fill="var(--accent-cyan)" />
                      <circle cx="308" cy="42" r="5" fill="var(--profit)" />
                    </svg>
                  </div>
                </div>
              </div>
            )}

            {showcaseTab === 'review' && (
              <div className="pub-showcase-split">
                <div>
                  <span className="pub-demo-badge">Performance Reviews &amp; Audits</span>
                  <h3>Automated Weekly Audits &amp; Execution Matrix</h3>
                  <p className="pub-showcase-lead">
                    Switch cleanly between Daily, 7-Day Rolling, 30-Day Macro, and 1-Year performance reviews to inspect both winning habits and costly leaks.
                  </p>
                  <div className="pub-trade-spec-grid">
                    <div><span>Sessions to Avoid</span><strong className="loss">New York (-$20)</strong></div>
                    <div><span>Top Session Edge</span><strong className="profit">London (+$600)</strong></div>
                    <div><span>Top Strategy</span><strong className="profit">Breakout &amp; Retest (+$220)</strong></div>
                    <div><span>Biggest Drain</span><strong className="loss">Revenge Trading (-$190)</strong></div>
                  </div>
                </div>
                <div className="pub-showcase-aside">
                  <h4>Execution Guards Built In</h4>
                  <ul className="pub-check-list">
                    <li><CheckCircle2 size={16} /> <span>Maximum overall drawdown tracking</span></li>
                    <li><CheckCircle2 size={16} /> <span>Daily P&amp;L and loss-day heatmap monitor</span></li>
                    <li><CheckCircle2 size={16} /> <span>Top profitable pair &amp; session attribution</span></li>
                    <li><CheckCircle2 size={16} /> <span>Discipline score &amp; mistake leakage audit</span></li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* G. HOW IT WORKS */}
      <section id="how-it-works" className="pub-section pub-section-surface">
        <div className="pub-container">
          <div className="pub-section-header">
            <span className="pub-kicker">Workflow</span>
            <h2>How TradeJourn Fits Into Your Daily Routine</h2>
            <p>
              Four practical steps from logging raw executions to systematic weekly self-review.
            </p>
          </div>

          <div className="pub-steps-grid">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <article key={item.step} className="pub-step-card">
                <span className="pub-step-num mono">{item.step}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* H. AI TRADING COACH SECTION */}
      <section id="ai-coach" className="pub-section">
        <div className="pub-container pub-ai-grid">
          <div className="pub-ai-copy">
            <span className="pub-kicker">AI Trading Coach</span>
            <h2>Objective Behavioral Audits Backed by Your Own Ledger</h2>
            <p>
              Instead of vague generic encouragement or signal generation, TradeJourn runs deterministic statistics across your saved trades before summarizing what actually moves your equity curve.
            </p>
            <ul className="pub-check-list">
              <li><CheckCircle2 size={16} /> <span>Identifies profitable sessions vs. negative-expectancy hours</span></li>
              <li><CheckCircle2 size={16} /> <span>Flags drawdowns triggered immediately after consecutive losses</span></li>
              <li><CheckCircle2 size={16} /> <span>Evaluates historical records only—never signals or promises returns</span></li>
            </ul>
            <a href="/ai-trading-coach" onClick={(e) => handleNav(e, '/ai-trading-coach')} className="pub-inline-cta">
              <span>Explore how AI Trading Coach works</span>
              <ArrowRight size={15} />
            </a>
          </div>

          <div className="pub-ai-panel">
            <div className="pub-ai-panel-top">
              <span className="pub-demo-badge">AI Coach Demo Analysis</span>
              <span className="pub-ai-tag">Grounded in 12 Demo Trades</span>
            </div>

            <div className="pub-ai-user-msg">
              <strong>Trader Prompt:</strong>
              <p>Why did my recent drawdown happen and where is my best session edge?</p>
            </div>

            <div className="pub-ai-response">
              <strong>TradeJourn AI Coach:</strong>
              <p>
                &ldquo;Your recent trading history shows that trades taken during the London session performed better than your New York session trades. Your largest losses occurred after consecutive losing trades.&rdquo;
              </p>
              <div className="pub-ai-evidence-grid">
                <div>
                  <span>London Session</span>
                  <strong className="mono profit">+$600 (66.7% WR)</strong>
                </div>
                <div>
                  <span>New York Session</span>
                  <strong className="mono loss">-$20 (50.0% WR)</strong>
                </div>
                <div>
                  <span>Streak Drawdown</span>
                  <strong className="mono loss">-$410 on Dec 15</strong>
                </div>
                <div>
                  <span>Worst Single Loss</span>
                  <strong className="mono loss">-$190 (Revenge Tag)</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* I. FAQ SECTION */}
      <section id="faq" className="pub-section pub-section-surface">
        <div className="pub-container pub-faq-wrap">
          <div className="pub-section-header">
            <span className="pub-kicker">Frequently Asked Questions</span>
            <h2>Clear Answers About TradeJourn</h2>
            <p>
              Everything serious Forex, crypto, stock, and prop firm traders ask before migrating their journal.
            </p>
          </div>

          <div className="pub-faq-list">
            {LANDING_FAQS.map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={faq.question} className={`pub-faq-item ${isOpen ? 'open' : ''}`}>
                  <h3>
                    <button
                      type="button"
                      className="pub-faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={`faq-answer-${idx}`}
                      onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    >
                      <span>{faq.question}</span>
                      <ChevronDown size={18} className="pub-faq-chevron" />
                    </button>
                  </h3>
                  <div
                    id={`faq-answer-${idx}`}
                    className="pub-faq-panel"
                    hidden={!isOpen}
                  >
                    <p>{faq.answer}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* J. FINAL CALL TO ACTION */}
      <section className="pub-section pub-cta-section">
        <div className="pub-container">
          <div className="pub-final-cta-card">
            <h2>Start Understanding Your Trading Performance.</h2>
            <p>
              Create your TradeJourn ledger to track every execution, measure real expectancy, and audit habits systematically—or inspect the interactive Demo account immediately.
            </p>
            <div className="pub-hero-actions" style={{ justifyContent: 'center' }}>
              <a
                href="/signup"
                onClick={(e) => handleNav(e, '/signup')}
                className="pub-btn pub-btn-primary pub-btn-lg"
              >
                <span>Get Started</span>
                <ArrowRight size={17} />
              </a>
              <button
                type="button"
                className="pub-btn pub-btn-secondary pub-btn-lg"
                onClick={onExploreDemo}
                disabled={demoLoading}
              >
                <TrendingUp size={16} />
                <span>{demoLoading ? 'Launching Demo...' : 'Explore Demo'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
