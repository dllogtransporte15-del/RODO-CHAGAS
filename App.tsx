
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './supabase';
import { useDatabase } from './hooks/useDatabase';
import type { Client, Owner, Driver, Vehicle, Product, Cargo, Shipment, User, Page, ProfilePermissions, HistoryLog, Ticket, TicketHistory, ShipmentLock, Branch, FreightOffer } from './types';
import { CargoStatus, ShipmentStatus, UserProfile, TicketStatus, TicketPriority, DriverClassification, VehicleSetType, VehicleBodyType, REQUIRED_DOCUMENT_MAP, OwnerType, FreightOfferStatus, FreightPricingType, DailyScheduleType } from './types';
import { formatId } from './utils';
import { extractCteNumbersFromShipmentFiles } from './utils/ctePdfExtractor';
import { formatCPF } from './utils/formatters';
import { INITIAL_PERMISSIONS, can, hasFeature, canAccessFinancialModule } from './auth';
import { useToast } from './hooks/useToast';

// Page Imports
import DashboardPage from './pages/DashboardPage';
import LoginPage from './pages/LoginPage';
import LoadsPage from './pages/LoadsPage';
import ShipmentsPage from './pages/ShipmentsPage';
import OperationalLoadsPage from './pages/OperationalLoadsPage';

// Lazy-loaded Pages (Code Splitting)
const ClientsPage = React.lazy(() => import('./pages/ClientsPage'));
const OwnersPage = React.lazy(() => import('./pages/OwnersPage'));
const DriversPage = React.lazy(() => import('./pages/DriversPage'));
const VehiclesPage = React.lazy(() => import('./pages/VehiclesPage'));
const ProductsPage = React.lazy(() => import('./pages/ProductsPage'));
const ShippersReceiversPage = React.lazy(() => import('./pages/ShippersReceiversPage'));
const OperationalMapPage = React.lazy(() => import('./pages/OperationalMapPage'));
const FinancialPage = React.lazy(() => import('./pages/FinancialPage').then(m => ({ default: m.FinancialPage })));
const WhatsAppManagementPage = React.lazy(() => import('./pages/WhatsAppManagementPage'));
const CorporateEmailPage = React.lazy(() => import('./pages/CorporateEmailPage').then(m => ({ default: m.CorporateEmailPage })));
const WebmailWindowPage = React.lazy(() => import('./pages/WebmailWindowPage').then(m => ({ default: m.WebmailWindowPage })));
const ReportsPage = React.lazy(() => import('./pages/ReportsPage'));
const UsersPage = React.lazy(() => import('./pages/UsersPage'));
const AppearancePage = React.lazy(() => import('./pages/AppearancePage'));
const ShipmentHistoryPage = React.lazy(() => import('./pages/ShipmentHistoryPage'));
const LoadHistoryPage = React.lazy(() => import('./pages/LoadHistoryPage'));
const LayoverCalculatorPage = React.lazy(() => import('./pages/LayoverCalculatorPage'));
const FreightQuotePage = React.lazy(() => import('./pages/FreightQuotePage'));
const ToolsHistoryPage = React.lazy(() => import('./pages/ToolsHistoryPage'));
const OperationalIntelligencePage = React.lazy(() => import('./pages/OperationalIntelligencePage'));
const FreightOffersHistoryPage = React.lazy(() => import('./pages/FreightOffersHistoryPage'));
const BranchesPage = React.lazy(() => import('./pages/BranchesPage'));
const SystemMonitorPage = React.lazy(() => import('./pages/SystemMonitorPage'));
const DownloadAppPage = React.lazy(() => import('./pages/DownloadAppPage'));

// Component Imports
import TopNavBar from './components/TopNavBar';
import TicketModal from './components/TicketModal';
import PasswordChangeModal from './components/PasswordChangeModal';
import SelectEmbarcadorModal from './components/SelectEmbarcadorModal';
import SystemUpdateModal from './components/SystemUpdateModal';
import { shouldShowUpdateModal } from './utils/systemUpdates';
import { dispatchShipmentStatusTransitionWhatsApp } from './services/shipmentWhatsAppAutomation';
import { dispatchShipmentStatusTransitionEmail } from './services/shipmentEmailAutomation';

import {
  upsertClient, upsertOwner, upsertDriver, upsertVehicle, upsertCargo, insertCargo,
  upsertShipment, insertShipment, getNextShipmentIdentifiers, upsertUser, upsertTicket, saveProfilePermissions,
  upsertManyDrivers, upsertManyVehicles, upsertManyShipments, upsertManyCargos,
  uploadShipmentAttachment, getShipmentAttachmentUrl,
  saveAppSettings,
  deleteCargo, deleteShipment, deleteUser, upsertProduct, deleteProduct,
  deleteClient, deleteOwner, deleteDriver, deleteVehicle,
  tryAcquireShipmentLock, releaseShipmentLock, toUser,
  deleteShipmentAttachmentFromStorage, upsertBranch, deleteBranch, deleteTicket,
  upsertFreightOffer, deleteFreightOffer, fetchFreightOffers,
  recordUserAccess,
} from './lib/db';

const RODOCHAGAS_LOGO_BASE64 = "data:image/png;base64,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";


const FIELD_TRANSLATIONS: Record<string, string> = {
  // Cargo fields
  clientId: 'Cliente',
  productId: 'Produto',
  origin: 'Origem',
  originMapLink: 'Link do Mapa (Origem)',
  destination: 'Destino',
  destinationMapLink: 'Link do Mapa (Destino)',
  totalVolume: 'Volume Total',
  scheduledVolume: 'Volume Agendado',
  loadedVolume: 'Volume Carregado',
  companyFreightValuePerTon: 'Frete Empresa (p/ Ton)',
  driverFreightValuePerTon: 'Frete Motorista (p/ Ton)',
  hasIcms: 'Incide ICMS',
  icmsPercentage: '% ICMS',
  requiresScheduling: 'Exige Agendamento',
  type: 'Tipo de Carga',
  status: 'Status da Carga',
  createdById: 'Comercial Responsável',
  freightLegs: 'Trechos de Frete',
  dailySchedule: 'Agenda Diária',
  originCoords: 'Coordenadas de Origem',
  destinationCoords: 'Coordenadas de Destino',

  // Shipment fields
  driverId: 'Motorista',
  driverCpf: 'CPF do Motorista',
  anttOwnerIdentifier: 'CPF/CNPJ Titular ANTT',
  bankDetails: 'Dados Bancários',
  embarcadorId: 'Embarcador',
  horsePlate: 'Placa Cavalo',
  trailer1Plate: 'Placa Carreta 1',
  trailer2Plate: 'Placa Carreta 2',
  trailer3Plate: 'Placa Carreta 3',
  shipmentTonnage: 'Toneladas do Embarque',
  driverFreightValue: 'Valor Frete Motorista',
  vehicleSetType: 'Tipo de Veículo',
  vehicleBodyType: 'Tipo de Carroceria',
};

interface NewShipmentRequestData extends Omit<Shipment, 'id' | 'orderId' | 'status' | 'documents' | 'history' | 'createdAt' | 'createdById' | 'statusHistory'> {
  driverCnh?: string;
  vehicleSetType?: VehicleSetType;
  vehicleBodyType?: VehicleBodyType;
  filesToAttach?: File[];
  status?: ShipmentStatus;
}

import { useAuthSession } from './hooks/useAuthSession';
import { useDriverTracking } from './hooks/useDriverTracking';

