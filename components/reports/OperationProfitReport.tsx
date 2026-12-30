import React, { useMemo, useState } from 'react';
import type { Shipment, Cargo, Client, User } from '../../types';
import { ShipmentStatus, UserProfile } from '../../types';
import type { StayRecord } from '../../utils/toolStorage';
import { isShipmentEffective } from './ShipperReport';
import { getShipmentCompanyTotal, isShipmentFixedFreight } from '../../utils/freightPricing';
import { resolveShipmentRequesterId } from '../../utils/shipperUtils';
import { isStayForShipment } from '../../utils';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Receipt,
  FileText,
  Truck,
  Clock,
  Percent,
  Users,
  X,
  Search,
  Eye,
  Calculator,
  Download,
} from 'lucide-react';

interface OperationProfitReportProps {
  shipments: Shipment[];
  cargos: Cargo[];
  clients: Client[];
  users: User[];
  stays?: StayRecord[];
}

export interface StatementEntry {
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

type StatementKey =
  | 'frete-empresa'
  | 'frete-motorista'
  | 'estadia-empresa'
  | 'estadia-motorista'
  | 'icms'
  | 'comissao-vendedor'
  | 'comissao-equipe-total'
  | 'comissao-embarcador'
  | 'comissao-supervisor'
  | 'comissao-gestor-go'
  | 'receitas-total'
  | 'despesas-total'
  | 'lucro-liquido';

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

function formatCurrency(val: number): string {
  return (val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBr(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(dateStr).slice(0, 10);
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const OperationProfitReport: React.FC<OperationProfitReportProps> = ({
  shipments,
  cargos,
  clients,
  users,
  stays = [],
}) => {
  const [activeStatement, setActiveStatement] = useState<{
    key: StatementKey;
    title: string;
    subtitle: string;
    kind: 'receita' | 'despesa' | 'resultado';
    entries: StatementEntry[];
    total: number;
  } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const analysis = useMemo(() => {
    const cargoMap = new Map(cargos.map(c => [c.id, c]));
    const clientMap = new Map(clients.map(c => [c.id, c]));
    const usersMap = new Map(users.map(u => [u.id, u]));

    // Mapeamento de equipes por Gestor GO (Agenciador Líder)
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

    const effectiveShipments = shipments.filter(s => isShipmentEffective(s));

    const freteEmpresaEntries: StatementEntry[] = [];
    const freteMotoristaEntries: StatementEntry[] = [];
    const estadiaEmpresaEntries: StatementEntry[] = [];
    const estadiaMotoristaEntries: StatementEntry[] = [];
    const icmsEntries: StatementEntry[] = [];
    const comissaoVendedorEntries: StatementEntry[] = [];
    const comissaoEmbarcadorEntries: StatementEntry[] = [];
    const comissaoSupervisorEntries: StatementEntry[] = [];
    const comissaoGestorGoEntries: StatementEntry[] = [];
    const lucroLiquidoEntries: StatementEntry[] = [];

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
      const effEntry = s.statusHistory?.find(h => h.status === ShipmentStatus.AguardandoNota);
      const effDate = effEntry?.timestamp?.slice(0, 10) || s.createdAt?.slice(0, 10) || s.scheduledDate || '';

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
          : `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${formatCurrency(Number(s.companyFreightRateSnapshot) || Number(cargo.companyFreightValuePerTon) || 0)}`,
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
          : `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${formatCurrency(driverRate)}`,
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
          detail: `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${formatCurrency(sellerRate)}/t`,
          amount: sellerComm,
        });
      }

      // Base de Lucro Líquido (mesma regra do SupervisorReport para cálculo de comissões)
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
              ? `${shipperPct}% s/ Lucro (${formatCurrency(baseNetProfit)})`
              : `${tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t × ${formatCurrency(ratePerTon)}/t`,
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
          detail: `Supervisor • ${rate.toFixed(1).replace('.', ',')}% s/ Lucro (${formatCurrency(baseNetProfit)})`,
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
      const shipDespesas =
        driverVal + shipDemurragePaid + icmsVal + sellerComm + shipEmbarcadorComm + shipSupervisorComm + shipGestorComm;
      const shipLucro = shipReceitas - shipDespesas;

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
        detail: `Rec: ${formatCurrency(shipReceitas)} | Desp: ${formatCurrency(shipDespesas)}`,
        amount: shipLucro,
      });
    }

