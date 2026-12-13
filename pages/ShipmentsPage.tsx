
import React, { useState, useMemo } from 'react';
import Header from '../components/Header';
import ShipmentTable from '../components/ShipmentTable';
import ShipmentStatusFilter from '../components/ShipmentStatusFilter';
import AttachmentModal from '../components/AttachmentModal';
import EditPriceModal from '../components/EditPriceModal';
import CancelShipmentModal from '../components/CancelShipmentModal';
import HistoryModal from '../components/HistoryModal';
import CadastroAnttModal from '../components/CadastroAnttModal';
import CargoDetailsModal from '../components/CargoDetailsModal';
import TransferShipmentModal from '../components/TransferShipmentModal';
import EditScheduledDateTimeModal from '../components/EditScheduledDateTimeModal';
import SwapCargoModal from '../components/SwapCargoModal';
import type { Shipment, Cargo, Client, Driver, User, ProfilePermissions, Product, Vehicle, ShipmentLock } from '../types';

import { ShipmentStatus, UserProfile, REQUIRED_DOCUMENT_MAP } from '../types';
import { can, hasFeature } from '../auth';
import { tryAcquireShipmentLock, releaseShipmentLock } from '../lib/db';
import { useEffect, useRef } from 'react';
import { StayRecord } from '../utils/toolStorage';
import type { Ticket } from '../types';

interface ShipmentsPageProps {
  shipments: Shipment[];
  cargos: Cargo[];
  clients: Client[];
  products: Product[];
  drivers: Driver[];
  vehicles: Vehicle[];
  currentUser: User;
  profilePermissions: ProfilePermissions;
  users: User[];
  onUpdateAttachment: (shipmentId: string, data: { 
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
  }) => Promise<void>;
  onAddAttachments?: (shipmentId: string, files: File[]) => Promise<void>;
  onUpdatePrice: (shipmentId: string, data: { newTotal: number, newRate?: number, newCompanyRate?: number }) => Promise<void> | void;
  onConfirmCancel: (shipmentId: string, reason: string) => Promise<void> | void;
  onUpdateAnttAndBankDetails: (shipmentId: string, data: { anttOwnerIdentifier: string; bankDetails?: string }) => Promise<void> | void;
  onTransferShipment: (shipmentId: string, newEmbarcadorId: string) => Promise<void> | void;
  onMarkArrival: (shipmentId: string) => void;
  onDeleteShipment: (shipmentId: string) => void;
  onRevertStatus: (shipmentId: string) => void;
  onUpdateScheduledDateTime: (shipmentId: string, data: { scheduledDate: string, scheduledTime?: string }) => Promise<void> | void;
  onUpdateShipmentData: (shipmentId: string, data: Partial<Shipment>) => void;
  activeLocks: ShipmentLock[];
  onModalStateChange: (isOpen: boolean) => void;
  companyLogo?: string | null;
  onDeleteAttachment?: (shipmentId: string, url: string) => Promise<void>;
  onSwapCargo: (shipmentId: string, newCargoId: string) => Promise<void> | void;
  onApproveShipment?: (shipmentId: string) => void;
  stays?: StayRecord[];
  tickets?: Ticket[];
}


// Removed local requiredDocumentMap as it is now in types.ts (REQUIRED_DOCUMENT_MAP)


