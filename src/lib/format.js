export const CURRENCIES = {
  BRL: { code: 'BRL', symbol: 'R$', locale: 'pt-BR', label: 'Real (R$)', short: 'R$ BRL' },
  USD: { code: 'USD', symbol: '$', locale: 'en-US', label: 'Dólar ($)', short: '$ USD' },
  EUR: { code: 'EUR', symbol: '€', locale: 'pt-PT', label: 'Euro (€)', short: '€ EUR' },
};

let activeCurrencyCode = 'BRL';

export function setActiveCurrency(code) {
  const normalized = String(code || 'BRL').toUpperCase();
  activeCurrencyCode = CURRENCIES[normalized] ? normalized : 'BRL';
  return activeCurrencyCode;
}

export function getActiveCurrency() {
  return activeCurrencyCode;
}

export function getCurrencyMeta(code = activeCurrencyCode) {
  const normalized = String(code || 'BRL').toUpperCase();
  return CURRENCIES[normalized] || CURRENCIES.BRL;
}

export function formatMoney(value, currencyCode = activeCurrencyCode) {
  const num = Number(value) || 0;
  const meta = getCurrencyMeta(currencyCode);
  return new Intl.NumberFormat(meta.locale, {
    style: 'currency',
    currency: meta.code,
  }).format(num);
}

// Legacy alias: automatically formats in the account's active currency
export function formatBRL(value, currencyCode = activeCurrencyCode) {
  return formatMoney(value, currencyCode);
}

export function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatDayMonth(dateStr) {
  if (!dateStr) return '';
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}`;
}

export function formatMonthLabel(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return '';
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(year, month - 1, 1);
  const label = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function shiftMonth(monthKey, delta) {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(year, month - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const EXPENSE_CATEGORIES = [
  { id: 'Alimentação', color: '#f59e0b', emoji: '🍽️' },
  { id: 'Mercado', color: '#10b981', emoji: '🛒' },
  { id: 'Transporte', color: '#3b82f6', emoji: '🚗' },
  { id: 'Moradia', color: '#8b5cf6', emoji: '🏠' },
  { id: 'Saúde', color: '#ef4444', emoji: '🏥' },
  { id: 'Lazer', color: '#ec4899', emoji: '🎬' },
  { id: 'Educação', color: '#06b6d4', emoji: '📚' },
  { id: 'Compras', color: '#f97316', emoji: '🛍️' },
  { id: 'Assinaturas', color: '#6366f1', emoji: '📱' },
  { id: 'Contas', color: '#eab308', emoji: '⚡' },
  { id: 'Impostos', color: '#64748b', emoji: '📄' },
  { id: 'Outros', color: '#94a3b8', emoji: '📌' },
];

export const INCOME_CATEGORIES = [
  { id: 'Salário', color: '#10b981', emoji: '💼' },
  { id: 'Pró-labore', color: '#06b6d4', emoji: '🏢' },
  { id: 'Lucro', color: '#22c55e', emoji: '📈' },
  { id: 'Freelance', color: '#3b82f6', emoji: '💻' },
  { id: 'Empréstimo', color: '#f59e0b', emoji: '🏦' },
  { id: 'Investimentos', color: '#8b5cf6', emoji: '💰' },
  { id: 'Comissão', color: '#14b8a6', emoji: '🎯' },
  { id: 'Outros', color: '#94a3b8', emoji: '➕' },
];

export const PAYMENT_METHODS = [
  { id: 'pix', label: 'PIX' },
  { id: 'credit', label: 'Crédito' },
  { id: 'debit', label: 'Débito' },
  { id: 'cash', label: 'Dinheiro' },
  { id: 'transfer', label: 'Transferência' },
  { id: 'boleto', label: 'Boleto' },
  { id: 'other', label: 'Outro' },
];

export function getCategoryMeta(category, type = 'expense') {
  const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return list.find((c) => c.id.toLowerCase() === String(category || '').toLowerCase()) || {
    id: category || 'Outros',
    color: type === 'income' ? '#10b981' : '#94a3b8',
    emoji: type === 'income' ? '💵' : '📌',
  };
}

export function getPaymentLabel(method) {
  return PAYMENT_METHODS.find((m) => m.id === method)?.label || 'Outro';
}

export function getPeriodLabel(period) {
  switch (period) {
    case 'trial_1d': return 'Teste (1 dia)';
    case 'monthly': return 'Mensal';
    case 'quarterly': return 'Trimestral';
    case 'annual': return 'Anual';
    case 'lifetime': return 'Vitalício';
    default: return 'Vitalício';
  }
}

export function getStatusLabel(status) {
  switch (status) {
    case 'active': return 'Ativo';
    case 'expired': return 'Expirado';
    case 'cancelled': return 'Cancelado';
    default: return status;
  }
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${mb.toFixed(1)} MB`;
}
