import React, { useState } from 'react';
import { Search, Filter, X, ArrowUpDown } from 'lucide-react';
import { ShipmentStatus, UserProfile } from '../types';
import type { Shipment, Cargo, User, Client } from '../types';
import { StayRecord } from '../utils/toolStorage';
import MultiSelectDropdown from './MultiSelectDropdown';

interface ShipmentHistoryFilterProps {
  shipments: Shipment[];
  cargos: Cargo[];
  clients: Client[];
  filteredCount: number;
  activeStatus: ShipmentStatus;
  onStatusChange: (status: ShipmentStatus) => void;
  idSearch: string;
  onIdSearchChange: (val: string) => void;
  startDate: string;
  endDate: string;
  onStartDateChange: (date: string) => void;
  onEndDateChange: (date: string) => void;
  marginOperator: '>' | '<' | '';
  onMarginOperatorChange: (op: '>' | '<' | '') => void;
  marginValue: string;
  onMarginValueChange: (val: string) => void;
  filterPlate: string[];
  onFilterPlateChange: (val: string[]) => void;
  filterName: string[];
  onFilterNameChange: (val: string[]) => void;
  filterOrigin: string[];
  onFilterOriginChange: (val: string[]) => void;
  filterDest: string[];
  onFilterDestChange: (val: string[]) => void;
  filterClient: string[];
  onFilterClientChange: (val: string[]) => void;
  sortKey: string;
  onSortKeyChange: (val: string) => void;
  sortDir: 'asc' | 'desc';
  onSortDirChange: (val: 'asc' | 'desc') => void;
  onClearAll: () => void;
  stays?: StayRecord[];
  currentUser?: User | null;
}

