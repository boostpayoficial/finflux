import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();
router.use(requireAuth);

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

// List category budgets with actual monthly spent strictly isolated by req.user.id
router.get('/', (req, res) => {
  const userId = req.user.id;
  const month = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
    ? String(req.query.month)
    : currentMonthKey();

  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const start = `${month}-01`;
  const end = `${month}-${String(lastDay).padStart(2, '0')}`;

  const rows = db.prepare(`
    SELECT * FROM category_budgets
    WHERE user_id = ?
    ORDER BY category ASC
  `).all(userId);

  const spentRows = db.prepare(`
    SELECT category, COALESCE(SUM(amount), 0) AS total
    FROM transactions
    WHERE user_id = ? AND type = 'expense' AND date >= ? AND date <= ?
    GROUP BY category
  `).all(userId, start, end);

  const spentMap = {};
  for (const s of spentRows) {
    spentMap[s.category] = Number(s.total) || 0;
  }

  const budgets = rows.map((row) => {
    const limit = Number(row.monthly_limit) || 0;
    const spent = Number((spentMap[row.category] || 0).toFixed(2));
    const percent = limit > 0 ? Number(((spent / limit) * 100).toFixed(1)) : 0;
    const status = percent >= 100 ? 'exceeded' : percent >= 80 ? 'warning' : 'ok';
    return {
      ...row,
      monthly_limit: limit,
      spent,
      remaining: Number((limit - spent).toFixed(2)),
      percent,
      status,
    };
  });

  return res.json({ month, budgets });
});

// Create or update a category budget
router.post('/', (req, res) => {
  const userId = req.user.id;
  const category = String(req.body?.category || '').trim();
  const monthlyLimit = Number(req.body?.monthly_limit);

  if (!category) {
    return res.status(400).json({ error: 'Selecione uma categoria.' });
  }
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
    return res.status(400).json({ error: 'Informe um limite mensal maior que zero.' });
  }

  db.prepare(`
    INSERT INTO category_budgets (user_id, category, monthly_limit, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, category) DO UPDATE SET
      monthly_limit = excluded.monthly_limit,
      updated_at = datetime('now')
  `).run(userId, category, Number(monthlyLimit.toFixed(2)));

  const saved = db.prepare('SELECT * FROM category_budgets WHERE user_id = ? AND category = ?').get(userId, category);
  return res.status(201).json({ ok: true, budget: saved });
});

// Delete a category budget
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM category_budgets WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Meta não encontrada.' });
  }
  return res.json({ ok: true });
});

export default router;
