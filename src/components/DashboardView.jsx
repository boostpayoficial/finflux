import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Wallet,
  Plus,
  Sparkles,
  Calendar,
  ArrowUpRight,
  Lock,
  Mic,
  Flame,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  Tooltip,
} from 'recharts';
import {
  formatBRL,
  formatMonthLabel,
  formatShortDate,
  getCategoryMeta,
  getPaymentLabel,
  shiftMonth,
} from '../lib/format.js';
import { useAI } from '../context/AIContext.jsx';
import BudgetsSection from './BudgetsSection.jsx';

export default function DashboardView({
  month,
  onChangeMonth,
  data,
  loading,
  refreshKey,
  onOpenVoice,
  onOpenManual,
  onGoToTransactions,
  onGoToSummary,
  onEditTransaction,
}) {
  const { isReady } = useAI();
  const summary = data?.summary || {
    monthlyIncome: 0,
    monthlyExpense: 0,
    balance: 0,
    todayExpense: 0,
    todayIncome: 0,
    spentPercent: 0,
    savingsRate: 0,
    transactionCount: 0,
  };
  const topCategories = data?.topCategories || [];
  const dailySeries = data?.dailySeries || [];
  const recent = data?.recentTransactions || [];
  const paymentMethods = data?.paymentMethods || [];

  const isNegative = summary.balance < 0;
  const spentBarWidth = Math.min(summary.spentPercent || 0, 100);

  return (
    <div className="space-y-4 px-4 pt-3 pb-nav max-w-lg mx-auto animate-fade-in-up">
      {/* Month Selector */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => onChangeMonth(shiftMonth(month, -1))}
          className="w-9 h-9 rounded-xl glass-card flex items-center justify-center text-slate-300 hover:text-white active:scale-95 transition"
          aria-label="Mês anterior"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Calendar className="w-4 h-4 text-emerald-400" />
          <span>{formatMonthLabel(month)}</span>
        </div>
        <button
          onClick={() => onChangeMonth(shiftMonth(month, 1))}
          className="w-9 h-9 rounded-xl glass-card flex items-center justify-center text-slate-300 hover:text-white active:scale-95 transition"
          aria-label="Próximo mês"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Balance Hero Card */}
      <div data-tour="balance-card" className="relative overflow-hidden rounded-3xl p-5 bg-gradient-to-br from-emerald-950/90 via-[#0f1d2e] to-slate-900 border border-emerald-500/25 shadow-xl">
        <div
          className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.22) 0%, transparent 70%)' }}
        />

        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-medium text-emerald-300/90 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5" />
            Saldo disponível no mês
          </span>
          <div className="flex items-center gap-1.5">
            {summary.streakDays > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300">
                <Flame className="w-3 h-3" />
                {summary.streakDays}d
              </span>
            )}
            {summary.monthlyIncome > 0 && (
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  summary.savingsRate >= 20
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : summary.savingsRate >= 0
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-red-500/20 text-red-300'
                }`}
              >
                {summary.savingsRate >= 0 ? `Economia ${summary.savingsRate}%` : `Déficit ${Math.abs(summary.savingsRate)}%`}
              </span>
            )}
          </div>
        </div>

        <p
          className={`text-3xl font-extrabold tracking-tight tabular-nums ${
            loading ? 'opacity-50' : isNegative ? 'text-red-400' : 'text-white'
          }`}
        >
          {formatBRL(summary.balance)}
        </p>

        {/* Income vs Expense Deduction Bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1.5">
            <span>Comprometido da renda</span>
            <span className="font-semibold tabular-nums">
              {summary.monthlyIncome > 0 ? `${summary.spentPercent}%` : 'Defina sua renda'}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-950/70 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                spentBarWidth >= 95
                  ? 'bg-gradient-to-r from-red-500 to-rose-400'
                  : spentBarWidth >= 75
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                  : 'bg-gradient-to-r from-emerald-500 to-teal-300'
              }`}
              style={{ width: `${spentBarWidth}%` }}
            />
          </div>
        </div>

        {/* Income / Expense Pills */}
        <div className="grid grid-cols-2 gap-2.5 mt-4">
          <div className="rounded-2xl bg-slate-950/50 border border-emerald-500/15 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/90">
              <TrendingUp className="w-3.5 h-3.5" />
              Entradas do mês
            </div>
            <p className="text-sm font-bold text-white mt-0.5 tabular-nums">
              {formatBRL(summary.monthlyIncome)}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-950/50 border border-rose-500/15 px-3 py-2.5">
            <div className="flex items-center justify-between gap-1 text-[11px] text-rose-300/90">
              <span className="flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5" />
                Gastos do mês
              </span>
              {summary.expenseDeltaPercent !== null && summary.expenseDeltaPercent !== undefined && (
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                    summary.expenseDeltaPercent <= 0
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {summary.expenseDeltaPercent > 0 ? `+${summary.expenseDeltaPercent}%` : `${summary.expenseDeltaPercent}%`}
                </span>
              )}
            </div>
            <p className="text-sm font-bold text-white mt-0.5 tabular-nums">
              {formatBRL(summary.monthlyExpense)}
            </p>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div data-tour="quick-actions" className="grid grid-cols-4 gap-2">
        <button
          onClick={onOpenVoice}
          className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl border transition active:scale-95 ${
            isReady
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
              : 'bg-slate-800/60 border-slate-700 text-slate-400'
          }`}
        >
          {isReady ? <Mic className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
          <span className="text-[11px] font-medium">Por áudio</span>
        </button>

        <button
          onClick={() => onOpenManual('expense')}
          className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl glass-card text-rose-300 hover:border-rose-500/30 transition active:scale-95"
        >
          <Plus className="w-5 h-5" />
          <span className="text-[11px] font-medium">Gasto</span>
        </button>

        <button
          onClick={() => onOpenManual('income')}
          className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl glass-card text-emerald-300 hover:border-emerald-500/30 transition active:scale-95"
        >
          <TrendingUp className="w-5 h-5" />
          <span className="text-[11px] font-medium">Renda</span>
        </button>

        <button
          onClick={onGoToSummary}
          className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl glass-card text-cyan-300 hover:border-cyan-500/30 transition active:scale-95"
        >
          <Sparkles className="w-5 h-5" />
          <span className="text-[11px] font-medium">Resumo</span>
        </button>
      </div>

      {/* Today's Spending Highlight */}
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-card rounded-2xl p-3.5">
          <span className="text-[11px] text-slate-400 font-medium">Gastos hoje</span>
          <p className="text-lg font-bold text-rose-400 mt-0.5 tabular-nums">
            {formatBRL(summary.todayExpense)}
          </p>
          <span className="text-[10px] text-slate-500">
            {summary.transactionCount} lanç. no mês
          </span>
        </div>
        <div className="glass-card rounded-2xl p-3.5">
          <span className="text-[11px] text-slate-400 font-medium">Entradas hoje</span>
          <p className="text-lg font-bold text-emerald-400 mt-0.5 tabular-nums">
            {formatBRL(summary.todayIncome)}
          </p>
          <span className="text-[10px] text-slate-500">
            {topCategories[0] ? `Top: ${topCategories[0].category}` : 'Sem gastos'}
          </span>
        </div>
      </div>

      {/* Top Spending Categories Chart */}
      <div className="glass-card rounded-3xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-white">Categorias com mais gastos</h3>
          <span className="text-[11px] text-slate-400">{topCategories.length} categorias</span>
        </div>

        {topCategories.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Grave um áudio ou adicione um gasto para ver a análise por categoria.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="h-44 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={topCategories}
                    dataKey="total"
                    nameKey="category"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={3}
                    isAnimationActive={false}
                  >
                    {topCategories.map((entry) => {
                      const meta = getCategoryMeta(entry.category, 'expense');
                      return <Cell key={entry.category} fill={meta.color} stroke="transparent" />;
                    })}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatBRL(value)}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(148,163,184,0.25)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc',
                      boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
                    }}
                    itemStyle={{ color: '#f8fafc', fontWeight: 600 }}
                    labelStyle={{ color: '#94a3b8', fontWeight: 500 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2.5">
              {topCategories.slice(0, 6).map((cat) => {
                const meta = getCategoryMeta(cat.category, 'expense');
                return (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-slate-200 font-medium">
                        <span>{meta.emoji}</span>
                        <span>{cat.category}</span>
                      </span>
                      <span className="tabular-nums text-slate-300 font-semibold">
                        {formatBRL(cat.total)}{' '}
                        <span className="text-[10px] text-slate-500 font-normal">({cat.percent}%)</span>
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-800/80 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(cat.percent, 100)}%`,
                          backgroundColor: meta.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Category Monthly Budgets / Goals */}
      <BudgetsSection month={month} refreshKey={refreshKey} />

      {/* Daily Spending Trend */}
      {summary.monthlyExpense > 0 && (
        <div className="glass-card rounded-3xl p-4">
          <h3 className="text-sm font-semibold text-white mb-3">Evolução diária de gastos</h3>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySeries.filter((_, i) => i % 1 === 0)}>
                <XAxis
                  dataKey="day"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  interval={4}
                />
                <Tooltip
                  formatter={(value) => [formatBRL(value), 'Gasto']}
                  labelFormatter={(label) => `Dia ${label}`}
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148,163,184,0.25)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#f8fafc',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
                  }}
                  itemStyle={{ color: '#34d399', fontWeight: 600 }}
                  labelStyle={{ color: '#94a3b8', fontWeight: 500 }}
                />
                <Bar dataKey="expense" fill="#10b981" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Payment Methods */}
      {paymentMethods.length > 0 && (
        <div className="glass-card rounded-3xl p-4">
          <h3 className="text-sm font-semibold text-white mb-3">Formas de pagamento</h3>
          <div className="flex flex-wrap gap-2">
            {paymentMethods.map((pm) => (
              <div
                key={pm.method}
                className="flex items-center gap-2 rounded-xl bg-slate-900/70 border border-slate-700/60 px-3 py-2 text-xs"
              >
                <span className="text-slate-300 font-medium">{getPaymentLabel(pm.method)}</span>
                <span className="text-emerald-400 font-semibold tabular-nums">
                  {formatBRL(pm.total)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Transactions */}
      <div className="glass-card rounded-3xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-white">Últimos lançamentos</h3>
          <button
            onClick={onGoToTransactions}
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-0.5"
          >
            Ver todos
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recent.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Nenhum lançamento neste mês ainda.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {recent.map((tx) => {
              const meta = getCategoryMeta(tx.category, tx.type);
              const isIncome = tx.type === 'income';
              return (
                <button
                  key={tx.id}
                  onClick={() => onEditTransaction(tx)}
                  className="w-full flex items-center justify-between gap-3 py-3 text-left hover:bg-slate-800/30 rounded-xl px-1.5 -mx-1.5 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center text-base shrink-0"
                      style={{ backgroundColor: `${meta.color}20` }}
                    >
                      {meta.emoji}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{tx.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {tx.category} · {formatShortDate(tx.date)}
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
