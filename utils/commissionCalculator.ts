import type { Shipment, User, Cargo, Branch } from '../types';
import { ShipmentStatus, UserProfile, FreightPricingType } from '../types';
import type { StayRecord } from './toolStorage';
import { resolveShipmentRequesterId } from './shipperUtils';
import { getShipmentCompanyTotal, isShipmentFixedFreight } from './freightPricing';
import { getShipmentEffectiveDate, parseDateToYmd, toLocalYmd } from '../utils';

export const COMMISSION_COUNTABLE_STATUSES: ShipmentStatus[] = [
  ShipmentStatus.AguardandoNota,
  ShipmentStatus.AguardandoAdiantamento,
  ShipmentStatus.AguardandoAgendamento,
  ShipmentStatus.AguardandoDescarga,
  ShipmentStatus.AguardandoPagamentoSaldo,
  ShipmentStatus.Finalizado,
];

const COUNTABLE_SET = new Set<string>(COMMISSION_COUNTABLE_STATUSES);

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

export interface SupervisionCommissionSummary {
  userId: string;
  user: User;
  isLeader: boolean;
  teamRate: number;
  externalRate: number;
  commission: number;
  supervisorCommission: number;
  supervisorShipmentsCount: number;
  teamCommission: number;
  teamShipmentsCount: number;
  externalCommission: number;
  externalShipmentsCount: number;
  totalShipmentsCount: number;
  totalTonnage: number;
  netProfit: number;
}

/**
 * Motor único de comissões de Supervisão & Gestor GO (espelho exato do Relatório Supervisão):
 * - Supervisor (UserProfile.Supervisor): 3,0% sobre Lucro Líquido das cargas sob sua supervisão
 * - Gestor GO (UserProfile.AgenciadorLider):
 *   - Próprio / Equipe da filial: teamRate% (padrão 25%) descontando % do embarcador da equipe
 *   - Comercial Externo (cargas criadas pelo Gestor GO operadas por terceiros): externalRate% (padrão 1,5%) s/ Lucro Líquido
 * - Demais perfis (Admin, Diretor, Coordenador, etc.): R$ 0,00 no Relatório Supervisão
 */
