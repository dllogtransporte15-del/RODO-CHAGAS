import type { Branch, Cargo, Shipment, User } from '../types';
import { isGoiasOrigin, isMinasOrigin, isSpOrigin } from './pdfGenerator';

export type BillingBranchKey = 'matriz' | 'sp' | 'go' | 'pr';

export interface BillingBranchOption {
  key: BillingBranchKey;
  uf: 'MG' | 'SP' | 'GO' | 'PR';
  cnpj: string;
  cnpjDigits: string;
  name: string;
  unitName: string;
  displayValue: string;
  selectLabel: string;
  isMatriz: boolean;
}

export const BILLING_BRANCH_OPTIONS: Record<BillingBranchKey, BillingBranchOption> = {
  matriz: {
    key: 'matriz',
    uf: 'MG',
    cnpj: '57.359.600/0001-68',
    cnpjDigits: '57359600000168',
    name: 'RODOCHAGAS LOGÍSTICA E TRANSPORTES LTDA',
    unitName: 'MATRIZ',
    displayValue: '57.359.600/0001-68 - MATRIZ',
    selectLabel: '57.359.600/0001-68 — MATRIZ (MG)',
    isMatriz: true,
  },
  sp: {
    key: 'sp',
    uf: 'SP',
    cnpj: '57.359.600/0001-68',
    cnpjDigits: '57359600000168',
    name: 'RODOCHAGAS LOGÍSTICA FILIAL SP',
    unitName: 'FILIAL SP',
    displayValue: '57.359.600/0001-68 - FILIAL SP',
    selectLabel: '57.359.600/0001-68 — FILIAL SP (SP)',
    isMatriz: false,
  },
  go: {
    key: 'go',
    uf: 'GO',
    cnpj: '57.359.600/0001-68',
    cnpjDigits: '57359600000168',
    name: 'RODOCHAGAS LOGÍSTICA FILIAL GO (CATALÃO)',
    unitName: 'FILIAL GO',
    displayValue: '57.359.600/0001-68 - FILIAL GO',
    selectLabel: '57.359.600/0001-68 — FILIAL GO (GO)',
    isMatriz: false,
  },
  pr: {
    key: 'pr',
    uf: 'PR',
    cnpj: '57.359.600/0001-68',
    cnpjDigits: '57359600000168',
    name: 'RODOCHAGAS LOGÍSTICA FILIAL PR',
    unitName: 'FILIAL PR',
    displayValue: '57.359.600/0001-68 - FILIAL PR',
    selectLabel: '57.359.600/0001-68 — FILIAL PR (PR)',
    isMatriz: false,
  },
};

export const BILLING_BRANCH_LIST: BillingBranchOption[] = [
  BILLING_BRANCH_OPTIONS.matriz,
  BILLING_BRANCH_OPTIONS.sp,
  BILLING_BRANCH_OPTIONS.go,
  BILLING_BRANCH_OPTIONS.pr,
];

const UF_TO_BILLING_BRANCH: Record<string, BillingBranchOption> = {
  MG: BILLING_BRANCH_OPTIONS.matriz,
  SP: BILLING_BRANCH_OPTIONS.sp,
  GO: BILLING_BRANCH_OPTIONS.go,
  PR: BILLING_BRANCH_OPTIONS.pr,
};

const ALL_BRAZIL_UFS_REGEX =
  /(?:[\/\-\(\,\.\s]|^)(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)(?:[\/\-\)\,\.\s]|$)/;

/**
 * Extrai a UF (sigla de 2 letras) da cidade/local de origem de uma carga.
 */
export function extractOriginUfFromTexts(origin?: string | null, originLocation?: string | null): string {
  const fakeCargo = { origin: origin || '', originLocation: originLocation || '' } as Cargo;
  if (isGoiasOrigin(fakeCargo, null)) return 'GO';
  if (isSpOrigin(fakeCargo, null)) return 'SP';
  if (isMinasOrigin(fakeCargo, null)) return 'MG';

  const combined = [origin, originLocation].filter(Boolean).join(' ').trim();
  if (!combined) return '';

  const normalized = combined
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  const match = normalized.match(ALL_BRAZIL_UFS_REGEX);
  return match?.[1] || '';
}

export interface OriginBillingBranchCheck {
  originUf: string;
  requiresSelection: boolean;
  autoBranch: BillingBranchOption | null;
}

/**
 * Verifica se a UF da cidade de origem possui filial cadastrada para faturamento automático.
 * Quando a UF de origem não possui filial cadastrada (ex: MT, MS, BA, TO, DF, etc.),
 * exige seleção obrigatória da Filial responsável pelo faturamento (CNPJ emissor).
 */
