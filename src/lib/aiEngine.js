/**
 * Client-side Local AI Engine (Zero UI Freeze Architecture):
 * 1. Image preprocessing: downscales high-MP camera photos to max 1280px + grayscale
 *    before OCR (4-5x faster, drastically lower RAM, better thermal receipt accuracy).
 * 2. OCR via Tesseract.js (runs in its own WebWorker WASM, por+eng).
 * 3. Fast deterministic Brazilian parser runs FIRST for instant receipt/statement extraction.
 * 4. Local LLM (onnx-community/Qwen2.5-0.5B-Instruct, q4) runs exclusively inside a
 *    dedicated Web Worker (`aiWorker.js`) with WASM threads capped at max 2 so the browser
 *    and OS NEVER freeze on desktops or budget mobile phones!
 */
import { createWorker } from 'tesseract.js';
import {
  parseReceiptOrStatementDeterministic,
  reconcileReceiptAmount,
} from './receiptParser.js';
import { formatBRL, formatShortDate, getActiveCurrency, getCurrencyMeta, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './format.js';

export const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

let worker = null;
let workerReady = false;
let initPromise = null;
let msgCounter = 0;
const pendingRequests = new Map();
let progressListeners = new Set();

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

/**
 * Loads the local LLM inside a dedicated Web Worker (off main thread).
 */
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

/**
 * Downscales large phone camera photos (12MP+) to max 1280px and boosts contrast
 * for faster, lighter, and more accurate OCR on thermal receipts.
 */
async function preprocessImageForOCR(file) {
  if (typeof document === 'undefined' || !file) return file;
  try {
    const bitmap = await createImageBitmap(file);
    // Keep 1800px max dimension so small thermal receipt fonts remain crisp for Tesseract
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    // Plain grayscale preserves subtle thermal ink better than aggressive contrast clipping
    ctx.filter = 'grayscale(1)';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    return blob || file;
  } catch {
    return file;
  }
}

/**
 * Extracts text from a receipt or bank statement image using Tesseract.js OCR (por+eng).
 */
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
    // PSM 6 (single uniform block) avoids scrambling receipt columns & background clutter
    await ocrWorker.setParameters({ tessedit_pageseg_mode: '6' });
    const { data } = await ocrWorker.recognize(optimized);
    return String(data?.text || '').trim();
  } finally {
    await ocrWorker.terminate();
  }
}

/**
 * Classifies a transaction category using the local LLM inside the Web Worker
 * (runs with maxNewTokens: 12 for ~1s non-blocking response).
 */
async function classifyCategoryWithLLM(textSample, type = 'expense') {
  if (!workerReady || !textSample) return null;
  const allowed = (type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => c.id);
  try {
    const reply = await callWorker(
      'generate',
      {
        messages: [
          {
            role: 'system',
            content: `Classifique a nota/comprovante em APENAS UMA destas categorias: ${allowed.join(', ')}. Responda SOMENTE o nome exato da categoria, sem ponto e sem explicação.`,
          },
          {
            role: 'user',
            content: textSample.slice(0, 800),
          },
        ],
        maxNewTokens: 12,
        doSample: false,
        temperature: 0.0,
      },
      15000
    );

    const cleaned = String(reply || '').trim().toLowerCase();
    const match = allowed.find((cat) => cleaned.includes(cat.toLowerCase()));
    return match || null;
  } catch (err) {
    console.warn('[AI Category] Fallback:', err);
    return null;
  }
}

/**
 * Extracts the receipt TOTAL amount using the local LLM inside the Web Worker
 * (runs with maxNewTokens: 16 for a fast, non-blocking answer).
 */
