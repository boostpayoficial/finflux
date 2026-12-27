import React, { useEffect, useState } from 'react';
import { X, LogOut, Shield, Sparkles, CheckCircle2, Calendar, CreditCard, Coins, Save, Compass } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useAI } from '../context/AIContext.jsx';
import { apiRequest } from '../lib/api.js';
import { CURRENCIES, formatShortDate, getPeriodLabel, getStatusLabel } from '../lib/format.js';

export default function ProfileSheet({ isOpen, onClose, onGoToAdmin, onGoToSummary, onStartTour, onProfileUpdated }) {
  const { user, logout, updateUserState } = useAuth();
  const { isReady, progress } = useAI();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('BRL');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !user) return;
    setName(user.name || '');
    setPhone(user.phone || '');
    setCurrency(user.currency || 'BRL');
    setSavedMsg('');
    setError('');
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const data = await apiRequest('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: name.trim(), phone: phone.trim(), currency }),
      });
      updateUserState(data.user);
      setSavedMsg('Perfil e moeda atualizados!');
      onProfileUpdated?.();
      setTimeout(() => setSavedMsg(''), 2500);
    } catch (err) {
      setError(err.message || 'Erro ao salvar perfil.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0f172a] border-t sm:border border-slate-700/70 rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl animate-slide-up space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white">Minha Conta</h3>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Account Summary */}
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

        {/* Editable Profile & Default Currency */}
        <form onSubmit={handleSaveProfile} className="glass-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Coins className="w-4 h-4 text-emerald-400" />
            Dados do Perfil e Moeda Padrão
          </div>

          <div>
            <label className="text-[11px] text-slate-400 mb-1 block">Nome</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-400 mb-1 block">Telefone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(00) 00000-0000"
              className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-400 mb-1.5 block">Moeda padrão da conta</label>
            <div className="grid grid-cols-3 gap-2">
              {Object.values(CURRENCIES).map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setCurrency(c.code)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition ${
                    currency === c.code
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-slate-950 border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="text-sm block leading-none mb-1">{c.symbol}</span>
                  <span className="text-[10px]">{c.code}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          {savedMsg && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savedMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full flex items-center justify-center gap-1.5 bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-bold rounded-xl py-2.5 text-xs disabled:opacity-60 transition active:scale-[0.98]"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Salvando...' : 'Salvar preferências'}
          </button>
        </form>

        {/* AI Status */}
        <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className={`w-4 h-4 ${isReady ? 'text-emerald-400' : 'text-amber-400'}`} />
            <div>
              <p className="text-xs font-semibold text-white">Assistente Inteligente</p>
              <p className="text-[11px] text-slate-400">
                {isReady ? 'Pronto para uso' : `Preparando (${progress}%)`}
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

          {onStartTour && (
            <button
              onClick={() => {
                onClose();
                onStartTour();
              }}
              className="w-full flex items-center gap-2.5 rounded-2xl bg-slate-800/80 hover:bg-slate-800 px-4 py-3 text-xs font-medium text-cyan-300 transition"
            >
              <Compass className="w-4 h-4" />
              Rever tutorial do app
            </button>
          )}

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
