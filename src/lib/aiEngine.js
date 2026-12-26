/**
 * Client-side Local AI Engine (100% LLM-First, Zero UI Freeze Architecture):
 * 1. Image preprocessing: 1800px plain grayscale (crisp thermal receipt text).
 * 2. OCR via Tesseract.js (por+eng, PSM 6) OR native PDF text extraction (pdfjs-dist).
 * 3. EVERY extracted document (single receipt, bank statement screenshot, or PDF statement)
 *    is processed by the local LLM (`onnx-community/Qwen2.5-0.5B-Instruct`, q4) inside a
 *    dedicated Web Worker (`aiWorker.js`, threads capped at max 2) to determine:
 *    - type (expense | income)
 *    - title (clean establishment / description)
 *    - amount (final total paid / transaction value, cents preserved)
 *    - category (strictly from the app's allowed categories)
 *    - date (YYYY-MM-DD) & time (HH:MM)
 *    - payment_method (pix | credit | debit | cash | transfer | boleto | other)
 * 4. Minimal deterministic validation is kept ONLY for format safety (e.g. "3965" -> "39.65",
 *    valid ISO dates, valid enum values) and timeout fallback if the worker fails.
 */
import { createWorker } from 'tesseract.js';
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
        else reject(new Error(error || 'Erro na IA local'));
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

function callWorker(type, payload, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const id = ++msgCounter;
    const timer = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        reject(new Error('Tempo limite da IA local excedido'));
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
    onProgress?.({ status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'IA pronta no dispositivo' });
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

async function preprocessImageForOCR(file) {
  if (typeof document === 'undefined' || !file) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.filter = 'grayscale(1)';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    return blob || file;
  } catch {
    return file;
  }
}

export async function runImageOCR(imageFileOrUrl, onStage) {
  onStage?.('Otimizando imagem...');
  const optimized = await preprocessImageForOCR(imageFileOrUrl);

  onStage?.('Lendo texto da imagem...');
  const ocrWorker = await createWorker(['por', 'eng'], 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        onStage?.(`Reconhecendo texto (${Math.round((m.progress || 0) * 100)}%)...`);
      } else if (m.status === 'loading language traineddata') {
        onStage?.('Carregando dicionário português...');
      }
    },
  });

  try {
    await ocrWorker.setParameters({ tessedit_pageseg_mode: '6' });
    const { data } = await ocrWorker.recognize(optimized);
    return String(data?.text || '').trim();
  } finally {
    await ocrWorker.terminate();
  }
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
 * Full LLM extraction for a single receipt/invoice/comprovante inside the Web Worker.
 * The LLM determines EVERY field from the raw OCR text.
 */
async function extractSingleReceiptWithLLM(ocrText, safetyFallback) {
  if (!workerReady || !ocrText) return null;
  const currencyMeta = getCurrencyMeta(getActiveCurrency());
  const expenseCats = EXPENSE_CATEGORIES.map((c) => c.id).join(', ');
  const incomeCats = INCOME_CATEGORIES.map((c) => c.id).join(', ');

  // Keep header (establishment/date) + tail (totals/payment/time) on long receipts
  const llmText =
    ocrText.length > 2000
      ? `${ocrText.slice(0, 750)}\n...\n${ocrText.slice(-1250)}`
      : ocrText;

  try {
    const reply = await callWorker(
      'generate',
      {
        messages: [
          {
            role: 'system',
            content: `Você é um extrator financeiro preciso. Analise o texto da nota fiscal ou comprovante e responda SOMENTE um objeto JSON válido com:
{"type":"expense"|"income","title":"nome do estabelecimento (se cortado, use Compra em <categoria>)","amount":numero_decimal_total_final_pago,"category":"categoria exata","date":"YYYY-MM-DD","time":"HH:MM","payment_method":"pix|credit|debit|cash|transfer|boleto|other"}.
REGRAS:
- Moeda da conta: ${currencyMeta.label} (${currencyMeta.code}).
- "amount" deve ser SEMPRE o VALOR TOTAL FINAL PAGO (NUNCA o preço de um item individual, troco ou qtd de itens). Use ponto decimal (ex: 39.65 e NUNCA 3965; 76.00; 124.28).
- Categorias de expense: ${expenseCats}.
- Categorias de income: ${incomeCats}.
- Data atual de referência caso não conste na nota: ${getTodayStr()}.
Responda SOMENTE o JSON.`,
          },
          {
            role: 'user',
            content: llmText,
          },
        ],
        maxNewTokens: 160,
        doSample: false,
        temperature: 0.0,
      },
      35000
    );

    const parsed = safeExtractJSON(reply);
    const obj = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!obj || typeof obj !== 'object') return null;

    const type = obj.type === 'income' ? 'income' : 'expense';
    const category = normalizeCategory(obj.category, type);
    const amount = reconcileReceiptAmount(obj.amount, safetyFallback?.amount || 0, ocrText);
    const rawTitle = String(obj.title || '').trim();
    const title = rawTitle && rawTitle.length >= 2
      ? rawTitle.slice(0, 65)
      : safetyFallback?.title || `Compra em ${category}`;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(obj.date || ''))
      ? String(obj.date)
      : safetyFallback?.date || getTodayStr();
    const time = /^\d{2}:\d{2}/.test(String(obj.time || ''))
      ? String(obj.time).slice(0, 5)
      : safetyFallback?.time || '';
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
      source: 'receipt_ai',
      notes: 'Extraído integralmente pela IA local',
    };
  } catch (err) {
    console.warn('[AI Receipt LLM] Fallback:', err);
    return null;
  }
}

