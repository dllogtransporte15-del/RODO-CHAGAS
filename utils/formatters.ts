import { VehicleSetType, VehicleBodyType } from '../types';

export const formatCPF = (value: string): string => {
  const numeric = (value || '').replace(/\D/g, '').slice(0, 11);
  if (numeric.length <= 3) return numeric;
  if (numeric.length <= 6) return `${numeric.slice(0, 3)}.${numeric.slice(3)}`;
  if (numeric.length <= 9) return `${numeric.slice(0, 3)}.${numeric.slice(3, 6)}.${numeric.slice(6)}`;
  return `${numeric.slice(0, 3)}.${numeric.slice(3, 6)}.${numeric.slice(6, 9)}-${numeric.slice(9)}`;
};

export const formatPhone = (value: string): string => {
  const numeric = value.replace(/\D/g, '').slice(0, 11);
  if (numeric.length === 0) return '';
  if (numeric.length <= 2) return `(${numeric}`;
  if (numeric.length <= 6) return `(${numeric.slice(0, 2)}) ${numeric.slice(2)}`;
  if (numeric.length <= 10) return `(${numeric.slice(0, 2)}) ${numeric.slice(2, 6)}-${numeric.slice(6)}`;
  return `(${numeric.slice(0, 2)}) ${numeric.slice(2, 7)}-${numeric.slice(7)}`;
};

