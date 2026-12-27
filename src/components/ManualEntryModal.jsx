import React, { useEffect, useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  getCurrencyMeta,
  getTodayStr,
} from '../lib/format.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import CurrencyInput from './CurrencyInput.jsx';

export default function ManualEntryModal({
  isOpen,
  initialType = 'expense',
  editingTransaction = null,
  onClose,
  onSaved,
}) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const currency = user?.currency || 'BRL';
  const currencyMeta = getCurrencyMeta(currency);

  const [type, setType] = useState(initialType);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState('Alimentação');
  const [date, setDate] = useState(getTodayStr());
  const [time, setTime] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('pix');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingTransaction) {
      setType(editingTransaction.type);
      setTitle(editingTransaction.title || '');
      setAmount(Number(editingTransaction.amount) || 0);
      setCategory(editingTransaction.category || (editingTransaction.type === 'income' ? 'Salário' : 'Outros'));
      setDate(editingTransaction.date || getTodayStr());
      setTime(editingTransaction.time || '');
      setPaymentMethod(editingTransaction.payment_method || 'other');
      setNotes(editingTransaction.notes || '');
    } else {
      const nextType = initialType === 'income' ? 'income' : 'expense';
      setType(nextType);
      setTitle('');
      setAmount(0);
      setCategory(nextType === 'income' ? 'Salário' : 'Alimentação');
      setDate(getTodayStr());
      setTime(new Date().toTimeString().slice(0, 5));
      setPaymentMethod(nextType === 'income' ? 'transfer' : 'pix');
      setNotes('');
    }
  }, [isOpen, initialType, editingTransaction]);

  if (!isOpen) return null;

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeSwitch = (nextType) => {
    setType(nextType);
    setCategory(nextType === 'income' ? 'Salário' : 'Alimentação');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const numAmount = Number(String(amount).replace(',', '.'));
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type,
        title: title.trim() || (type === 'income' ? category : 'Despesa'),
        amount: numAmount,
        category,
        date,
        time,
        payment_method: paymentMethod,
        source: editingTransaction?.source || 'manual',
        notes: notes.trim(),
      };

      if (editingTransaction) {
        await apiRequest(`/api/transactions/${editingTransaction.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/transactions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao salvar lançamento.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTransaction) return;
    const ok = await confirm({
      title: 'Excluir lançamento',
      message: `Deseja excluir permanentemente "${editingTransaction.title}"? Esta ação não pode ser desfeita.`,
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await apiRequest(`/api/transactions/${editingTransaction.id}`, {
        method: 'DELETE',
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao excluir.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0f172a] border-t sm:border border-slate-700/70 rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl animate-slide-up">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white">
            {editingTransaction ? 'Editar lançamento' : 'Novo lançamento manual'}
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Type Switch */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-900 border border-slate-800 mb-4">
          <button
            type="button"
            onClick={() => handleTypeSwitch('expense')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition ${
              type === 'expense'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Despesa / Gasto
          </button>
          <button
            type="button"
            onClick={() => handleTypeSwitch('income')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition ${
              type === 'income'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Rendimento / Entrada
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Valor ({currencyMeta.symbol})</label>
            <CurrencyInput
              value={amount}
              onChange={setAmount}
              currency={currency}
              autoFocus
              required
              className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-4 py-3 text-xl font-bold text-white tabular-nums outline-none"
            />
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">
              {type === 'income' ? 'Origem / Descrição' : 'Estabelecimento / Descrição'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={type === 'income' ? 'Ex: Salário empresa X' : 'Ex: Supermercado Center'}
              className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-4 py-3 text-sm text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3 py-3 text-xs text-white outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Pagamento</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Data (atual ou futura)</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3 py-3 text-xs text-white outline-none"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Hora (opcional)</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-3 py-3 text-xs text-white outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 -mt-1.5">
            {[
              { label: 'Ontem', delta: -1 },
              { label: 'Hoje', delta: 0 },
              { label: 'Amanhã', delta: 1 },
            ].map((shortcut) => {
              const d = new Date();
              d.setDate(d.getDate() + shortcut.delta);
              const target = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
              const active = date === target;
              return (
                <button
                  key={shortcut.label}
                  type="button"
                  onClick={() => setDate(target)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  {shortcut.label}
                </button>
              );
            })}
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Observações (opcional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anotação adicional..."
              className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-4 py-2.5 text-xs text-white outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            {editingTransaction && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="px-4 py-3.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 flex items-center justify-center transition"
                aria-label="Excluir lançamento"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className={`flex-1 font-bold rounded-2xl py-3.5 text-sm shadow-lg transition active:scale-[0.98] disabled:opacity-60 ${
                type === 'income'
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950'
                  : 'bg-gradient-to-r from-rose-500 to-orange-500 text-white'
              }`}
            >
              {saving ? 'Salvando...' : editingTransaction ? 'Salvar alterações' : type === 'income' ? 'Adicionar rendimento' : 'Adicionar gasto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
