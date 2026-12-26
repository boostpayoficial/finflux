import { getTodayStr } from './format.js';

const CATEGORY_KEYWORDS = [
  { category: 'Mercado', words: ['supermercado', 'super mercado', 'mercado', 'atacadao', 'atacadão', 'carrefour', 'assai', 'assaí', 'extra', 'pao de acucar', 'hortifruti', 'sacolao', 'acougue', 'padaria', 'mercadinho', 'guanabara', 'zaffari', 'mateus', 'sacola plast', 'leite ', 'cafe ', 'café ', 'ovos ', 'queijo', 'feijao', 'arroz', 'macarrao', 'papel toalha', 'papel aluminio', 'adocante', 'file peito', 'frango', 'deterg', 'melao', 'pepino', 'ketchup', 'molho ', 'batata prime', 'pipoca', 'tangerina', 'carne panela', 'cogumelo', 'pastel de nata'] },
  { category: 'Alimentação', words: ['restaurante', 'lanchonete', 'ifood', 'rappi', 'burguer', 'burger', 'pizza', 'sushi', 'starbucks', 'mcdonalds', 'mc donalds', 'habib', 'subway', 'bar ', 'choperia', 'sorvet', 'acai', 'açaí', 'food', 'refeicao', 'almoço', 'jantar', 'marmita', 'pizzaria', 'cafeteria'] },
  { category: 'Transporte', words: ['uber', '99app', '99pop', 'posto', 'combustivel', 'gasolina', 'etanol', 'diesel', 'shell', 'ipiranga', 'petrobras', 'estacionamento', 'pedagio', 'sem parar', 'veloe', 'metrô', 'metro', 'onibus', 'ônibus', 'passagem', 'azul', 'gol', 'latam'] },
  { category: 'Saúde', words: ['farmacia', 'farmácia', 'drogaria', 'droga raia', 'drogasil', 'pacheco', 'pague menos', 'panvel', 'hospital', 'clinica', 'clínica', 'laboratorio', 'exame', 'consulta medica', 'consulta médica', 'dentista', 'medico', 'médico', 'unimed', 'odonto'] },
  { category: 'Moradia', words: ['aluguel', 'condominio', 'condomínio', 'iptu', 'imobiliaria', 'leroy', 'telhanorte', 'construcao', 'construção', 'moveis', 'móveis', 'tok&stok'] },
  { category: 'Contas', words: ['energia', 'luz', 'enel', 'cemig', 'copel', 'equatorial', 'agua', 'água', 'sabesp', 'sanepar', 'cedae', 'internet', 'vivo', 'claro', 'tim', 'net ', 'comgas', 'boleto'] },
  { category: 'Assinaturas', words: ['netflix', 'spotify', 'amazon prime', 'disney', 'hbo', 'globoplay', 'apple', 'icloud', 'youtube', 'chatgpt', 'openai', 'adobe', 'canva', 'assinatura', 'mensalidade'] },
  { category: 'Educação', words: ['escola', 'faculdade', 'universidade', 'curso', 'udemy', 'alura', 'hotmart', 'kiwify', 'livraria', 'livro', 'papelaria', 'kalunga'] },
  { category: 'Lazer', words: ['cinema', 'cinemark', 'uci', 'ingresso', 'show', 'teatro', 'parque', 'hotel', 'airbnb', 'booking', 'viagem', 'steam', 'playstation', 'xbox', 'nintendo', 'academia', 'smartfit', 'smart fit'] },
  { category: 'Compras', words: ['amazon', 'mercado livre', 'mercadolivre', 'shopee', 'shein', 'aliexpress', 'magazine', 'magalu', 'casas bahia', 'americanas', 'renner', 'riachuelo', 'cea', 'c&a', 'zara', 'nike', 'adidas', 'shopping'] },
];

export function guessCategory(text, type = 'expense') {
  const lower = String(text || '').toLowerCase();
  if (type === 'income') {
    if (/sal[aá]rio|folha|holerite|pagamento/i.test(lower)) return 'Salário';
    if (/pr[oó]-?labore/i.test(lower)) return 'Pró-labore';
    if (/lucro|dividendo|rendimento/i.test(lower)) return 'Lucro';
    if (/empr[eé]stimo|cr[eé]dito|financiamento/i.test(lower)) return 'Empréstimo';
    if (/freelance|freela|servi[cç]o|consultoria/i.test(lower)) return 'Freelance';
    return 'Outros';
  }
  for (const item of CATEGORY_KEYWORDS) {
    if (item.words.some((w) => lower.includes(w))) {
      return item.category;
    }
  }
  return 'Outros';
}

