
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Shipment, Cargo, User, Vehicle, Client, Product } from '../types';
import { ShipmentStatus, UserProfile, FreightPricingType } from '../types';
import { PaperclipIcon } from './icons/PaperclipIcon';
import { DollarSignIcon } from './icons/DollarSignIcon';
import { XIcon } from './icons/XIcon';
import { HistoryIcon } from './icons/HistoryIcon';
import { WhatsAppIcon } from './icons/WhatsAppIcon';
import { ExternalLinkIcon } from './icons/ExternalLinkIcon';
import { InfoIcon } from './icons/InfoIcon';
import { TransferIcon } from './icons/TransferIcon';
import { MoreVerticalIcon } from './icons/MoreVerticalIcon';
import { Search, Filter, X, Trash2, RotateCcw, Clock, Package, AlertCircle, Smartphone, MapPin, ChevronLeft, ChevronRight, ArrowUpDown, CheckCircle2 } from 'lucide-react';
import { StayRecord } from '../utils/toolStorage';
import type { Ticket, Driver } from '../types';
import { TicketStatus } from '../types';
import { useDriverLocations } from '../hooks/useDriverLocations';

import MultiSelectDropdown from './MultiSelectDropdown';
import ShipmentDetailsModal from './ShipmentDetailsModal';
import { getShipmentRequesterUser } from '../utils/shipperUtils';
import { hasDriverEffectiveShipment, hasVehicleEffectiveShipment } from '../utils';
import { isShipmentFixedFreight, getShipmentCompanyTotal } from '../utils/freightPricing';

interface ShipmentTableProps {
  shipments: Shipment[];
  allShipments?: Shipment[];
  drivers: Driver[];
  cargos: Cargo[];
  users: User[];
  vehicles: Vehicle[];
  clients: Client[];
  products: Product[];
  stays?: StayRecord[];
  onAttach?: (shipment: Shipment) => void;
  onEditPrice?: (shipment: Shipment) => void;
  onCancel?: (shipment: Shipment) => void;
  onTransfer?: (shipment: Shipment) => void;
  onShowHistory?: (shipment: Shipment) => void;
  onOpenCadastroAntt?: (shipment: Shipment) => void;
  onShowCargoDetails?: (cargo: Cargo) => void;
  onMarkArrival?: (shipmentId: string) => void;
  onDelete?: (shipmentId: string) => void;
  onRevertStatus?: (shipmentId: string) => void;
  canUserAdvanceStatus?: (shipment: Shipment) => { allowed: boolean; reason: string };
  onUpdatePrice?: (shipmentId: string, data: { newTotal: number, newRate?: number, newCompanyRate?: number, freightPricingType?: FreightPricingType, fixedCompanyFreight?: number }) => void;
  onUpdateShipmentData?: (shipmentId: string, data: Partial<Shipment>) => void;
  onAddAttachments?: (shipmentId: string, files: File[]) => Promise<void>;
  onOpenEditScheduledDateTime?: (shipment: Shipment) => void;
  currentUser: User;

  activeStatus: ShipmentStatus | 'all';
  companyLogo?: string | null;
  onDeleteAttachment?: (shipmentId: string, url: string) => Promise<void>;
  onSwapCargo?: (shipment: Shipment) => void;
  onApproveShipment?: (shipmentId: string) => void;
  tickets?: Ticket[];
  hideFilters?: boolean;
  externalSortKey?: string;
  externalSortDir?: 'asc' | 'desc';
}

