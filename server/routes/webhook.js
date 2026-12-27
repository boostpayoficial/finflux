import { Router } from 'express';
import { db } from '../db.js';
import {
  calculateSubscriptionDates,
  normalizePeriod,
  sanitizeEmail,
} from '../subscription.js';

const router = Router();

/**
 * Checkout webhook endpoint
 * Accepts JSON payloads with order/subscription/customer data.
 * - Creates new users WITHOUT a password (so first login prompts password creation).
 * - Calculates expiration date on the same day of the month for monthly/quarterly/annual.
 * - If no subscription period is provided in JSON, defaults to 'lifetime' (vitalício).
 */
router.post('/checkout', (req, res) => {
  const payload = req.body || {};
  const payloadStr = JSON.stringify(payload);
  const event = String(payload.event || '').trim().toLowerCase();
  const orderId = String(payload.id || '').trim();
  const transactionId = String(payload.transaction_id || '').trim();
  const customer = payload.customer || {};
  const email = sanitizeEmail(customer.email || payload.email);

  const logWebhook = (status, message) => {
    try {
      db.prepare(`
        INSERT INTO webhook_logs (event, order_id, customer_email, payload, status, message)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(event, orderId, email, payloadStr, status, message);
    } catch (err) {
      console.error('[WEBHOOK LOG ERROR]', err);
    }
  };

  if (!email || !email.includes('@')) {
    logWebhook('error', 'E-mail do cliente ausente ou inválido no JSON.');
    return res.status(400).json({ error: 'E-mail do cliente inválido ou ausente.' });
  }

  // Handle cancellation / refund events if received
  const isCancelEvent = [
    'order.refunded',
    'order.cancelled',
    'order.canceled',
    'order.chargeback',
    'subscription.cancelled',
    'subscription.canceled',
    'subscription.expired',
  ].includes(event);

  const existingUser = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

  if (isCancelEvent) {
    if (existingUser && existingUser.role !== 'admin') {
      const nextStatus = event.includes('expired') ? 'expired' : 'cancelled';
      db.prepare(`
        UPDATE users
        SET subscription_status = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(nextStatus, existingUser.id);
      logWebhook('ok', `Assinatura atualizada para ${nextStatus}.`);
    } else {
      logWebhook('ignored', `Evento de cancelamento ignorado (${event}).`);
    }
    return res.json({ ok: true, action: 'updated_status', email });
  }

  // Determine subscription period: support trial_1d (is_trial: true), fallback strictly to 'lifetime' if absent
  const rawPeriod =
    payload.subscription?.period ||
    payload.subscription_period ||
    payload.period ||
    (payload.subscription?.is_trial ? 'trial_1d' : '');
  const period = normalizePeriod(rawPeriod);

  // Use subscription start date from payload or timestamp/created_at/now
  const startDateInput =
    payload.subscription?.current_period_start ||
    payload.timestamp ||
    payload.created_at ||
    null;

  // Compute expiration: +duration_days (24h) for trial_1d, same day of month for monthly/quarterly/annual
  const { start: computedStart, end: computedEnd } = calculateSubscriptionDates(
    period,
    startDateInput,
    payload.subscription?.duration_days
  );

  // Product / plan info
  const firstProduct = Array.isArray(payload.products) && payload.products.length > 0
    ? payload.products[0]
    : null;
  const planName = String(
    firstProduct?.name ||
    payload.plan_name ||
    payload.subscription?.period_label ||
    (period === 'trial_1d' ? 'Teste (1 dia)' : period === 'lifetime' ? 'Plano Vitalício' : 'Plano Pro')
  ).trim();
  const planSku = String(firstProduct?.sku || '').trim();

  const name = String(customer.name || '').trim() || email.split('@')[0];
  const phone = String(customer.phone || '').trim();
  const doc = String(customer.document || '').trim();
  const externalId = String(customer.external_id || '').trim();
  const externalSubscriptionId = String(payload.subscription?.external_subscription_id || '').trim();

  if (existingUser) {
    // Keep existing password intact on renewals / upgrades!
    const nextRole = existingUser.role === 'admin' ? 'admin' : 'user';
    db.prepare(`
      UPDATE users
      SET name = COALESCE(NULLIF(?, ''), name),
          phone = COALESCE(NULLIF(?, ''), phone),
          document = COALESCE(NULLIF(?, ''), document),
          external_id = COALESCE(NULLIF(?, ''), external_id),
          plan_name = ?,
          plan_sku = COALESCE(NULLIF(?, ''), plan_sku),
          subscription_period = ?,
          subscription_status = 'active',
          subscription_start = ?,
          subscription_end = ?,
          external_subscription_id = COALESCE(NULLIF(?, ''), external_subscription_id),
          last_order_id = ?,
          last_transaction_id = ?,
          role = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      name,
      phone,
      doc,
      externalId,
      planName,
      planSku,
      period,
      computedStart,
      computedEnd,
      externalSubscriptionId,
      orderId,
      transactionId,
      nextRole,
      existingUser.id
    );

    logWebhook('ok', `Assinatura atualizada (${period}) até ${computedEnd || 'vitalício'}.`);
    return res.json({
      ok: true,
      action: 'updated',
      email,
      subscription_period: period,
      subscription_start: computedStart,
      subscription_end: computedEnd,
    });
  }

  // Create new subscriber WITHOUT password (first access will require setting password)
  const info = db.prepare(`
    INSERT INTO users (
      name, email, phone, document, external_id,
      password_hash, role, plan_name, plan_sku,
      subscription_period, subscription_status,
      subscription_start, subscription_end,
      external_subscription_id, last_order_id, last_transaction_id
    ) VALUES (?, ?, ?, ?, ?, NULL, 'user', ?, ?, ?, 'active', ?, ?, ?, ?, ?)
  `).run(
    name,
    email,
    phone,
    doc,
    externalId,
    planName,
    planSku,
    period,
    computedStart,
    computedEnd,
    externalSubscriptionId,
    orderId,
    transactionId
  );

  logWebhook('ok', `Novo assinante criado (${period}) sem senha, vencimento: ${computedEnd || 'vitalício'}.`);
  return res.status(201).json({
    ok: true,
    action: 'created',
    user_id: Number(info.lastInsertRowid),
    email,
    subscription_period: period,
    subscription_start: computedStart,
    subscription_end: computedEnd,
    needs_password_setup: true,
  });
});

export default router;
