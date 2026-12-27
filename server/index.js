import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initDatabase } from './db.js';
import authRoutes from './routes/auth.js';
import webhookRoutes from './routes/webhook.js';
import transactionRoutes from './routes/transactions.js';
import recurringRoutes from './routes/recurring.js';
import budgetRoutes from './routes/budgets.js';
import pushRoutes from './routes/push.js';
import summaryRoutes from './routes/summaries.js';
import adminRoutes from './routes/admin.js';
import { startPushScheduler } from './push.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '5mb' }));

// Security headers & strict anti-cache for API routes (prevents cross-account leaks)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

// Health check for Easypanel / Docker
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Public app config (renewal checkout URL)
app.get('/api/config', (_req, res) => {
  res.json({
    checkoutUrl: (process.env.CHECKOUT_URL || '').trim(),
  });
});

// API Routes (specific routers BEFORE generic '/api' router!)
app.use('/api/auth', authRoutes);
app.use('/api/webhook', webhookRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/recurring', recurringRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/summaries', summaryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', transactionRoutes);

// Serve static frontend build
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, {
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('sw.js') || filePath.endsWith('index.html') || filePath.endsWith('manifest.json')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));
}

// Serve root logo.webp directly as well
const rootLogo = path.join(rootDir, 'logo.webp');
if (fs.existsSync(rootLogo)) {
  app.get('/logo.webp', (_req, res) => {
    res.sendFile(rootLogo);
  });
}

// SPA fallback (Express 5 compatible regex route)
app.get(/^(?!\/api\/).*/, (_req, res) => {
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(503).send('Frontend ainda não foi compilado. Execute npm run build.');
});

const PORT = Number(process.env.PORT) || 80;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[FinFlux] Servidor rodando em http://0.0.0.0:${PORT}`);
  startPushScheduler();
});