const ShipmentsPage: React.FC<ShipmentsPageProps> = ({ 
  shipments, cargos, clients, products, drivers, vehicles, currentUser, 
  profilePermissions, users, onUpdateAttachment, onAddAttachments, onUpdatePrice, onConfirmCancel, 
  onUpdateAnttAndBankDetails, onTransferShipment, onMarkArrival, onDeleteShipment,
  onRevertStatus, onUpdateScheduledDateTime, onUpdateShipmentData, activeLocks, onModalStateChange,
  companyLogo, onDeleteAttachment, onSwapCargo, onApproveShipment, stays = [], tickets = []
}) => {

  const [activeStatus, setActiveStatus] = useState<ShipmentStatus | 'all'>(ShipmentStatus.AguardandoSeguradora);
  const [isAttachmentModalOpen, setAttachmentModalOpen] = useState(false);
  const [isEditPriceModalOpen, setEditPriceModalOpen] = useState(false);
  const [isCancelModalOpen, setCancelModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isCadastroAnttModalOpen, setCadastroAnttModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isEditScheduledDateTimeModalOpen, setEditScheduledDateTimeModalOpen] = useState(false);
  const [isSwapCargoModalOpen, setSwapCargoModalOpen] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);

  const [detailsModalCargo, setDetailsModalCargo] = useState<Cargo | null>(null);

  // Sync selected shipment with latest data from props
  useEffect(() => {
    if (selectedShipment) {
      const updated = shipments.find(s => s.id === selectedShipment.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(selectedShipment)) {
        setSelectedShipment(updated);
      }
    }
  }, [shipments, selectedShipment]);

  useEffect(() => {
    // Locking heartbeat and beforeunload logic removed per user request
  }, []);

  useEffect(() => {
    const isAnyOpen = isAttachmentModalOpen || isEditPriceModalOpen || isCancelModalOpen || 
                      isHistoryModalOpen || isCadastroAnttModalOpen || isTransferModalOpen || 
                      isEditScheduledDateTimeModalOpen || isSwapCargoModalOpen || !!detailsModalCargo;
    onModalStateChange(isAnyOpen);
  }, [isAttachmentModalOpen, isEditPriceModalOpen, isCancelModalOpen, isHistoryModalOpen, 
      isCadastroAnttModalOpen, isTransferModalOpen, isEditScheduledDateTimeModalOpen, isSwapCargoModalOpen, detailsModalCargo, onModalStateChange]);



  const isFiscalOrAllowedUser = Boolean(currentUser && (
    currentUser.profile === UserProfile.Fiscal ||
    ['USR-006', 'USR-119', 'USR-126'].includes(currentUser.id) ||
    ['financeiro@rodochagas.com', 'cadastro@rodochagas.com.br', 'belbalduino@outlook.com'].includes(currentUser.email?.toLowerCase())
  ));

  const canUpdate = can('update', currentUser, 'shipments', profilePermissions) || isFiscalOrAllowedUser;
  const canDelete = can('delete', currentUser, 'shipments', profilePermissions);

  const supervisorRoles = [UserProfile.Supervisor, UserProfile.Coordenador, UserProfile.AgenciadorLider, UserProfile.AgenciadorEmbarque];
  const allowedProfilesForActions = [UserProfile.Comercial, ...supervisorRoles, UserProfile.Admin, UserProfile.Diretor, UserProfile.Fiscal];
  const canPerformSpecialActions = currentUser && (allowedProfilesForActions.includes(currentUser.profile) || isFiscalOrAllowedUser);
  
  const canEditPrice = canUpdate && canPerformSpecialActions && hasFeature(currentUser, 'shipments.edit_price', profilePermissions);
  const canCancelShipment = canPerformSpecialActions && hasFeature(currentUser, 'shipments.cancel', profilePermissions) && (canDelete || currentUser.profile === UserProfile.Fiscal || supervisorRoles.includes(currentUser.profile));
  const canTransferShipment = (canUpdate || supervisorRoles.includes(currentUser.profile)) && canPerformSpecialActions && hasFeature(currentUser, 'shipments.transfer', profilePermissions);
  const canSwapCargo = hasFeature(currentUser, 'shipments.swap_cargo', profilePermissions);
  const canRevertStatus = hasFeature(currentUser, 'shipments.revert_status', profilePermissions);
  const canApprovePending = hasFeature(currentUser, 'shipments.approve_pending', profilePermissions) || currentUser.profile === UserProfile.AgenciadorLider;
  const isClient = currentUser.profile === UserProfile.Cliente;

  const filteredShipments = useMemo(() => {
    if (activeStatus === 'all') {
      return shipments.filter(s => 
        s.status !== ShipmentStatus.Cancelado && 
        s.status !== ShipmentStatus.Finalizado
      );
    }
    return shipments.filter(shipment => shipment.status === activeStatus);
  }, [shipments, activeStatus]);
  
  const handleOpenAttachmentModal = async (shipment: Shipment) => {
    // Locking logic removed per user request
    setSelectedShipment(shipment);
    setAttachmentModalOpen(true);
  };
  
  const handleOpenCadastroAnttModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setCadastroAnttModalOpen(true);
  };

  const handleCloseAttachmentModal = () => {
    // Locking logic removed per user request
    setAttachmentModalOpen(false);
    setSelectedShipment(null);
  };

  const handleSaveAttachment = async (data: { 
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
    if (!selectedShipment) return;
    
    // We await here so that if it throws, the modal doesn't close
    await onUpdateAttachment(selectedShipment.id, data);
    handleCloseAttachmentModal();
  };
  
  const handleSaveAnttData = async (data: { anttOwnerIdentifier: string; bankDetails?: string }) => {
    if (!selectedShipment) return;
    await onUpdateAnttAndBankDetails(selectedShipment.id, data);
    setSelectedShipment(null);
  };

  const handleEditPrice = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setEditPriceModalOpen(true);
  };

  const handleCancelShipment = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setCancelModalOpen(true);
  };
  
  const handleOpenTransferModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setIsTransferModalOpen(true);
  };

  const handleSavePrice = async (data: { newTotal: number, newRate?: number, newCompanyRate?: number }) => {
    if (!selectedShipment) return;
    await onUpdatePrice(selectedShipment.id, data);
    setSelectedShipment(null);
  };

  const handleConfirmCancel = async (reason: string) => {
    if (!selectedShipment) return;
    await onConfirmCancel(selectedShipment.id, reason);
    setSelectedShipment(null);
  };
  
  const handleSaveTransfer = async (newEmbarcadorId: string) => {
    if (selectedShipment) {
      await onTransferShipment(selectedShipment.id, newEmbarcadorId);
    }
    setSelectedShipment(null);
  };

  const handleShowHistory = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setIsHistoryModalOpen(true);
  };

  const handleShowCargoDetails = (cargo: Cargo) => {
    setDetailsModalCargo(cargo);
  };

  const handleOpenSwapCargoModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setSwapCargoModalOpen(true);
  };

  const handleSwapCargo = async (shipmentId: string, newCargoId: string) => {
    await onSwapCargo(shipmentId, newCargoId);
    setSelectedShipment(null);
  };

  const canUserAdvanceStatus = (shipment: Shipment): { allowed: boolean; reason: string } => {
    const defaultResponse = { allowed: true, reason: '' };
    if (!currentUser) return { allowed: false, reason: 'Usuário não autenticado.' };

    const currentStatus = shipment.status;
    const userProfile = currentUser.profile;

    const TRANSITION_FEATURE_MAP: Partial<Record<ShipmentStatus, Parameters<typeof hasFeature>[1]>> = {
      [ShipmentStatus.Pendente]: 'shipments.transition.pendente_to_seguradora',
      [ShipmentStatus.AguardandoSeguradora]: 'shipments.transition.seguradora_to_precadastro',
      [ShipmentStatus.PreCadastro]: 'shipments.transition.precadastro_to_carregamento',
      [ShipmentStatus.AguardandoCarregamento]: 'shipments.transition.carregamento_to_nota',
      [ShipmentStatus.AguardandoNota]: 'shipments.transition.nota_to_adiantamento',
      [ShipmentStatus.AguardandoAdiantamento]: 'shipments.transition.adiantamento_to_agendamento',
      [ShipmentStatus.AguardandoAgendamento]: 'shipments.transition.agendamento_to_descarga',
      [ShipmentStatus.AguardandoDescarga]: 'shipments.transition.descarga_to_saldo',
      [ShipmentStatus.AguardandoPagamentoSaldo]: 'shipments.transition.saldo_to_finalizado',
    };

    if (currentStatus === ShipmentStatus.Pendente) {
      if (
        hasFeature(currentUser, 'shipments.transition.pendente_to_seguradora', profilePermissions) ||
        hasFeature(currentUser, 'shipments.approve_pending', profilePermissions) ||
        userProfile === UserProfile.AgenciadorLider
      ) {
        return defaultResponse;
      }
      return { allowed: false, reason: 'Embarque pendente de aprovação. Necessário aprovação prévia de supervisor, gestor GO ou diretoria.' };
    }

    if (!hasFeature(currentUser, 'shipments.advance_status', profilePermissions)) {
      return { allowed: false, reason: 'Você não tem permissão para avançar o status de embarques.' };
    }

    const transitionFeature = TRANSITION_FEATURE_MAP[currentStatus];
    if (transitionFeature && !hasFeature(currentUser, transitionFeature, profilePermissions)) {
      return { allowed: false, reason: `Você não tem permissão para avançar embarques a partir de "${currentStatus}".` };
    }

    const isFiscalOrAllowed = userProfile === UserProfile.Fiscal || isFiscalOrAllowedUser;

    // Administrador ou perfil Fiscal (e usuários autorizados) podem anexar e avançar em todos os status de embarque
    if (userProfile === UserProfile.Admin || isFiscalOrAllowed) return defaultResponse;

    if (currentStatus === ShipmentStatus.PreCadastro || currentStatus === ShipmentStatus.AguardandoSeguradora) {
        if ([UserProfile.Fiscal, UserProfile.Diretor, ...supervisorRoles].includes(userProfile)) return defaultResponse;
        return { allowed: false, reason: 'Apenas Fiscal, Diretor, Supervisor ou Admin podem avançar este status.' };
    }

    if (currentStatus === ShipmentStatus.AguardandoAdiantamento || currentStatus === ShipmentStatus.AguardandoPagamentoSaldo) {
        if ([UserProfile.Financeiro, UserProfile.Diretor, UserProfile.Fiscal, ...supervisorRoles].includes(userProfile)) return defaultResponse;
        return { allowed: false, reason: 'Apenas Financeiro, Diretor, Supervisor, Fiscal ou Admin podem avançar.' };
    }


    return defaultResponse;
  };

  return (
    <>
      <Header title="Embarques" />
      <ShipmentStatusFilter 
        shipments={shipments} 
        activeStatus={activeStatus} 
        onStatusChange={setActiveStatus}
        currentUser={currentUser}
      />

      <ShipmentTable 
        shipments={filteredShipments} 
        allShipments={shipments}
        cargos={cargos}
        drivers={drivers}
        users={users}
        vehicles={vehicles}
        onAttach={(canUpdate || isClient || isFiscalOrAllowedUser) ? handleOpenAttachmentModal : undefined}
        onAddAttachments={onAddAttachments}
        onEditPrice={canEditPrice ? handleEditPrice : undefined}
        onCancel={canCancelShipment ? handleCancelShipment : undefined}
        onTransfer={canTransferShipment ? handleOpenTransferModal : undefined}
        onShowHistory={handleShowHistory}
        onShowCargoDetails={handleShowCargoDetails}
        canUserAdvanceStatus={canUserAdvanceStatus}
        onMarkArrival={onMarkArrival}
        onDelete={onDeleteShipment}
        onRevertStatus={canRevertStatus ? onRevertStatus : undefined}
        onOpenCadastroAntt={handleOpenCadastroAnttModal}
        onOpenEditScheduledDateTime={(shipment) => {
          setSelectedShipment(shipment);
          setEditScheduledDateTimeModalOpen(true);
        }}
        onUpdatePrice={onUpdatePrice}
        onUpdateShipmentData={onUpdateShipmentData}
        currentUser={currentUser}
        activeStatus={activeStatus}
        clients={clients}
        products={products}
        companyLogo={companyLogo}
        onDeleteAttachment={onDeleteAttachment}
        onSwapCargo={canSwapCargo ? handleOpenSwapCargoModal : undefined}
        onApproveShipment={canApprovePending ? onApproveShipment : undefined}
        canApprovePending={canApprovePending}
        tickets={tickets}
      />

      {selectedShipment && (
        <AttachmentModal
          isOpen={isAttachmentModalOpen}
          onClose={handleCloseAttachmentModal}
          onSave={handleSaveAttachment}
          shipment={selectedShipment}
          cargo={cargos.find(c => c.id === selectedShipment.cargoId)}
          documentName={REQUIRED_DOCUMENT_MAP[selectedShipment.status] || 'Documento'}
          currentUser={currentUser}
          canSave={canUserAdvanceStatus(selectedShipment).allowed}
          onDeleteAttachment={onDeleteAttachment}
        />
      )}
      {selectedShipment && (
        <CadastroAnttModal
          isOpen={isCadastroAnttModalOpen}
          onClose={() => {
            setCadastroAnttModalOpen(false);
            setSelectedShipment(null);
          }}
          onSave={handleSaveAnttData}
          shipment={selectedShipment}
        />
      )}
      {selectedShipment && (
        <EditPriceModal
            isOpen={isEditPriceModalOpen}
            onClose={() => {
              setEditPriceModalOpen(false);
              setSelectedShipment(null);
            }}
            onSave={handleSavePrice}
            shipment={selectedShipment}
            cargo={cargos.find(c => c.id === selectedShipment.cargoId)}
            currentUser={currentUser}
        />
      )}
      {selectedShipment && (
        <CancelShipmentModal
            isOpen={isCancelModalOpen}
            onClose={() => {
              setCancelModalOpen(false);
              setSelectedShipment(null);
            }}
            onConfirm={handleConfirmCancel}
            shipmentId={selectedShipment.id}
        />
      )}
      {selectedShipment && (
        <HistoryModal
            isOpen={isHistoryModalOpen}
            onClose={() => {
              setIsHistoryModalOpen(false);
              setSelectedShipment(null);
            }}
            history={selectedShipment.history}
            users={users}
            title={`Histórico do Embarque ${selectedShipment.id}`}
        />
      )}
      {selectedShipment && (
        <TransferShipmentModal
          isOpen={isTransferModalOpen}
          onClose={() => {
            setIsTransferModalOpen(false);
            setSelectedShipment(null);
          }}
          onSave={handleSaveTransfer}
          shipment={selectedShipment}
          users={users}
        />
      )}

      {selectedShipment && (
        <EditScheduledDateTimeModal
          isOpen={isEditScheduledDateTimeModalOpen}
          onClose={() => {
            setEditScheduledDateTimeModalOpen(false);
            setSelectedShipment(null);
          }}
          onSave={async (data) => {
            await onUpdateScheduledDateTime(selectedShipment.id, data);
            setSelectedShipment(null);
          }}
          shipment={selectedShipment}
        />
      )}

      {detailsModalCargo && (
          <CargoDetailsModal
            isOpen={!!detailsModalCargo}
            onClose={() => setDetailsModalCargo(null)}
            cargo={detailsModalCargo}
            client={clients.find(c => c.id === detailsModalCargo.clientId)}
            product={products.find(p => p.id === detailsModalCargo.productId)}
            commercialUser={users.find(u => u.id === detailsModalCargo.createdById)}
            stays={stays}
            shipments={shipments}
            currentUser={currentUser}
          />
      )}

      {selectedShipment && (
        <SwapCargoModal
          isOpen={isSwapCargoModalOpen}
          onClose={() => {
            setSwapCargoModalOpen(false);
            setSelectedShipment(null);
          }}
          onConfirm={handleSwapCargo}
          shipment={selectedShipment}
          cargos={cargos}
          clients={clients}
          products={products}
          shipments={shipments}
        />
      )}
    </>
  );
};

export default ShipmentsPage;