export function calculateSupervisionCommissionsMap(
  shipments: Shipment[],
  cargos: Cargo[],
  users: User[],
  stays: StayRecord[] = []
): Map<string, SupervisionCommissionSummary> {
  const statsMap = new Map<string, SupervisionCommissionSummary>();
  const usersMap = new Map((users || []).map(u => [u.id, u]));
  const cargoMap = new Map((cargos || []).map(c => [c.id, c]));

  const createEmpty = (u: User): SupervisionCommissionSummary => ({
    userId: u.id,
    user: u,
    isLeader: u.profile === UserProfile.AgenciadorLider,
    teamRate: u.leaderProfitCommissionRate !== undefined ? Number(u.leaderProfitCommissionRate) : 25,
    externalRate: u.leaderRevenueCommissionRate !== undefined ? Number(u.leaderRevenueCommissionRate) : 1.5,
    commission: 0,
    supervisorCommission: 0,
    supervisorShipmentsCount: 0,
    teamCommission: 0,
    teamShipmentsCount: 0,
    externalCommission: 0,
    externalShipmentsCount: 0,
    totalShipmentsCount: 0,
    totalTonnage: 0,
    netProfit: 0,
  });

  const getCargoResponsible = (cargo: Cargo): User => {
    if (cargo.createdById && usersMap.has(cargo.createdById)) {
      return usersMap.get(cargo.createdById)!;
    }
    if (cargo.history && cargo.history.length > 0 && cargo.history[0]?.userId && usersMap.has(cargo.history[0].userId)) {
      return usersMap.get(cargo.history[0].userId)!;
    }
    return {
      id: cargo.createdById || 'sem-responsavel',
      name: cargo.salespersonName || 'Sem Responsável Definido',
      email: '',
      profile: UserProfile.Supervisor,
      active: true,
    };
  };

  (users || []).forEach(u => {
    statsMap.set(u.id, createEmpty(u));
  });

  const leaderTeamMap = new Map<string, Set<string>>();
  (users || [])
    .filter(u => u.profile === UserProfile.AgenciadorLider)
    .forEach(leader => {
      const memberIds = new Set<string>();
      (users || [])
        .filter(u => isMemberOfLeaderBranchTeam(leader, u))
        .forEach(member => memberIds.add(member.id));
      leaderTeamMap.set(leader.id, memberIds);
    });

  const staysByShipmentId = new Map<string, StayRecord[]>();
  for (const stay of stays || []) {
    if (!stay?.shipmentId) continue;
    const arr = staysByShipmentId.get(stay.shipmentId);
    if (arr) arr.push(stay);
    else staysByShipmentId.set(stay.shipmentId, [stay]);
  }

  for (const shipment of shipments || []) {
    if (!COUNTABLE_SET.has(String(shipment.status))) continue;
    const cargo = cargoMap.get(shipment.cargoId);
    if (!cargo) continue;

    const responsible = getCargoResponsible(cargo);
    const operatorId = shipment.embarcadorId && usersMap.has(shipment.embarcadorId)
      ? shipment.embarcadorId
      : (shipment.createdById && usersMap.has(shipment.createdById)
          ? shipment.createdById
          : resolveShipmentRequesterId(shipment, users));
    const operatorUser = usersMap.get(operatorId);

    const driverRate = shipment.driverFreightRateSnapshot || cargo.driverFreightValuePerTon || 0;
    const commissionRate = cargo.salespersonCommissionPerTon || 0;
    const shipStays = staysByShipmentId.get(shipment.id);
    const demurrageProfit = shipStays
      ? shipStays.reduce((sum, stay) => sum + ((stay.approvedValue || 0) - (stay.driverPaidValue || 0)), 0)
      : 0;

    const tonnage = Number(shipment.shipmentTonnage) || 0;
    const isFixed = isShipmentFixedFreight(shipment, cargo);
    const companyVal = getShipmentCompanyTotal(shipment, cargo);
    const driverVal = isFixed
      ? (Number(shipment.driverFreightValue) || (driverRate * tonnage))
      : (driverRate * tonnage);
    const netProfit = companyVal - driverVal - (commissionRate * tonnage) + demurrageProfit;

    // 1. Supervisor responsável da carga (3,0% s/ Lucro Líquido — exclusivo UserProfile.Supervisor)
    const resolvedSupervisorId = cargo.supervisorId || (cargo.history && cargo.history[0]?.userId) || cargo.createdById;
    const supUser = resolvedSupervisorId ? usersMap.get(resolvedSupervisorId) : null;
    const isEligibleSupervisor = Boolean(supUser && supUser.profile === UserProfile.Supervisor);

    if (isEligibleSupervisor && supUser) {
      if (!statsMap.has(supUser.id)) statsMap.set(supUser.id, createEmpty(supUser));
      const supStats = statsMap.get(supUser.id)!;
      const commVal = netProfit > 0 ? netProfit * 0.03 : 0;
      supStats.totalShipmentsCount += 1;
      supStats.totalTonnage += tonnage;
      supStats.netProfit += netProfit;
      supStats.supervisorShipmentsCount += 1;
      supStats.supervisorCommission += commVal;
      supStats.commission = supStats.supervisorCommission;
    }

    // 2. Gestor GO responsável da carga (Cenário A Próprio/Equipe ou Cenário B Comercial Externo)
    const isGestorGO = responsible.profile === UserProfile.AgenciadorLider;
    if (isGestorGO) {
      if (!statsMap.has(responsible.id)) statsMap.set(responsible.id, createEmpty(responsible));
      const respStats = statsMap.get(responsible.id)!;
      if (!isEligibleSupervisor || supUser?.id !== responsible.id) {
        respStats.totalShipmentsCount += 1;
        respStats.totalTonnage += tonnage;
        respStats.netProfit += netProfit;
      }

      const leaderTeam = leaderTeamMap.get(responsible.id) || new Set<string>();
      const isLeaderOperator =
        operatorId === responsible.id ||
        (!operatorId && (shipment.embarcadorId === responsible.id || shipment.createdById === responsible.id));
      const isTeamOperator =
        !isLeaderOperator &&
        (leaderTeam.has(operatorId) ||
          (shipment.embarcadorId ? leaderTeam.has(shipment.embarcadorId) : false) ||
          (shipment.createdById ? leaderTeam.has(shipment.createdById) : false));

      if (isLeaderOperator || isTeamOperator) {
        const resolvedTeamMemberId = leaderTeam.has(operatorId)
          ? operatorId
          : shipment.embarcadorId && leaderTeam.has(shipment.embarcadorId)
          ? shipment.embarcadorId
          : shipment.createdById && leaderTeam.has(shipment.createdById)
          ? shipment.createdById
          : operatorId;
        const teamMemberUser = usersMap.get(resolvedTeamMemberId) || operatorUser;
        const operatorShipperPct =
          isTeamOperator &&
          teamMemberUser?.shipperCommissionType === 'net_profit_pct' &&
          (teamMemberUser.shipperCommissionPercentage ?? 0) > 0
            ? Number(teamMemberUser.shipperCommissionPercentage)
            : 0;
        const rate = Math.max(0, respStats.teamRate - operatorShipperPct);
        const commVal = netProfit > 0 ? netProfit * (rate / 100) : 0;
        respStats.teamShipmentsCount += 1;
        respStats.teamCommission += commVal;
      } else {
        const rate = respStats.externalRate || 1.5;
        const commVal = netProfit > 0 ? netProfit * (rate / 100) : 0;
        respStats.externalShipmentsCount += 1;
        respStats.externalCommission += commVal;
      }

      respStats.commission = respStats.teamCommission + respStats.externalCommission;
    }

    // 3. Cenário A adicional: carga de terceiros operada por equipe de um Gestor GO
    leaderTeamMap.forEach((teamSet, leaderId) => {
      if (leaderId === responsible.id) return;
      const isLeaderOperator =
        operatorId === leaderId ||
        (!operatorId && (shipment.embarcadorId === leaderId || shipment.createdById === leaderId));
      const isTeamOperator =
        !isLeaderOperator &&
        (teamSet.has(operatorId) ||
          (shipment.embarcadorId ? teamSet.has(shipment.embarcadorId) : false) ||
          (shipment.createdById ? teamSet.has(shipment.createdById) : false));

      if (isLeaderOperator || isTeamOperator) {
        const leaderStat = statsMap.get(leaderId);
        if (!leaderStat) return;
        leaderStat.totalShipmentsCount += 1;
        leaderStat.totalTonnage += tonnage;
        leaderStat.netProfit += netProfit;

        const resolvedTeamMemberId = teamSet.has(operatorId)
          ? operatorId
          : shipment.embarcadorId && teamSet.has(shipment.embarcadorId)
          ? shipment.embarcadorId
          : shipment.createdById && teamSet.has(shipment.createdById)
          ? shipment.createdById
          : operatorId;
        const teamMemberUser = usersMap.get(resolvedTeamMemberId) || operatorUser;
        const operatorShipperPct =
          isTeamOperator &&
          teamMemberUser?.shipperCommissionType === 'net_profit_pct' &&
          (teamMemberUser.shipperCommissionPercentage ?? 0) > 0
            ? Number(teamMemberUser.shipperCommissionPercentage)
            : 0;
        const rate = Math.max(0, leaderStat.teamRate - operatorShipperPct);
        const commVal = netProfit > 0 ? netProfit * (rate / 100) : 0;
        leaderStat.teamShipmentsCount += 1;
        leaderStat.teamCommission += commVal;
        leaderStat.commission =
          leaderStat.teamCommission + leaderStat.externalCommission + leaderStat.supervisorCommission;
      }
    });
  }

  return statsMap;
}

