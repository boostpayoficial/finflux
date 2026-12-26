import React from 'react';
import { X, LogOut, Shield, Sparkles, CheckCircle2, Calendar, CreditCard } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAI } from '../context/AIContext.jsx';
import { formatShortDate, getPeriodLabel, getStatusLabel } from '../lib/format.js';

export default function ProfileSheet({ isOpen, onClose, onGoToAdmin, onGoToSummary }) {
  const { user, logout } = useAuth();
  const { isReady, progress } = useAI();

  if (!isOpen || !user) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-[#0f172a] border-t sm:border border-slate-700/70 rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl animate-slide-up space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white">Minha Conta</h3>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="glass-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-slate-950 font-bold text-lg">
              {(user.name || user.email || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{user.name}</p>
              <p className="text-xs text-slate-400 truncate">{user.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
              <span>{getPeriodLabel(user.subscription_period)}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {user.subscription_period === 'lifetime' || !user.subscription_end
                  ? 'Vitalício'
                  : formatShortDate(user.subscription_end)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] pt-1">
            <span className="text-slate-400">{user.plan_name}</span>
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <CheckCircle2 className="w-3 h-3" />
              {getStatusLabel(user.subscription_status)}
            </span>
          </div>
        </div>

        {/* AI Status */}
        <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className={`w-4 h-4 ${isReady ? 'text-emerald-400' : 'text-amber-400'}`} />
            <div>
              <p className="text-xs font-semibold text-white">IA Local no Navegador</p>
              <p className="text-[11px] text-slate-400">
                {isReady ? 'Pronta e carregada do cache' : `Preparando ambiente (${progress}%)`}
              </p>
            </div>
          </div>
        </div>

        {/* Shortcuts */}
        <div className="space-y-2">
          <button
            onClick={() => {
              onClose();
              onGoToSummary();
            }}
            className="w-full flex items-center gap-2.5 rounded-2xl bg-slate-800/80 hover:bg-slate-800 px-4 py-3 text-xs font-medium text-white transition"
          >
            <Sparkles className="w-4 h-4 text-emerald-400" />
            Resumo Financeiro com IA
          </button>

          {user.role === 'admin' && (
            <button
              onClick={() => {
                onClose();
                onGoToAdmin();
              }}
              className="w-full flex items-center gap-2.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/20 border border-emerald-500/30 px-4 py-3 text-xs font-medium text-emerald-300 transition"
            >
              <Shield className="w-4 h-4" />
              Abrir Painel Administrador
            </button>
          )}

          <button
            onClick={() => {
              onClose();
              logout();
            }}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-4 py-3 text-xs font-semibold text-rose-300 transition"
          >
            <LogOut className="w-4 h-4" />
            Sair da conta
          </button>
        </div>
      </div>
    </div>
  );
}