const App: React.FC = () => {
  const {
    currentUser,
    setCurrentUser,
    isAuthChecking,
    handleLogin,
    handleLogout
  } = useAuthSession();

  const location = useLocation();
  const navigate = useNavigate();
  const currentPage = (location.pathname === '/' ? (currentUser?.profile === UserProfile.Motorista ? 'operational-loads' : 'dashboard') : location.pathname.substring(1)) as Page;
  const setCurrentPage = (page: Page) => navigate(`/${page}`);

  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [isAnyModalOpen, setIsAnyModalOpen] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [offerToConvert, setOfferToConvert] = useState<FreightOffer | null>(null);
  const [isSelectEmbarcadorModalOpen, setIsSelectEmbarcadorModalOpen] = useState(false);
  const [selectedCargoForRequest, setSelectedCargoForRequest] = useState<Cargo | null>(null);
  const [isSystemUpdateModalOpen, setIsSystemUpdateModalOpen] = useState(false);

  // Exibe o informativo de novidades no primeiro acesso após cada versão
  useEffect(() => {
    if (currentUser?.id && shouldShowUpdateModal(currentUser.id)) {
      setIsSystemUpdateModalOpen(true);
    }
  }, [currentUser?.id]);
  
  // Use custom hook for all database-related state and logic
  const {
    clients, setClients,
    owners, setOwners,
    drivers, setDrivers,
    vehicles, setVehicles,
    products, setProducts,
    cargos, setCargos,
    shipments, setShipments,
    users, setUsers,
    tickets, setTickets,
    activeLocks, setActiveLocks,
    profilePermissions, setProfilePermissions,
    isLoading, loadError,
    companyLogo, setCompanyLogo,
    themeImage, setThemeImage,
    nextIds, setNextIds,
    isAnyModalActiveRef,
    branches, setBranches,
    stays, setStays,
    freightOffers, setFreightOffers,
    recordRecentShipmentUpdate,
    autoClosedCargosInfo,
  } = useDatabase(currentUser);

  const { showToast } = useToast();

  useEffect(() => {
    if (autoClosedCargosInfo && autoClosedCargosInfo.count > 0) {
      showToast(
        `${autoClosedCargosInfo.count} carga(s) finalizada(s) automaticamente por completar 30 dias sem programação.`,
        'info'
      );
    }
  }, [autoClosedCargosInfo, showToast]);

  const isAnyModalActive = isAnyModalOpen;
  
  // Sincronização de modais para supressão de real-time
  useEffect(() => {
    isAnyModalActiveRef.current = isAnyModalActive;
  }, [isAnyModalActive, isAnyModalActiveRef]);

  // Gestão de Tema: Fundo Escuro vs Fundo Claro
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('rodochagas_theme_mode');
      return (saved === 'light' || saved === 'dark') ? saved : 'dark';
    } catch {
      return 'dark';
    }
  });

  const handleSaveThemeMode = useCallback((mode: 'dark' | 'light') => {
    setThemeMode(mode);
    try {
      localStorage.setItem('rodochagas_theme_mode', mode);
    } catch (e) {}
    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
  }, []);

  const toggleThemeMode = useCallback(() => {
    handleSaveThemeMode(themeMode === 'dark' ? 'light' : 'dark');
  }, [themeMode, handleSaveThemeMode]);

  useEffect(() => {
    handleSaveThemeMode(themeMode);
  }, []);

  // Atualizações do PWA são controladas de forma segura via ReloadPrompt (sem reload forçado no mobile/iOS)

  // Hook isolado para rastreamento GPS e presença do motorista em tempo real
  useDriverTracking(currentUser);

  // Controle de PWA (Instalação)
  useEffect(() => {
    const isPwaEnabled = profilePermissions?.system_settings?.pwa_enabled !== false;
    
    // Prevent beforeinstallprompt if disabled
    const handleBeforeInstallPrompt = (e: any) => {
      if (!isPwaEnabled) {
        e.preventDefault();
      }
    };
    
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    
    // Manipulate manifest link
    let manifestLink = document.querySelector("link[rel='manifest']") as HTMLLinkElement | null;
    if (!isPwaEnabled) {
      if (manifestLink) {
        manifestLink.setAttribute('data-href', manifestLink.href);
        manifestLink.removeAttribute('href');
      }
    } else {
      if (manifestLink && manifestLink.hasAttribute('data-href')) {
        manifestLink.href = manifestLink.getAttribute('data-href') as string;
      }
    }
    
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, [profilePermissions?.system_settings?.pwa_enabled]);

  // Persistência de sessão por janela/aba (expira ao fechar)
  useEffect(() => {
    if (currentUser) {
      sessionStorage.setItem('rodochagas_currentUser', JSON.stringify(currentUser));
      sessionStorage.setItem('rodo_user_email', currentUser.email);
    } else {
      sessionStorage.removeItem('rodochagas_currentUser');
      sessionStorage.removeItem('rodo_user_email');
    }
    // Garante que o localStorage nunca mantenha a credencial após fechar o navegador
    try {
      localStorage.removeItem('rodochagas_currentUser');
      localStorage.removeItem('rodo_user_email');
    } catch {}
  }, [currentUser]);

  // Removido persistência local da rota, agora controlada pela URL

  // UI Effects (Branding & Theme)
  useEffect(() => {
    if (companyLogo) {
      localStorage.setItem('rodochagas_companyLogo', companyLogo);
      const link = (document.querySelector("link[rel*='icon']") as HTMLLinkElement) || document.createElement('link');
      link.type = 'image/x-icon';
      link.rel = 'shortcut icon';
      link.href = companyLogo;
      if (!document.querySelector("link[rel*='icon']")) {
        document.getElementsByTagName('head')[0].appendChild(link);
      }
    }
  }, [companyLogo]);

  // Notification Sound Generator using Web Audio API
  const playNotificationSound = useCallback(() => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playNote = (delay: number, frequency: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(frequency, audioCtx.currentTime + delay);
        
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + duration);
        
        osc.start(audioCtx.currentTime + delay);
        osc.stop(audioCtx.currentTime + delay + duration);
      };
      
      playNote(0, 587.33, 0.15); // D5
      playNote(0.15, 880, 0.3);   // A5
    } catch (e) {
      console.warn("Web Audio API not supported or blocked by user interaction policy", e);
    }
  }, []);

  // Notifications in document title (bell in tab) and sound alert
  const lastPendingCountRef = useRef(0);
  useEffect(() => {
    if (!currentUser || !freightOffers) {
      document.title = "Rodochagas Logística";
      return;
    }

    const isAllowedProfile = 
      currentUser.profile === UserProfile.Admin ||
      currentUser.profile === UserProfile.Diretor ||
      currentUser.profile === UserProfile.Comercial ||
      currentUser.profile === UserProfile.Supervisor ||
      currentUser.profile === UserProfile.Cliente;

    if (!isAllowedProfile) {
      document.title = "Rodochagas Logística";
      lastPendingCountRef.current = 0;
      return;
    }

    const isClient = currentUser.profile === UserProfile.Cliente;
    
    // Filter offers relevant to the logged-in user's pending actions (Aguardando preço, Contraproposta, ou Aceita sem carga gerada)
    const relevantOffers = freightOffers.filter(offer => {
      // Se a oferta foi aceita, verifica se já existe carga gerada para ela no passado ou presente
      if (offer.status === FreightOfferStatus.Aceita || offer.status === FreightOfferStatus.ContrapropostaAceita) {
        const hasCargo = (offer.cargoId && cargos.some(c => c.id === offer.cargoId)) ||
          cargos.some(c => 
            c.clientId === offer.clientId &&
            c.productId === offer.productId &&
            c.origin === offer.origin &&
            c.destination === offer.destination
          );
        // Se já existe carga gerada/vinculada no passado, desativa a notificação para esta oferta aceita
        if (hasCargo) return false;
      }

      if (isClient) {
        // Client side: waiting for carrier to send initial price, pending offer, or accepted without load
        return offer.clientId === currentUser.clientId && (
          offer.status === FreightOfferStatus.AguardandoPreco ||
          offer.status === FreightOfferStatus.Pendente ||
          offer.status === FreightOfferStatus.Aceita ||
          offer.status === FreightOfferStatus.ContrapropostaAceita
        );
      } else {
        // Carrier/Internal side: pending offers, waiting to send price, counter-offer pending approval, or accepted without load
        return !offer.driverId && (
          offer.status === FreightOfferStatus.AguardandoPreco ||
          offer.status === FreightOfferStatus.Pendente ||
          offer.status === FreightOfferStatus.Contraproposta ||
          offer.status === FreightOfferStatus.Aceita ||
          offer.status === FreightOfferStatus.ContrapropostaAceita
        );
      }
    });

    const pendingCount = relevantOffers.length;

    // Update document title with a bell emoji and count
    if (pendingCount > 0) {
      document.title = `🔔 (${pendingCount}) Rodochagas Logística`;
    } else {
      document.title = "Rodochagas Logística";
    }

    // Play notification sound
    if (pendingCount > 0) {
      // Play immediately if count increased
      if (pendingCount > lastPendingCountRef.current) {
        playNotificationSound();
      }
      
      // Setup periodic reminder sound every 60 seconds
      const intervalId = setInterval(() => {
        playNotificationSound();
      }, 60000);

      lastPendingCountRef.current = pendingCount;
      return () => clearInterval(intervalId);
    } else {
      lastPendingCountRef.current = 0;
    }
  }, [freightOffers, cargos, currentUser, playNotificationSound]);

  useEffect(() => {
    if (themeImage) {
      localStorage.setItem('rodochagas_themeImage', themeImage);
      document.body.style.backgroundImage = `url(${themeImage})`;
      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center';
      document.body.style.backgroundAttachment = 'fixed';
    } else {
      document.body.style.backgroundImage = '';
    }
  }, [themeImage]);

  const nextStatusMap: Partial<Record<ShipmentStatus, ShipmentStatus>> = {
    [ShipmentStatus.Pendente]: ShipmentStatus.AguardandoSeguradora,
    [ShipmentStatus.AguardandoSeguradora]: ShipmentStatus.PreCadastro,
    [ShipmentStatus.PreCadastro]: ShipmentStatus.AguardandoCarregamento,
    [ShipmentStatus.AguardandoCarregamento]: ShipmentStatus.AguardandoNota,
    [ShipmentStatus.AguardandoNota]: ShipmentStatus.AguardandoAdiantamento,
    [ShipmentStatus.AguardandoAdiantamento]: ShipmentStatus.AguardandoAgendamento,
    [ShipmentStatus.AguardandoAgendamento]: ShipmentStatus.AguardandoDescarga,
    [ShipmentStatus.AguardandoDescarga]: ShipmentStatus.AguardandoPagamentoSaldo,
    [ShipmentStatus.AguardandoPagamentoSaldo]: ShipmentStatus.Finalizado,
  };

  const prevStatusMap: Partial<Record<ShipmentStatus, ShipmentStatus>> = {
    [ShipmentStatus.Finalizado]: ShipmentStatus.AguardandoPagamentoSaldo,
    [ShipmentStatus.AguardandoPagamentoSaldo]: ShipmentStatus.AguardandoDescarga,
    [ShipmentStatus.AguardandoDescarga]: ShipmentStatus.AguardandoAgendamento,
    [ShipmentStatus.AguardandoAgendamento]: ShipmentStatus.AguardandoAdiantamento,
    [ShipmentStatus.AguardandoAdiantamento]: ShipmentStatus.AguardandoNota,
    [ShipmentStatus.AguardandoNota]: ShipmentStatus.AguardandoCarregamento,
    [ShipmentStatus.AguardandoCarregamento]: ShipmentStatus.PreCadastro,
    [ShipmentStatus.PreCadastro]: ShipmentStatus.AguardandoSeguradora,
    [ShipmentStatus.AguardandoSeguradora]: ShipmentStatus.Pendente,
  };

  const hasDriverEffectiveShipment = (
    driverName?: string, 
    driverCpf?: string, 
    excludeShipmentId?: string,
    currentShipments: Shipment[] = shipments
  ): boolean => {
    const cleanCurrentCpf = driverCpf ? driverCpf.replace(/\D/g, '') : '';
    const cleanCurrentName = driverName ? driverName.trim().toLowerCase() : '';

    if (!cleanCurrentCpf && !cleanCurrentName) return false;

    const effectiveStatuses = [
      ShipmentStatus.AguardandoNota,
      ShipmentStatus.AguardandoAdiantamento,
      ShipmentStatus.AguardandoAgendamento,
      ShipmentStatus.AguardandoDescarga,
      ShipmentStatus.AguardandoPagamentoSaldo,
      ShipmentStatus.Finalizado,
    ];

    return currentShipments.some(s => {
      if (s.id === excludeShipmentId) return false;
      if (s.status === ShipmentStatus.Cancelado) return false;

      const sCpf = s.driverCpf ? s.driverCpf.replace(/\D/g, '') : '';
      const sName = s.driverName ? s.driverName.trim().toLowerCase() : '';

      const isSameDriver = (cleanCurrentCpf && sCpf && cleanCurrentCpf === sCpf) || 
                           (cleanCurrentName && sName && cleanCurrentName === sName);

      if (!isSameDriver) return false;

      const isEffectiveStatus = effectiveStatuses.includes(s.status);
      const hasEffectiveHistory = s.statusHistory?.some(h => 
        h.status === ShipmentStatus.AguardandoNota || 
        h.status === ShipmentStatus.Finalizado
      );

      return isEffectiveStatus || !!hasEffectiveHistory;
    });
  };

  // --- HISTORY LOGGING ---
  const createHistoryLog = (description: string): HistoryLog => {
    if (!currentUser) throw new Error("Ação não pode ser realizada sem um usuário logado.");
    const newLog = {
      id: `log_${nextIds.history}`,
      userId: currentUser.id,
      timestamp: new Date().toISOString(),
      description: `${description}`,
    };
    setNextIds((prev: any) => ({...prev, history: prev.history + 1}));
    return newLog;
  };

  const handlePasswordChange = async (newPassword: string, currentPassword: string) => {
    if (!currentUser) return;
    
    try {
      // 1. Atualiza no Banco de Dados
      let data, dbError;
      
      if (currentUser.isFirstSetup) {
         // Primeira vez configurando a senha (motorista)
         const result = await supabase.from('app_users').upsert({
           id: currentUser.id,
           name: currentUser.name,
           email: currentUser.email,
           profile: currentUser.profile,
           active: currentUser.active,
           password: newPassword,
           require_password_change: false,
           password_updated_at: new Date().toISOString()
         }).select();
         data = result.data;
         dbError = result.error;
      } else {
          // Atualização de senha padrão
          const result = await supabase
            .from('app_users')
            .update({ 
              password: newPassword,
              require_password_change: false,
              password_updated_at: new Date().toISOString()
            })
            .eq('id', currentUser.id)
            .eq('password', currentPassword)
            .select();
          data = result.data;
          dbError = result.error;
      }
      
      if (dbError || !data || data.length === 0) {
        console.error('Erro ao atualizar senha no Banco:', dbError || 'Nenhuma linha afetada (senha incorreta)');
        throw new Error('A senha atual está incorreta ou houve um erro no banco.');
      }

      // Atualiza estado local
      const updatedUser: User = {
        ...currentUser, 
        password: newPassword, 
        requirePasswordChange: false,
        passwordUpdatedAt: data[0].password_updated_at
      };
      
      setCurrentUser(updatedUser);
      setUsers(prev => prev.map(u => u.id === updatedUser.id ? updatedUser : u));
      
      showToast('Senha atualizada com sucesso no sistema! Próxima atualização em 30 dias.', 'success');
    } catch (err: any) {
      console.error('Erro geral no handlePasswordChange:', err);
      throw err;
    }
  };

  const handleSavePermissions = async (newPermissions: ProfilePermissions) => {
    setProfilePermissions(newPermissions);
    try {
      await saveProfilePermissions(newPermissions);
    } catch (err) {
      console.error('Erro ao salvar permissões:', err);
    }
    showToast("Permissões salvas com sucesso!", 'success');
  };
  
  const handleSaveLogo = async (logo: string) => {
    setCompanyLogo(logo || null);
    try {
      await saveAppSettings({ company_logo: logo || null });
    } catch (err) {
      console.error('Erro ao salvar logo no Supabase:', err);
    }
    showToast("Logo da empresa atualizado com sucesso!", 'success');
  };

  const handleSaveThemeImage = async (image: string) => {
    setThemeImage(image || null);
    try {
      await saveAppSettings({ theme_image: image || null });
    } catch (err) {
      console.error('Erro ao salvar tema no Supabase:', err);
    }
    showToast("Tema de fundo atualizado com sucesso!", 'success');
  };

  const handleSaveTicket = async (ticketData: Omit<Ticket, 'id' | 'history' | 'createdAt' | 'createdById'>) => {
    if (!currentUser) return;
    const newId = formatId(nextIds.ticket, 'TCK');
    const newTicket: Ticket = {
      ...ticketData,
      id: newId,
      status: TicketStatus.Aberto,
      createdById: currentUser.id,
      createdAt: new Date().toISOString(),
      history: [{
          userId: currentUser.id,
          timestamp: new Date().toISOString(),
          comment: `Chamado criado e atribuído a ${users.find(u => u.id === ticketData.assignedToId)?.name || 'N/A'}.`
      }],
    };
    setTickets((prev: Ticket[]) => [newTicket, ...prev]);
    setNextIds((prev: any) => ({ ...prev, ticket: prev.ticket + 1 }));
    try { await upsertTicket(newTicket); } catch(err) { console.error('Erro ao salvar ticket:', err); }
  }

  const handleDeleteTicket = async (ticketId: string) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    if (window.confirm('Tem certeza que deseja excluir este chamado?')) {
      setTickets((prev: Ticket[]) => prev.filter(t => t.id !== ticketId));
      try {
        await deleteTicket(ticketId);
        showToast('Chamado excluído com sucesso.', 'success');
      } catch (err) {
        console.error('Erro ao excluir ticket:', err);
        showToast('Erro ao excluir chamado.', 'error');
      }
    }
  };

  const handleUpdateTicket = async (ticketId: string, newStatus: TicketStatus, comment: string) => {
    if (!currentUser) return;
    
    const ticketToUpdate = tickets.find(t => t.id === ticketId);
    if (!ticketToUpdate) return;

    const oldStatus = ticketToUpdate.status;
    let finalComment = comment.trim();
    if (!finalComment) {
      finalComment = newStatus === TicketStatus.Resolvido
        ? 'Chamado marcado como resolvido.'
        : `Status alterado para ${newStatus}.`;
    }

    const newHistoryEntry: TicketHistory = {
      userId: currentUser.id,
      timestamp: new Date().toISOString(),
      comment: finalComment,
      oldStatus,
      newStatus,
    };

    const updatedTicket = { 
      ...ticketToUpdate, 
      status: newStatus, 
      history: [...ticketToUpdate.history, newHistoryEntry] 
    };

    setTickets((prevTickets: Ticket[]) =>
      prevTickets.map(ticket => ticket.id === ticketId ? updatedTicket : ticket)
    );

    try {
      await upsertTicket(updatedTicket);
    } catch (err) {
      console.error('Erro ao atualizar ticket:', err);
    }
  };


  // --- DATA FILTERING BASED ON USER ---
  const visibleLoads = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.profile === UserProfile.Embarcador || currentUser.profile === UserProfile.Motorista) {
      return cargos;
    }
    if (currentUser.profile === UserProfile.Cliente && currentUser.clientId) {
      return cargos.filter(c => c.clientId === currentUser.clientId);
    }
    // Profiles that see everything
    if ([UserProfile.Admin, UserProfile.Diretor, UserProfile.Fiscal, UserProfile.Supervisor, UserProfile.AgenciadorLider].includes(currentUser.profile as UserProfile)) {
      return cargos;
    }

    // Regra de escopo restrito por equipe para Embarcador GO
    if (currentUser.profile === UserProfile.AgenciadorEmbarque) {
      const allowedTeamIds = new Set<string>([currentUser.id]);
      if (currentUser.leaderId) {
        allowedTeamIds.add(currentUser.leaderId);
        users
          .filter(u => u.leaderId === currentUser.leaderId && u.profile === UserProfile.AgenciadorEmbarque)
          .forEach(u => allowedTeamIds.add(u.id));
      }

      return cargos.filter(c => {
        if (c.createdById && allowedTeamIds.has(c.createdById)) return true;
        if (c.history?.[0]?.userId && allowedTeamIds.has(c.history[0].userId)) return true;
        if (currentUser.branchId && c.branchId === currentUser.branchId) return true;
        const hasTeamShipment = shipments.some(s => 
          s.cargoId === c.id && (
            (s.embarcadorId && allowedTeamIds.has(s.embarcadorId)) ||
            (s.createdById && allowedTeamIds.has(s.createdById))
          )
        );
        return hasTeamShipment;
      });
    }
    
    // Branch filtering for other profiles
    if (currentUser.branchId) {
      // Show data from their branch OR legacy data (no branch assigned)
      return cargos.filter(c => c.branchId === currentUser.branchId || !c.branchId);
    }

    return cargos;
  }, [currentUser, cargos, shipments, users]);

  const visibleShipments = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.profile === UserProfile.Motorista) {
      // Para motorista, o email guarda o CPF dele no objeto User criado dinamicamente no login
      // Normalizamos o CPF removendo pontuação para evitar mismatch de formato
      const driverCpfClean = (currentUser.email || '').replace(/\D/g, '');
      return shipments.filter(s => (s.driverCpf || '').replace(/\D/g, '') === driverCpfClean);
    }
    if (currentUser.profile === UserProfile.Embarcador && !hasFeature(currentUser, 'scope.view_other_sectors', profilePermissions)) {
      return shipments.filter(s => s.embarcadorId === currentUser.id);
    }
    if (currentUser.profile === UserProfile.Cliente && currentUser.clientId) {
        const clientCargoIds = new Set(
            cargos.filter(c => c.clientId === currentUser.clientId).map(c => c.id)
        );
        return shipments.filter(s => clientCargoIds.has(s.cargoId));
    }
    // Profiles that see everything (unless scope.view_other_sectors is explicitly revoked)
    if ([UserProfile.Admin, UserProfile.Diretor, UserProfile.Fiscal, UserProfile.Supervisor, UserProfile.AgenciadorLider].includes(currentUser.profile as UserProfile)) {
      if (currentUser.profile !== UserProfile.Admin && !hasFeature(currentUser, 'scope.view_other_sectors', profilePermissions)) {
        return shipments.filter(s => s.embarcadorId === currentUser.id || s.createdById === currentUser.id || (currentUser.branchId && s.branchId === currentUser.branchId));
      }
      return shipments;
    }

    // Regra de escopo restrito por equipe para Embarcador GO
    if (currentUser.profile === UserProfile.AgenciadorEmbarque) {
      const allowedTeamIds = new Set<string>([currentUser.id]);
      if (currentUser.leaderId) {
        allowedTeamIds.add(currentUser.leaderId);
        users
          .filter(u => u.leaderId === currentUser.leaderId && u.profile === UserProfile.AgenciadorEmbarque)
          .forEach(u => allowedTeamIds.add(u.id));
      }

      const teamCargoIds = new Set(
        cargos.filter(c => 
          (c.createdById && allowedTeamIds.has(c.createdById)) ||
          (c.history?.[0]?.userId && allowedTeamIds.has(c.history[0].userId)) ||
          (currentUser.branchId && c.branchId === currentUser.branchId)
        ).map(c => c.id)
      );

      return shipments.filter(s => {
        if (s.embarcadorId && allowedTeamIds.has(s.embarcadorId)) return true;
        if (s.createdById && allowedTeamIds.has(s.createdById)) return true;
        if (currentUser.branchId && s.branchId === currentUser.branchId) return true;
        // Carga de sua responsabilidade com embarque externo (Cenário B)
        if (teamCargoIds.has(s.cargoId)) return true;
        return false;
      });
    }

    // Branch filtering for other profiles
    if (currentUser.branchId) {
      // Show data from their branch OR legacy data (no branch assigned)
      return shipments.filter(s => s.branchId === currentUser.branchId || !s.branchId);
    }

    return shipments;
  }, [currentUser, shipments, cargos, users]);
  
  const visibleEmbarcadores = useMemo(() => {
    if (!currentUser) return [];
    const allEmbarcadorUsers = users.filter(u => 
      [UserProfile.Embarcador, UserProfile.AgenciadorEmbarque, UserProfile.AgenciadorLider].includes(u.profile)
    );

    if (currentUser.profile === UserProfile.Embarcador) {
        return allEmbarcadorUsers.filter(u => u.id === currentUser.id);
    }

    if (currentUser.profile === UserProfile.AgenciadorLider) {
        return allEmbarcadorUsers;
    }

    if (currentUser.profile === UserProfile.AgenciadorEmbarque) {
        if (currentUser.leaderId) {
            return allEmbarcadorUsers.filter(u => u.leaderId === currentUser.leaderId || u.id === currentUser.id);
        }
        return allEmbarcadorUsers.filter(u => u.id === currentUser.id);
    }
    
    return allEmbarcadorUsers;
  }, [currentUser, users]);


  const inProgressLoads = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    const filtered = visibleLoads.filter(c => {
      if (c.status === CargoStatus.Suspensa) {
        return currentUser?.profile !== UserProfile.Motorista;
      }
      if (c.status === CargoStatus.EmAndamento) {
        return c.dailySchedule?.some(ds => ds.date >= today);
      }
      return false;
    });

    // Para motoristas: garantir que os cargos dos embarques ativos sempre estejam incluídos,
    // mesmo que o dailySchedule da carga já tenha passado
    if (currentUser?.profile === UserProfile.Motorista) {
      const driverCpfClean = (currentUser.email || '').replace(/\D/g, '');
      const activeShipmentCargoIds = new Set(
        shipments
          .filter(s =>
            (s.driverCpf || '').replace(/\D/g, '') === driverCpfClean &&
            s.status !== ShipmentStatus.Finalizado &&
            s.status !== ShipmentStatus.Cancelado
          )
          .map(s => s.cargoId)
      );
      // Adicionar cargas faltantes (as que têm embarques ativos mas não passaram no filtro de datas)
      const filteredIds = new Set(filtered.map(c => c.id));
      const missingCargos = visibleLoads.filter(c =>
        activeShipmentCargoIds.has(c.id) && !filteredIds.has(c.id)
      );
      return [...filtered, ...missingCargos];
    }

    return filtered;
  }, [visibleLoads, currentUser, shipments]);

  const handleAcceptFreightOffer = async (offer: FreightOffer) => {
    try {
      if (offer.cargoId && offer.driverId) {
        // It's a Driver's request for a Shipment
        // We will accept it immediately and ideally open the shipment modal, but since it's hard to pass state directly,
        // we can just approve it and show a message to go to the Cargo to dispatch.
        await handleSaveFreightOffer({ ...offer, status: FreightOfferStatus.Aceita, history: [...(offer.history || []), {
          id: `log_${Date.now()}_sys`,
          userId: currentUser?.id || 'system',
          timestamp: new Date().toISOString(),
          description: `Solicitação aprovada. O embarque deve ser criado na página de Cargas Operacionais.`
        }]});
        showToast('Solicitação aprovada! Vá para Cargas Operacionais e clique em Novo Embarque para esta carga.', 'success');
        return;
      }

      // Salva a oferta imediatamente no Supabase e atualiza o estado local com os novos anexos
      await upsertFreightOffer(offer);
      setFreightOffers(prev => prev.map(o => o.id === offer.id ? offer : o));

      setOfferToConvert(offer);
      setCurrentPage('loads');
      showToast('Preenchendo dados da nova carga a partir da oferta...', 'success');
    } catch (e) {
      console.error(e);
      showToast('Erro ao abrir o formulário da carga.', 'error');
    }
  };

  const handleSaveFreightOffer = async (offerData: FreightOffer | Omit<FreightOffer, 'id' | 'createdAt'>) => {
    try {
      const isUuid = 'id' in offerData && typeof (offerData as FreightOffer).id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test((offerData as FreightOffer).id);
      const isNew = !isUuid;
      const uuid = isUuid ? (offerData as FreightOffer).id : crypto.randomUUID();

      let displayId = ('displayId' in offerData && (offerData as FreightOffer).displayId) ? (offerData as FreightOffer).displayId : '';
      if (!displayId || isNew) {
        const nextNum = nextIds.freightOffer || 1;
        displayId = formatId(nextNum, 'OFR', 2);
        setNextIds((prev: any) => ({ ...prev, freightOffer: (prev.freightOffer || nextNum) + 1 }));
      }

      const tempOffer: FreightOffer = {
        ...offerData,
        id: uuid,
        displayId: displayId,
        createdAt: ('createdAt' in offerData && offerData.createdAt) ? offerData.createdAt : new Date().toISOString(),
        history: ('history' in offerData && offerData.history?.length) ? offerData.history : [{
          id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          userId: currentUser?.id || '',
          timestamp: new Date().toISOString(),
          description: offerData.freightValuePerTon ? `Oferta criada com valor inicial de R$ ${(offerData.freightValuePerTon || 0).toFixed(2)}.` : `Oferta criada. Aguardando preço da transportadora.`
        }]
      };

      setFreightOffers(prev => {
        const exists = prev.some(o => o.id === tempOffer.id);
        if (exists) {
          return prev.map(o => o.id === tempOffer.id ? tempOffer : o);
        } else {
          return [tempOffer, ...prev];
        }
      });
      
      await upsertFreightOffer(tempOffer);
    } catch (err) {
      console.error('Erro ao salvar oferta de frete:', err);
      showToast('Erro ao atualizar oferta de frete.', 'error');
    }
  };

  const handleRequestLoadOrder = (cargo: Cargo) => {
    if (!currentUser) return;
    
    const activeShipments = shipments.filter(s => s.cargoId === cargo.id && s.status !== ShipmentStatus.Cancelado);
    const scheduled = activeShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
    const available = Math.max(0, (Number(cargo.totalVolume) || 0) - scheduled);

    if (available <= 0) {
      showToast('Esta carga não possui saldo disponível para novas solicitações.', 'warning');
      return;
    }

    // Check if the user already has a pending offer for this cargo
    const existingOffer = freightOffers.find(o => o.cargoId === cargo.id && o.driverId === currentUser.id && o.status === FreightOfferStatus.Pendente);
    if (existingOffer) {
       showToast('Você já possui uma solicitação pendente para esta carga!', 'warning');
       return;
    }
    
    setSelectedCargoForRequest(cargo);
    setIsSelectEmbarcadorModalOpen(true);
  };

  const handleConfirmRequestOrder = async (embarcadorId: string) => {
    if (!currentUser || !selectedCargoForRequest) return;
    const cargo = selectedCargoForRequest;
    
    const activeShipments = shipments.filter(s => s.cargoId === cargo.id && s.status !== ShipmentStatus.Cancelado);
    const scheduled = activeShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
    const available = Math.max(0, (Number(cargo.totalVolume) || 0) - scheduled);

    const newOffer: FreightOffer | Omit<FreightOffer, 'id' | 'createdAt'> = {
      clientId: cargo.clientId,
      origin: cargo.origin,
      originLocation: cargo.originMapLink,
      destination: cargo.destination,
      destinationLocation: cargo.destinationMapLink,
      totalTonnage: available, 
      productId: cargo.productId,
      freightValuePerTon: cargo.driverFreightValuePerTon,
      status: FreightOfferStatus.Pendente,
      driverId: currentUser.id,
      cargoId: cargo.id,
      requestedEmbarcadorId: embarcadorId,
      requestTimestamp: new Date().toISOString(),
      history: [{
        id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        userId: currentUser.id,
        timestamp: new Date().toISOString(),
        description: `Motorista ${currentUser.name} solicitou ordem de carregamento para a Carga ${cargo.sequenceId}. Saldo disponível no momento: ${available.toFixed(2)} ton.`
      }]
    };
    
    await handleSaveFreightOffer(newOffer);
    showToast('Ordem de carregamento solicitada com sucesso! Aguarde aprovação do Embarcador.', 'success');
    setIsSelectEmbarcadorModalOpen(false);
    setSelectedCargoForRequest(null);
  };

  const handleDeleteFreightOffer = async (offer: FreightOffer) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    try {
      setFreightOffers(prev => prev.filter(o => o.id !== offer.id));
      await deleteFreightOffer(offer.id);
      showToast('Oferta excluída com sucesso!', 'success');
    } catch (err) {
      console.error('Erro ao excluir oferta de frete:', err);
      showToast('Erro ao excluir oferta de frete.', 'error');
      // Refetch to undo optimistic update
      const offers = await fetchFreightOffers();
      setFreightOffers(offers);
    }
  };

  const activeLoads = useMemo(() => 
    visibleLoads.filter(c => c.status !== CargoStatus.Fechada),
    [visibleLoads]
  );

  const closedLoads = useMemo(() => 
    visibleLoads.filter(c => c.status === CargoStatus.Fechada),
    [visibleLoads]
  );

  
  // --- CRUD HANDLERS ---
  const handleCreateShipment = async (data: NewShipmentRequestData) => {
    if (!currentUser) return;
    
    let currentNextIds = { ...nextIds };
    let historyId = currentNextIds.history;
    
    const createHistoryLogLocal = (description: string): HistoryLog => {
      const newLog = {
        id: `log_${historyId}`,
        userId: currentUser.id,
        timestamp: new Date().toISOString(),
        description,
      };
      historyId++;
      return newLog;
    };

    let newDrivers = [...drivers];
    let addedDrivers: Driver[] = [];
    const cleanDataCpf = (data.driverCpf || '').replace(/\D/g, '');
    const cleanDataName = (data.driverName || '').trim().toLowerCase();
    let driverToUse = drivers.find(d => {
        const dCpfClean = (d.cpf || '').replace(/\D/g, '');
        const dNameClean = (d.name || '').trim().toLowerCase();
        const matchesCpf = cleanDataCpf && dCpfClean && cleanDataCpf === dCpfClean;
        const matchesName = cleanDataName && dNameClean && cleanDataName === dNameClean;
        return matchesCpf || matchesName;
    });
    if (!driverToUse) {
      const newDriverId = formatId(currentNextIds.driver, 'DRV');
      driverToUse = {
        id: newDriverId,
        name: data.driverName,
        cpf: data.driverCpf ? formatCPF(data.driverCpf) : '',
        cnh: data.driverCnh || '',
        phone: data.driverContact || '',
        classification: DriverClassification.Terceiro,
        active: true,
      };
      newDrivers.unshift(driverToUse);
      addedDrivers.push(driverToUse);
      currentNextIds.driver++;
    } else if (data.driverCpf && (!driverToUse.cpf || driverToUse.cpf.replace(/\D/g, '') !== cleanDataCpf)) {
      driverToUse = {
        ...driverToUse,
        cpf: formatCPF(data.driverCpf)
      };
      newDrivers = newDrivers.map(d => d.id === driverToUse!.id ? driverToUse! : d);
    }

    let newVehicles = [...vehicles];
    let addedVehicles: Vehicle[] = [];
    let newOwners = [...owners];
    let addedOwner: Owner | null = null;
    let defaultOwner = newOwners.find(o => o.name === 'PROPRIETÁRIO PADRÃO TERCEIRO');
    if (!defaultOwner) {
        const newOwnerId = formatId(currentNextIds.owner, 'OWN');
        defaultOwner = {
            id: newOwnerId,
            name: 'PROPRIETÁRIO PADRÃO TERCEIRO',
            cpfCnpj: '00.000.000/0000-00',
            type: OwnerType.PessoaJuridica,
            phone: '',
            bankDetails: ''
        };
        newOwners.unshift(defaultOwner);
        addedOwner = defaultOwner;
        currentNextIds.owner++;
    }

    const processVehicle = (plate: string, isHorse: boolean) => {
        if (!plate || !plate.trim()) return;
        let vehicle = newVehicles.find(v => v.plate.trim().toLowerCase() === plate.trim().toLowerCase());
        if (!vehicle) {
            const newVehicleId = formatId(currentNextIds.vehicle, 'VEH');
            const newVehicle: Vehicle = {
                id: newVehicleId,
                plate: plate,
                setType: isHorse ? (data.vehicleSetType || VehicleSetType.LSSimples) : VehicleSetType.LSSimples,
                bodyType: isHorse ? (data.vehicleBodyType || VehicleBodyType.Graneleiro) : VehicleBodyType.Graneleiro,
                classification: DriverClassification.Terceiro,
                ownerId: defaultOwner.id,
            };
            newVehicles.unshift(newVehicle);
            addedVehicles.push(newVehicle);
            currentNextIds.vehicle++;
        }
    };

    processVehicle(data.horsePlate, true);
    processVehicle(data.trailer1Plate || '', false);
    processVehicle(data.trailer2Plate || '', false);
    processVehicle(data.trailer3Plate || '', false);

    const prefix = currentUser?.name ? currentUser.name.substring(0, 3).toUpperCase() : 'SHP';
    // Obter identificador único livre garantido diretamente do Supabase antes do upload de anexos
    const freshIdent = await getNextShipmentIdentifiers(prefix);
    const newShipmentId = freshIdent.nextId;
    currentNextIds.shipment = Math.max(currentNextIds.shipment, freshIdent.nextNum + 1);
    
    const documentsUrlMap: { [key: string]: string[] } = {};
    const attachedFileNames: string[] = [];
    if (data.filesToAttach && data.filesToAttach.length > 0) {
      try {
        const newDocUrls = [];
        for (const file of data.filesToAttach) {
          const path = await uploadShipmentAttachment(newShipmentId, 'Arquivos Iniciais', file);
          const url = getShipmentAttachmentUrl(path);
          newDocUrls.push(url);
          attachedFileNames.push(file.name);
        }
        documentsUrlMap['Arquivos Iniciais'] = newDocUrls;
      } catch (error) {
        console.error('Erro ao fazer upload dos anexos iniciais:', error);
        showToast('Ocorreu um erro ao enviar os arquivos. O embarque foi criado, mas os arquivos não puderam ser salvos.', 'warning');
      }
    }
    
    const cargo = cargos.find(c => c.id === data.cargoId);
    if (!cargo) {
      showToast('Carga não encontrada para este embarque.', 'error');
      return;
    }

    // Regra A: Bloqueio Total (Mesmo Motorista na Mesma Carga)
    // Permite nova ordem se o embarque anterior na mesma carga já estiver Cancelado, Finalizado ou em Aguardando Saldo
    const cleanDriverCpf = (data.driverCpf || '').replace(/\D/g, '');
    const cleanDriverName = (data.driverName || '').trim().toLowerCase();
    const driverHasActiveOnSameCargo = shipments.some(s =>
      s.cargoId === data.cargoId &&
      s.status !== ShipmentStatus.Cancelado &&
      s.status !== ShipmentStatus.Finalizado &&
      s.status !== ShipmentStatus.AguardandoPagamentoSaldo &&
      (
        (cleanDriverCpf && s.driverCpf && s.driverCpf.replace(/\D/g, '') === cleanDriverCpf) ||
        (s.driverName && s.driverName.trim().toLowerCase() === cleanDriverName)
      )
    );
    if (driverHasActiveOnSameCargo) {
      showToast('Não é permitido gerar mais de uma ordem para o mesmo motorista na mesma carga enquanto houver viagem ativa em andamento.', 'error');
      return;
    }

    // Regra B: Alerta e Trava de Veículo / Motorista em Outra Carga Ativa
    // Veículos/motoristas no status 'Ag. Saldo' (Aguardando Pagamento Saldo) já descarregaram e estão liberados para gerar nova ordem sem passar por Pendente
    const cleanHorsePlate = (data.horsePlate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const activeShipmentWithSameVehicle = shipments.find(s => {
      if (s.cargoId === data.cargoId) return false;
      if (
        s.status === ShipmentStatus.Cancelado ||
        s.status === ShipmentStatus.Finalizado ||
        s.status === ShipmentStatus.AguardandoPagamentoSaldo
      ) return false;

      const sHorsePlate = (s.horsePlate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const isPlateConflict = cleanHorsePlate && sHorsePlate && sHorsePlate === cleanHorsePlate;

      const sCpf = (s.driverCpf || '').replace(/\D/g, '');
      const sName = (s.driverName || '').trim().toLowerCase();
      const isDriverConflict = (cleanDriverCpf && sCpf && cleanDriverCpf === sCpf) ||
                               (cleanDriverName && sName && cleanDriverName === sName);

      return isPlateConflict || isDriverConflict;
    });

    // Regra C: Programação "Verificar" (Demanda a Verificar) deve entrar como Pendente
    const scheduleRule = cargo?.dailySchedule?.find(rule => rule.date === data.scheduledDate);
    const isScheduleVerificar = !!(
      scheduleRule && (
        scheduleRule.type === DailyScheduleType.Verificar ||
        String(scheduleRule.type).toLowerCase().includes('verificar')
      )
    );

    const isPending = !!activeShipmentWithSameVehicle || data.status === ShipmentStatus.Pendente || isScheduleVerificar;
    const initialStatus = isPending ? ShipmentStatus.Pendente : (data.status || ShipmentStatus.AguardandoSeguradora);

    const otherCargoForLog = activeShipmentWithSameVehicle 
      ? cargos.find(c => c.id === activeShipmentWithSameVehicle.cargoId) 
      : null;
    const otherCargoDesc = otherCargoForLog?.sequenceId 
      ? `#${otherCargoForLog.sequenceId}` 
      : (activeShipmentWithSameVehicle?.cargoId || '');

    let historyMsg = `Embarque ${newShipmentId} criado.`;
    if (isPending) {
      if (isScheduleVerificar) {
        historyMsg += ` Status: Pendente de aprovação (Programação da data ${data.scheduledDate} está como Demanda a Verificar).`;
      } else if (activeShipmentWithSameVehicle) {
        historyMsg += ` Status: Pendente de aprovação (veículo ${data.horsePlate || ''} / motorista ${data.driverName || ''} já vinculado à carga ${otherCargoDesc}).`;
      } else {
        historyMsg += ` Status: Pendente de aprovação.`;
      }
    }
    if (attachedFileNames.length > 0) historyMsg += ` Anexo(s): ${attachedFileNames.join(', ')}.`;
    if (data.bankDetails) historyMsg += ` Dados bancários preenchidos.`;

    const activeShipments = shipments.filter(s => s.cargoId === data.cargoId && s.status !== ShipmentStatus.Cancelado);
    const currentScheduled = activeShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
    const availableBalance = Math.max(0, (Number(cargo.totalVolume) || 0) - currentScheduled);

    if (!data.shipmentTonnage || data.shipmentTonnage <= 0) {
      showToast('A tonelagem do embarque deve ser maior que zero.', 'warning');
      return;
    }

    if (data.shipmentTonnage > (availableBalance + 0.001)) {
      showToast(`SALDO INSUFICIENTE: Esta carga possui apenas ${availableBalance.toLocaleString('pt-BR')} ton disponíveis. Você está tentando solicitar ${data.shipmentTonnage.toLocaleString('pt-BR')} ton.`, 'error');
      return;
    }

    const newShipment: Shipment = {
      id: newShipmentId,
      orderId: `ord_${newShipmentId}`,
      cargoId: data.cargoId,
      driverName: data.driverName,
      driverContact: data.driverContact,
      driverCpf: data.driverCpf ? formatCPF(data.driverCpf) : undefined,
      embarcadorId: data.embarcadorId,
      horsePlate: data.horsePlate,
      trailer1Plate: data.trailer1Plate,
      trailer2Plate: data.trailer2Plate,
      trailer3Plate: data.trailer3Plate,
      shipmentTonnage: data.shipmentTonnage,
      driverFreightValue: data.driverFreightValue,
      driverFreightRateSnapshot: data.driverFreightRateSnapshot ?? cargo.driverFreightValuePerTon,
      driverFreightModality: data.driverFreightModality,
      companyFreightRateSnapshot: cargo.companyFreightValuePerTon,
      status: initialStatus,
      scheduledDate: data.scheduledDate,
      scheduledTime: data.scheduledTime,
      bankDetails: data.bankDetails,
      paymentAccountType: data.paymentAccountType,
      documents: Object.keys(documentsUrlMap).length > 0 ? documentsUrlMap : undefined,
      history: [createHistoryLogLocal(historyMsg)],
      createdAt: new Date().toISOString(),
      createdById: currentUser.id,
      driverReferences: data.driverReferences,
      ownerContact: data.ownerContact,
      statusHistory: [{
        status: initialStatus,
        timestamp: new Date().toISOString(),
        userId: currentUser.id,
      }],
      vehicleTag: data.vehicleTag,
      vehicleSetType: data.vehicleSetType,
      vehicleBodyType: data.vehicleBodyType,
      branchId: currentUser.branchId,
    };
    const newShipments = [newShipment, ...shipments];
    
    const newScheduledVolume = currentScheduled + data.shipmentTonnage;
    const newCargos = cargos.map(c => {
      if (c.id === data.cargoId) {
        return {
          ...c,
          scheduledVolume: newScheduledVolume,
          history: [...c.history, createHistoryLogLocal(`Volume agendado atualizado para ${newScheduledVolume.toFixed(2)} ton devido ao novo embarque ${newShipmentId}`)],
        };
      }
      return c;
    });
    
    currentNextIds.shipment++;
    currentNextIds.history = historyId;
    
    // Persist to Supabase FIRST — only update local state after confirming success
    try {
      const updatedCargo = newCargos.find(c => c.id === data.cargoId);
      if (addedOwner) await upsertOwner(addedOwner);
      await upsertManyDrivers(addedDrivers);
      await upsertManyVehicles(addedVehicles);
      const savedShipment = await insertShipment(newShipment);
      if (updatedCargo) await upsertCargo(updatedCargo);

      const definitiveId = savedShipment?.id || newShipmentId;
      const definitiveShipment = savedShipment || newShipment;

      // Only update local state and navigate after successful persistence
      setDrivers(newDrivers);
      setVehicles(newVehicles);
      setShipments(prev => [definitiveShipment, ...prev.filter(s => s.id !== definitiveId)]);
      setCargos(newCargos);
      if (addedOwner) setOwners(newOwners);

      const m = definitiveId.match(/-(\d+)$/);
      const finalNum = m ? parseInt(m[1], 10) : freshIdent.nextNum;
      currentNextIds.shipment = Math.max(currentNextIds.shipment, finalNum + 1);
      setNextIds(currentNextIds);

      setCurrentPage('shipments');
      if (isPending) {
        if (isScheduleVerificar) {
          showToast(`Novo embarque ${definitiveId} criado como Pendente de aprovação (Programação da carga em Demanda a Verificar).`, 'info');
        } else if (activeShipmentWithSameVehicle) {
          showToast(`Novo embarque ${definitiveId} criado como Pendente de aprovação devido ao veículo/motorista já constar em outra carga ativa.`, 'info');
        } else {
          showToast(`Novo embarque ${definitiveId} criado como Pendente de aprovação.`, 'info');
        }
      } else {
        showToast(`Novo embarque ${definitiveId} criado com sucesso! Motoristas/Veículos não cadastrados foram adicionados automaticamente.`, 'success');
      }
    } catch (err: any) {
      console.error('Erro ao salvar embarque no Supabase:', err);
      const errorMessage = err?.message || 'Erro desconhecido ao salvar no banco de dados.';
      showToast(`[ERRO CRÍTICO] O embarque não pôde ser salvo: ${errorMessage}. Nenhuma alteração foi aplicada. Verifique sua conexão ou contate o suporte.`, 'error');
      throw err;
    }
  };

  const handleApproveShipment = async (shipmentId: string) => {
    if (!currentUser) return;
    const allowedProfiles = [UserProfile.Admin, UserProfile.Diretor, UserProfile.Supervisor, UserProfile.Coordenador, UserProfile.AgenciadorLider];
    if (!allowedProfiles.includes(currentUser.profile) && !hasFeature(currentUser, 'shipments.approve_pending', profilePermissions)) {
      showToast('Você não tem permissão para aprovar este embarque.', 'error');
      return;
    }

    const shipment = shipments.find(s => s.id === shipmentId);
    if (!shipment) return;
    if (shipment.status !== ShipmentStatus.Pendente) {
      showToast('Este embarque não está com status Pendente.', 'warning');
      return;
    }

    let currentNextIds = { ...nextIds };
    const historyId = currentNextIds.history;
    const now = new Date().toISOString();
    const newHistoryLog: HistoryLog = {
      id: `log_${historyId}`,
      userId: currentUser.id,
      timestamp: now,
      description: `Embarque aprovado por ${currentUser.name} (${currentUser.profile}). Liberado para consulta da Seguradora.`,
    };
    currentNextIds.history++;

    const updatedShipment: Shipment = {
      ...shipment,
      status: ShipmentStatus.AguardandoSeguradora,
      history: [...shipment.history, newHistoryLog],
      statusHistory: [
        ...(shipment.statusHistory || []),
        {
          status: ShipmentStatus.AguardandoSeguradora,
          timestamp: now,
          userId: currentUser.id,
        }
      ],
    };

    try {
      await upsertShipment(updatedShipment);
      setShipments(prev => prev.map(s => s.id === shipmentId ? updatedShipment : s));
      setNextIds(currentNextIds);
      showToast(`Embarque ${shipmentId} aprovado com sucesso! Liberado para a Seguradora.`, 'success');
    } catch (err: any) {
      console.error('Erro ao aprovar embarque:', err);
      showToast(`Erro ao aprovar embarque: ${err?.message || 'Erro desconhecido'}`, 'error');
    }
  };

  const handleMarkArrival = async (shipmentId: string) => {
    if (!currentUser) return;
    const shipmentToUpdate = shipments.find(s => s.id === shipmentId);
    if (!shipmentToUpdate) return;

    const now = new Date().toISOString();
    const updatedShipment: Shipment = { 
      ...shipmentToUpdate, 
      arrivalTime: now, 
      history: [...shipmentToUpdate.history, createHistoryLog(`Chegada do veículo marcada em ${new Date(now).toLocaleString('pt-BR')}`)] 
    };

    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    try {
      await upsertShipment(updatedShipment);
    } catch (err) {
      console.error('Erro ao marcar chegada:', err);
    }
  };


  const handleAddShipmentAttachments = async (shipmentId: string, files: File[]) => {
    if (!currentUser) {
      showToast('Usuário não autenticado.', 'error');
      return;
    }
    
    const shipment = shipments.find(s => s.id === shipmentId);
    if (!shipment) {
      showToast('Embarque não encontrado.', 'error');
      return;
    }

    try {
      const updatedDocuments = { ...(shipment.documents || {}) };
      const newUrls: string[] = [];
      const fileNames: string[] = [];

      for (const file of files) {
        const path = await uploadShipmentAttachment(shipmentId, 'Arquivos Iniciais', file);
        const url = getShipmentAttachmentUrl(path);
        newUrls.push(url);
        fileNames.push(file.name);
      }

      const existingDocs = updatedDocuments['Arquivos Iniciais'] || [];
      updatedDocuments['Arquivos Iniciais'] = [...existingDocs, ...newUrls];

      const updatedShipment: Shipment = {
        ...shipment,
        documents: updatedDocuments,
        history: [...shipment.history, createHistoryLog(`Novos anexos adicionados: ${fileNames.join(', ')}.`)]
      };

      await upsertShipment(updatedShipment);
      setShipments(prev => prev.map(s => s.id === shipmentId ? updatedShipment : s));
      showToast('Documentos anexados com sucesso!', 'success');
    } catch (error) {
      console.error('Erro ao anexar documentos:', error);
      showToast('Erro ao anexar documentos. Verifique sua conexão.', 'error');
    }
  };
  
  const handleDeleteShipmentAttachment = async (shipmentId: string, url: string) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    if (!currentUser) return;
    
    const shipment = shipments.find(s => s.id === shipmentId);
    if (!shipment || !shipment.documents) return;

    try {
      // 1. Storage Removal
      await deleteShipmentAttachmentFromStorage(url);

      // 2. Database Update
      const updatedDocuments = { ...shipment.documents };
      let foundCategory = '';
      let fileName = '';

      // Find the category and remove the URL
      Object.keys(updatedDocuments).forEach(category => {
        const index = updatedDocuments[category].indexOf(url);
        if (index !== -1) {
          foundCategory = category;
          // Extract filename from URL for history log
          const urlParts = url.split('/');
          fileName = decodeURIComponent(urlParts[urlParts.length - 1].split('_').slice(2).join('_'));
          
          updatedDocuments[category] = updatedDocuments[category].filter((u: any) => u !== url);
          if (updatedDocuments[category].length === 0) {
            delete updatedDocuments[category];
          }
        }
      });

      const updatedShipment: Shipment = {
        ...shipment,
        documents: updatedDocuments,
        history: [...shipment.history, createHistoryLog(`Anexo removido (${foundCategory}): ${fileName || 'Arquivo'}`)]
      };

      await upsertShipment(updatedShipment);
      setShipments(prev => prev.map(s => s.id === shipmentId ? updatedShipment : s));
      showToast('Anexo removido com sucesso!', 'success');
    } catch (error) {
      console.error('Erro ao remover anexo:', error);
      showToast('Erro ao remover anexo. Verifique sua conexão.', 'error');
    }
  };

  const handleUpdateShipmentAttachment = async (shipmentId: string, data: { 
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
    const { filesToAttach, bankDetails, loadedTonnage, advancePercentage, advanceValue, tollValue, balanceToReceiveValue, discountValue, netBalanceValue, unloadedTonnage, route } = data;
    const originalShipment = shipments.find(s => s.id === shipmentId);
    
    if (!originalShipment) {
      showToast('Embarque não encontrado.', 'error');
      throw new Error('Embarque não encontrado');
    }
    
    if (!currentUser) {
      showToast('Usuário não autenticado.', 'error');
      throw new Error('Usuário não autenticado');
    }

    if (originalShipment.status === ShipmentStatus.Pendente) {
      showToast('Embarques com status Pendente devem ser aprovados antes de prosseguir.', 'warning');
      return;
    }

    // Validation for "Aguardando Nota" transition
    if (originalShipment.status === ShipmentStatus.AguardandoNota && !originalShipment.bankDetails && !bankDetails) {
        showToast('Dados bancários são obrigatórios para avançar para a etapa de adiantamento.', 'warning');
        return;
    }

    if (originalShipment.status === ShipmentStatus.AguardandoCarregamento && !route?.trim()) {
        showToast('A rota do motorista é obrigatória para avançar para a próxima etapa.', 'warning');
        return;
    }

    if (originalShipment.status === ShipmentStatus.AguardandoCarregamento && (!loadedTonnage || loadedTonnage <= 0)) {
        showToast('O peso carregado é obrigatório para avançar para a próxima etapa.', 'warning');
        return;
    }

    let nextStatus: ShipmentStatus | undefined;

    if (currentUser.profile === UserProfile.Motorista && originalShipment.status === ShipmentStatus.AguardandoDescarga) {
        nextStatus = ShipmentStatus.AguardandoDescarga;
    } else if (originalShipment.status === ShipmentStatus.AguardandoAdiantamento) {
        const relatedCargo = cargos.find(c => c.id === originalShipment.cargoId);
        if (relatedCargo?.requiresScheduling) {
            nextStatus = ShipmentStatus.AguardandoAgendamento;
        } else {
            nextStatus = ShipmentStatus.AguardandoDescarga;
        }
    } else {
        nextStatus = nextStatusMap[originalShipment.status];
    }
    
    if (!nextStatus) {
      console.warn(`[handleUpdateShipmentAttachment] No next status found for ${originalShipment.status}`);
      return;
    }

    const currentStatus = originalShipment.status;
    let isUserAllowed = true;
    let alertMessage = '';

    const isFiscalOrAllowedUser = currentUser.profile === UserProfile.Fiscal ||
      ['USR-006', 'USR-119', 'USR-126'].includes(currentUser.id) ||
      ['financeiro@rodochagas.com', 'cadastro@rodochagas.com.br', 'belbalduino@outlook.com'].includes(currentUser.email?.toLowerCase());

    // Check permissions based on the current status
    if (isFiscalOrAllowedUser || currentUser.profile === UserProfile.Admin) {
        isUserAllowed = true;
    } else if (currentStatus === ShipmentStatus.PreCadastro || currentStatus === ShipmentStatus.AguardandoSeguradora) {
        isUserAllowed = [UserProfile.Fiscal, UserProfile.Diretor, UserProfile.Supervisor, UserProfile.Coordenador, UserProfile.AgenciadorLider, UserProfile.AgenciadorEmbarque, UserProfile.Admin].includes(currentUser.profile);
        alertMessage = 'Apenas os perfis Fiscal, Diretor, Supervisor ou Administrador podem realizar esta ação.';
    } else if (currentStatus === ShipmentStatus.AguardandoAdiantamento || currentStatus === ShipmentStatus.AguardandoPagamentoSaldo) {
        isUserAllowed = [UserProfile.Financeiro, UserProfile.Diretor, UserProfile.Supervisor, UserProfile.Coordenador, UserProfile.AgenciadorLider, UserProfile.AgenciadorEmbarque, UserProfile.Admin, UserProfile.Fiscal].includes(currentUser.profile);
        alertMessage = 'Apenas os perfis Financeiro, Diretor, Supervisor, Fiscal ou Administrador do Sistema podem realizar esta ação.';
    }

    if (!isUserAllowed) {
        showToast(`Você não tem permissão para alterar o status deste embarque. ${alertMessage}`, 'error');
        return;
    }

    // 1. Upload Files
    const updatedDocuments = { ...(originalShipment.documents || {}) };
    const attachedFileNames: string[] = [];

    try {
      for (const docType in filesToAttach) {
        const files = filesToAttach[docType];
        if (!Array.isArray(files) || files.length === 0) continue;
        
        const newDocUrls = [];
        for (const file of files) {
          const path = await uploadShipmentAttachment(shipmentId, docType, file);
          const url = getShipmentAttachmentUrl(path);
          newDocUrls.push(url);
          attachedFileNames.push(file.name);
        }
        const existingDocs = updatedDocuments[docType] || [];
        updatedDocuments[docType] = [...existingDocs, ...newDocUrls];

        // Extração automática do número real do CT-e a partir do PDF/XML anexado
        if (/^ct[-_]?e$|^documenta[çc][ãa]o fiscal$/i.test(docType.trim())) {
          try {
            const cteInfo = await extractCteNumbersFromShipmentFiles(files);
            if (cteInfo.cteNumber) {
              const prevNums = String(updatedDocuments.cte_number || '')
                .split('/')
                .map((s: string) => s.trim())
                .filter(Boolean);
              const mergedNums = Array.from(new Set([...prevNums, ...cteInfo.cteNumbers]));
              updatedDocuments.cte_number = mergedNums.join('/');
            }
            if (cteInfo.emissionDate && !updatedDocuments.cte_emission_date) {
              updatedDocuments.cte_emission_date = cteInfo.emissionDate;
            }
          } catch (extractErr) {
            console.warn('[handleUpdateShipmentAttachment] Aviso ao extrair número do CT-e do PDF:', extractErr);
          }
        }
      }
    } catch (error) {
      console.error('Erro ao fazer upload dos anexos:', error);
      showToast('Ocorreu um erro ao enviar os arquivos. Verifique sua conexão e tente novamente.', 'error');
      throw error;
    }
    
    // 2. Prepare Updates
    const historyLogs = [];
    if(attachedFileNames.length > 0) historyLogs.push(`anexo(s): ${attachedFileNames.join(', ')}`);
    if(bankDetails) historyLogs.push(`Dados bancários preenchidos.`);

    let updatedTonnage = originalShipment.shipmentTonnage;
    let updatedDriverFreight = originalShipment.driverFreightValue;
    
    if (loadedTonnage !== undefined && loadedTonnage > 0) {
        updatedTonnage = loadedTonnage;
        const relatedCargo = cargos.find(c => c.id === originalShipment.cargoId);
        if (relatedCargo?.freightPricingType === FreightPricingType.FreteFechado) {
            updatedDriverFreight = relatedCargo.fixedDriverFreight || originalShipment.driverFreightValue;
            historyLogs.push(`Tonelagem ajustada para ${loadedTonnage.toLocaleString('pt-BR')} ton (Frete Fechado fixo mantido em ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(updatedDriverFreight)}).`);
        } else {
            const rateToUse = originalShipment.driverFreightRateSnapshot || relatedCargo?.driverFreightValuePerTon || 0;
            updatedDriverFreight = rateToUse * loadedTonnage;
            const formattedVal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(updatedDriverFreight);
            historyLogs.push(`Tonelagem ajustada para ${loadedTonnage.toLocaleString('pt-BR')} ton. Frete atualizado para ${formattedVal}.`);
        }
    }
    
    let calculatedAdvanceValue = originalShipment.advanceValue;
    let finalAdvancePercentage = originalShipment.advancePercentage;
    
    if (advanceValue !== undefined) {
        calculatedAdvanceValue = advanceValue;
        finalAdvancePercentage = advancePercentage || originalShipment.advancePercentage;
        historyLogs.push(`Valor pago na conta de R$ ${calculatedAdvanceValue.toLocaleString('pt-BR')} registrado.`);
    } else if (advancePercentage !== undefined && advancePercentage > 0) {
        finalAdvancePercentage = advancePercentage;
        calculatedAdvanceValue = ((updatedDriverFreight * advancePercentage) / 100) - (tollValue || 0);
        const formattedAdv = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(calculatedAdvanceValue);
        historyLogs.push(`Pagamento de Adiantamento: ${advancePercentage}% registrado (${formattedAdv}).`);
    }

    let finalBalanceToReceive = balanceToReceiveValue ?? originalShipment.balanceToReceiveValue;
    let finalDiscountValue = discountValue ?? originalShipment.discountValue;
    let finalNetBalanceValue = netBalanceValue ?? originalShipment.netBalanceValue;

    if (balanceToReceiveValue !== undefined || discountValue !== undefined || netBalanceValue !== undefined) {
        historyLogs.push(`Pagamento de Saldo registrado.`);
    }

    let finalUnloadedTonnage = unloadedTonnage ?? originalShipment.unloadedTonnage;
    if (unloadedTonnage !== undefined && unloadedTonnage > 0) {
        historyLogs.push(`Peso descarregado: ${unloadedTonnage.toLocaleString('pt-BR')} ton.`);
    }
    
    if (route) historyLogs.push(`Rota informada: ${route}`);

    const isStatusSame = nextStatus === originalShipment.status;
    const logMessage = isStatusSame
        ? `Comprovante de descarga anexado pelo motorista. ${historyLogs.join(' ')}`
        : `Status alterado para ${nextStatus}. ${historyLogs.join(' ')}`;
    const statusChangeLog = createHistoryLog(logMessage);

    const updatedShipment: Shipment = {
        ...originalShipment,
        status: nextStatus,
        documents: updatedDocuments,
        bankDetails: bankDetails || originalShipment.bankDetails,
        shipmentTonnage: updatedTonnage,
        driverFreightValue: updatedDriverFreight,
        advancePercentage: finalAdvancePercentage,
        advanceValue: calculatedAdvanceValue,
        tollValue: tollValue !== undefined ? tollValue : originalShipment.tollValue,
        balanceToReceiveValue: finalBalanceToReceive,
        discountValue: finalDiscountValue,
        netBalanceValue: finalNetBalanceValue,
        unloadedTonnage: finalUnloadedTonnage,
        route: route || originalShipment.route,
        history: [...originalShipment.history, statusChangeLog],
        statusHistory: isStatusSame
            ? (originalShipment.statusHistory || [])
            : [
                ...(originalShipment.statusHistory || []),
                {
                    status: nextStatus,
                    timestamp: new Date().toISOString(),
                    userId: currentUser.id,
                }
            ],
    };

    // 3. Prepare Cargo Update (if applicable)
    const statusOrder = [
        ShipmentStatus.AguardandoSeguradora, ShipmentStatus.PreCadastro,
        ShipmentStatus.AguardandoCarregamento, ShipmentStatus.AguardandoNota,
        ShipmentStatus.AguardandoAdiantamento, ShipmentStatus.AguardandoAgendamento,
        ShipmentStatus.AguardandoDescarga, ShipmentStatus.AguardandoPagamentoSaldo,
        ShipmentStatus.Finalizado
    ];

    const isAdvancingToLoaded = nextStatus === ShipmentStatus.AguardandoDescarga && 
                               statusOrder.indexOf(originalShipment.status) < statusOrder.indexOf(ShipmentStatus.AguardandoDescarga);

    let updatedCargo: Cargo | undefined;
    if (isAdvancingToLoaded) {
        const cargo = cargos.find(c => c.id === originalShipment.cargoId);
        if (cargo) {
            const newLoadedVolume = (cargo.loadedVolume || 0) + updatedShipment.shipmentTonnage;
            updatedCargo = { 
                ...cargo, 
                loadedVolume: newLoadedVolume, 
                history: [...cargo.history, createHistoryLog(`Volume carregado atualizado para ${newLoadedVolume.toFixed(2)} ton via embarque ${shipmentId}.`)] 
            };
        }
    }

    let createdTicket: Ticket | undefined;
    if (currentUser.profile === UserProfile.Motorista && originalShipment.status === ShipmentStatus.AguardandoDescarga) {
        const newTicketId = formatId(nextIds.ticket, 'TCK');
        const commentMsg = `Chamado criado automaticamente após o envio do comprovante de descarga pelo motorista ${currentUser.name}.`;
        const assignedToId = originalShipment.embarcadorId || '';

        createdTicket = {
            id: newTicketId,
            title: `Confirmação de Descarga - Embarque ${shipmentId}`,
            description: `O motorista ${currentUser.name} anexou o Comprovante de Descarga para o embarque ${shipmentId}.\nPor favor, confirme o peso descarregado (Informado pelo motorista: ${unloadedTonnage ? unloadedTonnage + ' Ton' : 'Não informado'}) e altere o status do embarque para "Ag. Saldo".`,
            status: TicketStatus.Aberto,
            priority: TicketPriority.Alta,
            createdById: currentUser.id,
            assignedToId: assignedToId,
            createdAt: new Date().toISOString(),
            shipmentId: shipmentId,
            cargoId: originalShipment.cargoId,
            history: [{
                userId: currentUser.id,
                timestamp: new Date().toISOString(),
                comment: commentMsg
            }]
        };
    }

    // 4. Optimistic update: atualiza estado local ANTES de persistir,
    //    e registra a mutação recente para proteger contra sobrescrita por real-time / background sync.
    recordRecentShipmentUpdate(shipmentId, nextStatus);
    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    if (updatedCargo) {
      const cargoToUpdate = updatedCargo;
      setCargos(prev => prev.map(c => c.id === cargoToUpdate.id ? cargoToUpdate : c));
    }
    if (createdTicket) {
      const ticketToUpdate = createdTicket;
      setTickets((prev: Ticket[]) => [ticketToUpdate, ...prev]);
      setNextIds((prev: any) => ({ ...prev, ticket: prev.ticket + 1 }));
    }

    // 5. Persist to Supabase
    try {
      await upsertShipment(updatedShipment);
    } catch(err: any) { 
      console.error('Erro ao salvar no Supabase:', err);
      // Rollback do estado local para o original apenas se o salvamento do embarque falhar
      setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? originalShipment : s));
      const errorMessage = err?.message || 'Erro desconhecido ao salvar no banco de dados.';
      showToast(`[ERRO CRÍTICO] Falha ao persistir status do embarque: ${errorMessage}`, 'error');
      throw err;
    }

    if (updatedCargo) {
      try {
        await upsertCargo(updatedCargo);
      } catch (cargoErr) {
        console.warn('[handleUpdateShipmentAttachment] Falha secundária ao atualizar volume da carga no Supabase:', cargoErr);
      }
    }

    // 5b. Automações de WhatsApp e E-mail Corporativo na transição de status (assíncrono / não-bloqueante)
    if (!isStatusSame) {
      const targetCargo = updatedCargo || cargos.find(c => c.id === updatedShipment.cargoId);
      const targetClient = targetCargo ? clients.find(c => c.id === targetCargo.clientId) : undefined;
      const targetDriver = drivers.find(
        d =>
          (updatedShipment.driverCpf && d.cpf?.replace(/\D/g, '') === updatedShipment.driverCpf.replace(/\D/g, '')) ||
          (updatedShipment.driverName && d.name?.trim().toLowerCase() === updatedShipment.driverName.trim().toLowerCase())
      );

      dispatchShipmentStatusTransitionWhatsApp({
        shipment: updatedShipment,
        cargo: targetCargo,
        client: targetClient,
        driver: targetDriver,
        drivers,
        user: currentUser,
        previousStatus: originalShipment.status,
        targetStatus: nextStatus,
        newUploadedDocuments: updatedDocuments,
      }).catch(waErr => {
        console.warn('[WhatsApp Automation] Erro não-bloqueante na transição de status:', waErr);
      });

      dispatchShipmentStatusTransitionEmail({
        shipment: updatedShipment,
        cargo: targetCargo,
        client: targetClient,
        clients,
        products,
        vehicles,
        user: currentUser,
        previousStatus: originalShipment.status,
        targetStatus: nextStatus,
        newUploadedDocuments: updatedDocuments,
      })
        .then(res => {
          if (res.triggered && !res.error) {
            showToast(`E-mail automático enviado (${res.label || 'Notificação'}) para ${res.recipientsCount || 1} destinatário(s).`, 'success');
          } else if (res.triggered && res.error) {
            console.warn('[Email Automation] Falha no disparo automático:', res.error);
          }
        })
        .catch(mailErr => {
          console.warn('[Email Automation] Erro não-bloqueante na transição de status:', mailErr);
        });
    }

    if (createdTicket) {
      try {
        await upsertTicket(createdTicket);
      } catch (ticketErr) {
        console.warn('[handleUpdateShipmentAttachment] Falha secundária ao criar ticket no Supabase:', ticketErr);
      }
    }

    const successMsg = (currentUser.profile === UserProfile.Motorista && originalShipment.status === ShipmentStatus.AguardandoDescarga)
      ? 'Comprovante enviado! Aguardando confirmação do peso pelo embarcador.'
      : 'Embarque atualizado com sucesso!';
    showToast(successMsg, 'success');
  };

  const handleUpdateShipmentAnttAndBankDetails = async (shipmentId: string, data: { anttOwnerIdentifier: string; bankDetails?: string }) => {
    const shipmentToUpdate = shipments.find(s => s.id === shipmentId);
    if (!shipmentToUpdate) return;

    const changes: string[] = [];
    if (shipmentToUpdate.anttOwnerIdentifier !== data.anttOwnerIdentifier) changes.push(`${FIELD_TRANSLATIONS.anttOwnerIdentifier} definido.`);
    if (data.bankDetails && shipmentToUpdate.bankDetails !== data.bankDetails) changes.push(`${FIELD_TRANSLATIONS.bankDetails} definidos.`);

    const updatedShipment: Shipment = { 
      ...shipmentToUpdate, 
      anttOwnerIdentifier: data.anttOwnerIdentifier, 
      bankDetails: data.bankDetails || shipmentToUpdate.bankDetails, 
      history: changes.length > 0 ? [...shipmentToUpdate.history, createHistoryLog(changes.join(' '))] : shipmentToUpdate.history 
    };

    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    try {
      await upsertShipment(updatedShipment);
    } catch (err) {
      console.error('Erro ao atualizar ANTT/banco:', err);
    }
  };

  const handleUpdateShipmentData = async (
    shipmentId: string,
    data: Partial<Shipment>,
    options?: { silent?: boolean }
  ) => {
    const shipmentToUpdate = shipments.find(s => s.id === shipmentId);
    if (!shipmentToUpdate) return;

    if (data.driverCpf) {
      data.driverCpf = formatCPF(data.driverCpf);
    }

    const changes: string[] = [];
    const fieldsToTrack: (keyof Shipment)[] = [
      'driverName', 'driverCpf', 'driverContact', 
      'horsePlate', 'trailer1Plate', 'trailer2Plate', 'trailer3Plate', 
      'vehicleTag', 'vehicleSetType', 'vehicleBodyType',
      'shipmentTonnage', 'bankDetails', 'driverReferences', 'ownerContact', 'anttOwnerIdentifier'
    ];

    fieldsToTrack.forEach(field => {
      if (data[field] !== undefined && data[field] !== shipmentToUpdate[field]) {
        const oldVal = shipmentToUpdate[field] || 'Vazio';
        const newVal = data[field] || 'Vazio';
        changes.push(`${FIELD_TRANSLATIONS[field] || field} alterado de "${oldVal}" para "${newVal}".`);
      }
    });

    const hasAdditionalFieldUpdates = Object.keys(data).some(k => !fieldsToTrack.includes(k as keyof Shipment));
    if (changes.length === 0 && !hasAdditionalFieldUpdates) return;

    let updatedDriverFreight = shipmentToUpdate.driverFreightValue;
    let updatedCargo: Cargo | undefined;

    if (data.shipmentTonnage !== undefined && data.shipmentTonnage !== shipmentToUpdate.shipmentTonnage) {
        const newTonnage = Number(data.shipmentTonnage);
        if (newTonnage <= 0) {
            showToast('A tonelagem do embarque deve ser maior que zero.', 'warning');
            return;
        }

        const cargo = cargos.find(c => c.id === shipmentToUpdate.cargoId);
        if (cargo) {
            // Se o embarque está ativo (não cancelado), validar saldo disponível
            if (shipmentToUpdate.status !== ShipmentStatus.Cancelado) {
                const otherActiveShipments = shipments.filter(s => s.cargoId === shipmentToUpdate.cargoId && s.id !== shipmentId && s.status !== ShipmentStatus.Cancelado);
                const otherScheduled = otherActiveShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
                const availableForThisShipment = Math.max(0, (Number(cargo.totalVolume) || 0) - otherScheduled);

                if (newTonnage > (availableForThisShipment + 0.001)) {
                    showToast(`SALDO INSUFICIENTE: Esta carga possui apenas ${availableForThisShipment.toLocaleString('pt-BR')} ton disponíveis para este embarque.`, 'error');
                    return;
                }

                const isLoaded = Object.values(ShipmentStatus).indexOf(shipmentToUpdate.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga);
                const newScheduledVolume = otherScheduled + newTonnage;
                const newLoadedVolume = otherActiveShipments
                  .filter(s => Object.values(ShipmentStatus).indexOf(s.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga))
                  .reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0) + (isLoaded ? newTonnage : 0);

                updatedCargo = {
                    ...cargo,
                    scheduledVolume: newScheduledVolume,
                    loadedVolume: newLoadedVolume,
                    history: [...cargo.history, createHistoryLog(`Volume ajustado devido à correção de tonelagem no embarque ${shipmentId} (${shipmentToUpdate.shipmentTonnage} -> ${newTonnage} ton). Novo saldo agendado: ${newScheduledVolume.toFixed(2)} ton.`)]
                };
            }
        }

        const isFixed = shipmentToUpdate.freightPricingType === FreightPricingType.FreteFechado ||
          (!shipmentToUpdate.freightPricingType && cargo?.freightPricingType === FreightPricingType.FreteFechado);
        if (isFixed) {
            updatedDriverFreight = shipmentToUpdate.driverFreightValue || cargo?.fixedDriverFreight || 0;
        } else {
            const rateToUse = shipmentToUpdate.driverFreightRateSnapshot || cargo?.driverFreightValuePerTon || 0;
            updatedDriverFreight = rateToUse * newTonnage;
        }
    }

    const updatedShipment: Shipment = { 
      ...shipmentToUpdate, 
      ...data, 
      driverFreightValue: updatedDriverFreight,
      history: changes.length > 0
        ? [...shipmentToUpdate.history, createHistoryLog(`Dados do embarque corrigidos: ${changes.join(' ')}`)]
        : shipmentToUpdate.history
    };

    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    if (updatedCargo) {
        setCargos(prev => prev.map(c => c.id === updatedShipment.cargoId ? updatedCargo! : c));
    }

    try {
      await upsertShipment(updatedShipment);
      if (updatedCargo) await upsertCargo(updatedCargo);
      if (!options?.silent) {
        showToast('Dados do embarque atualizados com sucesso!', 'success');
      }
    } catch (err) {
      console.error('Erro ao atualizar dados do embarque:', err);
      if (!options?.silent) {
        showToast('Erro ao salvar alterações no banco de dados.', 'error');
      }
    }
  };

  const handleUpdateShipmentPrice = async (
    shipmentId: string,
    data: { newTotal: number, newRate?: number, newCompanyRate?: number, freightPricingType?: FreightPricingType, fixedCompanyFreight?: number, correctionSource?: string }
  ) => {
    const shipmentToUpdate = shipments.find(s => s.id === shipmentId);
    if (!shipmentToUpdate) return;

    const oldPriceFormatted = shipmentToUpdate.driverFreightValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const newPriceFormatted = data.newTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const historyMsgParts: string[] = [];
    if (data.correctionSource) {
      historyMsgParts.push(`[${data.correctionSource}]`);
    }
    if (Math.abs((data.newTotal || 0) - (shipmentToUpdate.driverFreightValue || 0)) > 0.001) {
      historyMsgParts.push(`${FIELD_TRANSLATIONS['driverFreightValue']} alterado de "${oldPriceFormatted}" para "${newPriceFormatted}".`);
    }

    const updateObj: Partial<Shipment> = { driverFreightValue: data.newTotal };
    
    if (data.freightPricingType) {
      updateObj.freightPricingType = data.freightPricingType;
      if (data.freightPricingType === FreightPricingType.FreteFechado) {
        updateObj.fixedCompanyFreight = data.fixedCompanyFreight ?? data.newCompanyRate ?? shipmentToUpdate.fixedCompanyFreight;
      } else {
        updateObj.fixedCompanyFreight = undefined;
      }
      if (data.freightPricingType !== shipmentToUpdate.freightPricingType) {
        historyMsgParts.push(`Modalidade alterada para "${data.freightPricingType}".`);
      }
    }

    if (data.newRate !== undefined && Math.abs((data.newRate || 0) - (shipmentToUpdate.driverFreightRateSnapshot || 0)) > 0.001) {
      const oldRateFormatted = (shipmentToUpdate.driverFreightRateSnapshot || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      const newRateFormatted = data.newRate.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      updateObj.driverFreightRateSnapshot = data.newRate;
      historyMsgParts.push(`Taxa do motorista alterada de "${oldRateFormatted}" para "${newRateFormatted}".`);
    }

    if (data.newCompanyRate !== undefined) {
      updateObj.companyFreightRateSnapshot = data.newCompanyRate;
      if (Math.abs((data.newCompanyRate || 0) - (shipmentToUpdate.companyFreightRateSnapshot || 0)) > 0.001) {
        const oldCompanyRateFormatted = (shipmentToUpdate.companyFreightRateSnapshot || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        const newCompanyRateFormatted = data.newCompanyRate.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        historyMsgParts.push(`Frete Empresa alterado de "${oldCompanyRateFormatted}" para "${newCompanyRateFormatted}".`);
      }
    }

    const updatedShipment: Shipment = { 
      ...shipmentToUpdate, 
      ...updateObj, 
      history: [...shipmentToUpdate.history, createHistoryLog(historyMsgParts.join(' '))] 
    };

    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    try {
      await upsertShipment(updatedShipment);
      showToast('Preço do frete atualizado com sucesso!', 'success');
    } catch (err: any) {
      console.error('Erro ao atualizar preço:', err);
      // Rollback para o valor original
      setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? shipmentToUpdate : s));
      showToast(`Erro ao atualizar preço no banco de dados: ${err?.message || 'Falha de conexão'}. Valor restaurado.`, 'error');
    }
  };

  const handleUpdateScheduledDateTime = async (shipmentId: string, data: { scheduledDate: string, scheduledTime?: string }) => {
    const shipmentToUpdate = shipments.find(s => s.id === shipmentId);
    if (!shipmentToUpdate) return;

    const changes: string[] = [];
    if (shipmentToUpdate.scheduledDate !== data.scheduledDate) {
      changes.push(`Data Programada alterada de "${shipmentToUpdate.scheduledDate}" para "${data.scheduledDate}".`);
    }
    if (data.scheduledTime !== undefined && shipmentToUpdate.scheduledTime !== data.scheduledTime) {
      changes.push(`Horário Previsto alterado de "${shipmentToUpdate.scheduledTime || 'N/A'}" para "${data.scheduledTime}".`);
    }

    if (changes.length === 0) return;

    const updatedShipment: Shipment = { 
      ...shipmentToUpdate, 
      scheduledDate: data.scheduledDate, 
      scheduledTime: data.scheduledTime, 
      history: [...shipmentToUpdate.history, createHistoryLog(changes.join(' '))] 
    };

    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    try {
      await upsertShipment(updatedShipment);
      showToast('Agendamento do embarque atualizado com sucesso!', 'success');
    } catch (err: any) {
      console.error('Erro ao atualizar agendamento:', err);
      // Rollback
      setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? shipmentToUpdate : s));
      showToast(`Erro ao atualizar agendamento: ${err?.message || 'Falha de conexão'}. Data original restaurada.`, 'error');
    }
  };

  
  const handleConfirmCancelShipment = async (shipmentId: string, reason: string) => {
    const shipmentToCancel = shipments.find(s => s.id === shipmentId);
    if (!shipmentToCancel || !currentUser) return;
    
    const oldStatus = shipmentToCancel.status;
    const historyEntry = `Status alterado de "${oldStatus}" para "${ShipmentStatus.Cancelado}". Motivo: ${reason}`;
    
    const cancelledShipment: Shipment = { 
      ...shipmentToCancel, 
      status: ShipmentStatus.Cancelado,
      cancellationReason: reason,
      history: [...shipmentToCancel.history, createHistoryLog(historyEntry)], 
      statusHistory: [...(shipmentToCancel.statusHistory || []), { status: ShipmentStatus.Cancelado, timestamp: new Date().toISOString(), userId: currentUser.id }] 
    };

    const remainingActiveShipments = shipments.filter(s => s.cargoId === shipmentToCancel.cargoId && s.id !== shipmentId && s.status !== ShipmentStatus.Cancelado);
    const relatedCargo = cargos.find(c => c.id === shipmentToCancel.cargoId);
    
    let updatedCargo: Cargo | undefined;
    if (relatedCargo) {
        const newScheduledVolume = remainingActiveShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
        const newLoadedVolume = remainingActiveShipments
          .filter(s => Object.values(ShipmentStatus).indexOf(s.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga))
          .reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
        
        const historyDescription = `Volume agendado estornado em ${shipmentToCancel.shipmentTonnage} ton devido ao cancelamento do embarque ${shipmentId}. Novo saldo agendado: ${newScheduledVolume.toFixed(2)} ton.`;
        
        updatedCargo = { 
            ...relatedCargo, 
            scheduledVolume: Math.max(0, newScheduledVolume), 
            loadedVolume: Math.max(0, newLoadedVolume), 
            history: [...relatedCargo.history, createHistoryLog(historyDescription)] 
        };
    }

    recordRecentShipmentUpdate(shipmentId, ShipmentStatus.Cancelado);
    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? cancelledShipment : s));
    if (updatedCargo) {
        setCargos(prevCargos => prevCargos.map(cargo => cargo.id === relatedCargo!.id ? updatedCargo! : cargo));
    }

    try {
      await upsertShipment(cancelledShipment);
      if (updatedCargo) await upsertCargo(updatedCargo);
      showToast(`Embarque ${shipmentId} cancelado. Saldo de ${shipmentToCancel.shipmentTonnage.toLocaleString('pt-BR')} ton estornado para a carga!`, 'success');
    } catch (err: any) {
      console.error('Erro ao cancelar embarque:', err);
      // Rollback
      setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? shipmentToCancel : s));
      if (relatedCargo) {
        setCargos(prevCargos => prevCargos.map(cargo => cargo.id === relatedCargo.id ? relatedCargo : cargo));
      }
      showToast(`Erro ao cancelar embarque no banco de dados: ${err?.message || 'Falha de conexão'}. Operação revertida.`, 'error');
    }
  };

  const handleTransferShipment = async (shipmentId: string, newEmbarcadorId: string) => {
    const originalShipment = shipments.find(s => s.id === shipmentId);
    if (!originalShipment) return;

    const oldEmbarcadorName = users.find(u => u.id === originalShipment.embarcadorId)?.name || 'N/A';
    const newEmbarcadorName = users.find(u => u.id === newEmbarcadorId)?.name || 'N/A';
    const updated: Shipment = { 
      ...originalShipment, 
      embarcadorId: newEmbarcadorId, 
      history: [...originalShipment.history, createHistoryLog(`Embarcador responsável alterado de "${oldEmbarcadorName}" para "${newEmbarcadorName}".`)] 
    };

    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updated : s));
    try { 
      await upsertShipment(updated); 
      showToast(`Embarque transferido para ${newEmbarcadorName} com sucesso!`, 'success');
    } catch(err: any) { 
      console.error('Erro ao transferir embarque:', err);
      // Rollback
      setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? originalShipment : s));
      showToast(`Erro ao transferir embarque: ${err?.message || 'Falha de conexão'}.`, 'error');
    }
  };

  const handleSwapCargo = async (shipmentId: string, newCargoId: string) => {
    if (!currentUser) return;

    const shipment = shipments.find(s => s.id === shipmentId);
    if (!shipment) return;

    const oldCargoId = shipment.cargoId;
    if (oldCargoId === newCargoId) return;

    const oldCargo = cargos.find(c => c.id === oldCargoId);
    const newCargo = cargos.find(c => c.id === newCargoId);

    if (!newCargo) {
      showToast('Nova carga não encontrada.', 'error');
      return;
    }

    const tonnage = Number(shipment.shipmentTonnage) || 0;
    const activeNewShipments = shipments.filter(s => s.cargoId === newCargoId && s.status !== ShipmentStatus.Cancelado);
    const currentNewScheduled = activeNewShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
    const availableNewBalance = Math.max(0, (Number(newCargo.totalVolume) || 0) - currentNewScheduled);

    if (shipment.status !== ShipmentStatus.Cancelado && tonnage > (availableNewBalance + 0.001)) {
      showToast(`SALDO INSUFICIENTE: A carga destino #${newCargo.sequenceId} possui apenas ${availableNewBalance.toLocaleString('pt-BR')} ton disponíveis para receber este embarque (${tonnage.toLocaleString('pt-BR')} ton).`, 'error');
      return;
    }

    // 1. Prepare updated Shipment
    const newDriverRate = newCargo.driverFreightValuePerTon;
    const newCompanyRate = newCargo.companyFreightValuePerTon;
    const newTotalDriverFreight = newDriverRate * tonnage;

    const updatedShipment: Shipment = {
      ...shipment,
      cargoId: newCargoId,
      driverFreightRateSnapshot: newDriverRate,
      companyFreightRateSnapshot: newCompanyRate,
      driverFreightValue: newTotalDriverFreight,
      history: [
        ...shipment.history,
        createHistoryLog(`Carga trocada de #${oldCargo?.sequenceId || oldCargoId} para #${newCargo.sequenceId}. Taxas e valores de frete atualizados.`)
      ]
    };

    const isLoaded = Object.values(ShipmentStatus).indexOf(shipment.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga);
    const isActive = shipment.status !== ShipmentStatus.Cancelado;

    // 2. Prepare updated Old Cargo (if exists)
    let updatedOldCargo: Cargo | undefined;
    if (oldCargo && isActive) {
      const remainingOldActive = shipments.filter(s => s.cargoId === oldCargoId && s.id !== shipmentId && s.status !== ShipmentStatus.Cancelado);
      const newOldScheduled = remainingOldActive.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
      const newOldLoaded = remainingOldActive.filter(s => Object.values(ShipmentStatus).indexOf(s.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga)).reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);

      updatedOldCargo = {
        ...oldCargo,
        scheduledVolume: newOldScheduled,
        loadedVolume: newOldLoaded,
        history: [
          ...oldCargo.history,
          createHistoryLog(`Volume agendado reduzido em ${tonnage} ton devido à troca de carga do embarque ${shipmentId} para a carga #${newCargo.sequenceId}.`)
        ]
      };
    }

    // 3. Prepare updated New Cargo
    let updatedNewCargo: Cargo = newCargo;
    if (isActive) {
      const newNewScheduled = currentNewScheduled + tonnage;
      const newNewLoaded = activeNewShipments.filter(s => Object.values(ShipmentStatus).indexOf(s.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga)).reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0) + (isLoaded ? tonnage : 0);

      updatedNewCargo = {
        ...newCargo,
        scheduledVolume: newNewScheduled,
        loadedVolume: newNewLoaded,
        history: [
          ...newCargo.history,
          createHistoryLog(`Volume agendado aumentado em ${tonnage} ton devido à troca de carga do embarque ${shipmentId} da carga #${oldCargo?.sequenceId || oldCargoId}.`)
        ]
      };
    }

    // Optimistic UI updates
    setShipments(prev => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    setCargos(prev => prev.map(c => {
      if (c.id === oldCargoId && updatedOldCargo) return updatedOldCargo;
      if (c.id === newCargoId && isActive) return updatedNewCargo;
      return c;
    }));

    // Persistence
    try {
      const promises = [
        upsertShipment(updatedShipment),
      ];
      if (isActive) promises.push(upsertCargo(updatedNewCargo));
      if (updatedOldCargo) promises.push(upsertCargo(updatedOldCargo));
      
      await Promise.all(promises);
      showToast(`Embarque ${shipmentId} transferido para a carga #${newCargo.sequenceId} com sucesso!`, 'success');
    } catch (err: any) {
      console.error('Erro ao trocar carga:', err);
      // Rollback para os estados anteriores
      setShipments(prev => prev.map(s => s.id === shipmentId ? shipment : s));
      setCargos(prev => prev.map(c => {
        if (c.id === oldCargoId && oldCargo) return oldCargo;
        if (c.id === newCargoId && newCargo) return newCargo;
        return c;
      }));
      showToast(`Erro ao persistir a troca de carga: ${err?.message || 'Falha no banco'}. Alterações revertidas.`, 'error');
    }
  };

  const handleSaveClient = async (clientData: Client | Omit<Client, 'id'>) => {
    let saved: Client;
    if ('id' in clientData) {
      saved = clientData;
      setClients(prev => prev.map(c => c.id === clientData.id ? clientData : c));
    } else { 
      const newId = formatId(nextIds.client, 'CLI');
      saved = { ...clientData, id: newId };
      setClients(prev => [saved, ...prev]);
      setNextIds((prev: any) => ({ ...prev, client: prev.client + 1 }));
    }
    try { 
      await upsertClient(saved); 
      showToast('Cliente salvo com sucesso!', 'success');
    } catch(err: any) { 
      console.error('Erro ao salvar cliente:', err);
      if ('id' in clientData) {
        const originalClient = clients.find(c => c.id === clientData.id);
        if (originalClient) setClients(prev => prev.map(c => c.id === clientData.id ? originalClient : c));
      } else {
        setClients(prev => prev.filter(c => c.id !== saved.id));
      }
      showToast(`Erro ao salvar cliente no banco: ${err?.message || 'Falha de conexão'}`, 'error');
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    const originalClients = [...clients];
    setClients(prev => prev.filter(c => c.id !== clientId));
    try {
      await deleteClient(clientId);
      showToast('Cliente excluído com sucesso do banco de dados.', 'success');
    } catch (err: any) {
      console.error('Erro ao excluir cliente:', err);
      setClients(originalClients);
      showToast(`Erro ao excluir cliente: ${err?.message || 'Falha de conexão'}. Operação revertida.`, 'error');
    }
  };
  
  const handleDeleteCargo = async (cargoId: string) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    if (!currentUser || currentUser.profile !== UserProfile.Admin) return;
    
    const relatedShipments = shipments.filter(s => s.cargoId === cargoId);
    const confirmMsg = relatedShipments.length > 0
      ? `A carga ${cargoId} possui ${relatedShipments.length} embarque(s) associado(s). Se você excluir a carga, os embarques NÃO serão excluídos, mas poderão ficar sem os detalhes da carga original na visualização. Deseja excluir a carga e manter os embarques?`
      : `Tem certeza que deseja excluir permanentemente a carga ${cargoId}?`;

    if (confirm(confirmMsg)) {
        try {
            await deleteCargo(cargoId);
            setCargos(prev => prev.filter(c => c.id !== cargoId));
            showToast("Carga excluída com sucesso. Os embarques vinculados foram preservados.", 'success');
        } catch (error) {
            console.error('Erro ao excluir carga:', error);
            showToast("Erro ao excluir carga. Verifique o console.", 'error');
        }
    }
  };


  const handleDeleteShipment = async (shipmentId: string) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    if (!currentUser || currentUser.profile !== UserProfile.Admin) return;
    
    const shipmentToDelete = shipments.find(s => s.id === shipmentId);
    if (!shipmentToDelete) return;

    if (confirm(`Tem certeza que deseja excluir permanentemente o embarque ${shipmentId}?`)) {
        try {
            await deleteShipment(shipmentId);
            setShipments(prev => prev.filter(s => s.id !== shipmentId));

            // Atualizar volumes da carga
            const wasActive = shipmentToDelete.status !== ShipmentStatus.Cancelado;
            const relatedCargo = cargos.find(c => c.id === shipmentToDelete.cargoId);
            
            if (relatedCargo && wasActive) {
                const remainingActiveShipments = shipments.filter(s => s.cargoId === shipmentToDelete.cargoId && s.id !== shipmentId && s.status !== ShipmentStatus.Cancelado);
                const newScheduledVolume = remainingActiveShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
                const newLoadedVolume = remainingActiveShipments
                  .filter(s => Object.values(ShipmentStatus).indexOf(s.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga))
                  .reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);

                const updatedCargo: Cargo = { 
                    ...relatedCargo, 
                    scheduledVolume: Math.max(0, newScheduledVolume), 
                    loadedVolume: Math.max(0, newLoadedVolume), 
                    history: [...relatedCargo.history, createHistoryLog(`Embarque ${shipmentId} EXCLUÍDO pelo Administrador. Volumes ajustados.`)]
                };
                
                setCargos(prevCargos => prevCargos.map(cargo => cargo.id === relatedCargo.id ? updatedCargo : cargo));
                await upsertCargo(updatedCargo);
            }
            showToast("Embarque excluído com sucesso e volumes da carga recalculados.", 'success');
        } catch (error) {
            console.error('Erro ao excluir embarque:', error);
            showToast("Erro ao excluir embarque. Verifique o console.", 'error');
        }
    }
  };

  const handleSaveOwner = async (ownerData: Owner | Omit<Owner, 'id'>) => {
    let saved: Owner;
    if ('id' in ownerData) {
      saved = ownerData;
      setOwners(prev => prev.map(o => o.id === ownerData.id ? ownerData : o));
    } else {
      const newId = formatId(nextIds.owner, 'OWN');
      saved = { ...ownerData, id: newId };
      setOwners(prev => [saved, ...prev]);
      setNextIds((prev: any) => ({ ...prev, owner: prev.owner + 1 }));
    }
    try { 
      await upsertOwner(saved); 
      showToast('Proprietário salvo com sucesso!', 'success');
    } catch(err: any) { 
      console.error('Erro ao salvar proprietário:', err);
      if ('id' in ownerData) {
        const originalOwner = owners.find(o => o.id === ownerData.id);
        if (originalOwner) setOwners(prev => prev.map(o => o.id === ownerData.id ? originalOwner : o));
      } else {
        setOwners(prev => prev.filter(o => o.id !== saved.id));
      }
      showToast(`Erro ao salvar proprietário: ${err?.message || 'Falha de conexão'}`, 'error');
    }
  };

  const handleDeleteOwner = async (ownerId: string) => {
    const originalOwners = [...owners];
    setOwners(prev => prev.filter(o => o.id !== ownerId));
    try {
      await deleteOwner(ownerId);
      showToast('Proprietário excluído com sucesso do banco de dados.', 'success');
    } catch (err: any) {
      console.error('Erro ao excluir proprietário:', err);
      setOwners(originalOwners);
      showToast(`Erro ao excluir proprietário: ${err?.message || 'Falha de conexão'}. Operação revertida.`, 'error');
    }
  };

  const handleSaveDriver = async (driverData: Driver | Omit<Driver, 'id'>) => {
    let saved: Driver;
    if ('id' in driverData) {
      saved = driverData;
      setDrivers(prev => prev.map(d => d.id === driverData.id ? driverData : d));
    } else {
      const newId = formatId(nextIds.driver, 'DRV');
      saved = { ...driverData, id: newId };
      setDrivers(prev => [saved, ...prev]);
      setNextIds((prev: any) => ({ ...prev, driver: prev.driver + 1 }));
    }
    try { 
      await upsertDriver(saved); 
      showToast('Motorista salvo com sucesso!', 'success');
    } catch(err: any) { 
      console.error('Erro ao salvar motorista:', err); 
      if ('id' in driverData) {
        const originalDriver = drivers.find(d => d.id === driverData.id);
        if (originalDriver) setDrivers(prev => prev.map(d => d.id === driverData.id ? originalDriver : d));
      } else {
        setDrivers(prev => prev.filter(d => d.id !== saved.id));
      }
      showToast(`Erro ao salvar motorista: ${err.message || 'Erro desconhecido'}`, 'error');
    }
  };

  const handleDeleteDriver = async (driverId: string) => {
    const originalDrivers = [...drivers];
    setDrivers(prev => prev.filter(d => d.id !== driverId));
    try {
      await deleteDriver(driverId);
      showToast('Motorista excluído com sucesso do banco de dados.', 'success');
    } catch (err: any) {
      console.error('Erro ao excluir motorista:', err);
      setDrivers(originalDrivers);
      showToast(`Erro ao excluir motorista: ${err?.message || 'Falha de conexão'}. Operação revertida.`, 'error');
    }
  };

  const handleSaveVehicle = async (vehicleData: Vehicle | Omit<Vehicle, 'id'>) => {
    let saved: Vehicle;
    if ('id' in vehicleData) {
      saved = vehicleData;
      setVehicles(prev => prev.map(v => v.id === vehicleData.id ? vehicleData : v));
    } else {
      const newId = formatId(nextIds.vehicle, 'VEH');
      saved = { ...vehicleData, id: newId };
      setVehicles(prev => [saved, ...prev]);
      setNextIds((prev: any) => ({ ...prev, vehicle: prev.vehicle + 1 }));
    }
    try { 
      await upsertVehicle(saved); 
      showToast('Veículo salvo com sucesso!', 'success');
    } catch(err: any) { 
      console.error('Erro ao salvar veículo:', err); 
      if ('id' in vehicleData) {
        const originalVehicle = vehicles.find(v => v.id === vehicleData.id);
        if (originalVehicle) setVehicles(prev => prev.map(v => v.id === vehicleData.id ? originalVehicle : v));
      } else {
        setVehicles(prev => prev.filter(v => v.id !== saved.id));
      }
      showToast(`Erro ao salvar veículo: ${err.message || 'Erro desconhecido'}`, 'error');
    }
  };

  const handleDeleteVehicle = async (vehicleId: string) => {
    const originalVehicles = [...vehicles];
    setVehicles(prev => prev.filter(v => v.id !== vehicleId));
    try {
      await deleteVehicle(vehicleId);
      showToast('Veículo excluído com sucesso do banco de dados.', 'success');
    } catch (err: any) {
      console.error('Erro ao excluir veículo:', err);
      setVehicles(originalVehicles);
      showToast(`Erro ao excluir veículo: ${err?.message || 'Falha de conexão'}. Operação revertida.`, 'error');
    }
  };

  const handleSaveProduct = async (productData: Product | Omit<Product, 'id'>) => {
    let saved: Product;
    if ('id' in productData) {
      saved = productData;
      setProducts(prev => prev.map(p => p.id === productData.id ? productData : p));
    } else {
      const newId = `PRD-${String(nextIds.product).padStart(3, '0')}`;
      saved = { ...productData, id: newId };
      setProducts(prev => [saved, ...prev]);
      setNextIds((prev: any) => ({ ...prev, product: prev.product + 1 }));
    }
    try { await upsertProduct(saved); } catch(err) { console.error('Erro ao salvar produto:', err); }
    showToast('Produto salvo com sucesso!', 'success');
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    try {
      await deleteProduct(productId);
      setProducts(prev => prev.filter(p => p.id !== productId));
      showToast('Produto excluído com sucesso.', 'success');
    } catch (err) {
      console.error('Erro ao excluir produto:', err);
      showToast('Erro ao excluir produto.', 'error');
    }
  };
  
  const handleSaveLoad = async (loadData: Cargo | Omit<Cargo, 'id' | 'history' | 'createdAt' | 'createdById'>) => {
    // Sanitize branchId to avoid FK violations ('' is not a valid UUID)
    if (loadData.branchId === '') {
        delete loadData.branchId;
    }

    if ('id' in loadData) {
      const oldCargo = cargos.find(l => l.id === loadData.id);

      if (!oldCargo) return;

      const changes: string[] = [];
      (Object.keys(loadData) as Array<keyof Cargo>).forEach(key => {
        if (key === 'scheduledVolume' || key === 'loadedVolume') return;

        const oldValue: any = oldCargo[key];
        const newValue: any = loadData[key];

        if (key !== 'id' && key !== 'history' && key !== 'createdAt' && oldValue !== newValue) {
          if (key === 'dailySchedule' && JSON.stringify(oldValue || []) === JSON.stringify(newValue || [])) {
            return;
          }
          const fieldName = FIELD_TRANSLATIONS[key] || key;
          let oldDisplayValue = oldValue;
          let newDisplayValue = newValue;

          switch (key) {
            case 'clientId':
              oldDisplayValue = clients.find(c => c.id === oldValue)?.nomeFantasia || oldValue;
              newDisplayValue = clients.find(c => c.id === newValue)?.nomeFantasia || newValue;
              break;
            case 'productId':
              oldDisplayValue = products.find(p => p.id === oldValue)?.name || oldValue;
              newDisplayValue = products.find(p => p.id === newValue)?.name || newValue;
              break;
            case 'createdById':
              oldDisplayValue = users.find(u => u.id === oldValue)?.name || oldValue;
              newDisplayValue = users.find(u => u.id === newValue)?.name || newValue;
              break;
            case 'hasIcms':
            case 'requiresScheduling':
              oldDisplayValue = oldValue ? 'Sim' : 'Não';
              newDisplayValue = newValue ? 'Sim' : 'Não';
              break;
            case 'companyFreightValuePerTon':
            case 'driverFreightValuePerTon':
              oldDisplayValue = oldValue?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) ?? 'N/A';
              newDisplayValue = newValue?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) ?? 'N/A';
              break;
            case 'totalVolume':
              oldDisplayValue = `${oldValue} ton`;
              newDisplayValue = `${newValue} ton`;
              break;
            case 'icmsPercentage':
              oldDisplayValue = `${oldValue}%`;
              newDisplayValue = `${newValue}%`;
              break;
            case 'originCoords':
            case 'destinationCoords':
              oldDisplayValue = oldValue ? `Lat: ${oldValue.lat.toFixed(4)}, Lng: ${oldValue.lng.toFixed(4)}` : 'N/A';
              newDisplayValue = newValue ? `Lat: ${newValue.lat.toFixed(4)}, Lng: ${newValue.lng.toFixed(4)}` : 'N/A';
              break;
            case 'dailySchedule':
              oldDisplayValue = Array.isArray(oldValue) && oldValue.length > 0 ? `${oldValue.length} dias agendados` : (oldValue === "" ? 'Vazio' : 'N/A');
              newDisplayValue = Array.isArray(newValue) && newValue.length > 0 ? `${newValue.length} dias agendados` : 'Vazio';
              break;
            case 'freightLegs':
              oldDisplayValue = Array.isArray(oldValue) && oldValue.length > 0 ? `${oldValue.length} trechos` : 'Padrão';
              newDisplayValue = Array.isArray(newValue) && newValue.length > 0 ? `${newValue.length} trechos` : 'Padrão';
              break;
          }
          changes.push(`${fieldName} alterado de "${oldDisplayValue}" para "${newDisplayValue}"`);
        }
      });

      let updatedCargo: Cargo;
      if (changes.length > 0) {
        const newHistory = createHistoryLog(`Carga atualizada: ${changes.join('; ')}.`);
        updatedCargo = { ...oldCargo, ...loadData, history: [...oldCargo.history, newHistory] };
      } else {
        updatedCargo = { ...oldCargo, ...loadData };
      }

      setCargos(prev => prev.map(l => l.id === loadData.id ? updatedCargo : l));
      try {
        await upsertCargo(updatedCargo);
      } catch (err: any) {
        console.error('Erro ao salvar carga no Supabase:', err);
        const errorMessage = err?.message || 'Erro desconhecido ao salvar no banco de dados.';
        showToast(`[ERRO CRÍTICO] A carga não pôde ser atualizada no banco de dados: ${errorMessage}`, 'error');
      }
    } else { 
      if (!currentUser) return;
      
      const duplicatedFromSeq = (loadData as any).duplicatedFromSequenceId;
      const cleanLoadData = { ...loadData } as any;
      delete cleanLoadData.duplicatedFromSequenceId;

      // Gerar um ID temporário para atualização otimista na UI
      const tempId = `TEMP-${Date.now()}`;
      const newLoad: Cargo = {
        ...cleanLoadData,
        id: tempId,
        createdAt: new Date().toISOString(),
        createdById: cleanLoadData.createdById || currentUser.id,
        history: [createHistoryLog(
          duplicatedFromSeq
            ? `Carga criada a partir da duplicação da Carga #${duplicatedFromSeq}`
            : `Carga iniciada (Aguardando ID do servidor)`
        )],
      } as Cargo;

      
      // Atualização otimista
      setCargos(prev => [newLoad, ...prev]);
      
      try {
        // O servidor irá ignorar o tempId e gerar o real CRG-XXX via Trigger
        const savedCargo = await insertCargo(newLoad);
        
        // Atualiza o estado local com o ID real retornado pelo banco
        setCargos(prev => prev.map(c => c.id === tempId ? savedCargo : c));
        
        if (offerToConvert) {
          const updatedOffer = {
            ...offerToConvert, 
            cargoId: savedCargo.id,
            status: FreightOfferStatus.Aceita,
            history: [
              ...(offerToConvert.history || []),
              {
                id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
                userId: currentUser?.id || '',
                timestamp: new Date().toISOString(),
                description: `Carga #${savedCargo.sequenceId || savedCargo.id} criada a partir da oferta.`
              }
            ]
          };
          await upsertFreightOffer(updatedOffer);
          setFreightOffers(prev => prev.map(o => o.id === offerToConvert.id ? updatedOffer : o));
          setOfferToConvert(null);
        }
        
        // Sincroniza o contador local de IDs para evitar saltos desnecessários (opcional)
        const match = savedCargo.id.match(/-(\d+)$/);
        if (match) {
          const newNum = parseInt(match[1], 10);
          if (!isNaN(newNum)) {
            setNextIds((prev: any) => ({ ...prev, cargo: Math.max(prev.cargo || 0, newNum + 1) }));
          }
        }
        
      } catch (err: any) {
        console.error('Erro ao salvar carga no Supabase:', err);
        // Remove a carga temporária em caso de erro (rollback)
        setCargos(prev => prev.filter(c => c.id !== tempId));
        
        const errorMessage = err?.message || 'Erro desconhecido ao salvar no banco de dados.';
        showToast(`[ERRO CRÍTICO] A carga não pôde ser salva no banco de dados: ${errorMessage}. Verifique as informações preenchidas.`, 'error');
      }
    }
  };

  // Online Presence & Heartbeat for logged-in user
  useEffect(() => {
    if (!currentUser?.id) {
      setOnlineUserIds(new Set());
      return;
    }

    const isDriver = currentUser.profile === UserProfile.Motorista;
    if (!isDriver) {
      recordUserAccess(currentUser.id, false);
    }

    const presenceChannel = supabase.channel('rodo-online-users', {
      config: { presence: { key: currentUser.id } },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            userId: currentUser.id,
            onlineAt: new Date().toISOString(),
          });
        }
      });

    const heartbeatInterval = setInterval(() => {
      if (!isDriver) {
        recordUserAccess(currentUser.id, false);
      }
    }, 60000);

    return () => {
      clearInterval(heartbeatInterval);
      presenceChannel.unsubscribe();
    };
  }, [currentUser?.id, currentUser?.profile]);

  const handleSaveUser = async (userData: User | Omit<User, 'id'>) => {
    const isNew = !('id' in userData) || !userData.id;
    const normalizedEmail = userData.email?.trim().toLowerCase();

    // Validação de e-mail duplicado no frontend antes de enviar
    const emailConflict = users.find(u => 
      u.email?.trim().toLowerCase() === normalizedEmail && (!('id' in userData) || u.id !== userData.id)
    );

    if (emailConflict) {
      showToast('Já existe um usuário cadastrado com este e-mail.', 'error');
      return;
    }

    let saved: User;
    if (!isNew && 'id' in userData) {
      const existingUser = users.find(u => u.id === userData.id);
      const changes: string[] = [];
      if (existingUser) {
        if (existingUser.name !== userData.name) changes.push(`Nome alterado de "${existingUser.name}" para "${userData.name}".`);
        if (existingUser.email !== normalizedEmail) changes.push(`E-mail alterado de "${existingUser.email}" para "${normalizedEmail}".`);
        if ((existingUser.phone || '') !== (userData.phone || '')) changes.push(`Telefone alterado de "${existingUser.phone || 'N/A'}" para "${userData.phone || 'N/A'}".`);
        if (existingUser.profile !== userData.profile) changes.push(`Perfil alterado de "${existingUser.profile}" para "${userData.profile}".`);
        if (existingUser.active !== userData.active) changes.push(`Status alterado para "${userData.active ? 'Ativo' : 'Inativo'}".`);
        if ((existingUser.branchId || '') !== (userData.branchId || '')) changes.push(`Filial alterada.`);
        if ((existingUser.leaderId || '') !== (userData.leaderId || '')) changes.push(`Gestor GO vinculado alterado.`);
        if (
          existingUser.shipperCommissionType !== userData.shipperCommissionType ||
          existingUser.shipperCommissionPerTon !== userData.shipperCommissionPerTon ||
          existingUser.shipperCommissionPercentage !== userData.shipperCommissionPercentage ||
          existingUser.shipperCommissionScope !== userData.shipperCommissionScope ||
          existingUser.shipperCommissionBranchId !== userData.shipperCommissionBranchId
        ) {
          changes.push(`Modelo de comissionamento do embarcador atualizado.`);
        }
        if (
          existingUser.leaderProfitCommissionRate !== userData.leaderProfitCommissionRate ||
          existingUser.leaderRevenueCommissionRate !== userData.leaderRevenueCommissionRate
        ) {
          changes.push(`Alíquotas de comissão do Gestor GO atualizadas.`);
        }
        if (userData.password && userData.password.trim()) {
          changes.push(
            userData.password.trim() === 'Rodo2026' && userData.requirePasswordChange
              ? `Senha resetada para o padrão (Rodo2026).`
              : `Senha alterada.`
          );
        }
      }
      const prevHistory = existingUser?.history || [];
      const newHistoryEntry =
        changes.length > 0
          ? [createHistoryLog(changes.join(' ')), ...prevHistory].slice(0, 100)
          : prevHistory;

      saved = {
        ...existingUser,
        ...userData,
        email: normalizedEmail,
        history: newHistoryEntry,
      } as User;
      setUsers(prev => prev.map(u => u.id === userData.id ? { ...u, ...saved } : u));
    } else {
      // Gera ID sequencial único evitando qualquer colisão com usuários existentes
      let maxNum = 100;
      for (const u of users) {
        if (u.id) {
          const match = u.id.match(/-(\d+)$/);
          if (match) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxNum) maxNum = num;
          }
        }
      }
      let candidateNum = Math.max(maxNum + 1, (nextIds?.user || 100));
      while (users.some(u => u.id === `USR-${String(candidateNum).padStart(3, '0')}`)) {
        candidateNum++;
      }
      const newId = `USR-${String(candidateNum).padStart(3, '0')}`;
      saved = {
        ...userData,
        id: newId,
        email: normalizedEmail,
        history: [createHistoryLog(`Usuário cadastrado no sistema (Perfil: ${userData.profile}).`)],
      } as User;
      
      // Atualização otimista
      setUsers(prev => [saved, ...prev]);
      setNextIds((prev: any) => ({ ...prev, user: candidateNum + 1 }));
    }

    try {
      const persisted = await upsertUser(saved);
      if (persisted) {
        setUsers(prev => prev.map(u => u.id === saved.id ? persisted : u));
      }
      showToast(isNew ? 'Usuário cadastrado com sucesso!' : 'Usuário atualizado com sucesso!', 'success');
    } catch (err: any) {
      console.error('Erro ao salvar usuário:', err);
      // Rollback se for novo usuário
      if (isNew) {
        setUsers(prev => prev.filter(u => u.id !== saved.id));
      }
      
      let errorMsg = 'Erro ao salvar usuário no banco de dados.';
      if (err?.code === '23505' || err?.message?.includes('app_users_email_key') || err?.message?.includes('duplicate key')) {
        errorMsg = 'Erro: Este e-mail já está em uso no banco de dados.';
      } else if (err?.message) {
        errorMsg = `Erro: ${err.message}`;
      }
      showToast(errorMsg, 'error');
    }
  };
  
  const handleDeleteUser = async (userId: string) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    if (!currentUser || currentUser.profile !== UserProfile.Admin) return;
    if (userId === currentUser.id) {
        showToast("Você não pode excluir seu próprio usuário.", 'warning');
        return;
    }
    
    if (confirm('Tem certeza que deseja excluir este usuário?')) {
        try {
            await deleteUser(userId);
            setUsers(prev => prev.filter(u => u.id !== userId));
            showToast("Usuário excluído com sucesso.", 'success');
        } catch (error) {
            console.error('Erro ao excluir usuário:', error);
            showToast("Erro ao excluir usuário. Verifique o console.", 'error');
        }
    }
  };

  const handleSaveBranch = async (branchData: Branch | Omit<Branch, 'id' | 'createdAt'>) => {
    let saved: Branch;
    if ('id' in branchData) {
      saved = branchData;
      setBranches(prev => prev.map(b => b.id === branchData.id ? branchData : b));
    } else {
      const newId = `FIL-${String(nextIds.branch).padStart(3, '0')}`;
      saved = { ...branchData, id: newId, createdAt: new Date().toISOString() } as Branch;
      setBranches(prev => [saved, ...prev]);
      setNextIds((prev: any) => ({ ...prev, branch: prev.branch + 1 }));
    }
    try { 
      await upsertBranch(saved); 
      showToast('Filial salva com sucesso!', 'success');
    } catch(err: any) { 
      console.error('Erro ao salvar filial:', err);
      if ('id' in branchData) {
        const originalBranch = branches.find(b => b.id === branchData.id);
        if (originalBranch) setBranches(prev => prev.map(b => b.id === branchData.id ? originalBranch : b));
      } else {
        setBranches(prev => prev.filter(b => b.id !== saved.id));
      }
      showToast(`Erro ao salvar filial: ${err?.message || 'Falha no banco de dados'}`, 'error');
    }
  };

  const handleDeleteBranch = async (branchId: string) => {
    if (!window.confirm("Tem certeza que deseja excluir permanentemente esta informação?")) return;
    if (!currentUser || currentUser.profile !== UserProfile.Admin) return;
    if (confirm('Tem certeza que deseja excluir esta filial?')) {
      try {
        await deleteBranch(branchId);
        setBranches(prev => prev.filter(b => b.id !== branchId));
        showToast('Filial excluída com sucesso.', 'success');
      } catch (err) {
        console.error('Erro ao excluir filial:', err);
        showToast('Erro ao excluir filial.', 'error');
      }
    }
  };

  const handleRevertShipmentStatus = async (shipmentId: string) => {
    const shipment = shipments.find(s => s.id === shipmentId);
    if (!shipment || !currentUser) return;
    
    if (![UserProfile.Admin, UserProfile.Diretor, UserProfile.Fiscal, UserProfile.Supervisor, UserProfile.Coordenador, UserProfile.AgenciadorLider, UserProfile.AgenciadorEmbarque].includes(currentUser.profile)) {
        showToast("Apenas administradores, diretores, fiscais ou supervisores podem reverter o status.", 'warning');
        return;
    }

    const currentStatus = shipment.status;
    let historyCopy = shipment.statusHistory ? [...shipment.statusHistory] : [];
    let previousStatus: ShipmentStatus | undefined;

    if (historyCopy.length > 1) {
        historyCopy.pop(); // Remove the current status entry
        const previousStatusEntry = historyCopy[historyCopy.length - 1];
        previousStatus = previousStatusEntry.status;
    } else {
        // Fallback para a ordem inversa estrita: 9 -> 8 -> 7 -> 6 -> 5 -> 4 -> 3 -> 2 -> 1
        previousStatus = prevStatusMap[currentStatus];
        if (currentStatus === ShipmentStatus.AguardandoDescarga) {
            const relatedCargo = cargos.find(c => c.id === shipment.cargoId);
            if (!relatedCargo?.requiresScheduling) {
                previousStatus = ShipmentStatus.AguardandoAdiantamento;
            }
        }
        if (previousStatus) {
            historyCopy = [{ status: previousStatus, timestamp: new Date().toISOString(), userId: currentUser.id }];
        }
    }

    if (!previousStatus) {
        showToast("Não há status anterior para reverter.", 'info');
        return;
    }

    const docTypeToRemove = REQUIRED_DOCUMENT_MAP[previousStatus];
    const updatedDocuments = { ...(shipment.documents || {}) };
    if (docTypeToRemove && updatedDocuments[docTypeToRemove]) {
        delete updatedDocuments[docTypeToRemove];
    }

    let updatedCargo: Cargo | undefined;
    if (currentStatus === ShipmentStatus.Cancelado) {
        const cargo = cargos.find(c => c.id === shipment.cargoId);
        if (cargo) {
            const activeShipments = shipments.filter(s => s.cargoId === shipment.cargoId && s.id !== shipmentId && s.status !== ShipmentStatus.Cancelado);
            const currentScheduled = activeShipments.reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0);
            const availableBalance = Math.max(0, (Number(cargo.totalVolume) || 0) - currentScheduled);

            if (shipment.shipmentTonnage > (availableBalance + 0.001)) {
                showToast(`Não é possível reativar o embarque: Saldo insuficiente na carga (Disponível: ${availableBalance.toLocaleString('pt-BR')} ton, Embarque: ${shipment.shipmentTonnage.toLocaleString('pt-BR')} ton).`, 'error');
                return;
            }

            const newScheduledVolume = currentScheduled + shipment.shipmentTonnage;
            const isLoaded = Object.values(ShipmentStatus).indexOf(previousStatus) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga);
            const newLoadedVolume = activeShipments
              .filter(s => Object.values(ShipmentStatus).indexOf(s.status) >= Object.values(ShipmentStatus).indexOf(ShipmentStatus.AguardandoDescarga))
              .reduce((sum, s) => sum + (Number(s.shipmentTonnage) || 0), 0) + (isLoaded ? shipment.shipmentTonnage : 0);

            updatedCargo = {
                ...cargo,
                scheduledVolume: newScheduledVolume,
                loadedVolume: newLoadedVolume,
                history: [...cargo.history, createHistoryLog(`Volume agendado recomposto em ${shipment.shipmentTonnage} ton devido à reativação do embarque ${shipmentId} (Status revertido para ${previousStatus}).`)]
            };
        }
    } else if (currentStatus === ShipmentStatus.AguardandoDescarga) {
        const cargo = cargos.find(c => c.id === shipment.cargoId);
        if (cargo) {
            const newLoadedVolume = Math.max(0, cargo.loadedVolume - shipment.shipmentTonnage);
            updatedCargo = {
                ...cargo,
                loadedVolume: newLoadedVolume,
                history: [...cargo.history, createHistoryLog(`Volume carregado estornado devido à reversão do embarque ${shipmentId} (Status revertido para ${previousStatus}).`)]
            };
        }
    }

    const updatedShipment: Shipment = {
        ...shipment,
        status: previousStatus,
        statusHistory: historyCopy,
        documents: Object.keys(updatedDocuments).length > 0 ? updatedDocuments : undefined,
        history: [...shipment.history, createHistoryLog(`Status revertido de "${currentStatus}" para "${previousStatus}" por ${currentUser.name}. Anexos do último passo removidos.`)]
    };

    // Optimistic update antes de persistir
    recordRecentShipmentUpdate(shipmentId, previousStatus);
    setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? updatedShipment : s));
    if (updatedCargo) {
        setCargos(prev => prev.map(c => c.id === updatedShipment.cargoId ? updatedCargo! : c));
    }

    try {
        await upsertShipment(updatedShipment);
        if (updatedCargo) await upsertCargo(updatedCargo);
        showToast('Status do embarque revertido com sucesso!', 'success');
    } catch (err) {
        console.error('Erro ao salvar reversão:', err);
        // Rollback: restaura estado original em caso de falha
        setShipments((prev: Shipment[]) => prev.map(s => s.id === shipmentId ? shipment : s));
        if (updatedCargo) {
            const originalCargo = cargos.find(c => c.id === shipment.cargoId);
            if (originalCargo) {
                setCargos(prev => prev.map(c => c.id === originalCargo.id ? originalCargo : c));
            }
        }
        showToast("Erro ao salvar a reversão no banco de dados. Status restaurado.", 'error');
    }
  };

  const handleReactivateLoad = async (cargoToReactivate: Cargo) => {
    if (!currentUser) return;
    
    const updatedCargo: Cargo = {
      ...cargoToReactivate,
      status: CargoStatus.EmAndamento,
      history: [...cargoToReactivate.history, createHistoryLog(`Carga reativada por ${currentUser.name}. Status alterado de "${cargoToReactivate.status}" para "Em Andamento".`)]
    };

    setCargos(prev => prev.map(c => c.id === cargoToReactivate.id ? updatedCargo : c));
    try {
      await upsertCargo(updatedCargo);
    } catch (err) {
      console.error('Erro ao reativar carga:', err);
      showToast("Erro ao reativar carga no banco de dados.", 'error');
    }
  };

  const handleSuspendLoad = async (cargoToSuspend: Cargo) => {
    if (!currentUser) return;
    
    const updatedCargo: Cargo = {
      ...cargoToSuspend,
      status: CargoStatus.Suspensa,
      history: [...cargoToSuspend.history, createHistoryLog(`Carga suspensa por ${currentUser.name}.`)]
    };

    setCargos(prev => prev.map(c => c.id === cargoToSuspend.id ? updatedCargo : c));
    try {
      await upsertCargo(updatedCargo);
    } catch (err) {
      console.error('Erro ao suspender carga:', err);
      showToast("Erro ao suspender carga no banco de dados.", 'error');
    }
  };

  // --- RENDER LOGIC ---
  const renderPage = () => {
    if (!currentUser) return null;

    // We moved the isLoading check to the top-level to prevent race conditions during login.

    if (loadError) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: '16px' }}>
          <p style={{ color: '#ef4444', fontSize: '16px' }}>{loadError}</p>
          <button onClick={() => window.location.reload()} style={{ padding: '8px 16px', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>Tentar novamente</button>
        </div>
      );
    }


    const isMotorista = currentUser.profile === UserProfile.Motorista || String(currentUser.profile).toLowerCase() === 'motorista';

    const pageFallback = (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3 text-slate-500">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-medium">Carregando módulo...</span>
      </div>
    );

    if (isMotorista) {
      return (
        <React.Suspense fallback={pageFallback}>
          <Routes>
            <Route path="/" element={<Navigate to="/operational-loads" replace />} />
            <Route path="/dashboard" element={<Navigate to="/operational-loads" replace />} />
            <Route path="/operational-loads" element={<OperationalLoadsPage loads={inProgressLoads} clients={clients} products={products} drivers={drivers} vehicles={vehicles} onCreateShipment={handleCreateShipment} onSaveLoad={handleSaveLoad} onReactivateLoad={handleReactivateLoad} onSuspendLoad={handleSuspendLoad} currentUser={currentUser} profilePermissions={profilePermissions} shipments={visibleShipments} allShipments={shipments} users={users} onDeleteLoad={handleDeleteCargo} onUpdatePrice={handleUpdateShipmentPrice} onRequestLoadOrder={handleRequestLoadOrder} onModalStateChange={setIsAnyModalOpen} onDeleteAttachment={handleDeleteShipmentAttachment} branches={branches} stays={stays} tickets={tickets} onUpdateAttachment={handleUpdateShipmentAttachment} onAddAttachments={handleAddShipmentAttachments} onLogout={handleLogout} companyLogo={companyLogo} />} />
            <Route path="/operational-map" element={<OperationalMapPage cargos={cargos} shipments={shipments} clients={clients} products={products} drivers={drivers} vehicles={vehicles} onCreateShipment={handleCreateShipment} currentUser={currentUser} users={users} onModalStateChange={setIsAnyModalOpen} onDeleteAttachment={handleDeleteShipmentAttachment} companyLogo={companyLogo} />} />
            <Route path="*" element={<Navigate to="/operational-loads" replace />} />
          </Routes>
        </React.Suspense>
      );
    }

    return (
      <React.Suspense fallback={pageFallback}>
        <Routes>
          <Route path="/" element={<DashboardPage cargos={visibleLoads} shipments={visibleShipments} users={users} currentUser={currentUser} clients={clients} products={products} companyLogo={companyLogo} vehicles={vehicles} drivers={drivers} onDeleteAttachment={handleDeleteShipmentAttachment} onUpdatePrice={handleUpdateShipmentPrice} onUpdateAttachment={handleUpdateShipmentAttachment} onUpdateShipmentData={handleUpdateShipmentData} onAddAttachments={handleAddShipmentAttachments} freightOffers={freightOffers} onSaveFreightOffer={handleSaveFreightOffer} onAcceptFreightOffer={handleAcceptFreightOffer} onConvertToCargo={(offer) => { setOfferToConvert(offer); setCurrentPage('loads'); }} onCreateShipment={handleCreateShipment} allShipments={shipments} stays={stays} />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="/clients" element={<ClientsPage clients={clients} setClients={setClients} onSaveClient={handleSaveClient} onDeleteClient={handleDeleteClient} currentUser={currentUser} profilePermissions={profilePermissions} />} />
          <Route path="/owners" element={<OwnersPage owners={owners} setOwners={setOwners} onSaveOwner={handleSaveOwner} onDeleteOwner={handleDeleteOwner} currentUser={currentUser} profilePermissions={profilePermissions} />} />
          <Route path="/drivers" element={<DriversPage drivers={drivers} setDrivers={setDrivers} onSaveDriver={handleSaveDriver} onDeleteDriver={handleDeleteDriver} owners={owners} currentUser={currentUser} profilePermissions={profilePermissions} shipments={visibleShipments} cargos={cargos} />} />
          <Route path="/vehicles" element={<VehiclesPage vehicles={vehicles} setVehicles={setVehicles} onSaveVehicle={handleSaveVehicle} onDeleteVehicle={handleDeleteVehicle} owners={owners} currentUser={currentUser} profilePermissions={profilePermissions} shipments={visibleShipments} cargos={cargos} />} />
          <Route path="/loads" element={<LoadsPage loads={activeLoads} setLoads={setCargos} clients={clients} products={products} onSaveLoad={handleSaveLoad} onReactivateLoad={handleReactivateLoad} onSuspendLoad={handleSuspendLoad} onUpdatePrice={handleUpdateShipmentPrice} currentUser={currentUser} profilePermissions={profilePermissions} users={users} shipments={visibleShipments} allShipments={shipments} onDeleteLoad={handleDeleteCargo} onModalStateChange={setIsAnyModalOpen} companyLogo={companyLogo} vehicles={vehicles} drivers={drivers} onDeleteAttachment={handleDeleteShipmentAttachment} branches={branches} stays={stays} tickets={tickets} offerToConvert={offerToConvert} setOfferToConvert={setOfferToConvert} onCreateShipment={handleCreateShipment} />} />
          <Route path="/products" element={<ProductsPage products={products} onSaveProduct={handleSaveProduct} onDeleteProduct={handleDeleteProduct} currentUser={currentUser} profilePermissions={profilePermissions} />} />
          <Route path="/shippers-receivers" element={<ShippersReceiversPage currentUser={currentUser} profilePermissions={profilePermissions} />} />
          <Route path="/shipments" element={<ShipmentsPage shipments={visibleShipments} cargos={cargos} clients={clients} products={products} drivers={drivers} vehicles={vehicles} currentUser={currentUser} profilePermissions={profilePermissions} users={users} onUpdateAttachment={handleUpdateShipmentAttachment} onAddAttachments={handleAddShipmentAttachments} onUpdatePrice={handleUpdateShipmentPrice} onConfirmCancel={handleConfirmCancelShipment} onUpdateAnttAndBankDetails={handleUpdateShipmentAnttAndBankDetails} onMarkArrival={handleMarkArrival} onTransferShipment={handleTransferShipment} onDeleteShipment={handleDeleteShipment} onRevertStatus={handleRevertShipmentStatus} onUpdateScheduledDateTime={handleUpdateScheduledDateTime} onUpdateShipmentData={handleUpdateShipmentData} onDeleteAttachment={handleDeleteShipmentAttachment} onSwapCargo={handleSwapCargo} onApproveShipment={handleApproveShipment} activeLocks={activeLocks} onModalStateChange={setIsAnyModalOpen} companyLogo={companyLogo} stays={stays} tickets={tickets} />} />
          <Route path="/operational-loads" element={<OperationalLoadsPage loads={inProgressLoads} clients={clients} products={products} drivers={drivers} vehicles={vehicles} onCreateShipment={handleCreateShipment} onSaveLoad={handleSaveLoad} onReactivateLoad={handleReactivateLoad} onSuspendLoad={handleSuspendLoad} currentUser={currentUser} profilePermissions={profilePermissions} shipments={visibleShipments} allShipments={shipments} users={users} onDeleteLoad={handleDeleteCargo} onUpdatePrice={handleUpdateShipmentPrice} onRequestLoadOrder={handleRequestLoadOrder} onModalStateChange={setIsAnyModalOpen} onDeleteAttachment={handleDeleteShipmentAttachment} branches={branches} stays={stays} tickets={tickets} onUpdateAttachment={handleUpdateShipmentAttachment} onAddAttachments={handleAddShipmentAttachments} onLogout={handleLogout} companyLogo={companyLogo} />} />
          <Route path="/operational-map" element={<OperationalMapPage cargos={cargos} shipments={shipments} clients={clients} products={products} drivers={drivers} vehicles={vehicles} onCreateShipment={handleCreateShipment} currentUser={currentUser} users={users} onModalStateChange={setIsAnyModalOpen} onDeleteAttachment={handleDeleteShipmentAttachment} companyLogo={companyLogo} />} />
          <Route path="/financial" element={!canAccessFinancialModule(currentUser) ? <Navigate to="/" replace /> : <FinancialPage shipments={visibleShipments} cargos={cargos} clients={clients} users={users} currentUser={currentUser} branches={branches} products={products} vehicles={vehicles} owners={owners} stays={stays} profilePermissions={profilePermissions} onUpdateShipmentData={handleUpdateShipmentData} />} />
          <Route path="/commissions" element={<Navigate to="/reports" replace />} />
          <Route path="/whatsapp" element={!can('read', currentUser, 'whatsapp', profilePermissions) ? <Navigate to="/" replace /> : <WhatsAppManagementPage currentUser={currentUser} />} />
          <Route path="/messenger" element={!can('read', currentUser, 'whatsapp', profilePermissions) ? <Navigate to="/" replace /> : <WhatsAppManagementPage currentUser={currentUser} />} />
          <Route path="/corporate-email" element={!can('read', currentUser, 'corporate-email', profilePermissions) ? <Navigate to="/" replace /> : <CorporateEmailPage currentUser={currentUser} users={users} companyLogo={companyLogo} clients={clients} branches={branches} profilePermissions={profilePermissions} />} />
          <Route path="/reports" element={!can('read', currentUser, 'reports', profilePermissions) ? <Navigate to="/" replace /> : <ReportsPage shipments={visibleShipments} embarcadores={visibleEmbarcadores} cargos={cargos} users={users} currentUser={currentUser} clients={clients} branches={branches} stays={stays} companyLogo={companyLogo} products={products} vehicles={vehicles} profilePermissions={profilePermissions} />} />
          <Route path="/users-register" element={<UsersPage users={users} setUsers={setUsers} onSaveUser={handleSaveUser} currentUser={currentUser} profilePermissions={profilePermissions} onSavePermissions={handleSavePermissions} clients={clients} onDeleteUser={handleDeleteUser} branches={branches} onlineUserIds={onlineUserIds} />} />
          <Route path="/appearance" element={<AppearancePage currentLogo={companyLogo} onSaveLogo={handleSaveLogo} currentTheme={themeImage} onSaveTheme={handleSaveThemeImage} themeMode={themeMode} onSaveThemeMode={handleSaveThemeMode} />} />
          <Route path="/system-monitor" element={<SystemMonitorPage currentUser={currentUser} profilePermissions={profilePermissions} onSavePermissions={handleSavePermissions} />} />
          <Route path="/shipment-history" element={<ShipmentHistoryPage shipments={visibleShipments} cargos={cargos} drivers={drivers} users={users} currentUser={currentUser} clients={clients} products={products} vehicles={vehicles} onDeleteShipment={handleDeleteShipment} onRevertStatus={handleRevertShipmentStatus} onDeleteAttachment={handleDeleteShipmentAttachment} onUpdatePrice={handleUpdateShipmentPrice} stays={stays} />} />
          <Route path="/load-history" element={<LoadHistoryPage loads={closedLoads} allLoads={cargos} clients={clients} products={products} users={users} branches={branches} currentUser={currentUser} profilePermissions={profilePermissions} shipments={shipments} onSaveLoad={handleSaveLoad} onDeleteLoad={handleDeleteCargo} onReactivateLoad={handleReactivateLoad} />} />
          <Route path="/operational-intelligence" element={!can('read', currentUser, 'operational-intelligence', profilePermissions) ? <Navigate to="/" replace /> : <OperationalIntelligencePage shipments={visibleShipments} cargos={cargos} users={users} currentUser={currentUser} clients={clients} branches={branches} vehicles={vehicles} drivers={drivers} products={products} stays={stays} companyLogo={companyLogo} onUpdatePrice={handleUpdateShipmentPrice} />} />
          <Route path="/layover-calculator" element={<LayoverCalculatorPage currentUser={currentUser} shipments={shipments} cargos={cargos} clients={clients} />} />
          <Route path="/freight-quote" element={<FreightQuotePage currentUser={currentUser} />} />
          <Route path="/tools-history" element={<ToolsHistoryPage currentUser={currentUser} shipments={shipments} cargos={cargos} clients={clients} />} />
          <Route path="/branches" element={<BranchesPage branches={branches} onSaveBranch={handleSaveBranch} onDeleteBranch={handleDeleteBranch} currentUser={currentUser} profilePermissions={profilePermissions} />} />
          <Route path="/freight-offers-history" element={!can('read', currentUser, 'freight-offers-history', profilePermissions) ? <Navigate to="/" replace /> : <FreightOffersHistoryPage currentUser={currentUser} freightOffers={freightOffers} clients={clients} products={products} cargos={cargos} onSaveFreightOffer={handleSaveFreightOffer} onDeleteFreightOffer={handleDeleteFreightOffer} onConvertToCargo={(offer) => { setOfferToConvert(offer); setCurrentPage('loads'); }} />} />
          <Route path="*" element={<DashboardPage cargos={activeLoads} shipments={visibleShipments} users={users} currentUser={currentUser} clients={clients} products={products} companyLogo={companyLogo} vehicles={vehicles} drivers={drivers} onDeleteAttachment={handleDeleteShipmentAttachment} onUpdatePrice={handleUpdateShipmentPrice} onUpdateAttachment={handleUpdateShipmentAttachment} onUpdateShipmentData={handleUpdateShipmentData} onAddAttachments={handleAddShipmentAttachments} freightOffers={freightOffers} onSaveFreightOffer={handleSaveFreightOffer} onAcceptFreightOffer={handleAcceptFreightOffer} onDeleteFreightOffer={handleDeleteFreightOffer} onCreateShipment={handleCreateShipment} allShipments={shipments} stays={stays} />} />
        </Routes>
      </React.Suspense>
    );
  };

  if (location.pathname === '/baixar-app') {
    return (
      <React.Suspense fallback={<div className="flex items-center justify-center min-h-screen bg-[#F8FAFC]"><div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div></div>}>
        <DownloadAppPage companyLogo={companyLogo} />
      </React.Suspense>
    );
  }

  if (location.pathname === '/webmail-window' && currentUser) {
    return (
      <React.Suspense fallback={<div className="flex items-center justify-center min-h-screen bg-slate-950"><div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div></div>}>
        <WebmailWindowPage currentUser={currentUser} users={users} />
      </React.Suspense>
    );
  }

  // Only show the full-screen loader if it's the initial load (no data yet) or checking auth
  if (isAuthChecking || isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', gap: '16px', background: '#f9fafb' }}>
        <div style={{ width: '48px', height: '48px', border: '4px solid #e5e7eb', borderTopColor: '#3b82f6', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
        <p style={{ color: '#6b7280', fontSize: '18px', fontWeight: 500 }}>Carregando Rodochagas Logística...</p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLogin={handleLogin} users={users} companyLogo={companyLogo} profilePermissions={profilePermissions} />;
  }

  const isDriverUser = currentUser.profile === UserProfile.Motorista || String(currentUser.profile).toLowerCase() === 'motorista';

  return (
    <div 
      className={`relative min-h-screen w-full flex flex-col font-sans portal-theme-bg transition-colors duration-300 ${
        themeMode === 'dark' 
          ? 'bg-[#0A1128] text-white selection:bg-[#F16421] selection:text-white' 
          : 'bg-[#F8FAFC] text-slate-900 selection:bg-[#1D3B8D] selection:text-white'
      }`}
      style={{ '--theme-bg': themeImage ? `url(${themeImage})` : 'none' } as React.CSSProperties}
    >
      {/* Dynamic Background Glows & Grid Pattern */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        {themeMode === 'dark' ? (
          <>
            <div className="absolute -top-[25%] -left-[10%] w-[650px] h-[650px] rounded-full bg-gradient-to-br from-[#1D3B8D]/30 to-[#0A1128] blur-3xl animate-pulse-glow" />
            <div className="absolute -bottom-[20%] -right-[10%] w-[600px] h-[600px] rounded-full bg-gradient-to-tr from-[#F16421]/15 to-transparent blur-3xl" />
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[400px] bg-blue-600/10 blur-[140px] rounded-full" />
            <div className="absolute inset-0 hero-grid-pattern opacity-40" />
          </>
        ) : (
          <>
            <div className="absolute -top-[25%] -left-[10%] w-[650px] h-[650px] rounded-full bg-gradient-to-br from-blue-200/40 to-transparent blur-3xl" />
            <div className="absolute -bottom-[20%] -right-[10%] w-[600px] h-[600px] rounded-full bg-gradient-to-tr from-orange-200/30 to-transparent blur-3xl" />
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[400px] bg-indigo-50/60 blur-[140px] rounded-full" />
            <div className="absolute inset-0 hero-grid-pattern-light opacity-30" />
          </>
        )}
      </div>

      <div className="relative z-10 flex flex-col h-screen">
        {!isDriverUser && (
          <TopNavBar
            user={currentUser}
            onLogout={handleLogout}
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
            profilePermissions={profilePermissions}
            companyLogo={companyLogo}
            onOpenTickets={() => setIsTicketModalOpen(true)}
            tickets={tickets}
            themeMode={themeMode}
            onToggleTheme={toggleThemeMode}
            onOpenSystemUpdates={() => setIsSystemUpdateModalOpen(true)}
          />
        )}
        <main className="relative z-0 flex-1 overflow-y-auto" style={{ zoom: isDriverUser ? 0.8 : 0.8 }}>
          <div className={isDriverUser ? "w-full" : "w-full px-6 py-8"}>
              {renderPage()}
          </div>
        </main>
      </div>
       <SystemUpdateModal
         isOpen={isSystemUpdateModalOpen}
         onClose={() => setIsSystemUpdateModalOpen(false)}
         currentUser={currentUser}
       />
       <SelectEmbarcadorModal
         isOpen={isSelectEmbarcadorModalOpen}
         onClose={() => setIsSelectEmbarcadorModalOpen(false)}
         onConfirm={handleConfirmRequestOrder}
         users={users}
         cargo={selectedCargoForRequest}
       />
       <TicketModal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
        tickets={tickets}
        users={users}
        currentUser={currentUser}
        onSave={handleSaveTicket}
        onUpdate={handleUpdateTicket}
        onDelete={handleDeleteTicket}
        cargos={cargos}
        shipments={shipments}
        onNavigateTo={(type) => {
          if (type === 'cargo') setCurrentPage('loads');
          if (type === 'shipment') setCurrentPage('shipments');
        }}
      />
      {currentUser?.requirePasswordChange && (
        <PasswordChangeModal 
          user={currentUser} 
          onPasswordChange={handlePasswordChange} 
          onCancel={handleLogout}
        />
      )}
    </div>
  );
};

export default App;
