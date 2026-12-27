/**
 * Client-side Local Vision-Language Model (VLM) Engine:
 * Runs `HuggingFaceTB/SmolVLM-256M-Instruct` directly in a dedicated Web Worker (`aiWorker.js`).
 * - Reads receipt/invoice/comprovante PIXELS directly (NO Tesseract OCR!)
 * - Also enriches PDF bank statements (native text via pdfjs-dist) and generates financial summaries.
 * - Zero images or financial text sent to external servers.
 */
import {
  parseBRNumber,
  parseReceiptOrStatementDeterministic,
  reconcileReceiptAmount,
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

export const MODEL_ID = 'HuggingFaceTB/SmolVLM-256M-Instruct';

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
        else reject(new Error(error || 'Erro na IA de visão local'));
      }
    };
    worker.onerror = (err) => {
      for (const { reject } of pendingRequests.values()) {
        reject(new Error(err?.message || 'Worker de IA encontrou um erro'));
      }
      pendingRequests.clear();
    };
  }
  return worker;
}

function callWorker(type, payload, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const id = ++msgCounter;
    const timer = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        reject(new Error('Tempo limite do modelo de visão excedido'));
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
    onProgress?.({ status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'IA de Visão pronta no dispositivo' });
    return true;
  }
  if (initPromise) return initPromise;

  initPromise = callWorker('init', {}, 15 * 60 * 1000)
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

function normalizeCategory(rawCat, type) {
  const allowed = (type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => c.id);
  const cleaned = String(rawCat || '').trim().toLowerCase();
  const exact = allowed.find((c) => c.toLowerCase() === cleaned);
  if (exact) return exact;
  const partial = allowed.find((c) => cleaned.includes(c.toLowerCase()));
  return partial || 'Outros';
}

function normalizePayment(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (ALLOWED_PAYMENTS.includes(s)) return s;
  if (/pix/i.test(s)) return 'pix';
  if (/cr[eé]d|credit/i.test(s)) return 'credit';
  if (/d[eé]b|debit/i.test(s)) return 'debit';
  if (/dinh|cash/i.test(s)) return 'cash';
  if (/boleto/i.test(s)) return 'boleto';
  if (/transf|ted|doc/i.test(s)) return 'transfer';
  return 'other';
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

/**
 * Analyzes a receipt / invoice / bank statement image DIRECTLY with the local VLM
 * (`SmolVLM-256M-Instruct`) reading pixels — ZERO Tesseract OCR!
 */
export async function analyzeReceiptImage(imageFile, onStage) {
  if (!workerReady) {
    throw new Error('Aguarde o modelo de visão local finalizar o download.');
  }

  onStage?.('IA de Visão analisando a foto...');
  const currencyMeta = getCurrencyMeta(getActiveCurrency());
  const expenseCats = EXPENSE_CATEGORIES.map((c) => c.id).join(', ');
  const incomeCats = INCOME_CATEGORIES.map((c) => c.id).join(', ');

  const systemPrompt = `Read this receipt, invoice, payment slip, or bank statement image carefully.
Return ONLY a valid JSON array with each transaction found (1 object for a receipt, multiple objects for a bank statement).
Format:
[{"type":"expense","title":"store name","amount":76.00,"category":"Mercado","date":"YYYY-MM-DD","time":"HH:MM","payment_method":"debit"}]
Rules:
- Currency: ${currencyMeta.code} (${currencyMeta.symbol}).
- "amount" MUST be the FINAL TOTAL PAID (e.g. VALOR TOTAL / TOTAL A PAGAR / Cartao / Valor Pago), NOT an individual item price or quantity. Use decimal dot (e.g. 39.65, 124.28, 76.00).
- "type": "expense" or "income".
- "category" (exact Portuguese match): ${expenseCats} (or for income: ${incomeCats}).
- "payment_method": pix, credit, debit, cash, transfer, boleto, or other.
- If date is missing, use ${getTodayStr()}.
Output ONLY the JSON array.`;

  const rawReply = await callWorker(
    'vision_generate',
    {
      imageBlob: imageFile,
      systemPrompt,
      userPrompt: 'Extract the final total paid, store name, category, date, time, and payment method as JSON.',
      maxNewTokens: 220,
    },
    120000
  );

  const parsed = safeExtractJSON(rawReply);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];

  const items = arr
    .map((obj) => {
      if (!obj || typeof obj !== 'object') return null;
      const type = obj.type === 'income' ? 'income' : 'expense';
      const category = normalizeCategory(obj.category, type);
      const rawAmount = parseBRNumber(obj.amount);
      const amount = reconcileReceiptAmount(rawAmount, 0, rawReply);
      const title = String(obj.title || '').trim().slice(0, 65) || `Compra em ${category}`;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(obj.date || ''))
        ? String(obj.date)
        : getTodayStr();
      const time = /^\d{2}:\d{2}/.test(String(obj.time || ''))
        ? String(obj.time).slice(0, 5)
        : '';
      const payment_method = normalizePayment(obj.payment_method);

      if (!amount || amount <= 0) return null;

      return {
        type,
        title,
        amount: Number(amount.toFixed(2)),
        category,
        date,
        time,
        payment_method,
        source: arr.length > 1 ? 'statement_ai' : 'receipt_ai',
        notes: 'Lido diretamente pela IA de Visão local (SmolVLM)',
      };
    })
    .filter(Boolean);

  if (!items.length) {
    throw new Error(
      `A IA de Visão não conseguiu estruturar um valor válido desta foto. Tente aproximar mais o texto ou confira a iluminação.`
    );
  }

  return { ocrText: rawReply, items };
}