export function guessPaymentMethod(text) {
  const lower = String(text || '').toLowerCase();
  if (/pix/i.test(lower)) return 'pix';
  if (/cr[eé]dito|mastercard|visa|elo|amex|hipercard|parc/i.test(lower)) return 'credit';
  if (/d[eé]bito/i.test(lower)) return 'debit';
  if (/dinheiro|esp[eé]cie|troco/i.test(lower)) return 'cash';
  if (/boleto/i.test(lower)) return 'boleto';
  if (/ted|doc|transf/i.test(lower)) return 'transfer';
  return 'other';
}

export function parseBRNumber(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.abs(raw);
  if (!raw) return 0;
  // Normalize OCR spaces between digits and decimal separator (e.g. "39 , 65" or "39 65")
  let s = String(raw)
    .replace(/US\$|R\$|EUR|USD|BRL|[€$£]/gi, '')
    .replace(/(\d)\s*([.,])\s*(\d{2})\b/g, '$1$2$3')
    .replace(/\s+/g, '')
    .trim();
  s = s.replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  // Format 1.234,56 -> 1234.56  OR  1,234.56 -> 1234.56
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    // Distinguish EU/BR decimal (39,65) from US thousands (1,234)
    if (/,\d{3}$/.test(s)) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  }
  const num = Number.parseFloat(s);
  return Number.isFinite(num) ? Math.abs(num) : 0;
}

/**
 * Reconciles a parsed LLM amount against OCR text and deterministic fallback
 * to prevent dropped decimal commas (e.g. "39,65" becoming 3965).
 */
export function reconcileReceiptAmount(rawLlmAmount, fallbackAmount, ocrText) {
  const num = parseBRNumber(rawLlmAmount);
  const text = String(ocrText || '');
  const fb = Number(fallbackAmount) || 0;

  if (!num || num <= 0) {
    return fb > 0 ? Number(fb.toFixed(2)) : 0;
  }

  // Case 1: LLM dropped decimal separator on an integer value (e.g. 3965 -> 39.65)
  if (Number.isInteger(num) && num >= 100) {
    const asCents = Number((num / 100).toFixed(2));
    const intPart = Math.floor(num / 100);
    const decPart = String(num % 100).padStart(2, '0');
    const exactDecRegex = new RegExp(`\\b${intPart}[.,\\s]${decPart}\\b`);

    // Matches deterministic fallback within 2 cents
    if (fb > 0 && Math.abs(asCents - fb) <= 0.02) {
      return Number(fb.toFixed(2));
    }

    // Matches "39,65" or "39.65" or "39 65" explicitly present in OCR text
    if (exactDecRegex.test(text)) {
      return asCents;
    }

    // If raw string in OCR didn't contain integer "3965" as a standalone currency value,
    // prefer deterministic fallback when fallback has decimal cents and is ~100x smaller
    const rawIntRegex = new RegExp(`R\\$\\s*${num}\\b`);
    if (fb > 0 && !rawIntRegex.test(text) && num / fb > 50 && num / fb < 150) {
      return Number(fb.toFixed(2));
    }
  }

  // Case 2: LLM picked a weird value far larger than the receipt's explicit TOTAL line
  if (fb > 0 && num > fb * 10 && Number.isInteger(num)) {
    return Number(fb.toFixed(2));
  }

  return Number(num.toFixed(2));
}

export function extractDateFromText(text, fallbackYear = null) {
  const today = getTodayStr();
  const defaultYear = fallbackYear || today.slice(0, 4);
  // DD/MM/YYYY or DD-MM-YYYY
  const m1 = String(text || '').match(/\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2}|\d{2})\b/);
  if (m1) {
    const day = m1[1].padStart(2, '0');
    const month = m1[2].padStart(2, '0');
    const year = m1[3].length === 2 ? `20${m1[3]}` : m1[3];
    return `${year}-${month}-${day}`;
  }
  // YYYY-MM-DD
  const m2 = String(text || '').match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (m2) {
    return `${m2[1]}-${m2[2]}-${m2[3]}`;
  }
  // DD/MM without year (very common in Brazilian bank PDF statements!)
  const m3 = String(text || '').match(/\b(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\b/);
  if (m3) {
    return `${defaultYear}-${m3[2].padStart(2, '0')}-${m3[1].padStart(2, '0')}`;
  }
  return today;
}

