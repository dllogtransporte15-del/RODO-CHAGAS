import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface ExtractedCtePdfInfo {
  cteNumbers: string[];
  cteNumber: string | null;
  emissionDate: string | null;
}

const stripLeadingZeros = (digits: string): string => {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return '';
  const stripped = clean.replace(/^0+/, '');
  return stripped || '0';
};

/**
 * Extrai o(s) número(s) reais de CT-e diretamente do texto de um PDF DACTE (ou XML):
 * 1. Campo oficial "NÚMERO" no cabeçalho/canhoto do DACTE (ex.: "NÚMERO 7030 | SÉRIE 1 | FILIAL 1" ou "MODELO 57 | SÉRIE 1 | NÚMERO 7030")
 * 2. Chave de Acesso SEFAZ de 44 dígitos (modelo 57 ou 67 -> posições 25..34 sem zeros à esquerda)
 * 3. Data e hora de emissão ("DATA E HORA DE EMISSÃO")
 */
export function extractCteInfoFromText(rawText: string): ExtractedCtePdfInfo {
  if (!rawText || typeof rawText !== 'string') {
    return { cteNumbers: [], cteNumber: null, emissionDate: null };
  }

  const text = rawText.replace(/\u00A0/g, ' ').replace(/\r/g, '\n');
  const compact = text.replace(/\s+/g, ' ').trim();
  const found = new Set<string>();

  // 1. Chave de Acesso SEFAZ 44 dígitos (modelo 57 = CT-e, modelo 67 = CT-e OS)
  // Regex exata de 44 dígitos (não engole dígitos adjacentes como "57" do campo MODELO!)
  const keyMatches = compact.match(/\b\d(?:[\s.-]?\d){43}\b/g) || [];
  for (const candidate of keyMatches) {
    const digits = candidate.replace(/\D/g, '');
    if (digits.length === 44) {
      const model = digits.slice(20, 22);
      if (model === '57' || model === '67') {
        const num = stripLeadingZeros(digits.slice(25, 34));
        if (num && num !== '0') {
          found.add(num);
        }
      }
    }
  }

  // 2. XML tag <nCT> (caso o usuário anexe XML do CT-e)
  const xmlMatches = text.matchAll(/<nCT>\s*0*(\d{1,9})\s*<\/nCT>/gi);
  for (const m of xmlMatches) {
    const num = stripLeadingZeros(m[1]);
    if (num && num !== '0') found.add(num);
  }

  // 3. Campos de texto do DACTE (canhoto superior direito e bloco MODELO/SÉRIE/NÚMERO)
  if (found.size === 0) {
    const headerPatterns: RegExp[] = [
      // "MODELO 57 SÉRIE 1 NÚMERO 7030" ou "MODELO: 57 SÉRIE: 1 NÚMERO: 7030"
      /MODELO\s*:?\s*57[\s\S]{0,40}?S[ÉE]RIE\s*:?\s*\d{1,3}[\s\S]{0,40}?N[ÚU]MERO\s*:?\s*0*(\d{1,9})\b/gi,
      // "NÚMERO SÉRIE FILIAL 7030 1 1" (ordem em colunas do PDF.js no canhoto DACTE)
      /N[ÚU]MERO\s+S[ÉE]RIE\s+FILIAL\s+0*(\d{1,9})\s+\d{1,3}\s+\d{1,4}\b/gi,
      // "NÚMERO: 7030 SÉRIE: 1"
      /N[ÚU]MERO\s*:?\s*0*(\d{1,9})\s+S[ÉE]RIE\s*:?\s*\d{1,3}\b/gi,
      // "N[ÚU]MERO DO CT-E: 7030" ou "CT-E Nº 7030"
      /CT-?E\s*(?:N[º°.]?|N[ÚU]MERO)\s*:?\s*0*(\d{1,9})\b/gi,
      // "MODELO SÉRIE NÚMERO FL ... 57 1 7030"
      /MODELO\s+S[ÉE]RIE\s+N[ÚU]MERO[\s\S]{0,80}?\b57\s+\d{1,3}\s+0*(\d{1,9})\b/gi,
    ];

    for (const pattern of headerPatterns) {
      for (const m of compact.matchAll(pattern)) {
        const num = stripLeadingZeros(m[1]);
        if (num && num !== '0') {
          found.add(num);
        }
      }
      if (found.size > 0) break;
    }
  }

  // 4. Data e hora de emissão
  let emissionDate: string | null = null;
  const emiMatch = compact.match(
    /DATA\s*(?:E\s*HORA\s*)?(?:DE\s*)?EMISS[ÃA]O\s*:?\s*(\d{2}\/\d{2}\/\d{4})(?:\s*[-–]?\s*(\d{2}:\d{2}))?/i
  );
  if (emiMatch) {
    emissionDate = emiMatch[2] ? `${emiMatch[1]} ${emiMatch[2]}` : emiMatch[1];
  } else {
    const xmlDhEmi = text.match(/<dhEmi>\s*(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/i);
    if (xmlDhEmi) {
      emissionDate = `${xmlDhEmi[3]}/${xmlDhEmi[2]}/${xmlDhEmi[1]} ${xmlDhEmi[4]}`;
    }
  }

  const cteNumbers = Array.from(found);
  return {
    cteNumbers,
    cteNumber: cteNumbers.length > 0 ? cteNumbers.join('/') : null,
    emissionDate,
  };
}

/**
 * Lê um arquivo PDF/XML (File, ArrayBuffer, Uint8Array ou URL pública) e extrai os números reais de CT-e.
 */
export async function extractCteInfoFromSource(
  source: File | ArrayBuffer | Uint8Array | string
): Promise<ExtractedCtePdfInfo> {
  try {
    let bytes: Uint8Array;
    let isXml = false;

    if (typeof source === 'string') {
      const lowerUrl = source.toLowerCase();
      if (lowerUrl.endsWith('.xml') || lowerUrl.includes('.xml?')) isXml = true;
      const resp = await fetch(source);
      if (!resp.ok) return { cteNumbers: [], cteNumber: null, emissionDate: null };
      const ct = resp.headers.get('content-type') || '';
      if (ct.includes('xml') || isXml) {
        const xmlText = await resp.text();
        return extractCteInfoFromText(xmlText);
      }
      if (!ct.includes('pdf') && !lowerUrl.includes('.pdf')) {
        return { cteNumbers: [], cteNumber: null, emissionDate: null };
      }
      bytes = new Uint8Array(await resp.arrayBuffer());
    } else if (source instanceof File) {
      const nameLower = source.name.toLowerCase();
      if (nameLower.endsWith('.xml') || source.type.includes('xml')) {
        const xmlText = await source.text();
        return extractCteInfoFromText(xmlText);
      }
      if (!nameLower.endsWith('.pdf') && !source.type.includes('pdf')) {
        return { cteNumbers: [], cteNumber: null, emissionDate: null };
      }
      bytes = new Uint8Array(await source.arrayBuffer());
    } else if (source instanceof ArrayBuffer) {
      bytes = new Uint8Array(source);
    } else {
      bytes = source;
    }

    const loadingTask = pdfjsLib.getDocument({ data: bytes });
    const pdf = await loadingTask.promise;
    const allNumbers = new Set<string>();
    let firstEmissionDate: string | null = null;

    const maxPages = Math.min(pdf.numPages, 10);
    for (let p = 1; p <= maxPages; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const pageText = (textContent.items as any[])
        .map(item => (typeof item?.str === 'string' ? item.str : ''))
        .join(' ');
      const info = extractCteInfoFromText(pageText);
      info.cteNumbers.forEach(n => allNumbers.add(n));
      if (!firstEmissionDate && info.emissionDate) {
        firstEmissionDate = info.emissionDate;
      }
    }

    try {
      await (pdf as any).cleanup?.();
      await (pdf as any).destroy?.();
    } catch {}

    const cteNumbers = Array.from(allNumbers);
    return {
      cteNumbers,
      cteNumber: cteNumbers.length > 0 ? cteNumbers.join('/') : null,
      emissionDate: firstEmissionDate,
    };
  } catch (err) {
    console.warn('[ctePdfExtractor] Falha ao extrair número do CT-e:', err);
    return { cteNumbers: [], cteNumber: null, emissionDate: null };
  }
}

export async function extractCteNumbersFromShipmentFiles(files: File[]): Promise<ExtractedCtePdfInfo> {
  const allNumbers = new Set<string>();
  let firstEmissionDate: string | null = null;

  for (const file of files) {
    const info = await extractCteInfoFromSource(file);
    info.cteNumbers.forEach(n => allNumbers.add(n));
    if (!firstEmissionDate && info.emissionDate) {
      firstEmissionDate = info.emissionDate;
    }
  }

  const cteNumbers = Array.from(allNumbers);
  return {
    cteNumbers,
    cteNumber: cteNumbers.length > 0 ? cteNumbers.join('/') : null,
    emissionDate: firstEmissionDate,
  };
}

export async function extractCteNumbersFromShipmentUrls(urls: string[]): Promise<ExtractedCtePdfInfo> {
  const allNumbers = new Set<string>();
  let firstEmissionDate: string | null = null;

  for (const url of urls) {
    if (!url || typeof url !== 'string') continue;
    const info = await extractCteInfoFromSource(url);
    info.cteNumbers.forEach(n => allNumbers.add(n));
    if (!firstEmissionDate && info.emissionDate) {
      firstEmissionDate = info.emissionDate;
    }
  }

  const cteNumbers = Array.from(allNumbers);
  return {
    cteNumbers,
    cteNumber: cteNumbers.length > 0 ? cteNumbers.join('/') : null,
    emissionDate: firstEmissionDate,
  };
}
