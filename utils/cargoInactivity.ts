import type { Cargo } from '../types';
import { CargoStatus } from '../types';

export const CARGO_INACTIVITY_LIMIT_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toLocalDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseDateSafe(input?: string | null): Date | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  // Datas no formato YYYY-MM-DD (dailySchedule) devem ser interpretadas no calendário local
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(trimmed);
  return isNaN(dt.getTime()) ? null : toLocalDayStart(dt);
}

/**
 * Retorna a data da última atividade relacionada à programação da carga:
 * - Data de criação da carga
 * - Maior data cadastrada em `dailySchedule`
 * - Último registro no histórico de adição de programação ou reativação da carga
 */
export function getCargoLastScheduleActivityDate(cargo: Cargo): Date | null {
  let latest: Date | null = parseDateSafe(cargo.createdAt);

  if (Array.isArray(cargo.dailySchedule)) {
    for (const entry of cargo.dailySchedule) {
      const entryDate = parseDateSafe(entry?.date);
      if (entryDate && (!latest || entryDate.getTime() > latest.getTime())) {
        latest = entryDate;
      }
    }
  }

  if (Array.isArray(cargo.history)) {
    for (const log of cargo.history) {
      if (!log || (typeof log.id === 'string' && log.id.startsWith('auto_close_'))) continue;
      const desc = (log.description || '').toLowerCase();
      if (desc.includes('finalizada automaticamente')) continue;

      const isReactivation = desc.includes('reativada');
      const isScheduleAdded =
        (desc.includes('agenda diária') ||
          desc.includes('agenda diaria') ||
          desc.includes('programação') ||
          desc.includes('programacao')) &&
        !desc.includes('para "vazio"');

      if (isReactivation || isScheduleAdded) {
        const logDate = parseDateSafe(log.timestamp);
        if (logDate && (!latest || logDate.getTime() > latest.getTime())) {
          latest = logDate;
        }
      }
    }
  }

  return latest;
}

/**
 * Retorna há quantos dias corridos a carga está sem nova programação.
 * Se houver programação futura (data >= hoje), retorna 0.
 */
export function getCargoInactivityDays(cargo: Cargo, referenceNow: Date = new Date()): number {
  const lastActivity = getCargoLastScheduleActivityDate(cargo);
  if (!lastActivity) return 0;
  const todayStart = toLocalDayStart(referenceNow);
  const diffDays = Math.floor((todayStart.getTime() - lastActivity.getTime()) / MS_PER_DAY);
  return Math.max(0, diffDays);
}

/**
 * Verifica se a carga completou 30 dias de inatividade (sem adição de programação)
 * e deve ser finalizada automaticamente.
 */
export function isCargoInactiveForAutoClose(cargo: Cargo, referenceNow: Date = new Date()): boolean {
  if (cargo.status === CargoStatus.Fechada) return false;
  return getCargoInactivityDays(cargo, referenceNow) >= CARGO_INACTIVITY_LIMIT_DAYS;
}

/**
 * Retorna a carga atualizada com status "Fechada" e registro no histórico.
 */
export function buildAutoClosedCargo(cargo: Cargo, referenceNow: Date = new Date()): Cargo {
  const days = getCargoInactivityDays(cargo, referenceNow);
  return {
    ...cargo,
    status: CargoStatus.Fechada,
    history: [
      ...(cargo.history || []),
      {
        id: `auto_close_${referenceNow.getTime()}_${cargo.id}`,
        userId: 'system',
        timestamp: referenceNow.toISOString(),
        description: `Carga finalizada automaticamente por ${days} dias de inatividade (sem adição de programação nos últimos ${CARGO_INACTIVITY_LIMIT_DAYS} dias).`,
      },
    ],
  };
}
