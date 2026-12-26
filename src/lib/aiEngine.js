/**
 * Client-side Local AI Engine:
 * 1. OCR via Tesseract.js (por+eng, runs in WASM WebWorker, works on every mobile browser)
 * 2. Local LLM via @huggingface/transformers: onnx-community/Qwen2.5-0.5B-Instruct (q4 quantized, ~400MB < 1GB)
 *    - Downloaded automatically in background on first load
 *    - Cached permanently in browser Cache API by Transformers.js
 *    - Zero images or financial text sent to external AI servers!
 */
import { createWorker } from 'tesseract.js';
import {
  guessCategory,
  guessPaymentMethod,
  parseBRNumber,
  parseReceiptOrStatementDeterministic,
  reconcileReceiptAmount,
} from './receiptParser.js';
import { formatBRL, formatShortDate } from './format.js';

export const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

let llmPipeline = null;
let initPromise = null;

function detectDevice() {
  if (typeof navigator !== 'undefined' && navigator.gpu) {
    return { device: 'webgpu', dtype: 'q4' };
  }
  return { device: 'wasm', dtype: 'q4' };
}

/**
 * Loads the local LLM into browser cache (or directly from cache if already downloaded).
 * Reports exact progress via onProgress callback.
 */
export async function initLocalLLM(onProgress) {
  if (llmPipeline) {
    onProgress?.({ status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'IA pronta no dispositivo' });
    return llmPipeline;
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      onProgress?.({
        status: 'downloading',
        progress: 2,
        loaded: 0,
        total: 0,
        stage: 'Inicializando motor de IA local...',
      });

      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      env.useBrowserCache = true;

      const fileProgress = new Map();
      const { device, dtype } = detectDevice();

      const progressCallback = (info) => {
        if (!info) return;
        const fileKey = info.file || 'model';

        if (info.status === 'progress' && info.total > 0) {
          fileProgress.set(fileKey, {
            loaded: info.loaded || 0,
            total: info.total || 0,
          });
          let totalLoaded = 0;
          let totalSize = 0;
          for (const val of fileProgress.values()) {
            totalLoaded += val.loaded;
            totalSize += val.total;
          }
          const pct = totalSize > 0
            ? Math.min(97, Math.max(3, Math.round((totalLoaded / totalSize) * 100)))
            : Math.round(info.progress || 5);

          onProgress?.({
            status: 'downloading',
            progress: pct,
            loaded: totalLoaded,
            total: totalSize,
            file: fileKey.split('/').pop(),
            stage: `Baixando modelo local (${fileKey.split('/').pop()})...`,
          });
        } else if (info.status === 'initiate') {
          onProgress?.({
            status: 'downloading',
            progress: Math.max(3, Math.round(info.progress || 3)),
            loaded: 0,
            total: 0,
            stage: `Conectando ao cache local...`,
          });
        } else if (info.status === 'done') {
          onProgress?.({
            status: 'loading',
            progress: 96,
            loaded: 0,
            total: 0,
            stage: 'Carregando modelo na memória...',
          });
        }
      };

      try {
        llmPipeline = await pipeline('text-generation', MODEL_ID, {
          dtype,
          device,
          progress_callback: progressCallback,
        });
      } catch (webgpuErr) {
        console.warn('[AI] Fallback para WASM:', webgpuErr);
        llmPipeline = await pipeline('text-generation', MODEL_ID, {
          dtype: 'q4',
          device: 'wasm',
          progress_callback: progressCallback,
        });
      }

      onProgress?.({
        status: 'ready',
        progress: 100,
        loaded: 0,
        total: 0,
        stage: 'Ambiente de IA pronto!',
      });

      return llmPipeline;
    } catch (err) {
      initPromise = null;
      onProgress?.({
        status: 'error',
        progress: 0,
        loaded: 0,
        total: 0,
        stage: 'Falha ao baixar o modelo local.',
        error: err?.message || String(err),
      });
      throw err;
    }
  })();

  return initPromise;
}

/**
 * Extracts text from a receipt or bank statement image using Tesseract.js OCR (por+eng).
 */
export async function runImageOCR(imageFileOrUrl, onStage) {
  onStage?.('Lendo texto da imagem...');
  const worker = await createWorker(['por', 'eng'], 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        onStage?.(`Reconhecendo texto (${Math.round((m.progress || 0) * 100)}%)...`);
      } else if (m.status === 'loading language traineddata') {
        onStage?.('Carregando dicionário português...');
      }
    },
  });

  try {
    const { data } = await worker.recognize(imageFileOrUrl);
    return String(data?.text || '').trim();
  } finally {
    await worker.terminate();
  }
}

