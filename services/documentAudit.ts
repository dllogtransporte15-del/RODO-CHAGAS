import { GoogleGenAI } from '@google/genai';
import { getShipmentAttachmentUrl } from '../lib/db';

export interface ExtractedDocumentAudit {
  cartaFrete: {
    encontrada: boolean;
    numeroContrato?: string | null;
    valorFreteTotal?: number | null;
    valorFretePorTon?: number | null;
    valorAdiantamento?: number | null;
    percentualAdiantamento?: number | null;
    valorPedagioTag?: number | null;
    valorLiquidoAdiantamento?: number | null;
    pesoToneladas?: number | null;
    placa?: string | null;
  };
  cte: {
    encontrado: boolean;
    numeroCte?: string | null;
    pesoBrutoKg?: number | null;
    pesoToneladas?: number | null;
    valorPrestacao?: number | null;
    placa?: string | null;
  };
  observacoes: string[];
  arquivosAnalisados: { tipo: 'Carta Frete' | 'CT-e'; nome: string }[];
}

export function getStoredGeminiApiKey(): string {
  const envKey = (import.meta as any).env?.VITE_GEMINI_API_KEY;
  if (envKey && String(envKey).trim()) return String(envKey).trim();
  try {
    return localStorage.getItem('gemini_api_key')?.trim() || '';
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(key: string): void {
  try {
    localStorage.setItem('gemini_api_key', key.trim());
  } catch {
    // ignore storage errors
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function inferMimeType(filePathOrName: string, blobType?: string): string {
  if (blobType && blobType !== 'application/octet-stream') return blobType;
  const lower = filePathOrName.toLowerCase().split('?')[0];
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/pdf';
}

function parseNumericValue(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const str = String(val)
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!str) return null;
  // Handle Brazilian formatting (e.g. 12.345,67) vs US formatting (12345.67)
  let normalized = str;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function normalizeWeightToTons(pesoToneladas: number | null, pesoKg: number | null): number | null {
  if (pesoToneladas !== null && pesoToneladas > 0) {
    // Safeguard: if model accidentally returned kg in pesoToneladas (e.g., 37420 instead of 37.42)
    return pesoToneladas > 200 ? Number((pesoToneladas / 1000).toFixed(3)) : Number(pesoToneladas.toFixed(3));
  }
  if (pesoKg !== null && pesoKg > 0) {
    return pesoKg > 200 ? Number((pesoKg / 1000).toFixed(3)) : Number(pesoKg.toFixed(3));
  }
  return null;
}

function extractFileNameFromPath(path: string): string {
  const clean = path.split('?')[0];
  const parts = clean.split('/');
  const raw = parts[parts.length - 1] || path;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function auditAdvanceDocuments(params: {
  cartaFretePaths: string[];
  ctePaths: string[];
  localFiles?: { tipo: 'Carta Frete' | 'CT-e'; file: File }[];
  apiKey?: string;
}): Promise<ExtractedDocumentAudit> {
  const apiKey = (params.apiKey || getStoredGeminiApiKey()).trim();
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }

  const parts: any[] = [];
  const arquivosAnalisados: { tipo: 'Carta Frete' | 'CT-e'; nome: string }[] = [];

  // Load up to 2 Carta Frete files + 2 CT-e files from storage
  const storageTargets: { tipo: 'Carta Frete' | 'CT-e'; path: string }[] = [
    ...params.cartaFretePaths.slice(0, 2).map(path => ({ tipo: 'Carta Frete' as const, path })),
    ...params.ctePaths.slice(0, 2).map(path => ({ tipo: 'CT-e' as const, path })),
  ];

  for (const item of storageTargets) {
    try {
      const signedUrl = await getShipmentAttachmentUrl(item.path);
      if (!signedUrl) continue;
      const resp = await fetch(signedUrl);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const base64 = await blobToBase64(blob);
      const mimeType = inferMimeType(item.path, blob.type);
      const nome = extractFileNameFromPath(item.path);
      parts.push({ text: `Documento anexado — Tipo: ${item.tipo} | Arquivo: ${nome}` });
      parts.push({ inlineData: { data: base64, mimeType } });
      arquivosAnalisados.push({ tipo: item.tipo, nome });
    } catch (err) {
      console.warn(`[documentAudit] Falha ao carregar ${item.tipo} (${item.path}):`, err);
    }
  }

  // Also include any optional local files
  if (params.localFiles && params.localFiles.length > 0) {
    for (const lf of params.localFiles) {
      const base64 = await blobToBase64(lf.file);
      const mimeType = inferMimeType(lf.file.name, lf.file.type);
      parts.push({ text: `Documento anexado — Tipo: ${lf.tipo} | Arquivo: ${lf.file.name}` });
      parts.push({ inlineData: { data: base64, mimeType } });
      arquivosAnalisados.push({ tipo: lf.tipo, nome: lf.file.name });
    }
  }

  if (arquivosAnalisados.length === 0) {
    throw new Error('NO_DOCUMENTS_FOUND');
  }

  const prompt = `Você é um auditor financeiro sênior de transportadora brasileira (Rodochagas Logística).
Analise cuidadosamente os documentos anexados acima (Carta Frete / Contrato de Frete e/ou CT-e — Conhecimento de Transporte Eletrônico).

Extraia com máxima precisão os dados numéricos reais encontrados nos documentos e responda EXCLUSIVAMENTE com um JSON válido (sem markdown, sem crases, sem texto extra) no seguinte formato:
{
  "cartaFrete": {
    "encontrada": true/false,
    "numeroContrato": "string ou null",
    "valorFreteTotal": number ou null,
    "valorFretePorTon": number ou null,
    "valorAdiantamento": number ou null,
    "percentualAdiantamento": number ou null,
    "valorPedagioTag": number ou null,
    "valorLiquidoAdiantamento": number ou null,
    "pesoToneladas": number ou null,
    "placa": "string ou null"
  },
  "cte": {
    "encontrado": true/false,
    "numeroCte": "string ou null",
    "pesoBrutoKg": number ou null,
    "pesoToneladas": number ou null,
    "valorPrestacao": number ou null,
    "placa": "string ou null"
  },
  "observacoes": ["lista curta de alertas importantes encontrados, ex: descontos de INSS/IRRF/SEST, pedágio incluso, divergências internas"]
}

Regras importantes:
- Use ponto decimal para números JSON (ex: 5420.50, nunca "5.420,50").
- Na Carta Frete / Contrato de Frete:
  - "valorFreteTotal" é o valor total do frete contratado com o motorista/proprietário.
  - "valorAdiantamento" é o valor de adiantamento previsto na carta frete.
  - "valorLiquidoAdiantamento" é o valor líquido a depositar em conta (se houver descontos ou pedágio descontado do adiantamento; se não houver distinção, repita o valorAdiantamento).
  - "valorPedagioTag" é o valor de vale-pedágio/tag se informado.
- No CT-e:
  - "pesoBrutoKg" é o peso declarado em quilogramas (ex: 37420).
  - "pesoToneladas" é o peso em toneladas (ex: 37.42). Se o CT-e só mostrar em KG, converta dividindo por 1000.
- Se um campo não aparecer no documento, retorne null. Não invente valores.`;

  parts.push({ text: prompt });

  const ai = new GoogleGenAI({ apiKey });
  const modelsToTry = ['gemini-2.5-flash', 'gemini-3-flash-preview'];
  let rawText = '';
  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
      });
      rawText = response.text || '';
      if (rawText.trim()) break;
    } catch (err) {
      lastError = err;
      console.warn(`[documentAudit] Modelo ${model} falhou, tentando fallback...`, err);
    }
  }

  if (!rawText.trim()) {
    throw lastError || new Error('Não foi possível obter leitura da IA.');
  }

  // Strip potential markdown fences
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  if (jsonStart < 0 || jsonEnd <= jsonStart) {
    throw new Error('Resposta da IA não retornou JSON válido.');
  }

  const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));

  const cf = parsed.cartaFrete || {};
  const cte = parsed.cte || {};

  const ctePesoKg = parseNumericValue(cte.pesoBrutoKg);
  const ctePesoTon = normalizeWeightToTons(parseNumericValue(cte.pesoToneladas), ctePesoKg);
  const cfPesoTon = normalizeWeightToTons(parseNumericValue(cf.pesoToneladas), null);

  return {
    cartaFrete: {
      encontrada: Boolean(cf.encontrada || params.cartaFretePaths.length > 0),
      numeroContrato: cf.numeroContrato ? String(cf.numeroContrato) : null,
      valorFreteTotal: parseNumericValue(cf.valorFreteTotal),
      valorFretePorTon: parseNumericValue(cf.valorFretePorTon),
      valorAdiantamento: parseNumericValue(cf.valorAdiantamento),
      percentualAdiantamento: parseNumericValue(cf.percentualAdiantamento),
      valorPedagioTag: parseNumericValue(cf.valorPedagioTag),
      valorLiquidoAdiantamento: parseNumericValue(cf.valorLiquidoAdiantamento),
      pesoToneladas: cfPesoTon,
      placa: cf.placa ? String(cf.placa).toUpperCase().trim() : null,
    },
    cte: {
      encontrado: Boolean(cte.encontrado || params.ctePaths.length > 0),
      numeroCte: cte.numeroCte ? String(cte.numeroCte) : null,
      pesoBrutoKg: ctePesoKg,
      pesoToneladas: ctePesoTon,
      valorPrestacao: parseNumericValue(cte.valorPrestacao),
      placa: cte.placa ? String(cte.placa).toUpperCase().trim() : null,
    },
    observacoes: Array.isArray(parsed.observacoes)
      ? parsed.observacoes.map((o: unknown) => String(o)).filter(Boolean)
      : [],
    arquivosAnalisados,
  };
}

