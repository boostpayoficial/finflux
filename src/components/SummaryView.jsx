import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, Loader2, Calendar, Trash2, Lock, MessageSquare, FileBarChart2 } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { generateFinancialSummary } from '../lib/aiEngine.js';
import { useAI } from '../context/AIContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { formatShortDate, getTodayStr } from '../lib/format.js';
import ChatView from './ChatView.jsx';

function getPresetRange(preset) {
  const now = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = fmt(now);

  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { label: 'Últimos 7 dias', start: fmt(start), end: today };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { label: 'Este mês', start: fmt(start), end: today };
  }
  if (preset === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { label: 'Mês passado', start: fmt(start), end: fmt(end) };
  }
  if (preset === '90d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 89);
    return { label: 'Últimos 90 dias', start: fmt(start), end: today };
  }
  if (preset === 'year') {
    const start = new Date(now.getFullYear(), 0, 1);
    return { label: `Ano ${now.getFullYear()}`, start: fmt(start), end: today };
  }
  return { label: 'Hoje', start: today, end: today };
}

function renderMarkdownLite(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('### ')) {
      return (
        <h4 key={i} className="text-sm font-bold text-emerald-300 mt-3 mb-1">
          {trimmed.replace(/^###\s+/, '')}
        </h4>
      );
    }
    if (trimmed.startsWith('- ')) {
      const content = trimmed.replace(/^-\s+/, '');
      return (
        <li
          key={i}
          className="text-xs text-slate-200 ml-4 list-disc leading-relaxed"
          dangerouslySetInnerHTML={{
            __html: content
              .replace(/</g, '&lt;')
              .replace(/\*\*(.*?)\*\*/g, '<strong class="text-white font-semibold">$1</strong>'),
          }}
        />
      );
    }
    if (!trimmed) return <div key={i} className="h-1.5" />;
    return (
      <p
        key={i}
        className="text-xs text-slate-200 leading-relaxed"
        dangerouslySetInnerHTML={{
          __html: trimmed
            .replace(/</g, '&lt;')
            .replace(/\*\*(.*?)\*\*/g, '<strong class="text-white font-semibold">$1</strong>'),
        }}
      />
    );
  });
}

export default function SummaryView() {
  const { isReady, progress } = useAI();
  const confirm = useConfirm();
  const [subTab, setSubTab] = useState('chat'); // 'chat' | 'report'
  const [preset, setPreset] = useState('month');
  const [startDate, setStartDate] = useState(getPresetRange('month').start);
  const [endDate, setEndDate] = useState(getTodayStr());
  const [generating, setGenerating] = useState(false);
  const [currentSummary, setCurrentSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    try {
      const data = await apiRequest('/api/summaries');
      setHistory(data.summaries || []);
    } catch {}
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const selectPreset = (id) => {
    setPreset(id);
    if (id !== 'custom') {
      const range = getPresetRange(id);
      setStartDate(range.start);
      setEndDate(range.end);
    }
  };

  const handleGenerate = async () => {
    setError('');
    if (!startDate || !endDate || startDate > endDate) {
      setError('Selecione um intervalo de datas válido.');
      return;
    }

    const periodLabel =
      preset === 'custom'
        ? `${formatShortDate(startDate)} a ${formatShortDate(endDate)}`
        : getPresetRange(preset).label;

    setGenerating(true);
    try {
      const stats = await apiRequest(
        `/api/summaries/stats?start=${encodeURIComponent(startDate)}&end=${encodeURIComponent(endDate)}`
      );
      const summaryText = await generateFinancialSummary(stats, periodLabel);
      const saved = await apiRequest('/api/summaries', {
        method: 'POST',
        body: JSON.stringify({
          period_label: periodLabel,
          start_date: startDate,
          end_date: endDate,
          summary_text: summaryText,
          stats,
        }),
      });
      setCurrentSummary(saved.summary);
      loadHistory();
    } catch (err) {
      setError(err.message || 'Não foi possível gerar o resumo.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: 'Excluir resumo',
      message: 'Deseja excluir este resumo financeiro? Esta ação não pode ser desfeita.',
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/summaries/${id}`, { method: 'DELETE' });
      setHistory((prev) => prev.filter((s) => s.id !== id));
      if (currentSummary?.id === id) setCurrentSummary(null);
    } catch {}
  };

  return (
    <div className="space-y-4 px-4 pt-3 pb-nav max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-400" />
            Assistente Financeiro
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Converse sobre seus dados ou gere relatórios por período.
          </p>
        </div>
      </div>

      {/* Mode switcher: Chat | Relatório */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-900 border border-slate-800">
        <button
          onClick={() => setSubTab('chat')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
            subTab === 'chat'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          Chat IA
        </button>
        <button
          onClick={() => setSubTab('report')}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
            subTab === 'report'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileBarChart2 className="w-3.5 h-3.5" />
          Relatório
        </button>
      </div>

      {subTab === 'chat' ? (
        <ChatView />
      ) : (
        <>

      {/* Period Selector */}
      <div className="glass-card rounded-3xl p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'today', label: 'Hoje' },
            { id: '7d', label: '7 dias' },
            { id: 'month', label: 'Este mês' },
            { id: 'last_month', label: 'Mês passado' },
            { id: '90d', label: '90 dias' },
            { id: 'year', label: 'Este ano' },
            { id: 'custom', label: 'Personalizado' },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => selectPreset(p.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                preset === p.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-900/70 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[10px] text-slate-400 mb-1 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> Início
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset('custom');
                setStartDate(e.target.value);
              }}
              className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-2.5 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-400 mb-1 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> Fim
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset('custom');
                setEndDate(e.target.value);
              }}
              className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-2.5 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <button
          onClick={handleGenerate}
          disabled={generating}
          className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-bold rounded-2xl py-3.5 text-sm shadow-lg shadow-emerald-950/50 transition active:scale-[0.98]"
        >
          {generating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Gerando análise financeira...
            </>
          ) : !isReady ? (
            <>
              <Lock className="w-4 h-4" />
              Gerar resumo rápido ({progress}%)
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Gerar resumo financeiro
            </>
          )}
        </button>
      </div>

      {/* Active Summary Card */}
      {currentSummary && (
        <div className="glass-card rounded-3xl p-5 border border-emerald-500/25 space-y-2 animate-fade-in-up">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-semibold text-emerald-300">
              {currentSummary.period_label}
            </span>
            <span className="text-[10px] text-slate-400">
              {formatShortDate(currentSummary.start_date)} — {formatShortDate(currentSummary.end_date)}
            </span>
          </div>
          <div className="space-y-1">{renderMarkdownLite(currentSummary.summary_text)}</div>
        </div>
      )}

      {/* Saved History */}
      {history.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-1">
            Resumos anteriores
          </h3>
          {history.map((item) => (
            <div
              key={item.id}
              className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-3"
            >
              <button
                onClick={() => setCurrentSummary(item)}
                className="flex-1 text-left min-w-0"
              >
                <p className="text-sm font-semibold text-white truncate">{item.period_label}</p>
                <p className="text-[11px] text-slate-400">
                  {formatShortDate(item.start_date)} — {formatShortDate(item.end_date)}
                </p>
              </button>
              <button
                onClick={() => handleDelete(item.id)}
                className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
}
