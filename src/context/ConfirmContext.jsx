import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { AlertTriangle, Trash2, Info } from 'lucide-react';

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);

  const confirm = useCallback((options) => {
    const normalized =
      typeof options === 'string'
        ? { title: 'Confirmar ação', message: options }
        : options || {};

    return new Promise((resolve) => {
      setDialog({
        title: normalized.title || 'Confirmar ação',
        message: normalized.message || 'Tem certeza que deseja continuar?',
        confirmText: normalized.confirmText || 'Confirmar',
        cancelText: normalized.cancelText || 'Cancelar',
        variant: normalized.variant || 'danger', // 'danger' | 'warning' | 'default'
        resolve,
      });
    });
  }, []);

  const handleClose = useCallback(
    (result) => {
      if (dialog?.resolve) dialog.resolve(result);
      setDialog(null);
    },
    [dialog]
  );

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleClose(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, handleClose]);

  const Icon =
    dialog?.variant === 'danger'
      ? Trash2
      : dialog?.variant === 'warning'
      ? AlertTriangle
      : Info;

  const iconClasses =
    dialog?.variant === 'danger'
      ? 'bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30'
      : dialog?.variant === 'warning'
      ? 'bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30'
      : 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30';

  const confirmBtnClasses =
    dialog?.variant === 'danger'
      ? 'bg-rose-500 hover:bg-rose-400 text-white shadow-rose-950/60'
      : dialog?.variant === 'warning'
      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-950/60'
      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-950/60';

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}

      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in-up"
          onClick={() => handleClose(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#0f172a] border border-slate-700/80 p-5 shadow-2xl space-y-4 animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center space-y-3">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${iconClasses}`}>
                <Icon className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 id="confirm-dialog-title" className="text-base font-bold text-white">
                  {dialog.title}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {dialog.message}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold py-3 text-xs transition active:scale-[0.98]"
              >
                {dialog.cancelText}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => handleClose(true)}
                className={`rounded-2xl font-bold py-3 text-xs shadow-lg transition active:scale-[0.98] ${confirmBtnClasses}`}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx.confirm;
}
