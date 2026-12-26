
import { useState, useCallback, useEffect, useRef } from 'react';
import { supabase } from '../supabase';
import type { 
  User, Client, Owner, Driver, Vehicle, Product, Cargo, Shipment, Ticket,
  ProfilePermissions, ShipmentLock, Branch, FreightOffer
} from '../types';
import { ShipmentStatus } from '../types';
import { INITIAL_PERMISSIONS } from '../auth';
import { 
  fetchClients, fetchOwners, fetchDrivers, fetchVehicles, fetchProducts,
  fetchCargos, fetchActiveCargos, fetchClosedCargos,
  fetchShipments, fetchActiveAndRecentShipments, fetchOlderHistoricalShipments,
  fetchUsers, fetchTickets, fetchProfilePermissions,
  fetchAppSettings, fetchShipmentLocks, fetchBranches, fetchFreightOffers,
  toClient, toOwner, toDriver, toVehicle, toProduct, toCargo, toShipment,
  toUser, toTicket, toBranch, toFreightOffer, upsertManyCargos
} from '../lib/db';
import { getAllToolStays, StayRecord } from '../utils/toolStorage';
import { isCargoInactiveForAutoClose, buildAutoClosedCargo } from '../utils/cargoInactivity';

// ─── Module-level helpers (accessible from both loadAllData and realtime handler) ───

