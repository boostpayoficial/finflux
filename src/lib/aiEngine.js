/**
 * FinFlux Client-side Assistant Engine (Voice-First, Lightweight & Fast):
 * - Runs `onnx-community/Qwen2.5-0.5B-Instruct` (q4) strictly inside a dedicated
 *   Web Worker (`aiWorker.js`) so the UI never freezes on mobile or desktop.
 * - Supports extracting MULTIPLE expenses and/or incomes from a single spoken
 *   Brazilian Portuguese audio transcript (e.g. "gastei R$ 25 no mercado, R$ 35 na farmácia e R$ 100 no parque").
 * - Also generates concise, actionable period financial reports.
 */
import {
  guessCategory,
  guessPaymentMethod,
  parseBRNumber,
} from './receiptParser.js';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  formatBRL,
  formatShortDate,
  getActiveCurrency,
  getCurrencyMeta,
  getTodayStr,
} from './format.js';

export const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

const ALLOWED_PAYMENTS = ['pix', 'credit', 'debit', 'cash', 'transfer', 'boleto', 'other'];

let worker = null;
let workerReady = false;
let initPromise = null;
let msgCounter = 0;
const pendingRequests = new Map();
const progressListeners = new Set();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./aiWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => {
      const { id, type, payload, ok, text, error } = event.data || {};
      if (type === 'progress') {
        if (payload?.status === 'ready') workerReady = true;
        for (const fn of progressListeners) fn(payload);
        return;
      }
      if (id && pendingRequests.has(id)) {
        const { resolve, reject } = pendingRequests.get(id);
        pendingRequests.delete(id);
        if (ok) resolve(text);
        else reject(new Error(error || 'Erro ao processar solicitação'));
      }
    };
    worker.onerror = (err) => {
      for (const { reject } of pendingRequests.values()) {
        reject(new Error(err?.message || 'Erro no assistente'));
      }
      pendingRequests.clear();
    };
  }
  return worker;
}

function callWorker(type, payload, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const id = ++msgCounter;
    const timer = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        reject(new Error('Tempo limite excedido. Tente novamente.'));
      }
    }, timeoutMs);

    pendingRequests.set(id, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });

    getWorker().postMessage({ id, type, payload });
  });
}

export async function initLocalLLM(onProgress) {
  if (onProgress) progressListeners.add(onProgress);
  if (workerReady) {
    onProgress?.({ status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'Assistente pronto!' });
    return true;
  }
  if (initPromise) return initPromise;

  initPromise = callWorker('init', {}, 10 * 60 * 1000)
    .then(() => {
      workerReady = true;
      return true;
    })
    .catch((err) => {
      initPromise = null;
      throw err;
    });

  return initPromise;
}

async function ensureWorkerReady() {
  if (workerReady) return true;
  try {
    await initLocalLLM();
    return workerReady;
  } catch {
    return false;
  }
}

function normalizeCategory(rawCat, type, contextText = '') {
  const allowed = (type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => c.id);
  const cleaned = String(rawCat || '').trim().toLowerCase();
  const exact = allowed.find((c) => c.toLowerCase() === cleaned);
  if (exact && exact !== 'Outros') return exact;
  const partial = allowed.find((c) => cleaned.includes(c.toLowerCase()));
  if (partial && partial !== 'Outros') return partial;
  return guessCategory(contextText, type);
}

function normalizePayment(raw, fallbackText = '') {
  const s = String(raw || '').trim().toLowerCase();
  if (ALLOWED_PAYMENTS.includes(s)) return s;
  if (/pix/i.test(s)) return 'pix';
  if (/cr[eé]d|credit/i.test(s)) return 'credit';
  if (/d[eé]b|debit/i.test(s)) return 'debit';
  if (/dinh|cash/i.test(s)) return 'cash';
  if (/boleto/i.test(s)) return 'boleto';
  if (/transf|ted|doc/i.test(s)) return 'transfer';
  return guessPaymentMethod(fallbackText);
}