export function extractTimeFromText(text) {
  const m = String(text || '').match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
  if (!m) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function isStatementText(text) {
  const matches = text.match(/R?\$?\s*\d{1,3}(?:\.\d{3})*,\d{2}/g) || [];
  const hasStatementWords = /extrato|saldo|movimenta[cç][aã]o|lan[cç]amentos|hist[oó]rico|pix enviado|pix recebido|compra no d[eé]bito/i.test(text);
  return matches.length >= 3 && hasStatementWords;
}

/**
 * Deterministic Brazilian receipt/statement parser used as validation & fallback
 * alongside the local browser LLM.
 */
export function parseReceiptOrStatementDeterministic(ocrText, options = {}) {
  const { forceStatement = false, maxItems = 25, sourceOverride = null } = options;
  const text = String(ocrText || '').trim();
  if (!text) return [];

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  const globalDate = extractDateFromText(text);
  const statementYear = (text.match(/\b(20\d{2})\b/) || [])[1] || globalDate.slice(0, 4);
  const globalTime = extractTimeFromText(text);
  const globalPayment = guessPaymentMethod(text);

  // Check if it looks like a bank statement (or PDF forced statement mode)
  if (forceStatement || isStatementText(text)) {
    const items = [];
    // Matches "+/- R$ 1.234,56" OR "1.234,56 D/C" OR "1.234,56 +/-"
    const moneyRegex = /([+-]?)\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2})(?:\s*([DCdc+-]))?/g;
    let lastSeenDate = globalDate;

    for (const line of lines) {
      // Skip common bank statement summary/header/footer noise
      if (
        /saldo\s*(?:anterior|atual|dispon[ií]vel|do\s*dia|final|parcial|inicial|total|bloqueado|em\s*conta)|total\s*(?:geral|de\s*entradas|de\s*sa[ií]das|da\s*fatura|dos\s*lan[cç]amentos)|limite\s*(?:dispon[ií]vel|total|da\s*conta|de\s*cr[eé]dito)|p[aá]gina\s*\d|extrato\s*de\s*conta|ouvidoria|sac\s*0800|atendimento\s*0800|cnpj\s*:|cpf\s*:/i.test(
          line
        )
      ) {
        continue;
      }

      // Track current date header when PDFs print date once per section
      if (/\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])(?:[\/\-](20\d{2}|\d{2}))?\b/.test(line)) {
        lastSeenDate = extractDateFromText(line, statementYear);
      }

      const allMatches = [...line.matchAll(moneyRegex)];
      if (!allMatches.length) continue;

      // On statements with a running balance column on the far right (2+ values on same line),
      // prefer the transaction amount (first/second-to-last) rather than trailing balance when obvious
      const match =
        allMatches.length >= 2 && /\b(?:pix|ted|doc|compra|pagamento|deb|cred|transf|tarifa|saque)\b/i.test(line)
          ? allMatches[0]
          : allMatches[allMatches.length - 1];

      const value = parseBRNumber(match[2]);
      if (value <= 0 || value > 500000) continue;

      const prefixSign = match[1] || '';
      const suffixFlag = (match[3] || '').toUpperCase();

      const explicitIncome =
        prefixSign === '+' ||
        suffixFlag === '+' ||
        suffixFlag === 'C' ||
        /recebid[oa]|cr[eé]dito\s*em\s*conta|sal[aá]rio|dep[oó]sito|reembolso|estorno|rendimento|resgate|entrada/i.test(line);

      const explicitExpense =
        prefixSign === '-' ||
        suffixFlag === '-' ||
        suffixFlag === 'D' ||
        /enviad[oa]|compra|pagamento|d[eé]bito|tarifa|saque|fatura|boleto\s*pago|sa[ií]da/i.test(line);

      const isIncome = explicitIncome && !/pix\s*enviad|transfer[eê]ncia\s*enviad/i.test(line)
        ? true
        : explicitExpense
        ? false
        : false;

      const cleanTitle = line
        .replace(match[0], '')
        .replace(/R\$/gi, '')
        .replace(/^\d{2}\/\d{2}(?:\/\d{2,4})?\s*/, '')
        .replace(/^\d{2}:\d{2}(?::\d{2})?\s*/, '')
        .replace(/\b[DC]\s*$/i, '')
        .replace(/[-–|•]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 70);

      if (cleanTitle.length < 2) continue;

      items.push({
        type: isIncome ? 'income' : 'expense',
        title: cleanTitle,
        amount: Number(value.toFixed(2)),
        category: guessCategory(cleanTitle, isIncome ? 'income' : 'expense'),
        date: lastSeenDate || globalDate,
        time: extractTimeFromText(line) || '',
        payment_method: guessPaymentMethod(line) !== 'other' ? guessPaymentMethod(line) : globalPayment,
        source: sourceOverride || 'statement_ai',
        notes: forceStatement ? 'Extraído de extrato PDF' : 'Extraído de extrato via IA local',
      });
    }

    if (items.length > 0) {
      return items.slice(0, maxItems);
    }
  }

