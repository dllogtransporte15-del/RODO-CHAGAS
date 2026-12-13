import React from 'react';
import { PaymentMethod } from '../types';
import UnifiedFilterBar, { filterInputClass, filterLabelClass } from './UnifiedFilterBar';

export interface ClientFilters {
  search: string;
  nomeFantasia: string;
  cnpj: string;
  cityState: string;
  contact: string;
  paymentMethod: string;
  requiresExternalOrder: '' | 'yes' | 'no';
  requiresScheduling: '' | 'yes' | 'no';
}

interface ClientFilterProps {
  filters: ClientFilters;
  onFilterChange: (filters: ClientFilters) => void;
  totalCount?: number;
  filteredCount?: number;
}

const emptyFilters: ClientFilters = {
  search: '',
  nomeFantasia: '',
  cnpj: '',
  cityState: '',
  contact: '',
  paymentMethod: '',
  requiresExternalOrder: '',
  requiresScheduling: '',
};

const ClientFilter: React.FC<ClientFilterProps> = ({ filters, onFilterChange, totalCount, filteredCount }) => {
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    onFilterChange({ ...filters, [name]: value });
  };

  const activeFiltersCount =
    (filters.nomeFantasia ? 1 : 0) +
    (filters.cnpj ? 1 : 0) +
    (filters.cityState ? 1 : 0) +
    (filters.contact ? 1 : 0) +
    (filters.paymentMethod ? 1 : 0) +
    (filters.requiresExternalOrder ? 1 : 0) +
    (filters.requiresScheduling ? 1 : 0);

  return (
    <UnifiedFilterBar
      searchTerm={filters.search}
      onSearchChange={(val) => onFilterChange({ ...filters, search: val })}
      searchPlaceholder="Buscar por nome fantasia, razão social, CNPJ, cidade ou contato..."
      activeFiltersCount={activeFiltersCount}
      onClearFilters={() => onFilterChange(emptyFilters)}
      totalCount={totalCount}
      filteredCount={filteredCount}
      countLabel="clientes"
    >
      <div>
        <label className={filterLabelClass}>Nome / Razão Social</label>
        <input
          type="text"
          name="nomeFantasia"
          value={filters.nomeFantasia}
          onChange={handleInputChange}
          placeholder="Filtrar por nome..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>CNPJ</label>
        <input
          type="text"
          name="cnpj"
          value={filters.cnpj}
          onChange={handleInputChange}
          placeholder="Filtrar por CNPJ..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>Cidade / UF</label>
        <input
          type="text"
          name="cityState"
          value={filters.cityState}
          onChange={handleInputChange}
          placeholder="Ex: Rio Verde, GO..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>Contato (Tel / Email)</label>
        <input
          type="text"
          name="contact"
          value={filters.contact}
          onChange={handleInputChange}
          placeholder="Telefone ou e-mail..."
          className={filterInputClass}
        />
      </div>
      <div>
        <label className={filterLabelClass}>Pagamento</label>
        <select
          name="paymentMethod"
          value={filters.paymentMethod}
          onChange={handleInputChange}
          className={filterInputClass}
        >
          <option value="">Todos</option>
          {Object.values(PaymentMethod).map((pm) => (
            <option key={pm} value={pm}>{pm}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={filterLabelClass}>Ordem / Agendamento</label>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            name="requiresExternalOrder"
            value={filters.requiresExternalOrder}
            onChange={handleInputChange}
            className={filterInputClass}
            title="Exige Ordem Externa"
          >
            <option value="">Ordem: Todos</option>
            <option value="yes">Com Ordem</option>
            <option value="no">Sem Ordem</option>
          </select>
          <select
            name="requiresScheduling"
            value={filters.requiresScheduling}
            onChange={handleInputChange}
            className={filterInputClass}
            title="Exige Agendamento"
          >
            <option value="">Agend.: Todos</option>
            <option value="yes">Com Agend.</option>
            <option value="no">Sem Agend.</option>
          </select>
        </div>
      </div>
    </UnifiedFilterBar>
  );
};

export default ClientFilter;
