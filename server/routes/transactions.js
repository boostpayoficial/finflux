import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();
router.use(requireAuth);

function todayStr() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function monthBounds(monthParam) {
  let year, month;
  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    [year, month] = monthParam.split('-').map(Number);
  } else {
    const now = new Date();
    year = now.getFullYear();
    month = now.getMonth() + 1;
  }
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = new Date(year, month, 0).getDate();
  return {
    monthKey: `${year}-${pad(month)}`,
    start: `${year}-${pad(month)}-01`,
    end: `${year}-${pad(month)}-${pad(lastDay)}`,
    daysInMonth: lastDay,
    year,
    month,
  };
}

// Dashboard analytics strictly isolated by req.user.id
router.get('/dashboard', (req, res) => {
  const userId = req.user.id;
  const { monthKey, start, end, daysInMonth } = monthBounds(req.query.month);
  const today = todayStr();

  const monthTransactions = db.prepare(`
    SELECT * FROM transactions
    WHERE user_id = ? AND date >= ? AND date <= ?
    ORDER BY date DESC, time DESC, id DESC
  `).all(userId, start, end);

  let monthlyIncome = 0;
  let monthlyExpense = 0;
  let todayExpense = 0;
  let todayIncome = 0;
  const categoryMap = {};
  const incomeCategoryMap = {};
  const paymentMethodMap = {};
  const dailyMap = {};

  for (let d = 1; d <= daysInMonth; d++) {
    const dayStr = `${monthKey}-${String(d).padStart(2, '0')}`;
    dailyMap[dayStr] = { date: dayStr, day: String(d).padStart(2, '0'), expense: 0, income: 0 };
  }

  for (const tx of monthTransactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      monthlyIncome += amt;
      incomeCategoryMap[tx.category] = (incomeCategoryMap[tx.category] || 0) + amt;
      if (tx.date === today) todayIncome += amt;
      if (dailyMap[tx.date]) dailyMap[tx.date].income += amt;
    } else {
      monthlyExpense += amt;
      categoryMap[tx.category] = (categoryMap[tx.category] || 0) + amt;
      paymentMethodMap[tx.payment_method || 'other'] = (paymentMethodMap[tx.payment_method || 'other'] || 0) + amt;
      if (tx.date === today) todayExpense += amt;
      if (dailyMap[tx.date]) dailyMap[tx.date].expense += amt;
    }
  }

  // Also fetch today's totals if user is viewing a different month
  if (today < start || today > end) {
    const todayRows = db.prepare(`
      SELECT type, COALESCE(SUM(amount), 0) AS total
      FROM transactions
      WHERE user_id = ? AND date = ?
      GROUP BY type
    `).all(userId, today);
    for (const r of todayRows) {
      if (r.type === 'expense') todayExpense = Number(r.total);
      if (r.type === 'income') todayIncome = Number(r.total);
    }
  }

  const topCategories = Object.entries(categoryMap)
    .map(([category, total]) => ({
      category,
      total: Number(total.toFixed(2)),
      percent: monthlyExpense > 0 ? Number(((total / monthlyExpense) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const incomeCategories = Object.entries(incomeCategoryMap)
    .map(([category, total]) => ({
      category,
      total: Number(total.toFixed(2)),
      percent: monthlyIncome > 0 ? Number(((total / monthlyIncome) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const paymentMethods = Object.entries(paymentMethodMap)
    .map(([method, total]) => ({
      method,
      total: Number(total.toFixed(2)),
    }))
    .sort((a, b) => b.total - a.total);

  const balance = monthlyIncome - monthlyExpense;
  const spentPercent = monthlyIncome > 0
    ? Number(Math.min((monthlyExpense / monthlyIncome) * 100, 999).toFixed(1))
    : 0;
  const savingsRate = monthlyIncome > 0
    ? Number((((monthlyIncome - monthlyExpense) / monthlyIncome) * 100).toFixed(1))
    : 0;

  // Month-over-month comparison
  const [curY, curM] = monthKey.split('-').map(Number);
  const prevDate = new Date(curY, curM - 2, 1);
  const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
  const prevLastDay = new Date(prevDate.getFullYear(), prevDate.getMonth() + 1, 0).getDate();
  const prevRows = db.prepare(`
    SELECT type, COALESCE(SUM(amount), 0) AS total
    FROM transactions
    WHERE user_id = ? AND date >= ? AND date <= ?
    GROUP BY type
  `).all(userId, `${prevMonthKey}-01`, `${prevMonthKey}-${String(prevLastDay).padStart(2, '0')}`);

  let prevMonthExpense = 0;
  let prevMonthIncome = 0;
  for (const r of prevRows) {
    if (r.type === 'expense') prevMonthExpense = Number(r.total);
    if (r.type === 'income') prevMonthIncome = Number(r.total);
  }
  const expenseDeltaPercent =
    prevMonthExpense > 0
      ? Number((((monthlyExpense - prevMonthExpense) / prevMonthExpense) * 100).toFixed(1))
      : null;

  // Recording streak (consecutive days ending today or yesterday with >=1 transaction)
  const activeDates = db.prepare(`
    SELECT DISTINCT date FROM transactions
    WHERE user_id = ?
    ORDER BY date DESC
    LIMIT 120
  `).all(userId).map((r) => r.date);

  let streakDays = 0;
  if (activeDates.length > 0) {
    const dateSet = new Set(activeDates);
    const cursor = new Date(`${today}T12:00:00`);
    const fmtCursor = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!dateSet.has(fmtCursor(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (dateSet.has(fmtCursor(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  return res.json({
    month: monthKey,
    today,
    summary: {
      monthlyIncome: Number(monthlyIncome.toFixed(2)),
      monthlyExpense: Number(monthlyExpense.toFixed(2)),
      balance: Number(balance.toFixed(2)),
      todayExpense: Number(todayExpense.toFixed(2)),
      todayIncome: Number(todayIncome.toFixed(2)),
      spentPercent,
      savingsRate,
      transactionCount: monthTransactions.length,
      prevMonthExpense: Number(prevMonthExpense.toFixed(2)),
      prevMonthIncome: Number(prevMonthIncome.toFixed(2)),
      expenseDeltaPercent,
      streakDays,
    },
    topCategories,
    incomeCategories,
    paymentMethods,
    dailySeries: Object.values(dailyMap),
    recentTransactions: monthTransactions.slice(0, 8),
  });
});

// Export user's transactions as CSV (strictly isolated by req.user.id)
router.get('/transactions/export/csv', (req, res) => {
  const userId = req.user.id;
  const rows = db.prepare(`
    SELECT date, time, type, title, category, amount, payment_method, notes
    FROM transactions
    WHERE user_id = ?
    ORDER BY date DESC, time DESC, id DESC
  `).all(userId);

  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Data', 'Hora', 'Tipo', 'Descricao', 'Categoria', 'Valor', 'Pagamento', 'Observacoes'].join(';');
  const lines = rows.map((r) =>
    [
      esc(r.date),
      esc(r.time),
      esc(r.type === 'income' ? 'Entrada' : 'Gasto'),
      esc(r.title),
      esc(r.category),
      esc(String(Number(r.amount).toFixed(2)).replace('.', ',')),
      esc(r.payment_method),
      esc(r.notes),
    ].join(';')
  );

  const csv = `\uFEFF${[header, ...lines].join('\n')}`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="finflux-extrato.csv"');
  return res.send(csv);
});

// List transactions with filters (strictly isolated by req.user.id)
router.get('/transactions', (req, res) => {
  const userId = req.user.id;
  const { type, category, start, end, search, limit } = req.query;

  const conditions = ['user_id = ?'];
  const params = [userId];

  if (type === 'expense' || type === 'income') {
    conditions.push('type = ?');
    params.push(type);
  }
  if (category && category !== 'all') {
    conditions.push('category = ?');
    params.push(String(category));
  }
  if (start && /^\d{4}-\d{2}-\d{2}$/.test(String(start))) {
    conditions.push('date >= ?');
    params.push(String(start));
  }
  if (end && /^\d{4}-\d{2}-\d{2}$/.test(String(end))) {
    conditions.push('date <= ?');
    params.push(String(end));
  }
  if (search && String(search).trim()) {
    conditions.push('(title LIKE ? OR notes LIKE ? OR category LIKE ?)');
    const like = `%${String(search).trim()}%`;
    params.push(like, like, like);
  }

  const maxLimit = Math.min(Math.max(Number(limit) || 300, 1), 1000);
  params.push(maxLimit);

  const rows = db.prepare(`
    SELECT * FROM transactions
    WHERE ${conditions.join(' AND ')}
    ORDER BY date DESC, time DESC, id DESC
    LIMIT ?
  `).all(...params);

  return res.json({ transactions: rows });
});

// Create single or batch transactions (strictly bound to req.user.id)
router.post('/transactions', (req, res) => {
  const userId = req.user.id;
  const body = req.body;
  const items = Array.isArray(body?.items) ? body.items : [body];

  if (!items.length) {
    return res.status(400).json({ error: 'Nenhum lançamento informado.' });
  }

  const insertStmt = db.prepare(`
    INSERT INTO transactions (
      user_id, type, title, amount, category, date, time,
      payment_method, source, notes, raw_ocr
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const created = [];
  const defaultDate = todayStr();

  for (const item of items) {
    const type = item?.type === 'income' ? 'income' : 'expense';
    const title = String(item?.title || '').trim() || (type === 'income' ? 'Rendimento' : 'Despesa');
    const amount = Number(item?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      continue;
    }
    const category = String(item?.category || (type === 'income' ? 'Salário' : 'Outros')).trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(item?.date || '')) ? String(item.date) : defaultDate;
    const time = /^\d{2}:\d{2}/.test(String(item?.time || '')) ? String(item.time).slice(0, 5) : '';
    const paymentMethod = String(item?.payment_method || 'other').trim();
    const source = ['manual', 'receipt_ai', 'statement_ai'].includes(item?.source) ? item.source : 'manual';
    const notes = String(item?.notes || '').trim();
    const rawOcr = String(item?.raw_ocr || '').slice(0, 4000);

    const info = insertStmt.run(
      userId,
      type,
      title,
      Number(amount.toFixed(2)),
      category,
      date,
      time,
      paymentMethod,
      source,
      notes,
      rawOcr
    );

    created.push(
      db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(info.lastInsertRowid, userId)
    );
  }

  if (!created.length) {
    return res.status(400).json({ error: 'Informe pelo menos um lançamento com valor maior que zero.' });
  }

  return res.status(201).json({
    ok: true,
    count: created.length,
    transactions: created,
    transaction: created[0],
  });
});

// Update transaction (strictly isolated by user_id)
router.put('/transactions/:id', (req, res) => {
  const userId = req.user.id;
  const txId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(txId, userId);

  if (!existing) {
    return res.status(404).json({ error: 'Lançamento não encontrado.' });
  }

  const type = req.body?.type === 'income' ? 'income' : req.body?.type === 'expense' ? 'expense' : existing.type;
  const title = req.body?.title !== undefined ? String(req.body.title).trim() || existing.title : existing.title;
  const amount = req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount;
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Valor inválido.' });
  }
  const category = req.body?.category !== undefined ? String(req.body.category).trim() || existing.category : existing.category;
  const date = req.body?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date)) ? String(req.body.date) : existing.date;
  const time = req.body?.time !== undefined ? String(req.body.time).slice(0, 5) : existing.time;
  const paymentMethod = req.body?.payment_method !== undefined ? String(req.body.payment_method) : existing.payment_method;
  const notes = req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes;

  db.prepare(`
    UPDATE transactions
    SET type = ?, title = ?, amount = ?, category = ?, date = ?, time = ?, payment_method = ?, notes = ?
    WHERE id = ? AND user_id = ?
  `).run(type, title, Number(amount.toFixed(2)), category, date, time, paymentMethod, notes, txId, userId);

  const updated = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(txId, userId);
  return res.json({ ok: true, transaction: updated });
});

// Delete transaction (strictly isolated by user_id)
router.delete('/transactions/:id', (req, res) => {
  const userId = req.user.id;
  const txId = Number(req.params.id);
  const info = db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(txId, userId);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Lançamento não encontrado.' });
  }
  return res.json({ ok: true });
});

export default router;