function safeExtractJSON(text) {
  if (!text) return null;
  const arrayMatch = text.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      return JSON.parse(arrayMatch[0]);
    } catch {}
  }
  const objMatch = text.match(/\{[\s\S]*\}/);
  if (objMatch) {
    try {
      return JSON.parse(objMatch[0]);
    } catch {}
  }
  return null;
}

function toTitleCase(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/(^|\s)(\p{L})/gu, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
}

const PT_MONTHS = {
  janeiro: 0, jan: 0,
  fevereiro: 1, fev: 1,
  março: 2, marco: 2, mar: 2,
  abril: 3, abr: 3,
  maio: 4, mai: 4,
  junho: 5, jun: 5,
  julho: 6, jul: 6,
  agosto: 7, ago: 7,
  setembro: 8, set: 8,
  outubro: 9, out: 9,
  novembro: 10, nov: 10,
  dezembro: 11, dez: 11,
};

function fmtDateYMD(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Extracts past, current, or future dates from a Brazilian Portuguese spoken phrase.
 * Returns { date: 'YYYY-MM-DD' | null, cleanedClause: string } with the date phrase stripped
 * so date numbers (like "dia 15" or "daqui a 5 dias") are never confused with monetary amounts.
 */
function extractPortugueseDate(rawClause, refDate = new Date()) {
  let clause = String(rawClause || '');
  const lower = clause.toLowerCase();
  const isFutureIntent = /\b(vou|vai|irei|vamos|receberei|pagarei|vence|vencimento|previst[oa]|cair[aá]|agendad[oa]|pr[oó]xim[oa]|daqui|depois\s+de\s+amanh[aã]|amanh[aã])\b/i.test(lower);

  const setResult = (d, matchText) => ({
    date: fmtDateYMD(d),
    cleanedClause: matchText ? clause.replace(matchText, ' ') : clause,
  });

  // 1. DD/MM/YYYY or DD/MM
  const mSlash = clause.match(/\b(?:(?:no\s+)?dia\s+)?(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])(?:\/(20\d{2}|\d{2}))?\b/i);
  if (mSlash) {
    const day = Number(mSlash[1]);
    const month = Number(mSlash[2]) - 1;
    let year = mSlash[3]
      ? (mSlash[3].length === 2 ? 2000 + Number(mSlash[3]) : Number(mSlash[3]))
      : refDate.getFullYear();
    const candidate = new Date(year, month, day);
    if (!mSlash[3] && isFutureIntent && candidate < new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate())) {
      candidate.setFullYear(year + 1);
    }
    return setResult(candidate, mSlash[0]);
  }

  // 2. "15 de janeiro" / "dia 10 de fevereiro (de 2027)"
  const mNamed = clause.match(/\b(?:(?:no\s+)?dia\s+)?(0?[1-9]|[12]\d|3[01])\s+de\s+(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?:\s+de\s+(20\d{2}))?\b/i);
  if (mNamed) {
    const day = Number(mNamed[1]);
    const monthKey = mNamed[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const month = PT_MONTHS[monthKey] ?? PT_MONTHS[mNamed[2].toLowerCase()];
    if (month !== undefined) {
      let year = mNamed[3] ? Number(mNamed[3]) : refDate.getFullYear();
      const candidate = new Date(year, month, day);
      if (!mNamed[3] && isFutureIntent && candidate < new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate())) {
        candidate.setFullYear(year + 1);
      }
      return setResult(candidate, mNamed[0]);
    }
  }

  // 3. Relative: "daqui a X dias" / "em X dias"
  const mInDays = clause.match(/\b(?:daqui\s+a|dentro\s+de|em)\s+(\d{1,3})\s+dias?\b/i);
  if (mInDays) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + Number(mInDays[1]));
    return setResult(d, mInDays[0]);
  }

  // 4. Relative past: "há X dias" / "X dias atrás"
  const mDaysAgo = clause.match(/\b(?:h[aá]\s+(\d{1,3})\s+dias?|(\d{1,3})\s+dias?\s+atr[aá]s)\b/i);
  if (mDaysAgo) {
    const delta = Number(mDaysAgo[1] || mDaysAgo[2]);
    const d = new Date(refDate);
    d.setDate(d.getDate() - delta);
    return setResult(d, mDaysAgo[0]);
  }

  // 5. Keywords (use lookahead instead of \b so accented endings like "amanhã" always match!)
  const mDepoisAmanha = clause.match(/depois\s+de\s+amanh[aã](?=$|\s|[,;:.!?])/i);
  if (mDepoisAmanha) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + 2);
    return setResult(d, mDepoisAmanha[0]);
  }
  const mAmanha = clause.match(/amanh[aã](?=$|\s|[,;:.!?])/i);
  if (mAmanha) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + 1);
    return setResult(d, mAmanha[0]);
  }
  const mAnteontem = clause.match(/\banteontem\b/i);
  if (mAnteontem) {
    const d = new Date(refDate);
    d.setDate(d.getDate() - 2);
    return setResult(d, mAnteontem[0]);
  }
  const mOntem = clause.match(/\bontem\b/i);
  if (mOntem) {
    const d = new Date(refDate);
    d.setDate(d.getDate() - 1);
    return setResult(d, mOntem[0]);
  }
  const mHoje = clause.match(/\bhoje\b/i);
  if (mHoje) {
    return setResult(new Date(refDate), mHoje[0]);
  }
  const mProxSemana = clause.match(/\b(?:semana\s+que\s+vem|pr[oó]xima\s+semana)\b/i);
  if (mProxSemana) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + 7);
    return setResult(d, mProxSemana[0]);
  }
  const mProxMes = clause.match(/\b(?:m[eê]s\s+que\s+vem|pr[oó]ximo\s+m[eê]s)\b/i);
  if (mProxMes) {
    const d = new Date(refDate.getFullYear(), refDate.getMonth() + 1, refDate.getDate());
    return setResult(d, mProxMes[0]);
  }

  // 6. Bare day of month: "dia 5" / "no dia 15"
  const mDia = clause.match(/\b(?:no\s+)?dia\s+(0?[1-9]|[12]\d|3[01])\b/i);
  if (mDia) {
    const day = Number(mDia[1]);
    let targetMonth = refDate.getMonth();
    let targetYear = refDate.getFullYear();
    if (isFutureIntent && day < refDate.getDate()) {
      targetMonth += 1;
    }
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    const d = new Date(targetYear, targetMonth, Math.min(day, maxDay));
    return setResult(d, mDia[0]);
  }

  return { date: null, cleanedClause: clause };
}