async function extractTotalWithLLM(ocrText, fallbackAmount) {
  if (!workerReady || !ocrText) return null;
  const currencyMeta = getCurrencyMeta(getActiveCurrency());
  // Focus on the bottom section of the receipt where totals & payment live
  const tail = ocrText.length > 1400 ? ocrText.slice(-1400) : ocrText;

  try {
    const reply = await callWorker(
      'generate',
      {
        messages: [
          {
            role: 'system',
            content: `Extraia APENAS o VALOR TOTAL FINAL PAGO desta nota fiscal/comprovante (NUNCA o preço de um item individual, troco ou quantidade de itens). Moeda: ${currencyMeta.code}. Responda SOMENTE o número decimal com ponto (ex: 76.00 ou 124.28 ou 39.65). Sem texto extra.`,
          },
          {
            role: 'user',
            content: tail,
          },
        ],
        maxNewTokens: 16,
        doSample: false,
        temperature: 0.0,
      },
      15000
    );

    const match = String(reply || '').match(/(\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|\d+[.,]\d{2}|\d{3,6})/);
    if (!match) return null;
    const reconciled = reconcileReceiptAmount(match[1], fallbackAmount, ocrText);
    return reconciled > 0 ? reconciled : null;
  } catch (err) {
    console.warn('[AI Total] Fallback:', err);
    return null;
  }
}

/**
 * Fast, non-blocking receipt/statement analyzer:
 * 1. Runs OCR on the receipt image (1800px grayscale, PSM 6).
 * 2. Extracts establishment, initial total, date, time and payment via OCR-tolerant parser.
 * 3. Uses the LOCAL LLM inside the Web Worker for BOTH:
 *    - Total final value (never confusing item prices with the receipt total!)
 *    - Category classification based on the actual receipt contents.
 */
export async function analyzeReceiptImage(imageFile, onStage) {
  const ocrText = await runImageOCR(imageFile, onStage);
  if (!ocrText || ocrText.length < 4) {
    throw new Error('Não foi possível ler texto nítido na imagem. Tente uma foto mais iluminada e focada.');
  }

  onStage?.('Extraindo dados da nota...');
  const items = parseReceiptOrStatementDeterministic(ocrText);

  if (workerReady && items.length > 0) {
    if (items.length === 1) {
      onStage?.('Analisando valor total com IA local...');
      const llmTotal = await extractTotalWithLLM(ocrText, items[0].amount);
      if (llmTotal && llmTotal > 0) {
        items[0].amount = llmTotal;
      }

      onStage?.('Classificando categoria com IA local...');
      const llmCat = await classifyCategoryWithLLM(ocrText, items[0].type);
      if (llmCat) {
        items[0].category = llmCat;
        if (items[0].title.startsWith('Compra em ')) {
          items[0].title = `Compra em ${llmCat}`;
        }
      }
    } else {
      onStage?.('Classificando lançamentos com IA local...');
      const maxClassify = Math.min(items.length, 8);
      for (let i = 0; i < maxClassify; i++) {
        const llmCat = await classifyCategoryWithLLM(items[i].title, items[i].type);
        if (llmCat) items[i].category = llmCat;
      }
    }
  }

  // If still no valid amount, return immediately (UI lets user edit manually)
  return { ocrText, items };
}

/**
 * Instant, zero-OCR client-side PDF bank statement & invoice analyzer.
 * Supports multi-page PDFs and up to 500 transactions per file.
 */
export async function analyzeStatementPDF(pdfFile, onStage) {
  const { extractTextFromPDF } = await import('./pdfExtractor.js');
  const { text, pageCount } = await extractTextFromPDF(pdfFile, onStage);

  if (!text || text.length < 10) {
    throw new Error(
      'Este PDF parece ser apenas uma imagem escaneada (sem texto selecionável). Envie um print da tela ou o PDF original gerado pelo banco.'
    );
  }

  onStage?.(`Identificando lançamentos em ${pageCount} ${pageCount === 1 ? 'página' : 'páginas'}...`);
  const items = parseReceiptOrStatementDeterministic(text, {
    forceStatement: true,
    maxItems: 500,
    sourceOverride: 'statement_ai',
  });

  if (!items.length) {
    throw new Error('Não encontramos transações com valores monetários neste PDF.');
  }

  return { ocrText: text, items, pageCount };
}

/**
 * Generates a rich Portuguese financial summary inside the Web Worker (non-blocking).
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
    return `${structuredHeader}\n\nAinda não há lançamentos registrados neste período. Suba uma foto de nota fiscal, comprovante ou extrato (ou adicione manualmente) para receber uma análise detalhada da IA.`;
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
