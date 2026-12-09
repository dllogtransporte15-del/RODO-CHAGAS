import React, { useState, useMemo } from 'react';
import type { Shipment, Cargo, User, Client, Product, Vehicle } from '../types';
import { UserProfile, ShipmentStatus, VehicleSetType, VehicleBodyType, FreightPricingType } from '../types';
import { generateLoadingOrderPDF } from '../utils/pdfGenerator';
import {
  FileTextIcon,
  Trash2,
  MapPin,
  Truck,
  Receipt,
  Paperclip,
  Copy,
  Check,
  Scale,
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Upload,
  Clock,
  ArrowRight,
  DollarSign,
} from 'lucide-react';
import { getToolStaysByShipment, StayRecord } from '../utils/toolStorage';
import { getShipmentAttachmentUrl } from '../lib/db';
import { autoFormatInput } from '../utils/formatters';
import { getShipmentRequesterUser } from '../utils/shipperUtils';
import { isShipmentFixedFreight, getShipmentCompanyTotal } from '../utils/freightPricing';
import TonnageInput from './TonnageInput';

interface ShipmentDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: Shipment | null;
  cargo: Cargo | undefined;
  currentUser?: User | null;
  onUpdatePrice?: (shipmentId: string, data: { newTotal: number, newRate?: number, newCompanyRate?: number, freightPricingType?: FreightPricingType, fixedCompanyFreight?: number }) => void;
  onUpdateShipmentData?: (shipmentId: string, data: Partial<Shipment>) => void;
  onAddAttachments?: (shipmentId: string, files: File[]) => Promise<void>;
  onDeleteAttachment?: (shipmentId: string, url: string) => Promise<void>;
  clients: Client[];
  products?: Product[];
  vehicles?: Vehicle[];
  users?: User[];
  companyLogo?: string | null;
}

type ModalTab = 'summary' | 'vehicle' | 'documents';

