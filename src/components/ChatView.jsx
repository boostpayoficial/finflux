import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, Loader2, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { askFinancialAssistant } from '../lib/aiEngine.js';
import { useAI } from '../context/AIContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function detectPeriodFromQuestion(question, fallbackPreset) {
  const q = String(question || '').toLowerCase();
  const now = new Date();
  const today = fmtDate(now);

  if (/hoje|dia de hoje/.test(q)) {
    return { label: 'Hoje', start: today, end: today };
  }
  if (/ontem/.test(q)) {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const ys = fmtDate(y);
    return { label: 'Ontem', start: ys, end: ys };
  }
  if (/semana|7 dias|sete dias/.test(q)) {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { label: 'Últimos 7 dias', start: fmtDate(s), end: today };
  }
  if (/m[eê]s passado|m[eê]s anterior/.test(q)) {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const e = new Date(now.getFullYear(), now.getMonth(), 0);
    return { label: 'Mês passado', start: fmtDate(s), end: fmtDate(e) };
  }
  if (/90 dias|trimestre|3 meses|tr[eê]s meses/.test(q)) {
    const s = new Date(now);
    s.setDate(s.getDate() - 89);
    return { label: 'Últimos 90 dias', start: fmtDate(s), end: today };
  }
  if (/30 dias|trinta dias/.test(q)) {
    const s = new Date(now);
    s.setDate(s.getDate() - 29);
    return { label: 'Últimos 30 dias', start: fmtDate(s), end: today };
  }
  if (/este ano|neste ano|ano atual|\bano\b/.test(q)) {
    const s = new Date(now.getFullYear(), 0, 1);
    return { label: `Ano ${now.getFullYear()}`, start: fmtDate(s), end: today };
  }
  if (/este m[eê]s|neste m[eê]s|m[eê]s atual/.test(q)) {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { label: 'Este mês', start: fmtDate(s), end: today };
  }

  // Fallback to selected pill
  if (fallbackPreset === '7d') {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { label: 'Últimos 7 dias', start: fmtDate(s), end: today };
  }
  if (fallbackPreset === 'last_month') {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const e = new Date(now.getFullYear(), now.getMonth(), 0);
    return { label: 'Mês passado', start: fmtDate(s), end: fmtDate(e) };
  }
  if (fallbackPreset === 'year') {
    const s = new Date(now.getFullYear(), 0, 1);
    return { label: `Ano ${now.getFullYear()}`, start: fmtDate(s), end: today };
  }
  const s = new Date(now.getFullYear(), now.getMonth(), 1);
  return { label: 'Este mês', start: fmtDate(s), end: today };
}

function renderMarkdown(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-white font-semibold">$1</strong>')
    .replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g, '<em class="text-slate-100 italic">$1</em>')
    .replace(/\n/g, '<br/>');
}

const SUGGESTIONS = [
  'Quanto gastei este mês?',
  'Qual foi meu maior gasto?',
  'Quanto sobrou no mês passado?',
  'Onde estou gastando mais?',
];

export default function ChatView() {
  const { isReady, progress } = useAI();
  const confirm = useConfirm();
  const [periodPreset, setPeriodPreset] = useState('month');
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Olá! Sou seu assistente financeiro. Pergunte qualquer coisa sobre seus gastos, rendas ou categorias em qualquer período (ex: *"Quanto gastei com mercado este mês?"* ou *"Qual foi meu maior gasto na semana?"*).',
      periodLabel: null,
    },
  ]);

  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

  const sendQuestion = async (rawText) => {
    const question = String(rawText ?? input).trim();
    if (!question || thinking) return;

    setInput('');
    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: question };
    setMessages((prev) => [...prev, userMsg]);
    setThinking(true);

    try {
      const period = detectPeriodFromQuestion(question, periodPreset);
      const stats = await apiRequest(
        `/api/summaries/stats?start=${encodeURIComponent(period.start)}&end=${encodeURIComponent(period.end)}`
      );
      const answer = await askFinancialAssistant(question, stats, period.label, messages);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: answer,
          periodLabel: period.label,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: err.message || 'Não consegui consultar seus dados agora. Tente novamente.',
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const handleClearChat = async () => {
    const ok = await confirm({
      title: 'Limpar conversa',
      message: 'Deseja apagar todas as mensagens desta conversa?',
      confirmText: 'Limpar',
      cancelText: 'Cancelar',
      variant: 'warning',
    });
    if (!ok) return;
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        text: 'Conversa limpa! Como posso ajudar com suas finanças agora?',
        periodLabel: null,
      },
    ]);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-225px)] min-h-[420px] space-y-3 animate-fade-in-up">
      {/* Default period selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {[
            { id: '7d', label: '7 dias' },
            { id: 'month', label: 'Este mês' },
            { id: 'last_month', label: 'Mês passado' },
            { id: 'year', label: 'Este ano' },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriodPreset(p.id)}
              className={`shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-medium transition ${
                periodPreset === p.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'glass-card text-slate-400 hover:text-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {messages.length > 1 && (
          <button
            onClick={handleClearChat}
            className="shrink-0 p-1.5 rounded-xl text-slate-500 hover:text-amber-300 hover:bg-amber-500/10 transition"
            aria-label="Limpar conversa"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto glass-card rounded-3xl p-3.5 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-emerald-500 text-slate-950 font-medium rounded-br-md'
                  : 'bg-slate-800/90 text-slate-200 border border-slate-700/70 rounded-bl-md'
              }`}
            >
              {m.role === 'assistant' ? (
                <div dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }} />
              ) : (
                m.text
              )}
            </div>
            {m.periodLabel && (
              <span className="text-[10px] text-slate-500 mt-1 px-1 flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5 text-emerald-400" />
                Período: {m.periodLabel}
              </span>
            )}
          </div>
        ))}

        {thinking && (
          <div className="flex items-start">
            <div className="rounded-2xl rounded-bl-md bg-slate-800/90 border border-slate-700/70 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Analisando seus dados...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick suggestions */}
      {messages.length <= 2 && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => sendQuestion(s)}
              className="shrink-0 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 px-3 py-1.5 text-[11px] text-slate-300 transition active:scale-95"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Input box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={isReady ? 'Pergunte sobre seus gastos ou rendas...' : `Assistente preparando (${progress}%)...`}
          className="flex-1 bg-slate-900/95 border border-slate-700/80 focus:border-emerald-500 rounded-2xl px-4 py-3 text-xs text-white placeholder-slate-500 outline-none"
        />
        <button
          type="submit"
          disabled={thinking || !input.trim()}
          className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 disabled:opacity-50 text-slate-950 flex items-center justify-center shadow-lg transition active:scale-95 shrink-0"
          aria-label="Enviar pergunta"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