function cleanClauseTitle(rawClause, moneyToken) {
  let s = String(rawClause || '')
    .replace(moneyToken || '', '')
    .replace(/\b(?:eu|acabei de|hoje|ontem|anteontem|amanh[aã]|agora|tamb[eé]m|e|mas|no|na|nos|nas|em|de|do|da|dos|das|um|uma|por|pra|para|com|paguei|pagar|vou\s+pagar|gastei|gastar|comprei|comprar|recebi|receber|vou\s+receber|vai\s+cair|ganhei|ganhar|entrou|deu|foi|custou|saiu|reais|real|d[oó]lares?|euros?|centavos?|r\$|us\$|brl|usd|eur|pix|d[eé]bito|cr[eé]dito|dinheiro|boleto|transfer[eê]ncia)\b/gi, ' ')
    .replace(/[$€£]+/g, ' ')
    .replace(/[,;:.!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!s || s.length < 2) return '';
  return toTitleCase(s.slice(0, 55));
}

/**
 * Splits a natural spoken Portuguese transcript into individual transaction clauses.
 * Example:
 * "acabei de gastar R$ 25 no mercado, R$ 35 na farmácia e R$ 100 no parque"
 * -> [
 *      { type: 'expense', title: 'Mercado', amount: 25, category: 'Mercado' },
 *      { type: 'expense', title: 'Farmácia', amount: 35, category: 'Saúde' },
 *      { type: 'expense', title: 'Parque', amount: 100, category: 'Lazer' },
 *    ]
 */
export function splitVoiceTranscriptToItems(transcript) {
  const today = getTodayStr();
  const nowTime = new Date().toTimeString().slice(0, 5);
  const globalPayment = guessPaymentMethod(transcript);

  // Normalize common spoken Portuguese & Android SpeechRecognition quirks
  const normalized = String(transcript || '')
    .replace(/\b(\d+)\s+reais?\s+e\s+(\d{1,2})\s*(?:centavos?)?\b/gi, '$1,$2')
    .replace(/\b(\d+)\s+mil\b/gi, (_, n) => String(Number(n) * 1000))
    .replace(/\b(\d+)\s+(?:reais?|real|d[oó]lares?|euros?)\b/gi, '$1')
    // Android SpeechRecognition often transcribes "R$" as "r " or "r$ " without commas
    .replace(/\br\s*\$?\s*(\d)/gi, 'R$ $1')
    .replace(/\s+/g, ' ')
    .trim();

  // Detect global date offset from whole sentence if mentioned
  const nowRef = new Date();
  const globalDateExtracted = extractPortugueseDate(normalized, nowRef);
  const defaultDate = globalDateExtracted.date || today;

  // First split by explicit punctuation / conjunctions, THEN split any clause containing
  // multiple monetary values (e.g. "R$ 45 no mercado R$ 25 na farmácia" with NO comma!)
  const roughClauses = normalized
    .split(/\s*(?:[,;\n]+|\be\s+(?=(?:R\$|US\$|\$|€)?\s*\d|(?:gastei|paguei|vou\s+pagar|comprei|recebi|vou\s+receber|ganhei|entrou|sa[ií]u|custou)\b))\s*/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);

  const moneyGlobalRegex = /(?:US\$|R\$|[€$])\s*\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|(?:US\$|R\$|[€$])\s*\d+(?:[.,]\d{1,2})?|\b\d{1,3}(?:[.,]\d{3})*[.,]\d{2}\b|\b\d+\b/gi;
  const rawClauses = [];

  for (const rc of roughClauses) {
    // Strip date numbers ONLY for counting/splitting monetary tokens (so "dia 15" isn't split as R$ 15!)
    const { cleanedClause: rcNoDate } = extractPortugueseDate(rc, nowRef);
    const matches = [...rcNoDate.matchAll(moneyGlobalRegex)];
    if (matches.length <= 1) {
      rawClauses.push(rc);
      continue;
    }

    // Slice the clause right before each subsequent currency/number token
    for (let i = 0; i < matches.length; i++) {
      const start = i === 0 ? 0 : matches[i].index;
      const end = i + 1 < matches.length ? matches[i + 1].index : rcNoDate.length;
      const slice = rcNoDate.slice(start, end).trim();
      if (slice) rawClauses.push(slice);
    }
  }

  const moneyRegex = /(?:US\$|R\$|[€$])?\s*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|\d+(?:[.,]\d{1,2})?)/i;

  const incomeVerbRegex = /\b(?:recebi|receber|vou\s+receber|vai\s+cair|ganhei|entrou|entrada|sal[aá]rio|lucro|pr[oó]-?labore|reembolso|estorno|rendimento|vendi|venda|depositaram|dep[oó]sito|comiss[aã]o|empr[eé]stimo)\b/i;
  const expenseVerbRegex = /\b(?:gastei|gastar|paguei|pagar|vou\s+pagar|comprei|comprar|saiu|custou|despesa|gasto|conta|fatura|boleto|perdi|transferi|mandei|pix enviado)\b/i;

  let currentType = incomeVerbRegex.test(rawClauses[0] || '') && !expenseVerbRegex.test(rawClauses[0] || '')
    ? 'income'
    : 'expense';

  const items = [];
  for (const clause of rawClauses) {
    const hasIncomeVerb = incomeVerbRegex.test(clause);
    const hasExpenseVerb = expenseVerbRegex.test(clause);
    if (hasIncomeVerb && !hasExpenseVerb) currentType = 'income';
    else if (hasExpenseVerb && !hasIncomeVerb) currentType = 'expense';

    // Extract past/future date BEFORE matching monetary amount so "dia 15" / "em 5 dias" never overrides R$!
    const { date: clauseDateFound, cleanedClause } = extractPortugueseDate(clause, nowRef);
    const clauseDate = clauseDateFound || defaultDate;

    const match = cleanedClause.match(moneyRegex);
    if (!match) continue;

    const amount = parseBRNumber(match[1]);
    if (!amount || amount <= 0) continue;

    const title = cleanClauseTitle(cleanedClause, match[0]) || (currentType === 'income' ? 'Rendimento' : 'Despesa');
    const category = guessCategory(cleanedClause, currentType);
    const payment = guessPaymentMethod(cleanedClause);

    items.push({
      type: currentType,
      title,
      amount: Number(amount.toFixed(2)),
      category,
      date: clauseDate,
      time: nowTime,
      payment_method: payment !== 'other' ? payment : globalPayment,
      source: 'voice_ai',
      notes: 'Registrado por áudio',
    });
  }

  return items;
}

