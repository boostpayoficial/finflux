import React, { useEffect, useState, useCallback } from 'react';
import { Target, Plus, Trash2, X, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { EXPENSE_CATEGORIES, formatBRL, getCategoryMeta, getCurrencyMeta } from '../lib/format.js';
import CurrencyInput from './CurrencyInput.jsx';

export default function BudgetsSection({ month, refreshKey }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const currency = user?.currency || 'BRL';
  const currencyMeta = getCurrencyMeta(currency);

  const [budgets, setBudgets] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState('Mercado');
  const [limit, setLimit] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await apiRequest(`/api/budgets?month=${encodeURIComponent(month)}`);
      setBudgets(data.budgets || []);
    } catch {}
  }, [month]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!limit || Number(limit) <= 0) {
      setError('Informe um limite mensal válido.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/budgets', {
        method: 'POST',
        body: JSON.stringify({ category, monthly_limit: Number(limit) }),
      });
      setModalOpen(false);
      setLimit(0);
      load();
    } catch (err) {
      setError(err.message || 'Erro ao salvar meta.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (b) => {
    const ok = await confirm({
      title: 'Remover meta',
      message: `Deseja remover o limite mensal da categoria "${b.category}"?`,
      confirmText: 'Remover',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/budgets/${b.id}`, { method: 'DELETE' });
      load();
    } catch {}
  };

  return (
    <div data-tour="budgets-card" className="glass-card rounded-3xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
          <Target className="w-4 h-4 text-emerald-400" />
          Metas por categoria
        </h3>
        <button
          onClick={() => {
            setError('');
            setLimit(0);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 px-2.5 py-1 text-[11px] font-semibold transition active:scale-95"
        >
          <Plus className="w-3.5 h-3.5" />
          Meta
        </button>
      </div>

      {budgets.length === 0 ? (
        <p className="text-xs text-slate-500 py-2 text-center">
          Defina tetos mensais (ex: Mercado, Lazer) para receber alertas ao chegar em 80% e 100%.
        </p>
      ) : (
        <div className="space-y-3">
          {budgets.map((b) => {
            const meta = getCategoryMeta(b.category, 'expense');
            const barColor =
              b.status === 'exceeded'
                ? 'bg-rose-500'
                : b.status === 'warning'
                ? 'bg-amber-400'
                : 'bg-emerald-400';

            return (
              <div key={b.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(b.category);
                      setLimit(b.monthly_limit);
                      setModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 text-slate-200 font-medium truncate"
                  >
                    <span>{meta.emoji}</span>
                    <span>{b.category}</span>
                    {b.status !== 'ok' && (
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          b.status === 'exceeded' ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      />
                    )}
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="tabular-nums text-[11px] text-slate-300">
                      <strong className={b.status === 'exceeded' ? 'text-rose-400' : 'text-white'}>
                        {formatBRL(b.spent)}
                      </strong>{' '}
                      / {formatBRL(b.monthly_limit)}
                    </span>
                    <button
                      onClick={() => handleDelete(b)}
                      className="text-slate-600 hover:text-rose-400"
                      aria-label="Remover meta"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.min(b.percent, 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#0f172a] border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h4 className="text-sm font-bold text-white">Definir meta mensal</h4>
              <button
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="text-[11px] text-slate-400 mb-1 block">Categoria</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 mb-1 block">Limite mensal ({currencyMeta.symbol})</label>
                <CurrencyInput
                  value={limit}
                  onChange={setLimit}
                  currency={currency}
                  autoFocus
                  required
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm font-bold text-white tabular-nums outline-none focus:border-emerald-500"
                />
              </div>
              {error && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-bold rounded-2xl py-3 text-xs disabled:opacity-60"
              >
                {saving ? 'Salvando...' : 'Salvar meta'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
