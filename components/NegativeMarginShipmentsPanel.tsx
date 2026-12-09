import React, { useState, useMemo } from 'react';
import type { Shipment, Cargo, Client, User, Product, Vehicle } from '../types';
import { ShipmentStatus, FreightPricingType } from '../types';
import { getShipmentCompanyTotal, isShipmentFixedFreight } from '../utils/freightPricing';
import { getShipmentRequesterUser } from '../utils/shipperUtils';
import { formatId } from '../utils';
import { StayRecord } from '../utils/toolStorage';
import {
  extractCteFreightForCorrection,
  CteFreightExtraction,
  getStoredGeminiApiKey,
  saveGeminiApiKey,
} from '../services/documentAudit';
import ShipmentDetailsModal from './ShipmentDetailsModal';
import CargoDetailsModal from './CargoDetailsModal';
import {
  AlertTriangle,
  TrendingDown,
  Search,
  ExternalLink,
  Package,
  Truck,
  History,
  ChevronDown,
  ChevronUp,
  Clock,
  ArrowUpDown,
  DollarSign,
  Users,
  Building2,
  CheckCircle2,
  Sparkles,
  RefreshCw,
  Check,
  KeyRound,
  FileSearch,
} from 'lucide-react';

interface NegativeMarginShipmentsPanelProps {
  shipments: Shipment[];
  cargos: Cargo[];
  clients: Client[];
  users: User[];
  products?: Product[];
  vehicles?: Vehicle[];
  stays?: StayRecord[];
  currentUser: User | null;
  companyLogo?: string | null;
  startDate: string;
  endDate: string;
  onUpdatePrice?: (
    shipmentId: string,
    data: { newTotal: number; newRate?: number; newCompanyRate?: number; freightPricingType?: FreightPricingType; fixedCompanyFreight?: number; correctionSource?: string }
  ) => Promise<void> | void;
}

interface LossRow {
  shipment: Shipment;
  cargo?: Cargo;
  cargoDisplayId: string;
  clientName: string;
  routeLabel: string;
  shipperName: string;
  dateKey: string;
  companyTotal: number;
  driverTotal: number;
  companyRate: number;
  driverRate: number;
  isFixed: boolean;
  tonnage: number;
  margin: number; // negative
  marginPct: number; // negative
}

