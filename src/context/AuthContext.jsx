import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest, clearUserBrowserState } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest('/api/auth/me');
      setUser(data.user || null);
      setAuthError('');
    } catch (err) {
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
    setUser(loggedUser);
    setAuthError('');
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    clearUserBrowserState();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, authError, completeLogin, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
