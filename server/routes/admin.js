import { Router } from 'express';
import { db } from '../db.js';
import { destroyAllUserSessions, hashPassword, requireAdmin } from '../auth.js';
import { sendPushToUser } from '../push.js';
import {
  calculateSubscriptionDates,
  normalizePeriod,
  sanitizeEmail,
} from '../subscription.js';

const router = Router();
router.use(requireAdmin);

// List all users with subscription details and activity counts
router.get('/users', (_req, res) => {
  const users = db.prepare(`
    SELECT
      u.id,
      u.name,
      u.email,
      u.phone,
      u.document,
      u.role,
      u.plan_name,
      u.plan_sku,
      u.subscription_period,
      u.subscription_status,
      u.subscription_start,
      u.subscription_end,
      u.last_order_id,
      u.last_transaction_id,
      u.created_at,
      u.updated_at,
      CASE WHEN u.password_hash IS NOT NULL THEN 1 ELSE 0 END AS has_password,
      (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) AS transaction_count
    FROM users u
    ORDER BY u.role = 'admin' DESC, u.created_at DESC
  `).all();

  const pushCountRow = db.prepare('SELECT COUNT(DISTINCT user_id) AS cnt FROM push_subscriptions').get();
  const baseMonthlyPrice = Number(process.env.PLAN_MONTHLY_PRICE) || 49.9;
  const mrr = users
    .filter((u) => u.role !== 'admin' && u.subscription_status === 'active' && u.subscription_period !== 'lifetime')
    .reduce((sum, u) => {
      if (u.subscription_period === 'quarterly') return sum + baseMonthlyPrice * 0.9;
      if (u.subscription_period === 'annual') return sum + baseMonthlyPrice * 0.8;
      return sum + baseMonthlyPrice;
    }, 0);

  const stats = {
    totalUsers: users.length,
    activeUsers: users.filter((u) => u.subscription_status === 'active').length,
    expiredUsers: users.filter((u) => u.subscription_status !== 'active').length,
    lifetimeUsers: users.filter((u) => u.subscription_period === 'lifetime').length,
    pendingPasswordUsers: users.filter((u) => !u.has_password).length,
    pushSubscribers: Number(pushCountRow?.cnt || 0),
    estimatedMrr: Number(mrr.toFixed(2)),
  };

  return res.json({ users, stats });
});

// Send instant Web Push test notification to a user (defaults to current admin)
router.post('/push-test', async (req, res) => {
  const targetUserId = Number(req.body?.user_id) || req.user.id;
  const result = await sendPushToUser(targetUserId, {
    title: 'Teste de Push do FinFlux',
    body: 'Notificações em segundo plano funcionando perfeitamente!',
    tag: 'finflux-admin-test',
    url: '/',
  });
  return res.json({ ok: true, ...result });
});

