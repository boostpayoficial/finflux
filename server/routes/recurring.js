import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();
router.use(requireAuth);

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function normalizeMonthKey(value) {
  const str = String(value || '').trim();
  return /^\d{4}-\d{2}$/.test(str) ? str : '';
}

function todayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// List recurring monthly bills strictly isolated by req.user.id
router.get('/', (req, res) => {
  const userId = req.user.id;
  const monthParam = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
    ? String(req.query.month)
    : currentMonthKey();

  const thisMonth = currentMonthKey();
  const todayDay = new Date().getDate();

  const rows = db.prepare(`
    SELECT * FROM recurring_bills
    WHERE user_id = ?
    ORDER BY active DESC, due_day ASC, id DESC
  `).all(userId);

  let totalMonthly = 0;
  let totalPaid = 0;
  let totalPending = 0;
  let overdueCount = 0;

  const bills = [];
  for (const row of rows) {
    // Skip bills whose first billing month hasn't started yet in the requested month
    const startMonth = normalizeMonthKey(row.start_month);
    if (startMonth && monthParam < startMonth) {
      continue;
    }

    const isPaid = row.last_paid_month === monthParam;
    const isOverdue =
      Boolean(row.active) &&
      !isPaid &&
      (monthParam < thisMonth || (monthParam === thisMonth && row.due_day < todayDay));

    const amount = Number(row.amount) || 0;
    if (row.active) {
      totalMonthly += amount;
      if (isPaid) totalPaid += amount;
      else totalPending += amount;
      if (isOverdue) overdueCount += 1;
    }

    bills.push({
      ...row,
      start_month: startMonth,
      active: Boolean(row.active),
      isPaid,
      isOverdue,
      status: !row.active ? 'paused' : isPaid ? 'paid' : isOverdue ? 'overdue' : 'pending',
    });
  }

  return res.json({
    month: monthParam,
    bills,
    summary: {
      totalMonthly: Number(totalMonthly.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      totalPending: Number(totalPending.toFixed(2)),
      overdueCount,
      activeCount: bills.filter((b) => b.active).length,
    },
  });
});

// Create recurring bill
router.post('/', (req, res) => {
  const userId = req.user.id;
  const title = String(req.body?.title || '').trim();
  const amount = Number(req.body?.amount);
  const category = String(req.body?.category || 'Contas').trim();
  const dueDay = Math.min(31, Math.max(1, Number.parseInt(req.body?.due_day, 10) || 1));
  const paymentMethod = String(req.body?.payment_method || 'pix').trim();
  const notes = String(req.body?.notes || '').trim();
  const startMonth = normalizeMonthKey(req.body?.start_month) || currentMonthKey();

  if (!title) {
    return res.status(400).json({ error: 'Informe o nome da conta fixa.' });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Informe um valor válido maior que zero.' });
  }

  const info = db.prepare(`
    INSERT INTO recurring_bills (user_id, title, amount, category, due_day, payment_method, notes, start_month)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId, title, Number(amount.toFixed(2)), category, dueDay, paymentMethod, notes, startMonth);

  const created = db.prepare('SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?').get(info.lastInsertRowid, userId);
  return res.status(201).json({ ok: true, bill: created });
});

// Update recurring bill
router.put('/:id', (req, res) => {
  const userId = req.user.id;
  const billId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?').get(billId, userId);
  if (!existing) {
    return res.status(404).json({ error: 'Conta recorrente não encontrada.' });
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() || existing.title : existing.title;
  const amount = req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount;
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Valor inválido.' });
  }
  const category = req.body?.category !== undefined ? String(req.body.category).trim() || existing.category : existing.category;
  const dueDay = req.body?.due_day !== undefined
    ? Math.min(31, Math.max(1, Number.parseInt(req.body.due_day, 10) || existing.due_day))
    : existing.due_day;
  const paymentMethod = req.body?.payment_method !== undefined ? String(req.body.payment_method) : existing.payment_method;
  const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : existing.active;
  const notes = req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes;
  const lastPaidMonth = req.body?.last_paid_month !== undefined ? String(req.body.last_paid_month) : existing.last_paid_month;
  const startMonth = req.body?.start_month !== undefined
    ? (normalizeMonthKey(req.body.start_month) || '')
    : (existing.start_month || '');

  db.prepare(`
    UPDATE recurring_bills
    SET title = ?, amount = ?, category = ?, due_day = ?, payment_method = ?,
        active = ?, notes = ?, start_month = ?, last_paid_month = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(title, Number(amount.toFixed(2)), category, dueDay, paymentMethod, active, notes, startMonth, lastPaidMonth, billId, userId);

  const updated = db.prepare('SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?').get(billId, userId);
  return res.json({ ok: true, bill: updated });
});

// Mark bill as paid for the month and automatically register expense transaction
router.post('/:id/pay', (req, res) => {
  const userId = req.user.id;
  const billId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?').get(billId, userId);
  if (!existing) {
    return res.status(404).json({ error: 'Conta recorrente não encontrada.' });
  }

  const month = /^\d{4}-\d{2}$/.test(String(req.body?.month || ''))
    ? String(req.body.month)
    : currentMonthKey();

  const startMonth = normalizeMonthKey(existing.start_month);
  if (startMonth && month < startMonth) {
    return res.status(400).json({ error: `Esta conta fixa inicia apenas em ${startMonth}.` });
  }

  const createTx = req.body?.createTransaction !== false;
  let transaction = null;

  if (createTx) {
    const [y, m] = month.split('-').map(Number);
    const maxDay = new Date(y, m, 0).getDate();
    const clampedDay = String(Math.min(existing.due_day, maxDay)).padStart(2, '0');
    const txDate = req.body?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date))
      ? String(req.body.date)
      : month === currentMonthKey()
      ? todayStr()
      : `${month}-${clampedDay}`;

    const txInfo = db.prepare(`
      INSERT INTO transactions (
        user_id, type, title, amount, category, date, time,
        payment_method, source, notes, raw_ocr
      ) VALUES (?, 'expense', ?, ?, ?, ?, '', ?, 'manual', ?, '')
    `).run(
      userId,
      existing.title,
      Number(existing.amount),
      existing.category,
      txDate,
      existing.payment_method || 'other',
      `Conta fixa mensal (venc. dia ${existing.due_day})`
    );
    transaction = db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?').get(txInfo.lastInsertRowid, userId);
  }

  db.prepare(`
    UPDATE recurring_bills
    SET last_paid_month = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(month, billId, userId);

  const updated = db.prepare('SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?').get(billId, userId);
  return res.json({ ok: true, bill: updated, transaction });
});

// Delete recurring bill
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM recurring_bills WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Conta recorrente não encontrada.' });
  }
  return res.json({ ok: true });
});

export default router;
