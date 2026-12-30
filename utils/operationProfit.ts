import type { Shipment, Cargo, Client, User } from '../types';
import { ShipmentStatus, UserProfile } from '../types';
import type { StayRecord } from './toolStorage';
import { EFFECTIVE_SHIPMENT_STATUSES } from '../components/reports/ShipperReport';
import { getShipmentCompanyTotal, isShipmentFixedFreight } from './freightPricing';
import { resolveShipmentRequesterId } from './shipperUtils';
import { isStayForShipment, parseDateToYmd } from '../utils';

export interface OperationProfitStatementEntry {
  id: string;
  shipmentId?: string;
  orderId: string;
  date: string;
  plate: string;
  driver: string;
  client: string;
  route: string;
  tonnage: number;
  responsible?: string;
  detail: string;
  amount: number;
}

export interface ShipmentProfitBreakdown {
  shipment: Shipment;
  cargo: Cargo;
  dateKey: string;
  tonnage: number;
  companyVal: number;
  driverVal: number;
  demurrageRev: number;
  demurragePaid: number;
  icmsVal: number;
  sellerComm: number;
  embarcadorComm: number;
  supervisorComm: number;
  gestorGoComm: number;
  totalReceitas: number;
  totalDespesasSemComissoes: number;
  totalComissoes: number;
  totalDespesas: number;
  lucroSemComissoes: number;
  lucroLiquido: number;
}

export interface OperationProfitSummary {
  shipmentCount: number;
  totalTonnage: number;
  totalFreteEmpresa: number;
  totalFreteMotorista: number;
  totalEstadiaEmpresa: number;
  totalEstadiaMotorista: number;
  totalIcms: number;
  totalComissaoVendedor: number;
  totalComissaoEmbarcador: number;
  totalComissaoSupervisor: number;
  totalComissaoGestorGo: number;
  totalComissaoEquipe: number;
  totalComissoes: number;
  totalReceitas: number;
  totalDespesasSemComissoes: number;
  totalDespesas: number;
  lucroSemComissoes: number;
  margemSemComissoesPct: number;
  lucroLiquido: number;
  margemLiquidaPct: number;
  byShipment: ShipmentProfitBreakdown[];
  entries: {
    freteEmpresaEntries: OperationProfitStatementEntry[];
    freteMotoristaEntries: OperationProfitStatementEntry[];
    estadiaEmpresaEntries: OperationProfitStatementEntry[];
    estadiaMotoristaEntries: OperationProfitStatementEntry[];
    icmsEntries: OperationProfitStatementEntry[];
    comissaoVendedorEntries: OperationProfitStatementEntry[];
    comissaoEmbarcadorEntries: OperationProfitStatementEntry[];
    comissaoSupervisorEntries: OperationProfitStatementEntry[];
    comissaoGestorGoEntries: OperationProfitStatementEntry[];
    comissaoEquipeTotalEntries: OperationProfitStatementEntry[];
    receitasTotalEntries: OperationProfitStatementEntry[];
    despesasTotalEntries: OperationProfitStatementEntry[];
    lucroSemComissoesEntries: OperationProfitStatementEntry[];
    lucroLiquidoEntries: OperationProfitStatementEntry[];
  };
}

export function isEffectiveOperationShipment(s: Shipment): boolean {
  return EFFECTIVE_SHIPMENT_STATUSES.includes(s.status);
}

/**
 * Regra única de data de efetivação (idêntica ao Relatório):
 * 1) Momento em que atingiu Ag. Nota (statusHistory)
 * 2) createdAt (se já estiver em status efetivo)
 * 3) scheduledDate
 */
export function getOperationEffectiveDateKey(s: Shipment): string | null {
  const effectiveEntry = s.statusHistory?.find(h => h.status === ShipmentStatus.AguardandoNota);
  if (effectiveEntry?.timestamp) {
    return parseDateToYmd(effectiveEntry.timestamp) || effectiveEntry.timestamp.slice(0, 10);
  }
  if (isEffectiveOperationShipment(s) && s.createdAt) {
    return parseDateToYmd(s.createdAt) || s.createdAt.slice(0, 10);
  }
  if (s.scheduledDate) {
    return parseDateToYmd(s.scheduledDate) || s.scheduledDate.slice(0, 10);
  }
  return null;
}

