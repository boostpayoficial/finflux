import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest, clearUserBrowserState } from '../lib/api.js';
import { setActiveCurrency } from '../lib/format.js';
import { syncReminderPlanState } from '../lib/notifications.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest('/api/auth/me');
      const u = data.user || null;
      setActiveCurrency(u?.currency || 'BRL');
      syncReminderPlanState(u, false);
      setUser(u);
      setAuthError('');
    } catch (err) {
      setActiveCurrency('BRL');
      if (err.status === 403) {
        syncReminderPlanState(null, true);
      }
      setUser(null);
      if (err.status === 403 && err.message) {
        setAuthError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const completeLogin = useCallback((loggedUser) => {
    clearUserBrowserState();
    setActiveCurrency(loggedUser?.currency || 'BRL');
    setUser(loggedUser);
    setAuthError('');
  }, []);

  const updateUserState = useCallback((updatedUser) => {
    setActiveCurrency(updatedUser?.currency || 'BRL');
    setUser(updatedUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    clearUserBrowserState();
    setActiveCurrency('BRL');
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, authError, completeLogin, updateUserState, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
