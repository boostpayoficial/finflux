import { Router } from 'express';
import { db, sanitizePublicUser } from '../db.js';
import {
  createSession,
  destroySession,
  getSessionUser,
  hashPassword,
  verifyPassword,
} from '../auth.js';
import { isSubscriptionExpired, sanitizeEmail } from '../subscription.js';

const router = Router();

// Step 1: Check email existence and whether user needs first-access password setup
router.post('/check-email', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Digite um e-mail válido.' });
  }

  const user = db.prepare('SELECT id, name, email, role, password_hash, subscription_status, subscription_period, subscription_end FROM users WHERE email = ?').get(email);

  if (!user) {
    return res.status(404).json({
      exists: false,
      error: 'E-mail não encontrado. Este aplicativo é exclusivo para assinantes.',
    });
  }

  if (user.role !== 'admin' && (user.subscription_status === 'cancelled' || isSubscriptionExpired(user))) {
    return res.status(403).json({
      exists: true,
      expired: true,
      error: 'Sua assinatura está expirada ou cancelada. Renove seu plano para acessar.',
    });
  }

  return res.json({
    exists: true,
    email: user.email,
    name: user.name || user.email.split('@')[0],
    needsPassword: !user.password_hash,
  });
});

// First access: Set password (with confirmation) for users created via webhook without password
router.post('/set-password', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'E-mail inválido.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'As senhas não coincidem. Digite novamente.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (user.password_hash) {
    return res.status(409).json({
      error: 'Esta conta já possui uma senha cadastrada. Use a etapa de login normal.',
    });
  }
  if (user.role !== 'admin' && (user.subscription_status === 'cancelled' || isSubscriptionExpired(user))) {
    return res.status(403).json({
      error: 'Sua assinatura está expirada ou cancelada.',
    });
  }

  const passwordHash = hashPassword(password);
  db.prepare(`
    UPDATE users
    SET password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(passwordHash, user.id);

  // Destroy any previous session and create a fresh one strictly bound to this user
  destroySession(req, res);
  createSession(req, res, user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return res.json({
    ok: true,
    user: sanitizePublicUser(updated),
  });
});

// Step 2: Login with email + password
router.post('/login', (req, res) => {
  const email = sanitizeEmail(req.body?.email);
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Informe e-mail e senha.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  }
  if (!user.password_hash) {
    return res.status(409).json({
      needsPassword: true,
      error: 'Primeiro acesso detectado. Defina sua senha para continuar.',
    });
  }
  if (!verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Senha incorreta. Tente novamente.' });
  }
  if (user.role !== 'admin' && (user.subscription_status === 'cancelled' || isSubscriptionExpired(user))) {
    return res.status(403).json({
      error: 'Sua assinatura está expirada ou cancelada.',
    });
  }

  // Always rotate session token cleanly on login
  destroySession(req, res);
  createSession(req, res, user.id);

  return res.json({
    ok: true,
    user: sanitizePublicUser(user),
  });
});

// Logout
router.post('/logout', (req, res) => {
  destroySession(req, res);
  return res.json({ ok: true });
});

// Current authenticated user
router.get('/me', (req, res) => {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ authenticated: false, user: null });
  }
  if (user.role !== 'admin' && (user.subscription_status === 'cancelled' || isSubscriptionExpired(user))) {
    destroySession(req, res);
    return res.status(403).json({
      authenticated: false,
      user: null,
      error: 'Sua assinatura está expirada ou cancelada.',
    });
  }
  return res.json({
    authenticated: true,
    user: sanitizePublicUser(user),
  });
});

// Update current user's profile (name, phone, default currency)
router.put('/profile', (req, res) => {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() || user.name : user.name;
  const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : user.phone;
  const allowedCurrencies = ['BRL', 'USD', 'EUR'];
  const currency = allowedCurrencies.includes(String(req.body?.currency || '').toUpperCase())
    ? String(req.body.currency).toUpperCase()
    : (user.currency || 'BRL');

  db.prepare(`
    UPDATE users
    SET name = ?, phone = ?, currency = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(name, phone, currency, user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return res.json({
    ok: true,
    user: sanitizePublicUser(updated),
  });
});

// Mark interactive onboarding tour as completed for the authenticated user
router.post('/complete-onboarding', (req, res) => {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }
  db.prepare("UPDATE users SET has_seen_onboarding = 1, updated_at = datetime('now') WHERE id = ?").run(user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return res.json({ ok: true, user: sanitizePublicUser(updated) });
});

export default router;
