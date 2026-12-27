import { Router } from 'express';
import { db } from '../db.js';
import { getSessionUser } from '../auth.js';
import { getVapidPublicKey } from '../push.js';

const router = Router();

// Public VAPID key so browser can subscribe to Web Push
router.get('/public-key', (_req, res) => {
  return res.json({ publicKey: getVapidPublicKey() });
});

// Save or refresh a device push subscription strictly linked to the authenticated user
router.post('/subscribe', (req, res) => {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }

  const sub = req.body?.subscription || req.body;
  const endpoint = String(sub?.endpoint || '').trim();
  const p256dh = String(sub?.keys?.p256dh || '').trim();
  const auth = String(sub?.keys?.auth || '').trim();

  if (!endpoint || !p256dh || !auth) {
    return res.status(400).json({ error: 'Inscrição push inválida.' });
  }

  const userAgent = String(req.headers['user-agent'] || '').slice(0, 220);

  db.prepare(`
    INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent,
      updated_at = datetime('now')
  `).run(user.id, endpoint, p256dh, auth, userAgent);

  return res.status(201).json({ ok: true });
});

// Remove device push subscription
router.post('/unsubscribe', (req, res) => {
  const endpoint = String(req.body?.endpoint || '').trim();
  if (endpoint) {
    db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
  }
  return res.json({ ok: true });
});

export default router;
