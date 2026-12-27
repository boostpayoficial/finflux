/**
 * Periodic daily reminders (3x/day indefinitely) for non-lifetime subscribers:
 * - Active non-lifetime users: usage reminders (record expenses/income).
 * - Expired / cancelled non-lifetime users (even after logout): win-back renewal reminders.
 * - Lifetime & admin users: never receive reminders.
 */
const LAST_SLOT_KEY = 'finflux_notif_last_slot';
const PLAN_STATE_KEY = 'finflux_notif_plan_state'; // 'active' | 'expired' | 'exempt'

export const ACTIVE_REMINDERS = [
  {
    id: 'morning',
    hour: 9,
    minute: 30,
    title: 'Bom dia! Comece no controle',
    body: 'Teve algum gasto ou entrada hoje? Grave um áudio rapidinho no FinFlux.',
  },
  {
    id: 'afternoon',
    hour: 14,
    minute: 30,
    title: 'Registrou seus gastos de hoje?',
    body: 'Fale tudo de uma vez por áudio e mantenha seu saldo sempre atualizado.',
  },
  {
    id: 'evening',
    hour: 20,
    minute: 30,
    title: 'Fechamento do dia no FinFlux',
    body: 'Confira seu resumo de gastos de hoje em poucos segundos.',
  },
];

export const WINBACK_REMINDERS = [
  {
    id: 'morning',
    hour: 9,
    minute: 30,
    title: 'Sentimos sua falta no FinFlux!',
    body: 'Sua assinatura venceu. Renove para voltar a organizar seus gastos em segundos.',
  },
  {
    id: 'afternoon',
    hour: 14,
    minute: 30,
    title: 'Não perca o controle do seu dinheiro',
    body: 'Reative seu plano no FinFlux e volte a registrar tudo por áudio.',
  },
  {
    id: 'evening',
    hour: 20,
    minute: 30,
    title: 'Hora de voltar para o FinFlux!',
    body: 'Renove sua assinatura e acompanhe seus relatórios e metas mensais.',
  },
];

/**
 * Periodic daily reminders (3x/day indefinitely):
 * - Active users (including lifetime): informative reminders (record expenses/income).
 * - Expired / cancelled non-lifetime users (even after logout): win-back renewal reminders.
 * - Admin accounts: exempt.
 */
export function syncReminderPlanState(user, isExpiredError = false) {
  try {
    if (isExpiredError) {
      localStorage.setItem(PLAN_STATE_KEY, 'expired');
      return 'expired';
    }
    if (!user) {
      return localStorage.getItem(PLAN_STATE_KEY) || '';
    }
    if (user.role === 'admin') {
      localStorage.setItem(PLAN_STATE_KEY, 'exempt');
      return 'exempt';
    }
    if (user.subscription_period === 'lifetime') {
      localStorage.setItem(PLAN_STATE_KEY, 'active');
      return 'active';
    }
    const next = user.subscription_status === 'active' ? 'active' : 'expired';
    localStorage.setItem(PLAN_STATE_KEY, next);
    return next;
  } catch {
    return '';
  }
}

export function getSavedPlanState() {
  try {
    return localStorage.getItem(PLAN_STATE_KEY) || '';
  } catch {
    return '';
  }
}

export function isEligibleForReminders(user) {
  if (user) {
    return user.role !== 'admin';
  }
  return getSavedPlanState() === 'expired';
}

export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Registers real background Web Push subscription (VAPID) with the Express backend.
 * Works even when the app is closed and the phone is locked.
 */
export async function subscribeToWebPush() {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;

  try {
    const keyRes = await fetch('/api/push/public-key', { credentials: 'include', cache: 'no-store' });
    if (!keyRes.ok) return false;
    const { publicKey } = await keyRes.json();
    if (!publicKey) return false;

    const reg = await navigator.serviceWorker.ready;
    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      cache: 'no-store',
      body: JSON.stringify({ subscription }),
    });
    return true;
  } catch (err) {
    console.warn('[WebPush] Subscribe error:', err);
    return false;
  }
}

export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const res = await Notification.requestPermission();
    if (res === 'granted') {
      await subscribeToWebPush();
    }
    return res;
  } catch {
    return 'denied';
  }
}

export async function sendNotification(title, body, tag = 'finflux-reminder') {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg?.showNotification) {
        await reg.showNotification(title, {
          body,
          tag,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          renotify: true,
        });
        return true;
      }
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_REMINDER',
          payload: { title, body, tag },
        });
        return true;
      }
    }
    new Notification(title, { body, icon: '/icon-192.png', tag });
    return true;
  } catch {
    return false;
  }
}

function todayDateKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function checkDueSlot(mode) {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;
  const list = mode === 'expired' ? WINBACK_REMINDERS : ACTIVE_REMINDERS;
  const now = new Date();
  const dateKey = todayDateKey(now);
  const minutesNow = now.getHours() * 60 + now.getMinutes();

  const passed = list.filter((r) => r.hour * 60 + r.minute <= minutesNow);
  if (!passed.length) return;
  const latest = passed[passed.length - 1];
  const slotKey = `${dateKey}:${mode}:${latest.id}`;

  try {
    if (localStorage.getItem(LAST_SLOT_KEY) === slotKey) return;
    localStorage.setItem(LAST_SLOT_KEY, slotKey);
  } catch {}

  sendNotification(latest.title, latest.body, `finflux-${mode}-${latest.id}`);
}

/**
 * Starts indefinite periodic reminders (3x/day) for active AND expired non-lifetime users.
 * Returns a cleanup function.
 */
export function startPeriodicReminders(user) {
  if (!isNotificationSupported()) return () => {};

  const mode = user
    ? syncReminderPlanState(user)
    : getSavedPlanState();

  if (mode !== 'active' && mode !== 'expired') {
    return () => {};
  }

  let intervalId = null;

  const tick = () => {
    if (Notification.permission === 'granted') {
      checkDueSlot(mode);
    }
  };

  // Ensure existing granted permissions are also synced to backend Web Push
  if (user && Notification.permission === 'granted') {
    subscribeToWebPush().catch(() => {});
  }

  const initialTimer = setTimeout(tick, 4000);
  intervalId = setInterval(tick, 5 * 60 * 1000);

  const onVisibility = () => {
    if (document.visibilityState === 'visible') tick();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    clearTimeout(initialTimer);
    if (intervalId) clearInterval(intervalId);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