const ShipmentTable: React.FC<ShipmentTableProps> = ({ shipments, allShipments, drivers, cargos, users, vehicles, onAttach, onEditPrice, onCancel, onTransfer, onShowHistory, onShowCargoDetails, canUserAdvanceStatus, onMarkArrival, onDelete, onRevertStatus, onOpenCadastroAntt, onUpdatePrice, onUpdateShipmentData, onAddAttachments, onOpenEditScheduledDateTime, currentUser, activeStatus, clients, products, stays = [], companyLogo, onDeleteAttachment, onSwapCargo, onApproveShipment, tickets = [], hideFilters = false, externalSortKey, externalSortDir }) => {
  const allShipmentsList = allShipments || shipments;


  const [openActionMenu, setOpenActionMenu] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number, left: number, isUp: boolean, maxHeight?: number } | null>(null);
  const [detailsModalShipment, setDetailsModalShipment] = useState<Shipment | null>(null);
  const [activeDriverMap, setActiveDriverMap] = useState<{
    driverName: string;
    lat: number;
    lng: number;
    isRealTime?: boolean;
    timestamp?: string;
  } | null>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const realDriverLocations = useDriverLocations();
  const driverLocations = useMemo(() => {
    return new Map(realDriverLocations);
  }, [realDriverLocations]);

  const [showFilters, setShowFilters] = useState(false);
  const [filterIdSearch, setFilterIdSearch] = useState('');
  const [filterPlate, setFilterPlate] = useState<string[]>([]);
  const [filterName, setFilterName] = useState<string[]>([]);
  const [filterOrigin, setFilterOrigin] = useState<string[]>([]);
  const [filterDest, setFilterDest] = useState<string[]>([]);
  const [filterClient, setFilterClient] = useState<string[]>([]);
  
  // Sync modal shipment with latest data from props
  useEffect(() => {
    if (detailsModalShipment) {
      const updated = shipments.find(s => s.id === detailsModalShipment.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(detailsModalShipment)) {
        setDetailsModalShipment(updated);
      }
    }
  }, [shipments, detailsModalShipment]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (actionMenuRef.current && !actionMenuRef.current.contains(event.target as Node)) {
        setOpenActionMenu(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleActionMenu = (shipmentId: string, event: React.MouseEvent<HTMLButtonElement>) => {
    if (openActionMenu === shipmentId) {
      setOpenActionMenu(null);
      setMenuPosition(null);
    } else {
      const rect = event.currentTarget.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      // Real menu height with all action items is ~310px. If spaceBelow < 310 and spaceAbove > spaceBelow, open upwards.
      const isUp = spaceBelow < 310 && spaceAbove > spaceBelow;
      const maxH = isUp ? Math.max(150, spaceAbove - 16) : Math.max(150, spaceBelow - 16);
      
      setMenuPosition({
        top: isUp ? rect.top : rect.bottom,
        left: rect.right,
        isUp: isUp,
        maxHeight: Math.min(340, maxH),
      });
      setOpenActionMenu(shipmentId);
    }
  };

  const getCargoInfo = (cargoId: string): Cargo | null => {
    return cargos.find(c => c.id === cargoId) || null;
  };

  const getEmbarcadorName = (embarcadorId: string): string => {
    return users.find(u => u.id === embarcadorId)?.name || 'N/A';
  };

  const getEmbarcadorWhatsAppLink = (embarcadorId: string): string | null => {
    const user = users.find(u => u.id === embarcadorId);
    if (!user || !user.phone) return null;
    return formatWhatsAppLink(user.phone);
  };

  const getClientName = (clientId: string) => clients.find(c => c.id === clientId)?.nomeFantasia || 'N/A';

  // Filter options
  const plateOptions = useMemo(() => Array.from(new Set(shipments.map(s => s.horsePlate))).filter(Boolean).sort(), [shipments]);
  const nameOptions = useMemo(() => Array.from(new Set(shipments.map(s => s.driverName))).filter(Boolean).sort(), [shipments]);
  const originOptions = useMemo(() => Array.from(new Set(shipments.map(s => getCargoInfo(s.cargoId)?.origin || ''))).filter(Boolean).sort(), [shipments, cargos]);
  const destOptions = useMemo(() => Array.from(new Set(shipments.map(s => getCargoInfo(s.cargoId)?.destination || ''))).filter(Boolean).sort(), [shipments, cargos]);
  const clientOptions = useMemo(() => Array.from(new Set(shipments.map(s => getClientName(getCargoInfo(s.cargoId)?.clientId || '')))).filter(Boolean).sort(), [shipments, cargos, clients]);

  const filteredShipments = useMemo(() => {
    const normalizedId = filterIdSearch.trim().toLowerCase().replace(/^#/, '');
    return shipments.filter(shipment => {
        const cargo = getCargoInfo(shipment.cargoId);
        if (normalizedId) {
          const matchShipmentId = shipment.id.toLowerCase().includes(normalizedId);
          const matchCargoSeq = cargo?.sequenceId ? String(cargo.sequenceId).toLowerCase().includes(normalizedId) : false;
          if (!matchShipmentId && !matchCargoSeq) return false;
        }
        if (filterPlate.length > 0 && !filterPlate.includes(shipment.horsePlate)) return false;
        if (filterName.length > 0 && !filterName.includes(shipment.driverName)) return false;
        if (filterOrigin.length > 0 && !filterOrigin.includes(cargo?.origin || '')) return false;
        if (filterDest.length > 0 && !filterDest.includes(cargo?.destination || '')) return false;
        if (filterClient.length > 0 && !filterClient.includes(getClientName(cargo?.clientId || ''))) return false;
        return true;
    });
  }, [shipments, filterIdSearch, filterPlate, filterName, filterOrigin, filterDest, filterClient, cargos, clients]);

  const activeFiltersCount = (filterIdSearch.trim() ? 1 : 0) + (filterPlate.length > 0 ? 1 : 0) + (filterName.length > 0 ? 1 : 0) + (filterOrigin.length > 0 ? 1 : 0) + (filterDest.length > 0 ? 1 : 0) + (filterClient.length > 0 ? 1 : 0);

  const [sortKey, setSortKey] = useState<string>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [filteredShipments]);

  const totalPages = Math.ceil(filteredShipments.length / itemsPerPage) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const effectiveSortKey = externalSortKey !== undefined ? externalSortKey : sortKey;
  const effectiveSortDir = externalSortDir !== undefined ? externalSortDir : sortDir;

  const sortedShipments = useMemo(() => {
    if (effectiveSortKey === 'default') return filteredShipments;
    return [...filteredShipments].sort((a, b) => {
      let valA = '';
      let valB = '';
      const cargoA = getCargoInfo(a.cargoId);
      const cargoB = getCargoInfo(b.cargoId);
      if (effectiveSortKey === 'driver') { valA = a.driverName || ''; valB = b.driverName || ''; }
      else if (effectiveSortKey === 'plate') { valA = a.horsePlate || ''; valB = b.horsePlate || ''; }
      else if (effectiveSortKey === 'origin') { valA = cargoA?.origin || ''; valB = cargoB?.origin || ''; }
      else if (effectiveSortKey === 'destination') { valA = cargoA?.destination || ''; valB = cargoB?.destination || ''; }
      else if (effectiveSortKey === 'client') { valA = getClientName(cargoA?.clientId || ''); valB = getClientName(cargoB?.clientId || ''); }
      else if (effectiveSortKey === 'scheduledDate') { valA = a.scheduledDate || ''; valB = b.scheduledDate || ''; }
      else if (effectiveSortKey === 'status') { valA = a.status || ''; valB = b.status || ''; }
      const cmp = valA.localeCompare(valB, 'pt-BR', { numeric: true });
      return effectiveSortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredShipments, effectiveSortKey, effectiveSortDir]);

  const paginatedShipments = sortedShipments.slice((safeCurrentPage - 1) * itemsPerPage, safeCurrentPage * itemsPerPage);

  const clearFilters = () => {
    setFilterIdSearch('');
    setFilterPlate([]);
    setFilterName([]);
    setFilterOrigin([]);
    setFilterDest([]);
    setFilterClient([]);
    setSortKey('default');
    setSortDir('desc');
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };
  
  const formatDate = (timestamp: string | undefined) => {
    if (!timestamp) return 'N/A';
    return new Date(timestamp).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatWhatsAppLink = (phone: string) => {
    if (!phone) return null;
    const cleanedPhone = phone.replace(/\D/g, '');
    if (cleanedPhone.length >= 10) { 
        return `https://wa.me/55${cleanedPhone}`;
    }
    return null;
  };
  
  const isClient = currentUser.profile === UserProfile.Cliente;
  const showActionsColumnForClient = isClient && activeStatus === ShipmentStatus.Finalizado;

  const ActionMenuItem: React.FC<{
    icon: React.ElementType;
    text: string;
    onClick: () => void;
    disabled?: boolean;
    isDestructive?: boolean;
    title?: string;
  }> = ({ icon: Icon, text, onClick, disabled, isDestructive, title }) => (
    <button
      onClick={(e) => {
        e.preventDefault();
        if (!disabled) {
          onClick();
          setOpenActionMenu(null);
        }
      }}
      disabled={disabled}
      title={title}
      className={`w-full text-left flex items-center gap-2 px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors ${
        disabled 
          ? 'text-gray-400 dark:text-gray-500 cursor-not-allowed' 
          : isDestructive 
            ? 'text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/50' 
            : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
      }`}
      role="menuitem"
    >
      <Icon className="w-3.5 h-3.5 flex-shrink-0" />
      <span>{text}</span>
    </button>
  );

  const getShipmentMarginInfo = (shipment: Shipment, cargo: Cargo | null | undefined, demurrageProfit = 0) => {
    const isFixed = isShipmentFixedFreight(shipment, cargo);
    const companyTotal = getShipmentCompanyTotal(shipment, cargo);
    const isVlrTonIcms = cargo?.freightPricingType === FreightPricingType.VlrTonIcms && !isFixed;
    const icmsPct = (!isVlrTonIcms && cargo?.hasIcms) ? (Number(cargo.icmsPercentage) || 0) / 100 : 0;
    const netCompanyTotal = companyTotal * (1 - icmsPct);
    const driverTotal = Number(shipment.driverFreightValue) || 0;
    const commissionTotal = (cargo?.salespersonCommissionPerTon || 0) * (Number(shipment.shipmentTonnage) || 0);
    const totalProfit = netCompanyTotal - driverTotal - commissionTotal + demurrageProfit;
    const marginPercent = netCompanyTotal > 0 ? (totalProfit / netCompanyTotal) * 100 : 0;

    let colorClass = 'text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-800';
    if (marginPercent < 5) colorClass = 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30';
    else if (marginPercent < 6) colorClass = 'text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/30';
    else if (marginPercent < 7) colorClass = 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30';
    else colorClass = 'text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/30';

    return { marginPercent, colorClass };
  };

  return (
    <div className="space-y-4">
      {!hideFilters && currentUser.profile !== UserProfile.Motorista && (
      <div className="relative z-30 flex flex-col bg-white/95 dark:bg-slate-800/85 backdrop-blur-sm rounded-xl shadow-xs border border-slate-200/80 dark:border-slate-700/60">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {/* Search by ID */}
            <div className="relative w-full sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterIdSearch}
                onChange={(e) => setFilterIdSearch(e.target.value)}
                placeholder="Buscar por ID ou #carga..."
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all"
              />
              {filterIdSearch && (
                <button
                  type="button"
                  onClick={() => setFilterIdSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Limpar ID"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Compact Sort inline */}
            <div className="flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              <select
                value={sortKey}
                onChange={e => setSortKey(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 outline-none"
                title="Ordenar por"
              >
                <option value="default">Ordenar: Padrão</option>
                <option value="driver">Motorista</option>
                <option value="plate">Placa</option>
                <option value="origin">Cidade de Origem</option>
                <option value="destination">Cidade de Destino</option>
                <option value="client">Cliente</option>
                <option value="scheduledDate">Data Agendada</option>
                <option value="status">Status</option>
              </select>
              {sortKey !== 'default' && (
                <select
                  value={sortDir}
                  onChange={e => setSortDir(e.target.value as 'asc' | 'desc')}
                  className="px-2 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 outline-none"
                >
                  <option value="asc">A → Z</option>
                  <option value="desc">Z → A</option>
                </select>
              )}
            </div>

            {/* Advanced Filters Toggle */}
            <button 
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                showFilters || (activeFiltersCount - (filterIdSearch.trim() ? 1 : 0)) > 0
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/40'
                  : 'bg-slate-50 text-slate-600 dark:bg-slate-900/70 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filtros Avançados {(activeFiltersCount - (filterIdSearch.trim() ? 1 : 0)) > 0 && `(${activeFiltersCount - (filterIdSearch.trim() ? 1 : 0)})`}</span>
            </button>

            {(activeFiltersCount > 0 || sortKey !== 'default') && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300 transition-colors"
                title="Limpar todos os filtros"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpar</span>
              </button>
            )}
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/60">
            {filteredShipments.length !== shipments.length ? `${filteredShipments.length} de ` : ''}{shipments.length} embarques
          </div>
        </div>

        {showFilters && (
            <div className="p-3 border-t border-slate-100 dark:border-slate-700/70 bg-slate-50/50 dark:bg-slate-900/30">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <MultiSelectDropdown label="Placa" options={plateOptions} selectedValues={filterPlate} onChange={setFilterPlate} placeholder="Todas as Placas..." />
                    <MultiSelectDropdown label="Motorista" options={nameOptions} selectedValues={filterName} onChange={setFilterName} placeholder="Todos os Motoristas..." />
                    <MultiSelectDropdown label="Cidade de Origem" options={originOptions} selectedValues={filterOrigin} onChange={setFilterOrigin} placeholder="Todas as Origens..." />
                    <MultiSelectDropdown label="Cidade de Destino" options={destOptions} selectedValues={filterDest} onChange={setFilterDest} placeholder="Todos os Destinos..." />
                    <MultiSelectDropdown label="Cliente" options={clientOptions} selectedValues={filterClient} onChange={setFilterClient} placeholder="Todos os Clientes..." />
                </div>
            </div>
        )}
      </div>
      )}


      <div className="bg-white dark:bg-gray-800 shadow-md rounded-lg overflow-hidden border border-gray-100 dark:border-gray-700">
        {/* Mobile View - Cards */}
        <div className="grid grid-cols-1 divide-y divide-gray-100 dark:divide-gray-700 lg:hidden">
          {paginatedShipments.map((shipment) => {
            const cargo = getCargoInfo(shipment.cargoId);
            const vehicle = vehicles.find(v => v.plate === shipment.horsePlate);
            const whatsappLink = shipment.driverContact ? formatWhatsAppLink(shipment.driverContact) : null;
            const advanceStatusCheck = canUserAdvanceStatus ? canUserAdvanceStatus(shipment) : { allowed: true, reason: '' };
            const canAdvance = advanceStatusCheck.allowed;
            const disabledReason = advanceStatusCheck.reason;
            const isActionable = shipment.status !== ShipmentStatus.Finalizado && shipment.status !== ShipmentStatus.Cancelado;
            const isInitialPhase = shipment.status === ShipmentStatus.Pendente || shipment.status === ShipmentStatus.AguardandoSeguradora || shipment.status === ShipmentStatus.PreCadastro;
            const isFirstDriver = isInitialPhase && !hasDriverEffectiveShipment(shipment.driverName, shipment.driverCpf, shipment.id, allShipmentsList);
            const isFirstPlate = isInitialPhase && !hasVehicleEffectiveShipment(shipment.horsePlate, shipment.id, allShipmentsList);

            return (
              <div key={shipment.id} className="p-3 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-1">
                      {isClient ? (
                        <span className="font-mono text-sm text-primary dark:text-blue-400 font-bold">
                          {shipment.id}
                        </span>
                      ) : (
                        <button 
                          onClick={() => setDetailsModalShipment(shipment)} 
                          className="font-mono text-sm text-primary dark:text-blue-400 font-bold hover:underline text-left block"
                        >
                          {shipment.id}
                        </button>
                      )}
                      {tickets.some(t => t.shipmentId === shipment.id && t.status !== TicketStatus.Fechado && t.status !== TicketStatus.Resolvido) && (
                        <span className="text-red-500 inline-flex items-center" title="Chamado(s) Aberto(s)">
                          <AlertCircle className="w-4 h-4" />
                        </span>
                      )}
                    </div>
                    {cargo && (
                      <div className="text-xs text-gray-500 mt-0.5">
                        Carga: <button onClick={() => onShowCargoDetails?.(cargo)} className="font-semibold text-primary/80">#{cargo.sequenceId}</button>
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    {shipment.status === ShipmentStatus.Pendente ? (
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300 dark:border-amber-700 flex items-center gap-1 shadow-xs">
                          <AlertCircle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          Pendente
                        </span>
                        {onApproveShipment && [UserProfile.Admin, UserProfile.Diretor, UserProfile.Supervisor, UserProfile.Coordenador].includes(currentUser.profile) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Deseja APROVAR o embarque ${shipment.id}? Ele será liberado para consulta da Seguradora.`)) {
                                onApproveShipment(shipment.id);
                              }
                            }}
                            className="px-2 py-0.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded shadow-xs"
                          >
                            Aprovar
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs font-bold px-2 py-1 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                        {shipment.status}
                      </span>
                    )}
                    {shipment.status === ShipmentStatus.Cancelado && shipment.cancellationReason && (
                        <div className="text-[10px] text-red-500 font-semibold mt-1 max-w-[120px] break-words">
                          Motivo: {shipment.cancellationReason}
                        </div>
                    )}
                    {[ShipmentStatus.AguardandoNota, ShipmentStatus.AguardandoAdiantamento, ShipmentStatus.AguardandoAgendamento, ShipmentStatus.AguardandoDescarga, ShipmentStatus.AguardandoPagamentoSaldo, ShipmentStatus.Finalizado].includes(shipment.status) && (
                        <div className="text-[10px] text-blue-600 dark:text-blue-400 font-bold mt-1">
                          {shipment.shipmentTonnage.toLocaleString('pt-BR')} ton
                        </div>
                    )}
                    <div className="text-[10px] text-gray-400 mt-1">
                      {new Date(shipment.scheduledDate + 'T00:00:00').toLocaleDateString('pt-BR')}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-[10px] text-gray-400 uppercase font-bold">Motorista</div>
                    <div className="flex items-center gap-1.5">
                      <div 
                        className={`font-medium ${isFirstDriver ? 'text-red-600 dark:text-red-400 font-bold' : 'dark:text-gray-200'}`}
                        title={isFirstDriver ? 'Primeiro embarque solicitado deste motorista (sem histórico de viagens)' : undefined}
                      >
                        {shipment.driverName}
                      </div>
                      {(() => {
                          const cleanDriverCpf = (shipment.driverCpf || '').replace(/\D/g, '');
                          const driver = drivers?.find(d => (d.cpf && d.cpf.replace(/\D/g, '') === cleanDriverCpf) || (d.name && d.name.toLowerCase().trim() === (shipment.driverName || '').toLowerCase().trim()));
                          const locationInfo = (cleanDriverCpf ? driverLocations.get(cleanDriverCpf) : null) || 
                            (shipment.driverName ? driverLocations.get(shipment.driverName.toLowerCase().trim()) : null) ||
                            (driver ? driverLocations.get(driver.id) : null) ||
                            Array.from(driverLocations.values()).find(loc => (loc.driverName && loc.driverName.toLowerCase().trim() === (shipment.driverName || '').toLowerCase().trim())) as any;

                          if (locationInfo && locationInfo.lat !== 0 && locationInfo.lng !== 0) {
                            return (
                              <button
                                type="button"
                                onClick={() => setActiveDriverMap({
                                  driverName: shipment.driverName,
                                  lat: locationInfo.lat,
                                  lng: locationInfo.lng,
                                  isRealTime: true,
                                  timestamp: locationInfo.timestamp
                                })}
                                title="Motorista conectado. Ver localização em tempo real."
                                className="text-emerald-500 hover:text-emerald-600 transition-colors focus:outline-none cursor-pointer"
                              >
                                <Smartphone className="w-4 h-4 animate-pulse text-emerald-500" />
                              </button>
                            );
                          }

                          if (driver?.last_lat && driver?.last_lng) {
                            return (
                              <button
                                type="button"
                                onClick={() => setActiveDriverMap({
                                  driverName: shipment.driverName,
                                  lat: driver.last_lat!,
                                  lng: driver.last_lng!,
                                  isRealTime: false,
                                  timestamp: driver.last_location_time
                                })}
                                title="Ver última localização registrada do motorista"
                                className="text-blue-500 hover:text-blue-600 transition-colors focus:outline-none cursor-pointer"
                              >
                                <Smartphone className="w-4 h-4 text-blue-500" />
                              </button>
                            );
                          }

                          if (driver?.has_app) {
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  if (driver?.last_lat && driver?.last_lng) {
                                    setActiveDriverMap({
                                      driverName: shipment.driverName,
                                      lat: driver.last_lat,
                                      lng: driver.last_lng,
                                      isRealTime: false,
                                      timestamp: driver.last_location_time
                                    });
                                  } else {
                                    alert('O motorista possui o aplicativo instalado. A localização estará disponível assim que o GPS transmitir.');
                                  }
                                }}
                                title={driver?.last_lat && driver?.last_lng ? "Ver última localização registrada do motorista (App offline)" : "Motorista possui o aplicativo (Aguardando sinal GPS)"}
                                className={driver?.last_lat && driver?.last_lng ? "text-blue-500 hover:text-blue-600 transition-colors focus:outline-none cursor-pointer" : "text-gray-400 hover:text-blue-500 transition-colors focus:outline-none cursor-pointer"}
                              >
                                <Smartphone className={`w-4 h-4 ${driver?.last_lat && driver?.last_lng ? 'text-blue-500' : ''}`} />
                              </button>
                            );
                          }

                          return null;
                      })()}
                    </div>
                    <div 
                      className={`text-xs ${isFirstPlate ? 'text-red-600 dark:text-red-400 font-bold' : 'text-gray-500'}`}
                      title={isFirstPlate ? 'Primeiro embarque solicitado desta placa (sem histórico de viagens)' : undefined}
                    >
                      {shipment.horsePlate}
                    </div>
                    {(vehicle || shipment.vehicleSetType || shipment.vehicleBodyType) && (
                      <span className="mt-1 inline-block px-2 py-0.5 text-[10px] font-semibold rounded-full bg-gray-200 text-gray-700 dark:bg-gray-600 dark:text-gray-200">
                        {shipment.vehicleSetType || vehicle?.setType} / {shipment.vehicleBodyType || vehicle?.bodyType}
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="text-[10px] text-gray-400 uppercase font-bold">
                      {isShipmentFixedFreight(shipment, cargo) ? 'Frete Fechado' : 'Frete / Ton'}
                    </div>
                    <div className="font-bold dark:text-gray-200">
                      {isClient
                        ? (isShipmentFixedFreight(shipment, cargo)
                            ? formatCurrency(getShipmentCompanyTotal(shipment, cargo))
                            : formatCurrency(cargo?.companyFreightValuePerTon || 0))
                        : (isShipmentFixedFreight(shipment, cargo)
                            ? formatCurrency(shipment.driverFreightValue)
                            : formatCurrency(shipment.driverFreightValue / (shipment.shipmentTonnage || 1)))
                      }
                    </div>
                  </div>
                  {currentUser.profile !== UserProfile.Embarcador && currentUser.profile !== UserProfile.Cliente && currentUser.profile !== UserProfile.Motorista && (
                    <>
                      <div className="col-span-2 mt-1">
                        <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">Detalhamento Financeiro</div>
                        <div className="flex flex-wrap gap-x-4 gap-y-2 bg-gray-50 dark:bg-gray-700/50 p-2 rounded border dark:border-gray-600">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] text-gray-500 font-bold">MTR:</span>
                            <span className="text-xs font-bold dark:text-white">
                              {isShipmentFixedFreight(shipment, cargo) ? (
                                <>
                                  {formatCurrency(shipment.driverFreightValue)}{' '}
                                  <span className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold">(Fechado)</span>
                                </>
                              ) : (
                                formatCurrency(shipment.driverFreightValue / (shipment.shipmentTonnage || 1))
                              )}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] text-gray-500 font-bold">EMP:</span>
                            <span className="text-xs font-bold text-primary dark:text-blue-400">
                              {isShipmentFixedFreight(shipment, cargo) ? (
                                <>
                                  {formatCurrency(getShipmentCompanyTotal(shipment, cargo))}{' '}
                                  <span className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold">(Fechado)</span>
                                </>
                              ) : (
                                formatCurrency(shipment.companyFreightRateSnapshot || cargo?.companyFreightValuePerTon || 0)
                              )}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] text-gray-500 font-bold">MARGEM:</span>
                            {(() => {
                               const demurrageProfit = stays.filter(s => s.shipmentId === shipment.id).reduce((sum, s) => sum + ((s.approvedValue || 0) - (s.driverPaidValue || 0)), 0);
                               const { marginPercent, colorClass } = getShipmentMarginInfo(shipment, cargo, demurrageProfit);

                               return (
                                 <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${colorClass}`}>
                                   {marginPercent.toFixed(1).replace('.', ',')}%
                                 </span>
                               );
                            })()}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="bg-gray-50 dark:bg-gray-700/50 p-3 rounded-lg">
                  <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">Rota (Origem → Destino)</div>
                  {cargo ? (
                    <div className="text-xs dark:text-gray-300">
                      <span className="font-semibold">{cargo.origin}</span>
                      <span className="mx-2 text-gray-400">→</span>
                      <span className="font-semibold">{cargo.destination}</span>
                    </div>
                  ) : (
                    <span className="text-red-500 font-bold text-[10px]">CARGA REMOVIDA</span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-gray-50 dark:border-gray-700">
                  <div className="flex gap-2">
                    {whatsappLink && (
                      <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="p-1 hover:opacity-80 transition-opacity">
                        <WhatsAppIcon className="w-7 h-7" />
                      </a>
                    )}
                    {onShowHistory && (
                      <button onClick={() => onShowHistory(shipment)} className="p-2 rounded-full bg-gray-50 text-gray-600 dark:bg-gray-700 dark:text-gray-400">
                        <HistoryIcon className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                  
                  <div className="flex gap-2">
                    {(!isClient || showActionsColumnForClient) && (
                      currentUser.profile === UserProfile.Motorista && shipment.status !== ShipmentStatus.AguardandoCarregamento && shipment.status !== ShipmentStatus.AguardandoDescarga ? null : (
                        <button 
                          onClick={(e) => toggleActionMenu(shipment.id, e)}
                          className="flex items-center gap-2 px-3 py-1.5 bg-primary text-white text-xs rounded-md shadow-sm hover:bg-primary/90"
                        >
                          Ações <MoreVerticalIcon className="w-3 h-3" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop View - Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead className="bg-gray-50 dark:bg-gray-700">
              <tr>
                <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Embarque / Carga</th>
                <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Motorista / Solicitante</th>
                <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Origem / Destino</th>
                {currentUser.profile !== UserProfile.Embarcador && currentUser.profile !== UserProfile.Cliente && currentUser.profile !== UserProfile.Motorista && (
                  <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Margem</th>
                )}
                <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Frete</th>
                <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Status Atual</th>
                <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Data Programada</th>
                {(!isClient || showActionsColumnForClient) && (
                  <th scope="col" className="px-6 py-2 text-center text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">Ações</th>
                )}
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
              {paginatedShipments.map((shipment) => {
                const cargo = getCargoInfo(shipment.cargoId);
                const vehicle = vehicles.find(v => v.plate === shipment.horsePlate);
                const isActionable = shipment.status !== ShipmentStatus.Finalizado && shipment.status !== ShipmentStatus.Cancelado;
                const whatsappLink = shipment.driverContact ? formatWhatsAppLink(shipment.driverContact) : null;
                const advanceStatusCheck = canUserAdvanceStatus ? canUserAdvanceStatus(shipment) : { allowed: true, reason: '' };
                const canAdvance = advanceStatusCheck.allowed;
                const disabledReason = advanceStatusCheck.reason;
                const statusHistoryCount = shipment.statusHistory?.length || 0;
                const isInitialPhase = shipment.status === ShipmentStatus.Pendente || shipment.status === ShipmentStatus.AguardandoSeguradora || shipment.status === ShipmentStatus.PreCadastro;
                const isFirstDriver = isInitialPhase && !hasDriverEffectiveShipment(shipment.driverName, shipment.driverCpf, shipment.id, allShipmentsList);
                const isFirstPlate = isInitialPhase && !hasVehicleEffectiveShipment(shipment.horsePlate, shipment.id, allShipmentsList);

                let isLate = false;
                if (shipment.scheduledTime && !shipment.arrivalTime) {
                  const scheduledDateTime = new Date(`${shipment.scheduledDate}T${shipment.scheduledTime}`);
                  if (new Date() > scheduledDateTime) {
                      isLate = true;
                  }
                }

                return (
                  <tr key={shipment.id} className="hover:bg-gray-50 dark:hover:bg-gray-700">
                    <td className="px-6 py-[11px] whitespace-nowrap text-sm">
                      <div className="flex items-center gap-1">
                        {isClient ? (
                            <span className="font-medium text-gray-700 dark:text-gray-300 text-left block">
                                {shipment.id}
                            </span>
                        ) : (
                            <button 
                                onClick={() => setDetailsModalShipment(shipment)} 
                                className="font-medium text-primary dark:text-blue-400 hover:underline text-left block"
                            >
                                {shipment.id}
                            </button>
                        )}
                        {tickets.some(t => t.shipmentId === shipment.id && t.status !== TicketStatus.Fechado && t.status !== TicketStatus.Resolvido) && (
                          <span className="text-red-500 inline-flex items-center" title="Chamado(s) Aberto(s)">
                            <AlertCircle className="w-4 h-4" />
                          </span>
                        )}
                      </div>
                      {cargo && (
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          Carga: 
                          {onShowCargoDetails ? (
                            <button onClick={() => onShowCargoDetails(cargo)} className="ml-1 font-semibold text-primary dark:text-blue-400 hover:underline">
                              {cargo.sequenceId}
                            </button>
                          ) : (
                            <span className="ml-1 font-semibold">{cargo.sequenceId}</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-[11px] whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <div 
                          className={`text-sm ${isFirstDriver ? 'text-red-600 dark:text-red-400 font-bold' : 'text-gray-900 dark:text-white'}`}
                          title={isFirstDriver ? 'Primeiro embarque solicitado deste motorista (sem histórico de viagens)' : undefined}
                        >
                          {shipment.driverName}
                        </div>
                        {(() => {
                            const cleanDriverCpf = (shipment.driverCpf || '').replace(/\D/g, '');
                            const driver = drivers?.find(d => (d.cpf && d.cpf.replace(/\D/g, '') === cleanDriverCpf) || (d.name && d.name.toLowerCase().trim() === (shipment.driverName || '').toLowerCase().trim()));
                            const locationInfo = (cleanDriverCpf ? driverLocations.get(cleanDriverCpf) : null) || 
                              (shipment.driverName ? driverLocations.get(shipment.driverName.toLowerCase().trim()) : null) ||
                              (driver ? driverLocations.get(driver.id) : null) ||
                              Array.from(driverLocations.values()).find(loc => (loc.driverName && loc.driverName.toLowerCase().trim() === (shipment.driverName || '').toLowerCase().trim())) as any;

                            if (locationInfo && locationInfo.lat !== 0 && locationInfo.lng !== 0) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => setActiveDriverMap({
                                    driverName: shipment.driverName,
                                    lat: locationInfo.lat,
                                    lng: locationInfo.lng,
                                    isRealTime: true,
                                    timestamp: locationInfo.timestamp
                                  })}
                                  title="Motorista conectado. Ver localização em tempo real."
                                  className="text-emerald-500 hover:text-emerald-600 transition-colors focus:outline-none cursor-pointer"
                                >
                                  <Smartphone className="w-4 h-4 animate-pulse text-emerald-500" />
                                </button>
                              );
                            }

                            if (driver?.last_lat && driver?.last_lng) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => setActiveDriverMap({
                                    driverName: shipment.driverName,
                                    lat: driver.last_lat!,
                                    lng: driver.last_lng!,
                                    isRealTime: false,
                                    timestamp: driver.last_location_time
                                  })}
                                  title="Ver última localização registrada do motorista"
                                  className="text-blue-500 hover:text-blue-600 transition-colors focus:outline-none cursor-pointer"
                                >
                                  <Smartphone className="w-4 h-4 text-blue-500" />
                                </button>
                              );
                            }

                            if (driver?.has_app) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (driver?.last_lat && driver?.last_lng) {
                                      setActiveDriverMap({
                                        driverName: shipment.driverName,
                                        lat: driver.last_lat,
                                        lng: driver.last_lng,
                                        isRealTime: false,
                                        timestamp: driver.last_location_time
                                      });
                                    } else {
                                      alert('O motorista possui o aplicativo instalado. A localização estará disponível assim que o GPS transmitir.');
                                    }
                                  }}
                                  title={driver?.last_lat && driver?.last_lng ? "Ver última localização registrada do motorista (App offline)" : "Motorista possui o aplicativo (Aguardando sinal GPS)"}
                                  className={driver?.last_lat && driver?.last_lng ? "text-blue-500 hover:text-blue-600 transition-colors focus:outline-none cursor-pointer" : "text-gray-400 hover:text-blue-500 transition-colors focus:outline-none cursor-pointer"}
                                >
                                  <Smartphone className={`w-4 h-4 ${driver?.last_lat && driver?.last_lng ? 'text-blue-500' : ''}`} />
                                </button>
                              );
                            }

                            return null;
                        })()}
                      </div>
                      <div 
                        className={`text-sm ${isFirstPlate ? 'text-red-600 dark:text-red-400 font-bold' : 'text-gray-500 dark:text-gray-400'}`}
                        title={isFirstPlate ? 'Primeiro embarque solicitado desta placa (sem histórico de viagens)' : undefined}
                      >
                        {shipment.horsePlate}
                      </div>
                      {(() => {
                        const reqUser = getShipmentRequesterUser(shipment, users);
                        const cleanedPhone = reqUser.phone ? reqUser.phone.replace(/\D/g, '') : '';
                        const link = cleanedPhone.length >= 10 ? `https://wa.me/55${cleanedPhone}` : null;
                        return (
                          <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
                            Sol.: <span className="font-medium text-gray-700 dark:text-gray-300">{reqUser.name}</span>
                            {reqUser.profile && reqUser.profile !== UserProfile.Embarcador && (
                              <span className="text-[10px] px-1 py-0.2 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded border border-blue-200 dark:border-blue-800">
                                {reqUser.profile}
                              </span>
                            )}
                            {link && (
                              <a
                                href={link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center text-green-500 hover:text-green-600 dark:text-green-400 dark:hover:text-green-300 transition-colors"
                                title={`Conversar com ${reqUser.name} no WhatsApp`}
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        );
                      })()}
                      {(vehicle || shipment.vehicleSetType || shipment.vehicleBodyType) && (
                          <div className="mt-1">
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-gray-200 text-gray-700 dark:bg-gray-600 dark:text-gray-200">
                              {shipment.vehicleSetType || vehicle?.setType} / {shipment.vehicleBodyType || vehicle?.bodyType}
                          </span>
                          </div>
                      )}
                    </td>
                    <td className="px-6 py-[11px] whitespace-nowrap text-sm text-gray-900 dark:text-white group relative">
                      {cargo ? (
                        <>
                          <div>{cargo.origin}</div>
                          <div className="text-sm text-gray-500 dark:text-gray-400">{cargo.destination}</div>
                        </>
                      ) : (
                        <div className="flex flex-col">
                          <span className="text-red-500 dark:text-red-400 font-bold text-[10px] uppercase">Carga Removida</span>
                          <span className="text-gray-400 text-xs italic">Origem/Destino indisponíveis</span>
                        </div>
                      )}
                       {cargo && onShowCargoDetails && (
                          <button 
                              onClick={() => onShowCargoDetails(cargo)} 
                              className="absolute top-1/2 right-2 -translate-y-1/2 p-1 rounded-full text-gray-400 dark:text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-gray-200 dark:hover:bg-gray-600"
                              title="Ver detalhes da Carga"
                          >
                              <InfoIcon className="w-4 h-4" />
                          </button>
                      )}
                    </td>
                    {currentUser.profile !== UserProfile.Embarcador && currentUser.profile !== UserProfile.Cliente && currentUser.profile !== UserProfile.Motorista && (
                      <td className="px-6 py-[11px] whitespace-nowrap text-sm">
                        {(() => {
                          const { marginPercent, colorClass } = getShipmentMarginInfo(shipment, cargo);

                          return (
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${colorClass}`}>
                              {marginPercent.toFixed(1).replace('.', ',')}%
                            </span>
                          );
                        })()}
                      </td>
                    )}
                    <td className="px-6 py-[11px] whitespace-nowrap text-sm">
                      <div className="space-y-1">
                        {currentUser.profile !== UserProfile.Cliente && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-gray-400 font-bold uppercase">Mtr:</span>
                            <span className="font-bold text-gray-900 dark:text-white">
                              {isShipmentFixedFreight(shipment, cargo) ? (
                                <>
                                  {formatCurrency(shipment.driverFreightValue)}{' '}
                                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">(Fechado)</span>
                                </>
                              ) : (
                                formatCurrency(shipment.driverFreightValue / (shipment.shipmentTonnage || 1))
                              )}
                            </span>
                          </div>
                        )}
                        {currentUser.profile !== UserProfile.Embarcador && currentUser.profile !== UserProfile.Motorista && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-gray-400 font-bold uppercase">Emp:</span>
                            <span className="font-medium text-primary dark:text-blue-400">
                              {isShipmentFixedFreight(shipment, cargo) ? (
                                <>
                                  {formatCurrency(getShipmentCompanyTotal(shipment, cargo))}{' '}
                                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">(Fechado)</span>
                                </>
                              ) : (
                                formatCurrency(shipment.companyFreightRateSnapshot || cargo?.companyFreightValuePerTon || 0)
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-[11px] whitespace-nowrap">
                      {shipment.status === ShipmentStatus.Pendente ? (
                        <div>
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300 dark:border-amber-700 shadow-xs">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            Pendente de Aprovação
                          </span>
                          {onApproveShipment && [UserProfile.Admin, UserProfile.Diretor, UserProfile.Supervisor, UserProfile.Coordenador].includes(currentUser.profile) && (
                            <div className="mt-2 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`Deseja APROVAR o embarque ${shipment.id}? Ele será liberado para consulta da Seguradora.`)) {
                                    onApproveShipment(shipment.id);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md shadow-xs transition-colors"
                                title="Aprovar embarque e enviar para a Seguradora"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Aprovar
                              </button>
                              {onCancel && (
                                <button
                                  type="button"
                                  onClick={() => onCancel(shipment)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-900/30 dark:hover:bg-red-900/50 dark:text-red-400 rounded-md transition-colors"
                                  title="Recusar / Cancelar embarque"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Recusar
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-gray-900 dark:text-white">{shipment.status}</p>
                      )}
                      {shipment.status === ShipmentStatus.Cancelado && shipment.cancellationReason && (
                        <p className="text-[11px] text-red-600 dark:text-red-400 font-medium mt-1 max-w-[150px] whitespace-normal italic">
                          Motivo: {shipment.cancellationReason}
                        </p>
                      )}
                      {[ShipmentStatus.AguardandoNota, ShipmentStatus.AguardandoAdiantamento, ShipmentStatus.AguardandoAgendamento, ShipmentStatus.AguardandoDescarga, ShipmentStatus.AguardandoPagamentoSaldo, ShipmentStatus.Finalizado].includes(shipment.status) && (
                        <p className="text-xs text-blue-600 dark:text-blue-400 font-bold mt-1">
                          Efetivado: {shipment.shipmentTonnage.toLocaleString('pt-BR')} ton
                        </p>
                      )}
                      {shipment.scheduledTime && (
                          <p 
                            className={`text-xs mt-1 ${isLate && !shipment.arrivalTime ? 'text-yellow-500' : 'text-gray-500'} cursor-pointer hover:underline flex items-center gap-1`}
                            onClick={() => onOpenEditScheduledDateTime && onOpenEditScheduledDateTime(shipment)}
                            title="Clique para alterar data/hora"
                          >
                            <Clock className="w-3 h-3" />
                            Previsto: {shipment.scheduledTime}
                          </p>
                      )}

                      {shipment.arrivalTime ? (
                          <div className="text-xs text-green-600 dark:text-green-400 font-semibold mt-1">
                              Chegou: {new Date(shipment.arrivalTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                          </div>
                      ) : (
                          onMarkArrival && shipment.scheduledTime && (
                              <button onClick={() => onMarkArrival(shipment.id)} className="mt-2 text-xs px-2 py-1 bg-green-600 text-white rounded hover:bg-green-700">
                                  Marcar Chegada
                              </button>
                          )
                      )}
                    </td>
                    <td 
                      className="px-6 py-[11px] whitespace-nowrap text-sm text-gray-500 dark:text-gray-400 cursor-pointer hover:text-primary dark:hover:text-blue-400 transition-colors group/date"
                      onClick={() => onOpenEditScheduledDateTime && onOpenEditScheduledDateTime(shipment)}
                      title="Clique para alterar data/hora"
                    >
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 opacity-0 group-hover/date:opacity-100 transition-opacity" />
                        <span>{new Date(shipment.scheduledDate + 'T00:00:00').toLocaleDateString('pt-BR')}</span>
                      </div>
                    </td>

                    {(!isClient || showActionsColumnForClient) && (
                      <td className="px-6 py-[11px] whitespace-nowrap text-center text-sm font-medium">
                          {isClient ? (
                              <>
                                  {onAttach && (
                                      <button
                                      onClick={() => onAttach(shipment)}
                                      className="flex items-center gap-1.5 text-xs px-2 py-1 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 dark:bg-gray-600 dark:text-gray-200 dark:hover:bg-gray-500 transition-colors whitespace-nowrap"
                                      title="Gerenciar Anexos"
                                      >
                                      <PaperclipIcon className="w-4 h-4" />
                                      <span>Gestor de Anexos</span>
                                      </button>
                                  )}
                              </>
                          ) : (
                              <div className="flex items-center justify-center space-x-1">
                                  {currentUser.profile === UserProfile.Motorista ? (
                                      shipment.status !== ShipmentStatus.AguardandoCarregamento && shipment.status !== ShipmentStatus.AguardandoDescarga ? null : (
                                          <div className="relative">
                                              <button
                                                  onClick={(e) => toggleActionMenu(shipment.id, e)}
                                                  className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-500 dark:text-gray-400"
                                                  title="Mais ações"
                                              >
                                                  <MoreVerticalIcon className="h-5 w-5" />
                                              </button>
                                              {openActionMenu === shipment.id && menuPosition && createPortal(
                                                  <div 
                                                    ref={actionMenuRef}
                                                    style={{
                                                      position: 'fixed',
                                                      top: menuPosition.isUp ? 'auto' : `${menuPosition.top + 8}px`,
                                                      bottom: menuPosition.isUp ? `${window.innerHeight - menuPosition.top + 8}px` : 'auto',
                                                      left: `${menuPosition.left - 224}px`,
                                                      zIndex: 9999
                                                    }}
                                                    className="w-56 bg-white dark:bg-gray-800 rounded-md shadow-lg ring-1 ring-black ring-opacity-5 animate-in fade-in zoom-in duration-100"
                                                  >
                                                      <div className="py-1" role="menu" aria-orientation="vertical">
                                                          {shipment.status === ShipmentStatus.AguardandoCarregamento && (
                                                              <>
                                                                  <ActionMenuItem icon={MapPin} text="Informar Rota do Motorista" onClick={() => onAttach && onAttach(shipment)} />
                                                                  <ActionMenuItem icon={PaperclipIcon} text="Ticket de Carregamento" onClick={() => onAttach && onAttach(shipment)} />
                                                                  <ActionMenuItem icon={Package} text="Toneladas Carregadas" onClick={() => onAttach && onAttach(shipment)} />
                                                              </>
                                                          )}
                                                          {shipment.status === ShipmentStatus.AguardandoDescarga && (
                                                              <ActionMenuItem icon={PaperclipIcon} text="Comprovante de Descarga" onClick={() => onAttach && onAttach(shipment)} />
                                                          )}
                                                      </div>
                                                  </div>,
                                                  document.body
                                              )}
                                          </div>
                                      )
                                  ) : (
                                      <>
                                          {whatsappLink && (
                                              <a
                                                  href={whatsappLink}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="p-1 hover:opacity-80 transition-opacity"
                                                  title="Abrir WhatsApp"
                                              >
                                                  <WhatsAppIcon className="w-6 h-6" />
                                              </a>
                                          )}
          
                                          {shipment.status === ShipmentStatus.Cancelado && ![UserProfile.Admin, UserProfile.Diretor, UserProfile.Fiscal, UserProfile.Supervisor].includes(currentUser.profile) ? (
                                              <span className="text-xs text-gray-400 dark:text-gray-500 italic px-2">Cancelado</span>
                                          ) : (
                                              <div className="relative">
                                                  <button
                                                      onClick={(e) => toggleActionMenu(shipment.id, e)}
                                                      className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-500 dark:text-gray-400"
                                                      title="Mais ações"
                                                  >
                                                      <MoreVerticalIcon className="h-5 w-5" />
                                                  </button>
                                                  
                                                  {openActionMenu === shipment.id && menuPosition && createPortal(
                                                      <div 
                                                        ref={actionMenuRef}
                                                        style={{
                                                          position: 'fixed',
                                                          top: menuPosition.isUp ? 'auto' : `${menuPosition.top + 4}px`,
                                                          bottom: menuPosition.isUp ? `${window.innerHeight - menuPosition.top + 4}px` : 'auto',
                                                          left: `${Math.max(8, Math.min(window.innerWidth - 175, menuPosition.left - 165))}px`,
                                                          maxHeight: menuPosition.maxHeight ? `${menuPosition.maxHeight}px` : '340px',
                                                          zIndex: 9999
                                                        }}
                                                        className="w-[165px] bg-white dark:bg-gray-800 rounded-md shadow-lg ring-1 ring-black ring-opacity-5 animate-in fade-in zoom-in duration-100 py-0.5 overflow-y-auto overflow-x-hidden custom-scrollbar"
                                                      >
                                                          <div className="py-0.5" role="menu" aria-orientation="vertical">
                                                              {onShowHistory && <ActionMenuItem icon={HistoryIcon} text="Ver Histórico" onClick={() => onShowHistory(shipment)} />}
                                                              {shipment.status !== ShipmentStatus.Cancelado && (
                                                                  <>
                                                                      {shipment.status === ShipmentStatus.Pendente && [UserProfile.Admin, UserProfile.Diretor, UserProfile.Supervisor, UserProfile.Coordenador].includes(currentUser.profile) && onApproveShipment && (
                                                                          <ActionMenuItem 
                                                                              icon={CheckCircle2} 
                                                                              text="Aprovar Embarque" 
                                                                              onClick={() => {
                                                                                  setOpenActionMenu(null);
                                                                                  if (confirm(`Deseja APROVAR o embarque ${shipment.id}? Ele será liberado para consulta da Seguradora.`)) {
                                                                                      onApproveShipment(shipment.id);
                                                                                  }
                                                                              }} 
                                                                          />
                                                                      )}
                                                                      {isActionable && onAttach && shipment.status !== ShipmentStatus.Pendente && (
                                                                        <ActionMenuItem 
                                                                            icon={PaperclipIcon} 
                                                                            text="Anexar e Avançar" 
                                                                            onClick={() => onAttach(shipment)} 
                                                                            disabled={!canAdvance && shipment.status !== ShipmentStatus.AguardandoAdiantamento} 
                                                                            title={(!canAdvance && shipment.status !== ShipmentStatus.AguardandoAdiantamento) ? disabledReason : undefined} 
                                                                        />
                                                                      )}
                                                                      {shipment.status === ShipmentStatus.PreCadastro && onOpenCadastroAntt && <ActionMenuItem icon={ExternalLinkIcon} text="Fazer Cadastro" onClick={() => onOpenCadastroAntt(shipment)} />}
                                                                      {isActionable && onEditPrice && <ActionMenuItem icon={DollarSignIcon} text="Alterar Preço" onClick={() => onEditPrice(shipment)} />}
                                                                      {isActionable && onTransfer && <ActionMenuItem icon={TransferIcon} text="Transferir Embarque" onClick={() => onTransfer(shipment)} />}
                                                                      {isActionable && (shipment.status === ShipmentStatus.PreCadastro || shipment.status === ShipmentStatus.AguardandoSeguradora) && onSwapCargo && <ActionMenuItem icon={Package} text="Trocar Carga" onClick={() => onSwapCargo(shipment)} />}
                                                                      {onOpenEditScheduledDateTime && <ActionMenuItem icon={Clock} text="Alterar Data/Hora" onClick={() => onOpenEditScheduledDateTime(shipment)} />}
                                                                      {shipment.status === ShipmentStatus.Finalizado && onAttach && <ActionMenuItem icon={PaperclipIcon} text="Gestor de Anexos" onClick={() => onAttach(shipment)} />}
                                                                      {isActionable && onCancel && <ActionMenuItem icon={XIcon} text="Cancelar Embarque" onClick={() => onCancel(shipment)} isDestructive />}
                                                                  </>
                                                              )}
                                                              {onRevertStatus && (statusHistoryCount > 1 || (shipment.status !== ShipmentStatus.AguardandoSeguradora && shipment.status !== ShipmentStatus.Pendente)) && [UserProfile.Admin, UserProfile.Diretor, UserProfile.Fiscal, UserProfile.Supervisor].includes(currentUser.profile) && (
                                                                  <ActionMenuItem 
                                                                      icon={RotateCcw} 
                                                                      text="Voltar Status Anterior" 
                                                                      onClick={() => {
                                                                          if (confirm(`Tem certeza que deseja REVERTER o status do embarque ${shipment.id} para o estado anterior? Isso também removerá os anexos adicionados no último passo.`)) {
                                                                              onRevertStatus(shipment.id);
                                                                          }
                                                                      }} 
                                                                  />
                                                              )}
                                                              {onDelete && currentUser.profile === UserProfile.Admin && <ActionMenuItem icon={Trash2} text="Excluir Embarque" onClick={() => onDelete(shipment.id)} isDestructive />}
                                                          </div>
                                                      </div>,
                                                      document.body
                                                  )}
                                              </div>
                                          )}
                                      </>
                                  )}
                              </div>
                          )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-6 py-4 flex flex-col sm:flex-row items-center justify-between border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 gap-4">
            <div className="text-sm text-gray-500 dark:text-gray-400">
              Mostrando <span className="font-medium">{(safeCurrentPage - 1) * itemsPerPage + 1}</span> a <span className="font-medium">{Math.min(safeCurrentPage * itemsPerPage, filteredShipments.length)}</span> de <span className="font-medium">{filteredShipments.length}</span> embarques
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={safeCurrentPage === 1}
                className="p-2 rounded-lg border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Página {safeCurrentPage} de {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={safeCurrentPage === totalPages}
                className="p-2 rounded-lg border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>


    <ShipmentDetailsModal
      isOpen={!!detailsModalShipment}
      onClose={() => setDetailsModalShipment(null)}
      shipment={detailsModalShipment}
      cargo={detailsModalShipment ? getCargoInfo(detailsModalShipment.cargoId) || undefined : undefined}
      currentUser={currentUser}
      onUpdatePrice={onUpdatePrice}
      onUpdateShipmentData={onUpdateShipmentData}
      onAddAttachments={onAddAttachments}
      clients={clients}
      products={products}
      companyLogo={companyLogo}
      vehicles={vehicles}
      users={users}
      onDeleteAttachment={onDeleteAttachment}
    />

    {activeDriverMap && (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[60] p-4">
        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-2xl w-full flex flex-col p-6 relative border border-gray-100 dark:border-gray-700">
          <button 
            onClick={() => setActiveDriverMap(null)}
            className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
            title="Fechar"
          >
            <X className="w-6 h-6" />
          </button>
          
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">
              Localização: {activeDriverMap.driverName}
            </h3>
            {activeDriverMap.isRealTime ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 animate-pulse">
                Ao Vivo
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-500 border border-blue-500/20">
                Último Registro {activeDriverMap.timestamp ? `(${new Date(activeDriverMap.timestamp).toLocaleString('pt-BR')})` : ''}
              </span>
            )}
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
            Coordenadas: {activeDriverMap.lat.toFixed(6)}, {activeDriverMap.lng.toFixed(6)}
          </p>

          <div className="w-full h-[400px] rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900 shadow-inner">
            <iframe
              title={`Mapa contendo localização de ${activeDriverMap.driverName}`}
              src={`https://maps.google.com/maps?q=${activeDriverMap.lat},${activeDriverMap.lng}&z=15&output=embed`}
              className="w-full h-full border-0"
              allowFullScreen
              loading="lazy"
            ></iframe>
          </div>

          <div className="mt-4 flex justify-between items-center">
            <a 
              href={`https://www.google.com/maps/search/?api=1&query=${activeDriverMap.lat},${activeDriverMap.lng}`}
              target="_blank" 
              rel="noopener noreferrer"
              className="text-xs text-blue-600 dark:text-blue-400 font-bold hover:underline"
            >
              Abrir no Google Maps ↗
            </a>
            <button 
              onClick={() => setActiveDriverMap(null)}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl transition-colors text-sm font-bold cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    )}

  </div>
);
};

export default ShipmentTable;