/**
 * Repairs common OCR digit/letter confusions inside numeric currency fragments
 * (e.g. "76.OO" -> "76.00", "124,2B" -> "124,28", "l24,28" -> "124,28").
 */
function repairOcrMoneyLine(line) {
  return String(line || '')
    .replace(/(\d)\s*([.,])\s*(\d{2})\b/g, '$1$2$3')
    // Repair tokens that look like currency numbers with O/o/B/S/l/I in decimal or digit spots
    .replace(/([0-9OolIBS]{1,6})([.,])([0-9OolIBS]{2})\b/g, (whole, intPart, sep, decPart) => {
      const fixDigits = (str) =>
        str
          .replace(/[Oo]/g, '0')
          .replace(/[lI]/g, '1')
          .replace(/B/g, '8')
          .replace(/S/g, '5');
      const fixedInt = fixDigits(intPart);
      const fixedDec = fixDigits(decPart);
      if (/^\d+$/.test(fixedInt) && /^\d{2}$/.test(fixedDec)) {
        return `${fixedInt}${sep}${fixedDec}`;
      }
      return whole;
    });
}

  // Single receipt / NFC-e / maquineta / PIX comprovante
  let bestAmount = 0;
  const decimalMoneyRegex = /(?:US\$|R\$|[€$])?\s*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|\d+[.,]\d{2})/g;
  const spacedMoneyRegex = /(?:US\$|R\$|[€$])?\s*(\d+)\s+(\d{2})\b/;

  // Normalize OCR spaces & letter/digit confusions in lines (e.g. "76.OO" -> "76.00", "124,2B" -> "124,28")
  const normLines = lines.map((l) => repairOcrMoneyLine(l));

  // Priority 1: explicit total/payment lines (ignore "Qtde. Total Itens", tolerant to OCR V/U/W/I/1)
  const totalCandidates = [];
  for (let i = 0; i < normLines.length; i++) {
    const line = normLines[i];
    if (/qtde|qtd\.?|quantidade|tota[l1i]\s*(?:de\s*)?itens|troco|desconto|tributos|lei\s*12\.?741/i.test(line)) {
      continue;
    }
    const isStrongTotal =
      /[vuw]a[l1i]or\s*tota[l1i]|tota[l1i]\s*(?:a\s*pagar|pago|r\$|geral|compra|cupom)|[vuw]a[l1i]or\s*(?:a\s*pagar|pago|da\s*compra|pix)|a\s*pagar\b|^tota[l1i]\b/i.test(line);
    const isPaymentLine =
      /cart[aã][o0]\s*(?:de\s*)?(?:d[eé]bito|cr[eé]dito)?|d[eé]bito|cr[eé]dito|dinheiro|pix\b/i.test(line);
    if (!isStrongTotal && !isPaymentLine) continue;

    // Look for ALL decimal currency values on the same line and pick the LAST one (real total)
    const decMatches = [...line.matchAll(decimalMoneyRegex)];
    if (decMatches.length > 0) {
      const val = parseBRNumber(decMatches[decMatches.length - 1][1]);
      if (val > 0 && val < 500000) {
        totalCandidates.push({
          val,
          priority: isStrongTotal ? 3 : 2,
          index: i,
        });
        continue;
      }
    }

    // Look for OCR space-separated cents like "Valor Total R$ 76 00"
    const mSpaced = line.match(spacedMoneyRegex);
    if (mSpaced) {
      const val = Number.parseFloat(`${mSpaced[1]}.${mSpaced[2]}`);
      if (val > 0 && val < 500000) {
        totalCandidates.push({ val, priority: isStrongTotal ? 2 : 1, index: i });
        continue;
      }
    }

    // Fallback: integer-only OCR where thermal comma vanished (e.g. "Valor Total R$ 12428" or "7600")
    const mInt = line.match(/(?:R\$\s*)?(\d{3,6})\b/);
    if (mInt) {
      const rawInt = Number.parseInt(mInt[1], 10);
      if (rawInt >= 100 && rawInt < 1000000) {
        totalCandidates.push({
          val: Number((rawInt / 100).toFixed(2)),
          priority: isStrongTotal ? 2 : 1,
          index: i,
        });
      }
    }
  }

  // Also check if the total value is printed on the NEXT line right after a bare "VALOR TOTAL" label
  for (let i = 0; i < normLines.length - 1; i++) {
    if (/[vuw]a[l1i]or\s*tota[l1i]|tota[l1i]\s*a\s*pagar/i.test(normLines[i])) {
      const nextMatches = [...normLines[i + 1].matchAll(decimalMoneyRegex)];
      if (nextMatches.length > 0) {
        const val = parseBRNumber(nextMatches[nextMatches.length - 1][1]);
        if (val > 0 && val < 500000) {
          totalCandidates.push({ val, priority: 2, index: i + 1 });
        }
      }
    }
  }

  // Collect all valid decimal values in the document
  const normalizedText = normLines.join('\n');
  const allDocMoney = [...normalizedText.matchAll(/(?:US\$|R\$|[€$])?\s*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|\d+[.,]\d{2})/g)]
    .map((m) => parseBRNumber(m[1]))
    .filter((v) => v > 0 && v < 500000);
  const maxDocValue = allDocMoney.length > 0 ? Math.max(...allDocMoney) : 0;

  if (totalCandidates.length > 0) {
    // Prefer highest priority; on tie, prefer larger value or bottom-most line on receipt
    totalCandidates.sort((a, b) => (b.priority - a.priority) || (b.val - a.val) || (b.index - a.index));
    bestAmount = totalCandidates[0].val;
  }

  // Sanity check: if total line was missed or caught an impossibly small fragment, use max value
  if (bestAmount <= 0 || (maxDocValue > 0 && bestAmount < maxDocValue * 0.4 && totalCandidates[0]?.priority < 3)) {
    bestAmount = maxDocValue;
  }

  // Guess establishment name (clean, non-header, non-table, non-garbage line)
  const noiseLineRegex =
    /cnpj|cpf|nota\s*fiscal|nfce|nfc-e|danfe|via\s*cliente|via\s*consumidor|via\s*estabelecimento|comprovante|documento\s*auxiliar|cupom|operadora|stone|cielo|rede|pagseguro|mercado\s*pago|sumup|getnet|sicoob|sicredi|nubank|itau|itaú|bradesco|santander|inter|caixa|banco|codigo|c[oó]digo|descri[cç][aã]o|descricad|\bqnt\b|\bqtd\b|\bqtde\b|\bunit\b|vl\.?\s*item|vl\.?\s*un|valor\s*total|total\s*a\s*pagar|forma\s*de\s*pagamento|consulta\s*pela\s*chave|consumidor|fazenda/i;

  let title = '';
  for (const line of lines.slice(0, 10)) {
    if (noiseLineRegex.test(line)) continue;
    // Skip lines that start with item numbers / barcodes (e.g. "001 110 EMP CARNE")
    if (/^\d{3,}/.test(line)) continue;
    // Filter out OCR garbage (excessive punctuation/symbols like "PV || Es / /B i=")
    const cleaned = line.replace(/\s+/g, ' ').trim();
    const lettersOnly = cleaned.replace(/[^\p{L}]/gu, '');
    const symbolsCount = (cleaned.match(/[|/\\=_~^<>{}[\]]/g) || []).length;
    const isReadable =
      lettersOnly.length >= 5 &&
      lettersOnly.length / Math.max(cleaned.length, 1) >= 0.55 &&
      symbolsCount === 0;
    if (!isReadable) continue;
    // Must contain at least one word with 4+ letters (avoids "pmo fa o")
    if (!/\p{L}{4,}/u.test(cleaned)) continue;

    title = cleaned.slice(0, 60);
    break;
  }

  const isIncome = /comprovante de recebimento|pix recebido|dep[oó]sito realizado/i.test(text);
  const detectedCategory = guessCategory(`${title} ${text}`, isIncome ? 'income' : 'expense');

  if (!title) {
    title = isIncome
      ? 'Recebimento'
      : detectedCategory && detectedCategory !== 'Outros'
      ? `Compra em ${detectedCategory}`
      : 'Nota Fiscal';
  }

  return [
    {
      type: isIncome ? 'income' : 'expense',
      title,
      amount: Number((bestAmount || 0).toFixed(2)),
      category: detectedCategory,
      date: globalDate,
      time: globalTime,
      payment_method: globalPayment,
      source: 'receipt_ai',
      notes: 'Extraído de comprovante via IA local',
    },
  ];
}
