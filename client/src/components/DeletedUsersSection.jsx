import React, { useState } from 'react';
import {
  UserX,
  User,
  Search,
  Trash2,
  Calendar,
  Mail,
  Phone,
  Lock,
  ShieldCheck,
  TrendingUp,
  Eye,
  X,
  Target,
  Activity,
  DollarSign,
  Copy,
  Check,
  KeyRound,
  MessageSquare,
  FileText
} from 'lucide-react';
import { api } from '../services/api';
import { normalizeSetupRating } from '../utils/tradeClassification';

export const DeletedUsersSection = ({
  isLight,
  deletedUsers = [],
  deletedStats = {},
  loading = false,
  purgingId = null,
  onPurgeArchive
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'self' | 'admin'

  // Deep Deleted Archive Inspection Modal
  const [selectedArchive, setSelectedArchive] = useState(null);
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepError, setDeepError] = useState('');
  const [deepData, setDeepData] = useState(null);
  const [modalTab, setModalTab] = useState('profile'); // 'profile' | 'trades' | 'analytics' | 'assets'
  const [copiedField, setCopiedField] = useState(null);

  const handleOpenArchiveDetails = async (item) => {
    setSelectedArchive(item);
    setModalTab('profile');
    setDeepLoading(true);
    setDeepError('');
    setDeepData(null);
    try {
      const res = await api.getAdminDeletedUserDetails(item.id);
      if (res?.success) {
        setDeepData(res);
      } else {
        setDeepError(res?.message || 'Failed to retrieve archived user details');
      }
    } catch (err) {
      setDeepError(err?.message || 'Failed to retrieve archived user details');
    } finally {
      setDeepLoading(false);
    }
  };

  const handleCloseModal = () => {
    setSelectedArchive(null);
    setDeepData(null);
    setDeepError('');
  };

  const handleCopyText = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const filteredDeleted = deletedUsers.filter((u) => {
    if (typeFilter !== 'ALL' && u.deletionType !== typeFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const hay = [
        u.name,
        u.userId,
        u.email,
        u.phoneNumber,
        u.role,
        u.deletedBy,
        u.deletionReason
      ].map((v) => String(v || '').toLowerCase());
      return hay.some((field) => field.includes(q));
    }
    return true;
  });

  const stats = {
    totalDeleted: deletedStats.totalDeleted ?? deletedUsers.length,
    selfDeletedCount: deletedStats.selfDeletedCount ?? deletedUsers.filter((u) => u.deletionType === 'self').length,
    adminDeletedCount: deletedStats.adminDeletedCount ?? deletedUsers.filter((u) => u.deletionType === 'admin').length,
    totalDeletedTrades: deletedStats.totalDeletedTrades ?? deletedUsers.reduce((s, u) => s + Number(u.totalTrades || 0), 0),
    totalDeletedPnL: deletedStats.totalDeletedPnL ?? 0
  };

  const cardBg = isLight ? '#ffffff' : 'rgba(16, 24, 38, 0.7)';
  const cardBorder = isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.07)';
  const primaryText = isLight ? '#0f172a' : '#ffffff';
  const mutedText = isLight ? '#64748b' : '#94a3b8';

  return (
    <>
      {/* 1. Deleted Users KPI Summary Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '16px',
        marginBottom: '24px'
      }}>
        <div style={{ background: cardBg, border: cardBorder, borderRadius: '14px', padding: '18px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.3)', display: 'grid', placeItems: 'center', color: '#ef4444' }}>
            <UserX size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: mutedText, fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Deleted Accounts
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: '800', color: primaryText, fontVariantNumeric: 'tabular-nums' }}>
              {stats.totalDeleted}
            </div>
          </div>
        </div>

        <div style={{ background: cardBg, border: cardBorder, borderRadius: '14px', padding: '18px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(0, 210, 255, 0.15)', border: '1px solid rgba(0, 210, 255, 0.3)', display: 'grid', placeItems: 'center', color: 'var(--accent-cyan)' }}>
            <KeyRound size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: mutedText, fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Self-Deleted (PIN)
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: '800', color: 'var(--accent-cyan)', fontVariantNumeric: 'tabular-nums' }}>
              {stats.selfDeletedCount}
            </div>
          </div>
        </div>

        <div style={{ background: cardBg, border: cardBorder, borderRadius: '14px', padding: '18px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.35)', display: 'grid', placeItems: 'center', color: '#f59e0b' }}>
            <ShieldCheck size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: mutedText, fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Admin-Deleted
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: '800', color: '#f59e0b', fontVariantNumeric: 'tabular-nums' }}>
              {stats.adminDeletedCount}
            </div>
          </div>
        </div>

        <div style={{ background: cardBg, border: cardBorder, borderRadius: '14px', padding: '18px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(168, 85, 247, 0.15)', border: '1px solid rgba(168, 85, 247, 0.3)', display: 'grid', placeItems: 'center', color: 'var(--accent-purple)' }}>
            <TrendingUp size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: mutedText, fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Archived Trades
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: '800', color: primaryText, fontVariantNumeric: 'tabular-nums' }}>
              {stats.totalDeletedTrades}
            </div>
          </div>
        </div>

        <div style={{ background: cardBg, border: cardBorder, borderRadius: '14px', padding: '18px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '42px',
            height: '42px',
            borderRadius: '10px',
            background: stats.totalDeletedPnL >= 0 ? 'rgba(0, 245, 155, 0.15)' : 'rgba(239, 68, 68, 0.15)',
            border: `1px solid ${stats.totalDeletedPnL >= 0 ? 'rgba(0, 245, 155, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
            display: 'grid',
            placeItems: 'center',
            color: stats.totalDeletedPnL >= 0 ? 'var(--profit)' : '#ef4444'
          }}>
            <DollarSign size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: mutedText, fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Archived Net PnL
            </div>
            <div style={{
              fontSize: '1.45rem',
              fontWeight: '800',
              color: stats.totalDeletedPnL >= 0 ? 'var(--profit)' : '#ef4444',
              fontVariantNumeric: 'tabular-nums'
            }}>
              {stats.totalDeletedPnL >= 0 ? '+' : ''}${Math.abs(stats.totalDeletedPnL).toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Filter & Search Bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '14px',
        marginBottom: '20px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {[
            { id: 'ALL', label: `All Deleted (${stats.totalDeleted})` },
            { id: 'self', label: `Self-Deleted (${stats.selfDeletedCount})` },
            { id: 'admin', label: `Admin-Deleted (${stats.adminDeletedCount})` }
          ].map((chip) => {
            const active = typeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTypeFilter(chip.id)}
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  border: active
                    ? '1px solid #ef4444'
                    : isLight
                      ? '1px solid #cbd5e1'
                      : '1px solid rgba(255, 255, 255, 0.1)',
                  background: active
                    ? 'rgba(239, 68, 68, 0.14)'
                    : isLight
                      ? '#ffffff'
                      : 'rgba(255, 255, 255, 0.04)',
                  color: active ? '#ef4444' : isLight ? '#475569' : '#94a3b8'
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div style={{ position: 'relative', minWidth: '280px', flex: '1', maxWidth: '420px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: mutedText }} />
          <input
            type="text"
            placeholder="Search deleted user name, @handle, email, phone, reason..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '10px',
              border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.12)',
              background: isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.6)',
              color: primaryText,
              fontSize: '0.84rem',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
        </div>
      </div>

      {/* 3. Deleted Users Archive Table */}
      <div style={{
        background: isLight ? '#ffffff' : 'rgba(16, 24, 38, 0.6)',
        border: isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '16px',
        overflow: 'hidden',
        boxShadow: isLight ? '0 4px 16px rgba(0,0,0,0.03)' : '0 10px 30px rgba(0,0,0,0.25)'
      }}>
        {loading ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: mutedText }}>
            <div className="spin-animation" style={{
              width: '32px',
              height: '32px',
              border: '3px solid rgba(239, 68, 68, 0.2)',
              borderTopColor: '#ef4444',
              borderRadius: '50%',
              margin: '0 auto 16px'
            }} />
            <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: '600' }}>Loading deleted user archive records...</p>
          </div>
        ) : filteredDeleted.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: mutedText }}>
            <UserX size={40} style={{ opacity: 0.35, marginBottom: '12px' }} />
            <h4 style={{ margin: '0 0 6px', color: primaryText }}>No deleted user accounts recorded</h4>
            <p style={{ margin: 0, fontSize: '0.84rem' }}>
              Whenever a user deletes their account (with Security PIN) or an admin removes an account, all their details and trade snapshots are stored here.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{
                  borderBottom: isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
                  background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)'
                }}>
                  <th style={{ padding: '14px 20px', fontSize: '0.74rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Deleted Trader</th>
                  <th style={{ padding: '14px 20px', fontSize: '0.74rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Contact &amp; Identity</th>
                  <th style={{ padding: '14px 20px', fontSize: '0.74rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Deletion Audit</th>
                  <th style={{ padding: '14px 20px', fontSize: '0.74rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Archived Trading Data</th>
                  <th style={{ padding: '14px 20px', fontSize: '0.74rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Deleted At</th>
                  <th style={{ padding: '14px 20px', fontSize: '0.74rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDeleted.map((u) => (
                  <tr
                    key={u.id}
                    onClick={() => handleOpenArchiveDetails(u)}
                    style={{
                      borderBottom: isLight ? '1px solid #f1f5f9' : '1px solid rgba(255, 255, 255, 0.05)',
                      transition: 'background 0.15s ease',
                      cursor: 'pointer'
                    }}
                    className="table-row-hover"
                  >
                    <td style={{ padding: '16px 20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '50%',
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.35)',
                          display: 'grid',
                          placeItems: 'center',
                          fontWeight: '800',
                          color: '#ef4444',
                          fontSize: '0.9rem',
                          overflow: 'hidden',
                          flexShrink: 0
                        }}>
                          {u.avatar ? (
                            <img src={u.avatar} alt={u.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            (u.name || 'T').charAt(0).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: '700', fontSize: '0.92rem', color: primaryText }}>
                              {u.name || 'Unnamed Trader'}
                            </span>
                            {u.verifiedWithPin && (
                              <span style={{
                                fontSize: '0.62rem',
                                fontWeight: '800',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: 'rgba(0, 245, 155, 0.14)',
                                color: 'var(--profit)'
                              }}>
                                PIN VERIFIED
                              </span>
                            )}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: '600' }}>
                            {u.userId}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td style={{ padding: '16px 20px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: isLight ? '#334155' : '#cbd5e1' }}>
                          <Mail size={12} color={mutedText} />
                          <span>{u.email || <em style={{ color: mutedText }}>No email</em>}</span>
                        </div>
                        {u.phoneNumber && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: mutedText }}>
                            <Phone size={12} />
                            <span>{u.phoneNumber}</span>
                          </div>
                        )}
                        <div style={{ fontSize: '0.72rem', color: mutedText }}>
                          Role: <strong style={{ color: primaryText }}>{String(u.role || 'user').toUpperCase()}</strong> • {u.tradingExperience || 'Intermediate'}
                        </div>
                      </div>
                    </td>

                    <td style={{ padding: '16px 20px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <span style={{
                          width: 'fit-content',
                          fontSize: '0.7rem',
                          fontWeight: '800',
                          padding: '2px 8px',
                          borderRadius: '5px',
                          background: u.deletionType === 'self' ? 'rgba(0, 210, 255, 0.15)' : 'rgba(245, 158, 11, 0.18)',
                          color: u.deletionType === 'self' ? 'var(--accent-cyan)' : '#f59e0b',
                          border: `1px solid ${u.deletionType === 'self' ? 'rgba(0, 210, 255, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`
                        }}>
                          {u.deletionType === 'self' ? 'SELF-DELETED' : 'ADMIN DELETED'}
                        </span>
                        <div style={{ fontSize: '0.74rem', color: mutedText }}>
                          By: <strong style={{ color: primaryText }}>{u.deletedBy || 'System'}</strong>
                        </div>
                        {u.deletionReason && (
                          <div style={{ fontSize: '0.72rem', color: mutedText, maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={u.deletionReason}>
                            &ldquo;{u.deletionReason}&rdquo;
                          </div>
                        )}
                      </div>
                    </td>

                    <td style={{ padding: '16px 20px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <TrendingUp size={14} color="var(--profit)" />
                          <span style={{ fontWeight: '700', fontSize: '0.86rem', color: primaryText, fontVariantNumeric: 'tabular-nums' }}>
                            {u.totalTrades}
                          </span>
                          <span style={{ fontSize: '0.74rem', color: mutedText }}>trades</span>
                          {u.totalTrades > 0 && (
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: '800',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              background: u.totalPnL >= 0 ? 'rgba(0, 245, 155, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                              color: u.totalPnL >= 0 ? 'var(--profit)' : '#ef4444'
                            }}>
                              {u.totalPnL >= 0 ? '+' : ''}${Math.abs(u.totalPnL).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: mutedText }}>
                          MT5: {u.mt5AccountsCount || 0} • Playbooks: {u.counts?.playbooks || 0} • Feedback: {u.counts?.feedbacks || 0}
                        </div>
                      </div>
                    </td>

                    <td style={{ padding: '16px 20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: mutedText }}>
                        <Calendar size={13} />
                        <span>
                          {u.deletedAt ? new Date(u.deletedAt).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          }) : '-'}
                        </span>
                      </div>
                    </td>

                    <td style={{ padding: '16px 20px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenArchiveDetails(u)}
                          title="Inspect full archived profile, trades, and data"
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            border: '1px solid rgba(0, 210, 255, 0.35)',
                            background: 'rgba(0, 210, 255, 0.1)',
                            color: 'var(--accent-cyan)',
                            fontSize: '0.74rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}
                        >
                          <Eye size={13} />
                          <span>Inspect Data</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onPurgeArchive(u, handleCloseModal)}
                          disabled={purgingId === u.id}
                          title="Permanently erase this archived record"
                          style={{
                            padding: '6px 10px',
                            borderRadius: '8px',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            background: 'rgba(239, 68, 68, 0.08)',
                            color: '#ef4444',
                            fontSize: '0.74rem',
                            fontWeight: '700',
                            cursor: purgingId === u.id ? 'not-allowed' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Trash2 size={13} />
                          <span>{purgingId === u.id ? '...' : ''}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Deep Deleted Archive Inspection Modal */}
      {selectedArchive && (
        <div
          className="modal-overlay"
          onClick={handleCloseModal}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(3, 7, 18, 0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '940px',
              maxHeight: '90vh',
              background: isLight ? '#ffffff' : '#0c1322',
              border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '20px',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            {/* Modal Header */}
            <div style={{
              padding: '22px 26px',
              borderBottom: isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
              background: isLight ? '#fff5f5' : 'rgba(239, 68, 68, 0.06)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '50%',
                  background: 'rgba(239, 68, 68, 0.16)',
                  border: '2px solid rgba(239, 68, 68, 0.45)',
                  display: 'grid',
                  placeItems: 'center',
                  color: '#ef4444',
                  fontSize: '1.2rem',
                  fontWeight: '800',
                  overflow: 'hidden',
                  flexShrink: 0
                }}>
                  {selectedArchive.avatar ? (
                    <img src={selectedArchive.avatar} alt={selectedArchive.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    (selectedArchive.name || 'T').charAt(0).toUpperCase()
                  )}
                </div>

                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: primaryText }}>
                      {selectedArchive.name || 'Unnamed Trader'}
                    </h3>
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: '800',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      background: 'rgba(239, 68, 68, 0.16)',
                      color: '#ef4444',
                      border: '1px solid rgba(239, 68, 68, 0.35)'
                    }}>
                      {selectedArchive.deletionType === 'self' ? 'SELF-DELETED ARCHIVE' : 'ADMIN DELETED ARCHIVE'}
                    </span>
                    {selectedArchive.verifiedWithPin && (
                      <span style={{
                        fontSize: '0.68rem',
                        fontWeight: '800',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        background: 'rgba(0, 245, 155, 0.16)',
                        color: 'var(--profit)'
                      }}>
                        4-DIGIT PIN VERIFIED
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px', fontSize: '0.8rem', color: mutedText, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)', fontWeight: '700' }}>
                      {selectedArchive.userId}
                    </span>
                    <span>•</span>
                    <span>Deleted {selectedArchive.deletedAt ? new Date(selectedArchive.deletedAt).toLocaleString() : '-'}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.1)',
                  background: isLight ? '#ffffff' : 'rgba(255, 255, 255, 0.05)',
                  color: mutedText,
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Tabs */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '12px 26px',
              borderBottom: isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
              background: isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.4)',
              overflowX: 'auto'
            }}>
              {[
                { id: 'profile', label: 'Identity & Archive Details', icon: User },
                { id: 'trades', label: `Archived Trades (${deepData?.archivedTradesTotal ?? selectedArchive.totalTrades})`, icon: TrendingUp },
                { id: 'analytics', label: 'Performance & Playbook', icon: Activity },
                { id: 'assets', label: 'MT5, Goals & Feedback', icon: Target }
              ].map((t) => {
                const Icon = t.icon;
                const active = modalTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setModalTab(t.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      padding: '8px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      background: active ? 'rgba(0, 210, 255, 0.15)' : 'transparent',
                      color: active ? 'var(--accent-cyan)' : mutedText,
                      fontSize: '0.82rem',
                      fontWeight: active ? '800' : '600',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    <Icon size={14} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Modal Content */}
            <div style={{ padding: '24px 26px', overflowY: 'auto', flex: 1 }}>
              {deepLoading ? (
                <div style={{ padding: '56px 0', textAlign: 'center', color: mutedText }}>
                  <div className="spin-animation" style={{
                    width: '32px',
                    height: '32px',
                    border: '3px solid rgba(0, 210, 255, 0.2)',
                    borderTopColor: 'var(--accent-cyan)',
                    borderRadius: '50%',
                    margin: '0 auto 14px'
                  }} />
                  <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: '600' }}>Loading archived trader snapshot...</p>
                </div>
              ) : deepError ? (
                <div style={{ padding: '16px', borderRadius: '12px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#f87171' }}>
                  {deepError}
                </div>
              ) : (
                <>
                  {/* Top 4 KPI Summary Cards */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '14px',
                    marginBottom: '22px'
                  }}>
                    <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.03)', border: cardBorder, borderRadius: '12px', padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Total Trades</div>
                      <div style={{ fontSize: '1.35rem', fontWeight: '800', color: primaryText, marginTop: '2px' }}>
                        {deepData?.performance?.totalTrades ?? selectedArchive.totalTrades}
                      </div>
                    </div>

                    <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.03)', border: cardBorder, borderRadius: '12px', padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Net Realized PnL</div>
                      <div style={{
                        fontSize: '1.35rem',
                        fontWeight: '800',
                        color: (deepData?.performance?.totalPnL ?? selectedArchive.totalPnL) >= 0 ? 'var(--profit)' : '#ef4444',
                        marginTop: '2px'
                      }}>
                        {(deepData?.performance?.totalPnL ?? selectedArchive.totalPnL) >= 0 ? '+' : ''}
                        ${Math.abs(deepData?.performance?.totalPnL ?? selectedArchive.totalPnL ?? 0).toLocaleString()}
                      </div>
                    </div>

                    <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.03)', border: cardBorder, borderRadius: '12px', padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Win Rate %</div>
                      <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--profit)', marginTop: '2px' }}>
                        {deepData?.performance?.winRate ?? selectedArchive.winRate}%
                        <span style={{ fontSize: '0.76rem', color: mutedText, fontWeight: '600', marginLeft: '6px' }}>
                          ({deepData?.performance?.wins ?? selectedArchive.wins}W / {deepData?.performance?.losses ?? selectedArchive.losses}L)
                        </span>
                      </div>
                    </div>

                    <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.03)', border: cardBorder, borderRadius: '12px', padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Total Pips</div>
                      <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--accent-cyan)', marginTop: '2px' }}>
                        {(deepData?.performance?.totalPips ?? selectedArchive.totalPips) >= 0 ? '+' : ''}
                        {(deepData?.performance?.totalPips ?? selectedArchive.totalPips ?? 0).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* TAB 1: Profile & Deletion Details */}
                  {modalTab === 'profile' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                      <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)', border: cardBorder, borderRadius: '14px', padding: '20px' }}>
                        <h4 style={{ margin: '0 0 16px', fontSize: '0.94rem', fontWeight: '800', color: primaryText }}>
                          Archived Identity &amp; Deletion Metadata
                        </h4>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Full Name</div>
                            <div style={{ fontSize: '0.9rem', fontWeight: '700', color: primaryText, marginTop: '4px' }}>
                              {deepData?.user?.name || selectedArchive.name || 'Not provided'}
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Former User ID</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', fontWeight: '700', color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)', marginTop: '4px' }}>
                              <span>{deepData?.user?.userId || selectedArchive.userId}</span>
                              <button type="button" onClick={() => handleCopyText(deepData?.user?.userId || selectedArchive.userId, 'del-uid')} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: mutedText, padding: 0 }}>
                                {copiedField === 'del-uid' ? <Check size={14} color="var(--profit)" /> : <Copy size={14} />}
                              </button>
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Email Address</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', fontWeight: '600', color: primaryText, marginTop: '4px' }}>
                              <span>{deepData?.user?.email || selectedArchive.email || 'Not recorded'}</span>
                              {(deepData?.user?.email || selectedArchive.email) && (
                                <button type="button" onClick={() => handleCopyText(deepData?.user?.email || selectedArchive.email, 'del-email')} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: mutedText, padding: 0 }}>
                                  {copiedField === 'del-email' ? <Check size={14} color="var(--profit)" /> : <Copy size={14} />}
                                </button>
                              )}
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Mobile No.</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: '600', color: primaryText, marginTop: '4px' }}>
                              {deepData?.user?.phoneNumber || selectedArchive.phoneNumber || 'Not configured'}
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Date of Birth</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: '600', color: primaryText, marginTop: '4px' }}>
                              {deepData?.user?.dob || selectedArchive.dob || 'Not set'}
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Original Account Joined</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: '600', color: primaryText, marginTop: '4px' }}>
                              {deepData?.user?.createdAt ? new Date(deepData.user.createdAt).toLocaleString() : 'Unknown'}
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Deleted By &amp; Method</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: '600', color: '#ef4444', marginTop: '4px' }}>
                              {deepData?.user?.deletionType === 'self' ? 'Self-Deleted' : 'Admin Deleted'} ({deepData?.user?.deletedBy || selectedArchive.deletedBy})
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Security PIN Verification</div>
                            <div style={{ marginTop: '4px' }}>
                              <span style={{
                                fontSize: '0.74rem',
                                fontWeight: '700',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '3px 9px',
                                borderRadius: '6px',
                                background: deepData?.user?.verifiedWithPin ? 'rgba(0, 245, 155, 0.14)' : 'rgba(148, 163, 184, 0.12)',
                                color: deepData?.user?.verifiedWithPin ? 'var(--profit)' : mutedText
                              }}>
                                <Lock size={12} />
                                {deepData?.user?.verifiedWithPin ? 'Verified via 4-Digit PIN' : 'Deleted without self-PIN'}
                              </span>
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700', textTransform: 'uppercase' }}>Deletion Reason</div>
                            <div style={{ fontSize: '0.86rem', fontWeight: '500', color: primaryText, marginTop: '4px' }}>
                              {deepData?.user?.deletionReason || selectedArchive.deletionReason || 'No reason provided'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Settings & Stored Counts */}
                      <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)', border: cardBorder, borderRadius: '14px', padding: '20px' }}>
                        <h4 style={{ margin: '0 0 14px', fontSize: '0.94rem', fontWeight: '800', color: primaryText }}>
                          Saved Settings &amp; Purged Record Counts
                        </h4>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700' }}>Currency / Risk / Pair</div>
                            <div style={{ fontSize: '0.86rem', fontWeight: '700', color: primaryText, marginTop: '3px' }}>
                              {deepData?.user?.settings?.currency || 'USD'} • {deepData?.user?.settings?.riskPerTrade ?? 1}% • {deepData?.user?.settings?.defaultInstrument || 'EURUSD'}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700' }}>Trades / Audit Logs</div>
                            <div style={{ fontSize: '0.86rem', fontWeight: '700', color: primaryText, marginTop: '3px' }}>
                              {deepData?.counts?.trades ?? 0} trades • {deepData?.counts?.auditLogs ?? 0} logs
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700' }}>MT5 / Playbooks / Goals</div>
                            <div style={{ fontSize: '0.86rem', fontWeight: '700', color: primaryText, marginTop: '3px' }}>
                              {deepData?.counts?.mt5Accounts ?? 0} MT5 • {deepData?.counts?.playbooks ?? 0} PB • {deepData?.counts?.goals ?? 0} goals
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.72rem', color: mutedText, fontWeight: '700' }}>AI Chats / Feedback</div>
                            <div style={{ fontSize: '0.86rem', fontWeight: '700', color: primaryText, marginTop: '3px' }}>
                              {deepData?.counts?.conversations ?? 0} chats • {deepData?.counts?.feedbacks ?? 0} feedback
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: Archived Trades */}
                  {modalTab === 'trades' && (
                    <div>
                      {deepData?.archivedTradesTruncated && (
                        <div style={{ marginBottom: '12px', padding: '10px 14px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.12)', color: '#f59e0b', fontSize: '0.8rem', fontWeight: '600' }}>
                          Showing latest {deepData.recentTrades.length} of {deepData.archivedTradesTotal} archived trades. Lifetime totals above reflect all trades.
                        </div>
                      )}
                      {!deepData?.recentTrades || deepData.recentTrades.length === 0 ? (
                        <div style={{ padding: '40px 20px', textAlign: 'center', color: mutedText }}>
                          <TrendingUp size={36} style={{ opacity: 0.35, marginBottom: '10px' }} />
                          <h4 style={{ margin: '0 0 6px', color: primaryText }}>No archived trades</h4>
                          <p style={{ margin: 0, fontSize: '0.84rem' }}>This user had no logged trades before deleting their account.</p>
                        </div>
                      ) : (
                        <div style={{ border: cardBorder, borderRadius: '12px', overflow: 'hidden' }}>
                          <div style={{ overflowX: 'auto', maxHeight: '420px' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                              <thead style={{ position: 'sticky', top: 0, background: isLight ? '#f1f5f9' : '#0f172a', zIndex: 2 }}>
                                <tr>
                                  <th style={{ padding: '10px 14px', fontWeight: '700' }}>Date &amp; Time</th>
                                  <th style={{ padding: '10px 14px', fontWeight: '700' }}>Trade Name</th>
                                  <th style={{ padding: '10px 14px', fontWeight: '700' }}>Pair</th>
                                  <th style={{ padding: '10px 14px', fontWeight: '700' }}>Side</th>
                                  <th style={{ padding: '10px 14px', fontWeight: '700' }}>Setup</th>
                                  <th style={{ padding: '10px 14px', fontWeight: '700' }}>Result</th>
                                  <th style={{ padding: '10px 14px', fontWeight: '700' }}>Pips</th>
                                  <th style={{ padding: '10px 14px', fontWeight: '700', textAlign: 'right' }}>PnL ($)</th>
                                </tr>
                              </thead>
                              <tbody>
                                {deepData.recentTrades.map((t, idx) => (
                                  <tr key={`${t._id || t.tradeName}-${idx}`} style={{ borderBottom: isLight ? '1px solid #f1f5f9' : '1px solid rgba(255, 255, 255, 0.04)' }}>
                                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                                      {t.date} <span style={{ color: mutedText, fontSize: '0.74rem' }}>{t.time}</span>
                                    </td>
                                    <td style={{ padding: '10px 14px', fontWeight: '600' }}>{t.tradeName}</td>
                                    <td style={{ padding: '10px 14px', fontWeight: '700', color: 'var(--accent-cyan)' }}>{t.instrument}</td>
                                    <td style={{ padding: '10px 14px' }}>
                                      <span style={{ fontWeight: '800', fontSize: '0.72rem', color: t.direction === 'Buy' ? 'var(--profit)' : '#ef4444' }}>
                                        {t.direction?.toUpperCase()}
                                      </span>
                                    </td>
                                    <td style={{ padding: '10px 14px' }}>{normalizeSetupRating(t.setupRating, '') || '-'}</td>
                                    <td style={{ padding: '10px 14px' }}>
                                      <span style={{
                                        fontSize: '0.72rem',
                                        fontWeight: '800',
                                        padding: '2px 7px',
                                        borderRadius: '4px',
                                        background: t.result === 'WIN' ? 'rgba(0, 245, 155, 0.15)' : t.result === 'LOSS' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(148, 163, 184, 0.12)',
                                        color: t.result === 'WIN' ? 'var(--profit)' : t.result === 'LOSS' ? '#ef4444' : mutedText
                                      }}>
                                        {t.result}
                                      </span>
                                    </td>
                                    <td style={{ padding: '10px 14px', fontWeight: '600' }}>{t.pips >= 0 ? '+' : ''}{t.pips}</td>
                                    <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '800', color: t.takeProfitUSD >= 0 ? 'var(--profit)' : '#ef4444' }}>
                                      {t.takeProfitUSD >= 0 ? '+' : ''}${t.takeProfitUSD?.toLocaleString()}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: Performance & Playbook */}
                  {modalTab === 'analytics' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                      <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)', border: cardBorder, borderRadius: '14px', padding: '20px' }}>
                        <h4 style={{ margin: '0 0 14px', fontSize: '0.94rem', fontWeight: '800', color: primaryText }}>Instruments Breakdown</h4>
                        {!deepData?.performance?.instruments?.length ? (
                          <p style={{ margin: 0, fontSize: '0.84rem', color: mutedText }}>No instrument data recorded.</p>
                        ) : (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                            {deepData.performance.instruments.map((ins) => (
                              <div key={ins.instrument} style={{ padding: '12px 14px', borderRadius: '10px', background: isLight ? '#ffffff' : 'rgba(255,255,255,0.03)', border: cardBorder }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                                  <strong style={{ color: 'var(--accent-cyan)' }}>{ins.instrument}</strong>
                                  <span style={{ fontSize: '0.74rem', color: mutedText }}>{ins.tradesCount} trades</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                                  <span>WR: <strong>{ins.winRate}%</strong></span>
                                  <span style={{ color: ins.totalPnL >= 0 ? 'var(--profit)' : '#ef4444', fontWeight: '700' }}>
                                    {ins.totalPnL >= 0 ? '+' : ''}${ins.totalPnL.toLocaleString()}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)', border: cardBorder, borderRadius: '14px', padding: '20px' }}>
                        <h4 style={{ margin: '0 0 12px', fontSize: '0.94rem', fontWeight: '800', color: primaryText, display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <FileText size={15} />
                          <span>Archived Playbook Rules</span>
                        </h4>
                        {!deepData?.playbook ? (
                          <p style={{ margin: 0, fontSize: '0.84rem', color: mutedText }}>No playbook data saved.</p>
                        ) : (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '0.82rem' }}>
                            <div>
                              <span style={{ color: mutedText }}>Strategy / Model:</span>{' '}
                              <strong style={{ color: primaryText }}>{deepData.playbook.strategyName || 'Default Playbook'}</strong>
                            </div>
                            <div>
                              <span style={{ color: mutedText }}>Risk Rules:</span>{' '}
                              <strong style={{ color: primaryText }}>{deepData.playbook.maxDailyLoss ? `Max loss $${deepData.playbook.maxDailyLoss}` : 'Standard'}</strong>
                            </div>
                            <div>
                              <span style={{ color: mutedText }}>Checklist Items:</span>{' '}
                              <strong style={{ color: primaryText }}>{Array.isArray(deepData.playbook.rules) ? deepData.playbook.rules.length : 0}</strong>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: MT5, Goals & Feedback */}
                  {modalTab === 'assets' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                      <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)', border: cardBorder, borderRadius: '14px', padding: '20px' }}>
                        <h4 style={{ margin: '0 0 12px', fontSize: '0.94rem', fontWeight: '800', color: primaryText }}>
                          Archived MT5 Accounts (Masked Login)
                        </h4>
                        {!deepData?.mt5Accounts?.length ? (
                          <p style={{ margin: 0, fontSize: '0.84rem', color: mutedText }}>No MT5 accounts were connected.</p>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {deepData.mt5Accounts.map((mt, idx) => (
                              <div key={`${mt._id || mt.serverName}-${idx}`} style={{ padding: '12px 16px', borderRadius: '10px', background: isLight ? '#ffffff' : 'rgba(255,255,255,0.03)', border: cardBorder, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                                <div>
                                  <div style={{ fontWeight: '700', color: primaryText }}>{mt.serverName} • Login: {mt.maskedLogin || 'Protected'}</div>
                                  <div style={{ fontSize: '0.78rem', color: mutedText }}>{String(mt.tradeMode || 'demo').toUpperCase()} | {mt.accountType} | {mt.currency}</div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                  <div style={{ fontSize: '0.72rem', color: mutedText }}>Balance / Equity</div>
                                  <div style={{ fontWeight: '800', color: 'var(--profit)' }}>${Number(mt.balance || 0).toLocaleString()} / ${Number(mt.equity || 0).toLocaleString()}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)', border: cardBorder, borderRadius: '14px', padding: '20px' }}>
                        <h4 style={{ margin: '0 0 12px', fontSize: '0.94rem', fontWeight: '800', color: primaryText, display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <MessageSquare size={15} />
                          <span>Archived Feedback Submissions ({deepData?.feedbacks?.length || 0})</span>
                        </h4>
                        {!deepData?.feedbacks?.length ? (
                          <p style={{ margin: 0, fontSize: '0.84rem', color: mutedText }}>No feedback messages logged.</p>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {deepData.feedbacks.map((fb, idx) => (
                              <div key={`${fb._id || idx}`} style={{ padding: '10px 14px', borderRadius: '10px', background: isLight ? '#ffffff' : 'rgba(255,255,255,0.03)', border: cardBorder }}>
                                <div style={{ fontWeight: '700', fontSize: '0.84rem', color: primaryText }}>{fb.subject || fb.category || 'Feedback'}</div>
                                <div style={{ fontSize: '0.8rem', color: mutedText, marginTop: '3px' }}>{fb.message || fb.description}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div style={{
              padding: '16px 26px',
              borderTop: isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
              background: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.02)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}>
              <button
                type="button"
                onClick={() => onPurgeArchive(selectedArchive, handleCloseModal)}
                disabled={purgingId === selectedArchive.id}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#ef4444',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Trash2 size={14} />
                <span>{purgingId === selectedArchive.id ? 'Purging...' : 'Purge Archive Record'}</span>
              </button>

              <button
                type="button"
                onClick={handleCloseModal}
                style={{
                  padding: '8px 18px',
                  borderRadius: '8px',
                  border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.15)',
                  background: isLight ? '#ffffff' : 'rgba(255, 255, 255, 0.05)',
                  color: primaryText,
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
