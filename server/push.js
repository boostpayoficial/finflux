import { createRequire } from 'node:module';
import { db } from './db.js';
import { isSubscriptionExpired } from './subscription.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

let configured = false;
let publicKeyCache = '';
let schedulerTimer = null;

const ACTIVE_SLOTS = {
  '09:30': {
    id: 'morning',
    title: 'Bom dia! Comece no controle',
    body: 'Teve algum gasto ou entrada hoje? Grave um áudio rapidinho no FinFlux.',
  },
  '14:30': {
    id: 'afternoon',
    title: 'Registrou seus gastos de hoje?',
    body: 'Fale tudo de uma vez por áudio e mantenha seu saldo sempre atualizado.',
  },
  '20:30': {
    id: 'evening',
    title: 'Fechamento do dia no FinFlux',
    body: 'Confira seu resumo de gastos de hoje em poucos segundos.',
  },
};

const WINBACK_SLOTS = {
  '09:30': {
    id: 'morning',
    title: 'Sentimos sua falta no FinFlux!',
    body: 'Sua assinatura venceu. Renove para voltar a organizar seus gastos em segundos.',
  },
  '14:30': {
    id: 'afternoon',
    title: 'Não perca o controle do seu dinheiro',
    body: 'Reative seu plano no FinFlux e volte a registrar tudo por áudio.',
  },
  '20:30': {
    id: 'evening',
    title: 'Hora de voltar para o FinFlux!',
    body: 'Renove sua assinatura e acompanhe seus relatórios e metas mensais.',
  },
};

function getConfigValue(key) {
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key);
  return row?.value || '';
}

function setConfigValue(key, value) {
  db.prepare(`
    INSERT INTO app_config (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value));
}

export function initWebPush() {
  if (configured) return publicKeyCache;

  let pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  let priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (
    process.env.VAPID_SUBJECT ||
    (process.env.ADMIN_EMAIL ? `mailto:${process.env.ADMIN_EMAIL}` : 'mailto:suporte@finflux.app')
  ).trim();

  if (!pub || !priv) {
    pub = getConfigValue('vapid_public_key');
    priv = getConfigValue('vapid_private_key');
  }

  if (!pub || !priv) {
    const generated = webpush.generateVAPIDKeys();
    pub = generated.publicKey;
    priv = generated.privateKey;
    setConfigValue('vapid_public_key', pub);
    setConfigValue('vapid_private_key', priv);
    console.log('[PUSH] Chaves VAPID geradas e salvas no banco SQLite automaticamente.');
  }

  webpush.setVapidDetails(subject, pub, priv);
  publicKeyCache = pub;
  configured = true;
  return publicKeyCache;
}

export function getVapidPublicKey() {
  if (!configured) initWebPush();
  return publicKeyCache;
}

export async function sendPushToSubscription(sub, payload) {
  if (!configured) initWebPush();
  try {
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 6 }
    );
    return { ok: true };
  } catch (err) {
    const status = err?.statusCode || 0;
    // Remove dead/unsubscribed endpoints automatically
    if (status === 404 || status === 410) {
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
    }
    return { ok: false, status, error: err?.message || String(err) };
  }
}

export async function sendPushToUser(userId, payload) {
  const subs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId);
  let sent = 0;
  let failed = 0;
  for (const sub of subs) {
    const res = await sendPushToSubscription(sub, payload);
    if (res.ok) sent++;
    else failed++;
  }
  return { sent, failed, total: subs.length };
}

function getSaoPauloClock() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    monthKey: `${map.year}-${map.month}`,
    day: Number(map.day),
    hhmm: `${map.hour}:${map.minute}`,
  };
}

async function runScheduledPushCycle() {
  const { dateKey, monthKey, day, hhmm } = getSaoPauloClock();
  const activeTpl = ACTIVE_SLOTS[hhmm];
  const winbackTpl = WINBACK_SLOTS[hhmm];
  if (!activeTpl || !winbackTpl) return;

  const slotKey = `${dateKey}:${hhmm}`;
  if (getConfigValue('last_push_slot') === slotKey) return;
  setConfigValue('last_push_slot', slotKey);

  // Target every subscribed user (including lifetime!) except admin
  const rows = db.prepare(`
    SELECT ps.*, u.role, u.subscription_period, u.subscription_status, u.subscription_end
    FROM push_subscriptions ps
    INNER JOIN users u ON u.id = ps.user_id
    WHERE u.role != 'admin'
  `).all();

  if (!rows.length) return;

  let sent = 0;
  for (const row of rows) {
    const expired =
      row.subscription_period !== 'lifetime' &&
      (row.subscription_status !== 'active' || isSubscriptionExpired(row));
    const tpl = expired ? winbackTpl : activeTpl;
    const res = await sendPushToSubscription(row, {
      title: tpl.title,
      body: tpl.body,
      tag: `finflux-${expired ? 'winback' : 'active'}-${tpl.id}`,
      url: expired ? '/' : '/?action=voice',
    });
    if (res.ok) sent++;
  }

  // Morning slot also notifies about fixed recurring bills due today/tomorrow
  if (hhmm === '09:30') {
    const upcomingBills = db.prepare(`
      SELECT rb.user_id, rb.title, rb.amount, rb.due_day, u.role, u.subscription_status, u.subscription_end
      FROM recurring_bills rb
      INNER JOIN users u ON u.id = rb.user_id
      WHERE rb.active = 1
        AND rb.last_paid_month != ?
        AND rb.due_day IN (?, ?)
        AND u.subscription_status = 'active'
    `).all(monthKey, day, day + 1);

    for (const bill of upcomingBills) {
      if (isSubscriptionExpired(bill)) continue;
      const whenLabel = bill.due_day === day ? 'vence hoje' : 'vence amanhã';
      await sendPushToUser(bill.user_id, {
        title: `Lembrete: ${bill.title} ${whenLabel}`,
        body: `Valor previsto: ${Number(bill.amount).toFixed(2).replace('.', ',')}. Abra o FinFlux para registrar.`,
        tag: `finflux-bill-${bill.title}-${dateKey}`,
        url: '/',
      });
    }
  }

  console.log(`[PUSH] Ciclo ${slotKey} concluído (${sent}/${rows.length} enviados).`);
}

export function startPushScheduler() {
  initWebPush();
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    runScheduledPushCycle().catch((err) => console.error('[PUSH CRON]', err));
  }, 60 * 1000);
  console.log('[PUSH] Agendador Web Push iniciado (09:30, 14:30, 20:30 America/Sao_Paulo).');
}