// Create new user (admin only). Password is optional — if empty, user defines it on first access.
router.post('/users', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = sanitizeEmail(req.body?.email);
  const phone = String(req.body?.phone || '').trim();
  const planName = String(req.body?.plan_name || 'Plano Pro').trim();
  const role = req.body?.role === 'admin' ? 'admin' : 'user';
  const status = ['active', 'expired', 'cancelled'].includes(req.body?.subscription_status)
    ? req.body.subscription_status
    : 'active';
  const period = normalizePeriod(req.body?.subscription_period || 'lifetime');
  const rawPassword = String(req.body?.password || '');

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Digite um e-mail válido.' });
  }
  if (rawPassword && rawPassword.length < 6) {
    return res.status(400).json({ error: 'A senha inicial deve ter pelo menos 6 caracteres.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'Já existe um usuário cadastrado com este e-mail.' });
  }

  const { start, end } = calculateSubscriptionDates(period, req.body?.subscription_start || null);
  const passwordHash = rawPassword ? hashPassword(rawPassword) : null;

  const info = db.prepare(`
    INSERT INTO users (
      name, email, phone, password_hash, role, plan_name,
      subscription_period, subscription_status, subscription_start, subscription_end
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    name || email.split('@')[0],
    email,
    phone,
    passwordHash,
    role,
    planName,
    period,
    status,
    start,
    end
  );

  const created = db.prepare(`
    SELECT id, name, email, phone, role, plan_name, subscription_period,
           subscription_status, subscription_start, subscription_end, created_at,
           CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END AS has_password
    FROM users WHERE id = ?
  `).get(info.lastInsertRowid);

  return res.status(201).json({ ok: true, user: created });
});

// Edit user (name, email, phone, plan, period, expiration, status, reset password)
router.put('/users/:id', (req, res) => {
  const userId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!existing) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  const email = req.body?.email !== undefined ? sanitizeEmail(req.body.email) : existing.email;
  const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : existing.phone;
  const planName = req.body?.plan_name !== undefined ? String(req.body.plan_name).trim() : existing.plan_name;
  const role = req.body?.role === 'admin' ? 'admin' : req.body?.role === 'user' ? 'user' : existing.role;
  const status = ['active', 'expired', 'cancelled'].includes(req.body?.subscription_status)
    ? req.body.subscription_status
    : existing.subscription_status;

  const period = req.body?.subscription_period !== undefined
    ? normalizePeriod(req.body.subscription_period)
    : existing.subscription_period;

  let subscriptionEnd = existing.subscription_end;
  let subscriptionStart = existing.subscription_start;

  if (req.body?.subscription_end !== undefined) {
    subscriptionEnd = period === 'lifetime' || !req.body.subscription_end
      ? null
      : String(req.body.subscription_end).trim();
  } else if (req.body?.recalculate_end) {
    const calc = calculateSubscriptionDates(period, req.body?.subscription_start || new Date().toISOString());
    subscriptionStart = calc.start;
    subscriptionEnd = calc.end;
  } else if (period === 'lifetime') {
    subscriptionEnd = null;
  }

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'E-mail inválido.' });
  }

  const dup = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email, userId);
  if (dup) {
    return res.status(409).json({ error: 'Já existe outro usuário com este e-mail.' });
  }

  const resetPassword = Boolean(req.body?.reset_password);

  if (resetPassword) {
    db.prepare(`
      UPDATE users
      SET name = ?, email = ?, phone = ?, plan_name = ?, role = ?,
          subscription_period = ?, subscription_status = ?,
          subscription_start = ?, subscription_end = ?,
          password_hash = NULL, updated_at = datetime('now')
      WHERE id = ?
    `).run(name, email, phone, planName, role, period, status, subscriptionStart, subscriptionEnd, userId);
    destroyAllUserSessions(userId);
  } else {
    db.prepare(`
      UPDATE users
      SET name = ?, email = ?, phone = ?, plan_name = ?, role = ?,
          subscription_period = ?, subscription_status = ?,
          subscription_start = ?, subscription_end = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(name, email, phone, planName, role, period, status, subscriptionStart, subscriptionEnd, userId);
  }

  if (status !== 'active' && role !== 'admin') {
    destroyAllUserSessions(userId);
  }

  const updated = db.prepare(`
    SELECT id, name, email, phone, document, role, plan_name, plan_sku,
           subscription_period, subscription_status, subscription_start,
           subscription_end, last_order_id, last_transaction_id, created_at, updated_at,
           CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END AS has_password
    FROM users WHERE id = ?
  `).get(userId);

  return res.json({ ok: true, user: updated });
});

// Delete user
router.delete('/users/:id', (req, res) => {
  const userId = Number(req.params.id);
  if (userId === req.user.id) {
    return res.status(400).json({ error: 'Você não pode excluir sua própria conta de administrador.' });
  }
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }
  return res.json({ ok: true });
});

// Recent webhook logs
router.get('/webhooks', (_req, res) => {
  const logs = db.prepare(`
    SELECT * FROM webhook_logs
    ORDER BY created_at DESC, id DESC
    LIMIT 50
  `).all();
  return res.json({ logs });
});

export default router;
