import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Wifi, WifiOff, X } from 'lucide-react';

const ToastContext = createContext(null);

const DEFAULT_DURATIONS = {
  error: 5500,
  warning: 5000,
  success: 3600,
  info: 4000
};

const ICON_BY_TYPE = {
  error: AlertCircle,
  warning: AlertTriangle,
  success: CheckCircle2,
  info: Info
};

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true
  );
  const [justReconnected, setJustReconnected] = useState(false);

  const timersRef = useRef(new Map());
  const recentKeysRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback((messageOrOptions, maybeType = 'info', maybeOptions = {}) => {
    const opts = typeof messageOrOptions === 'string'
      ? { message: messageOrOptions, type: maybeType, ...maybeOptions }
      : (messageOrOptions || {});

    const message = String(opts.message || '').trim();
    if (!message) return null;

    const type = ['error', 'warning', 'success', 'info'].includes(opts.type) ? opts.type : 'info';
    const title = opts.title ? String(opts.title).trim() : '';
    const dedupeKey = opts.dedupeKey || `${type}:${title}:${message}`;
    const now = Date.now();

    // Suppress duplicate parallel notifications for the same failure within 2.5 seconds
    const lastShownAt = recentKeysRef.current.get(dedupeKey) || 0;
    if (now - lastShownAt < 2500) {
      return null;
    }
    recentKeysRef.current.set(dedupeKey, now);

    // Prune stale dedupe history periodically
    if (recentKeysRef.current.size > 50) {
      for (const [key, ts] of recentKeysRef.current.entries()) {
        if (now - ts > 10000) recentKeysRef.current.delete(key);
      }
    }

    const id = `toast_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const durationMs = typeof opts.durationMs === 'number'
      ? opts.durationMs
      : (DEFAULT_DURATIONS[type] || 4200);
    const onClick = typeof opts.onClick === 'function' ? opts.onClick : null;
    const actionHint = typeof opts.actionHint === 'string' && opts.actionHint.trim()
      ? opts.actionHint.trim()
      : null;

    setToasts((prev) => {
      const withoutDup = prev.filter((t) => t.dedupeKey !== dedupeKey);
      return [...withoutDup.slice(-2), { id, type, title, message, dedupeKey, onClick, actionHint }];
    });

    if (durationMs > 0) {
      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    }

    return id;
  }, [dismissToast]);

  useEffect(() => {
    const timersMap = timersRef.current;
    return () => {
      timersMap.forEach((timer) => clearTimeout(timer));
      timersMap.clear();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    let reconnectTimer = null;
    const handleOffline = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      setIsOnline(false);
      setJustReconnected(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        setJustReconnected(false);
      }, 4000);
      window.dispatchEvent(new CustomEvent('network:reconnected'));
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast, isOnline, justReconnected }}>
      {!isOnline && (
        <div className="tj-connectivity-banner tj-connectivity-offline" role="status" aria-live="polite">
          <WifiOff size={16} />
          <span>Unable to connect. Please check your internet connection.</span>
        </div>
      )}
      {isOnline && justReconnected && (
        <div className="tj-connectivity-banner tj-connectivity-online" role="status" aria-live="polite">
          <Wifi size={16} />
          <span>Internet connection restored. You can retry or refresh data safely.</span>
        </div>
      )}

      {children}

      {toasts.length > 0 && (
        <div className="tj-toast-stack" aria-live="polite" aria-atomic="false">
          {toasts.map((toast) => {
            const Icon = ICON_BY_TYPE[toast.type] || Info;
            const isClickable = typeof toast.onClick === 'function';
            const handleActivate = () => {
              if (!isClickable) return;
              toast.onClick();
              dismissToast(toast.id);
            };
            return (
              <div
                key={toast.id}
                className={`tj-toast tj-toast-${toast.type}${isClickable ? ' tj-toast-clickable' : ''}`}
                role={toast.type === 'error' ? 'alert' : 'status'}
                tabIndex={isClickable ? 0 : undefined}
                onClick={isClickable ? handleActivate : undefined}
                onKeyDown={isClickable ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleActivate();
                  }
                } : undefined}
              >
                <span className="tj-toast-icon" aria-hidden="true">
                  <Icon size={17} />
                </span>
                <div className="tj-toast-body">
                  {toast.title && <div className="tj-toast-title">{toast.title}</div>}
                  <div className="tj-toast-message">{toast.message}</div>
                  {toast.actionHint && <div className="tj-toast-hint">{toast.actionHint}</div>}
                </div>
                <button
                  type="button"
                  className="tj-toast-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    dismissToast(toast.id);
                  }}
                  aria-label="Dismiss notification"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => null,
      dismissToast: () => {},
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
      justReconnected: false
    };
  }
  return ctx;
};
