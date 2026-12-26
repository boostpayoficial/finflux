import React, { useState, useRef } from 'react';
import {
  X,
  Camera,
  Upload,
  Loader2,
  CheckCircle2,
  Trash2,
  Lock,
  AlertTriangle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useAI } from '../context/AIContext.jsx';
import { analyzeReceiptImage } from '../lib/aiEngine.js';
import { apiRequest } from '../lib/api.js';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  formatBytes,
} from '../lib/format.js';

export default function ScanModal({ isOpen, onClose, onSaved }) {
  const { isReady, status, progress, loaded, total, stage, error: aiError, retry } = useAI();
  const fileInputRef = useRef(null);

  const [previewUrl, setPreviewUrl] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [processStage, setProcessStage] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const reset = () => {
    setPreviewUrl(null);
    setProcessing(false);
    setProcessStage('');
    setOcrText('');
    setItems([]);
    setError('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isReady) {
      setError('Aguarde o download da IA local finalizar antes de enviar fotos.');
      return;
    }

    setError('');
    setItems([]);
    setOcrText('');
    setPreviewUrl(URL.createObjectURL(file));
    setProcessing(true);

    try {
      const result = await analyzeReceiptImage(file, (msg) => setProcessStage(msg));
      setOcrText(result.ocrText || '');
      setItems(result.items || []);
      if (!result.items?.length) {
        setError('Nenhum lançamento identificado automaticamente. Você pode adicionar manualmente.');
      }
    } catch (err) {
      setError(err.message || 'Erro ao analisar a imagem.');
    } finally {
      setProcessing(false);
      setProcessStage('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateItem = (idx, field, value) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const removeItem = (idx) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveAll = async () => {
    const validItems = items
      .map((item) => ({
        ...item,
        amount: Number(item.amount),
        raw_ocr: ocrText,
      }))
      .filter((i) => Number.isFinite(i.amount) && i.amount > 0);

    if (!validItems.length) {
      setError('Informe um valor válido maior que zero para salvar.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({ items: validItems }),
      });
      onSaved?.();
      handleClose();
    } catch (err) {
      setError(err.message || 'Erro ao salvar lançamentos.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#0f172a] border-t sm:border border-slate-700/70 rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-400">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Escanear Nota ou Extrato</h2>
              <p className="text-[11px] text-slate-400">
                Processado 100% no seu dispositivo com IA local
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* STRICT BLOCK while local AI model is not downloaded/ready */}
        {!isReady ? (
          <div className="rounded-2xl bg-slate-900/90 border border-emerald-500/25 p-5 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 flex items-center justify-center">
              {status === 'error' ? (
                <AlertTriangle className="w-7 h-7 text-amber-400" />
              ) : (
                <Lock className="w-7 h-7 text-emerald-400" />
              )}
            </div>

            <div>
              <h3 className="text-sm font-bold text-white">
                {status === 'error'
                  ? 'Erro ao baixar o modelo de IA'
                  : 'Preparando o ambiente de IA...'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {status === 'error'
                  ? aiError || 'Verifique sua internet e tente novamente.'
                  : 'Para garantir total privacidade e leitura precisa das notas e extratos, o modelo local está sendo baixado para o cache do seu aparelho. Não feche o aplicativo até finalizar.'}
              </p>
            </div>

            {status !== 'error' && (
              <div className="space-y-2">
                <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-300"
                    style={{ width: `${Math.max(4, progress)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="truncate">{stage}</span>
                  <span className="font-bold text-emerald-300 tabular-nums ml-2">{progress}%</span>
                </div>
                {total > 0 && (
                  <p className="text-[10px] text-slate-500 tabular-nums">
                    {formatBytes(loaded)} / {formatBytes(total)}
                  </p>
                )}
              </div>
            )}

            {status === 'error' && (
              <button
                onClick={retry}
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-5 py-2.5 text-xs transition"
              >
                <RefreshCw className="w-4 h-4" />
                Tentar baixar novamente
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Upload area */}
            {!previewUrl && !processing && items.length === 0 && (
              <div className="space-y-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-emerald-500/35 hover:border-emerald-400 bg-emerald-500/5 hover:bg-emerald-500/10 rounded-3xl p-8 flex flex-col items-center justify-center text-center transition active:scale-[0.99]"
                >
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 flex items-center justify-center text-emerald-400 mb-3">
                    <Upload className="w-7 h-7" />
                  </div>
                  <p className="text-sm font-semibold text-white">
                    Toque para subir foto ou tirar agora
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs">
                    Nota fiscal (NFC-e), comprovante da maquineta, PIX ou print do extrato bancário.
                  </p>
                </button>

                <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-400/90">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Modelo IA local pronto e carregado do cache</span>
                </div>
              </div>
            )}

            {/* Image Preview & Processing */}
            {previewUrl && (
              <div className="relative rounded-2xl overflow-hidden border border-slate-700/70 bg-slate-950 max-h-48 flex items-center justify-center">
                <img
                  src={previewUrl}
                  alt="Comprovante enviado"
                  className="max-h-48 w-auto object-contain"
                />
                {!processing && (
                  <button
                    onClick={reset}
                    className="absolute top-2 right-2 rounded-xl bg-black/70 hover:bg-black text-white px-2.5 py-1.5 text-[11px] font-medium"
                  >
                    Trocar foto
                  </button>
                )}
              </div>
            )}

            {processing && (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-4 flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-emerald-400 animate-spin shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-emerald-200">
                    Analisando imagem com IA local...
                  </p>
                  <p className="text-[11px] text-emerald-200/75 mt-0.5">
                    {processStage || 'Extraindo estabelecimento, data, hora e valores...'}
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-2xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </div>
            )}

            {/* Extracted Items for Confirmation */}
            {items.length > 0 && !processing && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    {items.length} {items.length === 1 ? 'lançamento encontrado' : 'lançamentos encontrados'}
                  </span>
                  <span className="text-[11px] text-slate-400">Revise antes de salvar</span>
                </div>

                {items.map((item, idx) => {
                  const catList = item.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                  return (
                    <div
                      key={idx}
                      className="rounded-2xl bg-slate-900/80 border border-slate-700/70 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateItem(idx, 'type', 'expense')}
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
                            onClick={() => updateItem(idx, 'type', 'income')}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                              item.type === 'income'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            Entrada
                          </button>
                        </div>
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            className="text-slate-500 hover:text-rose-400 p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => updateItem(idx, 'title', e.target.value)}
                        placeholder="Estabelecimento / Descrição"
                        className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">Valor (R$)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.amount}
                            onChange={(e) => updateItem(idx, 'amount', e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-3 py-2 text-xs text-white font-semibold tabular-nums outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">Categoria</label>
                          <select
                            value={item.category}
                            onChange={(e) => updateItem(idx, 'category', e.target.value)}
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
                            onChange={(e) => updateItem(idx, 'date', e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-2 py-2 text-[11px] text-white outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">Hora</label>
                          <input
                            type="time"
                            value={item.time || ''}
                            onChange={(e) => updateItem(idx, 'time', e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700/70 rounded-xl px-2 py-2 text-[11px] text-white outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 mb-0.5 block">Pagamento</label>
                          <select
                            value={item.payment_method}
                            onChange={(e) => updateItem(idx, 'payment_method', e.target.value)}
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
                  );
                })}

                <button
                  onClick={handleSaveAll}
                  disabled={saving}
                  className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-bold rounded-2xl py-3.5 text-sm shadow-lg shadow-emerald-950/50 transition active:scale-[0.98]"
                >
                  {saving ? 'Salvando...' : `Confirmar e salvar (${items.length})`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