function getMaxId(items: any[], startOffset: number): number {
  if (!items || items.length === 0) {
    return startOffset;
  }
  let maxNum = startOffset - 1;
  for (const item of items) {
    const idToCheck = item?.displayId || item?.id;
    if (idToCheck && typeof idToCheck === 'string') {
      const match = idToCheck.match(/-(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    }
  }
  return maxNum + 1;
}

function calculateNextIds(
  dbClients: any[], dbOwners: any[], dbDrivers: any[], dbVehicles: any[], 
  dbProducts: any[], dbShipments: any[], dbCargos: any[], dbUsers: any[], dbTickets: any[],
  dbBranches: any[], dbOffers: any[] = []
) {
  return {
    client: getMaxId(dbClients, 100),
    owner: getMaxId(dbOwners, 100),
    driver: getMaxId(dbDrivers, 100),
    vehicle: getMaxId(dbVehicles, 100),
    product: getMaxId(dbProducts, 100),
    shipment: getMaxId(dbShipments, 100),
    cargo: getMaxId(dbCargos, 100),
    user: getMaxId(dbUsers, 100),
    ticket: getMaxId(dbTickets, 1),
    branch: getMaxId(dbBranches, 10),
    freightOffer: getMaxId(dbOffers, 500),
    history: 9999,
  };
}

const LOADED_SHIPMENT_STATUSES = new Set<string>([
  ShipmentStatus.AguardandoDescarga,
  ShipmentStatus.AguardandoPagamentoSaldo,
  ShipmentStatus.Finalizado,
]);

// Sincronização O(C + S) — substitui o antigo cargos.map + shipments.filter O(C*S)
export function syncCargosWithShipments(cargosList: Cargo[], shipmentsList: Shipment[]): Cargo[] {
  const volumeByCargoId = new Map<string, { scheduled: number; loaded: number }>();

  for (const s of shipmentsList) {
    if (!s.cargoId || s.status === ShipmentStatus.Cancelado) continue;
    const tonnage = Number(s.shipmentTonnage) || 0;
    let agg = volumeByCargoId.get(s.cargoId);
    if (!agg) {
      agg = { scheduled: 0, loaded: 0 };
      volumeByCargoId.set(s.cargoId, agg);
    }
    agg.scheduled += tonnage;
    if (LOADED_SHIPMENT_STATUSES.has(s.status)) {
      agg.loaded += tonnage;
    }
  }

  let anyChanged = false;
  const next = cargosList.map(cargo => {
    const agg = volumeByCargoId.get(cargo.id);
    const scheduledVolume = agg ? agg.scheduled : 0;
    const loadedVolume = agg ? agg.loaded : 0;
    if (cargo.scheduledVolume === scheduledVolume && cargo.loadedVolume === loadedVolume) {
      return cargo;
    }
    anyChanged = true;
    return {
      ...cargo,
      scheduledVolume,
      loadedVolume,
    };
  });

  return anyChanged ? next : cargosList;
}

const RECENT_SHIPMENTS_WINDOW_DAYS = 60;
const getRecentCutoffIso = () =>
  new Date(Date.now() - RECENT_SHIPMENTS_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

// Tabelas gerenciadas por módulos próprios (com seus próprios canais Realtime) — nunca disparam recarga global
const IGNORED_REALTIME_TABLES = new Set([
  'whatsapp_messages_queue',
  'whatsapp_message_logs',
  'whatsapp_instances',
  'whatsapp_templates',
  'whatsapp_automation_rules',
  'financial_invoices',
  'financial_cost_centers',
  'financial_cost_types',
  'loading_orders',
  'tool_clients',
  'tool_quotes',
]);

// ─────────────────────────────────────────────

export function useDatabase(currentUser: User | null) {
  const [clients, setClients] = useState<Client[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [freightOffers, setFreightOffers] = useState<FreightOffer[]>([]);
  const [stays, setStays] = useState<StayRecord[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeLocks, setActiveLocks] = useState<ShipmentLock[]>([]);
  const [profilePermissions, setProfilePermissions] = useState<ProfilePermissions>(INITIAL_PERMISSIONS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  
  const [companyLogo, setCompanyLogo] = useState<string | null>(() => localStorage.getItem('rodochagas_companyLogo'));
  const [themeImage, setThemeImage] = useState<string | null>(() => localStorage.getItem('rodochagas_themeImage'));

  const [nextIds, setNextIds] = useState(() => {
    const saved = localStorage.getItem('rodochagas_nextIds');
    if (saved) return JSON.parse(saved);
    return { client: 100, owner: 100, driver: 100, vehicle: 100, product: 100, shipment: 100, cargo: 100, user: 100, ticket: 1, branch: 10, freightOffer: 1, history: 1000 };
  });

  const isAnyModalActiveRef = useRef(false);
  const recentLocalUpdatesRef = useRef<Map<string, { status: ShipmentStatus; timestamp: number }>>(new Map());
  const isAutoClosingCargosRef = useRef(false);
  const [autoClosedCargosInfo, setAutoClosedCargosInfo] = useState<{ count: number; timestamp: number } | null>(null);

  // Referências estáveis para evitar double-fetch quando verifySession() atualiza a referência do objeto currentUser
  const currentUserRef = useRef<User | null>(currentUser);
  currentUserRef.current = currentUser;
  const currentUserId = currentUser?.id ?? null;
  const currentUserProfile = currentUser?.profile ?? null;

  // Rastreia IDs tocados/excluídos por Realtime durante o carregamento de Fase 2 para nunca sobrescrever eventos ao vivo
  const loadGenerationRef = useRef(0);
  const realtimeTouchedRef = useRef<Record<string, Set<string>>>({});
  const realtimeDeletedRef = useRef<Record<string, Set<string>>>({});

  const markRealtimeTouched = useCallback((table: string, id?: string) => {
    if (!id) return;
    if (!realtimeTouchedRef.current[table]) realtimeTouchedRef.current[table] = new Set();
    realtimeTouchedRef.current[table].add(id);
  }, []);

  const markRealtimeDeleted = useCallback((table: string, id?: string) => {
    if (!id) return;
    if (!realtimeDeletedRef.current[table]) realtimeDeletedRef.current[table] = new Set();
    realtimeDeletedRef.current[table].add(id);
  }, []);

  const mergeWithRealtimeSafety = useCallback(<T extends { id: string }>(table: string, prev: T[], fetched: T[]): T[] => {
    const touched = realtimeTouchedRef.current[table];
    const deleted = realtimeDeletedRef.current[table];
    const prevById = new Map<string, T>(prev.map(item => [item.id, item]));
    const result: T[] = [];
    const includedIds = new Set<string>();

    // Preserva itens recém inseridos/atualizados por Realtime que ainda não existiam no snapshot fetched
    if (touched && touched.size > 0) {
      for (const item of prev) {
        if (touched.has(item.id) && !(deleted && deleted.has(item.id))) {
          result.push(item);
          includedIds.add(item.id);
        }
      }
    }

    for (const item of fetched) {
      if (!item?.id) continue;
      if (deleted && deleted.has(item.id)) continue;
      if (includedIds.has(item.id)) continue;
      if (touched && touched.has(item.id) && prevById.has(item.id)) {
        result.push(prevById.get(item.id)!);
      } else {
        result.push(item);
      }
      includedIds.add(item.id);
    }

    return result;
  }, []);

  const runAutoCloseInactiveCargos = useCallback(async (sourceCargos: Cargo[]): Promise<Cargo[]> => {
    const activeProfile = currentUserProfile;
    if (!currentUserId || activeProfile === 'Motorista' || activeProfile === 'Cliente') {
      return sourceCargos;
    }
    if (isAutoClosingCargosRef.current) return sourceCargos;

    const now = new Date();
    const inactiveCargos = sourceCargos.filter(c => isCargoInactiveForAutoClose(c, now));
    if (inactiveCargos.length === 0) return sourceCargos;

    const closedMap = new Map<string, Cargo>();
    for (const c of inactiveCargos) {
      closedMap.set(c.id, buildAutoClosedCargo(c, now));
    }

    const updatedCargos = sourceCargos.map(c => closedMap.get(c.id) || c);
    const closedList = Array.from(closedMap.values());

    isAutoClosingCargosRef.current = true;
    try {
      console.log(`[useDatabase] Finalizando automaticamente ${closedList.length} carga(s) com 30+ dias sem programação.`);
      await upsertManyCargos(closedList);
      setAutoClosedCargosInfo({ count: closedList.length, timestamp: Date.now() });
    } catch (err) {
      console.error('[useDatabase] Erro ao finalizar cargas inativas automaticamente:', err);
      return sourceCargos;
    } finally {
      isAutoClosingCargosRef.current = false;
    }

    return updatedCargos;
  }, [currentUserId, currentUserProfile]);

  const recordRecentShipmentUpdate = useCallback((id: string, status: ShipmentStatus) => {
    recentLocalUpdatesRef.current.set(id, { status, timestamp: Date.now() });
  }, []);

  // Sincronização leve em background (usada em visibilitychange / online / recuperação Realtime):
  // atualiza apenas dados ativos/recentes (~1 MB em < 1s) sem apagar o histórico já carregado nem travar a tela
  const syncActiveDelta = useCallback(async () => {
    if (!currentUserId) return;
    const isMotorista = currentUserProfile === 'Motorista';
    const cutoffIso = getRecentCutoffIso();

    try {
      const now = Date.now();
      const applyRecentLocalGuard = (fetched: Shipment[]) =>
        fetched.map(dbShip => {
          const recent = recentLocalUpdatesRef.current.get(dbShip.id);
          if (recent && (now - recent.timestamp < 30000) && dbShip.status !== recent.status) {
            const localShip = shipmentsRef.current.find(s => s.id === dbShip.id);
            if (localShip) {
              return { ...dbShip, ...localShip, status: recent.status };
            }
          }
          return dbShip;
        });

      if (isMotorista) {
        const [activeCargos, recentShipments, dbOffers] = await Promise.all([
          fetchActiveCargos(),
          fetchActiveAndRecentShipments(cutoffIso),
          fetchFreightOffers(),
        ]);

        const safeRecent = applyRecentLocalGuard(recentShipments);
        const recentMap = new Map(safeRecent.map(s => [s.id, s]));
        setShipments(prev => {
          const olderPreserved = prev.filter(s => !recentMap.has(s.id));
          const merged = [...safeRecent, ...olderPreserved];
          shipmentsRef.current = merged;
          setCargos(prevCargos => {
            const activeMap = new Map(activeCargos.map(c => [c.id, c]));
            const closedPreserved = prevCargos.filter(c => !activeMap.has(c.id));
            const synced = syncCargosWithShipments([...activeCargos, ...closedPreserved], merged);
            cargosRef.current = synced;
            return synced;
          });
          return merged;
        });
        setFreightOffers(dbOffers);
      } else {
        const [activeCargos, recentShipments, dbLocks, dbTickets, dbOffers, dbStays] = await Promise.all([
          fetchActiveCargos(),
          fetchActiveAndRecentShipments(cutoffIso),
          fetchShipmentLocks(),
          fetchTickets(),
          fetchFreightOffers(),
          getAllToolStays(),
        ]);

        const safeRecent = applyRecentLocalGuard(recentShipments);
        const recentMap = new Map(safeRecent.map(s => [s.id, s]));
        setShipments(prev => {
          const olderPreserved = prev.filter(s => !recentMap.has(s.id));
          const merged = [...safeRecent, ...olderPreserved];
          shipmentsRef.current = merged;
          setCargos(prevCargos => {
            const activeMap = new Map(activeCargos.map(c => [c.id, c]));
            const closedPreserved = prevCargos.filter(c => !activeMap.has(c.id));
            const synced = syncCargosWithShipments([...activeCargos, ...closedPreserved], merged);
            cargosRef.current = synced;
            return synced;
          });
          return merged;
        });
        setActiveLocks(dbLocks);
        setTickets(dbTickets);
        setFreightOffers(dbOffers);
        setStays(dbStays);
      }
    } catch (err) {
      console.warn('[useDatabase] Erro na sincronização leve em background:', err);
    }
  }, [currentUserId, currentUserProfile]);

  const loadAllData = useCallback(async (isBackground = false) => {
    if (isBackground) {
      await syncActiveDelta();
      return;
    }

    if (!currentUserId) {
      setIsLoading(false);
      return;
    }

    const generation = ++loadGenerationRef.current;
    realtimeTouchedRef.current = {};
    realtimeDeletedRef.current = {};

    setIsLoading(true);
    setLoadError(null);
    
    const timeoutId = setTimeout(() => {
      console.error('[useDatabase] loadAllData Fase 1 timed out after 15s. Forcing isLoading=false.');
      setIsLoading(false);
    }, 15000);

    const cutoffIso = getRecentCutoffIso();
    const isMotorista = currentUserProfile === 'Motorista';
    const hasCachedLogo = Boolean(localStorage.getItem('rodochagas_companyLogo'));

    try {
      if (isMotorista) {
        // ─── FASE 1 (CRÍTICA): libera a tela do motorista rapidamente ───
        const [
          activeCargos, recentShipments, dbPermissions,
          dbProducts, dbClients, dbUsers, dbSettings
        ] = await Promise.all([
          fetchActiveCargos(),
          fetchActiveAndRecentShipments(cutoffIso),
          fetchProfilePermissions(),
          fetchProducts(),
          fetchClients(),
          fetchUsers(),
          hasCachedLogo ? Promise.resolve(null) : fetchAppSettings(),
        ]);

        if (generation !== loadGenerationRef.current) return;

        const syncedActiveCargos = syncCargosWithShipments(activeCargos, recentShipments);
        setCargos(syncedActiveCargos);
        cargosRef.current = syncedActiveCargos;
        setShipments(recentShipments);
        shipmentsRef.current = recentShipments;
        setProducts(dbProducts);
        setClients(dbClients);
        setUsers(dbUsers);

        if (dbPermissions) setProfilePermissions(dbPermissions);
        if (dbSettings) {
          if (dbSettings.company_logo) setCompanyLogo(dbSettings.company_logo);
          if (dbSettings.theme_image) setThemeImage(dbSettings.theme_image);
        }

        clearTimeout(timeoutId);
        setIsLoading(false);

        // ─── FASE 2 (BACKGROUND SILENCIOSO): histórico restante e ofertas ───
        void Promise.all([
          fetchClosedCargos(),
          fetchOlderHistoricalShipments(cutoffIso),
          fetchFreightOffers(),
          hasCachedLogo ? fetchAppSettings() : Promise.resolve(null),
        ]).then(([closedCargos, olderShipments, dbOffers, bgSettings]) => {
          if (generation !== loadGenerationRef.current) return;

          setShipments(prev => {
            const existingIds = new Set(prev.map(s => s.id));
            const deleted = realtimeDeletedRef.current['shipments'];
            const extra = olderShipments.filter(s => !existingIds.has(s.id) && !(deleted && deleted.has(s.id)));
            const merged = extra.length > 0 ? [...prev, ...extra] : prev;
            shipmentsRef.current = merged;

            setCargos(prevCargos => {
              const existingCargoIds = new Set(prevCargos.map(c => c.id));
              const deletedCargos = realtimeDeletedRef.current['cargos'];
              const extraCargos = closedCargos.filter(c => !existingCargoIds.has(c.id) && !(deletedCargos && deletedCargos.has(c.id)));
              const mergedCargos = extraCargos.length > 0 ? [...prevCargos, ...extraCargos] : prevCargos;
              const synced = syncCargosWithShipments(mergedCargos, merged);
              cargosRef.current = synced;
              return synced;
            });

            return merged;
          });

          setFreightOffers(prev => mergeWithRealtimeSafety('freight_offers', prev, dbOffers));
          if (bgSettings) {
            if (bgSettings.company_logo) setCompanyLogo(bgSettings.company_logo);
            if (bgSettings.theme_image) setThemeImage(bgSettings.theme_image);
          }
        }).catch(bgErr => {
          console.warn('[useDatabase] Aviso na Fase 2 (motorista):', bgErr);
        });

      } else {
        // ─── FASE 1 (CRÍTICA — < 1,5s): somente dados essenciais e ativos para liberar a tela já interativa ───
        const [
          dbClients, dbProducts, activeCargos, recentShipments,
          dbUsers, dbTickets, dbPermissions, dbLocks, dbBranches, dbSettings
        ] = await Promise.all([
          fetchClients(),
          fetchProducts(),
          fetchActiveCargos(),
          fetchActiveAndRecentShipments(cutoffIso),
          fetchUsers(),
          fetchTickets(),
          fetchProfilePermissions(),
          fetchShipmentLocks(),
          fetchBranches(),
          hasCachedLogo ? Promise.resolve(null) : fetchAppSettings(),
        ]);

        if (generation !== loadGenerationRef.current) return;

        const syncedActiveCargos = syncCargosWithShipments(activeCargos, recentShipments);
        setClients(dbClients);
        setProducts(dbProducts);
        setCargos(syncedActiveCargos);
        cargosRef.current = syncedActiveCargos;
        setShipments(recentShipments);
        shipmentsRef.current = recentShipments;
        setUsers(dbUsers);
        setTickets(dbTickets);
        setBranches(dbBranches);
        setActiveLocks(dbLocks);

        if (dbPermissions) setProfilePermissions(dbPermissions);
        if (dbSettings) {
          if (dbSettings.company_logo) setCompanyLogo(dbSettings.company_logo);
          if (dbSettings.theme_image) setThemeImage(dbSettings.theme_image);
        }

        // Libera o sistema imediatamente após a Fase 1!
        clearTimeout(timeoutId);
        setIsLoading(false);

        // Regra de encerramento automático de cargas inativas (30+ dias) roda sem travar o boot
        void runAutoCloseInactiveCargos(syncedActiveCargos).then(finalActiveCargos => {
          if (generation !== loadGenerationRef.current) return;
          if (finalActiveCargos !== syncedActiveCargos) {
            const closedById = new Map(finalActiveCargos.map(c => [c.id, c]));
            setCargos(prev => {
              const updated = prev.map(c => closedById.get(c.id) || c);
              cargosRef.current = updated;
              return updated;
            });
          }
        });

        // ─── FASE 2 (BACKGROUND SILENCIOSO): histórico completo, veículos, motoristas, proprietários, estadias e ofertas ───
        void Promise.all([
          fetchOwners(),
          fetchDrivers(),
          fetchVehicles(),
          fetchClosedCargos(),
          fetchOlderHistoricalShipments(cutoffIso),
          getAllToolStays(),
          fetchFreightOffers(),
          hasCachedLogo ? fetchAppSettings() : Promise.resolve(null),
        ]).then(([
          dbOwners, dbDrivers, dbVehicles, closedCargos,
          olderShipments, dbStays, dbFreightOffers, bgSettings
        ]) => {
          if (generation !== loadGenerationRef.current) return;

          setOwners(prev => mergeWithRealtimeSafety('owners', prev, dbOwners));
          setDrivers(prev => mergeWithRealtimeSafety('drivers', prev, dbDrivers));
          setVehicles(prev => mergeWithRealtimeSafety('vehicles', prev, dbVehicles));
          setStays(dbStays);
          setFreightOffers(prev => mergeWithRealtimeSafety('freight_offers', prev, dbFreightOffers));

          if (bgSettings) {
            if (bgSettings.company_logo) setCompanyLogo(bgSettings.company_logo);
            if (bgSettings.theme_image) setThemeImage(bgSettings.theme_image);
          }

          setShipments(prev => {
            const existingIds = new Set(prev.map(s => s.id));
            const deleted = realtimeDeletedRef.current['shipments'];
            const extra = olderShipments.filter(s => !existingIds.has(s.id) && !(deleted && deleted.has(s.id)));
            const merged = extra.length > 0 ? [...prev, ...extra] : prev;
            shipmentsRef.current = merged;

            setCargos(prevCargos => {
              const existingCargoIds = new Set(prevCargos.map(c => c.id));
              const deletedCargos = realtimeDeletedRef.current['cargos'];
              const extraCargos = closedCargos.filter(c => !existingCargoIds.has(c.id) && !(deletedCargos && deletedCargos.has(c.id)));
              const mergedCargos = extraCargos.length > 0 ? [...prevCargos, ...extraCargos] : prevCargos;
              const synced = syncCargosWithShipments(mergedCargos, merged);
              cargosRef.current = synced;
              return synced;
            });

            return merged;
          });

          setNextIds(calculateNextIds(
            dbClients, dbOwners, dbDrivers, dbVehicles,
            dbProducts, [...shipmentsRef.current, ...olderShipments], [...cargosRef.current, ...closedCargos], dbUsers, dbTickets, dbBranches, dbFreightOffers
          ));
        }).catch(bgErr => {
          console.warn('[useDatabase] Aviso no carregamento de histórico em background (Fase 2):', bgErr);
        });
      }

    } catch (err) {
      console.error('Erro ao carregar dados:', err);
      setLoadError('Erro ao conectar ao banco de dados.');
    } finally {
      clearTimeout(timeoutId);
      setIsLoading(false);
    }
  }, [currentUserId, currentUserProfile, mergeWithRealtimeSafety, runAutoCloseInactiveCargos, syncActiveDelta]);

  // Verificação periódica (a cada 15 min) para encerrar cargas que completarem 30 dias sem programação com o sistema aberto
  useEffect(() => {
    if (!currentUserId || currentUserProfile === 'Motorista' || currentUserProfile === 'Cliente') return;
    const interval = setInterval(async () => {
      const currentList = cargosRef.current;
      if (!currentList || currentList.length === 0) return;
      const updated = await runAutoCloseInactiveCargos(currentList);
      if (updated !== currentList) {
        setCargos(updated);
        cargosRef.current = updated;
      }
    }, 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, [currentUserId, currentUserProfile, runAutoCloseInactiveCargos]);

  useEffect(() => {
    if (currentUserId) {
      loadAllData();
    } else {
      loadGenerationRef.current++;
      setIsLoading(false);
      fetchAppSettings().then(settings => {
        if (settings) {
          if (settings.company_logo) setCompanyLogo(settings.company_logo);
          if (settings.theme_image) setThemeImage(settings.theme_image);
        }
      });
    }
  }, [currentUserId, loadAllData]);

  // Real-time integration com Atualizações Cirúrgicas (Surgical Updates)
  const shipmentsRef = useRef<Shipment[]>([]);
  const cargosRef = useRef<Cargo[]>([]);

  useEffect(() => {
    shipmentsRef.current = shipments;
  }, [shipments]);

  useEffect(() => {
    cargosRef.current = cargos;
  }, [cargos]);

  // Sincronização automática leve em background ao retornar à aba ou reconectar à rede (mantém Realtime sempre em dia)
  useEffect(() => {
    if (!currentUserId) return;

    let lastBgSyncAt = Date.now();
    const BG_SYNC_COOLDOWN_MS = 60 * 1000;

    const triggerSafeBackgroundSync = (reason: string) => {
      if (isAnyModalActiveRef.current) {
        console.log(`[useDatabase] Modal ativo (${reason}). Sincronização em background suspensa.`);
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        console.log(`[useDatabase] Campo de formulário em foco (${reason}). Sincronização adiada.`);
        return;
      }

      const now = Date.now();
      if (now - lastBgSyncAt < BG_SYNC_COOLDOWN_MS) {
        return;
      }

      lastBgSyncAt = now;
      console.log(`[useDatabase] ${reason}. Sincronizando dados ativos em background...`);
      syncActiveDelta();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerSafeBackgroundSync('Aba visível novamente');
      }
    };

    const handleOnline = () => {
      triggerSafeBackgroundSync('Conexão restabelecida');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [currentUserId, syncActiveDelta]);

  // Real-time integration com Atualizações Imediatas e Sincronização Cruzada (Cross-Entity Sync)
  useEffect(() => {
    if (!currentUserId) return;

    const handlePostgresChange = async (payload: any) => {
      const { table, eventType, new: newRow, old: oldRow } = payload;
      if (IGNORED_REALTIME_TABLES.has(table)) return;

      console.log(`[useDatabase] Realtime ${eventType} em ${table}`);

      if (eventType === 'DELETE') {
        markRealtimeDeleted(table, oldRow?.id);
      } else if (newRow?.id) {
        markRealtimeTouched(table, newRow.id);
      }

      try {
        switch (table) {
          case 'cargos': {
            if (eventType === 'INSERT' && newRow) {
              const item = toCargo(newRow);
              setCargos(prev => {
                const combined = [item, ...prev.filter(c => c.id !== item.id && c.id !== `TEMP-${item.sequenceId}`)];
                const synced = syncCargosWithShipments(combined, shipmentsRef.current);
                cargosRef.current = synced;
                return synced;
              });
              const m = item.id?.match(/-(\d+)$/);
              const num = item.sequenceId || (m ? parseInt(m[1], 10) : 0);
              if (num && !isNaN(num)) {
                setNextIds((prev: any) => ({ ...prev, cargo: Math.max(prev.cargo || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toCargo(newRow);
              setCargos(prev => {
                const combined = prev.map(c => c.id === item.id ? { ...c, ...item } : c);
                const synced = syncCargosWithShipments(combined, shipmentsRef.current);
                cargosRef.current = synced;
                return synced;
              });
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setCargos(prev => {
                const filtered = prev.filter(c => c.id !== oldRow.id);
                cargosRef.current = filtered;
                return filtered;
              });
            }
            break;
          }

          case 'shipments': {
            if (eventType === 'INSERT' && newRow) {
              const item = toShipment(newRow);
              setShipments(prev => {
                const updated = [item, ...prev.filter(s => s.id !== item.id)];
                shipmentsRef.current = updated;
                // Sincroniza imediatamente o volume agendado/carregado de todas as cargas na tela de todos os usuários
                setCargos(prevCargos => {
                  const synced = syncCargosWithShipments(prevCargos, updated);
                  cargosRef.current = synced;
                  return synced;
                });
                return updated;
              });
              // Atualiza o contador de IDs de embarques para todos os usuários imediatamente
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) {
                  setNextIds((prev: any) => ({ ...prev, shipment: Math.max(prev.shipment || 0, num + 1) }));
                }
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toShipment(newRow);
              const recent = recentLocalUpdatesRef.current.get(item.id);
              if (recent && recent.status === item.status) {
                recentLocalUpdatesRef.current.delete(item.id);
              }
              setShipments(prev => {
                const updated = prev.map(s => {
                  if (s.id !== item.id) return s;
                  const isStaleRealtime = recent && (Date.now() - recent.timestamp < 30000) && item.status !== recent.status;
                  const finalStatus = isStaleRealtime ? s.status : item.status;
                  return {
                    ...s,
                    ...item,
                    status: finalStatus,
                    documents: (item.documents && Object.keys(item.documents).length > 0) ? item.documents : s.documents,
                    history: (item.history && item.history.length > 0) ? item.history : s.history,
                  };
                });
                shipmentsRef.current = updated;
                // Sincroniza imediatamente o volume agendado/carregado de todas as cargas na tela de todos os usuários
                setCargos(prevCargos => {
                  const synced = syncCargosWithShipments(prevCargos, updated);
                  cargosRef.current = synced;
                  return synced;
                });
                return updated;
              });
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setShipments(prev => {
                const updated = prev.filter(s => s.id !== oldRow.id);
                shipmentsRef.current = updated;
                setCargos(prevCargos => {
                  const synced = syncCargosWithShipments(prevCargos, updated);
                  cargosRef.current = synced;
                  return synced;
                });
                return updated;
              });
            }
            break;
          }

          case 'freight_offers': {
            if (eventType === 'INSERT' && newRow) {
              const item = toFreightOffer(newRow);
              setFreightOffers(prev => {
                if (!item.displayId) {
                  const highest = prev.reduce((max, o) => {
                    const match = (o.displayId || o.id || '').match(/^OFR-(\d+)$/i);
                    return match ? Math.max(max, parseInt(match[1], 10)) : max;
                  }, 500);
                  item.displayId = `OFR-${highest + 1}`;
                }
                return [item, ...prev.filter(f => f.id !== item.id)];
              });
              const m = (item.displayId || item.id || '').match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, freightOffer: Math.max(prev.freightOffer || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toFreightOffer(newRow);
              setFreightOffers(prev => prev.map(f => {
                if (f.id !== item.id) return f;
                return {
                  ...item,
                  displayId: item.displayId || f.displayId
                };
              }));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setFreightOffers(prev => prev.filter(f => f.id !== oldRow.id));
            }
            break;
          }

          case 'tickets': {
            if (eventType === 'INSERT' && newRow) {
              const item = toTicket(newRow);
              setTickets(prev => [item, ...prev.filter(t => t.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, ticket: Math.max(prev.ticket || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toTicket(newRow);
              setTickets(prev => prev.map(t => t.id === item.id ? item : t));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setTickets(prev => prev.filter(t => t.id !== oldRow.id));
            }
            break;
          }

          case 'drivers': {
            if (eventType === 'INSERT' && newRow) {
              const item = toDriver(newRow);
              setDrivers(prev => [item, ...prev.filter(d => d.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, driver: Math.max(prev.driver || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toDriver(newRow);
              setDrivers(prev => prev.map(d => d.id === item.id ? item : d));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setDrivers(prev => prev.filter(d => d.id !== oldRow.id));
            }
            break;
          }

          case 'vehicles': {
            if (eventType === 'INSERT' && newRow) {
              const item = toVehicle(newRow);
              setVehicles(prev => [item, ...prev.filter(v => v.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, vehicle: Math.max(prev.vehicle || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toVehicle(newRow);
              setVehicles(prev => prev.map(v => v.id === item.id ? item : v));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setVehicles(prev => prev.filter(v => v.id !== oldRow.id));
            }
            break;
          }

          case 'clients': {
            if (eventType === 'INSERT' && newRow) {
              const item = toClient(newRow);
              setClients(prev => [item, ...prev.filter(c => c.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, client: Math.max(prev.client || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toClient(newRow);
              setClients(prev => prev.map(c => c.id === item.id ? item : c));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setClients(prev => prev.filter(c => c.id !== oldRow.id));
            }
            break;
          }

          case 'owners': {
            if (eventType === 'INSERT' && newRow) {
              const item = toOwner(newRow);
              setOwners(prev => [item, ...prev.filter(o => o.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, owner: Math.max(prev.owner || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toOwner(newRow);
              setOwners(prev => prev.map(o => o.id === item.id ? item : o));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setOwners(prev => prev.filter(o => o.id !== oldRow.id));
            }
            break;
          }

          case 'products': {
            if (eventType === 'INSERT' && newRow) {
              const item = toProduct(newRow);
              setProducts(prev => [item, ...prev.filter(p => p.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, product: Math.max(prev.product || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toProduct(newRow);
              setProducts(prev => prev.map(p => p.id === item.id ? item : p));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setProducts(prev => prev.filter(p => p.id !== oldRow.id));
            }
            break;
          }

          case 'branches': {
            if (eventType === 'INSERT' && newRow) {
              const item = toBranch(newRow);
              setBranches(prev => [item, ...prev.filter(b => b.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, branch: Math.max(prev.branch || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toBranch(newRow);
              setBranches(prev => prev.map(b => b.id === item.id ? item : b));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setBranches(prev => prev.filter(b => b.id !== oldRow.id));
            }
            break;
          }

          case 'app_users': {
            if (eventType === 'INSERT' && newRow) {
              const item = toUser(newRow);
              setUsers(prev => [item, ...prev.filter(u => u.id !== item.id)]);
              const m = item.id?.match(/-(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num)) setNextIds((prev: any) => ({ ...prev, user: Math.max(prev.user || 0, num + 1) }));
              }
            } else if (eventType === 'UPDATE' && newRow) {
              const item = toUser(newRow);
              setUsers(prev => prev.map(u => u.id === item.id ? item : u));
            } else if (eventType === 'DELETE' && oldRow?.id) {
              setUsers(prev => prev.filter(u => u.id !== oldRow.id));
            }
            break;
          }

          case 'shipment_locks': {
            const dbLocks = await fetchShipmentLocks();
            setActiveLocks(dbLocks);
            break;
          }

          case 'profile_permissions': {
            if (newRow?.permissions) {
              setProfilePermissions(newRow.permissions);
            } else {
              const dbPermissions = await fetchProfilePermissions();
              if (dbPermissions) setProfilePermissions(dbPermissions);
            }
            break;
          }

          case 'app_settings': {
            if (newRow) {
              if (newRow.company_logo !== undefined) setCompanyLogo(newRow.company_logo);
              if (newRow.theme_image !== undefined) setThemeImage(newRow.theme_image);
            }
            break;
          }

          case 'tool_stays': {
            const dbStays = await getAllToolStays();
            setStays(dbStays);
            break;
          }

          default:
            // Tabelas auxiliares fora do núcleo do useDatabase não devem disparar recarga global
            console.debug(`[useDatabase] Evento Realtime ignorado para tabela auxiliar: ${table}`);
        }
      } catch (err) {
        console.error(`[useDatabase] Erro ao processar evento realtime de ${table}:`, err);
        syncActiveDelta();
      }
    };

    const channelId = `db_changes_${Math.random().toString(36).substring(2, 9)}`;
    const channel = supabase
      .channel(channelId)
      .on('postgres_changes', { event: '*', schema: 'public' }, handlePostgresChange)
      .subscribe((status, err) => {
        console.log(`[useDatabase] Realtime status: ${status}`, err || '');
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[useDatabase] Conexão Realtime interrompida. Executando sincronização leve em background...');
          syncActiveDelta();
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, syncActiveDelta, markRealtimeTouched, markRealtimeDeleted]);

  return {
    clients, setClients,
    owners, setOwners,
    drivers, setDrivers,
    vehicles, setVehicles,
    products, setProducts,
    cargos, setCargos,
    shipments, setShipments,
    users, setUsers,
    tickets, setTickets,
    freightOffers, setFreightOffers,
    stays, setStays,
    branches, setBranches,
    activeLocks, setActiveLocks,
    profilePermissions, setProfilePermissions,
    isLoading, loadError,
    companyLogo, setCompanyLogo,
    themeImage, setThemeImage,
    nextIds, setNextIds,
    loadAllData,
    isAnyModalActiveRef,
    recordRecentShipmentUpdate,
    autoClosedCargosInfo,
  };
}