    const totalComissaoEquipe = totalComissaoEmbarcador + totalComissaoSupervisor + totalComissaoGestorGo;
    const totalReceitas = totalFreteEmpresa + totalEstadiaEmpresa;
    const totalDespesas =
      totalFreteMotorista + totalEstadiaMotorista + totalIcms + totalComissaoVendedor + totalComissaoEquipe;
    const lucroLiquido = totalReceitas - totalDespesas;
    const margemLiquidaPct = totalReceitas > 0 ? (lucroLiquido / totalReceitas) * 100 : 0;

    return {
      shipmentCount: effectiveShipments.length,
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
      totalReceitas,
      totalDespesas,
      lucroLiquido,
      margemLiquidaPct,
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
        lucroLiquidoEntries,
      },
    };
  }, [shipments, cargos, clients, users, stays]);

  const openStatement = (
    key: StatementKey,
    title: string,
    subtitle: string,
    kind: 'receita' | 'despesa' | 'resultado',
    entries: StatementEntry[],
    total: number
  ) => {
    setSearchTerm('');
    setActiveStatement({ key, title, subtitle, kind, entries, total });
  };

  const filteredStatementEntries = useMemo(() => {
    if (!activeStatement) return [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activeStatement.entries;
    return activeStatement.entries.filter(
      e =>
        e.orderId.toLowerCase().includes(q) ||
        e.plate.toLowerCase().includes(q) ||
        e.driver.toLowerCase().includes(q) ||
        e.client.toLowerCase().includes(q) ||
        e.route.toLowerCase().includes(q) ||
        (e.responsible || '').toLowerCase().includes(q) ||
        e.detail.toLowerCase().includes(q)
    );
  }, [activeStatement, searchTerm]);

  const filteredStatementTotal = useMemo(
    () => filteredStatementEntries.reduce((sum, e) => sum + e.amount, 0),
    [filteredStatementEntries]
  );

  const handleExportCsv = () => {
    if (!activeStatement) return;
    const headers = ['Data', 'Embarque', 'Placa', 'Motorista', 'Cliente', 'Rota', 'Tonelagem', 'Responsável', 'Detalhe', 'Valor (BRL)'];
    const rows = filteredStatementEntries.map(e => [
      formatDateBr(e.date),
      e.orderId,
      e.plate,
      e.driver,
      e.client,
      e.route,
      e.tonnage.toFixed(2).replace('.', ','),
      e.responsible || '',
      e.detail,
      e.amount.toFixed(2).replace('.', ','),
    ]);
    const csv = [headers.join(';'), ...rows.map(r => r.map(escapeCsvCell).join(';'))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `extrato-${activeStatement.key}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const lineItems: {
    key: StatementKey;
    label: string;
    subtitle: string;
    kind: 'receita' | 'despesa';
    value: number;
    entries: StatementEntry[];
    icon: React.ElementType;
  }[] = [
    {
      key: 'frete-empresa',
      label: 'Total Frete Empresa',
      subtitle: 'Receita principal dos fretes efetivados (respeita Frete Fechado)',
      kind: 'receita',
      value: analysis.totalFreteEmpresa,
      entries: analysis.entries.freteEmpresaEntries,
      icon: TrendingUp,
    },
    {
      key: 'estadia-empresa',
      label: 'Total Valor Empresa de Estadia',
      subtitle: 'Receita de estadias aprovadas vinculadas aos embarques efetivados',
      kind: 'receita',
      value: analysis.totalEstadiaEmpresa,
      entries: analysis.entries.estadiaEmpresaEntries,
      icon: Clock,
    },
    {
      key: 'frete-motorista',
      label: 'Total Frete Motorista',
      subtitle: 'Despesa direta de contratação dos motoristas (respeita Frete Fechado)',
      kind: 'despesa',
      value: analysis.totalFreteMotorista,
      entries: analysis.entries.freteMotoristaEntries,
      icon: Truck,
    },
    {
      key: 'estadia-motorista',
      label: 'Total Valor Motorista de Estadia',
      subtitle: 'Despesa de estadias pagas aos motoristas',
      kind: 'despesa',
      value: analysis.totalEstadiaMotorista,
      entries: analysis.entries.estadiaMotoristaEntries,
      icon: Clock,
    },
    {
      key: 'icms',
      label: 'Total ICMS',
      subtitle: 'Despesa tributária (valor informado no embarque ou % da carga)',
      kind: 'despesa',
      value: analysis.totalIcms,
      entries: analysis.entries.icmsEntries,
      icon: Receipt,
    },
    {
      key: 'comissao-vendedor',
      label: 'Total de Comissão Vendedor',
      subtitle: 'Despesa de comissão comercial por tonelada da carga',
      kind: 'despesa',
      value: analysis.totalComissaoVendedor,
      entries: analysis.entries.comissaoVendedorEntries,
      icon: Percent,
    },
    {
      key: 'comissao-equipe-total',
      label: 'Total de Comissão de Embarcador, Supervisor, Gestor GO',
      subtitle: 'Despesa consolidada das comissões operacionais e de liderança',
      kind: 'despesa',
      value: analysis.totalComissaoEquipe,
      entries: analysis.entries.comissaoEquipeTotalEntries,
      icon: Users,
    },
  ];

  const teamBreakdownItems: {
    key: StatementKey;
    label: string;
    subtitle: string;
    value: number;
    entries: StatementEntry[];
  }[] = [
    {
      key: 'comissao-embarcador',
      label: 'Comissão Embarcador',
      subtitle: 'Regra individual por tonelada ou % s/ lucro líquido',
      value: analysis.totalComissaoEmbarcador,
      entries: analysis.entries.comissaoEmbarcadorEntries,
    },
    {
      key: 'comissao-supervisor',
      label: 'Comissão Supervisor',
      subtitle: '3,0% s/ lucro líquido (apenas perfil Supervisor)',
      value: analysis.totalComissaoSupervisor,
      entries: analysis.entries.comissaoSupervisorEntries,
    },
    {
      key: 'comissao-gestor-go',
      label: 'Comissão Gestor GO',
      subtitle: 'Regra híbrida (equipe/próprio e comercial externo)',
      value: analysis.totalComissaoGestorGo,
      entries: analysis.entries.comissaoGestorGoEntries,
    },
  ];

  return (
    <div className="space-y-5 w-full">
      {/* Cabeçalho da Aba */}
      <div className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-md p-4 rounded-2xl border border-gray-200/60 dark:border-gray-700/60 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600/10 dark:bg-emerald-400/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-black text-gray-900 dark:text-white tracking-tight">
              Resultado de Lucro de Toda Operação
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Consolidado de receitas, despesas, impostos e comissões sobre os <strong>{analysis.shipmentCount}</strong> embarques efetivados do período. Todos os campos possuem extrato detalhado.
            </p>
          </div>
        </div>
      </div>

      {/* Cards Principais: Receitas | Despesas | Lucro Líquido */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500/15 via-emerald-500/5 to-transparent border border-emerald-500/30 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" /> Total Receitas
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              Frete + Estadia
            </span>
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {formatCurrency(analysis.totalReceitas)}
          </p>
          <button
            type="button"
            onClick={() =>
              openStatement(
                'receitas-total',
                'Extrato — Total de Receitas',
                'Frete Empresa + Valor Empresa de Estadia',
                'receita',
                analysis.entries.receitasTotalEntries,
                analysis.totalReceitas
              )
            }
            className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 px-3 rounded-xl text-xs font-bold bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" /> Ver Extrato ({analysis.entries.receitasTotalEntries.length})
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-gradient-to-br from-rose-500/15 via-rose-500/5 to-transparent border border-rose-500/30 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <TrendingDown className="w-4 h-4" /> Total Despesas
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300">
              Custos + Impostos + Comissões
            </span>
          </div>
          <p className="text-2xl font-black text-rose-600 dark:text-rose-400">
            {formatCurrency(analysis.totalDespesas)}
          </p>
          <button
            type="button"
            onClick={() =>
              openStatement(
                'despesas-total',
                'Extrato — Total de Despesas',
                'Frete Motorista + Estadia Motorista + ICMS + Comissões',
                'despesa',
                analysis.entries.despesasTotalEntries,
                analysis.totalDespesas
              )
            }
            className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 px-3 rounded-xl text-xs font-bold bg-rose-600/15 hover:bg-rose-600/25 text-rose-700 dark:text-rose-300 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" /> Ver Extrato ({analysis.entries.despesasTotalEntries.length})
          </button>
        </div>

        <div
          className={`p-4 rounded-2xl bg-gradient-to-br border shadow-xs flex flex-col justify-between gap-3 ${
            analysis.lucroLiquido >= 0
              ? 'from-blue-500/15 via-indigo-500/5 to-transparent border-blue-500/35'
              : 'from-red-500/20 via-red-500/5 to-transparent border-red-500/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
              <DollarSign className="w-4 h-4" /> Lucro Líquido da Operação
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300">
              Margem {analysis.margemLiquidaPct.toFixed(2).replace('.', ',')}%
            </span>
          </div>
          <p
            className={`text-2xl font-black ${
              analysis.lucroLiquido >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatCurrency(analysis.lucroLiquido)}
          </p>
          <button
            type="button"
            onClick={() =>
              openStatement(
                'lucro-liquido',
                'Extrato — Lucro Líquido por Embarque',
                'Receitas - Despesas para cada embarque efetivado',
                'resultado',
                analysis.entries.lucroLiquidoEntries,
                analysis.lucroLiquido
              )
            }
            className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 px-3 rounded-xl text-xs font-bold bg-blue-600/15 hover:bg-blue-600/25 text-blue-700 dark:text-blue-300 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" /> Ver Extrato ({analysis.entries.lucroLiquidoEntries.length})
          </button>
        </div>
      </div>

      {/* Demonstrativo Detalhado (Linha a Linha) */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary dark:text-blue-400" />
            <h3 className="text-sm font-black uppercase tracking-wider text-gray-800 dark:text-gray-100">
              Composição do Resultado
            </h3>
          </div>
          <span className="text-[11px] text-gray-500 dark:text-gray-400">
            Clique em <strong>Ver Extrato</strong> em qualquer linha
          </span>
        </div>

        <div className="divide-y divide-gray-100 dark:divide-gray-700/60">
          {lineItems.map(item => {
            const Icon = item.icon;
            const isReceita = item.kind === 'receita';
            return (
              <div
                key={item.key}
                className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/70 dark:hover:bg-gray-700/30 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isReceita
                        ? 'bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400'
                        : 'bg-rose-50 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-gray-900 dark:text-white">
                        {item.label}
                      </span>
                      <span
                        className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                          isReceita
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                        }`}
                      >
                        {isReceita ? 'Receita' : 'Despesa'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {item.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={`text-base font-black tabular-nums ${
                      isReceita
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isReceita ? '+ ' : '- '}
                    {formatCurrency(item.value)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      openStatement(item.key, `Extrato — ${item.label}`, item.subtitle, item.kind, item.entries, item.value)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Ver Extrato ({item.entries.length})
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Sub-detalhamento das Comissões: Embarcador, Supervisor, Gestor GO */}
        <div className="p-4 bg-gray-50/70 dark:bg-gray-900/40 border-t border-gray-200/70 dark:border-gray-700/70">
          <p className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3">
            Detalhamento — Comissões de Embarcador, Supervisor e Gestor GO
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {teamBreakdownItems.map(sub => (
              <div
                key={sub.key}
                className="p-3.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200/70 dark:border-gray-700 flex flex-col justify-between gap-2"
              >
                <div>
                  <p className="text-xs font-black text-gray-900 dark:text-white">{sub.label}</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">{sub.subtitle}</p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-base font-black text-rose-600 dark:text-rose-400 tabular-nums">
                    - {formatCurrency(sub.value)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      openStatement(sub.key, `Extrato — ${sub.label}`, sub.subtitle, 'despesa', sub.entries, sub.value)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3 h-3" /> Extrato ({sub.entries.length})
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modal de Extrato Detalhado */}
      {activeStatement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setActiveStatement(null)}
        >
          <div
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-700 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-gray-900 dark:text-white">
                  {activeStatement.title}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {activeStatement.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveStatement(null)}
                className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 cursor-pointer"
                title="Fechar extrato"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Toolbar Modal */}
            <div className="px-5 py-3 bg-gray-50/70 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Buscar por embarque, placa, motorista, cliente, responsável..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
                  {filteredStatementEntries.length} registros
                </span>
                <span
                  className={`text-sm font-black px-3 py-1 rounded-xl tabular-nums ${
                    activeStatement.kind === 'receita'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                      : activeStatement.kind === 'despesa'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                      : 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300'
                  }`}
                >
                  Total: {formatCurrency(filteredStatementTotal)}
                </span>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-primary text-white hover:bg-primary-dark transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
            </div>

            {/* Tabela Extrato */}
            <div className="overflow-auto flex-1">
              {filteredStatementEntries.length === 0 ? (
                <div className="p-12 text-center text-gray-500 dark:text-gray-400 text-sm">
                  Nenhum registro encontrado para este extrato no período/filtro atual.
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-gray-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400 font-bold">
                    <tr>
                      <th className="py-2.5 px-3">Data</th>
                      <th className="py-2.5 px-3">Embarque</th>
                      <th className="py-2.5 px-3">Placa</th>
                      <th className="py-2.5 px-3">Motorista</th>
                      <th className="py-2.5 px-3">Cliente</th>
                      <th className="py-2.5 px-3">Rota</th>
                      <th className="py-2.5 px-3 text-right">Ton</th>
                      <th className="py-2.5 px-3">Responsável</th>
                      <th className="py-2.5 px-3">Detalhe / Regra</th>
                      <th className="py-2.5 px-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredStatementEntries.map(e => (
                      <tr key={e.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                        <td className="py-2 px-3 whitespace-nowrap text-gray-600 dark:text-gray-300">
                          {formatDateBr(e.date)}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap font-bold text-gray-900 dark:text-white">
                          {e.orderId}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap font-mono text-gray-700 dark:text-gray-300">
                          {e.plate}
                        </td>
                        <td className="py-2 px-3 max-w-[160px] truncate text-gray-700 dark:text-gray-300" title={e.driver}>
                          {e.driver}
                        </td>
                        <td className="py-2 px-3 max-w-[150px] truncate text-gray-700 dark:text-gray-300" title={e.client}>
                          {e.client}
                        </td>
                        <td className="py-2 px-3 max-w-[170px] truncate text-gray-600 dark:text-gray-400" title={e.route}>
                          {e.route}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap tabular-nums text-gray-700 dark:text-gray-300">
                          {e.tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2 px-3 max-w-[140px] truncate text-gray-700 dark:text-gray-300" title={e.responsible || '—'}>
                          {e.responsible || '—'}
                        </td>
                        <td className="py-2 px-3 max-w-[220px] truncate text-gray-500 dark:text-gray-400" title={e.detail}>
                          {e.detail}
                        </td>
                        <td
                          className={`py-2 px-3 text-right whitespace-nowrap font-black tabular-nums ${
                            e.amount >= 0
                              ? activeStatement.kind === 'despesa'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatCurrency(e.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OperationProfitReport;