function isMobileBrowser() {
  return (
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
  );
}

/**
 * Analyzes a spoken Portuguese audio transcript and returns an ARRAY of transactions
 * (supports 1 or many mixed expenses & incomes in the same recording).
 *
 * Crash-safe architecture:
 * - Parses ALL clauses, values, dates, payment methods and categories instantaneously (<5ms, 0 MB RAM).
 * - On mobile browsers, avoids spinning up the heavy WASM LLM heap when structured items were
 *   already parsed cleanly — preventing Android Chrome "Ah, não!" OOM renderer crashes!
 * - On desktop (when the worker is already loaded), optionally refines categories via LLM.
 */
export async function analyzeVoiceTranscript(transcript) {
  const cleaned = String(transcript || '').trim();
  if (!cleaned) {
    throw new Error('Grave ou digite uma descrição antes de analisar.');
  }

  const baseItems = splitVoiceTranscriptToItems(cleaned);
  const currencyMeta = getCurrencyMeta(getActiveCurrency());
  const expenseCats = EXPENSE_CATEGORIES.map((c) => c.id).join(', ');
  const incomeCats = INCOME_CATEGORIES.map((c) => c.id).join(', ');
  const today = getTodayStr();
  const nowTime = new Date().toTimeString().slice(0, 5);

  // Instant, zero-RAM, crash-free path on mobile OR whenever all items were cleanly extracted
  const hasCompleteItems =
    baseItems.length > 0 && baseItems.every((it) => it.amount > 0 && it.title);

  if (hasCompleteItems && (isMobileBrowser() || !workerReady)) {
    return baseItems;
  }

  // Only invoke the WASM LLM worker on desktop when already ready (or if parser found nothing)
  const shouldUseWorker = !isMobileBrowser() && workerReady;
  if (!shouldUseWorker) {
    return baseItems.length > 0
      ? baseItems
      : [
          {
            type: 'expense',
            title: cleaned.slice(0, 55),
            amount: 0,
            category: guessCategory(cleaned, 'expense'),
            date: today,
            time: nowTime,
            payment_method: guessPaymentMethod(cleaned),
            source: 'voice_ai',
            notes: 'Registrado por áudio',
          },
        ];
  }

  // Use the local LLM inside the Web Worker to extract/refine ALL items cleanly
  try {
    const promptInput = baseItems.length > 0
      ? `Frase original: "${cleaned}"\nItens pré-separados: ${JSON.stringify(
          baseItems.map((it, i) => ({ i, type: it.type, title: it.title, amount: it.amount }))
        )}`
      : `Frase original: "${cleaned}"`;

    const reply = await callWorker(
      'generate',
      {
        messages: [
          {
            role: 'system',
            content: `Extraia TODOS os gastos e/ou entradas da frase em português brasileiro. Responda SOMENTE um array JSON:
[{"type":"expense"|"income","title":"nome curto","amount":numero_decimal,"category":"categoria exata","payment_method":"pix|credit|debit|cash|transfer|boleto|other"}].
Exemplos de categoria: farmácia->Saúde, mercado->Mercado, parque/cinema/viagem->Lazer, uber/gasolina->Transporte, restaurante/ifood->Alimentação, salário->Salário.
Moeda: ${currencyMeta.code}.
Categorias expense: ${expenseCats}.
Categorias income: ${incomeCats}.
Responda SOMENTE o array JSON.`,
          },
          {
            role: 'user',
            content: promptInput,
          },
        ],
        maxNewTokens: Math.min(220, Math.max(90, baseItems.length * 48 + 32)),
        doSample: false,
        temperature: 0.0,
      },
      25000
    );

    const parsed = safeExtractJSON(reply);
    const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];

    if (arr.length > 0) {
      const merged = arr
        .map((obj, idx) => {
          if (!obj || typeof obj !== 'object') return null;
          const fb = baseItems[idx] || baseItems[0];
          const type = obj.type === 'income' ? 'income' : obj.type === 'expense' ? 'expense' : (fb?.type || 'expense');
          const rawAmount = parseBRNumber(obj.amount);
          const amount = rawAmount > 0 ? rawAmount : (fb?.amount || 0);
          if (!amount || amount <= 0) return null;

          const rawTitle = String(obj.title || '').trim().slice(0, 60) || fb?.title || (type === 'income' ? 'Rendimento' : 'Despesa');
          const title = toTitleCase(rawTitle);
          const category = normalizeCategory(obj.category, type, `${title} ${fb?.title || ''}`);
          const payment_method = normalizePayment(obj.payment_method, cleaned);

          return {
            type,
            title,
            amount: Number(amount.toFixed(2)),
            category,
            date: fb?.date || today,
            time: fb?.time || nowTime,
            payment_method,
            source: 'voice_ai',
            notes: 'Registrado por áudio',
          };
        })
        .filter(Boolean);

      // Keep any extra clause the LLM might have dropped compared to deterministic split
      if (merged.length >= baseItems.length && merged.length > 0) {
        return merged;
      }
      if (merged.length > 0 && baseItems.length > merged.length) {
        return baseItems.map((fb, idx) => merged[idx] || fb);
      }
    }
  } catch (err) {
    console.warn('[AI Voice] Fallback:', err);
  }

  return baseItems.length > 0
    ? baseItems
    : [
        {
          type: 'expense',
          title: cleaned.slice(0, 55),
          amount: 0,
          category: guessCategory(cleaned, 'expense'),
          date: today,
          time: nowTime,
          payment_method: guessPaymentMethod(cleaned),
          source: 'voice_ai',
          notes: 'Registrado por áudio',
        },
      ];
}