export interface MonthlyOperatorCommissionPayable {
  id: string;
  userId: string;
  userName: string;
  userProfile: UserProfile;
  monthKey: string; // YYYY-MM
  monthLabel: string;
  dueDate: string; // YYYY-MM-DD (último dia do mês de competência)
  paymentDate?: string;
  amount: number;
  shipmentsCount: number;
  tonnage: number;
  ruleLabel: string;
  isPaid: boolean; // true automaticamente após virar o mês (monthKey < currentMonthKey)
  status: 'Pago' | 'Pendente';
  pixKey?: string;
}

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const formatMonthKey = (mk: string): string => {
  const [y, m] = mk.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${MONTH_NAMES_PT[idx] || m}/${y}`;
};

const getLastDayOfMonthYmd = (mk: string): string => {
  const [yStr, mStr] = mk.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (!y || !m) return `${mk}-28`;
  const lastDay = new Date(y, m, 0).getDate();
  return `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;
};

const isShipperProfile = (profile?: UserProfile): boolean =>
  profile === UserProfile.Embarcador || profile === UserProfile.AgenciadorEmbarque;

/**
 * Calcula TODAS as comissões de operadores agrupadas por mês (YYYY-MM) conforme a forma de comissão de cada perfil:
 * - Embarcador / Embarcador GO: R$/ton ou % sobre Lucro Líquido configurado no usuário
 * - Gestor GO / Supervisor: exatamente conforme Relatório Supervisão (25%/1,5% ou 3% s/ Lucro Líquido)
 *
 * Regra de Virada de Mês:
 * - Meses anteriores ao mês corrente (`monthKey < currentMonthKey`): status automático = 'Pago'
 * - Mês corrente (ou futuro): status = 'Pendente' (entra em 'A PAGAR')
 */
