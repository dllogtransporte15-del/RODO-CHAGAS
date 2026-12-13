import React from 'react';
import type { Driver, Owner } from '../types';
import { DriverClassification } from '../types';
import MultiSelectDropdown from './MultiSelectDropdown';
import UnifiedFilterBar, { filterInputClass, filterLabelClass } from './UnifiedFilterBar';

export interface DriverFilters {
  search: string;
  name: string;
  cpf: string;
  cnh: string;
  phone: string;
  ddd: string[];
  classification: string[];
  ownerNames: string[];
  status: string[];
  hasApp: '' | 'yes' | 'no';
}

interface DriverFilterProps {
  drivers: Driver[];
  owners: Owner[];
  filters: DriverFilters;
  onFilterChange: (filters: DriverFilters) => void;
  totalCount?: number;
  filteredCount?: number;
}

const emptyFilters: DriverFilters = {
  search: '',
  name: '',
  cpf: '',
  cnh: '',
  phone: '',
  ddd: [],
  classification: [],
  ownerNames: [],
  status: [],
  hasApp: '',
};

const DriverFilter: React.FC<DriverFilterProps> = ({
  drivers,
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

  const dddOptions = React.useMemo(() => {
    const ddds = drivers
      .map((d) => d.phone.replace(/\D/g, '').substring(0, 2))
      .filter((ddd) => ddd.length === 2);
    return Array.from(new Set(ddds)).sort();
  }, [drivers]);

  const ownerNameOptions = React.useMemo(() => {
    return owners.map((o) => o.name).sort();
  }, [owners]);

  const classificationOptions = Object.values(DriverClassification);
  const statusOptions = ['Ativo', 'Restrito'];

  const activeFiltersCount =
    (filters.name ? 1 : 0) +
    (filters.cpf ? 1 : 0) +
    (filters.cnh ? 1 : 0) +
    (filters.phone ? 1 : 0) +
    (filters.ddd.length > 0 ? 1 : 0) +
    (filters.classification.length > 0 ? 1 : 0) +
    (filters.ownerNames.length > 0 ? 1 : 0) +
    (filters.status.length > 0 ? 1 : 0) +
    (filters.hasApp ? 1 : 0);

  return (
    <UnifiedFilterBar
      searchTerm={filters.search}
      onSearchChange={(val) => onFilterChange({ ...filters, search: val })}
      searchPlaceholder="Buscar por nome, CPF, CNH, telefone ou proprietário..."
      activeFiltersCount={activeFiltersCount}
      onClearFilters={() => onFilterChange(emptyFilters)}
      totalCount={totalCount ?? drivers.length}
      filteredCount={filteredCount}
      countLabel="motoristas"
    >
      <div>
        <label className={filterLabelClass}>Nome</label>
        <input
          type="text"
          name="name"
          value={filters.name}
          onChange={handleInputChange}
          placeholder="Filtrar por nome..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>CPF</label>
        <input
          type="text"
          name="cpf"
          value={filters.cpf}
          onChange={handleInputChange}
          placeholder="Filtrar por CPF..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>CNH</label>
        <input
          type="text"
          name="cnh"
          value={filters.cnh}
          onChange={handleInputChange}
          placeholder="Filtrar por CNH..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>Telefone</label>
        <input
          type="text"
          name="phone"
          value={filters.phone}
          onChange={handleInputChange}
          placeholder="Filtrar por telefone..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>App Motorista</label>
        <select
          name="hasApp"
          value={filters.hasApp}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          <option value="yes">Com App Instalado</option>
          <option value="no">Sem App</option>
        </select>
      </div>
      <div>
        <MultiSelectDropdown
          label="DDD"
          options={dddOptions}
          selectedValues={filters.ddd}
          onChange={(vals) => onFilterChange({ ...filters, ddd: vals })}
          placeholder="Todos"
        />
      </div>
      <div>
        <MultiSelectDropdown
          label="Classificação"
          options={classificationOptions}
          selectedValues={filters.classification}
          onChange={(vals) => onFilterChange({ ...filters, classification: vals })}
          placeholder="Todas"
        />
      </div>
      <div>
        <MultiSelectDropdown
          label="Proprietário"
          options={ownerNameOptions}
          selectedValues={filters.ownerNames}
          onChange={(vals) => onFilterChange({ ...filters, ownerNames: vals })}
          placeholder="Todos"
        />
      </div>
      <div>
        <MultiSelectDropdown
          label="Status"
          options={statusOptions}
          selectedValues={filters.status}
          onChange={(vals) => onFilterChange({ ...filters, status: vals })}
          placeholder="Todos"
        />
      </div>
    </UnifiedFilterBar>
  );
};

export default DriverFilter;
