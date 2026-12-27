import React from 'react';
import { Sparkles, Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { useAI } from '../context/AIContext.jsx';
import { formatBytes } from '../lib/format.js';

export default function AIStatusBanner() {
  const { status, progress, loaded, total, stage, error, retry } = useAI();

  if (status === 'ready' || status === 'idle') {
    return null;
  }

  if (status === 'error') {
    return (
      <div className="w-full max-w-lg mx-auto px-4 mt-3 animate-fade-in-up">
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-amber-200">
                Não foi possível preparar o assistente
              </p>
              <p className="text-[11px] text-amber-200/75 mt-0.5">
                {error || 'Verifique sua conexão e tente novamente.'}
              </p>
            </div>
          </div>
          <button
            onClick={retry}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 px-2.5 py-1.5 text-[11px] font-medium transition"
          >
            <RefreshCw className="w-3 h-3" />
            Tentar
          </button>
        </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-lg mx-auto px-4 mt-3 animate-fade-in-up">
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3.5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-emerald-500/20 flex items-center justify-center shrink-0">
            <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-200 truncate">
              Preparando seu assistente...
            </p>
            <p className="text-[11px] text-emerald-200/75 truncate">
              Não feche o app até finalizar
            </p>
          </div>
        </div>
        <span className="text-xs font-bold text-emerald-300 tabular-nums shrink-0">
          {progress}%
        </span>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-2 rounded-full bg-slate-900/90 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-300"
          style={{ width: `${Math.max(4, progress)}%` }}
        />
      </div>

      <div className="flex items-center justify-between mt-1.5 text-[10px] text-slate-400">
        <span className="flex items-center gap-1 truncate">
          <Sparkles className="w-3 h-3 text-emerald-400 shrink-0" />
          <span className="truncate">{stage}</span>
        </span>
        {total > 0 && (
          <span className="tabular-nums shrink-0 ml-2">
            {formatBytes(loaded)} / {formatBytes(total)}
          </span>
        )}
      </div>
      </div>
    </div>
  );
}
