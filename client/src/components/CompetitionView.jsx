import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Trophy,
  Crown,
  Medal,
  Award,
  Search,
  Users,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  AlertTriangle,
  Cpu,
  X
} from 'lucide-react';
import { api } from '../services/api';
import { useCurrency } from '../context/CurrencyContext';
import { getLocalTodayDateString } from '../utils/tradeClassification';

const POLL_INTERVAL_MS = 10000;

const PERIOD_OPTIONS = [
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
  { id: 'year', label: 'Yearly' },
  { id: 'all', label: 'All-Time' }
];

const getInitials = (name, handle) => {
  const source = String(name || '').trim() || String(handle || '').replace(/^@/, '').trim() || 'TJ';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
};

const formatProfitFactor = (pf, isPerfect) => {
  if (isPerfect) return '∞';
  const num = Number(pf);
  if (!Number.isFinite(num) || num <= 0) return '0.00';
  return num.toFixed(2);
};

const formatPipsValue = (pips) => {
  const num = Number(pips || 0);
  if (!Number.isFinite(num) || num === 0) return '0.0';
  const absStr = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });
  return `${num > 0 ? '+' : '-'}${absStr}`;
};

const TraderAvatar = ({ entry, sizeClass = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const avatarUrl = typeof entry?.avatar === 'string' ? entry.avatar.trim() : '';

  if (avatarUrl && !imgFailed) {
    return (
      <div className={`comp-avatar ${sizeClass}`}>
        <img
          src={avatarUrl}
          alt={entry?.name || entry?.userId || 'Trader'}
          onError={() => setImgFailed(true)}
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div className={`comp-avatar comp-avatar-fallback ${sizeClass}`} aria-hidden="true">
      <span>{getInitials(entry?.name, entry?.userId)}</span>
    </div>
  );
};

const RankDeltaPill = ({ delta }) => {
  if (!delta) return null;
  if (delta > 0) {
    return (
      <span className="comp-rank-delta up" title={`Moved up ${delta} ${delta === 1 ? 'spot' : 'spots'}`}>
        <ArrowUpRight size={12} />
        {delta}
      </span>
    );
  }
  return (
    <span className="comp-rank-delta down" title={`Moved down ${Math.abs(delta)} ${Math.abs(delta) === 1 ? 'spot' : 'spots'}`}>
      <ArrowDownRight size={12} />
      {Math.abs(delta)}
    </span>
  );
};

const PODIUM_CONFIG = {
  1: {
    slotClass: 'first',
    badgeLabel: 'Champion #1',
    pedestalNumber: '1',
    tierText: '1st Place',
    Icon: Crown
  },
  2: {
    slotClass: 'second',
    badgeLabel: 'Silver #2',
    pedestalNumber: '2',
    tierText: '2nd Place',
    Icon: Medal
  },
  3: {
    slotClass: 'third',
    badgeLabel: 'Bronze #3',
    pedestalNumber: '3',
    tierText: '3rd Place',
    Icon: Award
  }
};

export const CompetitionView = ({ refreshKey = 0 }) => {
  const { format } = useCurrency();

  const [period, setPeriod] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [rankDeltas, setRankDeltas] = useState({});

  const prevRankMapRef = useRef(new Map());
  const prevPeriodRef = useRef(period);
  const fetchSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  const fetchLeaderboard = useCallback(async ({ silent = false, signal } = {}) => {
    const seq = ++fetchSeqRef.current;
    if (!silent && !hasLoadedOnceRef.current) {
      setLoading(true);
    }

    try {
      const todayDate = getLocalTodayDateString();
      const res = await api.getCompetitionLeaderboard(
        { period, todayDate },
        { timeoutMs: 15000, ...(signal ? { signal } : {}) }
      );

      if (seq !== fetchSeqRef.current) return;

      const nextAll = [
        ...(Array.isArray(res?.podium) ? res.podium : []),
        ...(Array.isArray(res?.standings) ? res.standings : [])
      ];

      // Reset movement deltas when switching time period so comparisons remain meaningful
      const isSamePeriod = prevPeriodRef.current === period;
      const nextDeltas = {};
      const nextRankMap = new Map();

      for (const entry of nextAll) {
        const key = String(entry.userId || '').toLowerCase();
        nextRankMap.set(key, entry.rank);
        if (isSamePeriod && prevRankMapRef.current.has(key)) {
          const oldRank = prevRankMapRef.current.get(key);
          const diff = oldRank - entry.rank;
          if (diff !== 0) {
            nextDeltas[key] = diff;
          }
        }
      }

      prevPeriodRef.current = period;
      prevRankMapRef.current = nextRankMap;
      if (Object.keys(nextDeltas).length > 0 || !isSamePeriod) {
        setRankDeltas(nextDeltas);
      }

      hasLoadedOnceRef.current = true;
      setData(res);
      setErrorMsg('');
    } catch (err) {
      if (err?.code === 'REQUEST_CANCELLED') return;
      if (seq !== fetchSeqRef.current) return;
      setErrorMsg(err?.message || 'Unable to fetch live competition rankings right now.');
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [period]);

  // Initial load + reload on period change or user trade mutations
  useEffect(() => {
    const controller = new AbortController();
    fetchLeaderboard({ silent: false, signal: controller.signal });
    return () => controller.abort();
  }, [fetchLeaderboard, refreshKey]);

  // Silent live auto-refresh loop (10s while visible + instant refresh when returning to tab/focus)
  useEffect(() => {
    const pollIfVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      fetchLeaderboard({ silent: true });
    };

    const intervalId = setInterval(pollIfVisible, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        pollIfVisible();
      }
    };
    const onFocus = () => pollIfVisible();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchLeaderboard]);

  const podium = useMemo(() => (Array.isArray(data?.podium) ? data.podium : []), [data]);
  const standings = useMemo(() => (Array.isArray(data?.standings) ? data.standings : []), [data]);
  const stats = data?.stats || {};
  const currentUser = data?.currentUser || null;

  // Map top 3 for architectural Olympic stage ordering on desktop: [ #2 Left | #1 Center | #3 Right ]
  const stageSlots = useMemo(() => {
    const byRank = {
      1: podium[0] || null,
      2: podium[1] || null,
      3: podium[2] || null
    };
    return [2, 1, 3].map((rankNum) => ({
      rankNum,
      entry: byRank[rankNum],
      meta: PODIUM_CONFIG[rankNum]
    }));
  }, [podium]);

  // Filter standings: show #4-#100 normally, or search across all Top 100 when searching
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return standings;
    const fullTop100 = [...podium, ...standings];
    return fullTop100.filter((item) => {
      const nameStr = String(item?.name || '').toLowerCase();
      const handleStr = String(item?.userId || '').toLowerCase();
      return nameStr.includes(q) || handleStr.includes(q) || `#${item?.rank}` === q;
    });
  }, [podium, standings, searchQuery]);

  const myStatusDescription = useMemo(() => {
    if (!currentUser) return '';
    if (currentUser.isDemo) {
      return currentUser.message || 'Demo accounts are preview-only and excluded from rankings.';
    }
    if (!currentUser.ranked) {
      return 'Complete and close a verified trade to enter the live leaderboard.';
    }
    if (currentUser.inTop3) {
      return `On the Top 3 Stage • Rank #${currentUser.rank}`;
    }
    if (currentUser.inTop100) {
      return currentUser.gapToTop3 > 0
        ? `In Top 100 • ${format(currentUser.gapToTop3)} behind Top 3 Stage`
        : 'Qualified in Top 100 Standings';
    }
    return currentUser.gapToTop100 > 0
      ? `Outside Top 100 • ${format(currentUser.gapToTop100)} away from #100`
      : 'Ranked outside Top 100';
  }, [currentUser, format]);

  return (
    <div className="comp-page">
      {/* Header Row */}
      <header className="comp-header">
        <div className="comp-title-group">
          <div className="comp-title-badge" aria-hidden="true">
            <Trophy size={20} />
          </div>
          <h1 className="comp-title">Competition</h1>
        </div>

        <div className="comp-controls">
          <div className="comp-period-segmented" role="tablist" aria-label="Leaderboard timeframe">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={period === opt.id}
                className={`comp-period-btn ${period === opt.id ? 'active' : ''}`}
                onClick={() => setPeriod(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Error Banner */}
      {errorMsg && (
        <div className="comp-alert error" role="alert">
          <AlertTriangle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Integrity Notice if current user's tampered trades were excluded */}
      {currentUser?.excludedTamperedCount > 0 && (
        <div className="comp-alert warn" role="status">
          <ShieldCheck size={16} />
          <span>
            {currentUser.excludedTamperedCount} unverified/tampered trade record
            {currentUser.excludedTamperedCount === 1 ? ' was' : 's were'} excluded from official competition totals.
          </span>
        </div>
      )}

      {/* Summary Metrics (Your Live Rank, Your Verified Profit, Active Ranked Traders) */}
      <section className="comp-kpi-grid" aria-label="Competition live overview">
        <div className={`comp-kpi-card ${currentUser?.inTop3 ? 'highlight-gold' : currentUser?.inTop100 ? 'highlight-green' : ''}`}>
          <div className="comp-kpi-top">
            <span className="comp-kpi-label">Your Live Rank</span>
            <span className="comp-kpi-icon emerald"><Trophy size={16} /></span>
          </div>
          <div className="comp-kpi-value tabular-nums">
            {loading && !data
              ? '—'
              : currentUser?.isDemo
                ? 'Demo'
                : currentUser?.ranked
                  ? `#${currentUser.rank}`
                  : 'Unranked'}
          </div>
          <div className="comp-kpi-sub">{loading && !data ? 'Checking standings...' : myStatusDescription}</div>
        </div>

        <div className="comp-kpi-card">
          <div className="comp-kpi-top">
            <span className="comp-kpi-label">Your Verified Profit</span>
            <span className="comp-kpi-icon emerald"><TrendingUp size={16} /></span>
          </div>
          <div className={`comp-kpi-value tabular-nums ${Number(currentUser?.netPnL || 0) >= 0 ? 'profit' : 'loss'}`}>
            {loading && !data
              ? '—'
              : currentUser?.isDemo
                ? 'Excluded'
                : format(Number(currentUser?.netPnL || 0), { forceSign: true })}
          </div>
          <div className="comp-kpi-sub">
            {currentUser?.isDemo
              ? 'Log in with personal account'
              : `${Number(currentUser?.winRate || 0).toFixed(1)}% win rate • ${currentUser?.totalTrades || 0} trades`}
          </div>
        </div>

        <div className="comp-kpi-card">
          <div className="comp-kpi-top">
            <span className="comp-kpi-label">Active Ranked Traders</span>
            <span className="comp-kpi-icon blue"><Users size={16} /></span>
          </div>
          <div className="comp-kpi-value tabular-nums">
            {loading && !data ? '—' : Number(stats.totalRankedTraders || 0).toLocaleString('en-US')}
          </div>
          <div className="comp-kpi-sub">
            {Number(stats.displayedCount || 0) > 0
              ? `Showing top ${stats.displayedCount} of 100 max slots`
              : 'Waiting for completed verified trades'}
          </div>
        </div>
      </section>

      {/* UPPER PART: TOP 3 VICTORY STAGE */}
      <section className="comp-stage-section" aria-label="Top 3 Championship Stage">
        <div className="comp-section-head">
          <div className="comp-section-title-wrap">
            <Crown size={18} className="comp-gold-icon" />
            <h2>Top 3 Traders Stage</h2>
          </div>
          <span className="comp-section-meta">
            Highest verified Net Profit leaders
          </span>
        </div>

        {loading && !data ? (
          <div className="comp-stage-grid">
            {[2, 1, 3].map((slot) => (
              <div key={slot} className={`comp-stage-card comp-stage-skeleton rank-${slot}`} />
            ))}
          </div>
        ) : (
          <div className="comp-stage-grid">
            {stageSlots.map(({ rankNum, entry, meta }) => {
              const Icon = meta.Icon;
              const delta = entry ? rankDeltas[String(entry.userId || '').toLowerCase()] : 0;

              if (!entry) {
                return (
                  <article
                    key={rankNum}
                    className={`comp-stage-card empty ${meta.slotClass}`}
                    aria-label={`${meta.tierText} open spot`}
                  >
                    <div className="comp-stage-rank-pill">
                      <Icon size={14} />
                      <span>{meta.badgeLabel}</span>
                    </div>
                    <div className="comp-stage-empty-body">
                      <div className="comp-avatar comp-avatar-fallback lg muted-circle">
                        <span>#{rankNum}</span>
                      </div>
                      <p className="comp-stage-empty-title">Stage Spot #{rankNum} Open</p>
                      <p className="comp-stage-empty-sub">Log profitable verified trades to claim {meta.tierText}</p>
                    </div>
                    <div className="comp-stage-pedestal" aria-hidden="true">
                      <span>#{meta.pedestalNumber}</span>
                    </div>
                  </article>
                );
              }

              const pnlVal = Number(entry.netPnL || 0);
              return (
                <article
                  key={`${rankNum}-${entry.userId}`}
                  className={`comp-stage-card ${meta.slotClass} ${entry.isCurrentUser ? 'is-me' : ''}`}
                >
                  <div className="comp-stage-top-bar">
                    <span className="comp-stage-rank-pill">
                      <Icon size={14} />
                      <span>{meta.badgeLabel}</span>
                    </span>
                    <div className="comp-stage-badges">
                      <RankDeltaPill delta={delta} />
                      {entry.mt5Verified && (
                        <span className="comp-mt5-chip" title="MT5 Verified Account">
                          <Cpu size={11} />
                          MT5
                        </span>
                      )}
                      {entry.isCurrentUser && <span className="comp-you-chip">YOU</span>}
                    </div>
                  </div>

                  <div className="comp-stage-identity">
                    <div className="comp-stage-avatar-wrap">
                      <TraderAvatar entry={entry} sizeClass={rankNum === 1 ? 'xl' : 'lg'} />
                      <span className="comp-stage-num-badge">#{rankNum}</span>
                    </div>
                    <h3 className="comp-stage-name" title={entry.name}>{entry.name}</h3>
                    <span className="comp-stage-handle">{entry.userId}</span>
                  </div>

                  <div className="comp-stage-pnl-box">
                    <span className="comp-stage-pnl-label">Verified Net Profit</span>
                    <div className={`comp-stage-pnl-value tabular-nums ${pnlVal >= 0 ? 'profit' : 'loss'}`}>
                      {format(pnlVal, { forceSign: true })}
                    </div>
                  </div>

                  <div className="comp-stage-metrics">
                    <div>
                      <span className="m-label">Win Rate</span>
                      <span className="m-val tabular-nums">{Number(entry.winRate || 0).toFixed(1)}%</span>
                    </div>
                    <div>
                      <span className="m-label">Trades</span>
                      <span className="m-val tabular-nums">{entry.totalTrades}</span>
                    </div>
                    <div>
                      <span className="m-label">PF</span>
                      <span className="m-val tabular-nums">{formatProfitFactor(entry.profitFactor, entry.isPerfectPF)}</span>
                    </div>
                  </div>

                  <div className="comp-stage-pedestal" aria-hidden="true">
                    <span>#{meta.pedestalNumber}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* LOWER PART: REMAINING STANDINGS (#4 UP TO #100) */}
      <section className="comp-list-section" aria-label="Leaderboard Standings #4 to #100">
        <div className="comp-list-header">
          <div className="comp-list-title-block">
            <h2>{searchQuery.trim() ? 'Matching Top 100 Traders' : 'Top 100 Standings (Ranks #4 – #100)'}</h2>
            <span className="comp-count-pill tabular-nums">
              {filteredRows.length} {filteredRows.length === 1 ? 'trader' : 'traders'}
            </span>
          </div>

          <div className="comp-search-box">
            <Search size={15} className="comp-search-icon" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search trader name, @handle, or #rank..."
              aria-label="Search competition standings"
            />
            {searchQuery && (
              <button
                type="button"
                className="comp-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {loading && !data ? (
          <div className="comp-table-skeleton">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="comp-row-skeleton" />
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="comp-empty-standings">
            <Trophy size={26} />
            <h3>
              {searchQuery.trim()
                ? 'No traders match your search'
                : 'No traders in Ranks #4 – #100 yet'}
            </h3>
            <p>
              {searchQuery.trim()
                ? 'Try a different trader name, @handle, or clear your search filter.'
                : 'Traders placing #4 through #100 appear here live as more members complete verified trades.'}
            </p>
          </div>
        ) : (
          <div className="comp-standings-list">
            <div className="comp-standings-cols" aria-hidden="true">
              <span>Rank</span>
              <span>Trader</span>
              <span>Win Rate</span>
              <span className="right">Trades</span>
              <span className="right">Profit Factor</span>
              <span className="right">Net Pips</span>
              <span className="right">Net Profit</span>
            </div>

            {filteredRows.map((entry) => {
              const pnlVal = Number(entry.netPnL || 0);
              const winPct = Math.max(0, Math.min(100, Number(entry.winRate || 0)));
              const key = String(entry.userId || '').toLowerCase();
              const delta = rankDeltas[key] || 0;

              return (
                <div
                  key={`${entry.rank}-${entry.userId}`}
                  className={`comp-row ${entry.isCurrentUser ? 'is-me' : ''} ${entry.rank <= 3 ? `top-${entry.rank}` : ''}`}
                >
                  <div className="comp-cell rank">
                    <span className="comp-rank-num tabular-nums">#{entry.rank}</span>
                    <RankDeltaPill delta={delta} />
                  </div>

                  <div className="comp-cell trader">
                    <TraderAvatar entry={entry} sizeClass="sm" />
                    <div className="comp-trader-info">
                      <div className="comp-trader-name-line">
                        <span className="comp-trader-name">{entry.name}</span>
                        {entry.isCurrentUser && <span className="comp-you-chip">YOU</span>}
                        {entry.mt5Verified && (
                          <span className="comp-mt5-chip" title="MT5 Connected">
                            <Cpu size={10} />
                            MT5
                          </span>
                        )}
                      </div>
                      <span className="comp-trader-handle">{entry.userId}</span>
                    </div>
                  </div>

                  <div className="comp-cell winrate">
                    <div className="comp-wr-wrap">
                      <div className="comp-wr-bar">
                        <div className="comp-wr-fill" style={{ width: `${winPct}%` }} />
                      </div>
                      <span className="comp-wr-text tabular-nums">{winPct.toFixed(1)}%</span>
                    </div>
                  </div>

                  <div className="comp-cell trades right">
                    <span className="comp-cell-strong tabular-nums">{entry.totalTrades}</span>
                    <span className="comp-cell-sub tabular-nums">
                      {entry.wins}W • {entry.losses}L
                    </span>
                  </div>

                  <div className="comp-cell pf right">
                    <span className="comp-cell-strong tabular-nums">
                      {formatProfitFactor(entry.profitFactor, entry.isPerfectPF)}
                    </span>
                  </div>

                  <div className="comp-cell pips right">
                    <span className={`comp-cell-strong tabular-nums ${Number(entry.totalPips || 0) >= 0 ? 'profit' : 'loss'}`}>
                      {formatPipsValue(entry.totalPips)}
                    </span>
                  </div>

                  <div className="comp-cell pnl right">
                    <span className={`comp-row-pnl tabular-nums ${pnlVal >= 0 ? 'profit' : 'loss'}`}>
                      {format(pnlVal, { forceSign: true })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <footer className="comp-list-footer">
          <ShieldCheck size={14} />
          <span>
            Rankings exclude demo workspaces &amp; failed-integrity trades. Live totals convert to your selected display currency.
          </span>
        </footer>
      </section>
    </div>
  );
};