/**
 * Uses the local browser LLM to structure OCR text into transaction(s),
 * validated & merged with deterministic Brazilian receipt/statement parsing.
 */
export async function analyzeReceiptImage(imageFile, onStage) {
  const ocrText = await runImageOCR(imageFile, onStage);
  if (!ocrText || ocrText.length < 4) {
    throw new Error('Não foi possível ler texto nítido na imagem. Tente uma foto mais iluminada e focada.');
  }

  onStage?.('Organizando dados com a IA local...');
  const fallbackItems = parseReceiptOrStatementDeterministic(ocrText);

  if (!llmPipeline) {
    return { ocrText, items: fallbackItems };
  }

  try {
    // Preserve both header (establishment name/CNPJ) AND bottom (total/payment/date) on long receipts
    const llmText =
      ocrText.length > 1800
        ? `${ocrText.slice(0, 700)}\n...\n${ocrText.slice(-1100)}`
        : ocrText;

    const prompt = [
      {
        role: 'system',
        content:
          'Você é um extrator financeiro brasileiro. Leia o texto OCR de uma nota fiscal, comprovante de cartão/PIX ou extrato bancário e responda SOMENTE com um array JSON válido. IMPORTANTE: valores no Brasil usam vírgula para centavos (ex: "R$ 39,65" deve virar 39.65 e NUNCA 3965). Cada item deve ter: {"type":"expense" ou "income","title":"estabelecimento","amount":numero_decimal,"category":"Alimentação|Mercado|Transporte|Moradia|Saúde|Lazer|Educação|Compras|Assinaturas|Contas|Salário|Lucro|Pró-labore|Outros","date":"YYYY-MM-DD","time":"HH:MM","payment_method":"pix|credit|debit|cash|transfer|boleto|other"}. Sem explicações.',
      },
      {
        role: 'user',
        content: `Texto OCR:\n${llmText}`,
      },
    ];

    const output = await llmPipeline(prompt, {
      max_new_tokens: 320,
      do_sample: false,
      temperature: 0.0,
    });

    const rawReply = output?.[0]?.generated_text?.at(-1)?.content || '';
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
    console.warn('[AI] Usando parser determinístico como reforço:', err);
  }

  return { ocrText, items: fallbackItems };
}

/**
 * Generates a rich Portuguese financial summary for a given period using the local LLM.
 * Combines real computed metrics with LLM strategic insights and recommendations.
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

  const topList = topCategories.slice(0, 5)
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
    biggestExpense ? `- **Maior gasto:** ${biggestExpense.title} (${formatBRL(biggestExpense.amount)} em ${formatShortDate(biggestExpense.date)})` : null,
    '',
    topCategories.length > 0 ? `### Principais Categorias de Gasto\n${topList}` : '',
  ]
    .filter((line) => line !== null)
    .join('\n');

  if (transactionCount === 0) {
    return `${structuredHeader}\n\nAinda não há lançamentos registrados neste período. Suba uma foto de nota fiscal, comprovante ou extrato (ou adicione manualmente) para receber uma análise detalhada da IA.`;
  }

  // Generate personalized commentary via local LLM
  let aiCommentary = '';
  if (llmPipeline) {
    try {
      const prompt = [
        {
          role: 'system',
          content:
            'Você é um consultor financeiro pessoal brasileiro objetivo e prático. Escreva em português do Brasil, em até 3 parágrafos curtos com dicas práticas, sem repetir tabelas. Seja encorajador e realista.',
        },
        {
          role: 'user',
          content: `Analise o período ${periodLabel} (${days} dias):
Entradas: ${formatBRL(totalIncome)}
Saídas: ${formatBRL(totalExpense)}
Saldo: ${formatBRL(balance)}
Taxa de economia: ${savingsRate}%
Média diária de gastos: ${formatBRL(dailyAverageExpense)}
Top categorias: ${topCategories.slice(0, 4).map((c) => `${c.category} ${formatBRL(c.total)} (${c.percent}%)`).join(', ') || 'nenhuma'}
Maior gasto: ${biggestExpense ? `${biggestExpense.title} ${formatBRL(biggestExpense.amount)}` : 'nenhum'}

Dê um diagnóstico claro e 2 recomendações práticas para melhorar o próximo período.`,
        },
      ];

      const output = await llmPipeline(prompt, {
        max_new_tokens: 240,
        do_sample: true,
        temperature: 0.4,
        top_p: 0.9,
      });

      aiCommentary = String(output?.[0]?.generated_text?.at(-1)?.content || '').trim();
    } catch (err) {
      console.warn('[AI Summary] Fallback textual:', err);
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