/**
 * Classifies & cleans a batch of bank statement lines using the local VLM in text mode.
 */
async function enrichBatchWithLLM(items, onStage) {
  if (!workerReady || !items.length) return items;

  const expenseCats = EXPENSE_CATEGORIES.map((c) => c.id).join(', ');
  const incomeCats = INCOME_CATEGORIES.map((c) => c.id).join(', ');
  const currencyMeta = getCurrencyMeta(getActiveCurrency());
  const BATCH_SIZE = 10;
  const enriched = [...items];

  for (let start = 0; start < enriched.length; start += BATCH_SIZE) {
    const end = Math.min(start + BATCH_SIZE, enriched.length);
    onStage?.(`Analisando lançamentos com IA (${end}/${enriched.length})...`);

    const batchPayload = enriched.slice(start, end).map((item, idx) => ({
      i: idx,
      t: item.type,
      d: item.title,
      v: item.amount,
    }));

    try {
      const reply = await callWorker(
        'generate',
        {
          messages: [
            {
              role: 'user',
              content: `Classify each bank transaction (currency ${currencyMeta.code}) and reply ONLY with a JSON array matching index "i":
[{"i":0,"type":"expense"|"income","title":"clean name","category":"exact category","payment_method":"pix|credit|debit|cash|transfer|boleto|other"}].
Expense categories: ${expenseCats}.
Income categories: ${incomeCats}.
Data: ${JSON.stringify(batchPayload)}`,
            },
          ],
          maxNewTokens: 220,
        },
        45000
      );

      const parsed = safeExtractJSON(reply);
      if (Array.isArray(parsed)) {
        for (const res of parsed) {
          const localIdx = Number(res?.i);
          if (!Number.isInteger(localIdx) || localIdx < 0 || start + localIdx >= end) continue;
          const target = enriched[start + localIdx];
          const nextType = res.type === 'income' ? 'income' : res.type === 'expense' ? 'expense' : target.type;
          target.type = nextType;
          if (res.title && String(res.title).trim().length >= 2) {
            target.title = String(res.title).trim().slice(0, 65);
          }
          if (res.category) {
            target.category = normalizeCategory(res.category, nextType);
          }
          if (res.payment_method) {
            target.payment_method = normalizePayment(res.payment_method);
          }
          target.notes = 'Analisado pela IA local';
        }
      }
    } catch (err) {
      console.warn(`[AI Batch ${start}-${end}] Fallback:`, err);
    }
  }

  return enriched;
}

/**
 * Full PDF bank statement & invoice analyzer (native text via pdfjs-dist + LLM batch classification).
 */
export async function analyzeStatementPDF(pdfFile, onStage) {
  const { extractTextFromPDF } = await import('./pdfExtractor.js');
  const { text, pageCount } = await extractTextFromPDF(pdfFile, onStage);

  if (!text || text.length < 10) {
    throw new Error(
      'Este PDF parece ser apenas uma imagem escaneada (sem texto selecionável). Envie um print da tela ou o PDF original gerado pelo banco.'
    );
  }

  onStage?.(`Estruturando ${pageCount} ${pageCount === 1 ? 'página' : 'páginas'}...`);
  const rawItems = parseReceiptOrStatementDeterministic(text, {
    forceStatement: true,
    maxItems: 500,
    sourceOverride: 'statement_ai',
  });

  if (!rawItems.length) {
    throw new Error('Não encontramos transações com valores monetários neste PDF.');
  }

  const enrichedItems = workerReady
    ? await enrichBatchWithLLM(rawItems, onStage)
    : rawItems;

  return { ocrText: text, items: enrichedItems, pageCount };
}

/**
 * Generates a complete Portuguese financial summary inside the Web Worker.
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
    return `${structuredHeader}\n\nAinda não há lançamentos registrados neste período. Suba uma foto de nota fiscal, comprovante, extrato ou PDF (ou adicione manualmente) para receber uma análise detalhada da IA.`;
  }

  let aiCommentary = '';
  if (workerReady) {
    const currencyMeta = getCurrencyMeta(getActiveCurrency());
    try {
      aiCommentary = await callWorker(
        'generate',
        {
          messages: [
            {
              role: 'user',
              content: `Aja como consultor financeiro pessoal. Moeda: ${currencyMeta.label} (${currencyMeta.code}). Escreva em português do Brasil em 2 parágrafos curtos com 2 dicas práticas (sem repetir tabelas) para: Período ${periodLabel} (${days} dias), Entradas ${formatBRL(totalIncome)}, Saídas ${formatBRL(totalExpense)}, Saldo ${formatBRL(balance)}, Economia ${savingsRate}%, Média diária ${formatBRL(dailyAverageExpense)}, Top categorias: ${topCategories.slice(0, 3).map((c) => `${c.category} ${c.percent}%`).join(', ') || 'nenhuma'}.`,
            },
          ],
          maxNewTokens: 130,
        },
        45000
      );
    } catch (err) {
      console.warn('[AI Summary] Fallback analítico:', err);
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

  return `${structuredHeader}\n\n### Diagnóstico e Recomendações da IA\n${aiCommentary}`;
}
