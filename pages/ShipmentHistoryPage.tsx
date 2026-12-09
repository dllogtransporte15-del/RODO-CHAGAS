
import React, { useState, useMemo, useEffect } from 'react';
import Header from '../components/Header';
import ShipmentTable from '../components/ShipmentTable';
import ShipmentHistoryFilter from '../components/ShipmentHistoryFilter';
import HistoryModal from '../components/HistoryModal';
import AttachmentModal from '../components/AttachmentModal';
import CargoDetailsModal from '../components/CargoDetailsModal';
import CancellationReasonChart from '../components/CancellationReasonChart';
import type { Shipment, Cargo, User, Product, Client, Vehicle, Driver } from '../types';
import { ShipmentStatus } from '../types';
import { StayRecord } from '../utils/toolStorage';

interface ShipmentHistoryPageProps {
  shipments: Shipment[];
  cargos: Cargo[];
  drivers: Driver[];
  users: User[];
  currentUser: User;
  clients: Client[];
  products: Product[];
  vehicles: Vehicle[];
  onDeleteShipment: (shipmentId: string) => void;
  onRevertStatus?: (shipmentId: string) => void;
  onDeleteAttachment?: (shipmentId: string, url: string) => Promise<void>;
  onUpdatePrice?: (shipmentId: string, data: { newTotal: number, newRate?: number, newCompanyRate?: number }) => void;
  stays?: StayRecord[];
}

