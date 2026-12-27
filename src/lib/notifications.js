/**
 * Periodic daily reminders (3x/day indefinitely) for non-lifetime subscribers.
 * Uses Service Worker `showNotification` for full Android/iOS PWA compatibility.
 */
const LAST_SLOT_KEY = 'finflux_notif_last_slot';

export const DAILY_REMINDERS = [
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

export function isEligibleForReminders(user) {
  if (!user) return false;
  if (user.role === 'admin') return false;
  return user.subscription_period !== 'lifetime';
}

export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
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

function checkDueSlot() {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;
  const now = new Date();
  const dateKey = todayDateKey(now);
  const minutesNow = now.getHours() * 60 + now.getMinutes();

  // Find the latest reminder slot whose scheduled time has passed today
  const passed = DAILY_REMINDERS.filter((r) => r.hour * 60 + r.minute <= minutesNow);
  if (!passed.length) return;
  const latest = passed[passed.length - 1];
  const slotKey = `${dateKey}:${latest.id}`;

  try {
    if (localStorage.getItem(LAST_SLOT_KEY) === slotKey) return;
    localStorage.setItem(LAST_SLOT_KEY, slotKey);
  } catch {}

  sendNotification(latest.title, latest.body, `finflux-${latest.id}`);
}

/**
 * Starts indefinite periodic reminder scheduling (3x/day) for eligible non-lifetime users.
 * Returns a cleanup function.
 */
export function startPeriodicReminders(user) {
  if (!isEligibleForReminders(user) || !isNotificationSupported()) {
    return () => {};
  }

  let intervalId = null;

  const tick = () => {
    if (Notification.permission === 'granted') {
      checkDueSlot();
    }
  };

  // Run a check shortly after opening and every 5 minutes while app is active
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
