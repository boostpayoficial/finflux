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
  FileText,
  Mic,
} from 'lucide-react';
import { useAI } from '../context/AIContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { analyzeReceiptImage, analyzeStatementPDF } from '../lib/aiEngine.js';
import { apiRequest } from '../lib/api.js';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  formatBRL,
  formatBytes,
  getCurrencyMeta,
} from '../lib/format.js';
import CurrencyInput from './CurrencyInput.jsx';

export default function ScanModal({ isOpen, onClose, onSaved, onOpenVoice }) {
  const { user } = useAuth();
  const currency = user?.currency || 'BRL';
  const currencyMeta = getCurrencyMeta(currency);
  const { isReady, status, progress, loaded, total, stage, error: aiError, retry } = useAI();
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [previewUrl, setPreviewUrl] = useState(null);
  const [pdfInfo, setPdfInfo] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processStage, setProcessStage] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const stopCamera = () => {
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    streamRef.current = null;
    setCameraOpen(false);
  };

  const reset = () => {
    stopCamera();
    setPreviewUrl(null);
    setPdfInfo(null);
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

  const openLiveCamera = async () => {
    setError('');
    if (!isReady) {
      setError('Aguarde o assistente finalizar a preparação antes de enviar fotos.');
      return;
    }
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        streamRef.current = stream;
        setCameraOpen(true);
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
        });
        return;
      } catch (err) {
        console.warn('[Camera] Fallback para input nativo:', err);
      }
    }
    cameraInputRef.current?.click();
  };

  const captureFromCamera = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
    if (!blob) return;
    const file = new File([blob], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
    await processFile(file);
  };

  const processFile = async (file) => {
    if (!file) return;

    const isPDF =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    if (!isPDF && !isReady) {
      setError('Aguarde o assistente finalizar a preparação antes de enviar fotos.');
      return;
    }

    setError('');
    setItems([]);
    setOcrText('');
    setProcessing(true);

    try {
      let result;
      if (isPDF) {
        setPreviewUrl(null);
        setPdfInfo({ name: file.name, size: file.size, pages: null });
        result = await analyzeStatementPDF(file, (msg) => setProcessStage(msg));
        setPdfInfo({ name: file.name, size: file.size, pages: result.pageCount });
      } else {
        setPdfInfo(null);
        setPreviewUrl(URL.createObjectURL(file));
        result = await analyzeReceiptImage(file, (msg) => setProcessStage(msg));
      }
      setOcrText(result.ocrText || '');
      setItems(result.items || []);
      if (!result.items?.length) {
        setError('Nenhum lançamento identificado automaticamente. Você pode adicionar manualmente.');
      }
    } catch (err) {
      setError(err.message || 'Erro ao analisar o arquivo.');
    } finally {
      setProcessing(false);
      setProcessStage('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFile(file);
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
              <h2 className="text-base font-bold text-white">Novo Registro Inteligente</h2>
              <p className="text-[11px] text-slate-400">
                Tire foto, suba PDF ou grave um áudio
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
                  ? 'Erro ao preparar o assistente'
                  : 'Preparando seu assistente...'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {status === 'error'
                  ? aiError || 'Verifique sua internet e tente novamente.'
                  : 'Estamos preparando tudo para ler suas notas, extratos e áudios. Não feche o aplicativo até finalizar.'}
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
            {/* Dedicated Camera input (opens rear camera directly on mobile!) */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Gallery / PDF file picker */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,.pdf"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Live In-App Camera View with receipt framing guide */}
            {cameraOpen && (
              <div className="space-y-3">
                <div className="relative rounded-2xl overflow-hidden bg-black border border-emerald-500/40 aspect-[3/4] max-h-[60vh] mx-auto">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />

                  {/* Subtle dark vignette + vertical receipt framing guide */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-5">
                    <div
                      className="relative w-[78%] h-[82%] rounded-xl"
                      style={{ boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.42)' }}
                    >
                      {/* Corner brackets */}
                      <span className="absolute -top-0.5 -left-0.5 w-7 h-7 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
                      <span className="absolute -top-0.5 -right-0.5 w-7 h-7 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
                      <span className="absolute -bottom-0.5 -left-0.5 w-7 h-7 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />

                      {/* Subtle guide line for the bottom TOTAL area */}
                      <div className="absolute bottom-6 left-3 right-3 border-t border-dashed border-emerald-300/60" />
                    </div>

                    <div className="absolute top-3 left-3 right-3 flex justify-center">
                      <span className="rounded-full bg-black/70 px-3 py-1 text-[11px] font-semibold text-emerald-300 border border-emerald-400/30">
                        Enquadre a nota inteira aqui
                      </span>
                    </div>
                    <div className="absolute bottom-3 left-3 right-3 flex justify-center">
                      <span className="rounded-full bg-black/70 px-3 py-1 text-[10px] text-slate-200">
                        Deixe bem iluminado e com o TOTAL visível
                      </span>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold py-3 text-xs transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={captureFromCamera}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-bold py-3 text-xs shadow-lg transition active:scale-95"
                  >
                    <Camera className="w-4 h-4" />
                    Capturar foto
                  </button>
                </div>
              </div>
            )}

            {/* Upload / Camera / Audio options */}
            {!cameraOpen && !previewUrl && !pdfInfo && !processing && items.length === 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={openLiveCamera}
                    className="border-2 border-dashed border-emerald-500/40 hover:border-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/15 rounded-3xl p-5 flex flex-col items-center justify-center text-center transition active:scale-[0.98]"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-emerald-300 mb-2.5">
                      <Camera className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-semibold text-white">Tirar foto</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Abrir câmera</p>
                  </button>

                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-600/70 hover:border-emerald-400/70 bg-slate-800/40 hover:bg-slate-800/70 rounded-3xl p-5 flex flex-col items-center justify-center text-center transition active:scale-[0.98]"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-slate-700/70 flex items-center justify-center text-slate-200 mb-2.5">
                      <Upload className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-semibold text-white">Galeria / PDF</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Print ou extrato</p>
                  </button>
                </div>

                {onOpenVoice && (
                  <button
                    onClick={() => {
                      handleClose();
                      onOpenVoice();
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-2xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 py-3.5 text-xs font-semibold text-emerald-300 transition active:scale-[0.98]"
                  >
                    <Mic className="w-4 h-4" />
                    Registrar por áudio
                  </button>
                )}

                <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Nota fiscal, comprovante, extrato em imagem ou PDF</span>
                </div>
              </div>
            )}

            {/* PDF Preview badge */}
            {pdfInfo && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-300 shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{pdfInfo.name}</p>
                    <p className="text-[11px] text-emerald-200/80">
                      {formatBytes(pdfInfo.size)}
                      {pdfInfo.pages ? ` · ${pdfInfo.pages} ${pdfInfo.pages === 1 ? 'página' : 'páginas'}` : ''}
                    </p>
                  </div>
                </div>
                {!processing && (
                  <button
                    onClick={reset}
                    className="shrink-0 rounded-xl bg-slate-900/70 hover:bg-slate-900 text-slate-200 px-2.5 py-1.5 text-[11px] font-medium"
                  >
                    Trocar
                  </button>
                )}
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
                    Analisando documento...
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

                {items.length > 1 && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2">
                      <span className="text-[10px] text-emerald-300/80 block">Entradas</span>
                      <span className="font-bold text-emerald-300 tabular-nums">
                        {formatBRL(items.filter((i) => i.type === 'income').reduce((s, i) => s + (Number(i.amount) || 0), 0))}
                      </span>
                    </div>
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3 py-2">
                      <span className="text-[10px] text-rose-300/80 block">Saídas</span>
                      <span className="font-bold text-rose-300 tabular-nums">
                        {formatBRL(items.filter((i) => i.type === 'expense').reduce((s, i) => s + (Number(i.amount) || 0), 0))}
                      </span>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">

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
                          <label className="text-[10px] text-slate-400 mb-0.5 block">Valor ({currencyMeta.symbol})</label>
                          <CurrencyInput
                            value={item.amount}
                            onChange={(val) => updateItem(idx, 'amount', val)}
                            currency={currency}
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

                </div>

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
