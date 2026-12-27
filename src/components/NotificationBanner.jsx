import React, { useState } from 'react';
import { Bell, X } from 'lucide-react';
import {
  isEligibleForReminders,
  isNotificationSupported,
  requestNotificationPermission,
  sendNotification,
} from '../lib/notifications.js';

export default function NotificationBanner({ user, onPermissionGranted }) {
  const [dismissed, setDismissed] = useState(false);
  const [requesting, setRequesting] = useState(false);

  if (dismissed) return null;
  if (!isEligibleForReminders(user)) return null;
  if (!isNotificationSupported()) return null;
  if (Notification.permission !== 'default') return null;

  const handleEnable = async () => {
    setRequesting(true);
    try {
      const result = await requestNotificationPermission();
      if (result === 'granted') {
        await sendNotification(
          'Lembretes ativados!',
          'Vamos te lembrar de registrar seus gastos e entradas todos os dias.',
          'finflux-welcome'
        );
        onPermissionGranted?.();
        setDismissed(true);
      } else {
        setDismissed(true);
      }
    } finally {
      setRequesting(false);
    }
  };

  return (
    <div className="w-full max-w-lg mx-auto px-4 mt-3 animate-fade-in-up">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-950/90 to-slate-900 border border-emerald-500/30 p-3.5 flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-300 shrink-0">
          <Bell className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-white">Ative os lembretes diários</p>
          <p className="text-[11px] text-slate-300/90 mt-0.5 leading-snug">
            Receba lembretes rápidos para não esquecer de registrar seus gastos e entradas.
          </p>
          <div className="flex items-center gap-2 mt-2.5">
            <button
              onClick={handleEnable}
              disabled={requesting}
              className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3.5 py-1.5 text-[11px] transition active:scale-95 disabled:opacity-60"
            >
              {requesting ? 'Ativando...' : 'Permitir notificações'}
            </button>
            <button
              onClick={() => setDismissed(true)}
              className="rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 px-3 py-1.5 text-[11px] font-medium transition"
            >
              Agora não
            </button>
          </div>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-slate-500 hover:text-slate-300 p-1 shrink-0"
          aria-label="Fechar"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
