const PERIOD_MAP = {
  trial_1d: 'trial_1d',
  trial: 'trial_1d',
  teste: 'trial_1d',
  teste_1d: 'trial_1d',
  '1d': 'trial_1d',
  monthly: 'monthly',
  mensal: 'monthly',
  month: 'monthly',
  quarterly: 'quarterly',
  trimestral: 'quarterly',
  quarter: 'quarterly',
  annual: 'annual',
  yearly: 'annual',
  anual: 'annual',
  year: 'annual',
  lifetime: 'lifetime',
  vitalicio: 'lifetime',
  vitalício: 'lifetime',
};

const PERIOD_MONTHS = {
  monthly: 1,
  quarterly: 3,
  annual: 12,
};

export const PERIOD_LABELS = {
  trial_1d: 'Teste (1 dia)',
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  annual: 'Anual',
  lifetime: 'Vitalício',
};

export function normalizePeriod(rawPeriod) {
  if (!rawPeriod || typeof rawPeriod !== 'string') {
    return 'lifetime';
  }
  const key = rawPeriod.trim().toLowerCase();
  return PERIOD_MAP[key] || 'lifetime';
}

export function parseDateString(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  // Support "YYYY-MM-DD HH:mm:ss" and ISO strings
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

/**
 * Adds N months preserving the same day of the month (clamped to the last day of the target month).
 * E.g. 2026-12-21 + 1 month => 2027-01-21
 * E.g. 2027-01-31 + 1 month => 2027-02-28
 */
export function addMonthsSameDay(baseDate, monthsToAdd) {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const day = baseDate.getDate();
  const hours = baseDate.getHours();
  const minutes = baseDate.getMinutes();
  const seconds = baseDate.getSeconds();

  const targetMonthIndex = month + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;

  const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return new Date(targetYear, normalizedMonth, clampedDay, hours, minutes, seconds);
}

export function formatSqlDateTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function calculateSubscriptionDates(period, startDateInput = null, durationDays = null) {
  const normalized = normalizePeriod(period);
  const startDate = parseDateString(startDateInput) || new Date();
  const startStr = formatSqlDateTime(startDate);

  if (normalized === 'lifetime') {
    return {
      period: 'lifetime',
      start: startStr,
      end: null,
    };
  }

  if (normalized === 'trial_1d') {
    const days = Math.max(1, Number(durationDays) || 1);
    const endDate = new Date(startDate.getTime() + days * 24 * 60 * 60 * 1000);
    return {
      period: 'trial_1d',
      start: startStr,
      end: formatSqlDateTime(endDate),
    };
  }

  const months = PERIOD_MONTHS[normalized] || 1;
  const endDate = addMonthsSameDay(startDate, months);
  return {
    period: normalized,
    start: startStr,
    end: formatSqlDateTime(endDate),
  };
}

export function isSubscriptionExpired(user) {
  if (!user) return true;
  if (user.role === 'admin') return false;
  if (user.subscription_period === 'lifetime' || !user.subscription_end) return false;
  if (user.subscription_status === 'expired') return true;
  const endDate = parseDateString(user.subscription_end);
  if (!endDate) return false;
  return endDate.getTime() < Date.now();
}

export function sanitizeEmail(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let value = raw.trim();
  // Strip accidental markdown link syntax like [joao@exemplo.com](mailto:joao@exemplo.com)
  const mdMatch = value.match(/\[([^\]]+)\]\(mailto:([^)]+)\)/i);
  if (mdMatch) {
    value = mdMatch[2] || mdMatch[1];
  }
  return value.replace(/^mailto:/i, '').trim().toLowerCase();
}
