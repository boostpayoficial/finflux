import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  TrendingUp,
  TrendingDown,
  Wallet,
  Repeat,
} from 'lucide-react';
import {
  formatBRL,
  formatMonthLabel,
  formatShortDate,
  getCategoryMeta,
  shiftMonth,
} from '../lib/format.js';
import RecurringBillsView from './RecurringBillsView.jsx';

export default function IncomeView({
  month,
  onChangeMonth,
  dashboardData,
  refreshKey,
  onBillPaid,
  onOpenManual,
  onEditTransaction,
}) {
  const [subTab, setSubTab] = useState('incomes'); // 'incomes' | 'recurring'
  const summary = dashboardData?.summary || {
    monthlyIncome: 0,
    monthlyExpense: 0,
    balance: 0,
  };
  const incomeCategories = dashboardData?.incomeCategories || [];
  const incomeItems = (dashboardData?.recentTransactions || []).filter((t) => t.type === 'income');

  return (
    <div className="space-y-4 px-4 pt-3 pb-nav max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Rendas e Contas Fixas</h2>
          <p className="text-xs text-slate-400">
            Rendimentos mensais e custos fixos recorrentes
          </p>
        </div>
        {subTab === 'incomes' && (
          <button
            onClick={() => onOpenManual('income')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-2 text-xs transition active:scale-95"
          >
            <Plus className="w-4 h-4" />
            Renda
          </button>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-900 border border-slate-800">
        <button
          onClick={() => setSubTab('incomes')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
            subTab === 'incomes'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          Rendimentos
        </button>
        <button
          onClick={() => setSubTab('recurring')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
            subTab === 'recurring'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Repeat className="w-3.5 h-3.5" />
          Contas Fixas
        </button>
      </div>

      {/* Month Switcher */}
      <div className="flex items-center justify-between glass-card rounded-2xl p-2">
        <button
          onClick={() => onChangeMonth(shiftMonth(month, -1))}
          className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-300"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm font-semibold text-white">{formatMonthLabel(month)}</span>
        <button
          onClick={() => onChangeMonth(shiftMonth(month, 1))}
          className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-300"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {subTab === 'recurring' ? (
        <RecurringBillsView month={month} refreshKey={refreshKey} onBillPaid={onBillPaid} />
      ) : (
        <>

      {/* Deduction Summary Card */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-emerald-300 text-xs font-medium">
            <TrendingUp className="w-4 h-4" />
            Total de rendimentos
          </div>
          <span className="text-lg font-bold text-emerald-400 tabular-nums">
            {formatBRL(summary.monthlyIncome)}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-rose-300 text-xs font-medium">
            <TrendingDown className="w-4 h-4" />
            Custos deduzidos
          </div>
          <span className="text-base font-semibold text-rose-400 tabular-nums">
            - {formatBRL(summary.monthlyExpense)}
          </span>
        </div>

        <div className="h-px bg-slate-700/60" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-white text-sm font-semibold">
            <Wallet className="w-4 h-4 text-emerald-400" />
            Valor restante no mês
          </div>
          <span
            className={`text-xl font-extrabold tabular-nums ${
              summary.balance < 0 ? 'text-rose-400' : 'text-white'
            }`}
          >
            {formatBRL(summary.balance)}
          </span>
        </div>
      </div>

      {/* Breakdown by income type */}
      {incomeCategories.length > 0 && (
        <div className="glass-card rounded-3xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">Origens da renda</h3>
          {incomeCategories.map((cat) => {
            const meta = getCategoryMeta(cat.category, 'income');
            return (
              <div key={cat.category} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-slate-200 font-medium">
                    <span>{meta.emoji}</span>
                    <span>{cat.category}</span>
                  </span>
                  <span className="font-semibold text-emerald-400 tabular-nums">
                    {formatBRL(cat.total)} ({cat.percent}%)
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(cat.percent, 100)}%`, backgroundColor: meta.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Income Entry Chips */}
      <div className="glass-card rounded-3xl p-4">
        <h3 className="text-sm font-semibold text-white mb-2.5">Adicionar rápido</h3>
        <div className="flex flex-wrap gap-2">
          {['💼 Salário', '🏢 Pró-labore', '📈 Lucro', '🏦 Empréstimo', '💻 Freelance'].map((chip) => (
            <button
              key={chip}
              onClick={() => onOpenManual('income')}
              className="rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 px-3 py-2 text-xs font-medium text-emerald-200 transition active:scale-95"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Recent Income Entries */}
      <div className="glass-card rounded-3xl p-4">
        <h3 className="text-sm font-semibold text-white mb-2">Entradas recentes</h3>
        {incomeItems.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Nenhum rendimento cadastrado neste mês. Adicione seu salário ou lucro para acompanhar as deduções automaticamente.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {incomeItems.map((tx) => {
              const meta = getCategoryMeta(tx.category, 'income');
              return (
                <button
                  key={tx.id}
                  onClick={() => onEditTransaction(tx)}
                  className="w-full flex items-center justify-between py-2.5 text-left hover:bg-slate-800/30 rounded-xl px-1.5 -mx-1.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${meta.color}20` }}
                    >
                      {meta.emoji}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{tx.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {tx.category} · {formatShortDate(tx.date)}
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-emerald-400 tabular-nums shrink-0">
                    + {formatBRL(tx.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