export function calculateOperatorCommissionsByMonth(
  shipments: Shipment[],
  cargos: Cargo[],
  users: User[],
  stays: StayRecord[] = [],
  branches: Branch[] = [],
  refDate: Date = new Date()
): MonthlyOperatorCommissionPayable[] {
  const currentMonthKey = toLocalYmd(refDate).slice(0, 7);
  const cargoMap = new Map((cargos || []).map(c => [c.id, c]));
  const usersMap = new Map((users || []).map(u => [u.id, u]));

  const staysByShipmentId = new Map<string, StayRecord[]>();
  for (const st of stays || []) {
    if (!st?.shipmentId) continue;
    const arr = staysByShipmentId.get(st.shipmentId);
    if (arr) arr.push(st);
    else staysByShipmentId.set(st.shipmentId, [st]);
  }

  // Agrupa embarques efetivados por mês (YYYY-MM)
  const shipmentsByMonth = new Map<string, Shipment[]>();
  for (const s of shipments || []) {
    if (!COUNTABLE_SET.has(String(s.status))) continue;
    const effYmd =
      getShipmentEffectiveDate(s) ||
      (s.scheduledDate ? parseDateToYmd(s.scheduledDate) : null) ||
      (s.createdAt ? s.createdAt.slice(0, 10) : null);
    if (!effYmd || effYmd.length < 7) continue;
    const mk = effYmd.slice(0, 7);
    const arr = shipmentsByMonth.get(mk) || [];
    arr.push(s);
    shipmentsByMonth.set(mk, arr);
  }

  const results: MonthlyOperatorCommissionPayable[] = [];

  shipmentsByMonth.forEach((monthShipments, monthKey) => {
    const isPastMonth = monthKey < currentMonthKey;
    const dueDate = getLastDayOfMonthYmd(monthKey);
    const monthLabel = formatMonthKey(monthKey);

    // 1. Comissões de Supervisão & Gestor GO (Relatório Supervisão)
    const supMap = calculateSupervisionCommissionsMap(monthShipments, cargos, users, stays);

    // 2. Comissões de Embarcadores / Embarcadores GO (Relatório Embarcadores)
    const shipperBuckets = new Map<string, { commission: number; shipmentsCount: number; tonnage: number }>();
    for (const s of monthShipments) {
      const opId = s.embarcadorId && usersMap.has(s.embarcadorId)
        ? s.embarcadorId
        : (s.createdById && usersMap.has(s.createdById)
            ? s.createdById
            : resolveShipmentRequesterId(s, users));
      if (!opId) continue;
      const opUser = usersMap.get(opId);
      if (!opUser || !isShipperProfile(opUser.profile)) continue;

      const bucket = shipperBuckets.get(opId) || { commission: 0, shipmentsCount: 0, tonnage: 0 };
      const tonnage = Number(s.shipmentTonnage) || 0;
      bucket.shipmentsCount += 1;
      bucket.tonnage += tonnage;

      const isPctModel =
        opUser.shipperCommissionType === 'net_profit_pct' &&
        (opUser.shipperCommissionPercentage ?? 0) > 0;

      if (isPctModel) {
        const cargo = cargoMap.get(s.cargoId);
        const isFixed = isShipmentFixedFreight(s, cargo);
        const companyVal = getShipmentCompanyTotal(s, cargo);
        const isVlrTonIcms = cargo?.freightPricingType === FreightPricingType.VlrTonIcms && !isFixed;
        const icmsPct = !isVlrTonIcms && cargo?.hasIcms ? (Number(cargo.icmsPercentage) || 0) / 100 : 0;
        const netCompanyVal = companyVal * (1 - icmsPct);
        const driverVal = Number(s.driverFreightValue) || 0;
        const salespersonComm = (cargo?.salespersonCommissionPerTon || 0) * tonnage;
        const sStays = staysByShipmentId.get(s.id);
        const demurrageProfit = sStays
          ? sStays.reduce((sum, st) => sum + ((st.approvedValue || 0) - (st.driverPaidValue || 0)), 0)
          : 0;
        const netProfit = netCompanyVal - driverVal - salespersonComm + demurrageProfit;
        if (netProfit > 0) {
          bucket.commission += netProfit * (Number(opUser.shipperCommissionPercentage) / 100);
        }
      } else {
        const ratePerTon = opUser.shipperCommissionPerTon ?? 2;
        bucket.commission += tonnage * ratePerTon;
      }

      shipperBuckets.set(opId, bucket);
    }

    // Consolida todos os usuários com comissão > 0 neste mês
    const seenUserIds = new Set<string>();

    // Embarcadores
    shipperBuckets.forEach((b, userId) => {
      const u = usersMap.get(userId);
      if (!u) return;
      const amount = Number(b.commission.toFixed(2));
      if (amount <= 0) return;
      seenUserIds.add(userId);

      const isPctModel = u.shipperCommissionType === 'net_profit_pct' && (u.shipperCommissionPercentage ?? 0) > 0;
      const branchName = u.shipperCommissionBranchId
        ? branches.find(br => br.id === u.shipperCommissionBranchId)?.name
        : undefined;
      const ratePerTon = u.shipperCommissionPerTon ?? 2;
      const ruleLabel = isPctModel
        ? `${u.shipperCommissionPercentage}% s/ Lucro (${branchName || 'Matriz'})`
        : `R$ ${ratePerTon.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/ton`;

      results.push({
        id: `op_comm_${userId}_${monthKey}`,
        userId,
        userName: u.name,
        userProfile: u.profile,
        monthKey,
        monthLabel,
        dueDate,
        paymentDate: isPastMonth ? dueDate : undefined,
        amount,
        shipmentsCount: b.shipmentsCount,
        tonnage: Number(b.tonnage.toFixed(2)),
        ruleLabel,
        isPaid: isPastMonth,
        status: isPastMonth ? 'Pago' : 'Pendente',
        pixKey: u.phone || u.email,
      });
    });

    // Supervisores & Gestores GO (perfis não-Embarcador)
    supMap.forEach((sup, userId) => {
      if (seenUserIds.has(userId)) return;
      if (isShipperProfile(sup.user.profile)) return;
      const amount = Number(sup.commission.toFixed(2));
      if (amount <= 0) return;

      let ruleLabel = 'Relatório Supervisão';
      if (sup.user.profile === UserProfile.Supervisor) {
        ruleLabel = 'Supervisor (3,0% s/ Lucro)';
      } else if (sup.user.profile === UserProfile.AgenciadorLider) {
        const parts: string[] = [];
        if (sup.teamCommission > 0) parts.push(`Equipe ${sup.teamRate}%`);
        if (sup.externalCommission > 0) parts.push(`Comercial ${sup.externalRate}%`);
        ruleLabel = `Gestor GO (${parts.join(' + ') || `${sup.teamRate}% / ${sup.externalRate}%`})`;
      }

      results.push({
        id: `op_comm_${userId}_${monthKey}`,
        userId,
        userName: sup.user.name,
        userProfile: sup.user.profile,
        monthKey,
        monthLabel,
        dueDate,
        paymentDate: isPastMonth ? dueDate : undefined,
        amount,
        shipmentsCount: sup.totalShipmentsCount,
        tonnage: Number(sup.totalTonnage.toFixed(2)),
        ruleLabel,
        isPaid: isPastMonth,
        status: isPastMonth ? 'Pago' : 'Pendente',
        pixKey: sup.user.phone || sup.user.email,
      });
    });
  });

  return results.sort((a, b) => b.monthKey.localeCompare(a.monthKey) || b.amount - a.amount);
}
