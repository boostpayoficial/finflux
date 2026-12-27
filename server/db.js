import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.js';

const dbPath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'database.db');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new DatabaseSync(dbPath);

// Enable WAL mode and foreign keys for reliability and isolation integrity
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT NOT NULL DEFAULT '',
      document TEXT NOT NULL DEFAULT '',
      external_id TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      currency TEXT NOT NULL DEFAULT 'BRL',
      plan_name TEXT NOT NULL DEFAULT 'Plano Pro',
      plan_sku TEXT NOT NULL DEFAULT '',
      subscription_period TEXT NOT NULL DEFAULT 'lifetime',
      subscription_status TEXT NOT NULL DEFAULT 'active',
      subscription_start TEXT,
      subscription_end TEXT,
      external_subscription_id TEXT NOT NULL DEFAULT '',
      last_order_id TEXT NOT NULL DEFAULT '',
      last_transaction_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('expense', 'income')),
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK(amount >= 0),
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL DEFAULT '',
      payment_method TEXT NOT NULL DEFAULT 'other',
      source TEXT NOT NULL DEFAULT 'manual',
      notes TEXT NOT NULL DEFAULT '',
      raw_ocr TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_user_date
      ON transactions(user_id, date DESC);
    CREATE INDEX IF NOT EXISTS idx_transactions_user_type
      ON transactions(user_id, type);

    CREATE TABLE IF NOT EXISTS ai_summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      period_label TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      summary_text TEXT NOT NULL,
      stats_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_summaries_user
      ON ai_summaries(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS webhook_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT NOT NULL DEFAULT '',
      order_id TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ok',
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recurring_bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK(amount >= 0),
      category TEXT NOT NULL DEFAULT 'Contas',
      due_day INTEGER NOT NULL CHECK(due_day >= 1 AND due_day <= 31),
      payment_method TEXT NOT NULL DEFAULT 'pix',
      active INTEGER NOT NULL DEFAULT 1,
      start_month TEXT NOT NULL DEFAULT '',
      last_paid_month TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_recurring_user_due
      ON recurring_bills(user_id, due_day ASC);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_push_user
      ON push_subscriptions(user_id);

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS category_budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      monthly_limit REAL NOT NULL CHECK(monthly_limit >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, category),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_budgets_user
      ON category_budgets(user_id);
  `);

  // Safe migration for existing SQLite databases created before currency column
  try {
    db.exec("ALTER TABLE users ADD COLUMN currency TEXT NOT NULL DEFAULT 'BRL';");
  } catch {
    // Column already exists
  }

  // Safe migration for onboarding tour status
  try {
    db.exec('ALTER TABLE users ADD COLUMN has_seen_onboarding INTEGER NOT NULL DEFAULT 0;');
  } catch {
    // Column already exists
  }

  // Safe migration for recurring bill start_month
  try {
    db.exec("ALTER TABLE recurring_bills ADD COLUMN start_month TEXT NOT NULL DEFAULT '';");
  } catch {
    // Column already exists
  }

  // Clean expired sessions on startup
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());

  seedAdminUser();
}

function seedAdminUser() {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';

  if (!adminEmail) {
    console.warn('[ADMIN] Variável ADMIN_EMAIL não definida. Defina ADMIN_EMAIL e ADMIN_PASSWORD no Easypanel.');
    return;
  }

  const existing = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(adminEmail);

  if (existing) {
    if (adminPassword) {
      const hash = hashPassword(adminPassword);
      db.prepare(`
        UPDATE users
        SET role = 'admin',
            password_hash = ?,
            subscription_period = 'lifetime',
            subscription_status = 'active',
            subscription_end = NULL,
            plan_name = 'Administrador',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(hash, existing.id);
    } else {
      db.prepare(`
        UPDATE users
        SET role = 'admin',
            subscription_period = 'lifetime',
            subscription_status = 'active',
            subscription_end = NULL,
            plan_name = 'Administrador',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(existing.id);
    }
    console.log(`[ADMIN] Conta admin sincronizada: ${adminEmail}`);
  } else {
    const hash = adminPassword ? hashPassword(adminPassword) : null;
    db.prepare(`
      INSERT INTO users (
        name, email, password_hash, role, plan_name,
        subscription_period, subscription_status, subscription_start, subscription_end
      ) VALUES (?, ?, ?, 'admin', 'Administrador', 'lifetime', 'active', datetime('now'), NULL)
    `).run('Administrador', adminEmail, hash);
    console.log(`[ADMIN] Conta admin criada: ${adminEmail}${hash ? '' : ' (defina a senha no primeiro acesso)'}`);
  }
}

export function sanitizePublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    currency: ['BRL', 'USD', 'EUR'].includes(row.currency) ? row.currency : 'BRL',
    has_seen_onboarding: Boolean(row.has_seen_onboarding),
    plan_name: row.plan_name,
    plan_sku: row.plan_sku,
    subscription_period: row.subscription_period,
    subscription_status: row.subscription_status,
    subscription_start: row.subscription_start,
    subscription_end: row.subscription_end,
    created_at: row.created_at,
  };
}
