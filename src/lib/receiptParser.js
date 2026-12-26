import { getTodayStr } from './format.js';

const CATEGORY_KEYWORDS = [
  { category: 'Mercado', words: ['mercado', 'supermercado', 'atacadao', 'atacadão', 'carrefour', 'assai', 'assaí', 'extra', 'pao de acucar', 'hortifruti', 'sacolao', 'acougue', 'padaria', 'mercadinho', 'guanabara', 'dia ', 'zaffari', 'mateus'] },
  { category: 'Alimentação', words: ['restaurante', 'lanchonete', 'ifood', 'rappi', 'burguer', 'burger', 'pizza', 'sushi', 'cafe', 'café', 'starbucks', 'mcdonalds', 'mc donalds', 'habib', 'subway', 'bar ', 'choperia', 'sorvet', 'acai', 'açaí', 'food', 'refeicao', 'almoço', 'jantar', 'marmita'] },
  { category: 'Transporte', words: ['uber', '99app', '99pop', '99 ', 'posto', 'combustivel', 'gasolina', 'etanol', 'diesel', 'shell', 'ipiranga', 'petrobras', 'estacionamento', 'pedagio', 'sem parar', 'veloe', 'metrô', 'metro', 'onibus', 'ônibus', 'passagem', 'azul', 'gol', 'latam'] },
  { category: 'Saúde', words: ['farmacia', 'farmácia', 'drogaria', 'droga raia', 'drogasil', 'pacheco', 'pague menos', 'panvel', 'hospital', 'clinica', 'clínica', 'laboratorio', 'exame', 'consulta', 'dentista', 'medico', 'médico', 'saude', 'saúde', 'unimed'] },
  { category: 'Moradia', words: ['aluguel', 'condominio', 'condomínio', 'iptu', 'imobiliaria', 'leroy', 'telhanorte', 'construcao', 'construção', 'moveis', 'móveis', 'tok&stok'] },
  { category: 'Contas', words: ['energia', 'luz', 'enel', 'cemig', 'copel', 'equatorial', 'agua', 'água', 'sabesp', 'sanepar', 'cedae', 'internet', 'vivo', 'claro', 'tim', 'oi ', 'net ', 'gas', 'gás', 'comgas', 'boleto'] },
  { category: 'Assinaturas', words: ['netflix', 'spotify', 'amazon prime', 'disney', 'hbo', 'max', 'globoplay', 'apple', 'google', 'icloud', 'youtube', 'chatgpt', 'openai', 'adobe', 'canva', 'assinatura', 'mensalidade'] },
  { category: 'Educação', words: ['escola', 'faculdade', 'universidade', 'curso', 'udemy', 'alura', 'hotmart', 'kiwify', 'livraria', 'livro', 'papelaria', 'kalunga'] },
  { category: 'Lazer', words: ['cinema', 'cinemark', 'uci', 'ingresso', 'show', 'teatro', 'parque', 'hotel', 'airbnb', 'booking', 'viagem', 'steam', 'playstation', 'xbox', 'nintendo', 'jogo', 'academia', 'smartfit', 'smart fit'] },
  { category: 'Compras', words: ['amazon', 'mercado livre', 'mercadolivre', 'shopee', 'shein', 'aliexpress', 'magazine', 'magalu', 'casas bahia', 'americanas', 'renner', 'riachuelo', 'cea', 'c&a', 'zara', 'nike', 'adidas', 'shopping', 'loja'] },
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
  let s = String(raw).replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  s = s.replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  // Format 1.234,56 -> 1234.56
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const num = Number.parseFloat(s);
  return Number.isFinite(num) ? Math.abs(num) : 0;
}

