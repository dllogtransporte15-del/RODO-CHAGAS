import type { FreightOffer, Cargo, Product } from './types';
import { CargoStatus, ShipmentStatus } from './types';

export const formatId = (num: number, prefix: string, pad: number = 3): string => {
  return `${prefix}-${String(num).padStart(pad, '0')}`;
};

const numberToWordsPtBr = (num: number, gender: 'm' | 'f' = 'm'): string => {
  if (num === 0) return 'zero';

  const unitsM = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const unitsF = ['', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const units = gender === 'm' ? unitsM : unitsF;
  
  const teens = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const tens = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const hundreds = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

  const convertThreeDigits = (n: number, currentGender: 'm' | 'f'): string => {
    if (n === 0) return '';
    if (n === 100) return 'cem';
    
    let res = '';
    const h = Math.floor(n / 100);
    const remainder = n % 100;
    const t = Math.floor(remainder / 10);
    const u = remainder % 10;

    if (h > 0) res += hundreds[h];
    if (h > 0 && remainder > 0) res += ' e ';

    if (t === 1) {
      res += teens[u];
    } else {
      if (t > 1) res += tens[t];
      if (t > 1 && u > 0) res += ' e ';
      if (u > 0 || (h === 0 && t === 0)) {
          if (!(h > 0 && t === 0 && u === 0)) {
              res += (currentGender === 'm' ? unitsM[u] : unitsF[u]);
          }
      }
    }
    return res;
  };

  const millions = Math.floor(num / 1000000);
  const thousands = Math.floor((num % 1000000) / 1000);
  const rest = num % 1000;

  let result = '';
  if (millions > 0) {
      result += convertThreeDigits(millions, 'm') + (millions === 1 ? ' milhão' : ' milhões');
      if (thousands > 0 || rest > 0) result += ' e ';
  }

  if (thousands > 0) {
    if (thousands === 1) {
      result += 'mil';
    } else {
      result += convertThreeDigits(thousands, 'm') + ' mil';
    }
    if (rest > 0) result += ' e ';
  }

  if (rest > 0 || (millions === 0 && thousands === 0)) {
    result += convertThreeDigits(rest, gender);
  }

  return result.trim();
};

export const formatWeightPtBr = (num: number): string => {
  const integerPart = Math.floor(num);
  const decimalPart = Math.round((num - integerPart) * 1000);

  let result = '';
  
  if (integerPart > 0) {
    result += numberToWordsPtBr(integerPart, 'f') + (integerPart === 1 ? ' tonelada' : ' toneladas');
  }

  if (decimalPart > 0) {
    if (result) result += ' e ';
    result += numberToWordsPtBr(decimalPart, 'm') + (decimalPart === 1 ? ' quilo' : ' quilos');
  }

  return (result || 'zero toneladas').toUpperCase();
};

/**
 * Encontra a carga associada a uma oferta de frete,
 * seja pelo offer.cargoId direto, pelo histórico de logs (Carga #... criada a partir da oferta),
 * ou por dados equivalentes.
 */
export const getMatchedCargo = (offer: FreightOffer, cargos?: Cargo[]): Cargo | null => {
  if (!offer || !cargos || cargos.length === 0) return null;

  // 1. Associação direta via offer.cargoId
  if (offer.cargoId) {
    const directMatch = cargos.find(c => 
      c.id === offer.cargoId || 
      String(c.sequenceId) === offer.cargoId || 
      formatId(c.sequenceId, 'CRG') === offer.cargoId
    );
    if (directMatch) return directMatch;
  }

  // 2. Associação através do histórico de logs da oferta (ex: "Carga #CRG-001 criada a partir da oferta.")
  if (offer.history && offer.history.length > 0) {
    for (let i = offer.history.length - 1; i >= 0; i--) {
      const log = offer.history[i];
      if (log.description && log.description.toLowerCase().includes('criada a partir da oferta')) {
        const match = log.description.match(/Carga\s+#?([^\s.]+)/i);
        if (match && match[1]) {
          const extractedRef = match[1].replace(/[.,]/g, '').trim();
          const logMatch = cargos.find(c => 
            c.id === extractedRef || 
            formatId(c.sequenceId, 'CRG') === extractedRef || 
            String(c.sequenceId) === extractedRef ||
            c.id.toLowerCase() === extractedRef.toLowerCase()
          );
          if (logMatch) return logMatch;
        }
      }
    }
  }

  // 3. Fallback: Associação por dados equivalentes (cliente, produto, origem e destino)
  const isAceita = offer.status === 'Aceita' || offer.status === 'Contraproposta Aceita';
  if (isAceita) {
    const attrMatch = cargos.find(c =>
      c.clientId === offer.clientId &&
      c.productId === offer.productId &&
      c.origin === offer.origin &&
      c.destination === offer.destination &&
      c.status === CargoStatus.EmAndamento
    );
    if (attrMatch) return attrMatch;
  }

  return null;
};

export const hasDriverEffectiveShipment = (
  driverName?: string, 
  driverCpf?: string, 
  excludeShipmentId?: string,
  currentShipments: any[] = []
): boolean => {
  const cleanCurrentCpf = driverCpf ? driverCpf.replace(/\D/g, '') : '';
  const cleanCurrentName = driverName ? driverName.trim().toLowerCase() : '';

  if (!cleanCurrentCpf && !cleanCurrentName) return false;

  const effectiveStatuses = [
    'Ag. Nota',
    'Ag. Adiantamento',
    'Ag. Agendamento',
    'Ag. Descarga',
    'Ag. Saldo',
    'Finalizado',
  ];

  return currentShipments.some(s => {
    if (s.id === excludeShipmentId) return false;
    if (s.status === 'Cancelado') return false;

    const sCpf = s.driverCpf ? s.driverCpf.replace(/\D/g, '') : '';
    const sName = s.driverName ? s.driverName.trim().toLowerCase() : '';

    const isSameDriver = (cleanCurrentCpf && sCpf && cleanCurrentCpf === sCpf) || 
                         (cleanCurrentName && sName && cleanCurrentName === sName);

    if (!isSameDriver) return false;

    const isEffectiveStatus = effectiveStatuses.includes(s.status);
    const hasEffectiveHistory = s.statusHistory?.some((h: any) => 
      h.status === 'Ag. Nota' || 
      h.status === 'Finalizado'
    );

    return isEffectiveStatus || !!hasEffectiveHistory;
  });
};
export const hasVehicleEffectiveShipment = (
  horsePlate?: string,
  excludeShipmentId?: string,
  currentShipments: any[] = []
): boolean => {
  const cleanPlate = (horsePlate || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!cleanPlate) return false;

  const effectiveStatuses = [
    'Ag. Nota',
    'Ag. Adiantamento',
    'Ag. Agendamento',
    'Ag. Descarga',
    'Ag. Saldo',
    'Finalizado',
  ];

  return currentShipments.some(s => {
    if (s.id === excludeShipmentId) return false;
    if (s.status === 'Cancelado') return false;

    const sPlate = (s.horsePlate || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (sPlate !== cleanPlate) return false;

    const isEffectiveStatus = effectiveStatuses.includes(s.status);
    const hasEffectiveHistory = s.statusHistory?.some((h: any) => 
      h.status === 'Ag. Nota' || 
      h.status === 'Finalizado'
    );

    return isEffectiveStatus || !!hasEffectiveHistory;
  });
};

// ==========================================
// UTILITÁRIOS FINANCEIROS, CT-E, CIOT E PERÍODOS
// ==========================================

export const findCargoById = (cargos?: Cargo[] | null, cargoId?: string | number | null): Cargo | undefined => {
  if (!cargoId || !cargos || cargos.length === 0) return undefined;
  const strId = String(cargoId).trim();
  const cleanNum = strId.replace(/\D/g, '');
  return cargos.find(c =>
    c.id === strId ||
    String(c.id).toLowerCase() === strId.toLowerCase() ||
    (c.sequenceId !== undefined && c.sequenceId !== null && String(c.sequenceId) === strId) ||
    (cleanNum && c.sequenceId !== undefined && c.sequenceId !== null && String(c.sequenceId) === cleanNum) ||
    (c.sequenceId !== undefined && c.sequenceId !== null && `crg-${c.sequenceId}` === strId.toLowerCase())
  );
};

export const findProductForCargo = (products?: Product[] | null, cargo?: Cargo | null): Product | undefined => {
  if (!cargo || !products || products.length === 0) return undefined;
  const prodId = cargo.productId ? String(cargo.productId).trim() : '';
  if (!prodId) return undefined;
  return products.find(p =>
    p.id === prodId ||
    String(p.id).toLowerCase() === prodId.toLowerCase() ||
    (p.name && p.name.trim().toLowerCase() === prodId.toLowerCase())
  );
};

export function isCteApplicableForStatus(status?: string | null): boolean {
  if (!status) return true;
  const nonCteStatuses = [
    'Pendente',
    'Pré-cadastro',
    'Ag. Cadastro',
    'Ag. Seguradora',
    'Ag. Carregamento',
    'Ag. Nota',
    'PreCadastro',
    'AguardandoSeguradora',
    'AguardandoCarregamento',
    'AguardandoNota',
    'Cancelado'
  ];
  return !nonCteStatuses.includes(status);
}

export function getShipmentCte(shipment?: { status?: any; cteNumber?: string; documents?: any } | null): string {
  if (!shipment) return '-';
  if (shipment.status && !isCteApplicableForStatus(shipment.status)) return '-';

  const cancelledNumbers: string[] = [];
  if (Array.isArray(shipment.documents?.cancelled_ctes)) {
    for (const c of shipment.documents.cancelled_ctes) {
      const numStr = String(c?.cteNumber || '').trim();
      if (numStr && !cancelledNumbers.includes(numStr)) {
        cancelledNumbers.push(numStr);
      }
    }
  }

  let directNum = '';
  if (shipment.cteNumber && typeof shipment.cteNumber === 'string' && shipment.cteNumber.trim() !== '') {
    directNum = shipment.cteNumber.trim();
  } else if (shipment.documents?.cte_number && String(shipment.documents.cte_number).trim() !== '') {
    directNum = String(shipment.documents.cte_number).trim();
  }

  if (directNum && directNum.includes('/')) return directNum;

  if (cancelledNumbers.length > 0) {
    const allNums = [...cancelledNumbers];
    if (directNum && !allNums.includes(directNum)) allNums.push(directNum);
    return allNums.join('/');
  }

  if (directNum) return directNum;

  const compNum = String(
    (shipment as any).complementarCteNumber ||
    shipment.documents?.complementar_cte_number ||
    shipment.documents?.complementarCteNumber ||
    ''
  ).trim();
  if (compNum && compNum !== '-') return compNum;

  const cteDocs =
    shipment.documents?.['CT-e'] ||
    shipment.documents?.['CT-E'] ||
    shipment.documents?.['cte'] ||
    shipment.documents?.['Cte'] ||
    shipment.documents?.['Documentação Fiscal'] ||
    shipment.documents?.['CT-e Complementar'];
  // Extrai número do nome do arquivo APENAS quando o nome traz explicitamente o número do DACTE/CT-e
  // (nunca extrai horários HHMMSS como CTe_PDF_20261223_194832.pdf nem índices sequenciais como CTE_1_CARLOS.pdf)
  const extractSafeFilenameCte = (rawItem: string): string | null => {
    const decoded = (() => {
      try { return decodeURIComponent(rawItem); } catch { return rawItem; }
    })();
    const fileName = decoded.split('/').pop()?.split('?')[0] || decoded;
    // Rejeita arquivos genéricos nomeados por data/hora (ex.: CTe_PDF_20261223_194832.pdf)
    if (/CTe[_-]?PDF[_-]?\d{8}[_-]\d{6}/i.test(fileName)) return null;
    // Rejeita arquivos nomeados por ordem sequencial + motorista (ex.: CTE_1_CARLOS.pdf, CTE_7_CARLOS.pdf)
    if (/(?:^|_)CTE[_-]\d{1,2}[_-][A-ZÀ-Ú]/i.test(fileName)) return null;

    const cleanItem = fileName.replace(/CT[-_]?e_\d{10,14}_/i, '').replace(/DACTE_\d{10,14}_/i, '');
    // Chave de acesso 44 dígitos no nome do arquivo (modelo 57/67)
    const key44 = cleanItem.match(/(\d{44})/);
    if (key44 && (key44[1].slice(20, 22) === '57' || key44[1].slice(20, 22) === '67')) {
      const numFromKey = key44[1].slice(25, 34).replace(/^0+/, '');
      if (numFromKey) return numFromKey;
    }

    const match = cleanItem.match(/DACTE[_-]?0*(\d{3,9})(?!\d)/i) ||
                  cleanItem.match(/(?:^|_)CTE[_-]0*(\d{3,9})\.(?:pdf|xml)$/i);
    if (match && match[1]) {
      const numStr = match[1];
      if (!numStr.startsWith('178') && !numStr.startsWith('179')) return numStr;
    }
    return null;
  };

  if (Array.isArray(cteDocs) && cteDocs.length > 0) {
    const extractedList: string[] = [];
    for (const item of cteDocs) {
      if (typeof item === 'string') {
        const numStr = extractSafeFilenameCte(item);
        if (numStr && !extractedList.includes(numStr)) {
          extractedList.push(numStr);
        }
      }
    }
    if (extractedList.length > 0) return extractedList.join('/');
  } else if (typeof cteDocs === 'string' && cteDocs.trim() !== '') {
    const numStr = extractSafeFilenameCte(cteDocs);
    if (numStr) return numStr;
  }

  return '-';
}

export function hasCteAttached(shipment?: { cteNumber?: string; documents?: any; status?: any } | null): boolean {
  if (!shipment) return false;
  if (shipment.cteNumber && typeof shipment.cteNumber === 'string' && shipment.cteNumber.trim() !== '' && shipment.cteNumber.trim() !== '-') {
    return true;
  }
  if (shipment.documents?.cte_number && String(shipment.documents.cte_number).trim() !== '' && String(shipment.documents.cte_number).trim() !== '-') {
    return true;
  }
  const docs = shipment.documents;
  if (docs && typeof docs === 'object') {
    for (const [key, val] of Object.entries(docs)) {
      if (/ct[-_]?e|documentação fiscal/i.test(key)) {
        if (Array.isArray(val) && val.length > 0) return true;
        if (typeof val === 'string' && val.trim() !== '') return true;
      }
    }
  }
  const cteNum = getShipmentCte(shipment);
  return Boolean(cteNum && cteNum !== '-');
}

export function isShipmentFaturado(shipment?: { status?: any; cteNumber?: string; documents?: any } | null): boolean {
  if (!shipment) return false;
  const statusStr = String(shipment.status || '');
  if (shipment.status === ShipmentStatus.Cancelado || statusStr === 'Cancelado') return false;
  if (!isCteApplicableForStatus(shipment.status)) return false;
  const cteNum = getShipmentCte(shipment);
  return (cteNum !== '-' && cteNum.trim() !== '') || hasCteAttached(shipment);
}

export const getShipmentCteNumber = getShipmentCte;

export function getShipmentCteRemetente(shipment?: { documents?: any; [key: string]: any } | null, cargo?: any): string {
  if (!shipment) return '-';
  const docs = shipment.documents;
  if (docs && typeof docs === 'object') {
    const docRem =
      docs.cte_remetente ||
      docs.remetente_cte ||
      docs.cte_remetente_nome ||
      docs.remetente_nome ||
      docs.remetente?.razaoSocial ||
      docs.remetente?.xNome ||
      docs.remetente ||
      docs.cteRemetente ||
      docs.senderName;
    if (docRem && typeof docRem === 'string' && docRem.trim() && docRem !== '-') {
      return docRem.trim().toUpperCase();
    }
  }
  const directRem = (shipment as any).cteRemetente || (shipment as any).cte_remetente || (shipment as any).remetente;
  if (directRem && typeof directRem === 'string' && directRem.trim() && directRem !== '-') {
    return directRem.trim().toUpperCase();
  }
  if (cargo) {
    const cargoRem = cargo.originLocation || cargo.loadingCompany || cargo.remetente || cargo.sender;
    if (cargoRem && typeof cargoRem === 'string' && cargoRem.trim()) {
      return cargoRem.trim().toUpperCase();
    }
  }
  return '-';
}

export function getShipmentCiotNumber(shipment?: { id?: string; ciot?: string; ciotNumber?: string; documents?: any } | null): string {
  if (!shipment) return '-';
  const sId = shipment.id ? String(shipment.id).trim().toUpperCase() : '';
  const isInvalid = (val: any) => {
    if (!val || typeof val !== 'string') return true;
    const trimmed = val.trim();
    if (!trimmed || trimmed === '-' || trimmed === 'N/A' || trimmed === 'null' || trimmed === 'undefined') return true;
    if (sId && trimmed.toUpperCase() === sId) return true;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:') || trimmed.startsWith('/')) return true;
    return false;
  };
  const normalizeCiot = (val: any): string => {
    if (isInvalid(val)) return '-';
    const clean = String(val).trim();
    if (clean.includes('/')) {
      const parts = clean.split('/');
      const prefix = parts[0].trim();
      const suffix = parts.slice(1).join('/').trim();
      return suffix ? `${prefix}/${suffix}` : prefix;
    }
    const digits = clean.replace(/\D/g, '');
    if (digits.length === 16) return `${digits.slice(0, 12)}/${digits.slice(12)}`;
    return clean;
  };

  const docs = shipment.documents;
  const explicitCandidates: string[] = [];
  const docCandidates: string[] = [];

  if (!isInvalid(shipment.ciotNumber)) explicitCandidates.push(String(shipment.ciotNumber).trim());
  if (!isInvalid(shipment.ciot)) explicitCandidates.push(String(shipment.ciot).trim());
  if (!isInvalid((shipment as any).ciot_number)) explicitCandidates.push(String((shipment as any).ciot_number).trim());

  if (docs && typeof docs === 'object') {
    for (const k of ['ciot_number', 'ciotNumber', 'ciot', 'CIOT', 'mdfe_ciot', 'ciot_mdfe', 'mdfeCiot']) {
      if (!isInvalid(docs[k])) docCandidates.push(String(docs[k]).trim());
    }
    for (const [key, val] of Object.entries(docs)) {
      if (/ciot|carta|contrato|pef/i.test(key)) {
        if (!isInvalid(val)) docCandidates.push(String(val).trim());
        const items = Array.isArray(val) ? val : (typeof val === 'string' ? [val] : []);
        for (const item of items) {
          if (typeof item === 'string') {
            const m = item.match(/(\d{3}\.\d{3}\.\d{3}\.\d{3}\/\d{4}|\d{12}\/\d{4}|\d{3}\.\d{3}\.\d{3}\.\d{3}|\b520\d{9,15}\b|\b\d{16}\b|\b\d{12}\b)/i);
            if (m && m[1] && (!sId || m[1].toUpperCase() !== sId)) docCandidates.push(m[1].trim());
          }
        }
      }
    }
  }

  const allCandidates = [...explicitCandidates, ...docCandidates];
  const candidateWithSlash = allCandidates.find(c => c.includes('/') || c.replace(/\D/g, '').length === 16);
  if (candidateWithSlash) return normalizeCiot(candidateWithSlash);
  if (explicitCandidates.length > 0) return normalizeCiot(explicitCandidates[0]);
  if (docCandidates.length > 0) return normalizeCiot(docCandidates[0]);
  return '-';
}

export function getShipmentCteEmissionDate(shipment?: { status?: any; cteEmissionDate?: string; documents?: any } | null): string | null {
  if (!shipment) return null;
  if (shipment.cteEmissionDate && typeof shipment.cteEmissionDate === 'string' && shipment.cteEmissionDate.trim() !== '' && shipment.cteEmissionDate.trim() !== '-') {
    return shipment.cteEmissionDate.trim();
  }
  const docs = shipment.documents;
  if (docs && typeof docs === 'object') {
    const directFields = [
      docs.cte_emission_date, docs.cteEmissionDate, docs.data_emissao, docs.dataEmissao,
      docs.data_hora_emissao, docs.dataHoraEmissao, docs.emission_date, docs.emissionDate, docs.dhEmi, docs.dEmi,
    ];
    for (const val of directFields) {
      if (val && typeof val === 'string' && val.trim() !== '' && val.trim() !== '-') return val.trim();
    }
  }
  if (shipment.status && !isCteApplicableForStatus(shipment.status) && !hasCteAttached(shipment as any)) return null;
  if (docs && typeof docs === 'object') {
    for (const [key, val] of Object.entries(docs)) {
      if (/ct[-_]?e|dacte/i.test(key)) {
        const items = Array.isArray(val) ? val : [val];
        for (const item of items) {
          if (typeof item === 'string') {
            const matchPt = item.match(/(?:^|\b|_)(\d{1,2})[-_.](\d{1,2})[-_.](\d{4})(?:[-_.\s]*(\d{1,2})[:_.](\d{2}))?/);
            if (matchPt) {
              const time = matchPt[4] ? ` ${matchPt[4].padStart(2, '0')}:${matchPt[5]}` : '';
              return `${matchPt[1].padStart(2, '0')}/${matchPt[2].padStart(2, '0')}/${matchPt[3]}${time}`;
            }
            const matchIso = item.match(/(?:^|\b|_)(\d{4})[-_.](\d{1,2})[-_.](\d{1,2})(?:[T\s_-]*(\d{1,2})[:_.](\d{2}))?/);
            if (matchIso) {
              const time = matchIso[4] ? ` ${matchIso[4].padStart(2, '0')}:${matchIso[5]}` : '';
              return `${matchIso[3].padStart(2, '0')}/${matchIso[2].padStart(2, '0')}/${matchIso[1]}${time}`;
            }
          }
        }
      }
    }
  }
  return null;
}

export function parseDateToYmd(dateStr?: string | null): string | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed || trimmed === '-' || trimmed === '0') return null;
  const dmy = trimmed.match(/(?:^|\b)(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const ymd = trimmed.match(/(?:^|\b)(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  const dmy2 = trimmed.match(/(?:^|\b)(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2})\b/);
  if (dmy2) {
    let year = parseInt(dmy2[3], 10);
    year = year > 50 ? 1900 + year : 2000 + year;
    return `${year}-${dmy2[2].padStart(2, '0')}-${dmy2[1].padStart(2, '0')}`;
  }
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
  return null;
}

export function getShipmentEffectiveDate(shipment?: { status?: any; cteEmissionDate?: string; documents?: any; statusHistory?: any[]; scheduledDate?: string; createdAt?: string } | null): string | null {
  if (!shipment) return null;
  // Segue a mesma regra do Relatório: data em que atingiu Ag. Nota (efetivação)
  const effectiveEntry = shipment.statusHistory?.find((h: any) =>
    h.status === 'AguardandoNota' || h.status === 'Ag. Nota' || h.status === 'Aguardando Nota'
  );
  if (effectiveEntry?.timestamp) {
    return parseDateToYmd(effectiveEntry.timestamp) || effectiveEntry.timestamp.substring(0, 10);
  }
  const effectiveStatuses = new Set([
    'AguardandoNota', 'Ag. Nota', 'Aguardando Nota',
    'AguardandoAdiantamento', 'Ag. Adiantamento',
    'AguardandoAgendamento', 'Ag. Agendamento',
    'AguardandoDescarga', 'Ag. Descarga',
    'AguardandoPagamentoSaldo', 'Ag. Saldo',
    'Finalizado',
  ]);
  if (shipment.status && effectiveStatuses.has(String(shipment.status)) && shipment.createdAt) {
    return parseDateToYmd(shipment.createdAt) || shipment.createdAt.substring(0, 10);
  }
  if (shipment.scheduledDate) {
    return parseDateToYmd(shipment.scheduledDate) || shipment.scheduledDate.substring(0, 10);
  }
  if (shipment.createdAt) return parseDateToYmd(shipment.createdAt) || shipment.createdAt.substring(0, 10);
  return null;
}

export function isStayForShipment(
  stay?: { shipmentId?: string; shipment_id?: string; plate?: string; driver?: string; invoice?: string; entryDate?: string; date?: string } | null,
  shipment?: { id?: string; orderId?: string; horsePlate?: string; driverName?: string; nfeNumber?: string; documents?: any; scheduledDate?: string; createdAt?: string } | null
): boolean {
  if (!stay || !shipment) return false;
  const stayShipmentId = stay.shipmentId || (stay as any).shipment_id;
  if (stayShipmentId && typeof stayShipmentId === 'string' && stayShipmentId.trim() !== '') {
    const cleanStayId = stayShipmentId.trim().toLowerCase();
    if (shipment.id && shipment.id.toLowerCase() === cleanStayId) return true;
    if (shipment.orderId && shipment.orderId.toLowerCase() === cleanStayId) return true;
    return false;
  }
  const stayPlate = stay.plate ? stay.plate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() : '';
  const sPlate = shipment.horsePlate ? shipment.horsePlate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() : '';
  if (stayPlate && sPlate && stayPlate === sPlate) {
    const stayYmd = parseDateToYmd(stay.entryDate || stay.date);
    const shipYmd = getShipmentEffectiveDate(shipment as any) || parseDateToYmd(shipment.scheduledDate) || parseDateToYmd(shipment.createdAt);
    if (stayYmd && shipYmd && stayYmd.substring(0, 7) !== shipYmd.substring(0, 7)) return false;
    if (stay.driver && shipment.driverName) {
      const d1 = stay.driver.toLowerCase().trim();
      const d2 = shipment.driverName.toLowerCase().trim();
      return d1.includes(d2) || d2.includes(d1) || d1.split(' ')[0] === d2.split(' ')[0];
    }
    return true;
  }
  return false;
}

export function findShipmentForStay<T extends { id?: string; orderId?: string; horsePlate?: string; driverName?: string; nfeNumber?: string; documents?: any; scheduledDate?: string; createdAt?: string }>(
  stay?: { shipmentId?: string; plate?: string; invoice?: string; driver?: string; date?: string } | null,
  shipments?: T[] | null
): T | null {
  if (!stay || !shipments || shipments.length === 0) return null;
  if (stay.shipmentId && typeof stay.shipmentId === 'string' && stay.shipmentId.trim() !== '') {
    const cleanId = stay.shipmentId.trim().toLowerCase();
    const directMatch = shipments.find(s => (s.id && s.id.toLowerCase() === cleanId) || (s.orderId && s.orderId.toLowerCase() === cleanId));
    if (directMatch) return directMatch;
  }
  const stayPlate = stay.plate ? stay.plate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() : '';
  if (stayPlate) {
    const matching = shipments.filter(s => (s.horsePlate || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() === stayPlate);
    if (matching.length === 1) return matching[0];
    if (matching.length > 1) return matching[0];
  }
  return null;
}

export function getStayEffectiveDate(
  stay?: { shipmentId?: string; plate?: string; invoice?: string; driver?: string; date?: string } | null,
  shipments?: any[] | null
): string | null {
  if (!stay) return null;
  if (shipments && shipments.length > 0) {
    const linked = findShipmentForStay(stay, shipments);
    if (linked) {
      const eff = getShipmentEffectiveDate(linked);
      if (eff) return eff;
    }
  }
  if (stay.date) return parseDateToYmd(stay.date) || String(stay.date).substring(0, 10);
  return null;
}

export function getCargoMapUrl(
  type: 'origin' | 'destination' | 'route',
  cargo?: {
    origin?: string;
    originLocation?: string;
    originMapLink?: string;
    originCoords?: { lat: number; lng: number };
    destination?: string;
    destinationLocation?: string;
    destinationMapLink?: string;
    destinationCoords?: { lat: number; lng: number };
  } | null
): string | null {
  if (!cargo) return null;
  if (type === 'origin') {
    if (cargo.originMapLink?.trim()) return cargo.originMapLink.trim();
    if (cargo.originCoords?.lat && cargo.originCoords?.lng) return `https://www.google.com/maps/search/?api=1&query=${cargo.originCoords.lat},${cargo.originCoords.lng}`;
    const q = [cargo.originLocation, cargo.origin].filter(Boolean).join(', ').trim();
    return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
  }
  if (type === 'destination') {
    if (cargo.destinationMapLink?.trim()) return cargo.destinationMapLink.trim();
    if (cargo.destinationCoords?.lat && cargo.destinationCoords?.lng) return `https://www.google.com/maps/search/?api=1&query=${cargo.destinationCoords.lat},${cargo.destinationCoords.lng}`;
    const q = [cargo.destinationLocation, cargo.destination].filter(Boolean).join(', ').trim();
    return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
  }
  const orig = cargo.originMapLink?.trim() || (cargo.originCoords?.lat ? `${cargo.originCoords.lat},${cargo.originCoords.lng}` : [cargo.originLocation, cargo.origin].filter(Boolean).join(', ').trim());
  const dest = cargo.destinationMapLink?.trim() || (cargo.destinationCoords?.lat ? `${cargo.destinationCoords.lat},${cargo.destinationCoords.lng}` : [cargo.destinationLocation, cargo.destination].filter(Boolean).join(', ').trim());
  return orig && dest ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(orig)}&destination=${encodeURIComponent(dest)}` : null;
}

export function normalizeWeightTonnage(raw: number | string | undefined | null): number {
  if (raw === undefined || raw === null || raw === '') return 0;
  const num = typeof raw === 'string' ? parseFloat(raw.replace(/[^\d.,]/g, '').replace(',', '.')) : Number(raw);
  if (isNaN(num) || num <= 0) return 0;
  let val = num;
  if (val >= 1000000) val = val / 1000000;
  else if (val >= 1000) val = val / 1000;
  return Number(val.toFixed(2));
}

export type FinancialPeriodFilter = 'hoje' | 'semana' | 'mes' | 'ano';
export type StandardPeriodFilter = 'todos' | 'ano' | 'hoje' | 'semana' | 'mes' | 'mes_anterior' | 'personalizado';

export interface FinancialDateRange {
  startDate: string;
  endDate: string;
}

export function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getFinancialPeriodRange(filter: FinancialPeriodFilter, refDate: Date = new Date()): FinancialDateRange {
  const y = refDate.getFullYear();
  const m = refDate.getMonth();
  const d = refDate.getDate();
  switch (filter) {
    case 'hoje': {
      const todayStr = toLocalYmd(refDate);
      return { startDate: todayStr, endDate: todayStr };
    }
    case 'semana': {
      const dayOfWeek = refDate.getDay();
      return { startDate: toLocalYmd(new Date(y, m, d - dayOfWeek)), endDate: toLocalYmd(new Date(y, m, d + (6 - dayOfWeek))) };
    }
    case 'mes':
      return { startDate: toLocalYmd(new Date(y, m, 1)), endDate: toLocalYmd(new Date(y, m + 1, 0)) };
    case 'ano':
      return { startDate: toLocalYmd(new Date(y, 0, 1)), endDate: toLocalYmd(new Date(y, 11, 31)) };
  }
}

export function getStandardPeriodRange(
  filter: StandardPeriodFilter,
  customStart?: string | null,
  customEnd?: string | null,
  refDate: Date = new Date()
): { startDate: string | null; endDate: string | null } {
  const y = refDate.getFullYear();
  const m = refDate.getMonth();
  switch (filter) {
    case 'todos':
      return { startDate: null, endDate: null };
    case 'mes_anterior':
      return { startDate: toLocalYmd(new Date(y, m - 1, 1)), endDate: toLocalYmd(new Date(y, m, 0)) };
    case 'personalizado':
      return { startDate: customStart || null, endDate: customEnd || null };
    case 'hoje':
    case 'semana':
    case 'mes':
    case 'ano':
      return getFinancialPeriodRange(filter, refDate);
  }
}

export {
  COMMISSION_ELIGIBLE_STATUSES,
  END_OF_MONTH_TRANSIT_STATUSES,
  getShipmentEffectiveYmd,
  isShipmentLoadedAtEndOfMonth,
  isShipmentEligibleByEndOfMonthException,
  isShipmentEligibleForCommission,
  canViewPredictedCommission,
  isShipmentPredictedForCommission,
} from './utils/financialCalculations';

