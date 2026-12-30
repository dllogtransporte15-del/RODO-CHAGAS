import React, { useMemo, useState, useEffect } from 'react';
import type { Shipment, User, Cargo } from '../../types';
import { ShipmentStatus, UserProfile, CargoStatus } from '../../types';
import { DollarSignIcon } from '../icons/DollarSignIcon';
import { StayRecord } from '../../utils/toolStorage';
import { resolveShipmentRequesterId } from '../../utils/shipperUtils';
import { getShipmentCompanyTotal, isShipmentFixedFreight } from '../../utils/freightPricing';
import { 
  Briefcase, 
  ChevronDown, 
  ChevronUp, 
  TrendingUp, 
  Truck, 
  Package, 
  Search, 
  Percent, 
  Info, 
  Award, 
  LayoutGrid, 
  Table as TableIcon, 
  X, 
  Users, 
  CheckCircle2,
  Layers,
  ArrowRight,
  Download,
  FileText
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SupervisorReportProps {
  shipments: Shipment[];
  cargos: Cargo[];
  users: User[];
  stays?: StayRecord[];
  currentUser?: User | null;
  companyLogo?: string | null;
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

export interface ShipmentCommissionDetail {
  shipment: Shipment;
  cargo: Cargo;
  tonnage: number;
  grossCompanyFreight: number;
  grossDriverFreight: number;
  netRevenue: number;
  netProfit: number;
  scenario: 'equipe' | 'terceiros' | 'padrao' | 'proprio' | 'supervisor';
  scenarioTag: string; // Ex: '[Próprio - 25% s/ Lucro]' ou '[Equipe - 25% s/ Lucro]' ou '[Terceiros - 1.5% s/ Fat.]'
  rate: number;
  calculationBase: number;
  calculationBaseLabel: string;
  commissionValue: number;
  operatorId: string;
  operatorName: string;
  isTeamOperator: boolean;
  operatorRoleType?: 'lider' | 'equipe' | 'externo' | 'supervisor';
}

export interface ResponsibleStats {
  user: User;
  isFallback: boolean;
  cargos: Cargo[];
  shipments: Shipment[];
  totalTonnage: number;
  grossCompanyFreight: number;
  grossDriverFreight: number;
  totalDemurrageProfit: number;
  totalDemurrageRevenue: number;
  netProfit: number;
  netRevenue: number;
  commission: number; // Total de comissão

  // Discriminação Híbrida do Agenciador Líder
  isLeader: boolean;
  teamRate: number; // Ex: 25%
  externalRate: number; // Ex: 1.5%

  // Cenário A: Equipe / Próprio
  teamShipmentsCount: number;
  teamTonnage: number;
  teamNetProfit: number;
  teamCommission: number;

  // Cenário B: Cargas Externas (Terceiros - Comercial 1,5%)
  externalShipmentsCount: number;
  externalTonnage: number;
  externalNetRevenue: number;
  externalNetProfit: number;
  externalCommission: number;

  // Cenário C: Supervisor Responsável da Carga (3,0% s/ Lucro Líquido)
  supervisorShipmentsCount: number;
  supervisorTonnage: number;
  supervisorNetProfit: number;
  supervisorCommission: number;

  // Detalhes por embarque
  shipmentDetails: ShipmentCommissionDetail[];
}

const COUNTABLE_STATUSES = [
  ShipmentStatus.AguardandoNota,
  ShipmentStatus.AguardandoAdiantamento,
  ShipmentStatus.AguardandoAgendamento,
  ShipmentStatus.AguardandoDescarga,
  ShipmentStatus.AguardandoPagamentoSaldo,
  ShipmentStatus.Finalizado
];

const SupervisorReport: React.FC<SupervisorReportProps> = ({ shipments, cargos, users, stays = [], currentUser, companyLogo = null }) => {
  const [selectedUserId, setSelectedUserId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [expandedUserIds, setExpandedUserIds] = useState<Record<string, boolean>>({});
  const [expandedSubTab, setExpandedSubTab] = useState<Record<string, 'fretes' | 'cargos' | 'equipe'>>({});
  const [selectedTeamMemberByLeader, setSelectedTeamMemberByLeader] = useState<Record<string, string>>({});
  const [showRuleModal, setShowRuleModal] = useState<boolean>(false);

  const toggleExpand = (userId: string) => {
    setExpandedUserIds(prev => ({
      ...prev,
      [userId]: !prev[userId]
    }));
  };

  const setSubTab = (userId: string, tab: 'fretes' | 'cargos' | 'equipe') => {
    setExpandedSubTab(prev => ({
      ...prev,
      [userId]: tab
    }));
  };

  const isRestricted = useMemo(() => {
    if (!currentUser) return false;
    return ![UserProfile.Admin, UserProfile.Diretor, UserProfile.Supervisor, UserProfile.AgenciadorLider].includes(currentUser.profile);
  }, [currentUser]);

  const allowedTeamIds = useMemo(() => {
    const set = new Set<string>();
    if (!currentUser) return set;
    set.add(currentUser.id);

    if (currentUser.profile === UserProfile.AgenciadorLider) {
      users
        .filter(u => isMemberOfLeaderBranchTeam(currentUser, u))
        .forEach(u => set.add(u.id));
    } else if (currentUser.profile === UserProfile.AgenciadorEmbarque) {
      const leader = currentUser.leaderId
        ? users.find(u => u.id === currentUser.leaderId)
        : currentUser.branchId
        ? users.find(u => u.profile === UserProfile.AgenciadorLider && u.branchId === currentUser.branchId)
        : undefined;
      if (leader) {
        set.add(leader.id);
        users
          .filter(u => isMemberOfLeaderBranchTeam(leader, u))
          .forEach(u => set.add(u.id));
      }
    }
    return set;
  }, [currentUser, users]);

  const usersMap = useMemo(() => new Map(users.map(u => [u.id, u])), [users]);
  const cargoMap = useMemo(() => new Map(cargos.map(c => [c.id, c])), [cargos]);

  // Função para determinar o Comercial Responsável por uma carga
  const getCargoResponsible = (cargo: Cargo): { user: User; isFallback: boolean } => {
    if (cargo.createdById && usersMap.has(cargo.createdById)) {
      return { user: usersMap.get(cargo.createdById)!, isFallback: false };
    }

    if (cargo.history && cargo.history.length > 0) {
      const creatorLog = cargo.history[0];
      if (creatorLog?.userId && usersMap.has(creatorLog.userId)) {
        return { user: usersMap.get(creatorLog.userId)!, isFallback: true };
      }
    }

    const fallbackUser: User = {
      id: cargo.createdById || 'sem-responsavel',
      name: cargo.salespersonName || 'Sem Responsável Definido',
      email: '',
      profile: UserProfile.Supervisor,
      active: true,
    };
    return { user: fallbackUser, isFallback: true };
  };

  // Motor de Cálculo comissionário híbrido (Supervisor 3% + Comercial 1,5% + Equipe)
  const responsibleStats = useMemo(() => {
    const statsMap = new Map<string, ResponsibleStats>();

    const createEmptyStats = (u: User, isFallback: boolean): ResponsibleStats => {
      const isLeader = u.profile === UserProfile.AgenciadorLider;
      const teamRate = u.leaderProfitCommissionRate !== undefined ? Number(u.leaderProfitCommissionRate) : 25;
      const externalRate = u.leaderRevenueCommissionRate !== undefined ? Number(u.leaderRevenueCommissionRate) : 1.5;
      return {
        user: u,
        isFallback,
        cargos: [],
        shipments: [],
        totalTonnage: 0,
        grossCompanyFreight: 0,
        grossDriverFreight: 0,
        totalDemurrageProfit: 0,
        totalDemurrageRevenue: 0,
        netProfit: 0,
        netRevenue: 0,
        commission: 0,
        isLeader,
        teamRate,
        externalRate,
        teamShipmentsCount: 0,
        teamTonnage: 0,
        teamNetProfit: 0,
        teamCommission: 0,
        externalShipmentsCount: 0,
        externalTonnage: 0,
        externalNetRevenue: 0,
        externalNetProfit: 0,
        externalCommission: 0,
        supervisorShipmentsCount: 0,
        supervisorTonnage: 0,
        supervisorNetProfit: 0,
        supervisorCommission: 0,
        shipmentDetails: [],
      };
    };

    // Pré-popula usuários elegíveis:
    users
      .filter(u => {
        if (isRestricted) {
          return allowedTeamIds.has(u.id);
        }
        return (
          u.profile === UserProfile.Supervisor || 
          u.profile === UserProfile.Coordenador ||
          u.profile === UserProfile.AgenciadorLider ||
          u.profile === UserProfile.Embarcador ||
          u.profile === UserProfile.Diretor ||
          u.profile === UserProfile.Admin
        );
      })
      .forEach(u => {
        statsMap.set(u.id, createEmptyStats(u, false));
      });

    // Mapeia cargas para seus responsáveis (Comercial e Supervisor)
    cargos.forEach(cargo => {
      const { user: responsible, isFallback } = getCargoResponsible(cargo);
      
      if (!isRestricted || allowedTeamIds.has(responsible.id)) {
        if (!statsMap.has(responsible.id)) {
          statsMap.set(responsible.id, createEmptyStats(responsible, isFallback));
        }
        const existingCargos = statsMap.get(responsible.id)!.cargos;
        if (!existingCargos.some(c => c.id === cargo.id)) {
          existingCargos.push(cargo);
        }
      }

      const resolvedSupervisorId = cargo.supervisorId || (cargo.history && cargo.history[0]?.userId) || cargo.createdById;
      if (resolvedSupervisorId) {
        const supUser = usersMap.get(resolvedSupervisorId);
        // GESTOR GO NÃO GANHA COMISSÃO DE SUPERVISOR: apenas UserProfile.Supervisor é elegível
        if (supUser && supUser.profile === UserProfile.Supervisor && (!isRestricted || allowedTeamIds.has(supUser.id))) {
          if (!statsMap.has(supUser.id)) {
            statsMap.set(supUser.id, createEmptyStats(supUser, false));
          }
          const supCargos = statsMap.get(supUser.id)!.cargos;
          if (!supCargos.some(c => c.id === cargo.id)) {
            supCargos.push(cargo);
          }
        }
      }
    });

    // Mapeamento de equipes por Líder (inclui vinculados por leaderId e embarcadores pertencentes à mesma filial)
    const leaderTeamMap = new Map<string, Set<string>>();
    users
      .filter(u => u.profile === UserProfile.AgenciadorLider)
      .forEach(leader => {
        const memberIds = new Set<string>();
        users
          .filter(u => isMemberOfLeaderBranchTeam(leader, u))
          .forEach(member => memberIds.add(member.id));
        leaderTeamMap.set(leader.id, memberIds);
      });

    // Processamento de cada embarque elegível
    shipments.forEach(shipment => {
      if (!COUNTABLE_STATUSES.includes(shipment.status)) return;

      const cargo = cargoMap.get(shipment.cargoId);
      if (!cargo) return;

      const { user: responsible } = getCargoResponsible(cargo);
      const operatorId = resolveShipmentRequesterId(shipment, users);
      const operatorUser = usersMap.get(operatorId);
      const operatorName = operatorUser ? operatorUser.name : (shipment.driverName || 'Operador');

      // Se for usuário restrito, só processa se envolver a equipe
      if (isRestricted) {
        const isTeamCargo = allowedTeamIds.has(responsible.id) || (cargo.supervisorId ? allowedTeamIds.has(cargo.supervisorId) : false);
        const isTeamOp = allowedTeamIds.has(operatorId) ||
          (shipment.embarcadorId ? allowedTeamIds.has(shipment.embarcadorId) : false) ||
          (shipment.createdById ? allowedTeamIds.has(shipment.createdById) : false);

        if (!isTeamCargo && !isTeamOp) {
          return;
        }
      }

      // Métricas financeiras do frete
      const grossRate = shipment.companyFreightRateSnapshot || cargo.companyFreightValuePerTon;
      const driverRate = shipment.driverFreightRateSnapshot || cargo.driverFreightValuePerTon;
      const commissionRate = cargo.salespersonCommissionPerTon || 0;

      const demurrageProfit = stays
        .filter(stay => stay.shipmentId === shipment.id)
        .reduce((sum, stay) => sum + ((stay.approvedValue || 0) - (stay.driverPaidValue || 0)), 0);

      const demurrageRevenue = stays
        .filter(stay => stay.shipmentId === shipment.id)
        .reduce((sum, stay) => sum + (stay.approvedValue || 0), 0);

      const tonnage = shipment.shipmentTonnage || 0;
      const isFixed = isShipmentFixedFreight(shipment, cargo);
      const companyVal = getShipmentCompanyTotal(shipment, cargo);
      const driverVal = isFixed
        ? (Number(shipment.driverFreightValue) || (driverRate * tonnage))
        : (driverRate * tonnage);
      const netRevenue = companyVal + demurrageRevenue;
      const netProfit = companyVal - driverVal - (commissionRate * tonnage) + demurrageProfit;

      // -------------------------------------------------------------
      // 1. REGRA DO SUPERVISOR RESPONSÁVEL DA CARGA (3,0% s/ Lucro)
      // REGRA INVIOLÁVEL: Gestor GO NÃO GANHA comissão de Supervisor!
      // Apenas usuários do perfil Supervisor (UserProfile.Supervisor) são elegíveis aos 3%.
      // -------------------------------------------------------------
      const resolvedSupervisorId = cargo.supervisorId || (cargo.history && cargo.history[0]?.userId) || cargo.createdById;
      const supUser = resolvedSupervisorId ? usersMap.get(resolvedSupervisorId) : null;
      const isEligibleSupervisor = supUser && supUser.profile === UserProfile.Supervisor;

      if (isEligibleSupervisor && (!isRestricted || allowedTeamIds.has(supUser.id))) {
        if (!statsMap.has(supUser.id)) {
          statsMap.set(supUser.id, createEmptyStats(supUser, false));
        }
        const supStats = statsMap.get(supUser.id)!;
        if (!supStats.shipments.some(s => s.id === shipment.id)) {
          supStats.shipments.push(shipment);
        }

        supStats.totalTonnage += tonnage;
        supStats.grossCompanyFreight += companyVal;
        supStats.grossDriverFreight += driverVal;
        supStats.totalDemurrageProfit += demurrageProfit;
        supStats.totalDemurrageRevenue += demurrageRevenue;
        supStats.netProfit += netProfit;
        supStats.netRevenue += netRevenue;

        const rate = 3.0;
        const commVal = netProfit > 0 ? netProfit * (rate / 100) : 0;
        supStats.supervisorShipmentsCount += 1;
        supStats.supervisorTonnage += tonnage;
        supStats.supervisorNetProfit += netProfit;
        supStats.supervisorCommission += commVal;
        supStats.commission = supStats.supervisorCommission;

        supStats.shipmentDetails.push({
          shipment,
          cargo,
          tonnage,
          grossCompanyFreight: companyVal,
          grossDriverFreight: driverVal,
          netRevenue,
          netProfit,
          scenario: 'supervisor',
          scenarioTag: `[Supervisor - ${rate.toFixed(1).replace('.', ',')}% s/ Lucro]`,
          rate,
          calculationBase: netProfit,
          calculationBaseLabel: 'Lucro Líquido',
          commissionValue: commVal,
          operatorId,
          operatorName,
          isTeamOperator: false,
          operatorRoleType: 'supervisor',
        });
      }

      // -------------------------------------------------------------
      // 2. REGRA DO COMERCIAL RESPONSÁVEL DA CARGA (EXCLUSIVO GESTOR GO)
      // Cenário A: Próprio / Equipe -> teamRate% s/ Lucro
      // Cenário B: Cargas Externas -> 1,5% s/ Lucro
      // -------------------------------------------------------------
      const isGestorGO = responsible.profile === UserProfile.AgenciadorLider;
      const respStats = statsMap.get(responsible.id);
      if (isGestorGO && respStats && (!isRestricted || allowedTeamIds.has(responsible.id))) {
        if (!respStats.shipments.some(s => s.id === shipment.id)) {
          respStats.shipments.push(shipment);
        }

        // Se o comercial for diferente do supervisor já computado acima, soma nos totais gerais
        if (!isEligibleSupervisor || supUser?.id !== responsible.id) {
          respStats.totalTonnage += tonnage;
          respStats.grossCompanyFreight += companyVal;
          respStats.grossDriverFreight += driverVal;
          respStats.totalDemurrageProfit += demurrageProfit;
          respStats.totalDemurrageRevenue += demurrageRevenue;
          respStats.netProfit += netProfit;
          respStats.netRevenue += netRevenue;
        }

        const leaderTeam = leaderTeamMap.get(responsible.id) || new Set<string>();

        const isLeaderOperator = operatorId === responsible.id || 
          (!operatorId && (shipment.embarcadorId === responsible.id || shipment.createdById === responsible.id));

        const isTeamOperator = !isLeaderOperator && (
          leaderTeam.has(operatorId) || 
          (shipment.embarcadorId ? leaderTeam.has(shipment.embarcadorId) : false) || 
          (shipment.createdById ? leaderTeam.has(shipment.createdById) : false)
        );

        if (isLeaderOperator || isTeamOperator) {
          // CENÁRIO A: Operação Própria ou de Equipe da Filial -> 25% s/ Lucro Líquido (NUNCA gera 1,5% externo)
          // Dos 25% da filial, desconta a % do embarcador da equipe (ex: 25% - 15% = 10% líquido para o gestor)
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
          respStats.teamTonnage += tonnage;
          respStats.teamNetProfit += netProfit;
          respStats.teamCommission += commVal;

          const roleType: 'lider' | 'equipe' | 'externo' = isLeaderOperator ? 'lider' : 'equipe';
          const scenarioTag = isLeaderOperator 
            ? `[Próprio - ${rate}% s/ Lucro]` 
            : operatorShipperPct > 0
            ? `[Equipe Filial - ${rate}% Gestor (${respStats.teamRate}% - ${operatorShipperPct}% Emb.)]`
            : `[Equipe Filial - ${rate}% s/ Lucro]`;

          respStats.shipmentDetails.push({
            shipment,
            cargo,
            tonnage,
            grossCompanyFreight: companyVal,
            grossDriverFreight: driverVal,
            netRevenue,
            netProfit,
            scenario: isLeaderOperator ? 'proprio' : 'equipe',
            scenarioTag,
            rate,
            calculationBase: netProfit,
            calculationBaseLabel: 'Lucro Líquido',
            commissionValue: commVal,
            operatorId,
            operatorName,
            isTeamOperator: isTeamOperator,
            operatorRoleType: roleType,
          });
        } else {
          // CENÁRIO B: Cargas Comerciais com Embarque Externo -> 1,5% s/ Lucro Líquido
          const rate = respStats.externalRate || 1.5;
          const commVal = netProfit > 0 ? netProfit * (rate / 100) : 0;
          respStats.externalShipmentsCount += 1;
          respStats.externalTonnage += tonnage;
          respStats.externalNetRevenue += netRevenue;
          respStats.externalNetProfit += netProfit;
          respStats.externalCommission += commVal;

          respStats.shipmentDetails.push({
            shipment,
            cargo,
            tonnage,
            grossCompanyFreight: companyVal,
            grossDriverFreight: driverVal,
            netRevenue,
            netProfit,
            scenario: 'terceiros',
            scenarioTag: `[Comercial - ${rate}% s/ Lucro]`,
            rate,
            calculationBase: netProfit,
            calculationBaseLabel: 'Lucro Líquido',
            commissionValue: commVal,
            operatorId,
            operatorName,
            isTeamOperator: false,
            operatorRoleType: 'externo',
          });
        }

        respStats.commission = respStats.teamCommission + respStats.externalCommission;
      }

      // -------------------------------------------------------------
      // 3. CENÁRIO A ADICIONAL: Carga de terceiros operada por equipe
      // -------------------------------------------------------------
      let handledByExternalLeaderTeam = false;
      leaderTeamMap.forEach((teamSet, leaderId) => {
        if (leaderId === responsible.id) return; // Já foi computado acima

        const isLeaderOperator = operatorId === leaderId ||
          (!operatorId && (shipment.embarcadorId === leaderId || shipment.createdById === leaderId));

        const isTeamOperator = !isLeaderOperator && (
          teamSet.has(operatorId) || 
          (shipment.embarcadorId ? teamSet.has(shipment.embarcadorId) : false) ||
          (shipment.createdById ? teamSet.has(shipment.createdById) : false)
        );

        if (isLeaderOperator || isTeamOperator) {
          handledByExternalLeaderTeam = true;
          const leaderStat = statsMap.get(leaderId);
          if (leaderStat && (!isRestricted || allowedTeamIds.has(leaderId))) {
            if (!leaderStat.cargos.some(c => c.id === cargo.id)) {
              leaderStat.cargos.push(cargo);
            }
            if (!leaderStat.shipments.some(s => s.id === shipment.id)) {
              leaderStat.shipments.push(shipment);
            }

            leaderStat.totalTonnage += tonnage;
            leaderStat.grossCompanyFreight += companyVal;
            leaderStat.grossDriverFreight += driverVal;
            leaderStat.totalDemurrageProfit += demurrageProfit;
            leaderStat.totalDemurrageRevenue += demurrageRevenue;
            leaderStat.netProfit += netProfit;
            leaderStat.netRevenue += netRevenue;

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
            leaderStat.teamTonnage += tonnage;
            leaderStat.teamNetProfit += netProfit;
            leaderStat.teamCommission += commVal;
            leaderStat.commission = leaderStat.teamCommission + leaderStat.externalCommission + leaderStat.supervisorCommission;

            const roleType: 'lider' | 'equipe' | 'externo' = isLeaderOperator ? 'lider' : 'equipe';
            const scenarioTag = isLeaderOperator 
              ? `[Próprio - ${rate}% s/ Lucro]` 
              : operatorShipperPct > 0
              ? `[Equipe Filial - ${rate}% Gestor (${leaderStat.teamRate}% - ${operatorShipperPct}% Emb.)]`
              : `[Equipe Filial - ${rate}% s/ Lucro]`;

            leaderStat.shipmentDetails.push({
              shipment,
              cargo,
              tonnage,
              grossCompanyFreight: companyVal,
              grossDriverFreight: driverVal,
              netRevenue,
              netProfit,
              scenario: isLeaderOperator ? 'proprio' : 'equipe',
              scenarioTag,
              rate,
              calculationBase: netProfit,
              calculationBaseLabel: 'Lucro Líquido',
              commissionValue: commVal,
              operatorId,
              operatorName,
              isTeamOperator: isTeamOperator,
              operatorRoleType: roleType,
            });
          }
        }
      });

      // -------------------------------------------------------------
      // 4. DEMAIS PERFIS (ex: Admin, Diretor, Coordenador, Embarcador):
      // Contabiliza embarques, volume, faturamento e lucro líquido no total
      // sem gerar comissão e sem duplicar caso já computado em 1 ou 3.
      // -------------------------------------------------------------
      if (
        !isGestorGO &&
        (!isEligibleSupervisor || supUser?.id !== responsible.id) &&
        !isEligibleSupervisor &&
        !handledByExternalLeaderTeam &&
        respStats &&
        (!isRestricted || allowedTeamIds.has(responsible.id))
      ) {
        if (!respStats.shipments.some(s => s.id === shipment.id)) {
          respStats.shipments.push(shipment);
        }
        respStats.totalTonnage += tonnage;
        respStats.grossCompanyFreight += companyVal;
        respStats.grossDriverFreight += driverVal;
        respStats.totalDemurrageProfit += demurrageProfit;
        respStats.totalDemurrageRevenue += demurrageRevenue;
        respStats.netProfit += netProfit;
        respStats.netRevenue += netRevenue;

        respStats.shipmentDetails.push({
          shipment,
          cargo,
          tonnage,
          grossCompanyFreight: companyVal,
          grossDriverFreight: driverVal,
          netRevenue,
          netProfit,
          scenario: 'padrao',
          scenarioTag: '[Sem Comissão]',
          rate: 0,
          calculationBase: netProfit,
          calculationBaseLabel: 'Lucro Líquido',
          commissionValue: 0,
          operatorId,
          operatorName,
          isTeamOperator: false,
        });
      }
    });

    const allStats = Array.from(statsMap.values())
      .filter(stat => {
        const hasShipmentHistory = stat.shipments.length > 0;
        const hasActiveCargo = stat.cargos.some(c => 
          c.status === CargoStatus.EmAndamento || 
          String(c.status).toLowerCase().includes('andamento')
        );
        return hasShipmentHistory || hasActiveCargo;
      });

    if (isRestricted) {
      return allStats
        .filter(stat => allowedTeamIds.has(stat.user.id))
        .sort((a, b) => b.commission - a.commission || b.netProfit - a.netProfit);
    }

    return allStats.sort((a, b) => b.commission - a.commission || b.netProfit - a.netProfit);
  }, [cargos, shipments, users, cargoMap, usersMap, stays, currentUser, isRestricted, allowedTeamIds]);

  useEffect(() => {
    if (isRestricted && currentUser) {
      if (responsibleStats.length === 1) {
        setSelectedUserId(currentUser.id);
      }
    }
  }, [isRestricted, currentUser, responsibleStats]);

  // Filtros aplicados
  const filteredStats = useMemo(() => {
    return responsibleStats.filter(stat => {
      const matchesUser = selectedUserId === 'all' || stat.user.id === selectedUserId;
      const matchesSearch = searchTerm.trim() === '' || 
        stat.user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        stat.user.profile.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesUser && matchesSearch;
    });
  }, [responsibleStats, selectedUserId, searchTerm]);

  // Totais consolidados (deduplicados por carga/embarque para evitar dupla contagem nos KPIs gerais)
  const totals = useMemo(() => {
    const uniqueCargoIds = new Set<string>();
    const uniqueShipments = new Map<string, ShipmentCommissionDetail>();

    const baseTotals = filteredStats.reduce((acc, curr) => {
      curr.cargos.forEach(c => uniqueCargoIds.add(c.id));
      curr.shipmentDetails.forEach(detail => {
        if (!uniqueShipments.has(detail.shipment.id)) {
          uniqueShipments.set(detail.shipment.id, detail);
        }
      });

      return {
        commission: acc.commission + curr.commission,

        teamShipmentsCount: acc.teamShipmentsCount + curr.teamShipmentsCount,
        teamNetProfit: acc.teamNetProfit + curr.teamNetProfit,
        teamCommission: acc.teamCommission + curr.teamCommission,

        externalShipmentsCount: acc.externalShipmentsCount + curr.externalShipmentsCount,
        externalNetRevenue: acc.externalNetRevenue + curr.externalNetRevenue,
        externalNetProfit: acc.externalNetProfit + curr.externalNetProfit,
        externalCommission: acc.externalCommission + curr.externalCommission,

        supervisorShipmentsCount: acc.supervisorShipmentsCount + curr.supervisorShipmentsCount,
        supervisorNetProfit: acc.supervisorNetProfit + curr.supervisorNetProfit,
        supervisorCommission: acc.supervisorCommission + curr.supervisorCommission,
      };
    }, {
      commission: 0,
      teamShipmentsCount: 0,
      teamNetProfit: 0,
      teamCommission: 0,
      externalShipmentsCount: 0,
      externalNetRevenue: 0,
      externalNetProfit: 0,
      externalCommission: 0,
      supervisorShipmentsCount: 0,
      supervisorNetProfit: 0,
      supervisorCommission: 0,
    });

    let tonnage = 0;
    let grossCompany = 0;
    let grossDriver = 0;
    let netProfit = 0;
    let netRevenue = 0;
    const uniqueCommercialShipments = new Map<string, ShipmentCommissionDetail>();

    filteredStats.forEach(stat => {
      if (stat.user.profile === UserProfile.AgenciadorLider) {
        stat.shipmentDetails.forEach(detail => {
          if (!uniqueCommercialShipments.has(detail.shipment.id)) {
            uniqueCommercialShipments.set(detail.shipment.id, detail);
          }
        });
      }
    });

    uniqueShipments.forEach(detail => {
      tonnage += detail.tonnage;
      grossCompany += detail.grossCompanyFreight;
      grossDriver += detail.grossDriverFreight;
      netProfit += detail.netProfit;
      netRevenue += detail.netRevenue;
    });

    let commercialNetProfit = 0;
    uniqueCommercialShipments.forEach(detail => {
      commercialNetProfit += detail.netProfit;
    });

    return {
      ...baseTotals,
      cargosCount: uniqueCargoIds.size,
      shipmentsCount: uniqueShipments.size,
      tonnage,
      grossCompany,
      grossDriver,
      netProfit,
      netRevenue,
      commercialNetProfit,
    };
  }, [filteredStats]);

  const formatCurrency = (val: number) => {
    return (val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  // Calcula o resumo e comissão individual de cada embarcador da equipe de um Gestor
  const getTeamMembersBreakdown = (stat: ResponsibleStats) => {
    const teamShipments = stat.shipmentDetails.filter(d => d.operatorRoleType === 'equipe');
    const grouped = new Map<
      string,
      {
        memberId: string;
        memberName: string;
        memberUser?: User;
        commissionRuleLabel: string;
        shipments: { detail: ShipmentCommissionDetail; memberCommission: number }[];
        totalTonnage: number;
        totalNetProfit: number;
        totalMemberCommission: number;
        totalLeaderCommission: number;
      }
    >();

    for (const detail of teamShipments) {
      const memberUser = usersMap.get(detail.operatorId);
      const isPctModel =
        memberUser?.shipperCommissionType === 'net_profit_pct' &&
        (memberUser.shipperCommissionPercentage ?? 0) > 0;
      const shipperPct = Number(memberUser?.shipperCommissionPercentage ?? 0);
      const ratePerTon = memberUser?.shipperCommissionPerTon ?? 2;

      const memberCommission = isPctModel
        ? detail.netProfit > 0
          ? detail.netProfit * (shipperPct / 100)
          : 0
        : detail.tonnage * ratePerTon;

      const commissionRuleLabel = isPctModel
        ? `${shipperPct}% s/ Lucro Líquido`
        : `R$ ${ratePerTon.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/ton`;

      let entry = grouped.get(detail.operatorId);
      if (!entry) {
        entry = {
          memberId: detail.operatorId,
          memberName: detail.operatorName,
          memberUser,
          commissionRuleLabel,
          shipments: [],
          totalTonnage: 0,
          totalNetProfit: 0,
          totalMemberCommission: 0,
          totalLeaderCommission: 0,
        };
        grouped.set(detail.operatorId, entry);
      }

      entry.shipments.push({ detail, memberCommission });
      entry.totalTonnage += detail.tonnage;
      entry.totalNetProfit += detail.netProfit;
      entry.totalMemberCommission += memberCommission;
      entry.totalLeaderCommission += detail.commissionValue;
    }

    return Array.from(grouped.values()).sort((a, b) => b.totalMemberCommission - a.totalMemberCommission);
  };

  // Gera PDF oficial da RodoChagas com a logo e o resultado detalhado da comissão do embarcador da equipe
  const handleExportTeamMemberPDF = (
    leaderName: string,
    member: ReturnType<typeof getTeamMembersBreakdown>[number]
  ) => {
    const doc = new jsPDF('landscape');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Cabeçalho corporativo RodoChagas (#1D3B8D + faixa laranja #F16421)
    doc.setFillColor(29, 59, 141);
    doc.rect(0, 0, pageWidth, 26, 'F');
    doc.setFillColor(241, 100, 33);
    doc.rect(0, 26, pageWidth, 2, 'F');

    // Logo da RodoChagas no topo direito
    if (companyLogo) {
      try {
        doc.addImage(companyLogo, 'PNG', pageWidth - 14 - 38, 4.5, 38, 17);
      } catch (e) {
        console.warn('Não foi possível renderizar a logo no PDF:', e);
      }
    }

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.setFont('helvetica', 'bold');
    doc.text('RODOCHAGAS LOGÍSTICA — COMISSÃO DE EQUIPE', 14, 11);

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Embarcador: ${member.memberName}   |   Gestor: ${leaderName}   |   Regra: ${member.commissionRuleLabel}`,
      14,
      19
    );

    const generatedAt = new Date().toLocaleString('pt-BR');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8.5);
    doc.text(`Emitido em: ${generatedAt}`, 14, 34);

    // Cards de resumo executivo
    const boxY = 38;
    const boxH = 18;
    const gap = 5;
    const boxW = (pageWidth - 28 - gap * 3) / 4;

    const summaryBoxes = [
      { label: 'EMBARQUES EFETIVADOS', value: String(member.shipments.length), accent: [29, 59, 141] as [number, number, number] },
      { label: 'VOLUME TOTAL', value: `${member.totalTonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ton`, accent: [15, 23, 42] as [number, number, number] },
      { label: 'LUCRO LÍQUIDO GERADO', value: formatCurrency(member.totalNetProfit), accent: [15, 118, 110] as [number, number, number] },
      { label: 'COMISSÃO DO EMBARCADOR', value: formatCurrency(member.totalMemberCommission), accent: [241, 100, 33] as [number, number, number] },
    ];

    summaryBoxes.forEach((box, idx) => {
      const x = 14 + idx * (boxW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, boxY, boxW, boxH, 2.5, 2.5, 'FD');

      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text(box.label, x + 4, boxY + 6);

      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(box.accent[0], box.accent[1], box.accent[2]);
      doc.text(box.value, x + 4, boxY + 14);
    });

    // Tabela detalhada dos embarques do embarcador da equipe
    const tableBody = member.shipments.map(({ detail, memberCommission }) => {
      const dateStr = detail.shipment.scheduledDate
        ? detail.shipment.scheduledDate.split('-').reverse().join('/')
        : new Date(detail.shipment.createdAt).toLocaleDateString('pt-BR');
      return [
        `#${detail.cargo.sequenceId}`,
        detail.shipment.horsePlate || detail.shipment.id,
        dateStr,
        `${detail.cargo.origin} -> ${detail.cargo.destination}`,
        `${detail.tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t`,
        formatCurrency(detail.grossCompanyFreight),
        formatCurrency(detail.netProfit),
        member.commissionRuleLabel,
        formatCurrency(memberCommission),
      ];
    });

    autoTable(doc, {
      startY: boxY + boxH + 6,
      head: [['Carga', 'Placa', 'Data', 'Rota', 'Volume', 'Frete Empresa', 'Lucro Líquido', 'Regra', 'Comissão']],
      body: tableBody,
      foot: [[
        'TOTAL',
        `${member.shipments.length} emb.`,
        '',
        '',
        `${member.totalTonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t`,
        formatCurrency(member.shipments.reduce((s, i) => s + i.detail.grossCompanyFreight, 0)),
        formatCurrency(member.totalNetProfit),
        '',
        formatCurrency(member.totalMemberCommission),
      ]],
      theme: 'striped',
      headStyles: {
        fillColor: [29, 59, 141],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontSize: 8.5,
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 8,
        cellPadding: 2.5,
      },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold', textColor: [21, 128, 61] },
      },
    });

    // Rodapé
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text('Rodochagas Logística — Demonstrativo Detalhado de Comissão de Equipe', 14, pageHeight - 8);

    const safeName = member.memberName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    doc.save(`comissao_equipe_${safeName}_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const getProfileBadgeColor = (profile: UserProfile | string) => {
    switch (profile) {
      case UserProfile.AgenciadorLider:
        return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
      case UserProfile.Supervisor:
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-800';
      case UserProfile.Coordenador:
        return 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border-purple-200 dark:border-purple-800';
      case UserProfile.AgenciadorEmbarque:
        return 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800';
      case UserProfile.Comercial:
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
      case UserProfile.Diretor:
      case UserProfile.Admin:
        return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-800';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-600';
    }
  };

  const selectedLeaderStat = useMemo(() => {
    if (selectedUserId !== 'all') {
      return filteredStats.find(s => s.user.id === selectedUserId && s.isLeader);
    }
    return null;
  }, [selectedUserId, filteredStats]);

  // Ranking de pagamentos por embarcador (PIX Fretebras vs Conta Bancária Padrão)
  const paymentRankingStats = useMemo(() => {
    const map = new Map<string, {
      operatorId: string;
      name: string;
      profile: string;
      fretebrasCount: number;
      padraoCount: number;
      uninformedCount: number;
      totalCount: number;
    }>();

    let totalFretebras = 0;
    let totalPadrao = 0;
    let totalUninformed = 0;

    shipments.forEach(shipment => {
      if (shipment.status === ShipmentStatus.Cancelado) return;
      const opId = resolveShipmentRequesterId(shipment, users) || shipment.embarcadorId || shipment.createdById || 'desconhecido';
      if (isRestricted && !allowedTeamIds.has(opId)) return;
      if (selectedUserId !== 'all' && opId !== selectedUserId) return;

      const opUser = usersMap.get(opId);
      const name = opUser?.name || 'Operador não identificado';
      const profile = opUser?.profile || 'Operador';

      if (searchTerm.trim() !== '') {
        const q = searchTerm.toLowerCase();
        if (!name.toLowerCase().includes(q) && !profile.toLowerCase().includes(q)) return;
      }

      if (!map.has(opId)) {
        map.set(opId, {
          operatorId: opId,
          name,
          profile,
          fretebrasCount: 0,
          padraoCount: 0,
          uninformedCount: 0,
          totalCount: 0,
        });
      }

      const entry = map.get(opId)!;
      entry.totalCount += 1;

      if (shipment.paymentAccountType === 'fretebras') {
        entry.fretebrasCount += 1;
        totalFretebras += 1;
      } else if (shipment.paymentAccountType === 'padrao') {
        entry.padraoCount += 1;
        totalPadrao += 1;
      } else {
        entry.uninformedCount += 1;
        totalUninformed += 1;
      }
    });

    const ranked = Array.from(map.values()).sort(
      (a, b) =>
        b.fretebrasCount - a.fretebrasCount ||
        b.padraoCount - a.padraoCount ||
        b.totalCount - a.totalCount
    );

    return {
      ranked,
      totalFretebras,
      totalPadrao,
      totalUninformed,
      totalAll: totalFretebras + totalPadrao + totalUninformed,
    };
  }, [shipments, users, usersMap, isRestricted, allowedTeamIds, selectedUserId, searchTerm]);

  return (
    <div className="space-y-5 w-full">
      {/* BARRA SUPERIOR INTEGRADA E OTIMIZADA */}
      <div className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-md p-4 rounded-2xl border border-gray-200/60 dark:border-gray-700/60 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Lado Esquerdo: Identificação & Regra */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/10 dark:bg-indigo-400/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-bold shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-black text-gray-900 dark:text-white tracking-tight">
                Relatório Supervisão & Gestores GO
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-300/40 flex items-center gap-1">
                <Percent className="w-3 h-3" /> Regra Híbrida Ativa
              </span>
              <button
                type="button"
                onClick={() => setShowRuleModal(true)}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 font-medium cursor-pointer"
                title="Ver regra de apuração"
              >
                <Info className="w-3.5 h-3.5" />
                <span>Entender Regra</span>
              </button>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Apuração detalhada de comissões com distinção transparente de operações próprias e externas.
            </p>
          </div>
        </div>

        {/* Lado Direito: Alternador de Visualização & Filtros Rápidos */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Alternador de Modo de Exibição */}
          <div className="flex items-center p-1 bg-gray-100 dark:bg-gray-700/60 rounded-xl border border-gray-200/50 dark:border-gray-600/50">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
              title="Visualização em Tabela Expandida"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Tabela</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
              title="Visualização em Cards Laterais (2 Colunas)"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>

          {/* Campo de Busca Rápida */}
          <div className="relative min-w-[180px] sm:min-w-[210px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar responsável..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-800 dark:text-gray-200"
            />
          </div>

          {/* Seletor de Responsável */}
          {isRestricted ? (
            responsibleStats.length <= 1 ? (
              <div className="flex items-center gap-2 px-3.5 py-1.5 text-xs bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60 rounded-xl font-bold shadow-xs">
                <Award className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span className="truncate">{responsibleStats[0]?.user.name || currentUser?.name} ({responsibleStats[0]?.user.profile || currentUser?.profile})</span>
              </div>
            ) : (
              <div className="min-w-[190px]">
                <select
                  value={selectedUserId}
                  onChange={e => setSelectedUserId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-800 dark:text-gray-200 font-medium"
                >
                  <option value="all">Minha Equipe ({responsibleStats.length})</option>
                  {responsibleStats.map(s => (
                    <option key={s.user.id} value={s.user.id}>
                      {s.user.name} ({s.user.profile})
                    </option>
                  ))}
                </select>
              </div>
            )
          ) : (
            <div className="min-w-[190px]">
              <select
                value={selectedUserId}
                onChange={e => setSelectedUserId(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-800 dark:text-gray-200 font-medium"
              >
                <option value="all">Todos os Responsáveis ({responsibleStats.length})</option>
                {responsibleStats.map(s => (
                  <option key={s.user.id} value={s.user.id}>
                    {s.user.name} ({s.user.profile})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* CARDS DE KPIS CONSOLIDADOS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Card 1: Cargas Ativas */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Cargas Ativas</p>
            <p className="text-base font-black text-gray-900 dark:text-white truncate">{totals.cargosCount}</p>
          </div>
        </div>

        {/* Card 2: Embarques */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Embarques Efetivados</p>
            <p className="text-base font-black text-gray-900 dark:text-white truncate">{totals.shipmentsCount}</p>
          </div>
        </div>

        {/* Card 3: Resultado Supervisores */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 shrink-0">
            <DollarSignIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Resultado Supervisores</p>
            <p className="text-base font-black text-gray-900 dark:text-white truncate">{formatCurrency(totals.netProfit)}</p>
          </div>
        </div>

        {/* Card 4: Resultado Comercial (Gestor GO) */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 shrink-0">
            <DollarSignIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Resultado Comercial</p>
            <p className="text-base font-black text-gray-900 dark:text-white truncate">{formatCurrency(totals.commercialNetProfit)}</p>
            <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold truncate">Gestor GO</p>
          </div>
        </div>

        {/* Card 4: Total Geral de Comissão */}
        <div className="p-3.5 rounded-xl bg-gradient-to-br from-emerald-500/15 via-emerald-500/5 to-transparent border border-emerald-500/40 dark:border-emerald-500/30 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Total de Comissões
            </span>
            <span className="text-[9px] font-extrabold bg-emerald-200/80 dark:bg-emerald-800/80 text-emerald-800 dark:text-emerald-200 px-1.5 py-0.2 rounded-full">
              Líquido
            </span>
          </div>
          <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(selectedLeaderStat ? selectedLeaderStat.commission : totals.commission)}
          </p>
          <p className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 truncate mt-1 font-medium">
            {selectedLeaderStat ? `Apurado para ${selectedLeaderStat.user.name}` : 'Apurado para todos os elegíveis'}
          </p>
        </div>
      </div>

      {/* ÁREA PRINCIPAL: LISTAGEM UTILIZANDO OS ESPAÇOS LATERAIS */}
      {filteredStats.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-12 text-center text-gray-500 dark:text-gray-400 border border-gray-100 dark:border-gray-700">
          <Briefcase className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-3" />
          <p className="font-semibold text-base">Nenhum responsável encontrado</p>
          <p className="text-xs">Ajuste os filtros de busca ou período selecionado.</p>
        </div>
      ) : viewMode === 'table' ? (
        /* ========================================================================= */
        /* MODO 1: TABELA EXECUTIVA CONSOLIDADA (COM DISCRIMINAÇÃO DETALHADA)        */
        /* ========================================================================= */
        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden w-full">
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50/80 dark:bg-gray-900/50 border-b border-gray-200/80 dark:border-gray-700/80 font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 text-[11px]">
                  <th className="py-3 px-4">Responsável</th>
                  <th className="py-3 px-3 text-center">Perfil</th>
                  <th className="py-3 px-3 text-right">Cargas</th>
                  <th className="py-3 px-3 text-right">Embarques</th>
                  <th className="py-3 px-3 text-right">Volume (Ton)</th>
                  <th className="py-3 px-3 text-right">Frete Empresa</th>
                  <th className="py-3 px-3 text-right">Lucro Líquido</th>
                  <th className="py-3 px-4 text-left">Discriminação das Comissões</th>
                  <th className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 font-black">Total Comissão</th>
                  <th className="py-3 px-3 text-center">Detalhamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60 font-medium">
                {filteredStats.map(stat => {
                  const isExpanded = !!expandedUserIds[stat.user.id];
                  const currentSubTab = expandedSubTab[stat.user.id] || 'fretes';

                  return (
                    <React.Fragment key={stat.user.id}>
                      <tr className={`hover:bg-gray-50/80 dark:hover:bg-gray-700/40 transition-colors ${isExpanded ? 'bg-indigo-50/20 dark:bg-indigo-950/20' : ''}`}>
                        {/* Nome + Avatar */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-600 flex items-center justify-center text-white font-black text-xs shrink-0 shadow-xs">
                              {stat.user.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <span className="font-bold text-gray-900 dark:text-white block text-sm">
                                {stat.user.name}
                              </span>
                              {stat.isFallback && (
                                <span className="text-[10px] text-amber-600 dark:text-amber-400">
                                  Criador Original
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Perfil */}
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getProfileBadgeColor(stat.user.profile)}`}>
                            {stat.user.profile}
                          </span>
                        </td>

                        {/* Cargas */}
                        <td className="py-3 px-3 text-right whitespace-nowrap font-bold text-gray-800 dark:text-gray-200">
                          {stat.cargos.length}
                        </td>

                        {/* Embarques */}
                        <td className="py-3 px-3 text-right whitespace-nowrap font-bold text-gray-800 dark:text-gray-200">
                          {stat.shipments.length}
                        </td>

                        {/* Volume */}
                        <td className="py-3 px-3 text-right whitespace-nowrap text-gray-700 dark:text-gray-300 font-semibold">
                          {stat.totalTonnage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                        </td>

                        {/* Frete Empresa */}
                        <td className="py-3 px-3 text-right whitespace-nowrap text-gray-700 dark:text-gray-300">
                          {formatCurrency(stat.grossCompanyFreight)}
                        </td>

                        {/* Lucro Líquido */}
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span className={`font-black text-sm ${stat.netProfit >= 0 ? 'text-gray-900 dark:text-white' : 'text-red-500'}`}>
                            {formatCurrency(stat.netProfit)}
                          </span>
                        </td>

                        {/* Discriminação da Comissão (3 Categorias: Equipe, Comercial Externo, Supervisor) */}
                        <td className="py-3 px-4 min-w-[290px]">
                          <div className="space-y-1.5 py-0.5">
                            {stat.user.profile === UserProfile.AgenciadorLider && stat.teamCommission > 0 && (
                              <div className="flex items-center justify-between text-[11px] gap-2">
                                <span className="inline-flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/40">
                                  <span>Equipe ({stat.teamRate}% s/ Lucro):</span>
                                  <span className="text-[10px] opacity-75">{stat.teamShipmentsCount} fretes</span>
                                </span>
                                <span className="font-black text-indigo-700 dark:text-indigo-300">
                                  {formatCurrency(stat.teamCommission)}
                                </span>
                              </div>
                            )}
                            {stat.user.profile === UserProfile.AgenciadorLider && stat.externalCommission > 0 && (
                              <div className="flex items-center justify-between text-[11px] gap-2">
                                <span className="inline-flex items-center gap-1 font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded border border-blue-200/60 dark:border-blue-800/40">
                                  <span>Comercial ({stat.externalRate}% s/ Lucro):</span>
                                  <span className="text-[10px] opacity-75">{stat.externalShipmentsCount} fretes</span>
                                </span>
                                <span className="font-black text-blue-700 dark:text-blue-300">
                                  {formatCurrency(stat.externalCommission)}
                                </span>
                              </div>
                            )}
                            {stat.user.profile === UserProfile.Supervisor && stat.supervisorCommission > 0 && (
                              <div className="flex items-center justify-between text-[11px] gap-2">
                                <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200/60 dark:border-amber-800/40">
                                  <span>Supervisor (3,0% s/ Lucro):</span>
                                  <span className="text-[10px] opacity-75">{stat.supervisorShipmentsCount} fretes</span>
                                </span>
                                <span className="font-black text-amber-700 dark:text-amber-300">
                                  {formatCurrency(stat.supervisorCommission)}
                                </span>
                              </div>
                            )}
                            {stat.teamCommission === 0 && stat.externalCommission === 0 && stat.supervisorCommission === 0 && (
                              <span className="text-[11px] text-gray-400 italic">Sem comissões apuradas</span>
                            )}
                          </div>
                        </td>

                        {/* Total Comissão */}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span className="inline-block px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 font-black text-sm text-emerald-600 dark:text-emerald-400 shadow-xs">
                            {formatCurrency(stat.commission)}
                          </span>
                        </td>

                        {/* Ações / Expandir */}
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleExpand(stat.user.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 transition-colors cursor-pointer"
                            title={isExpanded ? 'Recolher detalhes' : 'Ver fretes e comissões'}
                          >
                            <span>{stat.shipmentDetails.length} fretes</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      </tr>

                      {/* LINHA EXPANSÍVEL: DISCRIMINAÇÃO DETALHADA POR FRETE / CARGA */}
                      {isExpanded && (
                        <tr className="bg-gray-50/70 dark:bg-gray-900/60">
                          <td colSpan={10} className="p-4 border-y border-gray-200/60 dark:border-gray-700/60">
                            <div className="bg-white dark:bg-gray-800 rounded-2xl p-4 border border-gray-200/80 dark:border-gray-700/80 shadow-xs space-y-4">
                              {/* Cabeçalho da Expansão com Alternador de Sub-Abas */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-700 gap-3">
                                <div className="flex items-center gap-2">
                                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-800 dark:text-gray-200">
                                    Detalhamento de Comissões — {stat.user.name}
                                  </h4>
                                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                                    Total: {formatCurrency(stat.commission)}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 p-1 bg-gray-100 dark:bg-gray-700/60 rounded-xl">
                                  <button
                                    type="button"
                                    onClick={() => setSubTab(stat.user.id, 'fretes')}
                                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                      currentSubTab === 'fretes'
                                        ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                                    }`}
                                  >
                                    Listagem por Frete / Embarque ({stat.shipmentDetails.length})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSubTab(stat.user.id, 'cargos')}
                                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                      currentSubTab === 'cargos'
                                        ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                                    }`}
                                  >
                                    Resumo por Cargas ({stat.cargos.length})
                                  </button>
                                  {stat.isLeader && (() => {
                                    const teamBreakdown = getTeamMembersBreakdown(stat);
                                    if (teamBreakdown.length === 0) return null;
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => setSubTab(stat.user.id, 'equipe')}
                                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                                          currentSubTab === 'equipe'
                                            ? 'bg-[#1D3B8D] text-white shadow-xs'
                                            : 'text-indigo-600 dark:text-indigo-300 hover:bg-white/60 dark:hover:bg-gray-800/60'
                                        }`}
                                      >
                                        <Users className="w-3.5 h-3.5" />
                                        Resultado da Equipe ({teamBreakdown.length})
                                      </button>
                                    );
                                  })()}
                                </div>
                              </div>

                              {/* SUB-ABA 1: LISTAGEM POR FRETE / EMBARQUE (DISCRIMINAÇÃO TRANSPARENTE E TAGS) */}
                              {currentSubTab === 'fretes' && (
                                <div className="overflow-x-auto">
                                  {stat.shipmentDetails.length === 0 ? (
                                    <p className="text-xs text-gray-400 italic py-4 text-center">Nenhum frete efetivado encontrado para este período.</p>
                                  ) : (
                                    <table className="w-full text-left text-xs">
                                      <thead>
                                        <tr className="border-b border-gray-200/70 dark:border-gray-700/70 text-gray-400 uppercase text-[10px] font-bold">
                                          <th className="py-2.5 px-3">#Seq / Carga</th>
                                          <th className="py-2.5 px-3">Rota</th>
                                          <th className="py-2.5 px-3">Agenciador / Operador</th>
                                          <th className="py-2.5 px-3 text-right">Volume</th>
                                          <th className="py-2.5 px-3 text-right">Base de Cálculo</th>
                                          <th className="py-2.5 px-3 text-center">Origem / Regra</th>
                                          <th className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400 font-black">Comissão Apurada</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60 font-medium">
                                        {stat.shipmentDetails.map((detail, idx) => (
                                          <tr key={`${detail.shipment.id}-${idx}`} className="hover:bg-gray-50/60 dark:hover:bg-gray-700/30 transition-colors">
                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                                #{detail.cargo.sequenceId}
                                              </span>
                                              <span className="text-[10px] text-gray-400 block font-mono">
                                                {detail.shipment.horsePlate || detail.shipment.id}
                                              </span>
                                            </td>

                                            <td className="py-2.5 px-3 whitespace-nowrap text-gray-800 dark:text-gray-200">
                                              {detail.cargo.origin} <span className="text-gray-400">→</span> {detail.cargo.destination}
                                            </td>

                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                              <div className="flex items-center gap-1.5">
                                                <span className="font-semibold text-gray-800 dark:text-gray-200">
                                                  {detail.operatorName}
                                                </span>
                                                {detail.operatorRoleType === 'lider' ? (
                                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                                    Gestor GO
                                                  </span>
                                                ) : detail.operatorRoleType === 'equipe' ? (
                                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                                    Equipe
                                                  </span>
                                                ) : (
                                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                                    Externo
                                                  </span>
                                                )}
                                              </div>
                                            </td>

                                            <td className="py-2.5 px-3 text-right whitespace-nowrap text-gray-700 dark:text-gray-300 font-semibold">
                                              {detail.tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ton
                                            </td>

                                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                              <span className="font-bold text-gray-900 dark:text-white block">
                                                {formatCurrency(detail.calculationBase)}
                                              </span>
                                              <span className="text-[10px] text-gray-400 block">
                                                {detail.calculationBaseLabel}
                                              </span>
                                            </td>

                                            {/* Tag / Regra Conforme Especificação */}
                                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                              <span className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-black border ${
                                                detail.scenario === 'supervisor'
                                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                                  : detail.scenario === 'proprio'
                                                  ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                                                  : detail.scenario === 'equipe'
                                                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                                                  : detail.scenario === 'terceiros'
                                                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                              }`}>
                                                {detail.scenarioTag}
                                              </span>
                                            </td>

                                            {/* Valor Apurado */}
                                            <td className="py-2.5 px-3 text-right whitespace-nowrap font-black text-sm text-emerald-600 dark:text-emerald-400">
                                              {formatCurrency(detail.commissionValue)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  )}
                                </div>
                              )}

                              {/* SUB-ABA 2: RESUMO POR CARGAS */}
                              {currentSubTab === 'cargos' && (
                                <div className="overflow-x-auto">
                                  {stat.cargos.length === 0 ? (
                                    <p className="text-xs text-gray-400 italic py-4 text-center">Nenhuma carga cadastrada para este responsável.</p>
                                  ) : (
                                    <table className="w-full text-left text-xs">
                                      <thead>
                                        <tr className="border-b border-gray-200/70 dark:border-gray-700/70 text-gray-400 uppercase text-[10px] font-bold">
                                          <th className="py-2 px-3">#Seq</th>
                                          <th className="py-2 px-3">Rota (Origem → Destino)</th>
                                          <th className="py-2 px-3 text-center">Status</th>
                                          <th className="py-2 px-3 text-right">Fretes Apurados</th>
                                          <th className="py-2 px-3 text-right">Volume</th>
                                          <th className="py-2 px-3 text-right">Lucro Carga</th>
                                          <th className="py-2 px-3 text-right text-emerald-600 dark:text-emerald-400 font-bold">Comissão da Carga</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                        {stat.cargos.map(cargo => {
                                          const cargoDetails = stat.shipmentDetails.filter(d => d.cargo.id === cargo.id);
                                          const cargoTonnage = cargoDetails.reduce((sum, d) => sum + d.tonnage, 0);
                                          const cargoProfit = cargoDetails.reduce((sum, d) => sum + d.netProfit, 0);
                                          const cargoComm = cargoDetails.reduce((sum, d) => sum + d.commissionValue, 0);

                                          return (
                                            <tr key={cargo.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-700/30">
                                              <td className="py-2 px-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                                #{cargo.sequenceId}
                                              </td>
                                              <td className="py-2 px-3 font-medium text-gray-800 dark:text-gray-200">
                                                {cargo.origin} <span className="text-gray-400">→</span> {cargo.destination}
                                              </td>
                                              <td className="py-2 px-3 text-center">
                                                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                                  cargo.status === 'Em andamento'
                                                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
                                                    : cargo.status === 'Fechada'
                                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                                    : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                                                }`}>
                                                  {cargo.status}
                                                </span>
                                              </td>
                                              <td className="py-2 px-3 text-right font-semibold text-gray-700 dark:text-gray-300">
                                                {cargoDetails.length} fretes
                                              </td>
                                              <td className="py-2 px-3 text-right text-gray-700 dark:text-gray-300">
                                                {cargoTonnage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ton
                                              </td>
                                              <td className="py-2 px-3 text-right font-bold text-gray-900 dark:text-white">
                                                {formatCurrency(cargoProfit)}
                                              </td>
                                              <td className="py-2 px-3 text-right font-black text-emerald-600 dark:text-emerald-400">
                                                {formatCurrency(cargoComm)}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  )}
                                </div>
                              )}

                              {/* SUB-ABA 3: RESULTADO DA EQUIPE DO GESTOR (LISTAGEM + PDF RODOCHAGAS) */}
                              {currentSubTab === 'equipe' && stat.isLeader && (() => {
                                const teamBreakdown = getTeamMembersBreakdown(stat);
                                const activeMemberId =
                                  selectedTeamMemberByLeader[stat.user.id] &&
                                  teamBreakdown.some(m => m.memberId === selectedTeamMemberByLeader[stat.user.id])
                                    ? selectedTeamMemberByLeader[stat.user.id]
                                    : teamBreakdown[0]?.memberId;
                                const activeMember = teamBreakdown.find(m => m.memberId === activeMemberId) || null;

                                if (teamBreakdown.length === 0) {
                                  return (
                                    <p className="text-xs text-gray-400 italic py-4 text-center">
                                      Nenhum embarque operado por embarcadores da equipe neste período.
                                    </p>
                                  );
                                }

                                return (
                                  <div className="space-y-4">
                                    {/* Cards de cada Embarcador da Equipe */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                                      {teamBreakdown.map(member => {
                                        const isSelected = activeMember?.memberId === member.memberId;
                                        return (
                                          <div
                                            key={member.memberId}
                                            onClick={() =>
                                              setSelectedTeamMemberByLeader(prev => ({
                                                ...prev,
                                                [stat.user.id]: member.memberId,
                                              }))
                                            }
                                            className={`rounded-xl p-3.5 border transition-all cursor-pointer ${
                                              isSelected
                                                ? 'bg-[#1D3B8D]/10 dark:bg-[#1D3B8D]/25 border-[#1D3B8D] dark:border-blue-400 ring-1 ring-[#1D3B8D]/30'
                                                : 'bg-gray-50/80 dark:bg-gray-900/50 border-gray-200 dark:border-gray-700 hover:border-indigo-400/60'
                                            }`}
                                          >
                                            <div className="flex items-start justify-between gap-2 mb-2.5">
                                              <div>
                                                <div className="flex items-center gap-1.5">
                                                  <span className="font-bold text-sm text-gray-900 dark:text-white">
                                                    {member.memberName}
                                                  </span>
                                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
                                                    Equipe
                                                  </span>
                                                </div>
                                                <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                                  Regra: {member.commissionRuleLabel}
                                                </div>
                                              </div>
                                              <button
                                                type="button"
                                                onClick={e => {
                                                  e.stopPropagation();
                                                  handleExportTeamMemberPDF(stat.user.name, member);
                                                }}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F16421] hover:bg-[#D1541C] text-white text-[11px] font-bold shadow-xs transition-colors shrink-0"
                                                title="Gerar PDF oficial RodoChagas da comissão deste embarcador"
                                              >
                                                <Download className="w-3.5 h-3.5" />
                                                PDF
                                              </button>
                                            </div>

                                            <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-gray-200/70 dark:border-gray-700/70 text-xs">
                                              <div>
                                                <div className="text-[10px] text-gray-400 uppercase font-semibold">Fretes</div>
                                                <div className="font-bold text-gray-900 dark:text-white">
                                                  {member.shipments.length} ({member.totalTonnage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}t)
                                                </div>
                                              </div>
                                              <div>
                                                <div className="text-[10px] text-gray-400 uppercase font-semibold">Com. Embarcador</div>
                                                <div className="font-black text-[#F16421]">
                                                  {formatCurrency(member.totalMemberCommission)}
                                                </div>
                                              </div>
                                              <div className="text-right">
                                                <div className="text-[10px] text-gray-400 uppercase font-semibold">Com. Gestor</div>
                                                <div className="font-black text-emerald-600 dark:text-emerald-400">
                                                  {formatCurrency(member.totalLeaderCommission)}
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>

                                    {/* Listagem Detalhada dos Embarques do Embarcador Selecionado */}
                                    {activeMember && (
                                      <div className="rounded-xl border border-gray-200/80 dark:border-gray-700/80 overflow-hidden">
                                        <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/70 border-b border-gray-200/70 dark:border-gray-700/70 flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex items-center gap-2">
                                            <FileText className="w-4 h-4 text-[#1D3B8D] dark:text-blue-400" />
                                            <span className="text-xs font-extrabold uppercase tracking-wider text-gray-800 dark:text-gray-100">
                                              Embarques de {activeMember.memberName} ({activeMember.shipments.length})
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => handleExportTeamMemberPDF(stat.user.name, activeMember)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D3B8D] hover:bg-[#142B6A] text-white text-xs font-bold transition-colors"
                                          >
                                            <Download className="w-3.5 h-3.5" />
                                            Gerar PDF RodoChagas ({activeMember.memberName.split(' ')[0]})
                                          </button>
                                        </div>

                                        <div className="overflow-x-auto">
                                          <table className="w-full text-left text-xs">
                                            <thead>
                                              <tr className="border-b border-gray-200/70 dark:border-gray-700/70 text-gray-400 uppercase text-[10px] font-bold">
                                                <th className="py-2.5 px-3">#Seq / Placa</th>
                                                <th className="py-2.5 px-3">Data</th>
                                                <th className="py-2.5 px-3">Rota</th>
                                                <th className="py-2.5 px-3 text-right">Volume</th>
                                                <th className="py-2.5 px-3 text-right">Lucro Líquido</th>
                                                <th className="py-2.5 px-3 text-center">Regra Embarcador</th>
                                                <th className="py-2.5 px-3 text-right text-[#F16421] font-black">Com. Embarcador</th>
                                                <th className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400 font-black">Com. Gestor</th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60 font-medium">
                                              {activeMember.shipments.map(({ detail, memberCommission }, idx) => {
                                                const dateStr = detail.shipment.scheduledDate
                                                  ? detail.shipment.scheduledDate.split('-').reverse().join('/')
                                                  : new Date(detail.shipment.createdAt).toLocaleDateString('pt-BR');
                                                return (
                                                  <tr key={`${detail.shipment.id}-${idx}`} className="hover:bg-gray-50/60 dark:hover:bg-gray-700/30">
                                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                                        #{detail.cargo.sequenceId}
                                                      </span>
                                                      <span className="text-[10px] text-gray-400 block font-mono">
                                                        {detail.shipment.horsePlate || detail.shipment.id}
                                                      </span>
                                                    </td>
                                                    <td className="py-2.5 px-3 whitespace-nowrap text-gray-600 dark:text-gray-300">
                                                      {dateStr}
                                                    </td>
                                                    <td className="py-2.5 px-3 whitespace-nowrap text-gray-800 dark:text-gray-200">
                                                      {detail.cargo.origin} <span className="text-gray-400">→</span> {detail.cargo.destination}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right whitespace-nowrap text-gray-700 dark:text-gray-300 font-semibold">
                                                      {detail.tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ton
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right whitespace-nowrap font-bold text-gray-900 dark:text-white">
                                                      {formatCurrency(detail.netProfit)}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                                        {activeMember.commissionRuleLabel}
                                                      </span>
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right whitespace-nowrap font-black text-[#F16421]">
                                                      {formatCurrency(memberCommission)}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right whitespace-nowrap font-black text-emerald-600 dark:text-emerald-400">
                                                      {formatCurrency(detail.commissionValue)}
                                                    </td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ========================================================================= */
        /* MODO 2: GRID DUPLO DE CARDS (2 COLUNAS LADO A LADO)                       */
        /* ========================================================================= */
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 w-full">
          {filteredStats.map(stat => {
            const isExpanded = !!expandedUserIds[stat.user.id];

            return (
              <div 
                key={stat.user.id}
                className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden transition-all flex flex-col justify-between"
              >
                {/* Cabeçalho do Card */}
                <div className="p-4 border-b border-gray-100 dark:border-gray-700/60 bg-gray-50/50 dark:bg-gray-900/30 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-600 flex items-center justify-center text-white font-black text-sm shrink-0 shadow-xs">
                      {stat.user.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-gray-900 dark:text-white text-sm">
                          {stat.user.name}
                        </h4>
                        {stat.isFallback && (
                          <span className="text-[9px] bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 px-1.5 py-0.2 rounded font-medium">
                            Criador Original
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className={`text-[10px] font-bold px-2 py-0.2 rounded-full border ${getProfileBadgeColor(stat.user.profile)}`}>
                          {stat.user.profile}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {stat.cargos.length} cargas • {stat.shipmentDetails.length} fretes
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Total de Comissão */}
                  <div className="text-right">
                    <p className="text-[9px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Total Comissão</p>
                    <p className="text-base font-black text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(stat.commission)}
                    </p>
                  </div>
                </div>

                {/* Sub-cards das Comissões (Equipe, Comercial Externo, Supervisor) */}
                <div className="p-3 bg-indigo-50/30 dark:bg-indigo-950/20 border-b border-indigo-100/50 dark:border-indigo-900/30 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="p-2 rounded-xl bg-white dark:bg-gray-800/80 border border-indigo-100 dark:border-indigo-900/40">
                    <div className="flex items-center justify-between text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                      <span>Equipe / Próprio</span>
                      <span className="bg-indigo-100 dark:bg-indigo-900/60 px-1 rounded">{stat.teamRate}%</span>
                    </div>
                    <p className="text-sm font-black text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {formatCurrency(stat.teamCommission)}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5 truncate">
                      {stat.teamShipmentsCount} fretes • Lucro {formatCurrency(stat.teamNetProfit)}
                    </p>
                  </div>

                  <div className="p-2 rounded-xl bg-white dark:bg-gray-800/80 border border-blue-100 dark:border-blue-900/40">
                    <div className="flex items-center justify-between text-[10px] font-bold text-blue-700 dark:text-blue-300">
                      <span>Comercial Externo</span>
                      <span className="bg-blue-100 dark:bg-blue-900/60 px-1 rounded">{stat.externalRate}%</span>
                    </div>
                    <p className="text-sm font-black text-blue-600 dark:text-blue-400 mt-0.5">
                      {formatCurrency(stat.externalCommission)}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5 truncate">
                      {stat.externalShipmentsCount} fretes • Lucro {formatCurrency(stat.externalNetProfit)}
                    </p>
                  </div>

                  <div className="p-2 rounded-xl bg-white dark:bg-gray-800/80 border border-amber-100 dark:border-amber-900/40">
                    <div className="flex items-center justify-between text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      <span>Supervisor Carga</span>
                      <span className="bg-amber-100 dark:bg-amber-900/60 px-1 rounded">3,0%</span>
                    </div>
                    <p className="text-sm font-black text-amber-600 dark:text-amber-400 mt-0.5">
                      {formatCurrency(stat.supervisorCommission)}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5 truncate">
                      {stat.supervisorShipmentsCount} fretes • Lucro {formatCurrency(stat.supervisorNetProfit)}
                    </p>
                  </div>
                </div>

                {/* Métricas do Responsável em Grade 4 Colunas */}
                <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white dark:bg-gray-800 text-center">
                  <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-700/40">
                    <p className="text-[10px] uppercase font-semibold text-gray-400">Volume</p>
                    <p className="text-xs font-bold text-gray-800 dark:text-gray-200 mt-0.5">
                      {stat.totalTonnage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ton
                    </p>
                  </div>

                  <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-700/40">
                    <p className="text-[10px] uppercase font-semibold text-gray-400">Frete Empresa</p>
                    <p className="text-xs font-bold text-gray-800 dark:text-gray-200 mt-0.5 truncate" title={formatCurrency(stat.grossCompanyFreight)}>
                      {formatCurrency(stat.grossCompanyFreight)}
                    </p>
                  </div>

                  <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-700/40">
                    <p className="text-[10px] uppercase font-semibold text-gray-400">Frete Motorista</p>
                    <p className="text-xs font-bold text-gray-800 dark:text-gray-200 mt-0.5 truncate" title={formatCurrency(stat.grossDriverFreight)}>
                      {formatCurrency(stat.grossDriverFreight)}
                    </p>
                  </div>

                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40">
                    <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Lucro Líquido</p>
                    <p className={`text-xs font-black mt-0.5 ${stat.netProfit >= 0 ? 'text-gray-900 dark:text-white' : 'text-red-500'}`}>
                      {formatCurrency(stat.netProfit)}
                    </p>
                  </div>
                </div>

                {/* Botão de Ver Fretes */}
                <div className="px-4 py-2 bg-gray-50/70 dark:bg-gray-900/40 border-t border-gray-100 dark:border-gray-700/60 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => toggleExpand(stat.user.id)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400 py-1 transition-colors cursor-pointer"
                  >
                    <span>{isExpanded ? 'Recolher fretes' : `Ver ${stat.shipmentDetails.length} fretes comissíveis`}</span>
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>

                {/* Sanfona de Fretes */}
                {isExpanded && (
                  <div className="p-3 bg-gray-50/50 dark:bg-gray-900/60 border-t border-gray-100 dark:border-gray-700 space-y-2">
                    {stat.shipmentDetails.length === 0 ? (
                      <p className="text-xs text-gray-400 italic py-2 text-center">Nenhum frete comissível atribuído.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                        {stat.shipmentDetails.map((detail, idx) => (
                          <div key={`${detail.shipment.id}-${idx}`} className="p-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-xs flex items-center justify-between gap-2 shadow-2xs">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">#{detail.cargo.sequenceId}</span>
                                <span className="font-semibold text-gray-800 dark:text-gray-200 truncate">{detail.cargo.origin} → {detail.cargo.destination}</span>
                                <span className={`text-[9px] font-black px-1.5 py-0.2 rounded ${
                                  detail.scenario === 'supervisor'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                    : detail.scenario === 'proprio'
                                    ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300'
                                    : detail.scenario === 'equipe'
                                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300'
                                    : detail.scenario === 'terceiros'
                                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
                                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                }`}>
                                  {detail.scenarioTag}
                                </span>
                              </div>
                              <div className="text-[10px] text-gray-400 truncate mt-0.5 flex items-center gap-1.5 flex-wrap">
                                <span>Operador: <strong className="text-gray-600 dark:text-gray-300">{detail.operatorName}</strong></span>
                                {detail.operatorRoleType === 'lider' ? (
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800">Gestor GO</span>
                                ) : detail.operatorRoleType === 'equipe' ? (
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">Equipe</span>
                                ) : (
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">Externo</span>
                                )}
                                <span>• {detail.tonnage.toLocaleString('pt-BR')} ton</span>
                                <span>• Base ({detail.calculationBaseLabel}): {formatCurrency(detail.calculationBase)}</span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-[10px] text-gray-400">Comissão Apurada</p>
                              <p className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                                {formatCurrency(detail.commissionValue)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* RANKING DE PAGAMENTOS: PIX FRETEBRAS VS CONTA PADRÃO */}
      <div className="bg-white/95 dark:bg-gray-800/95 rounded-2xl border border-gray-200/70 dark:border-gray-700/70 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-gray-100 dark:border-gray-700/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
              <span>⚡ Ranking de Pagamentos: PIX Fretebras vs Conta Padrão</span>
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Quantidade de embarques (não cancelados) por modalidade de conta bancária, ordenado do maior para o menor em PIX Fretebras.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3 py-1.5 rounded-xl bg-orange-500/15 border border-orange-500/30 text-xs font-bold text-orange-600 dark:text-orange-400 tabular-nums">
              ⚡ PIX Fretebras: {paymentRankingStats.totalFretebras}
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
              🏦 Conta Padrão: {paymentRankingStats.totalPadrao}
            </div>
            {paymentRankingStats.totalUninformed > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-700/70 border border-gray-200 dark:border-gray-600 text-xs font-semibold text-gray-600 dark:text-gray-300 tabular-nums">
                Não informado: {paymentRankingStats.totalUninformed}
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/80 dark:bg-gray-900/50 text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700">
                <th className="py-3 px-4 w-14 text-center">Rank</th>
                <th className="py-3 px-4">Embarcador</th>
                <th className="py-3 px-4 text-center">Perfil</th>
                <th className="py-3 px-4 text-right text-orange-600 dark:text-orange-400">PIX Fretebras</th>
                <th className="py-3 px-4 text-right text-blue-600 dark:text-blue-400">Conta Padrão</th>
                <th className="py-3 px-4 text-right">Não Informado</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 min-w-[160px]">Proporção (Fretebras vs Padrão)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60 text-xs">
              {paymentRankingStats.ranked.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-400">
                    Nenhum embarque encontrado para o filtro atual.
                  </td>
                </tr>
              ) : (
                paymentRankingStats.ranked.map((row, index) => {
                  const fretebrasPct = row.totalCount > 0 ? (row.fretebrasCount / row.totalCount) * 100 : 0;
                  const padraoPct = row.totalCount > 0 ? (row.padraoCount / row.totalCount) * 100 : 0;
                  return (
                    <tr key={row.operatorId} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/30 transition-colors">
                      <td className="py-3 px-4 text-center font-black tabular-nums">
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] ${
                          index === 0 ? 'bg-amber-400/20 text-amber-500 border border-amber-400/40' :
                          index === 1 ? 'bg-slate-300/20 text-slate-400 border border-slate-400/40' :
                          index === 2 ? 'bg-orange-400/20 text-orange-400 border border-orange-400/40' :
                          'text-gray-400'
                        }`}>
                          #{index + 1}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">{row.name}</td>
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getProfileBadgeColor(row.profile)}`}>
                          {row.profile}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">
                        {row.fretebrasCount} <span className="text-[10px] font-semibold text-gray-400">({fretebrasPct.toFixed(0)}%)</span>
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold text-blue-600 dark:text-blue-400 tabular-nums">
                        {row.padraoCount} <span className="text-[10px] font-semibold text-gray-400">({padraoPct.toFixed(0)}%)</span>
                      </td>
                      <td className="py-3 px-4 text-right text-gray-400 tabular-nums">{row.uninformedCount}</td>
                      <td className="py-3 px-4 text-right font-bold text-gray-800 dark:text-gray-200 tabular-nums">{row.totalCount}</td>
                      <td className="py-3 px-4">
                        <div className="w-full h-2.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden flex">
                          {fretebrasPct > 0 && (
                            <div
                              className="bg-orange-500 h-full transition-all duration-300"
                              style={{ width: `${fretebrasPct}%` }}
                              title={`PIX Fretebras: ${row.fretebrasCount} (${fretebrasPct.toFixed(1)}%)`}
                            />
                          )}
                          {padraoPct > 0 && (
                            <div
                              className="bg-blue-500 h-full transition-all duration-300"
                              style={{ width: `${padraoPct}%` }}
                              title={`Conta Padrão: ${row.padraoCount} (${padraoPct.toFixed(1)}%)`}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL EXPLICATIVO DA REGRA */}
      {showRuleModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-gray-100 dark:border-gray-700 animate-fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold">
                <Info className="w-5 h-5" />
                <h3 className="text-base text-gray-900 dark:text-white">Regra de Comissionamento Comercial</h3>
              </div>
              <button 
                type="button" 
                onClick={() => setShowRuleModal(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4 text-xs text-gray-600 dark:text-gray-300 space-y-3.5 leading-relaxed">
              <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/40">
                <p className="font-bold text-indigo-900 dark:text-indigo-200 text-sm mb-1">
                  1. Regras de Comissionamento sobre Lucro Líquido
                </p>
                <p className="text-[11px] text-indigo-800/90 dark:text-indigo-300/90">
                  Os ganhos são discriminados de forma transparente em 3 categorias independentes:
                </p>
                <div className="mt-2 space-y-2">
                  <div className="p-2 bg-white dark:bg-gray-800 rounded-lg border border-amber-100 dark:border-amber-900/40">
                    <strong className="text-amber-700 dark:text-amber-400 block">
                      • 1. Supervisor Responsável da Carga (3,0% s/ Lucro Líquido)
                    </strong>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      Regra padrão dos <strong>Supervisores</strong>: alíquota garantida de 3,0% sobre o Lucro Líquido de todos os embarques realizados nas cargas onde for o Supervisor Responsável, independente de quem operou o frete.
                    </span>
                  </div>
                  <div className="p-2 bg-white dark:bg-gray-800 rounded-lg border border-indigo-100 dark:border-indigo-900/40">
                    <strong className="text-indigo-600 dark:text-indigo-400 block">
                      • 2. Modalidade Agência: Operações da Equipe / Próprias (25% s/ Lucro Líquido)
                    </strong>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      <strong>Exclusivo para Gestor GO (Agenciador Líder)</strong>: 25% sobre o Lucro Líquido de tudo aquilo que ele próprio ou membros da sua equipe embarcarem.
                    </span>
                  </div>
                  <div className="p-2 bg-white dark:bg-gray-800 rounded-lg border border-blue-100 dark:border-blue-900/40">
                    <strong className="text-blue-600 dark:text-blue-400 block">
                      • 3. Modalidade Agência: Cargas Comerciais com Embarque Externo (1,5% s/ Lucro Líquido)
                    </strong>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      <strong>Exclusivo para Gestor GO (Agenciador Líder)</strong>: 1,5% sobre o Lucro Líquido das cargas onde ele for o Comercial Responsável que forem embarcadas por operadores fora de sua equipe.
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 text-[11px] text-emerald-800 dark:text-emerald-300">
                <strong>Base de Margem Líquida do Frete:</strong> (Frete Empresa - Frete Motorista - Comissões Externas) × Toneladas + Estadias Líquidas.
              </div>
            </div>
            <div className="pt-3 border-t border-gray-100 dark:border-gray-700 flex justify-end">
              <button
                type="button"
                onClick={() => setShowRuleModal(false)}
                className="px-4 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl hover:bg-indigo-700 cursor-pointer shadow-sm"
              >
                Compreendi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SupervisorReport;