const ShipmentHistoryPage: React.FC<ShipmentHistoryPageProps> = ({ shipments, cargos, drivers, users, currentUser, clients, products, vehicles, onDeleteShipment, onRevertStatus, onDeleteAttachment, onUpdatePrice, stays = [] }) => {
  const [activeStatus, setActiveStatus] = useState<ShipmentStatus>(ShipmentStatus.Finalizado);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isAttachmentModalOpen, setAttachmentModalOpen] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [detailsModalCargo, setDetailsModalCargo] = useState<Cargo | null>(null);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [marginOperator, setMarginOperator] = useState<'>' | '<' | ''>('');
  const [marginValue, setMarginValue] = useState<string>('');
  const [idSearch, setIdSearch] = useState<string>('');
  const [filterPlate, setFilterPlate] = useState<string[]>([]);
  const [filterName, setFilterName] = useState<string[]>([]);
  const [filterOrigin, setFilterOrigin] = useState<string[]>([]);
  const [filterDest, setFilterDest] = useState<string[]>([]);
  const [filterClient, setFilterClient] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<string>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const cargoMap = useMemo(() => new Map(cargos.map(c => [c.id, c])), [cargos]);
  const clientMap = useMemo(() => new Map(clients.map(c => [c.id, c.nomeFantasia || 'N/A'])), [clients]);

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

  // Sync selected shipment with latest data from props
  useEffect(() => {
    if (selectedShipment) {
      const updated = shipments.find(s => s.id === selectedShipment.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(selectedShipment)) {
        setSelectedShipment(updated);
      }
    }
  }, [shipments, selectedShipment]);

  const filteredShipments = useMemo(() => {
    const normalizedSearch = idSearch.trim().toLowerCase().replace(/^#/, '');
    return shipments.filter(shipment => {
        if (shipment.status !== activeStatus) return false;
        const cargo = cargoMap.get(shipment.cargoId);

        if (normalizedSearch) {
            const matchesShipmentId = shipment.id.toLowerCase().includes(normalizedSearch);
            const matchesCargoSeq = cargo?.sequenceId ? String(cargo.sequenceId).toLowerCase().includes(normalizedSearch) : false;
            if (!matchesShipmentId && !matchesCargoSeq) return false;
        }

        if (startDate && shipment.scheduledDate < startDate) return false;
        if (endDate && shipment.scheduledDate > endDate) return false;

        if (marginOperator && marginValue !== '') {
            const margin = calculateMargin(shipment);
            const val = parseFloat(marginValue);
            if (marginOperator === '>' && !(margin > val)) return false;
            if (marginOperator === '<' && !(margin < val)) return false;
        }

        if (filterPlate.length > 0 && !filterPlate.includes(shipment.horsePlate)) return false;
        if (filterName.length > 0 && !filterName.includes(shipment.driverName)) return false;
        if (filterOrigin.length > 0 && !filterOrigin.includes(cargo?.origin || '')) return false;
        if (filterDest.length > 0 && !filterDest.includes(cargo?.destination || '')) return false;
        if (filterClient.length > 0 && !filterClient.includes(clientMap.get(cargo?.clientId || '') || 'N/A')) return false;

        return true;
    });
  }, [shipments, activeStatus, idSearch, startDate, endDate, marginOperator, marginValue, filterPlate, filterName, filterOrigin, filterDest, filterClient, cargoMap, clientMap]);

  const handleClearAllFilters = () => {
    setIdSearch('');
    setStartDate('');
    setEndDate('');
    setMarginOperator('');
    setMarginValue('');
    setFilterPlate([]);
    setFilterName([]);
    setFilterOrigin([]);
    setFilterDest([]);
    setFilterClient([]);
    setSortKey('default');
    setSortDir('desc');
  };

  const cancellationReasonData = useMemo(() => {
    const cancelledShipments = shipments.filter(s => s.status === ShipmentStatus.Cancelado);
    const counts: Record<string, number> = {};
    
    cancelledShipments.forEach(s => {
      const reason = s.cancellationReason || 'Não informado';
      counts[reason] = (counts[reason] || 0) + 1;
    });

    const colors = [
      'bg-red-500', 
      'bg-orange-500', 
      'bg-yellow-500', 
      'bg-blue-500', 
      'bg-emerald-500', 
      'bg-purple-500',
      'bg-pink-500',
      'bg-indigo-500'
    ];

    const sorted = Object.entries(counts)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);

    // Limit to top 5 and group others
    if (sorted.length > 5) {
      const top5 = sorted.slice(0, 5);
      const othersValue = sorted.slice(5).reduce((sum, item) => sum + item.value, 0);
      top5.push({ label: 'Outros', value: othersValue });
      return top5.map((item, i) => ({ ...item, color: colors[i % colors.length] }));
    }

    return sorted.map((item, i) => ({ ...item, color: colors[i % colors.length] }));
  }, [shipments]);

  const handleShowHistory = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setIsHistoryModalOpen(true);
  };
  
  const handleOpenAttachmentModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setAttachmentModalOpen(true);
  };
  
  const handleDummySave = async (data: { 
    filesToAttach: { [key: string]: File[] }, 
    bankDetails?: string, 
    loadedTonnage?: number, 
    advancePercentage?: number, 
    advanceValue?: number,
    tollValue?: number, 
    balanceToReceiveValue?: number,
    discountValue?: number,
    netBalanceValue?: number,
    unloadedTonnage?: number,
    route?: string 
  }) => {
    // This is a read-only page, but the modal needs a function
    setAttachmentModalOpen(false);
  };

  const handleShowCargoDetails = (cargo: Cargo) => {
    setDetailsModalCargo(cargo);
  };

  return (
    <>
      <Header title="Histórico de Embarques">
        <CancellationReasonChart data={cancellationReasonData} />
      </Header>
      <ShipmentHistoryFilter 
        shipments={shipments} 
        cargos={cargos}
        clients={clients}
        filteredCount={filteredShipments.length}
        activeStatus={activeStatus} 
        onStatusChange={setActiveStatus}
        idSearch={idSearch}
        onIdSearchChange={setIdSearch}
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        marginOperator={marginOperator}
        onMarginOperatorChange={setMarginOperator}
        marginValue={marginValue}
        onMarginValueChange={setMarginValue}
        filterPlate={filterPlate}
        onFilterPlateChange={setFilterPlate}
        filterName={filterName}
        onFilterNameChange={setFilterName}
        filterOrigin={filterOrigin}
        onFilterOriginChange={setFilterOrigin}
        filterDest={filterDest}
        onFilterDestChange={setFilterDest}
        filterClient={filterClient}
        onFilterClientChange={setFilterClient}
        sortKey={sortKey}
        onSortKeyChange={setSortKey}
        sortDir={sortDir}
        onSortDirChange={setSortDir}
        onClearAll={handleClearAllFilters}
        stays={stays}
        currentUser={currentUser}
      />
      <ShipmentTable 
        shipments={filteredShipments} 
        cargos={cargos}
        drivers={drivers}
        users={users}
        vehicles={vehicles}
        onShowHistory={handleShowHistory}
        onAttach={handleOpenAttachmentModal} // Allow viewing attachments
        onShowCargoDetails={handleShowCargoDetails}
        onDelete={onDeleteShipment}
        onRevertStatus={onRevertStatus}
        currentUser={currentUser}
        activeStatus={activeStatus}
        clients={clients}
        products={products}
        companyLogo={null} // History doesn't typically need PDF generation but the prop is required
        onDeleteAttachment={onDeleteAttachment}
        onUpdatePrice={onUpdatePrice}
        hideFilters
        externalSortKey={sortKey}
        externalSortDir={sortDir}
      />
      {selectedShipment && (
        <HistoryModal
            isOpen={isHistoryModalOpen}
            onClose={() => setIsHistoryModalOpen(false)}
            history={selectedShipment.history}
            users={users}
            title={`Histórico do Embarque ${selectedShipment.id}`}
        />
      )}
      {selectedShipment && (
        <AttachmentModal
            isOpen={isAttachmentModalOpen}
            onClose={() => setAttachmentModalOpen(false)}
            onSave={handleDummySave} // No saving on this page
            shipment={selectedShipment}
            cargo={cargos.find(c => c.id === selectedShipment.cargoId)}
            documentName="Documento"
            currentUser={currentUser}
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
            stays={stays}
            shipments={shipments}
            currentUser={currentUser}
          />
      )}
    </>
  );
};

export default ShipmentHistoryPage;