export function extractDateFromText(text) {
  const today = getTodayStr();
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
export function parseReceiptOrStatementDeterministic(ocrText) {
  const text = String(ocrText || '').trim();
  if (!text) return [];

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  const globalDate = extractDateFromText(text);
  const globalTime = extractTimeFromText(text);
  const globalPayment = guessPaymentMethod(text);

  // Check if it looks like a bank statement screenshot with multiple entries
  if (isStatementText(text)) {
    const items = [];
    const moneyRegex = /([+-]?)\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/g;

    for (const line of lines) {
      if (/saldo anterior|saldo atual|saldo dispon[ií]vel|total geral|limite/i.test(line)) {
        continue;
      }
      const match = [...line.matchAll(moneyRegex)].pop();
      if (!match) continue;
      const value = parseBRNumber(match[2]);
      if (value <= 0 || value > 500000) continue;

      const sign = match[1];
      const isIncome =
        sign === '+' ||
        /recebido|cr[eé]dito em conta|sal[aá]rio|dep[oó]sito|reembolso|estorno|rendimento|entrada/i.test(line);
      const cleanTitle = line
        .replace(match[0], '')
        .replace(/R\$/gi, '')
        .replace(/^\d{2}\/\d{2}(?:\/\d{2,4})?\s*/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);

      if (cleanTitle.length < 2) continue;

      items.push({
        type: isIncome ? 'income' : 'expense',
        title: cleanTitle,
        amount: Number(value.toFixed(2)),
        category: guessCategory(cleanTitle, isIncome ? 'income' : 'expense'),
        date: extractDateFromText(line) || globalDate,
        time: extractTimeFromText(line) || globalTime,
        payment_method: guessPaymentMethod(line) !== 'other' ? guessPaymentMethod(line) : globalPayment,
        source: 'statement_ai',
        notes: 'Extraído de extrato via IA local',
      });
    }

    if (items.length > 0) {
      return items.slice(0, 25);
    }
  }

  // Single receipt / NFC-e / maquineta / PIX comprovante
  let bestAmount = 0;
  // Priority 1: line mentioning TOTAL / VALOR PAGO / VALOR
  for (const line of lines) {
    if (/total\s*(?:a\s*pagar|pago|r\$|geral)?|valor\s*(?:pago|total|da compra|pix)?/i.test(line)) {
      const m = line.match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/);
      if (m) {
        const val = parseBRNumber(m[1]);
        if (val > 0 && val > bestAmount) bestAmount = val;
      }
    }
  }

  // Priority 2: largest currency value in document
  if (bestAmount <= 0) {
    const allMoney = text.match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/g) || [];
    for (const token of allMoney) {
      const val = parseBRNumber(token);
      if (val > bestAmount && val < 500000) bestAmount = val;
    }
  }

  // Guess establishment name (first meaningful non-header line)
  let title = '';
  for (const line of lines.slice(0, 8)) {
    if (/cnpj|cpf|nota fiscal|nfce|nfc-e|danfe|via cliente|via estabelecimento|comprovante|documento auxiliar|cupom|operadora|stone|cielo|rede|pagseguro|mercado pago|sumup|getnet|sicoob|sicredi|nubank|itau|itaú|bradesco|santander|inter|caixa|banco/i.test(line)) {
      continue;
    }
    if (line.replace(/[^\p{L}]/gu, '').length >= 3) {
      title = line.replace(/\s+/g, ' ').trim().slice(0, 60);
      break;
    }
  }
  if (!title) {
    title = lines[0]?.slice(0, 60) || 'Estabelecimento não identificado';
  }

  const isIncome = /comprovante de recebimento|pix recebido|dep[oó]sito realizado/i.test(text);

  return [
    {
      type: isIncome ? 'income' : 'expense',
      title,
      amount: Number((bestAmount || 0).toFixed(2)),
      category: guessCategory(`${title} ${text}`, isIncome ? 'income' : 'expense'),
      date: globalDate,
      time: globalTime,
      payment_method: globalPayment,
      source: 'receipt_ai',
      notes: 'Extraído de comprovante via IA local',
    },
  ];
}