export const formatName = (value: string): string => {
  const prepositions = ['da', 'de', 'do', 'dos', 'das', 'e'];
  return value
    .split(' ')
    .map((word, index) => {
      if (word.length === 0) return '';
      const lower = word.toLowerCase();
      if (index > 0 && prepositions.includes(lower)) {
        return lower;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
};

import { formatCityState, validateCityFormat, isValidCity, BRAZILIAN_UFS } from './cityUtils';
export { formatCityState, validateCityFormat, isValidCity, BRAZILIAN_UFS };
export type { BrazilianUF, CityValidationResult } from './cityUtils';

export const formatCpfCnpj = (value: string): string => {
  const numeric = (value || '').replace(/\D/g, '').slice(0, 14);
  if (numeric.length <= 11) {
    return formatCPF(numeric);
  }
  if (numeric.length <= 12) {
    return `${numeric.slice(0, 2)}.${numeric.slice(2, 5)}.${numeric.slice(5, 8)}/${numeric.slice(8)}`;
  }
  return `${numeric.slice(0, 2)}.${numeric.slice(2, 5)}.${numeric.slice(5, 8)}/${numeric.slice(8, 12)}-${numeric.slice(12)}`;
};

import { cleanOrShortenLocationInput } from './locationUtils';
export * from './locationUtils';

export const autoFormatInput = (name: string, value: string): string => {
  if (!value) return value;
  
  const lowerName = name.toLowerCase();
  
  if (lowerName.includes('location') || lowerName.includes('maplink')) {
    return cleanOrShortenLocationInput(value);
  }

  if (lowerName === 'cpf' || lowerName === 'drivercpf' || lowerName === 'ownercpf') {
    return formatCPF(value);
  }
  if (lowerName.includes('cpfcnpj') || lowerName.includes('cnpj')) {
    return formatCpfCnpj(value);
  }
  if (lowerName.includes('phone') || lowerName.includes('telefone')) {
    return formatPhone(value);
  }
  if (lowerName.includes('origem') || lowerName.includes('destino') || lowerName.includes('origin') || lowerName.includes('destination') || lowerName === 'city') {
    // If user pasted a link into origin/destination by accident, don't format as city/state
    if (value.includes('http://') || value.includes('https://') || value.includes('google.com') || value.includes('maps.')) {
      return cleanOrShortenLocationInput(value);
    }
    return formatCityState(value);
  }
  return value;
};

export const VEHICLE_SET_TYPE_ORDER: VehicleSetType[] = Object.values(VehicleSetType);

const LEGACY_VEHICLE_SET_TYPE_MAP: Record<string, VehicleSetType> = {
  'caminhão truck': VehicleSetType.Truck,
  'caminhao truck': VehicleSetType.Truck,
  'truck': VehicleSetType.Truck,
  'truck (3 eixos)': VehicleSetType.Truck,
  'truck (3 eixos - 14 ton)': VehicleSetType.Truck,

  'bitruck': VehicleSetType.Bitruck,
  'bitruck (4 eixos)': VehicleSetType.Bitruck,
  'bitruck (4 eixos - 20 ton)': VehicleSetType.Bitruck,

  'ls simples': VehicleSetType.LSSimples,
  'ls simples (5 eixos)': VehicleSetType.LSSimples,
  'ls simples (5 eixos - 26,5 ton)': VehicleSetType.LSSimples,

  'ls trucada': VehicleSetType.LSTrucada,
  'ls trucada (6 eixos)': VehicleSetType.LSTrucada,
  'ls trucada (6 eixos - 32 ton)': VehicleSetType.LSTrucada,

  'vanderleia': VehicleSetType.Vanderleia,
  'vanderléia': VehicleSetType.Vanderleia,
  'vanderleia (6 eixos)': VehicleSetType.Vanderleia,
  'vanderléia (6 eixos)': VehicleSetType.Vanderleia,
  'vanderleia (6 eixos - 34 ton)': VehicleSetType.Vanderleia,
  'vanderléia (6 eixos - 34 ton)': VehicleSetType.Vanderleia,

  'bitrem 7e': VehicleSetType.Bitrem7e,
  'bitrem (7 eixos)': VehicleSetType.Bitrem7e,
  'bitrem (7 eixos - 38 ton)': VehicleSetType.Bitrem7e,

  'bitrem 8e': VehicleSetType.Bitrem8e,
  'bitrem (8 eixos)': VehicleSetType.Bitrem8e,
  'bitrem (8 eixos - 44 ton)': VehicleSetType.Bitrem8e,

  'cavalo 4e': VehicleSetType.Cavalo4e,
  'cavalo 4e (7 eixos)': VehicleSetType.Cavalo4e,
  'cavalo 4e (7 eixos - 38 ton)': VehicleSetType.Cavalo4e,

  'carreta 4e': VehicleSetType.Carreta4e,
  'carreta 4e (7 eixos)': VehicleSetType.Carreta4e,
  'carreta 4e (7 eixos - 40 ton)': VehicleSetType.Carreta4e,

  'rodotrem (3x3)': VehicleSetType.Rodotrem3x3,
  'rodotrem (3x3) (9 eixos)': VehicleSetType.Rodotrem3x3,
  'rodotrem (3x3) (9 eixos - 50 ton)': VehicleSetType.Rodotrem3x3,

  'rodotrem': VehicleSetType.Rodotrem,
  'rodotrem (9 eixos)': VehicleSetType.Rodotrem,
  'rodotrem (9 eixos - 50 ton)': VehicleSetType.Rodotrem,
};

export const normalizeVehicleSetType = (value?: string | null): VehicleSetType | undefined => {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if ((VEHICLE_SET_TYPE_ORDER as string[]).includes(trimmed)) {
    return trimmed as VehicleSetType;
  }
  const key = trimmed.toLowerCase();
  if (LEGACY_VEHICLE_SET_TYPE_MAP[key]) {
    return LEGACY_VEHICLE_SET_TYPE_MAP[key];
  }
  return trimmed as VehicleSetType;
};

export const sortAllowedVehicleTypes = <T extends { setType: VehicleSetType; bodyTypes: VehicleBodyType[] }>(
  allowed?: T[]
): T[] | undefined => {
  if (!allowed) return allowed;
  const orderMap = new Map<string, number>(VEHICLE_SET_TYPE_ORDER.map((v, idx) => [v, idx]));
  return [...allowed].sort((a, b) => {
    const idxA = orderMap.has(a.setType) ? orderMap.get(a.setType)! : Number.MAX_SAFE_INTEGER;
    const idxB = orderMap.has(b.setType) ? orderMap.get(b.setType)! : Number.MAX_SAFE_INTEGER;
    return idxA - idxB;
  });
};

export const normalizeAllowedVehicleTypes = (
  allowed?: { setType: string; bodyTypes: VehicleBodyType[] }[] | null
): { setType: VehicleSetType; bodyTypes: VehicleBodyType[] }[] | undefined => {
  if (!allowed || !Array.isArray(allowed)) return undefined;
  const merged = new Map<VehicleSetType, Set<VehicleBodyType>>();
  for (const item of allowed) {
    const normalized = normalizeVehicleSetType(item?.setType);
    if (!normalized) continue;
    if (!merged.has(normalized)) {
      merged.set(normalized, new Set());
    }
    const bodySet = merged.get(normalized)!;
    for (const bt of item.bodyTypes || []) {
      bodySet.add(bt);
    }
  }
  const result = Array.from(merged.entries()).map(([setType, bodySet]) => ({
    setType,
    bodyTypes: Array.from(bodySet),
  }));
  return sortAllowedVehicleTypes(result);
};

export const FRETEBRAS_VEHICLE_MAP: Record<string, string | null> = {
  [VehicleSetType.Truck]: 'TRUCK',
  [VehicleSetType.Bitruck]: 'BITRUCK',
  [VehicleSetType.LSSimples]: 'CARRETA',
  [VehicleSetType.LSTrucada]: 'CARRETA LS',
  [VehicleSetType.Vanderleia]: 'VANDERLÉIA',
  [VehicleSetType.Bitrem7e]: 'BITREM',
  [VehicleSetType.Bitrem8e]: 'BITRENZÃO',
  [VehicleSetType.Cavalo4e]: 'BITREM',
  [VehicleSetType.Carreta4e]: 'CARRETA 4º EIXO',
  [VehicleSetType.Rodotrem3x3]: 'BITRENZÃO',
  [VehicleSetType.Rodotrem]: 'RODOTREM',
};

export const formatFretebrasVehicleTypes = (allowed?: { setType: string }[]): string => {
  if (!allowed || allowed.length === 0) return '';
  const orderMap = new Map<string, number>(VEHICLE_SET_TYPE_ORDER.map((v, idx) => [v, idx]));
  const normalizedList = allowed
    .map(t => normalizeVehicleSetType(t.setType) || t.setType)
    .sort((a, b) => {
      const idxA = orderMap.has(a) ? orderMap.get(a)! : Number.MAX_SAFE_INTEGER;
      const idxB = orderMap.has(b) ? orderMap.get(b)! : Number.MAX_SAFE_INTEGER;
      return idxA - idxB;
    });

  const mapped = normalizedList
    .map(typeStr => {
      if (Object.prototype.hasOwnProperty.call(FRETEBRAS_VEHICLE_MAP, typeStr)) {
        return FRETEBRAS_VEHICLE_MAP[typeStr];
      }
      return typeStr;
    })
    .filter((t): t is string => t !== null && t !== undefined && t !== '');

  return [...new Set(mapped)].join(', ');
};

export const isValidCPF = (cpf: string, strict: boolean = false): boolean => {
  const clean = (cpf || '').replace(/\D/g, '');
  if (clean.length !== 11) return false;
  // Rejeita sequências com todos os dígitos repetidos (ex: 111.111.111-11, 000.000.000-00)
  if (/^(\d)\1{10}$/.test(clean)) return false;

  if (strict) {
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += parseInt(clean.charAt(i), 10) * (10 - i);
    }
    let rev = (sum * 10) % 11;
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== parseInt(clean.charAt(9), 10)) return false;

    sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += parseInt(clean.charAt(i), 10) * (11 - i);
    }
    rev = (sum * 10) % 11;
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== parseInt(clean.charAt(10), 10)) return false;
  }

  return true;
};