export interface CteFreightExtraction {
  numeroCte: string | null;
  valorTotalServico: number;
  valorPedagio: number;
  pedagioJaInclusoNoServico: boolean;
  valorTotalBase: number; // valorTotalServico + pedágio (quando não incluso)
  pesoCarregadoTon: number;
  valorPorTonelada: number;
  observacao?: string;
}

/**
 * Lê os CT-es anexados de um embarque, extrai o Valor Total da Prestação do Serviço,
 * o Valor do Pedágio (se houver e não estiver incluso) e o Peso Carregado (em toneladas),
 * e calcula o Frete Empresa por tonelada: (Serviço + Pedágio) / Peso Carregado.
 */
function parseCteXml(xmlText: string, fallbackTonnage?: number): CteFreightExtraction | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    if (doc.querySelector('parsererror')) return null;

    const getTagText = (tag: string): string | null => {
      const el = doc.getElementsByTagName(tag)[0] || doc.getElementsByTagNameNS('*', tag)[0];
      return el?.textContent?.trim() || null;
    };

    const numeroCte = getTagText('nCT');
    const vTPrest = parseNumericValue(getTagText('vTPrest'));
    const vRec = parseNumericValue(getTagText('vRec'));
    const valorTotalServico = (vTPrest && vTPrest > 0) ? vTPrest : (vRec && vRec > 0 ? vRec : 0);
    if (valorTotalServico <= 0) return null;

    // Extract toll from <Comp> elements if present
    let valorPedagio = 0;
    const comps = Array.from(doc.getElementsByTagName('Comp'));
    for (const comp of comps) {
      const xNome = comp.getElementsByTagName('xNome')[0]?.textContent?.toLowerCase() || '';
      const vComp = parseNumericValue(comp.getElementsByTagName('vComp')[0]?.textContent);
      if (vComp && vComp > 0 && (xNome.includes('pedag') || xNome.includes('vale'))) {
        valorPedagio += vComp;
      }
    }

    // Extract weight from <infQ> elements (<cUnid> 01=KG, 02=TON)
    let pesoCarregadoTon: number | null = null;
    const infQs = Array.from(doc.getElementsByTagName('infQ'));
    for (const infQ of infQs) {
      const cUnid = infQ.getElementsByTagName('cUnid')[0]?.textContent?.trim();
      const tpMed = infQ.getElementsByTagName('tpMed')[0]?.textContent?.toLowerCase() || '';
      const qCarga = parseNumericValue(infQ.getElementsByTagName('qCarga')[0]?.textContent);
      if (qCarga && qCarga > 0) {
        if (cUnid === '02' || tpMed.includes('ton')) {
          pesoCarregadoTon = Number(qCarga.toFixed(3));
          break;
        }
        if (cUnid === '01' || tpMed.includes('kg') || tpMed.includes('bruto') || tpMed.includes('carga')) {
          pesoCarregadoTon = normalizeWeightToTons(null, qCarga);
          break;
        }
      }
    }

    if (!pesoCarregadoTon || pesoCarregadoTon <= 0) {
      const fallbackQ = parseNumericValue(getTagText('qCarga'));
      if (fallbackQ && fallbackQ > 0) {
        pesoCarregadoTon = normalizeWeightToTons(null, fallbackQ);
      }
    }

    if ((!pesoCarregadoTon || pesoCarregadoTon <= 0) && fallbackTonnage && fallbackTonnage > 0) {
      pesoCarregadoTon = fallbackTonnage;
    }

    if (!pesoCarregadoTon || pesoCarregadoTon <= 0) return null;

    // In CT-e XML, vTPrest already sums all <Comp> components
    const valorTotalBase = valorTotalServico;
    const valorPorTonelada = Number((valorTotalBase / pesoCarregadoTon).toFixed(2));

    return {
      numeroCte,
      valorTotalServico,
      valorPedagio,
      pedagioJaInclusoNoServico: valorPedagio > 0,
      valorTotalBase,
      pesoCarregadoTon,
      valorPorTonelada,
      observacao: 'Extraído diretamente do XML do CT-e.',
    };
  } catch {
    return null;
  }
}

