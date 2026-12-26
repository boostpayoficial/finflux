import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();
router.use(requireAuth);

// List saved AI summaries strictly isolated by req.user.id
router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT * FROM ai_summaries
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 30
  `).all(req.user.id);

  const summaries = rows.map((r) => ({
    ...r,
    stats: (() => {
      try {
        return JSON.parse(r.stats_json);
      } catch {
        return {};
      }
    })(),
  }));

  return res.json({ summaries });
});

// Prepare structured period stats for client-side LLM summary
router.get('/stats', (req, res) => {
  const userId = req.user.id;
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.start || '')) ? String(req.query.start) : null;
  const end = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.end || '')) ? String(req.query.end) : null;

  if (!start || !end) {
    return res.status(400).json({ error: 'Informe start e end no formato YYYY-MM-DD.' });
  }

  const rows = db.prepare(`
    SELECT * FROM transactions
    WHERE user_id = ? AND date >= ? AND date <= ?
    ORDER BY date DESC, time DESC, id DESC
  `).all(userId, start, end);

  let totalIncome = 0;
  let totalExpense = 0;
  const expenseByCategory = {};
  const incomeByCategory = {};
  const byPayment = {};
  let biggestExpense = null;

  for (const tx of rows) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      totalIncome += amt;
      incomeByCategory[tx.category] = (incomeByCategory[tx.category] || 0) + amt;
    } else {
      totalExpense += amt;
      expenseByCategory[tx.category] = (expenseByCategory[tx.category] || 0) + amt;
      byPayment[tx.payment_method || 'other'] = (byPayment[tx.payment_method || 'other'] || 0) + amt;
      if (!biggestExpense || amt > biggestExpense.amount) {
        biggestExpense = { title: tx.title, amount: amt, category: tx.category, date: tx.date };
      }
    }
  }

  const topCategories = Object.entries(expenseByCategory)
    .map(([category, total]) => ({
      category,
      total: Number(total.toFixed(2)),
      percent: totalExpense > 0 ? Number(((total / totalExpense) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const incomeCategories = Object.entries(incomeByCategory)
    .map(([category, total]) => ({
      category,
      total: Number(total.toFixed(2)),
    }))
    .sort((a, b) => b.total - a.total);

  const startMs = new Date(`${start}T00:00:00`).getTime();
  const endMs = new Date(`${end}T00:00:00`).getTime();
  const days = Math.max(Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1, 1);

  return res.json({
    start,
    end,
    days,
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpense: Number(totalExpense.toFixed(2)),
    balance: Number((totalIncome - totalExpense).toFixed(2)),
    dailyAverageExpense: Number((totalExpense / days).toFixed(2)),
    savingsRate: totalIncome > 0 ? Number((((totalIncome - totalExpense) / totalIncome) * 100).toFixed(1)) : 0,
    transactionCount: rows.length,
    topCategories,
    incomeCategories,
    paymentBreakdown: byPayment,
    biggestExpense,
    sampleTransactions: rows.slice(0, 20).map((t) => ({
      type: t.type,
      title: t.title,
      amount: t.amount,
      category: t.category,
      date: t.date,
    })),
  });
});

// Save generated AI summary strictly bound to req.user.id
router.post('/', (req, res) => {
  const userId = req.user.id;
  const periodLabel = String(req.body?.period_label || 'Período').trim();
  const startDate = String(req.body?.start_date || '').trim();
  const endDate = String(req.body?.end_date || '').trim();
  const summaryText = String(req.body?.summary_text || '').trim();
  const statsJson = JSON.stringify(req.body?.stats || {});

  if (!summaryText) {
    return res.status(400).json({ error: 'Resumo vazio.' });
  }

  const info = db.prepare(`
    INSERT INTO ai_summaries (user_id, period_label, start_date, end_date, summary_text, stats_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, periodLabel, startDate, endDate, summaryText, statsJson);

  const saved = db.prepare('SELECT * FROM ai_summaries WHERE id = ? AND user_id = ?').get(info.lastInsertRowid, userId);
  return res.status(201).json({
    ok: true,
    summary: { ...saved, stats: req.body?.stats || {} },
  });
});

router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM ai_summaries WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Resumo não encontrado.' });
  }
  return res.json({ ok: true });
});

export default router;