/**
 * Generates a concise, actionable Portuguese financial summary for a given period.
 */
export async function generateFinancialSummary(stats, periodLabel) {
  const {
    start,
    end,
    days,
    totalIncome,
    totalExpense,
    balance,
    dailyAverageExpense,
    savingsRate,
    transactionCount,
    topCategories = [],
    biggestExpense,
  } = stats;

  const topList = topCategories
    .slice(0, 5)
    .map((c) => `- ${c.category}: ${formatBRL(c.total)} (${c.percent}%)`)
    .join('\n');

  const structuredHeader = [
    `### Resumo Financeiro — ${periodLabel}`,
    `**Período:** ${formatShortDate(start)} até ${formatShortDate(end)} (${days} dias · ${transactionCount} lançamentos)`,
    '',
    `- **Entradas:** ${formatBRL(totalIncome)}`,
    `- **Saídas:** ${formatBRL(totalExpense)}`,
    `- **Saldo líquido:** ${formatBRL(balance)} ${balance >= 0 ? '✅' : '⚠️'}`,
    `- **Média diária de gastos:** ${formatBRL(dailyAverageExpense)}`,
    totalIncome > 0 ? `- **Taxa de economia:** ${savingsRate}%` : null,
    biggestExpense
      ? `- **Maior gasto:** ${biggestExpense.title} (${formatBRL(biggestExpense.amount)} em ${formatShortDate(biggestExpense.date)})`
      : null,
    '',
    topCategories.length > 0 ? `### Principais Categorias de Gasto\n${topList}` : '',
  ]
    .filter((line) => line !== null)
    .join('\n');

  if (transactionCount === 0) {
    return `${structuredHeader}\n\nAinda não há lançamentos registrados neste período. Grave um áudio ou adicione manualmente para receber uma análise completa.`;
  }

  let aiCommentary = '';
  // Skip spinning up heavy WASM worker on mobile to prevent Android Chrome OOM crashes
  const ready = !isMobileBrowser() && (await ensureWorkerReady());
  if (ready) {
    const currencyMeta = getCurrencyMeta(getActiveCurrency());
    try {
      aiCommentary = await callWorker(
        'generate',
        {
          messages: [
            {
              role: 'system',
              content:
                `Consultor financeiro pessoal. A moeda da conta do usuário é ${currencyMeta.label} (${currencyMeta.code}). Responda em português em 2 parágrafos curtos com 2 dicas práticas, sem repetir tabelas.`,
            },
            {
              role: 'user',
              content: `Período: ${periodLabel} (${days} dias). Moeda: ${currencyMeta.code}. Entradas: ${formatBRL(totalIncome)}. Saídas: ${formatBRL(totalExpense)}. Saldo: ${formatBRL(balance)}. Economia: ${savingsRate}%. Média diária: ${formatBRL(dailyAverageExpense)}. Top categorias: ${topCategories.slice(0, 3).map((c) => `${c.category} ${c.percent}%`).join(', ') || 'nenhuma'}.`,
            },
          ],
          maxNewTokens: 80,
          doSample: false,
          temperature: 0.0,
        },
        20000
      );
    } catch (err) {
      console.warn('[AI Summary] Fallback analítico rápido:', err);
    }
  }

  if (!aiCommentary) {
    const mainCat = topCategories[0];
    if (balance < 0) {
      aiCommentary = `Atenção: neste período suas saídas superaram as entradas em ${formatBRL(Math.abs(balance))}. ${mainCat ? `A categoria **${mainCat.category}** representou ${mainCat.percent}% dos seus gastos.` : ''} Recomenda-se revisar despesas não essenciais e definir um teto diário menor que ${formatBRL(dailyAverageExpense * 0.85)} para recuperar o fôlego.`;
    } else if (totalIncome > 0 && savingsRate >= 20) {
      aiCommentary = `Excelente desempenho! Você preservou **${savingsRate}%** das suas receitas neste período. ${mainCat ? `Sua maior fatia foi **${mainCat.category}** (${mainCat.percent}%).` : ''} Considere direcionar parte do saldo de ${formatBRL(balance)} para sua reserva de emergência ou metas de longo prazo.`;
    } else {
      aiCommentary = `Seu saldo fechou positivo em **${formatBRL(balance)}**, mantendo o controle no período. ${mainCat ? `O principal foco de atenção é **${mainCat.category}** (${mainCat.percent}% do total).` : ''} Pequenas reduções nessa categoria podem elevar sua economia mensal de forma consistente.`;
    }
  }

  return `${structuredHeader}\n\n### Diagnóstico e Recomendações\n${aiCommentary}`;
}