function toDateKey(dateStr?: string | null): string {
  if (!dateStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateBr(key: string): string {
  if (!key || key.length < 10) return '—';
  const [y, m, d] = key.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function formatDateTimeBr(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBRL(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatCompactBRL(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`;
  if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
  return `${sign}R$ ${abs.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const NegativeMarginShipmentsPanel: React.FC<NegativeMarginShipmentsPanelProps> = ({
  shipments,
  cargos,
  clients,
  users,
  products = [],
  vehicles = [],
  stays = [],
  currentUser,
  companyLogo,
  startDate,
  endDate,
  onUpdatePrice,
}) => {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'loss_desc' | 'date_desc' | 'pct_asc'>('loss_desc');
  const [expandedShipmentId, setExpandedShipmentId] = useState<string | null>(null);
  const [selectedShipmentForModal, setSelectedShipmentForModal] = useState<Shipment | null>(null);
  const [selectedCargoForModal, setSelectedCargoForModal] = useState<Cargo | null>(null);

  // CT-e automatic zero-freight correction state
  const [cteResults, setCteResults] = useState<
    Record<string, { status: 'loading' | 'ready' | 'applied' | 'error'; data?: CteFreightExtraction; error?: string }>
  >({});
  const [isBatchScanning, setIsBatchScanning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const [isApplyingAll, setIsApplyingAll] = useState(false);
  const [needsApiKey, setNeedsApiKey] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showCorrectedReport, setShowCorrectedReport] = useState(false);

  const cargoMap = useMemo(() => new Map(cargos.map(c => [c.id, c])), [cargos]);
  const clientMap = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);
  const userMap = useMemo(() => new Map(users.map(u => [u.id, u])), [users]);
  const productMap = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);

  const { lossRows, totalAnalyzedShipments } = useMemo(() => {
    const rows: LossRow[] = [];
    let analyzed = 0;

    for (const s of shipments) {
      if (s.status === ShipmentStatus.Cancelado) continue;
      const dateKey = toDateKey(s.scheduledDate) || toDateKey(s.createdAt);
      if (startDate && dateKey && dateKey < startDate) continue;
      if (endDate && dateKey && dateKey > endDate) continue;

      analyzed += 1;

      const cargo = cargoMap.get(s.cargoId);
      const companyTotal = getShipmentCompanyTotal(s, cargo);
      const driverTotal = Number(s.driverFreightValue) || 0;
      const margin = companyTotal - driverTotal;

      // Only include shipments with negative margin (prejuízo)
      if (margin >= -0.01) continue;

      const tonnage = Number(s.shipmentTonnage) || 0;
      const isFixed = isShipmentFixedFreight(s, cargo);
      const snapCompanyRate = Number(s.companyFreightRateSnapshot) || 0;
      const companyRate = snapCompanyRate > 0 ? snapCompanyRate : Number(cargo?.companyFreightValuePerTon ?? 0);
      const snapDriverRate = Number(s.driverFreightRateSnapshot) || 0;
      const driverRate = snapDriverRate > 0 ? snapDriverRate : Number(cargo?.driverFreightValuePerTon ?? 0);
      const marginPct = companyTotal > 0 ? (margin / companyTotal) * 100 : -100;

      const client = cargo ? clientMap.get(cargo.clientId) : undefined;
      const clientName = client?.nomeFantasia || client?.razaoSocial || 'Cliente não informado';
      const routeLabel = cargo ? `${cargo.origin} → ${cargo.destination}` : '—';
      const req = getShipmentRequesterUser(s, users);
      const cargoDisplayId = cargo ? formatId(cargo.sequenceId, 'CRG') : s.cargoId || '—';

      rows.push({
        shipment: s,
        cargo,
        cargoDisplayId,
        clientName,
        routeLabel,
        shipperName: req.name,
        dateKey,
        companyTotal,
        driverTotal,
        companyRate,
        driverRate,
        isFixed,
        tonnage,
        margin,
        marginPct,
      });
    }

    return { lossRows: rows, totalAnalyzedShipments: analyzed };
  }, [shipments, cargoMap, clientMap, users, startDate, endDate]);

  // Summary metrics
  const summary = useMemo(() => {
    const count = lossRows.length;
    const totalLoss = lossRows.reduce((acc, r) => acc + r.margin, 0);
    const totalCompanyRev = lossRows.reduce((acc, r) => acc + r.companyTotal, 0);
    const avgLoss = count > 0 ? totalLoss / count : 0;
    const avgMarginPct = totalCompanyRev > 0 ? (totalLoss / totalCompanyRev) * 100 : 0;
    const lossRatePct = totalAnalyzedShipments > 0 ? (count / totalAnalyzedShipments) * 100 : 0;

    let worstRow: LossRow | null = null;
    const byShipper = new Map<string, { name: string; count: number; loss: number }>();
    const byClient = new Map<string, { name: string; count: number; loss: number }>();

    for (const r of lossRows) {
      if (!worstRow || r.margin < worstRow.margin) worstRow = r;

      const sh = byShipper.get(r.shipperName) || { name: r.shipperName, count: 0, loss: 0 };
      sh.count += 1;
      sh.loss += r.margin;
      byShipper.set(r.shipperName, sh);

      const cl = byClient.get(r.clientName) || { name: r.clientName, count: 0, loss: 0 };
      cl.count += 1;
      cl.loss += r.margin;
      byClient.set(r.clientName, cl);
    }

    const topLossShipper = Array.from(byShipper.values()).sort((a, b) => a.loss - b.loss)[0] || null;
    const topLossClient = Array.from(byClient.values()).sort((a, b) => a.loss - b.loss)[0] || null;

    return {
      count,
      totalLoss,
      avgLoss,
      avgMarginPct,
      lossRatePct,
      worstRow,
      topLossShipper,
      topLossClient,
    };
  }, [lossRows, totalAnalyzedShipments]);

  const zeroFreightWithCteRows = useMemo(() => {
    return lossRows.filter(
      r => r.companyTotal <= 0.01 && (r.shipment.documents?.['CT-e']?.length || 0) > 0
    );
  }, [lossRows]);

  const readyCteCorrections = useMemo(() => {
    return zeroFreightWithCteRows.filter(r => cteResults[r.shipment.id]?.status === 'ready');
  }, [zeroFreightWithCteRows, cteResults]);

  const cteCorrectedRows = useMemo(() => {
    return shipments
      .filter(s => {
        if (s.status === ShipmentStatus.Cancelado) return false;
        const dateKey = toDateKey(s.scheduledDate) || toDateKey(s.createdAt);
        if (startDate && dateKey && dateKey < startDate) return false;
        if (endDate && dateKey && dateKey > endDate) return false;

        if (cteResults[s.id]?.status === 'applied') return true;
        const hasCte = (s.documents?.['CT-e']?.length || 0) > 0;
        const hasCteCorrectionLog = (s.history || []).some(h => {
          const d = h.description || '';
          const lower = d.toLowerCase();
          const isMatch =
            lower.includes('correção automática via ct-e') ||
            lower.includes('via ct-e') ||
            (hasCte && lower.includes('frete empresa alterado'));
          if (!isMatch) return false;
          const m = d.match(/Frete Empresa alterado de "([^"]+)" para "([^"]+)"/i);
          if (m && m[1].trim() === m[2].trim()) return false;
          return true;
        });
        return hasCteCorrectionLog;
      })
      .map(s => {
        const cargo = cargoMap.get(s.cargoId);
        const companyTotal = getShipmentCompanyTotal(s, cargo);
        const driverTotal = Number(s.driverFreightValue) || 0;
        const margin = companyTotal - driverTotal;
        const tonnage = Number(s.shipmentTonnage) || 0;
        const client = cargo ? clientMap.get(cargo.clientId) : undefined;
        const clientName = client?.nomeFantasia || client?.razaoSocial || 'Cliente não informado';
        const cargoDisplayId = cargo ? formatId(cargo.sequenceId, 'CRG') : s.cargoId || '—';
        const correctionEntry = [...(s.history || [])]
          .reverse()
          .find(h => {
            const d = (h.description || '').toLowerCase();
            return d.includes('ct-e') || d.includes('frete empresa alterado');
          });
        const rawDesc = correctionEntry?.description || '';
        const companyMatch = rawDesc.match(/Frete Empresa alterado de "[^"]+" para "[^"]+"\.?/i);
        const companyRate = Number(s.companyFreightRateSnapshot ?? cargo?.companyFreightValuePerTon ?? 0);
        const cleanCorrectionDetail = companyMatch
          ? companyMatch[0]
          : `Frete Empresa corrigido para ${formatBRL(companyRate)}/t (${formatBRL(companyTotal)} total).`;
        return {
          shipment: s,
          cargo,
          cargoDisplayId,
          clientName,
          routeLabel: cargo ? `${cargo.origin} → ${cargo.destination}` : '—',
          dateKey: toDateKey(s.scheduledDate) || toDateKey(s.createdAt),
          companyTotal,
          driverTotal,
          margin,
          tonnage,
          correctionTimestamp: correctionEntry?.timestamp,
          correctionDetail: cleanCorrectionDetail,
        };
      })
      .sort((a, b) => (b.correctionTimestamp || b.dateKey).localeCompare(a.correctionTimestamp || a.dateKey));
  }, [shipments, startDate, endDate, cteResults, cargoMap, clientMap]);

  const errorCteCorrections = useMemo(() => {
    return zeroFreightWithCteRows.filter(r => cteResults[r.shipment.id]?.status === 'error');
  }, [zeroFreightWithCteRows, cteResults]);

  const handleReadSingleCte = async (row: LossRow, overrideKey?: string): Promise<'ok' | 'missing_key' | 'error'> => {
    const key = (overrideKey ?? getStoredGeminiApiKey()).trim();
    setNeedsApiKey(false);
    const ctePaths = row.shipment.documents?.['CT-e'] || [];
    if (ctePaths.length === 0) return 'error';

    setCteResults(prev => ({ ...prev, [row.shipment.id]: { status: 'loading' } }));
    try {
      const data = await extractCteFreightForCorrection({
        ctePaths,
        fallbackTonnage: row.tonnage,
        apiKey: key || undefined,
      });
      setCteResults(prev => ({ ...prev, [row.shipment.id]: { status: 'ready', data } }));
      return 'ok';
    } catch (err: any) {
      if (err?.message === 'MISSING_API_KEY') {
        setNeedsApiKey(true);
        setCteResults(prev => {
          const copy = { ...prev };
          delete copy[row.shipment.id];
          return copy;
        });
        return 'missing_key';
      } else {
        setCteResults(prev => ({
          ...prev,
          [row.shipment.id]: { status: 'error', error: err?.message || 'Falha ao ler CT-e' },
        }));
        return 'error';
      }
    }
  };

  const handleBatchScanZeroFreightCtes = async (overrideKey?: string) => {
    const key = (overrideKey ?? getStoredGeminiApiKey()).trim();
    setNeedsApiKey(false);
    const targets = zeroFreightWithCteRows.filter(
      r => cteResults[r.shipment.id]?.status !== 'ready' && cteResults[r.shipment.id]?.status !== 'applied'
    );
    if (targets.length === 0) return;

    setIsBatchScanning(true);
    setBatchProgress({ current: 0, total: targets.length });

    for (let i = 0; i < targets.length; i++) {
      setBatchProgress({ current: i + 1, total: targets.length });
      const status = await handleReadSingleCte(targets[i], key);
      if (status === 'missing_key') break;
      if (i < targets.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }

    setIsBatchScanning(false);
  };

  const handleApplyCteCorrection = async (row: LossRow) => {
    const res = cteResults[row.shipment.id];
    if (!res?.data || !onUpdatePrice) return;
    await onUpdatePrice(row.shipment.id, {
      newTotal: row.shipment.driverFreightValue,
      newRate: row.shipment.driverFreightRateSnapshot,
      newCompanyRate: res.data.valorPorTonelada,
      freightPricingType: FreightPricingType.PorTonelada,
      correctionSource: 'Correção automática via CT-e',
    });
    setCteResults(prev => ({
      ...prev,
      [row.shipment.id]: { ...prev[row.shipment.id], status: 'applied' },
    }));
  };

  const handleApplyAllCteCorrections = async () => {
    if (!onUpdatePrice || readyCteCorrections.length === 0) return;
    setIsApplyingAll(true);
    for (const row of readyCteCorrections) {
      await handleApplyCteCorrection(row);
    }
    setIsApplyingAll(false);
  };

  const filteredAndSortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? lossRows.filter(
          r =>
            r.shipment.id.toLowerCase().includes(q) ||
            (r.shipment.orderId || '').toLowerCase().includes(q) ||
            r.cargoDisplayId.toLowerCase().includes(q) ||
            (r.shipment.horsePlate || '').toLowerCase().includes(q) ||
            (r.shipment.driverName || '').toLowerCase().includes(q) ||
            r.clientName.toLowerCase().includes(q) ||
            r.shipperName.toLowerCase().includes(q) ||
            r.routeLabel.toLowerCase().includes(q)
        )
      : lossRows;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'loss_desc') return a.margin - b.margin; // more negative first
      if (sortBy === 'pct_asc') return a.marginPct - b.marginPct;
      return (b.dateKey || '').localeCompare(a.dateKey || '');
    });
  }, [lossRows, search, sortBy]);

  const buildCombinedHistory = (s: Shipment) => {
    const entries: { timestamp: string; userName: string; type: 'status' | 'log'; text: string }[] = [];

    if (s.statusHistory) {
      for (const sh of s.statusHistory) {
        const u = userMap.get(sh.userId);
        entries.push({
          timestamp: sh.timestamp,
          userName: u?.name || sh.userId || 'Sistema',
          type: 'status',
          text: `Status alterado para "${sh.status}"`,
        });
      }
    }

    if (s.history) {
      for (const h of s.history) {
        const u = userMap.get(h.userId);
        entries.push({
          timestamp: h.timestamp,
          userName: u?.name || h.userId || 'Sistema',
          type: 'log',
          text: h.description,
        });
      }
    }

    return entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  };

  return (
    <div className="space-y-5">
      {/* Unified Corporate KPI Ribbon for Negative Margin */}
      <div className="rounded-2xl bg-white/95 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] shadow-sm overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 divide-x divide-slate-200/70 dark:divide-white/[0.06]">
          <div className="px-4 py-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                Embarques no Prejuízo
              </span>
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
            </div>
            <div className="text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400 leading-none">
              {summary.count.toLocaleString('pt-BR')}
            </div>
            <div className="mt-2 text-[11px] text-slate-400">
              {summary.lossRatePct.toFixed(1).replace('.', ',')}% de {totalAnalyzedShipments.toLocaleString('pt-BR')} ativos
            </div>
          </div>

          <div className="px-4 py-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                Prejuízo Acumulado
              </span>
              <TrendingDown className="w-3.5 h-3.5 text-rose-500" />
            </div>
            <div className="text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400 leading-none">
              {formatCompactBRL(summary.totalLoss)}
            </div>
            <div className="mt-2 text-[11px] text-slate-400 truncate">
              {formatBRL(summary.totalLoss)}
            </div>
          </div>

          <div className="px-4 py-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                Prejuízo Médio / Viagem
              </span>
              <DollarSign className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white leading-none">
              {formatCompactBRL(summary.avgLoss)}
            </div>
            <div className="mt-2 text-[11px] text-slate-400">
              Margem média: <span className="font-semibold text-rose-500">{summary.avgMarginPct.toFixed(1)}%</span>
            </div>
          </div>

          <div className="px-4 py-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                Maior Prejuízo Individual
              </span>
              <Truck className="w-3.5 h-3.5 text-slate-400" />
            </div>
            {summary.worstRow ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedShipmentForModal(summary.worstRow!.shipment)}
                  className="text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400 hover:underline leading-none text-left"
                >
                  {formatCompactBRL(summary.worstRow.margin)}
                </button>
                <div className="mt-2 text-[11px] text-slate-400 truncate">
                  {summary.worstRow.shipment.id} • {summary.worstRow.cargoDisplayId}
                </div>
              </>
            ) : (
              <>
                <div className="text-2xl font-bold text-emerald-500 leading-none">R$ 0</div>
                <div className="mt-2 text-[11px] text-slate-400">Sem prejuízos no período</div>
              </>
            )}
          </div>

          <div className="px-4 py-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                Maior Incidência
              </span>
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
            </div>
            {summary.topLossClient ? (
              <>
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {summary.topLossClient.name}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 truncate">
                  {summary.topLossClient.count} emb. ({formatCompactBRL(summary.topLossClient.loss)})
                  {summary.topLossShipper ? ` • ${summary.topLossShipper.name.split(' ')[0]}` : ''}
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-400 mt-1">Nenhum impacto</div>
            )}
          </div>
        </div>
      </div>

      {/* Batch CT-e Zero-Freight Auto-Correction Bar */}
      {zeroFreightWithCteRows.length > 0 && onUpdatePrice && (
        <div className="rounded-2xl bg-gradient-to-r from-[#1D3B8D]/10 via-white to-[#F16421]/10 dark:from-[#1D3B8D]/25 dark:via-slate-900/90 dark:to-[#F16421]/15 border border-[#1D3B8D]/25 dark:border-blue-500/30 p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-[#1D3B8D] text-white shadow-sm">
                <FileSearch className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                  Correção Automática via CT-e — {zeroFreightWithCteRows.length} embarque(s) com Frete Empresa zerado
                  <Sparkles className="w-3.5 h-3.5 text-[#F16421]" />
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Lê o CT-e anexado, calcula <strong>(Valor do Serviço + Pedágio) ÷ Peso Carregado</strong> e corrige o Frete Empresa por tonelada.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleBatchScanZeroFreightCtes()}
                disabled={isBatchScanning}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D3B8D] hover:bg-[#142B6A] text-white text-xs font-bold shadow-sm disabled:opacity-60 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBatchScanning ? 'animate-spin' : ''}`} />
                {isBatchScanning
                  ? `Lendo CT-e ${batchProgress.current} de ${batchProgress.total}...`
                  : `Ler CT-es Zerados (${zeroFreightWithCteRows.length})`}
              </button>

              {errorCteCorrections.length > 0 && !isBatchScanning && (
                <button
                  type="button"
                  onClick={() => handleBatchScanZeroFreightCtes()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-colors"
                  title="Tentar ler novamente os CT-es que falharam"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Tentar Novamente ({errorCteCorrections.length} com erro)
                </button>
              )}

              {readyCteCorrections.length > 0 && (
                <button
                  type="button"
                  onClick={handleApplyAllCteCorrections}
                  disabled={isApplyingAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-60 transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  {isApplyingAll
                    ? 'Aplicando correções...'
                    : `Aplicar Todas (${readyCteCorrections.length})`}
                </button>
              )}
            </div>
          </div>

          {needsApiKey && (
            <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-500/30 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 flex-1">
                <KeyRound className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Informe a chave da API Gemini para ler os CT-es automaticamente:</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={e => setApiKeyInput(e.target.value)}
                  placeholder="AIzaSy..."
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-amber-300 dark:border-amber-600/50 bg-white dark:bg-slate-900 text-slate-900 dark:text-white w-44"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!apiKeyInput.trim()) return;
                    saveGeminiApiKey(apiKeyInput.trim());
                    setNeedsApiKey(false);
                    handleBatchScanZeroFreightCtes(apiKeyInput.trim());
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1D3B8D] text-white hover:bg-[#142B6A]"
                >
                  Ativar e Ler
                </button>
              </div>
            </div>
          )}

          {/* Preview of Extracted CT-e Corrections */}
          {Object.keys(cteResults).length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-slate-950/60">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-white/[0.07] text-[10px] font-bold uppercase text-slate-400 bg-slate-50/80 dark:bg-slate-900/60">
                    <th className="py-2 px-3">Embarque / Carga</th>
                    <th className="py-2 px-3 text-right">Valor Serviço CT-e</th>
                    <th className="py-2 px-3 text-right">Pedágio</th>
                    <th className="py-2 px-3 text-right">Peso CT-e</th>
                    <th className="py-2 px-3 text-right">Novo Frete/t</th>
                    <th className="py-2 px-3 text-right">Novo Total Emp.</th>
                    <th className="py-2 px-3 text-center">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {zeroFreightWithCteRows
                    .filter(r => cteResults[r.shipment.id])
                    .map(row => {
                      const st = cteResults[row.shipment.id];
                      const d = st.data;
                      const projectedTotal = d ? d.valorPorTonelada * row.tonnage : 0;
                      return (
                        <tr key={row.shipment.id}>
                          <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-100">
                            {row.shipment.id} <span className="text-slate-400 font-normal">({row.cargoDisplayId})</span>
                            {d?.numeroCte && (
                              <span className="block text-[10px] text-slate-400 font-normal">CT-e {d.numeroCte}</span>
                            )}
                          </td>
                          {st.status === 'loading' && (
                            <td colSpan={6} className="py-2 px-3 text-slate-500">
                              <span className="inline-flex items-center gap-1.5">
                                <RefreshCw className="w-3 h-3 animate-spin text-[#F16421]" /> Lendo CT-e...
                              </span>
                            </td>
                          )}
                          {st.status === 'error' && (
                            <td colSpan={6} className="py-2 px-3 text-rose-500">
                              {st.error}
                            </td>
                          )}
                          {(st.status === 'ready' || st.status === 'applied') && d && (
                            <>
                              <td className="py-2 px-3 text-right tabular-nums font-semibold">
                                {formatBRL(d.valorTotalServico)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                                {d.valorPedagio > 0
                                  ? `${formatBRL(d.valorPedagio)}${d.pedagioJaInclusoNoServico ? ' (incl.)' : ' (+)'}`
                                  : 'R$ 0,00'}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums">
                                {d.pesoCarregadoTon.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} t
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums font-black text-[#1D3B8D] dark:text-blue-400">
                                {formatBRL(d.valorPorTonelada)}/t
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                                {formatBRL(projectedTotal)}
                              </td>
                              <td className="py-2 px-3 text-center">
                                {st.status === 'applied' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle2 className="w-3 h-3" /> Corrigido
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleApplyCteCorrection(row)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
                                  >
                                    Aplicar
                                  </button>
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Corrected Shipments via CT-e Report */}
      <div className="rounded-2xl bg-white/95 dark:bg-slate-900/80 backdrop-blur-md border border-emerald-200/80 dark:border-emerald-500/25 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                Relatório de Embarques Corrigidos via CT-e
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  {cteCorrectedRows.length} embarque(s)
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Embarques que tiveram os valores corrigidos no sistema através da identificação dos CT-es anexados.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCorrectedReport(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 transition-colors"
          >
            <span>{showCorrectedReport ? 'Ocultar Relatório' : `Ver Relatório (${cteCorrectedRows.length})`}</span>
            {showCorrectedReport ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showCorrectedReport && (
          cteCorrectedRows.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
              Nenhum embarque corrigido via CT-e encontrado neste período.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-white/[0.06]">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Corrigido</span>
                  <span className="text-base font-black text-slate-900 dark:text-white">{cteCorrectedRows.length} embarques</span>
                </div>
                <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-800/40">
                  <span className="text-[10px] font-bold uppercase text-blue-500 block">Frete Empresa Total</span>
                  <span className="text-base font-black text-blue-600 dark:text-blue-400">
                    {formatBRL(cteCorrectedRows.reduce((sum, r) => sum + r.companyTotal, 0))}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/40">
                  <span className="text-[10px] font-bold uppercase text-emerald-500 block">Resultado / Margem</span>
                  <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                    {formatBRL(cteCorrectedRows.reduce((sum, r) => sum + r.margin, 0))}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-slate-950/60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-white/[0.07] text-[10px] font-bold uppercase text-slate-400 bg-slate-50/80 dark:bg-slate-900/60">
                      <th className="py-2.5 px-3">Embarque</th>
                      <th className="py-2.5 px-3">Carga</th>
                      <th className="py-2.5 px-3">Cliente / Rota</th>
                      <th className="py-2.5 px-3 text-right">Frete Empresa</th>
                      <th className="py-2.5 px-3 text-right">Frete Motorista</th>
                      <th className="py-2.5 px-3 text-right">Resultado</th>
                      <th className="py-2.5 px-3">Detalhe da Correção</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                    {cteCorrectedRows.map(r => (
                      <tr key={r.shipment.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.025]">
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => setSelectedShipmentForModal(r.shipment)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1D3B8D]/10 text-[#1D3B8D] dark:text-blue-300 font-bold hover:underline"
                          >
                            {r.shipment.id}
                          </button>
                          <div className="text-[10px] text-slate-400 mt-0.5">{formatDateBr(r.dateKey)}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          {r.cargo ? (
                            <button
                              type="button"
                              onClick={() => setSelectedCargoForModal(r.cargo!)}
                              className="text-xs font-bold text-[#F16421] hover:underline"
                            >
                              {r.cargoDisplayId}
                            </button>
                          ) : (
                            <span className="text-slate-400">{r.cargoDisplayId}</span>
                          )}
                          <div className="text-[10px] text-slate-400">{r.tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t</div>
                        </td>
                        <td className="py-2.5 px-3 max-w-[200px]">
                          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">{r.clientName}</div>
                          <div className="text-[10px] text-slate-400 truncate">{r.routeLabel}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-blue-600 dark:text-blue-400">
                          {formatBRL(r.companyTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                          {formatBRL(r.driverTotal)}
                        </td>
                        <td className={`py-2.5 px-3 text-right tabular-nums font-black ${r.margin >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {formatBRL(r.margin)}
                        </td>
                        <td className="py-2.5 px-3 max-w-[280px]">
                          <div className="text-[11px] font-medium text-blue-600 dark:text-blue-400" title={r.correctionDetail}>
                            {r.correctionDetail}
                          </div>
                          {r.correctionTimestamp && (
                            <div className="text-[10px] text-slate-400 mt-0.5">{formatDateTimeBr(r.correctionTimestamp)}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}
      </div>

      {/* Main List Table with Shortcuts & Expandable Operation History */}
      <div className="rounded-2xl bg-white/95 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              Auditoria de Embarques com Margem Negativa
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clique no <strong>ID do Embarque</strong> para abrir detalhes do embarque, no <strong>ID da Carga</strong> para conferir os fretes cadastrados ou em <strong>Histórico</strong> para ver toda a linha do tempo da operação.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar embarque, carga, placa..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/60 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#1D3B8D]"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/60 text-xs">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as any)}
                className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="loss_desc" className="text-slate-900">Maior prejuízo (R$)</option>
                <option value="pct_asc" className="text-slate-900">Pior margem (%)</option>
                <option value="date_desc" className="text-slate-900">Mais recentes</option>
              </select>
            </div>
          </div>
        </div>

        {filteredAndSortedRows.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Nenhum embarque com prejuízo encontrado neste período!
            </div>
            <p className="text-xs text-slate-400">
              Todos os embarques ativos filtrados operaram com margem igual ou superior a zero.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-white/[0.07] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-3">Embarque</th>
                  <th className="py-3 px-3">Carga</th>
                  <th className="py-3 px-3">Data</th>
                  <th className="py-3 px-3">Cliente / Rota</th>
                  <th className="py-3 px-3">Placa / Embarcador</th>
                  <th className="py-3 px-3 text-right">Frete Empresa</th>
                  <th className="py-3 px-3 text-right">Frete Motorista</th>
                  <th className="py-3 px-3 text-right">Prejuízo</th>
                  <th className="py-3 px-3 text-center">Histórico</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {filteredAndSortedRows.map(row => {
                  const isExpanded = expandedShipmentId === row.shipment.id;
                  const timeline = isExpanded ? buildCombinedHistory(row.shipment) : [];

                  return (
                    <React.Fragment key={row.shipment.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-white/[0.025] transition-colors">
                        {/* Atalho ID do Embarque */}
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => setSelectedShipmentForModal(row.shipment)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1D3B8D]/10 dark:bg-blue-500/15 hover:bg-[#1D3B8D]/20 text-[#1D3B8D] dark:text-blue-300 font-bold border border-[#1D3B8D]/20 dark:border-blue-500/30 transition-colors"
                            title="Abrir detalhes completos do embarque"
                          >
                            <Truck className="w-3 h-3" />
                            <span>{row.shipment.id}</span>
                            <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                          </button>
                          <div className="text-[10px] text-slate-400 mt-1">{row.shipment.status}</div>
                        </td>

                        {/* Atalho ID da Carga */}
                        <td className="py-3 px-3">
                          {row.cargo ? (
                            <button
                              type="button"
                              onClick={() => setSelectedCargoForModal(row.cargo!)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F16421]/10 hover:bg-[#F16421]/20 text-[#F16421] font-bold border border-[#F16421]/30 transition-colors"
                              title="Abrir informações da carga e fretes cadastrados"
                            >
                              <Package className="w-3 h-3" />
                              <span>{row.cargoDisplayId}</span>
                              <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                            </button>
                          ) : (
                            <span className="text-slate-400">{row.cargoDisplayId}</span>
                          )}
                          <div className="text-[10px] text-slate-400 mt-1">
                            {row.tonnage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t
                          </div>
                        </td>

                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {formatDateBr(row.dateKey)}
                        </td>

                        <td className="py-3 px-3 max-w-[220px]">
                          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {row.clientName}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate" title={row.routeLabel}>
                            {row.routeLabel}
                          </div>
                        </td>

                        <td className="py-3 px-3 max-w-[170px]">
                          <div className="font-bold text-slate-800 dark:text-slate-100">
                            {row.shipment.horsePlate || '—'}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate flex items-center gap-1">
                            <Users className="w-2.5 h-2.5 shrink-0" />
                            {row.shipperName}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right tabular-nums">
                          <div className="font-bold text-slate-800 dark:text-slate-100">
                            {formatBRL(row.companyTotal)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {row.isFixed ? 'Frete fechado' : `${formatBRL(row.companyRate)}/t`}
                          </div>
                          {row.companyTotal <= 0.01 && (row.shipment.documents?.['CT-e']?.length || 0) > 0 && onUpdatePrice && (
                            <button
                              type="button"
                              onClick={() => handleReadSingleCte(row)}
                              disabled={cteResults[row.shipment.id]?.status === 'loading'}
                              className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#1D3B8D]/10 dark:bg-blue-500/15 text-[#1D3B8D] dark:text-blue-300 hover:bg-[#1D3B8D]/20 transition-colors"
                              title="Ler CT-e anexado e calcular frete empresa por tonelada"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-[#F16421]" />
                              {cteResults[row.shipment.id]?.status === 'loading' ? 'Lendo...' : 'Ler CT-e'}
                            </button>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right tabular-nums">
                          <div className="font-bold text-slate-800 dark:text-slate-100">
                            {formatBRL(row.driverTotal)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {row.isFixed ? 'Pago fechado' : `${formatBRL(row.driverRate)}/t`}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right tabular-nums">
                          <div className="font-black text-rose-600 dark:text-rose-400">
                            {formatBRL(row.margin)}
                          </div>
                          <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 mt-0.5">
                            {row.marginPct.toFixed(1)}%
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedShipmentId(prev => (prev === row.shipment.id ? null : row.shipment.id))
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                              isExpanded
                                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                                : 'bg-slate-100/80 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08] hover:border-slate-400'
                            }`}
                          >
                            <History className="w-3.5 h-3.5" />
                            Histórico
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        </td>
                      </tr>

                      {/* Expandable Operation History Row */}
                      {isExpanded && (
                        <tr className="bg-slate-50/90 dark:bg-slate-950/60">
                          <td colSpan={9} className="px-4 py-4">
                            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-slate-900/90 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/70 dark:border-white/[0.06]">
                                <div className="flex items-center gap-2">
                                  <History className="w-4 h-4 text-[#F16421]" />
                                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                                    Histórico da Operação — {row.shipment.id} ({row.cargoDisplayId})
                                  </h4>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedShipmentForModal(row.shipment)}
                                    className="text-[11px] font-bold text-[#1D3B8D] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                                  >
                                    Ver Embarque <ExternalLink className="w-3 h-3" />
                                  </button>
                                  {row.cargo && (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedCargoForModal(row.cargo!)}
                                      className="text-[11px] font-bold text-[#F16421] hover:underline inline-flex items-center gap-1"
                                    >
                                      Ver Carga <ExternalLink className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {timeline.length === 0 ? (
                                <p className="text-xs text-slate-400 py-2">
                                  Nenhum evento registrado no histórico deste embarque.
                                </p>
                              ) : (
                                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                  {timeline.map((ev, idx) => (
                                    <div
                                      key={`${ev.timestamp}-${idx}`}
                                      className="flex items-start gap-3 text-xs p-2 rounded-lg bg-slate-50/80 dark:bg-white/[0.02] border border-slate-100 dark:border-white/[0.04]"
                                    >
                                      <span
                                        className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                                          ev.type === 'status' ? 'bg-[#1D3B8D] dark:bg-blue-400' : 'bg-[#F16421]'
                                        }`}
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="text-slate-800 dark:text-slate-200 font-medium">
                                          {ev.text}
                                        </div>
                                        <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-2">
                                          <span className="inline-flex items-center gap-1">
                                            <Clock className="w-2.5 h-2.5" />
                                            {formatDateTimeBr(ev.timestamp)}
                                          </span>
                                          <span>•</span>
                                          <span className="font-semibold text-slate-500 dark:text-slate-300">
                                            {ev.userName}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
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
        )}
      </div>

      {/* Shortcut Modal 1: Shipment Details */}
      <ShipmentDetailsModal
        isOpen={!!selectedShipmentForModal}
        onClose={() => setSelectedShipmentForModal(null)}
        shipment={selectedShipmentForModal}
        cargo={selectedShipmentForModal ? cargoMap.get(selectedShipmentForModal.cargoId) : undefined}
        currentUser={currentUser}
        clients={clients}
        products={products}
        vehicles={vehicles}
        users={users}
        companyLogo={companyLogo}
      />

      {/* Shortcut Modal 2: Cargo Details */}
      <CargoDetailsModal
        isOpen={!!selectedCargoForModal}
        onClose={() => setSelectedCargoForModal(null)}
        cargo={selectedCargoForModal}
        client={selectedCargoForModal ? clientMap.get(selectedCargoForModal.clientId) : undefined}
        product={selectedCargoForModal ? productMap.get(selectedCargoForModal.productId) : undefined}
        commercialUser={selectedCargoForModal ? userMap.get(selectedCargoForModal.createdById) : undefined}
        supervisorUser={
          selectedCargoForModal?.supervisorId ? userMap.get(selectedCargoForModal.supervisorId) : undefined
        }
        users={users}
        stays={stays}
        shipments={shipments}
        currentUser={currentUser || undefined}
      />
    </div>
  );
};

export default NegativeMarginShipmentsPanel;
