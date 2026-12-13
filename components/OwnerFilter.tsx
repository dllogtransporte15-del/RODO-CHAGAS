import React from 'react';
import { OwnerType } from '../types';
import UnifiedFilterBar, { filterInputClass, filterLabelClass } from './UnifiedFilterBar';

export interface OwnerFilters {
  search: string;
  name: string;
  cpfCnpj: string;
  phone: string;
  type: string;
  bankDetails: string;
}

interface OwnerFilterProps {
  filters: OwnerFilters;
  onFilterChange: (filters: OwnerFilters) => void;
  totalCount?: number;
  filteredCount?: number;
}

const emptyFilters: OwnerFilters = {
  search: '',
  name: '',
  cpfCnpj: '',
  phone: '',
  type: '',
  bankDetails: '',
};

const OwnerFilter: React.FC<OwnerFilterProps> = ({ filters, onFilterChange, totalCount, filteredCount }) => {
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    onFilterChange({ ...filters, [name]: value });
  };

  const activeFiltersCount =
    (filters.name ? 1 : 0) +
    (filters.cpfCnpj ? 1 : 0) +
    (filters.phone ? 1 : 0) +
    (filters.type ? 1 : 0) +
    (filters.bankDetails ? 1 : 0);

  return (
    <UnifiedFilterBar
      searchTerm={filters.search}
      onSearchChange={(val) => onFilterChange({ ...filters, search: val })}
      searchPlaceholder="Buscar por nome, CPF/CNPJ, telefone ou dados bancários..."
      activeFiltersCount={activeFiltersCount}
      onClearFilters={() => onFilterChange(emptyFilters)}
      totalCount={totalCount}
      filteredCount={filteredCount}
      countLabel="proprietários"
    >
      <div>
        <label className={filterLabelClass}>Proprietário (Nome)</label>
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
        <label className={filterLabelClass}>CPF / CNPJ</label>
        <input
          type="text"
          name="cpfCnpj"
          value={filters.cpfCnpj}
          onChange={handleInputChange}
          placeholder="Filtrar por CPF ou CNPJ..."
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
        <label className={filterLabelClass}>Tipo</label>
        <select
          name="type"
          value={filters.type}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          {Object.values(OwnerType).map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
        </select>
      </div>
      <div className="col-span-2">
        <label className={filterLabelClass}>Dados Bancários / PIX</label>
        <input
          type="text"
          name="bankDetails"
          value={filters.bankDetails}
          onChange={handleInputChange}
          placeholder="Filtrar por banco, agência, conta ou chave PIX..."
          className={filterInputClass}
        />
      </div>
    </UnifiedFilterBar>
  );
};

export default OwnerFilter;