const isMemberOfLeaderBranchTeam = (leader: User, member: User): boolean => {
  if (!leader || !member || member.id === leader.id) return false;
  if (member.leaderId === leader.id) return true;
  if (leader.branchId) {
    const excludedProfiles = [
      UserProfile.Admin,
      UserProfile.Diretor,
      UserProfile.Cliente,
      UserProfile.Motorista,
      UserProfile.AgenciadorLider,
    ];
    if (excludedProfiles.includes(member.profile)) return false;
    if (member.branchId === leader.branchId) return true;
    if (member.shipperCommissionScope === 'branch' && member.shipperCommissionBranchId === leader.branchId) {
      return true;
    }
  }
  return false;
};

function fmtBrl(val: number): string {
  return (val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Fonte única da verdade para o cálculo de Receitas, Despesas, Comissões e Lucro Líquido
 * em todo o sistema (Resultado da Operação, Inteligência Operacional e Financeiro).
 */
export function calculateOperationProfit(params: {
  shipments: Shipment[];
  cargos: Cargo[];
  clients?: Client[];
  users?: User[];
  stays?: StayRecord[];
}): OperationProfitSummary {
  const { shipments, cargos, clients = [], users = [], stays = [] } = params;

  const cargoMap = new Map(cargos.map(c => [c.id, c]));
  const clientMap = new Map(clients.map(c => [c.id, c]));
  const usersMap = new Map(users.map(u => [u.id, u]));

  const leaderTeamMap = new Map<string, Set<string>>();
  users
    .filter(u => u.profile === UserProfile.AgenciadorLider)
    .forEach(leader => {
      const members = new Set<string>();
      users
        .filter(u => isMemberOfLeaderBranchTeam(leader, u))
        .forEach(m => members.add(m.id));
      leaderTeamMap.set(leader.id, members);
    });

  const getCargoResponsible = (cargo: Cargo): User | null => {
    if (cargo.createdById && usersMap.has(cargo.createdById)) {
      return usersMap.get(cargo.createdById)!;
    }
    if (cargo.history && cargo.history.length > 0 && cargo.history[0]?.userId) {
      return usersMap.get(cargo.history[0].userId) || null;
    }
    return null;
  };

  const effectiveShipments = shipments.filter(s => isEffectiveOperationShipment(s));

  const freteEmpresaEntries: OperationProfitStatementEntry[] = [];
  const freteMotoristaEntries: OperationProfitStatementEntry[] = [];
  const estadiaEmpresaEntries: OperationProfitStatementEntry[] = [];
  const estadiaMotoristaEntries: OperationProfitStatementEntry[] = [];
  const icmsEntries: OperationProfitStatementEntry[] = [];
  const comissaoVendedorEntries: OperationProfitStatementEntry[] = [];
  const comissaoEmbarcadorEntries: OperationProfitStatementEntry[] = [];
  const comissaoSupervisorEntries: OperationProfitStatementEntry[] = [];
  const comissaoGestorGoEntries: OperationProfitStatementEntry[] = [];
  const lucroSemComissoesEntries: OperationProfitStatementEntry[] = [];
  const lucroLiquidoEntries: OperationProfitStatementEntry[] = [];
  const byShipment: ShipmentProfitBreakdown[] = [];

  let totalTonnage = 0;
  let totalFreteEmpresa = 0;
  let totalFreteMotorista = 0;
  let totalEstadiaEmpresa = 0;
  let totalEstadiaMotorista = 0;
  let totalIcms = 0;
  let totalComissaoVendedor = 0;
  let totalComissaoEmbarcador = 0;
  let totalComissaoSupervisor = 0;
  let totalComissaoGestorGo = 0;

  const countedStayIds = new Set<string>();

  for (const s of effectiveShipments) {
    const cargo = cargoMap.get(s.cargoId);
    if (!cargo) continue;

    const client = clientMap.get(cargo.clientId);
    const clientName = client?.nomeFantasia || client?.razaoSocial || 'Cliente N/A';
    const route = `${cargo.origin || '—'} → ${cargo.destination || '—'}`;
    const orderId = s.orderId || s.id;
    const plate = s.horsePlate || '—';
    const driver = s.driverName || '—';
    const tonnage = Number(s.shipmentTonnage) || 0;
    const effDate = getOperationEffectiveDateKey(s) || '';

    totalTonnage += tonnage;

    // 1. Frete Empresa (Receita)
    const isFixed = isShipmentFixedFreight(s, cargo);
    const companyVal = getShipmentCompanyTotal(s, cargo);
    totalFreteEmpresa += companyVal;
    freteEmpresaEntries.push({
      id: `fe-${s.id}`,
      shipmentId: s.id,
      orderId,
      date: effDate,
      plate,
      driver,
      client: clientName,
      route,
      tonnage,
      detail: isFixed
        ? 'Frete Fechado'
        : `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${fmtBrl(Number(s.companyFreightRateSnapshot) || Number(cargo.companyFreightValuePerTon) || 0)}`,
      amount: companyVal,
    });

    // 2. Frete Motorista (Despesa)
    const driverRate = Number(s.driverFreightRateSnapshot) || Number(cargo.driverFreightValuePerTon) || 0;
    const driverVal = isFixed
      ? (Number(s.driverFreightValue) || (driverRate * tonnage))
      : (driverRate * tonnage);
    totalFreteMotorista += driverVal;
    freteMotoristaEntries.push({
      id: `fm-${s.id}`,
      shipmentId: s.id,
      orderId,
      date: effDate,
      plate,
      driver,
      client: clientName,
      route,
      tonnage,
      detail: isFixed
        ? 'Frete Fechado Motorista'
        : `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${fmtBrl(driverRate)}`,
      amount: driverVal,
    });

    // 3 & 4. Estadias (Empresa = Receita / Motorista = Despesa)
    let shipDemurrageRev = 0;
    let shipDemurragePaid = 0;
    const matchedStays = stays.filter(st => isStayForShipment(st, s));
    for (const st of matchedStays) {
      const stayKey = st.id || `${s.id}_${st.date}_${st.approvedValue}_${st.driverPaidValue}`;
      if (countedStayIds.has(stayKey)) continue;
      countedStayIds.add(stayKey);

      const rev = Number(st.approvedValue ?? (st as any).approved_value) || 0;
      const paid = Number(st.driverPaidValue ?? (st as any).driver_paid_value) || 0;
      shipDemurrageRev += rev;
      shipDemurragePaid += paid;

      if (rev > 0) {
        totalEstadiaEmpresa += rev;
        estadiaEmpresaEntries.push({
          id: `ee-${stayKey}`,
          shipmentId: s.id,
          orderId,
          date: st.date?.slice(0, 10) || effDate,
          plate,
          driver,
          client: clientName,
          route,
          tonnage,
          detail: `Estadia aprovada${(st as any).invoice ? ` • NF ${(st as any).invoice}` : ''}`,
          amount: rev,
        });
      }

      if (paid > 0) {
        totalEstadiaMotorista += paid;
        estadiaMotoristaEntries.push({
          id: `em-${stayKey}`,
          shipmentId: s.id,
          orderId,
          date: st.date?.slice(0, 10) || effDate,
          plate,
          driver,
          client: clientName,
          route,
          tonnage,
          detail: `Estadia paga ao motorista${(st as any).invoice ? ` • NF ${(st as any).invoice}` : ''}`,
          amount: paid,
        });
      }
    }

    // 5. ICMS (Despesa)
    const icmsPct = Number(cargo.icmsPercentage) || 0;
    const icmsVal =
      s.icmsValue !== undefined && s.icmsValue !== null
        ? Number(s.icmsValue) || 0
        : icmsPct > 0
        ? companyVal * (icmsPct / 100)
        : 0;
    if (icmsVal > 0) {
      totalIcms += icmsVal;
      icmsEntries.push({
        id: `icms-${s.id}`,
        shipmentId: s.id,
        orderId,
        date: effDate,
        plate,
        driver,
        client: clientName,
        route,
        tonnage,
        detail:
          s.icmsValue !== undefined && s.icmsValue !== null
            ? 'ICMS informado no embarque'
            : `${icmsPct.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% sobre Frete Empresa`,
        amount: icmsVal,
      });
    }

    // 6. Comissão Vendedor (Despesa)
    const sellerRate = Number(cargo.salespersonCommissionPerTon) || 0;
    const sellerComm = sellerRate * tonnage;
    if (sellerComm > 0) {
      totalComissaoVendedor += sellerComm;
      comissaoVendedorEntries.push({
        id: `cv-${s.id}`,
        shipmentId: s.id,
        orderId,
        date: effDate,
        plate,
        driver,
        client: clientName,
        route,
        tonnage,
        responsible: cargo.salespersonName || 'Vendedor',
        detail: `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${fmtBrl(sellerRate)}/t`,
        amount: sellerComm,
      });
    }

    // Base de Lucro Líquido para comissões operacionais (idêntica ao SupervisorReport)
    const baseNetProfit = companyVal - driverVal - sellerComm + (shipDemurrageRev - shipDemurragePaid);

    // 7a. Comissão Embarcador
    const operatorId = resolveShipmentRequesterId(s, users);
    const operatorUser = operatorId ? usersMap.get(operatorId) : undefined;
    let shipEmbarcadorComm = 0;
    if (operatorUser && operatorUser.profile !== UserProfile.AgenciadorLider) {
      const isPctModel =
        operatorUser.shipperCommissionType === 'net_profit_pct' &&
        (operatorUser.shipperCommissionPercentage ?? 0) > 0;
      const shipperPct = Number(operatorUser.shipperCommissionPercentage ?? 0);
      const ratePerTon = operatorUser.shipperCommissionPerTon ?? 0;

      if (isPctModel) {
        shipEmbarcadorComm = baseNetProfit > 0 ? baseNetProfit * (shipperPct / 100) : 0;
      } else if (ratePerTon > 0) {
        shipEmbarcadorComm = tonnage * ratePerTon;
      }

      if (shipEmbarcadorComm > 0) {
        totalComissaoEmbarcador += shipEmbarcadorComm;
        comissaoEmbarcadorEntries.push({
          id: `ce-${s.id}`,
          shipmentId: s.id,
          orderId,
          date: effDate,
          plate,
          driver,
          client: clientName,
          route,
          tonnage,
          responsible: operatorUser.name,
          detail: isPctModel
            ? `${shipperPct}% s/ Lucro (${fmtBrl(baseNetProfit)})`
            : `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${fmtBrl(ratePerTon)}/t`,
          amount: shipEmbarcadorComm,
        });
      }
    }

    // 7b. Comissão Supervisor (3,0% s/ Lucro Líquido - apenas UserProfile.Supervisor)
    let shipSupervisorComm = 0;
    const resolvedSupId = cargo.supervisorId || cargo.history?.[0]?.userId || cargo.createdById;
    const supUser = resolvedSupId ? usersMap.get(resolvedSupId) : undefined;
    if (supUser && supUser.profile === UserProfile.Supervisor && baseNetProfit > 0) {
      const rate = 3.0;
      shipSupervisorComm = baseNetProfit * (rate / 100);
      totalComissaoSupervisor += shipSupervisorComm;
      comissaoSupervisorEntries.push({
        id: `cs-${s.id}`,
        shipmentId: s.id,
        orderId,
        date: effDate,
        plate,
        driver,
        client: clientName,
        route,
        tonnage,
        responsible: supUser.name,
        detail: `Supervisor • ${rate.toFixed(1).replace('.', ',')}% s/ Lucro (${fmtBrl(baseNetProfit)})`,
        amount: shipSupervisorComm,
      });
    }

    // 7c. Comissão Gestor GO (mesma regra híbrida do SupervisorReport)
    let shipGestorComm = 0;
    const responsible = getCargoResponsible(cargo);
    const isResponsibleGestorGO = responsible?.profile === UserProfile.AgenciadorLider;

    const applyLeaderTeamCommission = (leader: User, isOwnCargo: boolean) => {
      const teamSet = leaderTeamMap.get(leader.id) || new Set<string>();
      const isLeaderOperator =
        operatorId === leader.id ||
        (!operatorId && (s.embarcadorId === leader.id || s.createdById === leader.id));
      const isTeamOperator =
        !isLeaderOperator &&
        (teamSet.has(operatorId) ||
          (s.embarcadorId ? teamSet.has(s.embarcadorId) : false) ||
          (s.createdById ? teamSet.has(s.createdById) : false));

      const teamRate = leader.leaderProfitCommissionRate !== undefined ? Number(leader.leaderProfitCommissionRate) : 25;
      const externalRate = leader.leaderRevenueCommissionRate !== undefined ? Number(leader.leaderRevenueCommissionRate) : 1.5;

      if (isLeaderOperator || isTeamOperator) {
        const resolvedMemberId = teamSet.has(operatorId)
          ? operatorId
          : s.embarcadorId && teamSet.has(s.embarcadorId)
          ? s.embarcadorId
          : s.createdById && teamSet.has(s.createdById)
          ? s.createdById
          : operatorId;
        const memberUser = usersMap.get(resolvedMemberId) || operatorUser;
        const operatorShipperPct =
          isTeamOperator &&
          memberUser?.shipperCommissionType === 'net_profit_pct' &&
          (memberUser.shipperCommissionPercentage ?? 0) > 0
            ? Number(memberUser.shipperCommissionPercentage)
            : 0;
        const rate = Math.max(0, teamRate - operatorShipperPct);
        const commVal = baseNetProfit > 0 ? baseNetProfit * (rate / 100) : 0;
        if (commVal > 0) {
          shipGestorComm += commVal;
          totalComissaoGestorGo += commVal;
          comissaoGestorGoEntries.push({
            id: `cg-${leader.id}-${s.id}`,
            shipmentId: s.id,
            orderId,
            date: effDate,
            plate,
            driver,
            client: clientName,
            route,
            tonnage,
            responsible: leader.name,
            detail: isLeaderOperator
              ? `Próprio • ${rate}% s/ Lucro`
              : operatorShipperPct > 0
              ? `Equipe (${rate}% = ${teamRate}% - ${operatorShipperPct}% Emb.)`
              : `Equipe • ${rate}% s/ Lucro`,
            amount: commVal,
          });
        }
      } else if (isOwnCargo) {
        const commVal = baseNetProfit > 0 ? baseNetProfit * (externalRate / 100) : 0;
        if (commVal > 0) {
          shipGestorComm += commVal;
          totalComissaoGestorGo += commVal;
          comissaoGestorGoEntries.push({
            id: `cg-ext-${leader.id}-${s.id}`,
            shipmentId: s.id,
            orderId,
            date: effDate,
            plate,
            driver,
            client: clientName,
            route,
            tonnage,
            responsible: leader.name,
            detail: `Comercial Externo • ${externalRate}% s/ Lucro`,
            amount: commVal,
          });
        }
      }
    };

    if (isResponsibleGestorGO && responsible) {
      applyLeaderTeamCommission(responsible, true);
    }

    users
      .filter(u => u.profile === UserProfile.AgenciadorLider && u.id !== responsible?.id)
      .forEach(leader => {
        applyLeaderTeamCommission(leader, false);
      });

    const shipReceitas = companyVal + shipDemurrageRev;
    const shipDespesasSemComissao = driverVal + shipDemurragePaid + icmsVal;
    const shipComissoes = sellerComm + shipEmbarcadorComm + shipSupervisorComm + shipGestorComm;
    const shipDespesas = shipDespesasSemComissao + shipComissoes;
    const shipLucroSemComissao = shipReceitas - shipDespesasSemComissao;
    const shipLucro = shipReceitas - shipDespesas;

    byShipment.push({
      shipment: s,
      cargo,
      dateKey: effDate,
      tonnage,
      companyVal,
      driverVal,
      demurrageRev: shipDemurrageRev,
      demurragePaid: shipDemurragePaid,
      icmsVal,
      sellerComm,
      embarcadorComm: shipEmbarcadorComm,
      supervisorComm: shipSupervisorComm,
      gestorGoComm: shipGestorComm,
      totalReceitas: shipReceitas,
      totalDespesasSemComissoes: shipDespesasSemComissao,
      totalComissoes: shipComissoes,
      totalDespesas: shipDespesas,
      lucroSemComissoes: shipLucroSemComissao,
      lucroLiquido: shipLucro,
    });

    lucroSemComissoesEntries.push({
      id: `lsc-${s.id}`,
      shipmentId: s.id,
      orderId,
      date: effDate,
      plate,
      driver,
      client: clientName,
      route,
      tonnage,
      detail: `Rec: ${fmtBrl(shipReceitas)} | Desp s/ com.: ${fmtBrl(shipDespesasSemComissao)}`,
      amount: shipLucroSemComissao,
    });

    lucroLiquidoEntries.push({
      id: `ll-${s.id}`,
      shipmentId: s.id,
      orderId,
      date: effDate,
      plate,
      driver,
      client: clientName,
      route,
      tonnage,
      detail: `Rec: ${fmtBrl(shipReceitas)} | Desp: ${fmtBrl(shipDespesas)}`,
      amount: shipLucro,
    });
  }

  const totalComissaoEquipe = totalComissaoEmbarcador + totalComissaoSupervisor + totalComissaoGestorGo;
  const totalComissoes = totalComissaoVendedor + totalComissaoEquipe;
  const totalReceitas = totalFreteEmpresa + totalEstadiaEmpresa;
  const totalDespesasSemComissoes = totalFreteMotorista + totalEstadiaMotorista + totalIcms;
  const totalDespesas = totalDespesasSemComissoes + totalComissoes;
  const lucroSemComissoes = totalReceitas - totalDespesasSemComissoes;
  const margemSemComissoesPct = totalReceitas > 0 ? (lucroSemComissoes / totalReceitas) * 100 : 0;
  const lucroLiquido = totalReceitas - totalDespesas;
  const margemLiquidaPct = totalReceitas > 0 ? (lucroLiquido / totalReceitas) * 100 : 0;

  return {
    shipmentCount: byShipment.length,
    totalTonnage,
    totalFreteEmpresa,
    totalFreteMotorista,
    totalEstadiaEmpresa,
    totalEstadiaMotorista,
    totalIcms,
    totalComissaoVendedor,
    totalComissaoEmbarcador,
    totalComissaoSupervisor,
    totalComissaoGestorGo,
    totalComissaoEquipe,
    totalComissoes,
    totalReceitas,
    totalDespesasSemComissoes,
    totalDespesas,
    lucroSemComissoes,
    margemSemComissoesPct,
    lucroLiquido,
    margemLiquidaPct,
    byShipment,
    entries: {
      freteEmpresaEntries,
      freteMotoristaEntries,
      estadiaEmpresaEntries,
      estadiaMotoristaEntries,
      icmsEntries,
      comissaoVendedorEntries,
      comissaoEmbarcadorEntries,
      comissaoSupervisorEntries,
      comissaoGestorGoEntries,
      comissaoEquipeTotalEntries: [
        ...comissaoEmbarcadorEntries,
        ...comissaoSupervisorEntries,
        ...comissaoGestorGoEntries,
      ],
      receitasTotalEntries: [...freteEmpresaEntries, ...estadiaEmpresaEntries],
      despesasTotalEntries: [
        ...freteMotoristaEntries,
        ...estadiaMotoristaEntries,
        ...icmsEntries,
        ...comissaoVendedorEntries,
        ...comissaoEmbarcadorEntries,
        ...comissaoSupervisorEntries,
        ...comissaoGestorGoEntries,
      ],
      lucroSemComissoesEntries,
      lucroLiquidoEntries,
    },
  };
}
