import React from 'react';
import type { Owner } from '../types';
import { VehicleSetType, VehicleBodyType, DriverClassification } from '../types';
import UnifiedFilterBar, { filterInputClass, filterLabelClass } from './UnifiedFilterBar';

export interface VehicleFilters {
  search: string;
  plate: string;
  setType: string;
  bodyType: string;
  classification: string;
  ownerId: string;
  hasDriver: '' | 'yes' | 'no';
}

interface VehicleFilterProps {
  owners: Owner[];
  filters: VehicleFilters;
  onFilterChange: (filters: VehicleFilters) => void;
  totalCount?: number;
  filteredCount?: number;
}

const emptyFilters: VehicleFilters = {
  search: '',
  plate: '',
  setType: '',
  bodyType: '',
  classification: '',
  ownerId: '',
  hasDriver: '',
};

const VehicleFilter: React.FC<VehicleFilterProps> = ({
  owners,
  filters,
  onFilterChange,
  totalCount,
  filteredCount,
}) => {
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    onFilterChange({ ...filters, [name]: value });
  };

  const activeFiltersCount =
    (filters.plate ? 1 : 0) +
    (filters.setType ? 1 : 0) +
    (filters.bodyType ? 1 : 0) +
    (filters.classification ? 1 : 0) +
    (filters.ownerId ? 1 : 0) +
    (filters.hasDriver ? 1 : 0);

  return (
    <UnifiedFilterBar
      searchTerm={filters.search}
      onSearchChange={(val) => onFilterChange({ ...filters, search: val })}
      searchPlaceholder="Buscar por placa, conjunto, carroceria ou proprietário..."
      activeFiltersCount={activeFiltersCount}
      onClearFilters={() => onFilterChange(emptyFilters)}
      totalCount={totalCount}
      filteredCount={filteredCount}
      countLabel="veículos"
    >
      <div>
        <label className={filterLabelClass}>Placa</label>
        <input
          type="text"
          name="plate"
          value={filters.plate}
          onChange={handleInputChange}
          placeholder="Filtrar por placa..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>Tipo de Conjunto</label>
        <select
          name="setType"
          value={filters.setType}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          {Object.values(VehicleSetType).map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={filterLabelClass}>Tipo de Carroceria</label>
        <select
          name="bodyType"
          value={filters.bodyType}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          {Object.values(VehicleBodyType).map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={filterLabelClass}>Classificação</label>
        <select
          name="classification"
          value={filters.classification}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          {Object.values(DriverClassification).map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={filterLabelClass}>Proprietário</label>
        <select
          name="ownerId"
          value={filters.ownerId}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={filterLabelClass}>Motorista Vinculado</label>
        <select
          name="hasDriver"
          value={filters.hasDriver}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          <option value="yes">Com Motorista</option>
          <option value="no">Sem Motorista</option>
        </select>
      </div>
    </UnifiedFilterBar>
  );
};

export default VehicleFilter;
