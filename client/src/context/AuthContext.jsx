import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import {
  getReminderScopeKey,
  markPostSignupNotificationPrompt,
  requestDeviceNotificationPermission
} from '../utils/reminderHelper';

const AuthContext = createContext(null);

const clearSessionClientCaches = () => {
  localStorage.removeItem('tradejourn_token');
  localStorage.removeItem('tradejourn_ai_chat_v3');
  localStorage.removeItem('tradejourn_ai_chat_guest');
  sessionStorage.removeItem('tradejourn_dismissed_pin_prompt');
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('tradejourn_token'));
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState(null);

  const isLoggingOutRef = useRef(false);

  const handleSessionExpiredState = useCallback((noticeMessage = 'Your session has expired. Please sign in again.') => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    clearSessionClientCaches();
    setToken(null);
    setUser(null);
    setAuthNotice(noticeMessage);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.location.href = '/';
    }
    setTimeout(() => {
      isLoggingOutRef.current = false;
    }, 300);
  }, []);

  const initAuth = useCallback(async (retryCount = 0) => {
    try {
      // Only perform intentional explicit demo login when requested cleanly on empty session
      if (typeof window !== 'undefined' && window.location.search.includes('demo=true') && !localStorage.getItem('tradejourn_token')) {
        const demoData = await api.demoLogin();
        localStorage.setItem('tradejourn_token', demoData.token);
        setUser(demoData.user);
        setToken(demoData.token);
        setAuthNotice(null);
        setLoading(false);
        return;
      }

      const existingToken = localStorage.getItem('tradejourn_token');
      if (existingToken) {
        const data = await api.getMe();
        setUser(data.user);
        setAuthNotice(null);
      } else {
        setUser(null);
        setToken(null);
      }
    } catch (err) {
      // Temporary outages / DB dropouts / cold-starts must NOT log users out or switch to demo
      const isTransient = err.status === 500
        || err.status === 502
        || err.status === 503
        || err.status === 504
        || err.code === 'NETWORK_ERROR'
        || err.code === 'REQUEST_TIMEOUT';

      if (isTransient && retryCount < 2) {
        setTimeout(() => initAuth(retryCount + 1), 1500);
        return;
      }

      if (err.status === 401 || err.code === 'SESSION_EXPIRED' || err.code === 'TOKEN_INVALIDATED') {
        handleSessionExpiredState('Your session has expired. Please sign in again.');
      } else {
        // Temporary backend/DB issue: preserve existing session token and keep current auth state
        console.warn('Temporary backend issue during session check; preserving session token:', err.code || err.status);
      }
    } finally {
      if (retryCount === 0 || !localStorage.getItem('tradejourn_token')) {
        setLoading(false);
      }
    }
  }, [handleSessionExpiredState]);

  useEffect(() => {
    initAuth();

    const onUnauthorized = () => {
      handleSessionExpiredState('Your session has expired. Please sign in again.');
    };

    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
  }, [initAuth, handleSessionExpiredState]);

  const login = async (credentials) => {
    const data = await api.login(credentials);
    localStorage.setItem('tradejourn_token', data.token);
    sessionStorage.removeItem('tradejourn_dismissed_pin_prompt');
    setAuthNotice(null);
    setToken(data.token);
    setUser(data.user);
    return data;
  };

  const register = async (userData) => {
    const data = await api.register(userData);
    localStorage.setItem('tradejourn_token', data.token);
    markPostSignupNotificationPrompt(getReminderScopeKey(data.user));
    // Trigger browser / phone APK notification permission prompt cleanly right after signup
    requestDeviceNotificationPermission().catch(() => {});
    setAuthNotice(null);
    setToken(data.token);
    setUser(data.user);
    return data;
  };

  const switchDemo = async () => {
    setLoading(true);
    try {
      const data = await api.demoLogin();
      localStorage.setItem('tradejourn_token', data.token);
      setAuthNotice(null);
      setToken(data.token);
      setUser(data.user);
      return data;
    } finally {
      setLoading(false);
    }
  };

  const socialLogin = async (payload) => {
    setLoading(true);
    try {
      const data = await api.socialLogin(payload);
      localStorage.setItem('tradejourn_token', data.token);
      setAuthNotice(null);
      setToken(data.token);
      setUser(data.user);
      return data;
    } finally {
      setLoading(false);
    }
  };

  const performSignOut = async (revokeRequest) => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    try {
      const isDemo = user?.role === 'demo' || user?.isDemo || user?.email === 'protrader@tradejourn.com';
      // Demo logout is strictly client-side to prevent invalidating sessions for other demo visitors
      if (!isDemo && token && typeof revokeRequest === 'function') {
        await revokeRequest().catch(() => {});
      }
    } finally {
      clearSessionClientCaches();
      setAuthNotice(null);
      setToken(null);
      setUser(null);
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.location.href = '/';
      }
      setTimeout(() => {
        isLoggingOutRef.current = false;
      }, 300);
    }
  };

  const logout = () => performSignOut(() => api.logout());

  const logoutAll = () => performSignOut(() => api.logoutAllSessions());

  const deleteAccount = async ({ securityPin, reason = '' }) => {
    const data = await api.deleteOwnAccount({ securityPin, reason });
    clearSessionClientCaches();
    setAuthNotice('Your TradeJourn account has been permanently deleted.');
    setToken(null);
    setUser(null);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.location.href = '/';
    }
    return data;
  };

  const updateUserSettings = async (newSettings) => {
    const data = await api.updateSettings(newSettings);
    setUser(data.user);
    return data.user;
  };

  const changeSecurityPin = async (payload) => {
    const data = await api.changeSecurityPin(payload);
    if (data?.user) {
      setUser(data.user);
    }
    return data;
  };

  const changePassword = async (payload) => {
    const data = await api.changePassword(payload);
    clearSessionClientCaches();
    setAuthNotice('Password updated successfully. Please sign in with your new password.');
    setToken(null);
    setUser(null);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.location.href = '/';
    }
    return data;
  };

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        authNotice,
        clearAuthNotice,
        login,
        register,
        demoLogin: switchDemo,
        socialLogin,
        logout,
        logoutAll,
        deleteAccount,
        updateUserSettings,
        changeSecurityPin,
        changePassword
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
