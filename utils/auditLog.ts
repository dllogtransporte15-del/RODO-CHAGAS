import { supabase } from '../supabase';
import type { HistoryLog } from '../types';

export type AuditEntityType =
  | 'client'
  | 'owner'
  | 'driver'
  | 'vehicle'
  | 'product'
  | 'shipperReceiver'
  | 'branch'
  | 'stay'
  | 'quote';

export interface AuditHistoryEntry extends HistoryLog {
  userName?: string;
}

const LOCAL_STORAGE_KEY = 'rodo_entity_audit_logs';
const AUDIT_ROW_ID = 2;

let memoryCache: Record<string, AuditHistoryEntry[]> | null = null;
let hasLoadedFromDb = false;

function readLocalCache(): Record<string, AuditHistoryEntry[]> {
  if (memoryCache) return memoryCache;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      memoryCache = JSON.parse(raw);
      return memoryCache!;
    }
  } catch {}
  memoryCache = {};
  return memoryCache;
}

function writeLocalCache(map: Record<string, AuditHistoryEntry[]>) {
  memoryCache = map;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function getAuditKey(entityType: AuditEntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

export function getEntityAuditLogs(entityType: AuditEntityType, entityId: string): AuditHistoryEntry[] {
  if (!entityId) return [];
  const map = readLocalCache();
  return map[getAuditKey(entityType, entityId)] || [];
}

export async function loadAuditLogs(force = false): Promise<Record<string, AuditHistoryEntry[]>> {
  if (hasLoadedFromDb && !force && memoryCache) {
    return memoryCache;
  }
  try {
    const { data, error } = await supabase
      .from('profile_permissions')
      .select('permissions')
      .eq('id', AUDIT_ROW_ID)
      .maybeSingle();

    if (!error && data && typeof data.permissions === 'object' && data.permissions) {
      const remoteMap = data.permissions as Record<string, AuditHistoryEntry[]>;
      const localMap = readLocalCache();
      // Merge remote + local keeping unique entries sorted newest first
      const merged: Record<string, AuditHistoryEntry[]> = { ...remoteMap };
      for (const [key, localEntries] of Object.entries(localMap)) {
        const remoteEntries = merged[key] || [];
        const byId = new Map<string, AuditHistoryEntry>();
        [...remoteEntries, ...localEntries].forEach(item => {
          if (item?.id) byId.set(item.id, item);
        });
        merged[key] = Array.from(byId.values())
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
          .slice(0, 100);
      }
      writeLocalCache(merged);
      hasLoadedFromDb = true;
      return merged;
    }
  } catch (err) {
    console.warn('[auditLog] Falha ao carregar logs do Supabase:', err);
  }
  return readLocalCache();
}

export async function recordEntityAuditLog(
  entityType: AuditEntityType,
  entityId: string,
  userId: string,
  description: string,
  userName?: string
): Promise<AuditHistoryEntry[]> {
  if (!entityId) return [];
  const map = await loadAuditLogs();
  const key = getAuditKey(entityType, entityId);
  const existing = map[key] || [];
  const entry: AuditHistoryEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: userId || 'system',
    userName,
    description,
  };
  const updatedList = [entry, ...existing].slice(0, 100);
  const nextMap = { ...map, [key]: updatedList };
  writeLocalCache(nextMap);

  try {
    await supabase.from('profile_permissions').upsert({ id: AUDIT_ROW_ID, permissions: nextMap });
  } catch (err) {
    console.warn('[auditLog] Falha ao persistir log no Supabase:', err);
  }
  return updatedList;
}

export function describeObjectDiff(
  prevObj: Record<string, any> | undefined,
  nextObj: Record<string, any>,
  fieldLabels: Record<string, string>,
  createLabel = 'Cadastro criado no sistema.'
): string {
  if (!prevObj) return createLabel;
  const changes: string[] = [];
  for (const [field, label] of Object.entries(fieldLabels)) {
    const oldVal = prevObj[field] ?? '';
    const newVal = nextObj[field] ?? '';
    if (String(oldVal) !== String(newVal)) {
      changes.push(`${label} alterado de "${oldVal || 'N/A'}" para "${newVal || 'N/A'}".`);
    }
  }
  return changes.length > 0 ? changes.join(' ') : 'Registro atualizado.';
}
