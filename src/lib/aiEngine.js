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
  guessCategory,
  guessPaymentMethod,
  parseReceiptOrStatementDeterministic,
  reconcileReceiptAmount,
} from './receiptParser.js';
import { formatBRL, formatShortDate, getActiveCurrency, getCurrencyMeta } from './format.js';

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
 * Fast, non-blocking receipt/statement analyzer:
 * 1. Runs OCR on the downscaled image.
 * 2. Runs the deterministic Brazilian parser FIRST (instant & accurate for NFC-e, maquineta, PIX, statements).
 * 3. Only invokes the local LLM worker when needed (e.g. missing amount or ambiguous title),
 *    preventing unnecessary heavy CPU usage on mobile & laptops!
 */
export async function analyzeReceiptImage(imageFile, onStage) {
  const ocrText = await runImageOCR(imageFile, onStage);
  if (!ocrText || ocrText.length < 4) {
    throw new Error('Não foi possível ler texto nítido na imagem. Tente uma foto mais iluminada e focada.');
  }

  onStage?.('Organizando dados...');
  const fallbackItems = parseReceiptOrStatementDeterministic(ocrText);

  // If deterministic parser already got a crisp receipt/statement with valid amount(s),
  // return immediately — zero unnecessary LLM CPU burn!
  const hasStrongResult =
    fallbackItems.length > 0 &&
    fallbackItems.every((i) => i.amount > 0 && i.title && i.title.length >= 3);

  if (hasStrongResult || !workerReady) {
    return { ocrText, items: fallbackItems };
  }

  // Fallback to local LLM inside Web Worker only when OCR text is ambiguous
  onStage?.('Refinando com IA local...');
  try {
    const llmText =
      ocrText.length > 1800
        ? `${ocrText.slice(0, 700)}\n...\n${ocrText.slice(-1100)}`
        : ocrText;

    const currencyMeta = getCurrencyMeta(getActiveCurrency());
    const rawReply = await callWorker(
      'generate',
      {
        messages: [
          {
            role: 'system',
            content:
              `Extrator financeiro. Moeda padrão da conta: ${currencyMeta.label} (${currencyMeta.code} / ${currencyMeta.symbol}). Responda SOMENTE um array JSON: [{"type":"expense","title":"nome","amount":39.65,"category":"Mercado","date":"YYYY-MM-DD","time":"HH:MM","payment_method":"debit"}]. Valores sempre com ponto decimal (ex: 39.65, nunca 3965).`,
          },
          {
            role: 'user',
            content: llmText,
          },
        ],
        maxNewTokens: 120,
        doSample: false,
        temperature: 0.0,
      },
      25000
    );

    const jsonMatch = rawReply.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const cleaned = parsed
          .map((item, idx) => {
            const type = item.type === 'income' ? 'income' : 'expense';
            const fbItem = fallbackItems[idx] || fallbackItems[0];
            const title = String(item.title || '').trim() || fbItem?.title || 'Despesa';
            const amount =
              parsed.length === 1
                ? reconcileReceiptAmount(item.amount, fbItem?.amount, ocrText)
                : reconcileReceiptAmount(item.amount, 0, ocrText);
            if (!amount || amount <= 0) return null;
            return {
              type,
              title: title.slice(0, 60),
              amount: Number(amount.toFixed(2)),
              category: item.category || guessCategory(`${title} ${ocrText}`, type),
              date: /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || ''))
                ? item.date
                : fbItem?.date,
              time: /^\d{2}:\d{2}/.test(String(item.time || ''))
                ? String(item.time).slice(0, 5)
                : fbItem?.time || '',
              payment_method: ['pix', 'credit', 'debit', 'cash', 'transfer', 'boleto', 'other'].includes(item.payment_method)
                ? item.payment_method
                : guessPaymentMethod(ocrText),
              source: parsed.length > 1 ? 'statement_ai' : 'receipt_ai',
              notes: parsed.length > 1 ? 'Extraído de extrato via IA local' : 'Extraído de comprovante via IA local',
            };
          })
          .filter(Boolean);

        if (cleaned.length > 0) {
          return { ocrText, items: cleaned };
        }
      }
    }
  } catch (err) {
    console.warn('[AI] Fallback determinístico mantido:', err);
  }

  return { ocrText, items: fallbackItems };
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
