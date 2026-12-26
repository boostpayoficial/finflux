import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { initLocalLLM, MODEL_ID } from '../lib/aiEngine.js';

const AIContext = createContext(null);

export function AIProvider({ children, enabled = true }) {
  const [state, setState] = useState({
    status: 'idle', // idle | downloading | loading | ready | error
    progress: 0,
    loaded: 0,
    total: 0,
    stage: 'Preparando ambiente de IA...',
    error: null,
    modelId: MODEL_ID,
  });

  const startedRef = useRef(false);

  const startInit = useCallback(() => {
    setState((prev) => ({
      ...prev,
      status: 'downloading',
      error: null,
      stage: 'Preparando ambiente de IA local...',
      progress: prev.progress > 0 ? prev.progress : 2,
    }));

    initLocalLLM((update) => {
      setState((prev) => ({
        ...prev,
        status: update.status || prev.status,
        progress: update.progress ?? prev.progress,
        loaded: update.loaded ?? prev.loaded,
        total: update.total ?? prev.total,
        stage: update.stage || prev.stage,
        error: update.error || null,
      }));
    }).catch((err) => {
      console.error('[AIProvider] Erro ao inicializar modelo local:', err);
    });
  }, []);

  // Auto-download in background on first access — NO manual button required
  useEffect(() => {
    if (!enabled) return;
    if (startedRef.current) return;
    startedRef.current = true;
    startInit();
  }, [enabled, startInit]);

  const retry = useCallback(() => {
    startedRef.current = true;
    startInit();
  }, [startInit]);

  const isReady = state.status === 'ready';

  return (
    <AIContext.Provider value={{ ...state, isReady, retry }}>
      {children}
    </AIContext.Provider>
  );
}

export function useAI() {
  const ctx = useContext(AIContext);
  if (!ctx) throw new Error('useAI must be used inside AIProvider');
  return ctx;
}