export function evaluateOriginBillingBranch(
  origin?: string | null,
  originLocation?: string | null,
  branches?: Branch[]
): OriginBillingBranchCheck {
  const originUf = extractOriginUfFromTexts(origin, originLocation);
  if (!originUf) {
    return { originUf: '', requiresSelection: false, autoBranch: null };
  }

  const autoBranch = UF_TO_BILLING_BRANCH[originUf] || null;
  if (autoBranch) {
    return { originUf, requiresSelection: false, autoBranch };
  }

  // Se houver filial cadastrada no módulo de Filiais para esta UF, mas sem CNPJ mapeado automaticamente,
  // ainda assim exigimos a seleção do CNPJ emissor caso não exista CNPJ vinculado à UF.
  const hasMappedBranchForUf = Boolean(
    branches?.some(b => String(b.state || '').trim().toUpperCase() === originUf && UF_TO_BILLING_BRANCH[originUf])
  );

  return {
    originUf,
    requiresSelection: !hasMappedBranchForUf,
    autoBranch: null,
  };
}

export function getBillingBranchByKey(key?: string | null): BillingBranchOption | null {
  if (!key) return null;
  const k = String(key).trim().toLowerCase() as BillingBranchKey;
  return BILLING_BRANCH_OPTIONS[k] || null;
}

export interface IcmsGuiaAntecipadaInfo {
  isGuiaAntecipada: boolean;
  originUf: string;
  isManualOverride: boolean;
}

/**
 * Identifica se o ICMS do embarque é "Guia Antecipada" (GNRE / recolhimento antecipado obrigatório):
 * - Regra automática: sempre que o embarque iniciar em uma UF onde a Rodochagas NÃO possui filial/CNPJ ativo
 *   (UF fora de MG, SP, GO e PR — ex: TO, BA, MT, MS, DF, etc.), o sistema classifica automaticamente como "Guia Antecipada".
 * - Permite sobrescrita manual via `shipment.documents.icms_guia_antecipada` (`true` ou `false`).
 */
export function resolveShipmentIcmsGuiaAntecipada(
  shipment: { route?: string; documents?: any },
  cargo?: { origin?: string; originLocation?: string } | null
): IcmsGuiaAntecipadaInfo {
  const docs: any = shipment?.documents || {};
  const routeOrigin = shipment?.route ? String(shipment.route).split(/->|→| x /i)[0] : '';
  const originUf = extractOriginUfFromTexts(cargo?.origin || routeOrigin, cargo?.originLocation);

  if (typeof docs.icms_guia_antecipada === 'boolean') {
    return {
      isGuiaAntecipada: docs.icms_guia_antecipada,
      originUf,
      isManualOverride: true,
    };
  }

  const hasActiveBranchInOrigin = Boolean(originUf && UF_TO_BILLING_BRANCH[originUf]);
  const isGuiaAntecipada = Boolean(originUf && !hasActiveBranchInOrigin);

  return {
    isGuiaAntecipada,
    originUf,
    isManualOverride: false,
  };
}

export interface TranscunhaBranchInfo {
  cnpj: string;
  name: string;
  unitName: string;
  displayValue: string;
  isMatriz: boolean;
  uf: 'MG' | 'SP' | 'GO' | 'PR';
}

export const TRANSCUNHA_BRANCH_INFO: Record<string, TranscunhaBranchInfo> = {
  matriz: {
    cnpj: '57.359.600/0001-68',
    name: 'RODOCHAGAS LOGÍSTICA E TRANSPORTES LTDA',
    unitName: 'MATRIZ',
    displayValue: '57.359.600/0001-68 - MATRIZ',
    isMatriz: true,
    uf: 'MG',
  },
  sp: {
    cnpj: '57.359.600/0001-68',
    name: 'RODOCHAGAS LOGÍSTICA E TRANSPORTES LTDA',
    unitName: 'MATRIZ',
    displayValue: '57.359.600/0001-68 - MATRIZ',
    isMatriz: true,
    uf: 'SP',
  },
  go: {
    cnpj: '57.359.600/0001-68',
    name: 'RODOCHAGAS LOGÍSTICA FILIAL GO (CATALÃO)',
    unitName: 'FILIAL GO',
    displayValue: '57.359.600/0001-68 - FILIAL GO',
    isMatriz: false,
    uf: 'GO',
  },
  pr: {
    cnpj: '57.359.600/0001-68',
    name: 'RODOCHAGAS LOGÍSTICA E TRANSPORTES LTDA',
    unitName: 'MATRIZ',
    displayValue: '57.359.600/0001-68 - MATRIZ',
    isMatriz: true,
    uf: 'PR',
  },
};

