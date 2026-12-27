import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { initLocalLLM, MODEL_ID } from '../lib/aiEngine.js';

const AIContext = createContext(null);

export function AIProvider({ children, enabled = true }) {
  const [state, setState] = useState({
    status: 'idle', // idle | downloading | loading | ready | error
    progress: 0,
    loaded: 0,
    total: 0,
    stage: 'Preparando seu assistente...',
    error: null,
    modelId: MODEL_ID,
  });

  const startedRef = useRef(false);

  const startInit = useCallback(() => {
    const isMobile =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

    // On mobile phones, NEVER download/allocate the heavy ~500MB WASM model in-tab:
    // keeps the app instant (<1s startup), silky 60fps, and eliminates Android Chrome
    // "Ah, não!" out-of-memory tab crashes completely!
    if (isMobile) {
      setState((prev) => ({
        ...prev,
        status: 'ready',
        progress: 100,
        loaded: 0,
        total: 0,
        error: null,
        stage: 'Assistente pronto!',
      }));
      return;
    }

    // Ask desktop browsers to keep Cache API storage permanently
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }

    const alreadyCached = (() => {
      try {
        return localStorage.getItem('finflux_ai_ready_v1') === '1';
      } catch {
        return false;
      }
    })();

    // If the model is already permanently cached on this device, mark the UI as ready
    // immediately so we DON'T spin up the heavy WASM heap on Dashboard open (instant 60fps!).
    // The worker loads lazily from disk cache only when the user opens Scan/Audio/Report.
    if (alreadyCached) {
      setState((prev) => ({
        ...prev,
        status: 'ready',
        progress: 100,
        loaded: 0,
        total: 0,
        error: null,
        stage: 'Assistente pronto!',
      }));
      return;
    }

    setState((prev) => ({
      ...prev,
      status: 'downloading',
      error: null,
      stage: 'Preparando seu assistente...',
      progress: prev.progress > 0 ? prev.progress : 2,
    }));

    initLocalLLM((update) => {
      if (update?.status === 'ready') {
        try {
          localStorage.setItem('finflux_ai_ready_v1', '1');
        } catch {}
        if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          navigator.storage.persist().catch(() => {});
        }
      }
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
      console.error('[AIProvider] Erro ao inicializar assistente:', err);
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
