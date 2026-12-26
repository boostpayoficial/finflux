/**
 * Client-side PDF text extractor using pdfjs-dist.
 * Reconstructs clean horizontal rows by grouping text items with similar Y coordinates,
 * preserving full table layout for Brazilian bank statements and credit card invoices.
 * Zero data leaves the user's device!
 */
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function extractTextFromPDF(pdfFile, onStage) {
  onStage?.('Abrindo arquivo PDF...');
  const arrayBuffer = await pdfFile.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const pageTexts = [];
  const totalPages = pdf.numPages;

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onStage?.(`Lendo página ${pageNum} de ${totalPages}...`);
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group items by visual row (Y coordinate rounded to nearest 3px bucket)
    const rowMap = new Map();
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 3) * 3;
      const x = item.transform[4];
      if (!rowMap.has(y)) rowMap.set(y, []);
      rowMap.get(y).push({ x, str: item.str.trim() });
    }

    // Sort rows top-to-bottom (higher Y first in PDF coordinate space)
    const sortedRows = [...rowMap.entries()].sort((a, b) => b[0] - a[0]);
    const lines = sortedRows.map(([, items]) =>
      items
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    );

    pageTexts.push(lines.filter(Boolean).join('\n'));
  }

  return {
    text: pageTexts.join('\n').trim(),
    pageCount: totalPages,
  };
}
