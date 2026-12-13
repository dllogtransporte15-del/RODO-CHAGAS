import React, { useState, useMemo, useEffect } from 'react';
import Header from '../components/Header';
import FreightOffersList from '../components/FreightOffersList';
import UnifiedFilterBar, { filterInputClass, filterLabelClass } from '../components/UnifiedFilterBar';
import type { FreightOffer, Client, Product, Cargo, User } from '../types';
import { FreightOfferStatus, UserProfile } from '../types';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface FreightOffersHistoryPageProps {
  freightOffers: FreightOffer[];
  clients: Client[];
  products: Product[];
  cargos: Cargo[];
  currentUser?: User | null;
  onSaveFreightOffer?: (offer: Omit<FreightOffer, 'id' | 'createdAt'>) => Promise<void>;
  onDeleteFreightOffer?: (offer: FreightOffer) => void;
  onConvertToCargo?: (offer: FreightOffer) => void;
}

const FreightOffersHistoryPage: React.FC<FreightOffersHistoryPageProps> = ({ 
  freightOffers, 
  clients, 
  products, 
  cargos,
  currentUser,
  onSaveFreightOffer,
  onDeleteFreightOffer,
  onConvertToCargo
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterClientId, setFilterClientId] = useState<string>('all');
  const [filterProductId, setFilterProductId] = useState<string>('all');
  const [filterOrigin, setFilterOrigin] = useState<string>('');
  const [filterDestination, setFilterDestination] = useState<string>('');
  const [filterRecipientClient, setFilterRecipientClient] = useState<string>('');
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');

  const filteredOffers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return freightOffers.filter(offer => {
      if (currentUser?.profile === UserProfile.Cliente && currentUser?.clientId) {
        if (offer.clientId !== currentUser.clientId) return false;
      }
      if (filterStatus !== 'all' && offer.status !== filterStatus) return false;
      if (filterClientId !== 'all' && offer.clientId !== filterClientId) return false;
      if (filterProductId !== 'all' && offer.productId !== filterProductId) return false;
      if (filterOrigin && !offer.origin.toLowerCase().includes(filterOrigin.toLowerCase())) return false;
      if (filterDestination && !offer.destination.toLowerCase().includes(filterDestination.toLowerCase())) return false;
      if (filterRecipientClient && (!offer.recipientClient || !offer.recipientClient.toLowerCase().includes(filterRecipientClient.toLowerCase()))) return false;
      if (filterStartDate && new Date(offer.createdAt) < new Date(filterStartDate)) return false;
      if (filterEndDate) {
        const end = new Date(filterEndDate);
        end.setHours(23, 59, 59, 999);
        if (new Date(offer.createdAt) > end) return false;
      }
      if (q) {
        const clientName = clients.find(c => c.id === offer.clientId)?.nomeFantasia || clients.find(c => c.id === offer.clientId)?.razaoSocial || '';
        const productName = products.find(p => p.id === offer.productId)?.name || '';
        const matchesQ =
          offer.id.toLowerCase().includes(q) ||
          (offer.displayId && offer.displayId.toLowerCase().includes(q)) ||
          offer.origin.toLowerCase().includes(q) ||
          offer.destination.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q) ||
          productName.toLowerCase().includes(q) ||
          (offer.recipientClient && offer.recipientClient.toLowerCase().includes(q));
        if (!matchesQ) return false;
      }
      if (currentUser?.profile !== UserProfile.Embarcador && currentUser?.profile !== UserProfile.Cliente && offer.driverId) return false;
      return true;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [freightOffers, clients, products, searchTerm, filterStatus, filterClientId, filterProductId, filterOrigin, filterDestination, filterRecipientClient, filterStartDate, filterEndDate, currentUser]);

  const activeFiltersCount =
    (filterStatus !== 'all' ? 1 : 0) +
    (filterClientId !== 'all' ? 1 : 0) +
    (filterProductId !== 'all' ? 1 : 0) +
    (filterOrigin ? 1 : 0) +
    (filterDestination ? 1 : 0) +
    (filterRecipientClient ? 1 : 0) +
    (filterStartDate ? 1 : 0) +
    (filterEndDate ? 1 : 0);

  const clearFilters = () => {
    setSearchTerm('');
    setFilterStatus('all');
    setFilterClientId('all');
    setFilterProductId('all');
    setFilterOrigin('');
    setFilterDestination('');
    setFilterRecipientClient('');
    setFilterStartDate('');
    setFilterEndDate('');
  };

  const itemsPerPage = 40;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [filteredOffers]);

  const totalPages = Math.ceil(filteredOffers.length / itemsPerPage) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedOffers = filteredOffers.slice((safeCurrentPage - 1) * itemsPerPage, safeCurrentPage * itemsPerPage);

  const addOfferHistory = (offer: FreightOffer, description: string) => {
    const newLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      userId: currentUser?.id || '',
      timestamp: new Date().toISOString(),
      description
    };
    return [...(offer.history || []), newLog];
  };

  const handleAccept = async (offer: FreightOffer) => {
    if (onSaveFreightOffer) {
      const isClient = currentUser?.profile === UserProfile.Cliente;
      const actor = isClient ? 'Cliente' : 'Transportadora';
      const history = addOfferHistory(offer, `Oferta/Preço aceito pelo ${actor}.`);
      await onSaveFreightOffer({ ...offer, status: FreightOfferStatus.Aceita, history });
    }
  };

  const handleRefuse = async (offer: FreightOffer) => {
    if (onSaveFreightOffer) {
      const isClient = currentUser?.profile === UserProfile.Cliente;
      const actor = isClient ? 'Cliente' : 'Transportadora';
      const history = addOfferHistory(offer, `Oferta recusada pelo ${actor}.`);
      await onSaveFreightOffer({ ...offer, status: FreightOfferStatus.Recusada, history });
    }
  };

  const handleCounterOffer = async (offer: FreightOffer, newValue: number) => {
    if (onSaveFreightOffer) {
      const isClient = currentUser?.profile === UserProfile.Cliente;
      if (isClient) {
        const history = addOfferHistory(offer, `Contraproposta de R$ ${newValue.toFixed(2)} enviada pelo Cliente.`);
        await onSaveFreightOffer({ ...offer, status: FreightOfferStatus.Contraproposta, counterOfferValue: newValue, history });
      } else {
        if (offer.status === FreightOfferStatus.AguardandoPreco) {
          const history = addOfferHistory(offer, `Preço inicial de R$ ${newValue.toFixed(2)} enviado pela Transportadora.`);
          await onSaveFreightOffer({ ...offer, status: FreightOfferStatus.AnaliseCliente, freightValuePerTon: newValue, history });
        } else if (offer.status === FreightOfferStatus.AnaliseCliente) {
          const oldPrice = offer.freightValuePerTon ? ` (era R$ ${offer.freightValuePerTon.toFixed(2)})` : '';
          const history = addOfferHistory(offer, `Preço inicial editado para R$ ${newValue.toFixed(2)} pela Transportadora${oldPrice}.`);
          await onSaveFreightOffer({ ...offer, status: FreightOfferStatus.AnaliseCliente, freightValuePerTon: newValue, history });
        } else {
          const history = addOfferHistory(offer, `Contraproposta de R$ ${newValue.toFixed(2)} enviada pela Transportadora.`);
          await onSaveFreightOffer({ ...offer, status: FreightOfferStatus.Contraproposta, counterOfferValue: newValue, history });
        }
      }
    }
  };

  return (
    <div className="space-y-6 w-full">
      <Header title="Histórico de Ofertas de Frete" />
      
      <UnifiedFilterBar
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Buscar por #ID, cliente, destinatário, produto, origem ou destino..."
        activeFiltersCount={activeFiltersCount}
        onClearFilters={clearFilters}
        totalCount={freightOffers.length}
        filteredCount={filteredOffers.length}
        countLabel="ofertas"
        inlineControls={
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900/60 px-2.5 h-8 rounded-xl border border-slate-200 dark:border-slate-700">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">De:</span>
            <input
              type="date"
              value={filterStartDate}
              onChange={(e) => setFilterStartDate(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 outline-none"
              title="Data Início"
            />
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pl-1">Até:</span>
            <input
              type="date"
              value={filterEndDate}
              onChange={(e) => setFilterEndDate(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 outline-none"
              title="Data Fim"
            />
          </div>
        }
      >
        {currentUser?.profile !== UserProfile.Cliente && (
          <div>
            <label className={filterLabelClass}>Cliente</label>
            <select
              value={filterClientId}
              onChange={(e) => setFilterClientId(e.target.value)}
              className={filterInputClass}
            >
              <option value="all">Todos os Clientes</option>
              {clients.map(client => (
                <option key={client.id} value={client.id}>
                  {client.nomeFantasia || client.razaoSocial}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className={filterLabelClass}>Status</label>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className={filterInputClass}
          >
            <option value="all">Todos os Status</option>
            {Object.values(FreightOfferStatus).map(status => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
        </div>

        <div>
          <label className={filterLabelClass}>Produto</label>
          <select
            value={filterProductId}
            onChange={(e) => setFilterProductId(e.target.value)}
            className={filterInputClass}
          >
            <option value="all">Todos os Produtos</option>
            {products.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className={filterLabelClass}>Origem</label>
          <input
            type="text"
            value={filterOrigin}
            onChange={(e) => setFilterOrigin(e.target.value)}
            placeholder="Buscar por origem..."
            className={filterInputClass}
          />
        </div>

        <div>
          <label className={filterLabelClass}>Destino</label>
          <input
            type="text"
            value={filterDestination}
            onChange={(e) => setFilterDestination(e.target.value)}
            placeholder="Buscar por destino..."
            className={filterInputClass}
          />
        </div>

        <div>
          <label className={filterLabelClass}>Cliente Destinatário</label>
          <input
            type="text"
            value={filterRecipientClient}
            onChange={(e) => setFilterRecipientClient(e.target.value)}
            placeholder="Buscar por destinatário..."
            className={filterInputClass}
          />
        </div>
      </UnifiedFilterBar>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm overflow-hidden">
        <FreightOffersList
          offers={paginatedOffers}
          clients={clients}
          products={products}
          cargos={cargos}
          isClientProfile={currentUser?.profile === UserProfile.Cliente}
          currentUser={currentUser || undefined}
          onSaveOffer={onSaveFreightOffer}
          onAccept={handleAccept}
          onRefuse={handleRefuse}
          onCounterOffer={handleCounterOffer}
          onDelete={onDeleteFreightOffer}
          onConvertToCargo={onConvertToCargo}
        />


        {totalPages > 1 && (
          <div className="px-6 py-4 flex flex-col sm:flex-row items-center justify-between border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 gap-4">
            <div className="text-sm text-gray-500 dark:text-gray-400">
              Mostrando <span className="font-medium">{(safeCurrentPage - 1) * itemsPerPage + 1}</span> a{' '}
              <span className="font-medium">{Math.min(safeCurrentPage * itemsPerPage, filteredOffers.length)}</span> de{' '}
              <span className="font-medium">{filteredOffers.length}</span> ofertas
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
    </div>
  );
};

export default FreightOffersHistoryPage;
