import React, { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  Users,
  Edit3,
  Trash2,
  X,
  Search,
  Webhook,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  UserPlus,
  Bell,
  Compass,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { formatBRL, formatShortDate, getPeriodLabel, getStatusLabel } from '../lib/format.js';

export default function AdminPanel({ onStartTour }) {
  const confirm = useConfirm();
  const [tab, setTab] = useState('users'); // 'users' | 'webhooks'
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({ totalUsers: 0, activeUsers: 0, lifetimeUsers: 0, pendingPasswordUsers: 0 });
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    phone: '',
    plan_name: 'Plano Pro',
    subscription_period: 'monthly',
    subscription_status: 'active',
    password: '',
  });
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, wRes] = await Promise.all([
        apiRequest('/api/admin/users'),
        apiRequest('/api/admin/webhooks'),
      ]);
      setUsers(uRes.users || []);
      setStats(uRes.stats || {});
      setLogs(wRes.logs || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar dados do admin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const openCreate = () => {
    setError('');
    setCreateForm({
      name: '',
      email: '',
      phone: '',
      plan_name: 'Plano Pro',
      subscription_period: 'monthly',
      subscription_status: 'active',
      password: '',
    });
    setCreating(true);
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      setCreating(false);
      showToast('Usuário criado com sucesso!');
      loadData();
    } catch (err) {
      setError(err.message || 'Erro ao criar usuário.');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (u) => {
    setEditing(u);
    setError('');
    setForm({
      name: u.name || '',
      email: u.email || '',
      phone: u.phone || '',
      plan_name: u.plan_name || 'Plano Pro',
      subscription_period: u.subscription_period || 'lifetime',
      subscription_status: u.subscription_status || 'active',
      subscription_end: u.subscription_end ? u.subscription_end.slice(0, 10) : '',
      recalculate_end: false,
      reset_password: false,
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!editing) return;
    if (form.reset_password) {
      const ok = await confirm({
        title: 'Resetar senha do usuário',
        message: `A senha atual de ${editing.email} será removida e ele precisará criar uma nova no próximo acesso. Continuar?`,
        confirmText: 'Resetar senha',
        cancelText: 'Cancelar',
        variant: 'warning',
      });
      if (!ok) return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        subscription_end:
          form.subscription_period === 'lifetime'
            ? null
            : form.recalculate_end
            ? undefined
            : form.subscription_end
            ? `${form.subscription_end} 23:59:59`
            : null,
      };
      await apiRequest(`/api/admin/users/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setEditing(null);
      showToast('Usuário atualizado com sucesso!');
      loadData();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendPushTest = async () => {
    try {
      const res = await apiRequest('/api/admin/push-test', { method: 'POST', body: JSON.stringify({}) });
      if (res.total === 0) {
        showToast('Nenhum dispositivo inscrito para push nesta conta admin.');
      } else {
        showToast(`Teste enviado (${res.sent}/${res.total} dispositivos).`);
      }
    } catch (err) {
      setError(err.message || 'Falha ao enviar push de teste.');
    }
  };

  const handleDeleteUser = async (u) => {
    const ok = await confirm({
      title: 'Excluir conta de usuário',
      message: `Excluir permanentemente a conta ${u.email} e todos os seus dados financeiros? Esta ação não pode ser desfeita.`,
      confirmText: 'Excluir conta',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      showToast('Usuário excluído.');
      loadData();
    } catch (err) {
      setError(err.message || 'Erro ao excluir usuário.');
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.plan_name?.toLowerCase().includes(q)
    );
  });

  const webhookUrl = `${window.location.origin}/api/webhook/checkout`;

  return (
    <div className="space-y-4 px-4 pt-3 pb-nav max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-emerald-400" />
            Painel Admin
          </h2>
          <p className="text-xs text-slate-400">Gerencie assinantes, planos e webhooks</p>
        </div>
        <div className="flex items-center gap-2">
          {onStartTour && (
            <button
              onClick={onStartTour}
              className="inline-flex items-center gap-1 rounded-xl glass-card text-cyan-300 hover:text-cyan-200 px-2.5 py-2 text-xs font-medium transition active:scale-95"
              title="Testar tutorial interativo"
            >
              <Compass className="w-3.5 h-3.5" />
              Tutorial
            </button>
          )}
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-2 text-xs transition active:scale-95"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Novo
          </button>
          <button
            onClick={loadData}
            className="w-9 h-9 rounded-xl glass-card flex items-center justify-center text-slate-300 hover:text-white"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="glass-card rounded-2xl p-3">
          <span className="text-[10px] text-slate-400">MRR estimado</span>
          <p className="text-lg font-bold text-emerald-400 tabular-nums">
            {formatBRL(stats.estimatedMrr || 0)}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-3">
          <span className="text-[10px] text-slate-400">Ativos / Vencidos</span>
          <p className="text-lg font-bold text-white tabular-nums">
            {stats.activeUsers || 0}{' '}
            <span className="text-xs font-medium text-rose-400">/ {stats.expiredUsers || 0}</span>
          </p>
        </div>
        <div className="glass-card rounded-2xl p-3">
          <span className="text-[10px] text-slate-400">Total / Vitalícios</span>
          <p className="text-lg font-bold text-cyan-400 tabular-nums">
            {stats.totalUsers || 0}{' '}
            <span className="text-xs font-medium text-slate-400">({stats.lifetimeUsers || 0})</span>
          </p>
        </div>
        <div className="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] text-slate-400">Push inscritos</span>
            <p className="text-lg font-bold text-amber-300 tabular-nums">{stats.pushSubscribers || 0}</p>
          </div>
          <button
            onClick={handleSendPushTest}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 px-2.5 py-1.5 text-[10px] font-semibold transition"
          >
            <Bell className="w-3 h-3" />
            Testar
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-900 border border-slate-800">
        <button
          onClick={() => setTab('users')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
            tab === 'users'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'text-slate-400'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Usuários ({users.length})
        </button>
        <button
          onClick={() => setTab('webhooks')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
            tab === 'webhooks'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'text-slate-400'
          }`}
        >
          <Webhook className="w-3.5 h-3.5" />
          Webhooks ({logs.length})
        </button>
      </div>

      {tab === 'users' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail ou plano..."
              className="w-full bg-slate-900 border border-slate-700/70 focus:border-emerald-500 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-white outline-none"
            />
          </div>

          <div className="space-y-2.5">
            {filteredUsers.map((u) => (
              <div key={u.id} className="glass-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-white truncate">{u.name || 'Sem nome'}</p>
                      {u.role === 'admin' && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                          Admin
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate">{u.email}</p>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      u.subscription_status === 'active'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : u.subscription_status === 'expired'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {getStatusLabel(u.subscription_status)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                  <span className="rounded-lg bg-slate-900/90 border border-slate-700/60 px-2 py-0.5">
                    {u.plan_name}
                  </span>
                  <span className="rounded-lg bg-slate-900/90 border border-slate-700/60 px-2 py-0.5 text-cyan-300">
                    {getPeriodLabel(u.subscription_period)}
                  </span>
                  <span className="text-slate-400">
                    Venc: {u.subscription_period === 'lifetime' || !u.subscription_end ? 'Vitalício' : formatShortDate(u.subscription_end)}
                  </span>
                  {!u.has_password && (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <KeyRound className="w-3 h-3" /> 1º acesso
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-800/70">
                  <span className="text-[10px] text-slate-500">
                    {u.transaction_count || 0} lançamentos
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEdit(u)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 text-[11px] font-medium transition"
                    >
                      <Edit3 className="w-3 h-3" />
                      Editar
                    </button>
                    {u.role !== 'admin' && (
                      <button
                        onClick={() => handleDeleteUser(u)}
                        className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'webhooks' && (
        <div className="space-y-3">
          <div className="glass-card rounded-2xl p-3.5 space-y-1">
            <span className="text-[10px] font-semibold uppercase text-emerald-400">
              Endpoint do Webhook (POST)
            </span>
            <p className="text-xs text-white font-mono break-all bg-slate-950 rounded-xl p-2 border border-slate-800">
              {webhookUrl}
            </p>
          </div>

          {logs.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-500">
              Nenhum webhook recebido ainda.
            </div>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div key={log.id} className="glass-card rounded-2xl p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">{log.event || 'evento'}</span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        log.status === 'ok'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">{log.customer_email}</p>
                  <p className="text-[11px] text-slate-300">{log.message}</p>
                  <p className="text-[10px] text-slate-500">{log.created_at}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create User Modal */}
      {creating && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#0f172a] border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Novo usuário</h3>
              <button
                onClick={() => setCreating(false)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="text-[11px] text-slate-400 mb-1 block">Nome</label>
                <input
                  type="text"
                  autoFocus
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="Nome completo"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-400 mb-1 block">E-mail *</label>
                <input
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  placeholder="cliente@exemplo.com"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Telefone</label>
                  <input
                    type="text"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                    placeholder="5511999998888"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Plano</label>
                  <input
                    type="text"
                    value={createForm.plan_name}
                    onChange={(e) => setCreateForm({ ...createForm, plan_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Período</label>
                  <select
                    value={createForm.subscription_period}
                    onChange={(e) => setCreateForm({ ...createForm, subscription_period: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  >
                    <option value="trial_1d">Teste (1 dia)</option>
                    <option value="monthly">Mensal</option>
                    <option value="quarterly">Trimestral</option>
                    <option value="annual">Anual</option>
                    <option value="lifetime">Vitalício</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Status</label>
                  <select
                    value={createForm.subscription_status}
                    onChange={(e) => setCreateForm({ ...createForm, subscription_status: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  >
                    <option value="active">Ativo</option>
                    <option value="expired">Expirado</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 mb-1 block">
                  Senha inicial (opcional)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  placeholder="Deixe em branco para criar no 1º acesso"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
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
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-bold rounded-2xl py-3 text-sm disabled:opacity-60"
              >
                {saving ? 'Criando...' : 'Criar usuário'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#0f172a] border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 pb-safe animate-slide-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Editar usuário</h3>
              <button
                onClick={() => setEditing(null)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-3">
              <div>
                <label className="text-[11px] text-slate-400 mb-1 block">Nome</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-400 mb-1 block">E-mail</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Telefone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Plano</label>
                  <input
                    type="text"
                    value={form.plan_name}
                    onChange={(e) => setForm({ ...form, plan_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Período</label>
                  <select
                    value={form.subscription_period}
                    onChange={(e) => setForm({ ...form, subscription_period: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  >
                    <option value="trial_1d">Teste (1 dia)</option>
                    <option value="monthly">Mensal</option>
                    <option value="quarterly">Trimestral</option>
                    <option value="annual">Anual</option>
                    <option value="lifetime">Vitalício</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Status</label>
                  <select
                    value={form.subscription_status}
                    onChange={(e) => setForm({ ...form, subscription_status: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  >
                    <option value="active">Ativo</option>
                    <option value="expired">Expirado</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </div>
              </div>

              {form.subscription_period !== 'lifetime' && (
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">Data de vencimento</label>
                  <input
                    type="date"
                    value={form.subscription_end}
                    disabled={form.recalculate_end}
                    onChange={(e) => setForm({ ...form, subscription_end: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none disabled:opacity-50"
                  />
                  <label className="flex items-center gap-2 mt-2 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={form.recalculate_end}
                      onChange={(e) => setForm({ ...form, recalculate_end: e.target.checked })}
                      className="rounded accent-emerald-500"
                    />
                    Recalcular vencimento a partir de hoje (mesmo dia do mês)
                  </label>
                </div>
              )}

              <label className="flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2.5 text-[11px] text-amber-200">
                <input
                  type="checkbox"
                  checked={form.reset_password}
                  onChange={(e) => setForm({ ...form, reset_password: e.target.checked })}
                  className="rounded accent-amber-500"
                />
                Resetar senha (pedir nova senha no próximo acesso)
              </label>

              {error && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-bold rounded-2xl py-3 text-sm disabled:opacity-60"
              >
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
