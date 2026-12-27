import React, { useEffect, useState, useCallback } from 'react';
import { Search, Plus, Sparkles, Download } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  formatBRL,
  formatShortDate,
  getCategoryMeta,
  getPaymentLabel,
} from '../lib/format.js';

export default function TransactionsView({
  refreshKey,
  onOpenManual,
  onEditTransaction,
}) {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (categoryFilter !== 'all') params.set('category', categoryFilter);
      if (search.trim()) params.set('search', search.trim());
      const data = await apiRequest(`/api/transactions?${params.toString()}`);
      setTransactions(data.transactions || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, categoryFilter, search]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load, refreshKey]);

  const allCategories = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES.filter((i) => i.id !== 'Outros')];
  const totalIn = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
  const totalOut = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

  return (
    <div className="space-y-4 px-4 pt-3 pb-nav max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Extrato Completo</h2>
          <p className="text-xs text-slate-400">
            {transactions.length} lançamentos encontrados
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/api/transactions/export/csv"
            download="finflux-extrato.csv"
            className="inline-flex items-center gap-1 rounded-xl glass-card text-slate-200 hover:text-emerald-300 font-medium px-2.5 py-2 text-xs transition active:scale-95"
            aria-label="Exportar CSV"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </a>
          <button
            onClick={() => onOpenManual('expense')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-2 text-xs transition active:scale-95"
          >
            <Plus className="w-4 h-4" />
            Manual
          </button>
        </div>
      </div>

      {/* Totals strip */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="glass-card rounded-2xl px-3.5 py-2.5">
          <span className="text-[10px] text-slate-400">Total entradas</span>
          <p className="text-sm font-bold text-emerald-400 tabular-nums">{formatBRL(totalIn)}</p>
        </div>
        <div className="glass-card rounded-2xl px-3.5 py-2.5">
          <span className="text-[10px] text-slate-400">Total saídas</span>
          <p className="text-sm font-bold text-rose-400 tabular-nums">{formatBRL(totalOut)}</p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar estabelecimento, categoria..."
            className="w-full bg-slate-900/90 border border-slate-700/70 focus:border-emerald-500 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'expense', label: 'Gastos' },
            { id: 'income', label: 'Entradas' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setTypeFilter(f.id)}
              className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
                typeFilter === f.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'glass-card text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="shrink-0 bg-slate-900 border border-slate-700/70 rounded-xl px-3 py-1.5 text-xs text-slate-300 outline-none"
          >
            <option value="all">Todas categorias</option>
            {allCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.id}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Transactions List */}
      <div className="glass-card rounded-3xl p-2">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Carregando lançamentos...</div>
        ) : transactions.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 px-4">
            Nenhum lançamento encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {transactions.map((tx) => {
              const meta = getCategoryMeta(tx.category, tx.type);
              const isIncome = tx.type === 'income';
              const isAI = tx.source === 'receipt_ai' || tx.source === 'statement_ai';
              return (
                <button
                  key={tx.id}
                  onClick={() => onEditTransaction(tx)}
                  className="w-full flex items-center justify-between gap-3 p-3 hover:bg-slate-800/40 rounded-2xl text-left transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center text-base shrink-0"
                      style={{ backgroundColor: `${meta.color}20` }}
                    >
                      {meta.emoji}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-medium text-white truncate">{tx.title}</p>
                        {isAI && (
                          <Sparkles className="w-3 h-3 text-emerald-400 shrink-0" title="Extraído via IA" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">
                        {tx.category} · {getPaymentLabel(tx.payment_method)} · {formatShortDate(tx.date)}
                        {tx.time ? ` ${tx.time}` : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-sm font-bold tabular-nums shrink-0 ${
                      isIncome ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {isIncome ? '+' : '-'} {formatBRL(tx.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
