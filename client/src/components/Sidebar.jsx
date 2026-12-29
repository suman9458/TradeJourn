import React from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  BarChart3,
  Bot,
  Calendar,
  CalendarCheck,
  Database,
  Settings,
  Cpu,
  Trophy,
  X,
  MessageSquare,
  Users
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Sidebar = ({ activeTab, setActiveTab, isOpen, onClose }) => {
  const { user } = useAuth();

  const navItems = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'database', label: 'Trades', icon: Database },
    { id: 'charts', label: 'Trajectory', icon: TrendingUp },
    { id: 'analytics', label: 'Deep Analytics', icon: BarChart3 },
    { id: 'reviews', label: 'Performance Reviews', icon: CalendarCheck },
    { id: 'ai-coach', label: 'Ai Coach', icon: Bot, badge: 'PRO' },
    { id: 'mt5', label: 'MT5 Integration', icon: Cpu, badge: 'LIVE' },
    { id: 'competition', label: 'Competition', icon: Trophy },
    { id: 'settings', label: 'Settings', icon: Settings },
    ...(user?.role === 'admin' ? [
      { id: 'user-details', label: 'User Details', icon: Users, badge: 'ADMIN' },
      { id: 'feedback-responses', label: 'Feedback Responses', icon: MessageSquare, badge: 'ADMIN' }
    ] : [])
  ];

  return (
    <>
      {isOpen && <div className="sidebar-backdrop" onClick={onClose} />}
      <aside className={`sidebar ${isOpen ? 'mobile-open' : ''}`}>
        <div className="brand-section">
          <div className="brand-badge">
            <img src="/logo.png" alt="TradeJourn Logo" className="brand-badge-img" />
          </div>
          <div className="brand-info">
            <h1>TradeJourn</h1>
            <span className="brand-subtitle">Own Journal Book</span>
          </div>
          <button className="mobile-sidebar-close" onClick={onClose} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-scrollable-body">
          <nav className="nav-links">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab(item.id);
                    if (onClose) onClose();
                  }}
                >
                  <Icon size={17} />
                  <span style={{ flex: 1 }}>{item.label}</span>
                  {item.badge && (
                    <span style={{
                      fontSize: '0.62rem',
                      fontWeight: '800',
                      color: item.badge === 'ADMIN' ? '#f59e0b' : item.badge === 'LIVE' ? 'var(--profit)' : 'var(--accent-cyan)',
                      background: item.badge === 'ADMIN' ? 'rgba(245, 158, 11, 0.15)' : item.badge === 'LIVE' ? 'rgba(0, 245, 155, 0.12)' : 'var(--accent-cyan-soft)',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      border: item.badge === 'ADMIN' ? '1px solid rgba(245, 158, 11, 0.4)' : item.badge === 'LIVE' ? '1px solid rgba(0, 245, 155, 0.35)' : '1px solid rgba(0, 210, 255, 0.3)',
                      whiteSpace: 'nowrap',
                      letterSpacing: '0.04em',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      {item.badge === 'LIVE' && (
                        <span style={{
                          width: '5px',
                          height: '5px',
                          borderRadius: '50%',
                          background: 'var(--profit)',
                          display: 'inline-block',
                          boxShadow: '0 0 6px var(--profit)'
                        }} />
                      )}
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>
    </>
  );
};