export const isValidCNPJ = (cnpj: string, strict: boolean = false): boolean => {
  const clean = (cnpj || '').replace(/\D/g, '');
  if (clean.length !== 14) return false;
  // Rejeita sequências com todos os dígitos repetidos
  if (/^(\d)\1{13}$/.test(clean)) return false;

  if (strict) {
    const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      sum += parseInt(clean.charAt(i), 10) * weights1[i];
    }
    let rev = sum % 11;
    const digit1 = rev < 2 ? 0 : 11 - rev;
    if (digit1 !== parseInt(clean.charAt(12), 10)) return false;

    const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    sum = 0;
    for (let i = 0; i < 13; i++) {
      sum += parseInt(clean.charAt(i), 10) * weights2[i];
    }
    rev = sum % 11;
    const digit2 = rev < 2 ? 0 : 11 - rev;
    if (digit2 !== parseInt(clean.charAt(13), 10)) return false;
  }

  return true;
};

export const isValidCpfCnpj = (val: string, strict: boolean = false): boolean => {
  const clean = (val || '').replace(/\D/g, '');
  if (clean.length === 11) return isValidCPF(clean, strict);
  if (clean.length === 14) return isValidCNPJ(clean, strict);
  return false;
};

export const isValidPlate = (plate: string): boolean => {
  const clean = plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length !== 7) return false;
  // Traditional (AAA9999) or Mercosul (AAA9A99)
  const traditionalRegex = /^[A-Z]{3}[0-9]{4}$/;
  const mercosulRegex = /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/;
  return traditionalRegex.test(clean) || mercosulRegex.test(clean);
};

export const formatPlate = (plate: string): string => {
  const clean = plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 7);
  if (clean.length <= 3) return clean;
  // If it matches traditional pattern format with hyphen: AAA-9999
  if (/^[A-Z]{3}[0-9]{1,4}$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  // Otherwise Mercosul (keep as AAA9A99 or formatted)
  return clean;
};