const DetailItem: React.FC<{ label: string; value?: string | number | null; children?: React.ReactNode }> = ({ label, value, children }) => (
  <div>
    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{label}</p>
    {children || <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 mt-0.5">{value ?? 'N/A'}</p>}
  </div>
);

const STATUS_BADGE_MAP: Record<string, string> = {
  [ShipmentStatus.Finalizado]: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60',
  [ShipmentStatus.Cancelado]: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300 border-rose-200 dark:border-rose-700/60',
  [ShipmentStatus.AguardandoCarregamento]: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-700/60',
  [ShipmentStatus.AguardandoDescarga]: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700/60',
  [ShipmentStatus.AguardandoPagamentoSaldo]: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300 border-cyan-200 dark:border-cyan-700/60',
  [ShipmentStatus.Pendente]: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-700/60',
};

const ShipmentDetailsModal: React.FC<ShipmentDetailsModalProps> = ({
  isOpen,
  onClose,
  shipment,
  cargo,
  currentUser,
  onUpdatePrice,
  onUpdateShipmentData,
  onAddAttachments,
  onDeleteAttachment,
  clients,
  products = [],
  vehicles = [],
  users = [],
  companyLogo,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('summary');
  const [isEditing, setIsEditing] = useState(false);
  const [editPricingType, setEditPricingType] = useState<FreightPricingType>(FreightPricingType.PorTonelada);
  const [editRate, setEditRate] = useState<number>(0);
  const [editDriverTotal, setEditDriverTotal] = useState<number>(0);
  const [editCompanyRate, setEditCompanyRate] = useState<number>(0);
  const [editFixedCompany, setEditFixedCompany] = useState<number>(0);
  const [isEditingData, setIsEditingData] = useState(false);
  const [editedData, setEditedData] = useState<Partial<Shipment>>({});
  const [filesToAttach, setFilesToAttach] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [shipmentStays, setShipmentStays] = useState<StayRecord[]>([]);
  const [copiedStatement, setCopiedStatement] = useState(false);

  React.useEffect(() => {
    if (isOpen && shipment) {
      getToolStaysByShipment(shipment.id).then(setShipmentStays);
      setActiveTab('summary');
      setIsEditing(false);
      setIsEditingData(false);
    } else {
      setShipmentStays([]);
    }
  }, [isOpen, shipment?.id]);

  const totalDocs = useMemo(() => {
    if (!shipment?.documents) return 0;
    return Object.values(shipment.documents).reduce((sum, urls) => sum + urls.length, 0);
  }, [shipment?.documents]);

  if (!isOpen || !shipment) return null;

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  const formatDate = (dateString: string) => new Date(dateString).toLocaleString('pt-BR');
  const formatTons = (value: number) =>
    `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} ton`;

  const isFinalized = shipment.status === ShipmentStatus.Finalizado;
  const isAdmin = currentUser?.profile === UserProfile.Admin;
  const isRestrictedProfile =
    currentUser?.profile === UserProfile.Embarcador ||
    currentUser?.profile === UserProfile.Cliente ||
    currentUser?.profile === UserProfile.Motorista;
  const canSeeFinancialDetails =
    currentUser?.profile !== UserProfile.Embarcador &&
    currentUser?.profile !== UserProfile.Cliente &&
    currentUser?.profile !== UserProfile.Motorista;
  const canEdit =
    !!onUpdatePrice && (isFinalized ? isAdmin : currentUser?.profile !== UserProfile.Embarcador);

  const mainVehicle = vehicles.find(v => v.plate === shipment.horsePlate);
  const embarcador = getShipmentRequesterUser(shipment, users);
  const product = products.find(p => p.id === cargo?.productId);
  const client = clients.find(c => c.id === cargo?.clientId);

  // Financial & operational statement calculations
  const isFixed = isShipmentFixedFreight(shipment, cargo);
  const tonnage = Number(shipment.shipmentTonnage) || 0;
  const grossCompanyTotal = getShipmentCompanyTotal(shipment, cargo);
  const isVlrTonIcms = cargo?.freightPricingType === FreightPricingType.VlrTonIcms && !isFixed;
  const icmsPct = !isVlrTonIcms && cargo?.hasIcms ? (Number(cargo.icmsPercentage) || 0) / 100 : 0;
  const icmsValue = grossCompanyTotal * icmsPct;
  const netCompanyTotal = grossCompanyTotal - icmsValue;

  const driverTotal = Number(shipment.driverFreightValue) || 0;
  const driverRatePerTon = shipment.driverFreightRateSnapshot || (tonnage > 0 ? driverTotal / tonnage : 0);
  const companyRatePerTon = Number(shipment.companyFreightRateSnapshot ?? cargo?.companyFreightValuePerTon ?? 0);
  const commissionTotal = (cargo?.salespersonCommissionPerTon || 0) * tonnage;

  const tollValue = Number(shipment.tollValue) || 0;
  const advanceValue = Number(shipment.advanceValue) || 0;
  const discountValue = Number(shipment.discountValue) || 0;
  const balanceToReceive =
    shipment.balanceToReceiveValue !== undefined && shipment.balanceToReceiveValue !== null
      ? Number(shipment.balanceToReceiveValue)
      : Math.max(0, driverTotal - advanceValue);
  const netBalance =
    shipment.netBalanceValue !== undefined && shipment.netBalanceValue !== null
      ? Number(shipment.netBalanceValue)
      : Math.max(0, balanceToReceive - discountValue);

  const staysRevenue = shipmentStays.reduce((acc, stay) => acc + (stay.approvedValue || 0), 0);
  const staysCost = shipmentStays.reduce((acc, stay) => acc + (stay.driverPaidValue || 0), 0);
  const staysProfit = staysRevenue - staysCost;

  const operationalProfit = netCompanyTotal - driverTotal - commissionTotal + staysProfit;
  const marginPct = netCompanyTotal > 0 ? (operationalProfit / netCompanyTotal) * 100 : 0;

  // Weight & Breakage calculations
  const hasUnloadedWeight = shipment.unloadedTonnage !== undefined && shipment.unloadedTonnage !== null;
  const unloadedWeight = hasUnloadedWeight ? Number(shipment.unloadedTonnage) : null;
  const weightDiff = unloadedWeight !== null ? unloadedWeight - tonnage : null;
  const hasBreakage = weightDiff !== null && weightDiff < -0.001;
  const hasSurplus = weightDiff !== null && weightDiff > 0.001;

  const handleStartEdit = () => {
    const compFixed = Number(
      shipment.fixedCompanyFreight ??
        (isFixed ? shipment.companyFreightRateSnapshot ?? cargo?.fixedCompanyFreight ?? companyRatePerTon : companyRatePerTon * tonnage)
    );
    setEditPricingType(isFixed ? FreightPricingType.FreteFechado : FreightPricingType.PorTonelada);
    setEditRate(driverRatePerTon);
    setEditDriverTotal(driverTotal);
    setEditCompanyRate(companyRatePerTon);
    setEditFixedCompany(compFixed);
    setIsEditing(true);
  };

  const handleEditModeSwitch = (nextMode: FreightPricingType) => {
    if (nextMode === editPricingType) return;
    if (nextMode === FreightPricingType.FreteFechado) {
      setEditDriverTotal(Number((editDriverTotal || editRate * tonnage).toFixed(2)));
      setEditFixedCompany(Number((editFixedCompany || editCompanyRate * (tonnage > 0 ? tonnage : 1)).toFixed(2)));
    } else if (tonnage > 0) {
      setEditRate(Number((editDriverTotal / tonnage).toFixed(2)));
      setEditCompanyRate(Number((editFixedCompany / tonnage).toFixed(2)));
    }
    setEditPricingType(nextMode);
  };

  const handleSave = () => {
    if (onUpdatePrice) {
      const nextIsFixed = editPricingType === FreightPricingType.FreteFechado;
      const newTotal = nextIsFixed ? editDriverTotal : editRate * tonnage;
      const newRate = nextIsFixed ? (tonnage > 0 ? editDriverTotal / tonnage : editDriverTotal) : editRate;
      onUpdatePrice(shipment.id, {
        newTotal,
        newRate,
        newCompanyRate: nextIsFixed ? editFixedCompany : editCompanyRate,
        freightPricingType: editPricingType,
        fixedCompanyFreight: nextIsFixed ? editFixedCompany : undefined,
      });
      setIsEditing(false);
    }
  };

  const handleStartEditData = () => {
    setEditedData({
      driverName: shipment.driverName,
      driverCpf: shipment.driverCpf,
      driverContact: shipment.driverContact,
      horsePlate: shipment.horsePlate,
      trailer1Plate: shipment.trailer1Plate,
      trailer2Plate: shipment.trailer2Plate,
      trailer3Plate: shipment.trailer3Plate,
      vehicleTag: shipment.vehicleTag,
      vehicleSetType: shipment.vehicleSetType || mainVehicle?.setType,
      vehicleBodyType: shipment.vehicleBodyType || mainVehicle?.bodyType,
      shipmentTonnage: shipment.shipmentTonnage,
      bankDetails: shipment.bankDetails,
      paymentAccountType: shipment.paymentAccountType || 'padrao',
      driverReferences: shipment.driverReferences,
      ownerContact: shipment.ownerContact,
      anttOwnerIdentifier: shipment.anttOwnerIdentifier,
    });
    setIsEditingData(true);
  };

  const handleSaveData = () => {
    if (onUpdateShipmentData) {
      onUpdateShipmentData(shipment.id, editedData);
      setIsEditingData(false);
    }
  };

  const handleConfirmAttachments = async () => {
    if (!onAddAttachments || filesToAttach.length === 0) return;
    setIsUploading(true);
    try {
      await onAddAttachments(shipment.id, filesToAttach);
      setFilesToAttach([]);
    } finally {
      setIsUploading(false);
    }
  };

  const handleCopyStatement = () => {
    const lines = [
      `EXTRATO DO EMBARQUE ${shipment.id} (${shipment.status})`,
      `Rota: ${cargo?.origin || 'N/A'} -> ${cargo?.destination || 'N/A'}`,
      `Motorista: ${shipment.driverName} (${shipment.horsePlate})`,
      `---`,
      `Frete Empresa (${isFixed ? 'Fechado' : `${formatCurrency(companyRatePerTon)}/ton`}): ${formatCurrency(grossCompanyTotal)}`,
      ...(icmsValue > 0 ? [`ICMS (${cargo?.icmsPercentage}%): -${formatCurrency(icmsValue)}`, `Frete Empresa Líquido: ${formatCurrency(netCompanyTotal)}`] : []),
      `Frete Motorista (${isFixed ? 'Fechado' : `${formatCurrency(driverRatePerTon)}/ton`}): -${formatCurrency(driverTotal)}`,
      ...(tollValue > 0 ? [`Pedágio no Frete: ${formatCurrency(tollValue)}`] : []),
      `Adiantamento${shipment.advancePercentage ? ` (${shipment.advancePercentage}%)` : ''}: ${formatCurrency(advanceValue)}`,
      `Saldo Motorista: ${formatCurrency(netBalance)}${discountValue > 0 ? ` (Desc.: ${formatCurrency(discountValue)})` : ''}`,
      ...(commissionTotal > 0 ? [`Comissão Vendedor: -${formatCurrency(commissionTotal)}`] : []),
      ...(shipmentStays.length > 0 ? [`Estadias (Líquido): ${formatCurrency(staysProfit)}`] : []),
      ...(isFinalized || hasUnloadedWeight
        ? [
            `---`,
            `Peso Carregado: ${formatTons(tonnage)}`,
            `Peso Descarregado: ${unloadedWeight !== null ? formatTons(unloadedWeight) : 'Não informado'}`,
            `Quebra: ${
              weightDiff === null
                ? 'Não informada'
                : hasBreakage
                ? `Sim (${formatTons(Math.abs(weightDiff))} / ${Math.round(Math.abs(weightDiff) * 1000)} kg)`
                : 'Não houve'
            }`,
          ]
        : []),
      `---`,
      `LUCRO EFETIVO DA OPERAÇÃO: ${formatCurrency(operationalProfit)} (${marginPct.toFixed(1).replace('.', ',')}%)`,
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedStatement(true);
    setTimeout(() => setCopiedStatement(false), 2000);
  };

  const statusBadgeClass =
    STATUS_BADGE_MAP[shipment.status] ||
    'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600';

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex justify-center items-center p-3 sm:p-4">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col border border-gray-200 dark:border-gray-700 overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap justify-between items-start gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">Detalhes do Embarque</h2>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusBadgeClass}`}>
                {shipment.status}
              </span>
              {shipment &&
                ![
                  ShipmentStatus.Pendente,
                  ShipmentStatus.AguardandoSeguradora,
                  ShipmentStatus.PreCadastro,
                  ShipmentStatus.Cancelado,
                ].includes(shipment.status) && (
                  <button
                    onClick={() =>
                      cargo && generateLoadingOrderPDF(shipment, cargo, clients, products, vehicles, companyLogo)
                    }
                    title="Gerar Ordem de Carregamento (PDF)"
                    className="inline-flex items-center gap-1 px-2 py-1 bg-indigo-50 text-indigo-600 rounded-lg hover:bg-indigo-600 hover:text-white transition-all text-xs font-semibold border border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-800/50"
                  >
                    <FileTextIcon size={14} />
                    <span>Ordem PDF</span>
                  </button>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <span className="font-mono font-bold text-primary dark:text-blue-400">{shipment.id}</span>
              {cargo && (
                <>
                  <span>•</span>
                  <span>Carga {cargo.sequenceId ? `#${cargo.sequenceId}` : cargo.id}</span>
                </>
              )}
              {client && (
                <>
                  <span>•</span>
                  <span className="font-medium text-gray-700 dark:text-gray-300">{client.nomeFantasia}</span>
                </>
              )}
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200 dark:hover:text-white dark:hover:bg-gray-700 transition text-xl leading-none"
            aria-label="Fechar"
          >
            &times;
          </button>
        </div>

        {/* Interactive Tabs */}
        <div className="flex items-center gap-1 px-6 pt-2 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'summary'
                ? 'border-primary text-primary dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Resumo &amp; Extrato</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('vehicle')}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'vehicle'
                ? 'border-primary text-primary dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Motorista &amp; Veículo</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'documents'
                ? 'border-primary text-primary dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            <Paperclip className="w-3.5 h-3.5" />
            <span>Documentos</span>
            {totalDocs > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200">
                {totalDocs}
              </span>
            )}
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-5 sm:p-6 space-y-5">
          {activeTab === 'summary' && (
            <>
              {/* Route & Operation Info Card */}
              <div className="p-4 bg-blue-50/50 dark:bg-blue-900/15 rounded-xl border border-blue-100 dark:border-blue-800/40 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-blue-100 dark:border-blue-800/40">
                  <div className="flex items-center gap-2 flex-wrap text-sm font-bold text-gray-900 dark:text-white">
                    <MapPin className="w-4 h-4 text-blue-500 flex-shrink-0" />
                    <span>{cargo?.origin || 'N/A'}</span>
                    <ArrowRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span>{cargo?.destination || 'N/A'}</span>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white/80 dark:bg-gray-800/80 text-gray-700 dark:text-gray-200 border border-blue-100 dark:border-gray-700 self-start sm:self-auto">
                    {product?.name || 'Produto N/A'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <DetailItem label="Motorista" value={shipment.driverName} />
                  <DetailItem label="Placa Cavalo" value={shipment.horsePlate} />
                  <DetailItem
                    label="Solicitante"
                    value={embarcador ? `${embarcador.name}${embarcador.profile ? ` (${embarcador.profile})` : ''}` : 'N/A'}
                  />
                  <DetailItem
                    label="Data Programada"
                    value={
                      shipment.scheduledDate
                        ? new Date(`${shipment.scheduledDate}T${shipment.scheduledTime || '00:00'}`).toLocaleDateString('pt-BR')
                        : 'N/A'
                    }
                  />
                </div>

                {shipment.status === 'Cancelado' && shipment.cancellationReason && (
                  <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 rounded-lg">
                    <p className="text-[11px] font-bold uppercase text-red-700 dark:text-red-400">Motivo do Cancelamento</p>
                    <p className="text-sm font-semibold text-red-900 dark:text-red-200 mt-0.5">{shipment.cancellationReason}</p>
                  </div>
                )}
              </div>

              {/* Weight & Breakage Summary (Finalized or when unloadedTonnage exists) */}
              {(isFinalized || hasUnloadedWeight) && (
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Scale className="w-4 h-4 text-indigo-500" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">
                        Pesagem &amp; Quebra de Peso
                      </h3>
                    </div>
                    {unloadedWeight === null ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300">
                        Peso de descarga não informado
                      </span>
                    ) : hasBreakage ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 border border-rose-200 dark:border-rose-700/60">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Houve Quebra ({Math.abs(weightDiff!).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} ton /{' '}
                        {Math.round(Math.abs(weightDiff!) * 1000).toLocaleString('pt-BR')} kg)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Sem Quebra{hasSurplus ? ` (+${weightDiff!.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} ton)` : ''}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-2.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                      <p className="text-[10px] font-bold uppercase text-gray-400">Peso Carregado</p>
                      <p className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">{formatTons(tonnage)}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                      <p className="text-[10px] font-bold uppercase text-gray-400">Peso Descarregado</p>
                      <p className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">
                        {unloadedWeight !== null ? formatTons(unloadedWeight) : 'Não informado'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                      <p className="text-[10px] font-bold uppercase text-gray-400">Diferença</p>
                      <p
                        className={`text-sm font-bold mt-0.5 ${
                          weightDiff === null
                            ? 'text-gray-400'
                            : hasBreakage
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {weightDiff === null
                          ? '—'
                          : `${weightDiff > 0 ? '+' : ''}${weightDiff.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} ton`}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                      <p className="text-[10px] font-bold uppercase text-gray-400">Desconto / Quebra (R$)</p>
                      <p className={`text-sm font-bold mt-0.5 ${discountValue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-gray-700 dark:text-gray-300'}`}>
                        {discountValue > 0 ? formatCurrency(discountValue) : 'R$ 0,00'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Financial Statement & Effective Profit */}
              <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-emerald-500" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">
                      Extrato Financeiro da Operação
                    </h3>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-gray-200/80 dark:bg-gray-700 text-gray-700 dark:text-gray-300">
                      {isFixed ? 'Frete Fechado' : 'Por Tonelada'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {canSeeFinancialDetails && (
                      <button
                        type="button"
                        onClick={handleCopyStatement}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition"
                        title="Copiar extrato completo"
                      >
                        {copiedStatement ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedStatement ? 'Copiado!' : 'Copiar Extrato'}</span>
                      </button>
                    )}
                    {canEdit && !isEditing && (
                      <button
                        type="button"
                        onClick={handleStartEdit}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-primary/10 text-primary dark:bg-blue-500/20 dark:text-blue-400 hover:bg-primary/20 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar Valores</span>
                      </button>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="p-4 space-y-4 bg-gray-50/60 dark:bg-gray-800/60">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">
                        Modalidade de Cálculo
                      </label>
                      <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-600">
                        <button
                          type="button"
                          onClick={() => handleEditModeSwitch(FreightPricingType.PorTonelada)}
                          className={`py-1.5 px-2.5 rounded-md text-xs font-bold transition-all ${
                            editPricingType !== FreightPricingType.FreteFechado
                              ? 'bg-primary text-white shadow-xs'
                              : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                          }`}
                        >
                          ⚖️ Por Tonelada (R$/ton)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditModeSwitch(FreightPricingType.FreteFechado)}
                          className={`py-1.5 px-2.5 rounded-md text-xs font-bold transition-all ${
                            editPricingType === FreightPricingType.FreteFechado
                              ? 'bg-amber-500 text-white shadow-xs'
                              : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                          }`}
                        >
                          🔒 Frete Fechado (Valor Total)
                        </button>
                      </div>
                    </div>

                    {editPricingType === FreightPricingType.FreteFechado ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                            Frete Motorista Fechado (R$ Total)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={editDriverTotal}
                            onChange={(e) => setEditDriverTotal(Number(e.target.value))}
                            className="w-full p-2 text-sm font-bold border border-amber-400/50 rounded-lg dark:bg-gray-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                            Frete Empresa Fechado (R$ Total)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={editFixedCompany}
                            onChange={(e) => setEditFixedCompany(Number(e.target.value))}
                            className="w-full p-2 text-sm font-bold border border-blue-400/50 rounded-lg dark:bg-gray-900 dark:text-white"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Taxa Motorista (R$ / Ton)</label>
                          <input
                            type="number"
                            step="0.01"
                            value={editRate}
                            onChange={(e) => setEditRate(Number(e.target.value))}
                            className="w-full p-2 text-sm border rounded-lg dark:bg-gray-900 dark:border-gray-600 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Frete Empresa (R$ / Ton)</label>
                          <input
                            type="number"
                            step="0.01"
                            value={editCompanyRate}
                            onChange={(e) => setEditCompanyRate(Number(e.target.value))}
                            className="w-full p-2 text-sm border rounded-lg dark:bg-gray-900 dark:border-gray-600 dark:text-white"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t dark:border-gray-700">
                      <div className="text-xs sm:text-sm space-x-3">
                        <span>
                          <span className="text-gray-500">Motorista: </span>
                          <span className="font-bold text-green-600 dark:text-green-400">
                            {formatCurrency(editPricingType === FreightPricingType.FreteFechado ? editDriverTotal : editRate * tonnage)}
                          </span>
                        </span>
                        <span>
                          <span className="text-gray-500">Empresa: </span>
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            {formatCurrency(editPricingType === FreightPricingType.FreteFechado ? editFixedCompany : editCompanyRate * tonnage)}
                          </span>
                        </span>
                        <span>
                          <span className="text-gray-500">Lucro Bruto: </span>
                          <span className="font-bold text-primary dark:text-blue-300">
                            {formatCurrency(
                              editPricingType === FreightPricingType.FreteFechado
                                ? editFixedCompany - editDriverTotal
                                : (editCompanyRate - editRate) * tonnage
                            )}
                          </span>
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setIsEditing(false)}
                          className="px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={handleSave}
                          className="px-3 py-1.5 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary/90 shadow-xs"
                        >
                          Salvar Alterações
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 space-y-4">
                    {/* Top KPI Cards: Motorista, Adiantamento, Saldo, Pedágio */}
                    {currentUser?.profile !== UserProfile.Cliente && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-900/15 border border-emerald-100 dark:border-emerald-800/40">
                          <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Frete Motorista</p>
                          <p className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                            {formatCurrency(driverTotal)}
                          </p>
                          <p className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
                            {isFixed ? 'Valor Fechado' : `${formatCurrency(driverRatePerTon)} /ton`}
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700">
                          <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">
                            Adiantamento {shipment.advancePercentage ? `(${shipment.advancePercentage}%)` : ''}
                          </p>
                          <p className="text-base font-extrabold text-gray-900 dark:text-white mt-0.5">
                            {formatCurrency(advanceValue)}
                          </p>
                          <p className="text-[10px] text-gray-400">Pago na saída</p>
                        </div>

                        <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-900/15 border border-blue-100 dark:border-blue-800/40">
                          <p className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-400">Saldo Motorista</p>
                          <p className="text-base font-extrabold text-blue-700 dark:text-blue-300 mt-0.5">
                            {formatCurrency(netBalance)}
                          </p>
                          <p className="text-[10px] text-blue-600/80 dark:text-blue-400/80">
                            {discountValue > 0 ? `Bruto ${formatCurrency(balanceToReceive)} - Desc.` : 'Saldo a pagar'}
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-900/15 border border-amber-100 dark:border-amber-800/40">
                          <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">Pedágio no Frete</p>
                          <p className="text-base font-extrabold text-amber-700 dark:text-amber-300 mt-0.5">
                            {formatCurrency(tollValue)}
                          </p>
                          <p className="text-[10px] text-amber-600/80 dark:text-amber-400/80">
                            {tollValue > 0 ? 'Incluso / informado' : 'Sem pedágio'}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Detailed Statement Ledger (for internal profiles) */}
                    {canSeeFinancialDetails && (
                      <div className="rounded-xl border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700/80 text-xs">
                        <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50/80 dark:bg-gray-900/40 font-bold text-gray-500 dark:text-gray-400 uppercase text-[10px] tracking-wider">
                          <span>Discriminação do Extrato</span>
                          <span>Valor</span>
                        </div>

                        <div className="flex items-center justify-between px-3.5 py-2.5">
                          <div>
                            <span className="font-semibold text-gray-800 dark:text-gray-200">Frete Empresa (Bruto)</span>
                            <span className="ml-2 text-gray-400">
                              {isFixed ? '(Fechado)' : `(${formatCurrency(companyRatePerTon)}/ton × ${tonnage.toLocaleString('pt-BR')} ton)`}
                            </span>
                          </div>
                          <span className="font-bold text-blue-600 dark:text-blue-400">+{formatCurrency(grossCompanyTotal)}</span>
                        </div>

                        {icmsValue > 0 && (
                          <div className="flex items-center justify-between px-3.5 py-2.5">
                            <div>
                              <span className="font-semibold text-gray-800 dark:text-gray-200">Abatimento ICMS</span>
                              <span className="ml-2 text-gray-400">({cargo?.icmsPercentage}%)</span>
                            </div>
                            <span className="font-bold text-rose-600 dark:text-rose-400">-{formatCurrency(icmsValue)}</span>
                          </div>
                        )}

                        <div className="flex items-center justify-between px-3.5 py-2.5">
                          <div>
                            <span className="font-semibold text-gray-800 dark:text-gray-200">Frete Motorista</span>
                            <span className="ml-2 text-gray-400">
                              {isFixed ? '(Fechado)' : `(${formatCurrency(driverRatePerTon)}/ton × ${tonnage.toLocaleString('pt-BR')} ton)`}
                            </span>
                          </div>
                          <span className="font-bold text-rose-600 dark:text-rose-400">-{formatCurrency(driverTotal)}</span>
                        </div>

                        {tollValue > 0 && (
                          <div className="flex items-center justify-between px-3.5 py-2.5 bg-amber-50/30 dark:bg-amber-900/10">
                            <span className="font-semibold text-gray-700 dark:text-gray-300">Pedágio informado no frete</span>
                            <span className="font-semibold text-amber-600 dark:text-amber-400">{formatCurrency(tollValue)}</span>
                          </div>
                        )}

                        <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50/40 dark:bg-gray-900/20">
                          <span className="text-gray-600 dark:text-gray-300">
                            Composição Pagto. Motorista: Adiantamento ({formatCurrency(advanceValue)}) + Saldo ({formatCurrency(netBalance)})
                            {discountValue > 0 ? ` • Desc. ${formatCurrency(discountValue)}` : ''}
                          </span>
                          <span className="font-semibold text-gray-700 dark:text-gray-200">{formatCurrency(advanceValue + netBalance)}</span>
                        </div>

                        {commissionTotal > 0 && (
                          <div className="flex items-center justify-between px-3.5 py-2.5">
                            <div>
                              <span className="font-semibold text-gray-800 dark:text-gray-200">Comissão Vendedor</span>
                              <span className="ml-2 text-gray-400">
                                ({formatCurrency(cargo?.salespersonCommissionPerTon || 0)}/ton)
                              </span>
                            </div>
                            <span className="font-bold text-rose-600 dark:text-rose-400">-{formatCurrency(commissionTotal)}</span>
                          </div>
                        )}

                        {shipmentStays.length > 0 && (
                          <div className="flex items-center justify-between px-3.5 py-2.5">
                            <div>
                              <span className="font-semibold text-gray-800 dark:text-gray-200">Resultado de Estadias ({shipmentStays.length})</span>
                              <span className="ml-2 text-gray-400">
                                (Aprov. {formatCurrency(staysRevenue)} − Pago {formatCurrency(staysCost)})
                              </span>
                            </div>
                            <span className={`font-bold ${staysProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {staysProfit >= 0 ? '+' : ''}
                              {formatCurrency(staysProfit)}
                            </span>
                          </div>
                        )}

                        {/* Effective Profit Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-blue-50 to-emerald-50/70 dark:from-blue-950/50 dark:to-emerald-950/30">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
                              Lucro Efetivo da Operação
                            </p>
                            <p className="text-[10px] text-gray-500 dark:text-gray-400">
                              Receita líquida ({formatCurrency(netCompanyTotal)}) − Custos + Estadias
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${
                                marginPct < 5
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                                  : marginPct < 7
                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              }`}
                            >
                              {marginPct.toFixed(1).replace('.', ',')}% margem
                            </span>
                            <span
                              className={`text-lg font-extrabold ${
                                operationalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatCurrency(operationalProfit)}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Stays Details (if any) */}
              {shipmentStays.length > 0 && !isRestrictedProfile && (
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/30 space-y-2">
                  <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Detalhamento de Estadias</h4>
                  <div className="space-y-2">
                    {shipmentStays.map((stay, idx) => (
                      <div key={stay.id} className="flex flex-col gap-2 p-2.5 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
                        <div className="flex justify-between items-center text-xs">
                          <div>
                            <span className="font-bold text-gray-700 dark:text-gray-200">Estadia #{idx + 1}</span>
                            <span className="text-gray-400 ml-2">{new Date(stay.date).toLocaleDateString('pt-BR')}</span>
                          </div>
                          <div className="flex gap-4">
                            <div className="text-center">
                              <div className="text-[9px] uppercase text-gray-400 font-bold">Solicitado</div>
                              <div className="font-medium text-gray-600 dark:text-gray-300">{formatCurrency(stay.totalValue)}</div>
                            </div>
                            <div className="text-center">
                              <div className="text-[9px] uppercase text-green-500 font-bold">Aprovado</div>
                              <div className="font-medium text-green-600 dark:text-green-400">{formatCurrency(stay.approvedValue || 0)}</div>
                            </div>
                            <div className="text-center">
                              <div className="text-[9px] uppercase text-red-500 font-bold">Pago (Mot.)</div>
                              <div className="font-medium text-red-600 dark:text-red-400">{formatCurrency(stay.driverPaidValue || 0)}</div>
                            </div>
                          </div>
                        </div>
                        {(stay.cteUrl || stay.paymentProofUrl) && (
                          <div className="flex gap-4 pt-1.5 border-t border-gray-100 dark:border-gray-700">
                            {stay.cteUrl && (
                              <a
                                href={getShipmentAttachmentUrl(stay.cteUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] flex items-center font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                              >
                                <FileTextIcon className="w-3 h-3 mr-1" /> CTe Complementar
                              </a>
                            )}
                            {stay.paymentProofUrl && (
                              <a
                                href={getShipmentAttachmentUrl(stay.paymentProofUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] flex items-center font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                              >
                                <FileTextIcon className="w-3 h-3 mr-1" /> Comprovante de Pagamento
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'vehicle' && (
            <div className="space-y-5">
              <div className="flex justify-between items-center">
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Motorista, Veículo &amp; Dados Bancários</h3>
                {!isEditingData ? (
                  <button
                    onClick={handleStartEditData}
                    className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline dark:text-blue-400"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar Dados</span>
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveData}
                      className="px-3 py-1 bg-green-600 text-white text-xs font-bold rounded-lg hover:bg-green-700 transition"
                    >
                      Salvar
                    </button>
                    <button
                      onClick={() => setIsEditingData(false)}
                      className="px-3 py-1 bg-gray-500 text-white text-xs font-bold rounded-lg hover:bg-gray-600 transition"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4 rounded-xl bg-gray-50/60 dark:bg-gray-900/30 border border-gray-200 dark:border-gray-700">
                {isEditingData ? (
                  <>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Motorista</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.driverName || ''}
                        onChange={e => setEditedData({ ...editedData, driverName: autoFormatInput('driverName', e.target.value) })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">CPF</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.driverCpf || ''}
                        onChange={e => setEditedData({ ...editedData, driverCpf: autoFormatInput('driverCpf', e.target.value) })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Contato</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.driverContact || ''}
                        onChange={e => setEditedData({ ...editedData, driverContact: autoFormatInput('phone', e.target.value) })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Tonelagem</label>
                      <TonnageInput
                        className="w-full mt-1 p-1.5 text-sm font-semibold border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.shipmentTonnage ?? ''}
                        onChange={val => setEditedData({ ...editedData, shipmentTonnage: val === '' ? 0 : val })}
                        placeholder="Ex: 50,00"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Placa Cavalo</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.horsePlate || ''}
                        onChange={e => setEditedData({ ...editedData, horsePlate: e.target.value.toUpperCase() })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Placa Carreta 1</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.trailer1Plate || ''}
                        onChange={e => setEditedData({ ...editedData, trailer1Plate: e.target.value.toUpperCase() })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Placa Carreta 2</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.trailer2Plate || ''}
                        onChange={e => setEditedData({ ...editedData, trailer2Plate: e.target.value.toUpperCase() })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Placa Carreta 3</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.trailer3Plate || ''}
                        onChange={e => setEditedData({ ...editedData, trailer3Plate: e.target.value.toUpperCase() })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Tag do Veículo</label>
                      <input
                        type="text"
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.vehicleTag || ''}
                        onChange={e => setEditedData({ ...editedData, vehicleTag: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Tipo de Veículo</label>
                      <select
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.vehicleSetType || ''}
                        onChange={e => setEditedData({ ...editedData, vehicleSetType: e.target.value as VehicleSetType })}
                      >
                        <option value="" disabled>Selecione...</option>
                        {Object.values(VehicleSetType).map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 dark:text-gray-400">Carroceria</label>
                      <select
                        className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        value={editedData.vehicleBodyType || ''}
                        onChange={e => setEditedData({ ...editedData, vehicleBodyType: e.target.value as VehicleBodyType })}
                      >
                        <option value="" disabled>Selecione...</option>
                        {Object.values(VehicleBodyType).map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <DetailItem label="Motorista" value={shipment.driverName} />
                    <DetailItem label="Documento (CPF)" value={shipment.driverCpf} />
                    <DetailItem label="Contato" value={shipment.driverContact} />
                    <DetailItem label="Tonelagem" value={formatTons(tonnage)} />
                    <DetailItem label="Placa do Cavalo" value={shipment.horsePlate} />
                    <DetailItem label="Placa Carreta 1" value={shipment.trailer1Plate} />
                    <DetailItem label="Placa Carreta 2" value={shipment.trailer2Plate || 'N/A'} />
                    <DetailItem label="Placa Carreta 3" value={shipment.trailer3Plate || 'N/A'} />
                    <DetailItem label="Tag do Veículo" value={shipment.vehicleTag || 'N/A'} />
                    <DetailItem label="Tipo de Veículo" value={shipment.vehicleSetType || mainVehicle?.setType || 'N/A'} />
                    <DetailItem label="Carroceria" value={shipment.vehicleBodyType || mainVehicle?.bodyType || 'N/A'} />
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <DetailItem label="Dados Bancários">
                  {isEditingData ? (
                    <div className="space-y-2 mt-1">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setEditedData({ ...editedData, paymentAccountType: 'padrao' })}
                          className={`py-1.5 px-2.5 rounded-lg border text-xs font-bold transition-all ${
                            (editedData.paymentAccountType || 'padrao') === 'padrao'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600'
                          }`}
                        >
                          🏦 Conta Padrão
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditedData({ ...editedData, paymentAccountType: 'fretebras' })}
                          className={`py-1.5 px-2.5 rounded-lg border text-xs font-bold transition-all ${
                            editedData.paymentAccountType === 'fretebras'
                              ? 'bg-orange-500 text-white border-orange-500'
                              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600'
                          }`}
                        >
                          ⚡ PIX Fretebras
                        </button>
                      </div>
                      <textarea
                        className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white min-h-[80px]"
                        value={editedData.bankDetails || ''}
                        onChange={e => setEditedData({ ...editedData, bankDetails: e.target.value })}
                        placeholder="Informe os dados bancários..."
                      />
                    </div>
                  ) : (
                    <div className="mt-1 p-3 bg-gray-50 dark:bg-gray-900/50 rounded-lg border dark:border-gray-700 space-y-2">
                      {shipment.paymentAccountType && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            shipment.paymentAccountType === 'fretebras'
                              ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30'
                              : 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                          }`}
                        >
                          {shipment.paymentAccountType === 'fretebras' ? '⚡ Conta Fretebras (PIX Fretebras)' : '🏦 Conta Bancária Padrão'}
                        </span>
                      )}
                      <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">
                        {shipment.bankDetails || <span className="text-gray-400 italic">Não informados</span>}
                      </p>
                    </div>
                  )}
                </DetailItem>

                <DetailItem label="Referências do Motorista">
                  {isEditingData ? (
                    <textarea
                      className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white min-h-[80px]"
                      value={editedData.driverReferences || ''}
                      onChange={e => setEditedData({ ...editedData, driverReferences: e.target.value })}
                      placeholder="Informe as referências..."
                    />
                  ) : (
                    <div className="mt-1 p-3 bg-gray-50 dark:bg-gray-900/50 rounded-lg border dark:border-gray-700">
                      <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">
                        {shipment.driverReferences || <span className="text-gray-400 italic">Não informadas</span>}
                      </p>
                    </div>
                  )}
                </DetailItem>

                <DetailItem label="Contato do Proprietário">
                  {isEditingData ? (
                    <input
                      type="text"
                      className="w-full mt-1 p-1.5 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                      value={editedData.ownerContact || ''}
                      onChange={e => setEditedData({ ...editedData, ownerContact: autoFormatInput('phone', e.target.value) })}
                      placeholder="Telefone do proprietário..."
                    />
                  ) : (
                    <div className="mt-1 p-3 bg-blue-50/50 dark:bg-blue-900/10 rounded-lg border border-blue-100 dark:border-blue-800/30">
                      {shipment.ownerContact ? (
                        <a
                          href={`https://wa.me/${shipment.ownerContact.replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-semibold text-primary dark:text-blue-400 hover:underline"
                        >
                          {shipment.ownerContact}
                        </a>
                      ) : (
                        <p className="text-sm text-gray-400 italic font-normal">Não informado</p>
                      )}
                    </div>
                  )}
                </DetailItem>

                <DetailItem label="Titular da ANTT (CPF/CNPJ)">
                  {isEditingData ? (
                    <input
                      type="text"
                      className="w-full mt-1 p-1.5 text-sm font-mono border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                      value={editedData.anttOwnerIdentifier || ''}
                      onChange={e => setEditedData({ ...editedData, anttOwnerIdentifier: autoFormatInput('cpfCnpj', e.target.value) })}
                      placeholder="CPF ou CNPJ do titular..."
                    />
                  ) : (
                    <div className="mt-1 p-3 bg-gray-50 dark:bg-gray-900/50 rounded-lg border dark:border-gray-700">
                      <p className="text-sm font-mono text-gray-800 dark:text-gray-200">
                        {shipment.anttOwnerIdentifier || <span className="text-gray-400 italic font-sans">Não preenchido no cadastro</span>}
                      </p>
                    </div>
                  )}
                </DetailItem>
              </div>
            </div>
          )}

          {activeTab === 'documents' && (
            <div className="space-y-6">
              {shipment.documents && Object.keys(shipment.documents).length > 0 ? (
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Arquivos do Embarque</h3>
                  {Object.entries(shipment.documents).map(([category, urls]) => (
                    <div key={category}>
                      <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase mb-1.5">{category}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {urls.map((url, idx) => {
                          const targetUrl = getShipmentAttachmentUrl(url);
                          const urlParts = url.split('/');
                          const rawFileName = decodeURIComponent(urlParts[urlParts.length - 1]);
                          const fileName = rawFileName.includes('_') ? rawFileName.split('_').slice(2).join('_') : `Anexo ${idx + 1}`;

                          return (
                            <div key={idx} className="flex items-center gap-1.5 group">
                              <a
                                href={targetUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 flex items-center p-2.5 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800/50 rounded-lg text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
                                title="Clique para visualizar o arquivo em nova janela"
                              >
                                <FileTextIcon size={14} className="mr-2 flex-shrink-0" />
                                <span className="truncate">{fileName}</span>
                              </a>
                              {onDeleteAttachment &&
                                (currentUser?.profile === UserProfile.Admin ||
                                  currentUser?.profile === UserProfile.Diretor ||
                                  currentUser?.profile === UserProfile.Supervisor) && (
                                  <button
                                    onClick={() => {
                                      if (confirm(`Tem certeza que deseja excluir o anexo "${fileName}"?`)) {
                                        onDeleteAttachment(shipment.id, url);
                                      }
                                    }}
                                    className="p-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                                    title="Excluir Anexo"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-sm text-gray-400 dark:text-gray-500 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
                  Nenhum documento anexado a este embarque.
                </div>
              )}

              {onAddAttachments && (
                <div className="pt-4 border-t dark:border-gray-700">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Anexar Novos Documentos</h3>
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                    <label className="cursor-pointer bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 py-2 px-4 rounded-lg inline-flex items-center transition-colors border border-gray-200 dark:border-gray-600 shadow-xs">
                      <Upload className="w-4 h-4 mr-2" />
                      <span className="text-sm font-medium">Selecionar Arquivos</span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files) {
                            setFilesToAttach(Array.from(e.target.files));
                          }
                        }}
                      />
                    </label>
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                      {filesToAttach.length > 0 ? `${filesToAttach.length} selecionado(s)` : 'Nenhum arquivo'}
                    </span>

                    {filesToAttach.length > 0 && (
                      <button
                        type="button"
                        onClick={handleConfirmAttachments}
                        disabled={isUploading}
                        className={`py-2 px-4 rounded-lg text-sm font-bold transition-all shadow-xs flex items-center ${
                          isUploading
                            ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                            : 'bg-green-600 text-white hover:bg-green-700'
                        }`}
                      >
                        {isUploading ? 'Enviando...' : 'Confirmar e Enviar'}
                      </button>
                    )}
                  </div>
                  {filesToAttach.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {filesToAttach.map((f, i) => (
                        <div key={i} className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                          <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full" />
                          {f.name}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 border-t border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40 text-xs text-gray-500 dark:text-gray-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Criado: {formatDate(shipment.createdAt)}
            </span>
            {shipment.scheduledDate && (
              <span>
                Programado: {formatDate(`${shipment.scheduledDate}T${shipment.scheduledTime || '00:00'}`)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="py-1.5 px-5 bg-gray-200 text-gray-800 font-semibold rounded-lg hover:bg-gray-300 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600 transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

export default ShipmentDetailsModal;
