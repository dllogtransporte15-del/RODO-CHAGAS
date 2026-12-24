import React, { useState, useMemo } from 'react';
import Header from '../components/Header';
import LoadTable from '../components/LoadTable';
import LoadFormModal from '../components/LoadFormModal';
import { type LoadFilters } from '../components/LoadHistoryFilter';
import HistoryModal from '../components/HistoryModal';
import CargoDetailsModal from '../components/CargoDetailsModal';
import type { Cargo, Client, Product, User, Shipment, Branch, ProfilePermissions } from '../types';
import { UserProfile } from '../types';
import { can } from '../auth';

interface LoadHistoryPageProps {
  loads: Cargo[];
  allLoads?: Cargo[];
  clients: Client[];
  products: Product[];
  users: User[];
  branches?: Branch[];
  currentUser: User;
  profilePermissions?: ProfilePermissions;
  shipments: Shipment[];
  onSaveLoad?: (loadData: Cargo | Omit<Cargo, 'id' | 'history' | 'createdAt' | 'createdById'>) => void;
  onDeleteLoad: (cargoId: string) => void;
  onReactivateLoad?: (cargo: Cargo) => void;
}

const LoadHistoryPage: React.FC<LoadHistoryPageProps> = ({ 
  loads, 
  allLoads,
  clients, 
  products, 
  users, 
  branches = [],
  currentUser, 
  profilePermissions,
  shipments, 
  onSaveLoad,
  onDeleteLoad, 
  onReactivateLoad 
}) => {
  const [filters, setFilters] = useState<LoadFilters>({
    startDate: '',
    endDate: '',
    origin: '',
    destination: '',
    recipientClient: '',
    clientId: '',
    productId: '',
    status: '',
  });

  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [selectedLoadForHistory, setSelectedLoadForHistory] = useState<Cargo | null>(null);
  const [detailsModalCargo, setDetailsModalCargo] = useState<Cargo | null>(null);
  const [dailyBalanceDate, setDailyBalanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);
  const [loadToDuplicate, setLoadToDuplicate] = useState<Cargo | null>(null);

  const canCreateLoad = !!onSaveLoad && !!profilePermissions && can('create', currentUser, 'loads', profilePermissions);

  const handleDuplicateLoad = (load: Cargo) => {
    setLoadToDuplicate(load);
    setIsDuplicateModalOpen(true);
  };

  const handleCloseDuplicateModal = () => {
    setIsDuplicateModalOpen(false);
    setLoadToDuplicate(null);
  };

  const handleSaveDuplicatedLoad = (loadData: Cargo | Omit<Cargo, 'id' | 'history' | 'createdAt' | 'createdById'>) => {
    if (onSaveLoad) onSaveLoad(loadData);
    handleCloseDuplicateModal();
  };

  const filteredLoads = useMemo(() => {
    return loads.filter(load => {
      const loadDate = new Date(load.createdAt);
      if (filters.startDate && loadDate < new Date(filters.startDate)) return false;
      if (filters.endDate) {
        const endDate = new Date(filters.endDate);
        endDate.setHours(23, 59, 59, 999); // Include the whole day
        if (loadDate > endDate) return false;
      }
      if (filters.origin && !load.origin.toLowerCase().includes(filters.origin.toLowerCase())) return false;
      if (filters.destination && !load.destination.toLowerCase().includes(filters.destination.toLowerCase())) return false;
      if (filters.recipientClient && (!load.recipientClient || !load.recipientClient.toLowerCase().includes(filters.recipientClient.toLowerCase()))) return false;
      if (filters.clientId && load.clientId !== filters.clientId) return false;
      if (filters.productId && load.productId !== filters.productId) return false;
      if (filters.status && load.status !== filters.status) return false;
      return true;
    });
  }, [loads, filters]);

  const handleShowHistory = (load: Cargo) => {
    setSelectedLoadForHistory(load);
    setIsHistoryModalOpen(true);
  };

  const handleShowDetails = (cargo: Cargo) => {
    setDetailsModalCargo(cargo);
  };

  return (
    <>
      <Header title="Histórico de Cargas" />
      
      <LoadTable
        loads={filteredLoads}
        clients={clients}
        products={products}
        shipments={shipments}
        users={users}
        dailyBalanceDate={dailyBalanceDate}
        onDailyBalanceDateChange={setDailyBalanceDate}
        onShowHistory={handleShowHistory}
        onDuplicate={canCreateLoad ? handleDuplicateLoad : undefined}
        onReactivate={currentUser.profile !== UserProfile.Embarcador ? onReactivateLoad : undefined}
        onShowDetails={handleShowDetails}
        onDelete={onDeleteLoad}
        currentUser={currentUser}
        historyFilters={filters}
        onHistoryFiltersChange={setFilters}
      />

      {selectedLoadForHistory && (
        <HistoryModal
          isOpen={isHistoryModalOpen}
          onClose={() => setIsHistoryModalOpen(false)}
          history={selectedLoadForHistory.history}
          users={users}
          title={`Histórico da Carga ${selectedLoadForHistory.sequenceId}`}
        />
      )}
      
      {detailsModalCargo && (
        <CargoDetailsModal
          isOpen={!!detailsModalCargo}
          onClose={() => setDetailsModalCargo(null)}
          cargo={detailsModalCargo}
          client={clients.find(c => c.id === detailsModalCargo.clientId)}
          product={products.find(p => p.id === detailsModalCargo.productId)}
          commercialUser={users.find(u => u.id === detailsModalCargo?.createdById)}
            users={users}
          shipments={shipments}
          currentUser={currentUser}
        />
      )}

      {onSaveLoad && (
        <LoadFormModal
          isOpen={isDuplicateModalOpen}
          onClose={handleCloseDuplicateModal}
          onSave={handleSaveDuplicatedLoad}
          loadToEdit={null}
          loadToDuplicate={loadToDuplicate}
          clients={clients}
          products={products}
          currentUser={currentUser}
          users={users}
          loads={allLoads || loads}
          branches={branches}
          initialStep={1}
        />
      )}
    </>
  );
};

export default LoadHistoryPage;