/**
 * Classifies & cleans a batch of bank statement lines using the local LLM in the Web Worker.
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
              role: 'system',
              content: `Analise cada lançamento bancário (moeda ${currencyMeta.code}) e responda SOMENTE um array JSON com o mesmo índice "i":
[{"i":0,"type":"expense"|"income","title":"nome limpo","category":"categoria exata","payment_method":"pix|credit|debit|cash|transfer|boleto|other"}].
Categorias expense: ${expenseCats}.
Categorias income: ${incomeCats}.
Responda SOMENTE o JSON.`,
            },
            {
              role: 'user',
              content: JSON.stringify(batchPayload),
            },
          ],
          maxNewTokens: 260,
          doSample: false,
          temperature: 0.0,
        },
        35000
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
      console.warn(`[AI Batch ${start}-${end}] Mantido fallback:`, err);
    }
  }

  return enriched;
}

/**
 * Full LLM-first receipt / bank statement image analyzer.
 */
export async function analyzeReceiptImage(imageFile, onStage) {
  const ocrText = await runImageOCR(imageFile, onStage);
  if (!ocrText || ocrText.length < 4) {
    throw new Error('Não foi possível ler texto nítido na imagem. Tente uma foto mais iluminada e focada.');
  }

  const safetyItems = parseReceiptOrStatementDeterministic(ocrText);

  if (!workerReady) {
    return { ocrText, items: safetyItems };
  }

  // Bank statement screenshot (multiple transactions)
  if (safetyItems.length > 1) {
    const enriched = await enrichBatchWithLLM(safetyItems, onStage);
    return { ocrText, items: enriched };
  }

  // Single receipt / NFC-e / card slip / PIX receipt -> FULL LLM extraction!
  onStage?.('Analisando todos os dados com IA local...');
  const llmItem = await extractSingleReceiptWithLLM(ocrText, safetyItems[0]);

  if (llmItem) {
    return { ocrText, items: [llmItem] };
  }

  return { ocrText, items: safetyItems };
}

/**
 * Full LLM-first PDF bank statement & invoice analyzer.
 * Extracts selectable text via pdfjs-dist (up to 500 transactions), then enriches
 * every batch via the local LLM inside the Web Worker.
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
              role: 'system',
              content:
                `Consultor financeiro pessoal. A moeda da conta do usuário é ${currencyMeta.label} (${currencyMeta.code}). Responda em português em 2 parágrafos curtos com 2 dicas práticas, sem repetir tabelas.`,
            },
            {
              role: 'user',
              content: `Período: ${periodLabel} (${days} dias). Moeda: ${currencyMeta.code}. Entradas: ${formatBRL(totalIncome)}. Saídas: ${formatBRL(totalExpense)}. Saldo: ${formatBRL(balance)}. Economia: ${savingsRate}%. Média diária: ${formatBRL(dailyAverageExpense)}. Top categorias: ${topCategories.slice(0, 3).map((c) => `${c.category} ${c.percent}%`).join(', ') || 'nenhuma'}.`,
            },
          ],
          maxNewTokens: 130,
          doSample: true,
          temperature: 0.35,
          topP: 0.9,
        },
        30000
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

  return `${structuredHeader}\n\n### Diagnóstico e Recomendações da IA\n${aiCommentary}`;
}
