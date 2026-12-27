import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Repeat,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Edit3,
  Trash2,
  X,
  PauseCircle,
  PlayCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  formatBRL,
  formatMonthLabel,
  getCategoryMeta,
  getCurrencyMeta,
  getCurrentMonthKey,
  getPaymentLabel,
  shiftMonth,
} from '../lib/format.js';
import CurrencyInput from './CurrencyInput.jsx';

export default function RecurringBillsView({ month, refreshKey, onBillPaid }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const currency = user?.currency || 'BRL';
  const currencyMeta = getCurrencyMeta(currency);

  const [bills, setBills] = useState([]);
  const [summary, setSummary] = useState({ totalMonthly: 0, totalPaid: 0, totalPending: 0, overdueCount: 0 });
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    title: '',
    amount: 0,
    category: 'Contas',
    due_day: 10,
    start_month: month || getCurrentMonthKey(),
    payment_method: 'pix',
    notes: '',
    active: true,
  });
  const [saving, setSaving] = useState(false);
  const [payingId, setPayingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest(`/api/recurring?month=${encodeURIComponent(month)}`);
      setBills(data.bills || []);
      setSummary(data.summary || { totalMonthly: 0, totalPaid: 0, totalPending: 0, overdueCount: 0 });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadBills();
  }, [loadBills, refreshKey]);

  const openCreate = () => {
    setEditing(null);
    setError('');
    setForm({
      title: '',
      amount: 0,
      category: 'Contas',
      due_day: 10,
      start_month: month || getCurrentMonthKey(),
      payment_method: 'pix',
      notes: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (bill) => {
    setEditing(bill);
    setError('');
    setForm({
      title: bill.title || '',
      amount: Number(bill.amount) || 0,
      category: bill.category || 'Contas',
      due_day: Number(bill.due_day) || 10,
      start_month: bill.start_month || month || getCurrentMonthKey(),
      payment_method: bill.payment_method || 'pix',
      notes: bill.notes || '',
      active: Boolean(bill.active),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.title.trim()) {
      setError('Informe o nome da conta fixa.');
      return;
    }
    if (!form.amount || Number(form.amount) <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }

    setSaving(true);
    try {
      const startMonth = /^\d{4}-\d{2}$/.test(String(form.start_month || ''))
        ? String(form.start_month)
        : (month || getCurrentMonthKey());

      const payload = {
        ...form,
        title: form.title.trim(),
        amount: Number(form.amount),
        due_day: Math.min(31, Math.max(1, Number(form.due_day) || 1)),
        start_month: startMonth,
      };

      if (editing) {
        await apiRequest(`/api/recurring/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/recurring', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      if (startMonth > month) {
        setNotice(`Conta agendada para iniciar em ${formatMonthLabel(startMonth)}.`);
        setTimeout(() => setNotice(''), 5000);
      } else {
        setNotice('');
      }
      loadBills();
    } catch (err) {
      setError(err.message || 'Erro ao salvar conta fixa.');
    } finally {
      setSaving(false);
    }
  };

  const handlePay = async (bill) => {
    const ok = await confirm({
      title: 'Marcar como paga',
      message: `Confirmar pagamento de "${bill.title}" (${formatBRL(bill.amount)})? Ela será lançada automaticamente nas despesas do mês.`,
      confirmText: 'Pagar e lançar',
      cancelText: 'Cancelar',
      variant: 'default',
    });
    if (!ok) return;

    setPayingId(bill.id);
    try {
      await apiRequest(`/api/recurring/${bill.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ month, createTransaction: true }),
      });
      loadBills();
      onBillPaid?.();
    } catch (err) {
      console.error(err);
    } finally {
      setPayingId(null);
    }
  };

  const handleToggleActive = async (bill) => {
    try {
      await apiRequest(`/api/recurring/${bill.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !bill.active }),
      });
      loadBills();
    } catch {}
  };

  const handleDelete = async (bill) => {
    const ok = await confirm({
      title: 'Excluir conta fixa',
      message: `Deseja excluir permanentemente "${bill.title}"? Os lançamentos já pagos no extrato não serão removidos.`,
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/recurring/${bill.id}`, { method: 'DELETE' });
      if (editing?.id === bill.id) setModalOpen(false);
      loadBills();
    } catch {}
  };

  return (
    <div className="space-y-4 animate-fade-in-up">
      {/* Header action */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Repeat className="w-4 h-4 text-emerald-400" />
            Custos Fixos Mensais
          </h3>
          <p className="text-[11px] text-slate-400">
            Cadastre contas com dia de vencimento para nunca esquecer
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-2 text-xs transition active:scale-95"
        >
          <Plus className="w-4 h-4" />
          Conta
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-3 gap-2">
        <div className="glass-card rounded-2xl p-3">
          <span className="text-[10px] text-slate-400 block">Total fixo</span>
          <p className="text-xs font-bold text-white tabular-nums mt-0.5">
            {formatBRL(summary.totalMonthly)}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-3">
          <span className="text-[10px] text-emerald-300/90 block">Pagas</span>
          <p className="text-xs font-bold text-emerald-400 tabular-nums mt-0.5">
            {formatBRL(summary.totalPaid)}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-3">
          <span className="text-[10px] text-amber-300/90 block">Pendentes</span>
          <p className="text-xs font-bold text-amber-300 tabular-nums mt-0.5">
            {formatBRL(summary.totalPending)}
          </p>
        </div>
      </div>

      {notice && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {summary.overdueCount > 0 && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            Você tem <strong>{summary.overdueCount}</strong>{' '}
            {summary.overdueCount === 1 ? 'conta vencida' : 'contas vencidas'} neste mês.
          </span>
        </div>
      )}

      {/* Bills List */}
      {loading ? (
        <div className="glass-card rounded-3xl p-8 text-center text-xs text-slate-400">
          Carregando contas fixas...
        </div>
      ) : bills.length === 0 ? (
        <div className="glass-card rounded-3xl p-6 text-center space-y-3">
          <CalendarClock className="w-8 h-8 text-slate-500 mx-auto" />
          <div>
            <p className="text-sm font-semibold text-white">Nenhuma conta fixa cadastrada</p>
            <p className="text-xs text-slate-400 mt-0.5">
              Adicione aluguel, internet, energia, academia ou assinaturas mensais.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5 pt-1">
            {['Aluguel', 'Internet', 'Energia', 'Academia', 'Água'].map((preset) => (
              <button
                key={preset}
                onClick={() => {
                  openCreate();
                  setForm((f) => ({
                    ...f,
                    title: preset,
                    category: preset === 'Aluguel' ? 'Moradia' : preset === 'Academia' ? 'Lazer' : 'Contas',
                  }));
                }}
                className="rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 px-2.5 py-1.5 text-[11px] text-slate-300"
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {bills.map((bill) => {
            const meta = getCategoryMeta(bill.category, 'expense');
            return (
              <div
                key={bill.id}
                className={`glass-card rounded-2xl p-3.5 space-y-2.5 ${!bill.active ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center text-base shrink-0"
                      style={{ backgroundColor: `${meta.color}20` }}
                    >
                      {meta.emoji}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{bill.title}</p>
                      <p className="text-[11px] text-slate-400">
                        Vence dia <strong className="text-slate-200">{bill.due_day}</strong> · {getPaymentLabel(bill.payment_method)}
                        {bill.start_month ? ` · Desde ${formatMonthLabel(bill.start_month)}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-white tabular-nums">{formatBRL(bill.amount)}</p>
                    {bill.status === 'paid' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" /> Pago
                      </span>
                    )}
                    {bill.status === 'overdue' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-400">
                        <AlertCircle className="w-3 h-3" /> Vencida
                      </span>
                    )}
                    {bill.status === 'pending' && (
                      <span className="text-[10px] font-semibold text-amber-300">Pendente</span>
                    )}
                    {bill.status === 'paused' && (
                      <span className="text-[10px] font-semibold text-slate-400">Pausada</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEdit(bill)}
                      className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition"
                      aria-label="Editar"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleToggleActive(bill)}
                      className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition"
                      aria-label={bill.active ? 'Pausar' : 'Ativar'}
                    >
                      {bill.active ? <PauseCircle className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />}
                    </button>
                    <button
                      onClick={() => handleDelete(bill)}
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition"
                      aria-label="Excluir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {bill.active && !bill.isPaid && (
                    <button
                      onClick={() => handlePay(bill)}
                      disabled={payingId === bill.id}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 px-3 py-1.5 text-[11px] font-semibold transition active:scale-95 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {payingId === bill.id ? 'Lançando...' : 'Pagar e lançar'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0f172a] border-t sm:border border-slate-700/70 rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">
                {editing ? 'Editar conta fixa' : 'Nova conta recorrente'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Nome da conta</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex: Aluguel, Internet, Academia..."
                  className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-4 py-3 text-sm text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Valor ({currencyMeta.symbol})</label>
                  <CurrencyInput
                    value={form.amount}
                    onChange={(val) => setForm({ ...form, amount: val })}
                    currency={currency}
                    required
                    className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3.5 py-3 text-sm font-bold text-white tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Dia de vencimento</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={form.due_day}
                    onChange={(e) => setForm({ ...form, due_day: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3.5 py-3 text-sm font-bold text-white tabular-nums outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-400">Mês da primeira fatura</label>
                  <div className="flex items-center gap-1.5">
                    {[
                      { label: 'Mês atual', val: getCurrentMonthKey() },
                      { label: 'Próximo mês', val: shiftMonth(getCurrentMonthKey(), 1) },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setForm({ ...form, start_month: opt.val })}
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                          form.start_month === opt.val
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-800/80 text-slate-400 hover:text-slate-200 border border-slate-700/70'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="month"
                  required
                  value={form.start_month}
                  onChange={(e) => setForm({ ...form, start_month: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3.5 py-3 text-xs font-semibold text-white outline-none [color-scheme:dark]"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  A cobrança passa a aparecer e ser contabilizada a partir deste mês.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Categoria</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3 py-3 text-xs text-white outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.emoji} {c.id}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Forma de pagamento</label>
                  <select
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3 py-3 text-xs text-white outline-none"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400 mb-1 block">Observações (opcional)</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Ex: Débito automático..."
                  className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-4 py-2.5 text-xs text-white outline-none"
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
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-bold rounded-2xl py-3.5 text-sm shadow-lg transition active:scale-[0.98] disabled:opacity-60"
              >
                {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar conta fixa'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