export async function extractCteFreightForCorrection(params: {
  ctePaths: string[];
  fallbackTonnage?: number;
  apiKey?: string;
}): Promise<CteFreightExtraction> {
  const parts: any[] = [];
  let loadedCount = 0;

  for (const path of params.ctePaths.slice(0, 2)) {
    try {
      const signedUrl = await getShipmentAttachmentUrl(path);
      if (!signedUrl) continue;
      const resp = await fetch(signedUrl);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const nome = extractFileNameFromPath(path);
      const isXml =
        path.toLowerCase().split('?')[0].endsWith('.xml') ||
        blob.type.toLowerCase().includes('xml');

      if (isXml) {
        const xmlText = await blob.text();
        const xmlResult = parseCteXml(xmlText, params.fallbackTonnage);
        if (xmlResult) {
          return xmlResult;
        }
        parts.push({ text: `CT-e XML anexado (${nome}):\n${xmlText.slice(0, 15000)}` });
        loadedCount += 1;
        continue;
      }

      const base64 = await blobToBase64(blob);
      const mimeType = inferMimeType(path, blob.type);
      parts.push({ text: `CT-e anexado: ${nome}` });
      parts.push({ inlineData: { data: base64, mimeType } });
      loadedCount += 1;
    } catch (err) {
      console.warn(`[extractCteFreightForCorrection] Falha ao baixar CT-e (${path}):`, err);
    }
  }

  if (loadedCount === 0) {
    throw new Error('Nenhum arquivo de CT-e pôde ser carregado do armazenamento.');
  }

  const apiKey = (params.apiKey || getStoredGeminiApiKey()).trim();
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }

  const prompt = `Você é um auditor fiscal/financeiro de transportadora brasileira (Rodochagas Logística).
Analise o(s) CT-e(s) (Conhecimento de Transporte Eletrônico) anexado(s) e extraia com precisão os valores para cálculo do frete empresa por tonelada.

Responda EXCLUSIVAMENTE com um JSON válido (sem markdown, sem crases, sem texto extra):
{
  "numeroCte": "string ou null",
  "valorTotalServico": number ou null,
  "valorPedagio": number ou 0,
  "pedagioJaInclusoNoServico": true/false,
  "pesoBrutoKg": number ou null,
  "pesoToneladas": number ou null,
  "observacao": "breve explicação dos componentes encontrados no CT-e"
}

Regras críticas:
- "valorTotalServico": Valor Total do Serviço / Valor Total da Prestação do Serviço no CT-e (em reais, ponto decimal, ex: 9850.40).
- "valorPedagio": Valor de Pedágio / Vale-Pedágio informado no CT-e (em reais, 0 se não houver).
- "pedagioJaInclusoNoServico": marque true se o valor do pedágio JÁ faz parte dos componentes somados dentro de "valorTotalServico"; marque false se o vale-pedágio estiver informado à parte (fora do Valor Total do Serviço) e precisar ser somado.
- "pesoBrutoKg": peso carregado/bruto declarado no CT-e em KG (ex: 37420).
- "pesoToneladas": peso em toneladas (ex: 37.42). Se o CT-e informar apenas em KG, divida por 1000.`;

  parts.push({ text: prompt });

  const ai = new GoogleGenAI({ apiKey });
  const modelsToTry = ['gemini-2.5-flash', 'gemini-3-flash-preview'];
  let rawText = '';
  let lastError: unknown = null;

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
        });
        rawText = response.text || '';
        if (rawText.trim()) break;
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || err || '').toLowerCase();
        const isRateLimit = msg.includes('429') || msg.includes('quota') || msg.includes('resource_exhausted');
        if (isRateLimit && attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 2500));
          continue;
        }
        break;
      }
    }
    if (rawText.trim()) break;
  }

  if (!rawText.trim()) {
    throw lastError || new Error('A IA não retornou resposta para o CT-e.');
  }

  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  if (jsonStart < 0 || jsonEnd <= jsonStart) {
    throw new Error('Resposta inválida da IA ao ler o CT-e.');
  }

  const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));

  const valorTotalServico = parseNumericValue(parsed.valorTotalServico) || 0;
  const valorPedagio = parseNumericValue(parsed.valorPedagio) || 0;
  const pedagioJaInclusoNoServico = Boolean(parsed.pedagioJaInclusoNoServico);
  const pesoKg = parseNumericValue(parsed.pesoBrutoKg);
  const pesoTonRaw = parseNumericValue(parsed.pesoToneladas);
  const pesoCarregadoTon =
    normalizeWeightToTons(pesoTonRaw, pesoKg) || (params.fallbackTonnage && params.fallbackTonnage > 0 ? params.fallbackTonnage : 0);

  if (valorTotalServico <= 0) {
    throw new Error('Valor do serviço não foi identificado no CT-e.');
  }
  if (pesoCarregadoTon <= 0) {
    throw new Error('Peso carregado não foi identificado no CT-e.');
  }

  const valorTotalBase = pedagioJaInclusoNoServico
    ? valorTotalServico
    : valorTotalServico + valorPedagio;
  const valorPorTonelada = Number((valorTotalBase / pesoCarregadoTon).toFixed(2));

  return {
    numeroCte: parsed.numeroCte ? String(parsed.numeroCte) : null,
    valorTotalServico,
    valorPedagio,
    pedagioJaInclusoNoServico,
    valorTotalBase,
    pesoCarregadoTon,
    valorPorTonelada,
    observacao: parsed.observacao ? String(parsed.observacao) : undefined,
  };
}
