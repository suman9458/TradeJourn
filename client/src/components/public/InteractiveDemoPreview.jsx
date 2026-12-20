import React, { useMemo, useState } from 'react';
import { Calendar, TrendingUp, BarChart2, ListChecks, ShieldAlert } from 'lucide-react';
import { DEMO_TRADES, computeDemoMetrics } from '../../data/demoLandingData';

export const InteractiveDemoPreview = ({ compact = false, initialTab = 'overview' }) => {
  const [activeView, setActiveView] = useState(initialTab);
  const [selectedSessionFilter, setSelectedSessionFilter] = useState('All');
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const filteredTrades = useMemo(() => {
    if (selectedSessionFilter === 'All') return DEMO_TRADES;
    return DEMO_TRADES.filter((t) => t.session === selectedSessionFilter);
  }, [selectedSessionFilter]);

  const metrics = useMemo(() => computeDemoMetrics(filteredTrades), [filteredTrades]);
  const fullMetrics = useMemo(() => computeDemoMetrics(DEMO_TRADES), []);

  // Build crisp SVG polyline points for equity curve
  const chartGeometry = useMemo(() => {
    const pts = metrics.curvePoints;
    const width = 640;
    const height = compact ? 165 : 215;
    const padX = 48;
    const padY = 24;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;

    const values = [0, ...pts.map((p) => p.cumulativeProfit)];
    const minY = Math.min(0, ...values);
    const maxY = Math.max(200, ...values);
    const rangeY = maxY - minY || 1;

    const mapX = (idx) => (pts.length <= 1 ? padX + plotW / 2 : padX + (idx / (pts.length - 1)) * plotW);
    const mapY = (val) => padY + plotH - ((val - minY) / rangeY) * plotH;

    const coords = pts.map((p, idx) => ({
      ...p,
      x: Number(mapX(idx).toFixed(1)),
      y: Number(mapY(p.cumulativeProfit).toFixed(1))
    }));

    const linePath = coords.length > 0
      ? `M ${padX} ${mapY(0).toFixed(1)} ` + coords.map((c) => `L ${c.x} ${c.y}`).join(' ')
      : '';

    const zeroY = Number(mapY(0).toFixed(1));
    const areaPath = coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${zeroY} L ${padX} ${zeroY} Z`
      : '';

    return { width, height, padX, zeroY, minY, maxY, coords, linePath, areaPath };
  }, [metrics.curvePoints, compact]);

  // Calendar grid (Mon-Sun aligned for December 2026)
  const calendarCells = useMemo(() => {
    // Dec 1, 2026 is Tuesday (Mon=0 pad index 1)
    const cells = [{ id: 'pad-mon', day: '', outside: true }];
    for (let day = 1; day <= 31; day++) {
      const dateStr = `2026-12-${String(day).padStart(2, '0')}`;
      const dayStat = fullMetrics.dailyMap[dateStr];
      cells.push({
        id: dateStr,
        day,
        outside: false,
        dateStr,
        stat: dayStat || null
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ id: `pad-end-${cells.length}`, day: '', outside: true });
    }
    return cells;
  }, [fullMetrics.dailyMap]);

  const activePoint = hoveredIdx !== null ? chartGeometry.coords[hoveredIdx] : chartGeometry.coords[chartGeometry.coords.length - 1];

  return (
    <div className={`pub-demo-frame ${compact ? 'is-compact' : ''}`} aria-label="Interactive Sample Trading Journal Preview">
      <div className="pub-demo-topbar">
        <div className="pub-demo-title-group">
          <span className="pub-demo-badge">Sample Demo Data</span>
          <span className="pub-demo-subtitle">Illustrative 12-Trade Portfolio Audit</span>
        </div>

        <div className="pub-demo-controls">
          {!compact && (
            <div className="pub-demo-filter-pills" role="group" aria-label="Filter demo session">
              {['All', 'London', 'New York'].map((sess) => (
                <button
                  key={sess}
                  type="button"
                  className={`pub-demo-pill ${selectedSessionFilter === sess ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedSessionFilter(sess);
                    setHoveredIdx(null);
                  }}
                >
                  {sess}
                </button>
              ))}
            </div>
          )}

          <div className="pub-demo-tabs" role="tablist" aria-label="Preview view switcher">
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'overview'}
              className={`pub-demo-tab ${activeView === 'overview' ? 'active' : ''}`}
              onClick={() => setActiveView('overview')}
            >
              <TrendingUp size={14} />
              <span>Performance</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'trades'}
              className={`pub-demo-tab ${activeView === 'trades' ? 'active' : ''}`}
              onClick={() => setActiveView('trades')}
            >
              <ListChecks size={14} />
              <span>Trades</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'calendar'}
              className={`pub-demo-tab ${activeView === 'calendar' ? 'active' : ''}`}
              onClick={() => setActiveView('calendar')}
            >
              <Calendar size={14} />
              <span>Calendar</span>
            </button>
          </div>
        </div>
      </div>

      {/* Real-time calculated KPI strip */}
      <div className="pub-demo-kpi-grid">
        <div className="pub-demo-kpi">
          <span className="pub-demo-kpi-label">Net Profit</span>
          <strong className={`pub-demo-kpi-val mono ${metrics.netProfit >= 0 ? 'profit' : 'loss'}`}>
            {metrics.netProfit >= 0 ? '+' : '-'}${Math.abs(metrics.netProfit).toLocaleString('en-US')}
          </strong>
          <span className="pub-demo-kpi-sub">{metrics.totalTrades} closed trades</span>
        </div>

        <div className="pub-demo-kpi">
          <span className="pub-demo-kpi-label">Win Rate</span>
          <strong className="pub-demo-kpi-val mono">{metrics.winRate}%</strong>
          <span className="pub-demo-kpi-sub">
            {metrics.wins}W / {metrics.losses}L{metrics.breakEvens > 0 ? ` / ${metrics.breakEvens}BE` : ''}
          </span>
        </div>

        <div className="pub-demo-kpi">
          <span className="pub-demo-kpi-label">Profit Factor</span>
          <strong className="pub-demo-kpi-val mono">{metrics.profitFactor}</strong>
          <span className="pub-demo-kpi-sub">${metrics.grossProfit} / ${metrics.grossLoss}</span>
        </div>

        <div className="pub-demo-kpi">
          <span className="pub-demo-kpi-label">Avg Risk : Reward</span>
          <strong className="pub-demo-kpi-val mono">1 : {metrics.avgPlannedRR}</strong>
          <span className="pub-demo-kpi-sub">Realized payoff {metrics.realizedRR}:1</span>
        </div>

        <div className="pub-demo-kpi">
          <span className="pub-demo-kpi-label">Max Drawdown</span>
          <strong className="pub-demo-kpi-val mono loss">-${metrics.maxDrawdownUSD}</strong>
          <span className="pub-demo-kpi-sub">Peak-to-trough</span>
        </div>

        <div className="pub-demo-kpi">
          <span className="pub-demo-kpi-label">Best Session</span>
          <strong className="pub-demo-kpi-val profit">
            {metrics.bestSession ? metrics.bestSession.session : 'London'}
          </strong>
          <span className="pub-demo-kpi-sub">
            {metrics.bestSession
              ? `${metrics.bestSession.netProfit >= 0 ? '+' : '-'}$${Math.abs(metrics.bestSession.netProfit)} (${metrics.bestSession.winRate}% WR)`
              : 'London (+$600)'}
          </span>
        </div>
      </div>

      {/* View Panels */}
      {activeView === 'overview' && (
        <div className="pub-demo-panels">
          <div className="pub-demo-chart-box">
            <div className="pub-demo-box-header">
              <div>
                <strong>Cumulative Equity Curve (USD)</strong>
                <span className="pub-demo-box-meta">
                  {activePoint
                    ? `Trade #${activePoint.index} (${activePoint.instrument}, ${activePoint.date}): ${activePoint.cumulativeProfit >= 0 ? '+' : '-'}$${Math.abs(activePoint.cumulativeProfit)}`
                    : 'Hover any point to inspect trade progression'}
                </span>
              </div>
              <span className="pub-demo-pips-tag mono">
                {metrics.totalPips >= 0 ? '+' : ''}{metrics.totalPips} Pips
              </span>
            </div>

            <svg
              viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
              className="pub-demo-svg"
              role="img"
              aria-label="Sample TradeJourn equity curve line chart"
            >
              <line
                x1={chartGeometry.padX}
                y1={chartGeometry.zeroY}
                x2={chartGeometry.width - chartGeometry.padX}
                y2={chartGeometry.zeroY}
                stroke="var(--border-medium)"
                strokeDasharray="4 4"
              />
              <text x="6" y="24" fill="var(--text-muted)" fontSize="10" fontFamily="var(--font-mono)">
                +${Math.round(chartGeometry.maxY)}
              </text>
              <text x="6" y={chartGeometry.zeroY + 4} fill="var(--text-muted)" fontSize="10" fontFamily="var(--font-mono)">
                $0
              </text>

              {chartGeometry.areaPath && (
                <path d={chartGeometry.areaPath} fill="var(--profit-soft)" />
              )}
              {chartGeometry.linePath && (
                <path
                  d={chartGeometry.linePath}
                  fill="none"
                  stroke="var(--profit)"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              {chartGeometry.coords.map((pt, idx) => (
                <g
                  key={pt.index}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredIdx === idx ? '5.5' : '3.8'}
                    fill={pt.profitUSD >= 0 ? 'var(--profit)' : 'var(--loss)'}
                    stroke="var(--bg-surface)"
                    strokeWidth="1.5"
                  />
                </g>
              ))}
            </svg>
          </div>

          {!compact && (
            <div className="pub-demo-bars-box">
              <div className="pub-demo-box-header">
                <strong>Session Performance Comparison</strong>
                <span className="pub-demo-box-meta">London vs New York</span>
              </div>
              <div className="pub-session-bars-list">
                {metrics.sessions.map((sess) => {
                  const maxAbs = Math.max(...metrics.sessions.map((s) => Math.abs(s.netProfit)), 100);
                  const barPct = Math.max(8, Math.round((Math.abs(sess.netProfit) / maxAbs) * 100));
                  return (
                    <div key={sess.session} className="pub-session-bar-item">
                      <div className="pub-session-bar-top">
                        <span>{sess.session} Session ({sess.count} trades • {sess.winRate}% WR)</span>
                        <strong className={`mono ${sess.netProfit >= 0 ? 'profit' : 'loss'}`}>
                          {sess.netProfit >= 0 ? '+' : '-'}${Math.abs(sess.netProfit)} ({sess.totalR >= 0 ? '+' : ''}{sess.totalR}R)
                        </strong>
                      </div>
                      <div className="pub-session-bar-track">
                        <div
                          className={`pub-session-bar-fill ${sess.netProfit >= 0 ? 'profit' : 'loss'}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pub-demo-insight-strip">
                <BarChart2 size={15} />
                <span>
                  Demo Audit: Best execution came in <strong>London (+$600)</strong>; emotional consecutive losses occurred on <strong>Dec 15 (New York)</strong>.
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {activeView === 'trades' && (
        <div className="pub-demo-table-wrap">
          <table className="pub-demo-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Asset</th>
                <th>Side</th>
                <th>Session</th>
                <th>Strategy</th>
                <th>Emotion</th>
                <th>Outcome</th>
                <th>P&amp;L</th>
              </tr>
            </thead>
            <tbody>
              {filteredTrades.slice(0, compact ? 5 : 8).map((t) => (
                <tr key={t.id}>
                  <td className="mono">{t.date}</td>
                  <td><strong>{t.instrument}</strong></td>
                  <td>
                    <span className={`pub-side-pill ${t.direction === 'BUY' ? 'buy' : 'sell'}`}>
                      {t.direction}
                    </span>
                  </td>
                  <td>{t.session}</td>
                  <td>{t.strategy}</td>
                  <td>{t.emotion}</td>
                  <td>
                    <span className={`pub-res-pill ${t.result.toLowerCase()}`}>{t.result}</span>
                  </td>
                  <td className={`mono ${t.profitUSD > 0 ? 'profit' : t.profitUSD < 0 ? 'loss' : ''}`}>
                    {t.profitUSD > 0 ? `+$${t.profitUSD}` : t.profitUSD < 0 ? `-$${Math.abs(t.profitUSD)}` : '$0'} ({t.rResult > 0 ? `+${t.rResult}` : t.rResult}R)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeView === 'calendar' && (
        <div className="pub-demo-calendar-panel">
          <div className="pub-demo-box-header" style={{ marginBottom: '10px' }}>
            <strong>December Sample Trading Calendar</strong>
            <span className="pub-demo-box-meta">Green = Winning Day • Red = Losing Day • Gray = Breakeven</span>
          </div>
          <div className="pub-cal-weekdays">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="pub-cal-grid">
            {calendarCells.map((cell) => {
              if (cell.outside) {
                return <div key={cell.id} className="pub-cal-cell empty" aria-hidden="true" />;
              }
              const s = cell.stat;
              const tone = !s ? 'none' : s.netProfit > 0 ? 'win' : s.netProfit < 0 ? 'loss' : 'be';
              return (
                <div key={cell.id} className={`pub-cal-cell ${tone}`}>
                  <span className="pub-cal-day">{cell.day}</span>
                  {s && (
                    <span className="pub-cal-pnl mono">
                      {s.netProfit > 0 ? `+$${s.netProfit}` : s.netProfit < 0 ? `-$${Math.abs(s.netProfit)}` : '$0'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {!compact && (
            <div className="pub-demo-insight-strip" style={{ marginTop: '12px' }}>
              <ShieldAlert size={15} />
              <span>
                Note how Dec 15 stands out visually at <strong>-$410</strong> due to 3 stacked losses in a single New York afternoon.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
