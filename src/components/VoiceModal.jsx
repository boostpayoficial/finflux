import React, { useEffect, useRef, useState } from 'react';
import { X, Mic, MicOff, Loader2, CheckCircle2, Sparkles, Lock, AlertTriangle } from 'lucide-react';
import { useAI } from '../context/AIContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { analyzeVoiceTranscript } from '../lib/aiEngine.js';
import { apiRequest } from '../lib/api.js';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  getCurrencyMeta,
} from '../lib/format.js';
import CurrencyInput from './CurrencyInput.jsx';

function getSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export default function VoiceModal({ isOpen, onClose, onSaved }) {
  const { user } = useAuth();
  const currency = user?.currency || 'BRL';
  const currencyMeta = getCurrencyMeta(currency);
  const { isReady, progress, stage } = useAI();

  const recognitionRef = useRef(null);
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [item, setItem] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognition()));
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopListening();
      setTranscript('');
      setItem(null);
      setError('');
      setAnalyzing(false);
    }
  }, [isOpen]);

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {}
    recognitionRef.current = null;
    setListening(false);
  };

  const startListening = () => {
    const SpeechRecognition = getSpeechRecognition();
    if (!SpeechRecognition) {
      setError('Seu navegador não suporta gravação de voz. Você pode digitar a frase abaixo.');
      return;
    }

    setError('');
    setItem(null);

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'pt-BR';
      recognition.continuous = true;
      recognition.interimResults = true;

      let finalText = transcript ? `${transcript.trim()} ` : '';

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += `${piece} `;
          } else {
            interim += piece;
          }
        }
        setTranscript(`${finalText}${interim}`.trim());
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
          setError('Permissão de microfone negada. Libere o microfone nas configurações do navegador.');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setError('Não foi possível capturar o áudio. Tente novamente.');
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setError('Não foi possível iniciar o microfone neste dispositivo.');
      setListening(false);
    }
  };

  const handleAnalyze = async () => {
    stopListening();
    const cleaned = transcript.trim();
    if (!cleaned || cleaned.length < 3) {
      setError('Grave ou digite uma descrição antes de analisar.');
      return;
    }

    setError('');
    setAnalyzing(true);
    try {
      const result = await analyzeVoiceTranscript(cleaned);
      setItem(result);
    } catch (err) {
      setError(err.message || 'Não foi possível interpretar o áudio.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = async () => {
    if (!item || !Number(item.amount) || Number(item.amount) <= 0) {
      setError('Informe um valor válido maior que zero antes de salvar.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          ...item,
          amount: Number(item.amount),
          raw_ocr: transcript.trim(),
        }),
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao salvar lançamento.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const catList = item?.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0f172a] border-t sm:border border-slate-700/70 rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl animate-slide-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-400">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Registrar por Áudio</h2>
              <p className="text-[11px] text-slate-400">
                Fale naturalmente em português e revise antes de salvar
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isReady ? (
          <div className="rounded-2xl bg-slate-900/90 border border-emerald-500/25 p-5 text-center space-y-3">
            <Lock className="w-7 h-7 text-emerald-400 mx-auto" />
            <p className="text-sm font-bold text-white">Preparando seu assistente...</p>
            <p className="text-xs text-slate-400">
              Aguarde alguns instantes e não feche o aplicativo até finalizar.
            </p>
            <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-300"
                style={{ width: `${Math.max(4, progress)}%` }}
              />
            </div>
            <p className="text-[11px] text-emerald-300 font-semibold tabular-nums">
              {progress}% · {stage}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Mic Button */}
            {!item && (
              <div className="flex flex-col items-center py-3 space-y-3">
                <button
                  type="button"
                  onClick={listening ? stopListening : startListening}
                  className={`relative w-20 h-20 rounded-full flex items-center justify-center shadow-xl transition active:scale-95 ${
                    listening
                      ? 'bg-rose-500 text-white shadow-rose-500/40 ring-4 ring-rose-500/25 animate-pulse'
                      : 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-emerald-500/30'
                  }`}
                  aria-label={listening ? 'Parar gravação' : 'Gravar áudio'}
                >
                  {listening ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
                </button>
                <p className="text-xs font-medium text-slate-300">
                  {listening
                    ? 'Ouvindo... toque para parar'
                    : 'Toque para falar (ex: "Gastei 45 reais no mercado no pix")'}
                </p>
                {!supported && (
                  <p className="text-[11px] text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Microfone indisponível neste navegador — digite abaixo.
                  </p>
                )}
              </div>
            )}

            {/* Editable Transcript */}
            {!item && (
              <div className="space-y-2.5">
                <textarea
                  rows={3}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder='Ex: "Gastei R$ 39,90 no restaurante hoje no débito" ou "Recebi 2500 de salário"'
                  className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-2xl p-3.5 text-xs text-white placeholder-slate-500 outline-none resize-none"
                />

                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={analyzing || !transcript.trim()}
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-bold rounded-2xl py-3.5 text-sm shadow-lg transition active:scale-[0.98]"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analisando seu áudio...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Analisar com IA
                    </>
                  )}
                </button>
              </div>
            )}

            {error && (
              <div className="rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </div>
            )}

            {/* Review Extracted Transaction */}
            {item && (
              <div className="space-y-3 animate-fade-in-up">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    Revise antes de salvar
                  </span>
                  <button
                    type="button"
                    onClick={() => setItem(null)}
                    className="text-[11px] text-slate-400 hover:text-white underline"
                  >
                    Gravar novamente
                  </button>
                </div>

                <div className="rounded-2xl bg-slate-900/80 border border-slate-700/70 p-3.5 space-y-2.5">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setItem({ ...item, type: 'expense' })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                        item.type === 'expense'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      Gasto
                    </button>
                    <button
                      type="button"
                      onClick={() => setItem({ ...item, type: 'income' })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                        item.type === 'income'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      Entrada
                    </button>
                  </div>

                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) => setItem({ ...item, title: e.target.value })}
                    placeholder="Descrição / Estabelecimento"
                    className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-400 mb-0.5 block">
                        Valor ({currencyMeta.symbol})
                      </label>
                      <CurrencyInput
                        value={item.amount}
                        onChange={(val) => setItem({ ...item, amount: val })}
                        currency={currency}
                        className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-3 py-2 text-xs text-white font-semibold tabular-nums outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 mb-0.5 block">Categoria</label>
                      <select
                        value={item.category}
                        onChange={(e) => setItem({ ...item, category: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-2.5 py-2 text-xs text-white outline-none focus:border-emerald-500"
                      >
                        {catList.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.emoji} {c.id}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-400 mb-0.5 block">Data</label>
                      <input
                        type="date"
                        value={item.date}
                        onChange={(e) => setItem({ ...item, date: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-2 py-2 text-[11px] text-white outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 mb-0.5 block">Hora</label>
                      <input
                        type="time"
                        value={item.time || ''}
                        onChange={(e) => setItem({ ...item, time: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-2 py-2 text-[11px] text-white outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 mb-0.5 block">Pagamento</label>
                      <select
                        value={item.payment_method}
                        onChange={(e) => setItem({ ...item, payment_method: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-1.5 py-2 text-[11px] text-white outline-none focus:border-emerald-500"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-bold rounded-2xl py-3.5 text-sm shadow-lg transition active:scale-[0.98]"
                >
                  {saving ? 'Salvando...' : 'Confirmar e salvar'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