const ShipmentHistoryFilter: React.FC<ShipmentHistoryFilterProps> = ({
  shipments,
  cargos,
  clients,
  filteredCount,
  activeStatus,
  onStatusChange,
  idSearch,
  onIdSearchChange,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  marginOperator,
  onMarginOperatorChange,
  marginValue,
  onMarginValueChange,
  filterPlate,
  onFilterPlateChange,
  filterName,
  onFilterNameChange,
  filterOrigin,
  onFilterOriginChange,
  filterDest,
  onFilterDestChange,
  filterClient,
  onFilterClientChange,
  sortKey,
  onSortKeyChange,
  sortDir,
  onSortDirChange,
  onClearAll,
  stays = [],
  currentUser
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const cargoMap = React.useMemo(() => new Map(cargos.map(c => [c.id, c])), [cargos]);
  const clientMap = React.useMemo(() => new Map(clients.map(c => [c.id, c.nomeFantasia || 'N/A'])), [clients]);

  const plateOptions = React.useMemo(() => Array.from(new Set(shipments.map(s => s.horsePlate))).filter(Boolean).sort(), [shipments]);
  const nameOptions = React.useMemo(() => Array.from(new Set(shipments.map(s => s.driverName))).filter(Boolean).sort(), [shipments]);
  const originOptions = React.useMemo(() => Array.from(new Set(shipments.map(s => cargoMap.get(s.cargoId)?.origin || ''))).filter(Boolean).sort(), [shipments, cargoMap]);
  const destOptions = React.useMemo(() => Array.from(new Set(shipments.map(s => cargoMap.get(s.cargoId)?.destination || ''))).filter(Boolean).sort(), [shipments, cargoMap]);
  const clientOptions = React.useMemo(() => Array.from(new Set(shipments.map(s => clientMap.get(cargoMap.get(s.cargoId)?.clientId || '') || ''))).filter(Boolean).sort(), [shipments, cargoMap, clientMap]);

  const calculateMargin = (s: Shipment) => {
    const cargo = cargoMap.get(s.cargoId);
    if (!cargo) return 0;
    const grossRate = s.companyFreightRateSnapshot || cargo.companyFreightValuePerTon || 0;
    const driverRate = s.driverFreightRateSnapshot || (s.driverFreightValue / (s.shipmentTonnage || 1));
    const commissionRate = cargo.salespersonCommissionPerTon || 0;

    const demurrageProfit = stays
      .filter(stay => stay.shipmentId === s.id)
      .reduce((sum, stay) => sum + ((stay.approvedValue || 0) - (stay.driverPaidValue || 0)), 0);

    return ((grossRate - driverRate - commissionRate) * s.shipmentTonnage) + demurrageProfit;
  };

  const getStatusCount = (status: ShipmentStatus) => {
    const normalizedSearch = idSearch.trim().toLowerCase().replace(/^#/, '');
    return shipments.filter(s => {
      if (s.status !== status) return false;
      const cargo = cargoMap.get(s.cargoId);

      if (normalizedSearch) {
        const matchesShipmentId = s.id.toLowerCase().includes(normalizedSearch);
        const matchesCargoSeq = cargo?.sequenceId ? String(cargo.sequenceId).toLowerCase().includes(normalizedSearch) : false;
        if (!matchesShipmentId && !matchesCargoSeq) return false;
      }

      if (startDate && s.scheduledDate < startDate) return false;
      if (endDate && s.scheduledDate > endDate) return false;

      if (marginOperator && marginValue !== '') {
        const margin = calculateMargin(s);
        const val = parseFloat(marginValue);
        if (marginOperator === '>' && !(margin > val)) return false;
        if (marginOperator === '<' && !(margin < val)) return false;
      }

      if (filterPlate.length > 0 && !filterPlate.includes(s.horsePlate)) return false;
      if (filterName.length > 0 && !filterName.includes(s.driverName)) return false;
      if (filterOrigin.length > 0 && !filterOrigin.includes(cargo?.origin || '')) return false;
      if (filterDest.length > 0 && !filterDest.includes(cargo?.destination || '')) return false;
      if (filterClient.length > 0 && !filterClient.includes(clientMap.get(cargo?.clientId || '') || 'N/A')) return false;

      return true;
    }).length;
  };

  const advancedFiltersCount =
    (filterPlate.length > 0 ? 1 : 0) +
    (filterName.length > 0 ? 1 : 0) +
    (filterOrigin.length > 0 ? 1 : 0) +
    (filterDest.length > 0 ? 1 : 0) +
    (filterClient.length > 0 ? 1 : 0);

  const hasAnyFilter =
    idSearch.trim() !== '' ||
    startDate !== '' ||
    endDate !== '' ||
    (marginOperator !== '' && marginValue !== '') ||
    advancedFiltersCount > 0 ||
    sortKey !== 'default';

  const statusOrder = [ShipmentStatus.Finalizado, ShipmentStatus.Cancelado];
  const canViewMargin =
    currentUser?.profile !== UserProfile.Embarcador &&
    currentUser?.profile !== UserProfile.Cliente &&
    currentUser?.profile !== UserProfile.Motorista;

  return (
    <div className="mb-4 space-y-2">
      {/* Unified single-line filter bar */}
      <div className="relative z-30 bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm">
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 p-2.5">
          {/* ID Filter */}
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={idSearch}
              onChange={(e) => onIdSearchChange(e.target.value)}
              placeholder="Buscar por ID..."
              className="w-full pl-8 pr-7 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-600 rounded-lg text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all dark:text-white placeholder-gray-400"
            />
            {idSearch && (
              <button
                type="button"
                onClick={() => onIdSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                title="Limpar ID"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase whitespace-nowrap">De:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="px-2 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-600 rounded-lg text-xs focus:ring-2 focus:ring-primary/20 outline-none transition-all dark:text-white"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase whitespace-nowrap">Até:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="px-2 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-600 rounded-lg text-xs focus:ring-2 focus:ring-primary/20 outline-none transition-all dark:text-white"
            />
          </div>

          {/* Margin Filter */}
          {canViewMargin && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase whitespace-nowrap">Margem:</span>
              <select
                value={marginOperator}
                onChange={(e) => onMarginOperatorChange(e.target.value as '>' | '<' | '')}
                className="px-2 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-600 rounded-lg text-xs focus:ring-2 focus:ring-primary/20 outline-none transition-all dark:text-white"
              >
                <option value="">Operador</option>
                <option value=">">&gt; Maior que</option>
                <option value="<">&lt; Menor que</option>
              </select>
              <input
                type="number"
                placeholder="Valor R$"
                value={marginValue}
                onChange={(e) => onMarginValueChange(e.target.value)}
                className="w-20 px-2 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-600 rounded-lg text-xs focus:ring-2 focus:ring-primary/20 outline-none transition-all dark:text-white"
              />
            </div>
          )}

          {/* Advanced Filters Toggle */}
          {currentUser?.profile !== UserProfile.Motorista && (
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                showAdvanced || advancedFiltersCount > 0
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800'
                  : 'bg-gray-50 text-gray-700 dark:bg-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filtros Avançados {advancedFiltersCount > 0 && `(${advancedFiltersCount})`}</span>
            </button>
          )}

          {/* Clear All */}
          {hasAnyFilter && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-red-500 hover:text-red-600 dark:text-red-400 dark:hover:text-red-300 whitespace-nowrap ml-auto transition-colors uppercase"
              title="Limpar todos os filtros"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpar</span>
            </button>
          )}
        </div>

        {/* Expandable Advanced Filters */}
        {showAdvanced && currentUser?.profile !== UserProfile.Motorista && (
          <div className="p-3 border-t border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <MultiSelectDropdown label="Placa" options={plateOptions} selectedValues={filterPlate} onChange={onFilterPlateChange} placeholder="Todas as Placas..." />
              <MultiSelectDropdown label="Motorista" options={nameOptions} selectedValues={filterName} onChange={onFilterNameChange} placeholder="Todos os Motoristas..." />
              <MultiSelectDropdown label="Cidade de Origem" options={originOptions} selectedValues={filterOrigin} onChange={onFilterOriginChange} placeholder="Todas as Origens..." />
              <MultiSelectDropdown label="Cidade de Destino" options={destOptions} selectedValues={filterDest} onChange={onFilterDestChange} placeholder="Todos os Destinos..." />
              <MultiSelectDropdown label="Cliente" options={clientOptions} selectedValues={filterClient} onChange={onFilterClientChange} placeholder="Todos os Clientes..." />
            </div>
            <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-600 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-gray-500" />
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Ordenar por:</span>
              </div>
              <select
                value={sortKey}
                onChange={(e) => onSortKeyChange(e.target.value)}
                className="px-2.5 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-primary outline-none"
              >
                <option value="default">Padrão (sem ordenação)</option>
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
                  onChange={(e) => onSortDirChange(e.target.value as 'asc' | 'desc')}
                  className="px-2.5 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-primary outline-none"
                >
                  <option value="asc">Crescente (A → Z)</option>
                  <option value="desc">Decrescente (Z → A)</option>
                </select>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Status Tabs + Count */}
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 gap-4">
        <nav className="-mb-px flex space-x-6 overflow-x-auto" aria-label="Tabs">
          {statusOrder.map((status) => (
            <button
              key={status}
              onClick={() => onStatusChange(status)}
              className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm transition-colors duration-200 ${
                activeStatus === status
                  ? 'border-primary text-primary dark:border-blue-400 dark:text-blue-400'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:border-gray-500'
              }`}
            >
              {status}
              <span className={`ml-2 inline-block py-0.5 px-2 rounded-full text-xs font-semibold ${
                 activeStatus === status
                  ? 'bg-primary text-white'
                  : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200'
              }`}>
                {getStatusCount(status)}
              </span>
            </button>
          ))}
        </nav>
        <div className="text-xs text-gray-500 dark:text-gray-400 font-medium whitespace-nowrap">
          {filteredCount} embarques listados
        </div>
      </div>
    </div>
  );
};

export default ShipmentHistoryFilter;