/**
 * Extrai a UF de origem da carga/embarque para enquadramento da filial emissora.
 */
export function extractCargoOriginUf(
  cargo?: Cargo | null,
  s?: Shipment | null
): string {
  if (isGoiasOrigin(cargo, s)) return 'GO';
  if (isSpOrigin(cargo, s)) return 'SP';
  if (isMinasOrigin(cargo, s)) return 'MG';

  const docs = (s?.documents || {}) as any;
  const docUf = docs.uf_origem || docs.ufOrigem || docs.UF_ORIGEM || docs.origem_uf || docs.remetente?.uf || docs.remetente_uf || docs.remetente?.state;
  if (docUf && typeof docUf === 'string' && docUf.trim().length === 2) {
    return docUf.trim().toUpperCase();
  }

  const accessKey = String((s as any)?.accessKey || docs.accessKey || docs.chCTe || docs.chave_acesso || '').replace(/\D/g, '');
  if (accessKey.length === 44) {
    const cUf = accessKey.substring(0, 2);
    if (cUf === '52') return 'GO';
    if (cUf === '35') return 'SP';
    if (cUf === '31') return 'MG';
    if (cUf === '41') return 'PR';
    if (cUf === '51') return 'MT';
    if (cUf === '50') return 'MS';
    if (cUf === '29') return 'BA';
  }

  const originParts: string[] = [];
  if (cargo?.origin) originParts.push(cargo.origin);
  if (cargo?.originLocation) originParts.push(cargo.originLocation);
  if ((s as any)?.origin) originParts.push((s as any).origin);
  if ((s as any)?.originLocation) originParts.push((s as any).originLocation);

  const route = s?.route;
  if (route && typeof route === 'string') {
    const originFromRoute = route.split(/->|➔|>|→|\s+x\s+/i)[0]?.trim();
    if (originFromRoute) originParts.push(originFromRoute);
  }

  const originText = originParts.join(' ').trim();
  if (originText) {
    const normalized = originText
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    const ufMatch = normalized.match(/(?:[\/\-\(\,\.\s]|^)(MG|GO|SP|PR|MT|MS|BA|RJ|ES|RS|SC|TO|PA|MA|PI|CE|RN|PB|PE|AL|SE|AM|RO|AC|RR|AP|DF)(?:[\/\-\)\,\.\s]|$)/);
    if (ufMatch && ufMatch[1]) {
      return ufMatch[1];
    }
  }

  return '';
}

/**
 * Identifica a Filial e o CNPJ emissor de cada embarque conforme a regra oficial de UF/CT-e.
 */
export function resolveTranscunhaBranch(
  s: Shipment,
  cargo?: Cargo | null,
  _userMap?: Map<string, User>,
  _branchesList?: Branch[]
): TranscunhaBranchInfo {
  const docs: any = s.documents || {};
  const rawAccessKey = String(
    docs.cte_access_key ||
    docs.accessKey ||
    docs.chave_acesso ||
    docs.chaveCte ||
    docs.cteKey ||
    ''
  ).replace(/\D/g, '');
  const cnpjFromKey = rawAccessKey.length === 44 ? rawAccessKey.substring(6, 20) : '';

  const rawIssuerCnpj = String(
    docs.cte_issuer_cnpj ||
    docs.issuer_cnpj ||
    docs.emitente_cnpj ||
    docs.cte_data?.emitente?.cnpj ||
    docs.emitente?.cnpj ||
    cnpjFromKey ||
    ''
  ).replace(/\D/g, '');

  if (rawIssuerCnpj === '57359600000168') return TRANSCUNHA_BRANCH_INFO.matriz;
  if (rawIssuerCnpj === '36203306000273') return TRANSCUNHA_BRANCH_INFO.sp;
  if (rawIssuerCnpj === '36203306000435') return TRANSCUNHA_BRANCH_INFO.go;
  if (rawIssuerCnpj === '36203306000354') return TRANSCUNHA_BRANCH_INFO.pr;

  const uf = extractCargoOriginUf(cargo, s);

  if (uf === 'GO') return TRANSCUNHA_BRANCH_INFO.go;
  if (uf === 'SP') return TRANSCUNHA_BRANCH_INFO.sp;
  if (uf === 'MG') return TRANSCUNHA_BRANCH_INFO.matriz;
  if (uf === 'PR') return TRANSCUNHA_BRANCH_INFO.pr;

  const explicitKey = cargo?.billingBranchKey;
  if (explicitKey && TRANSCUNHA_BRANCH_INFO[explicitKey]) {
    return TRANSCUNHA_BRANCH_INFO[explicitKey];
  }

  return TRANSCUNHA_BRANCH_INFO.matriz;
}
