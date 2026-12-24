// FIX: Moved Page type definition from App.tsx to here so it can be shared across modules.
// FIX: Added 'embarcadores' and 'operational-map' to the page list to resolve type errors.
export type Page = 'dashboard' | 'clients' | 'owners' | 'embarcadores' | 'drivers' | 'vehicles' | 'loads' | 'products' | 'shippers-receivers' | 'shipments' | 'financial' | 'reports' | 'operational-loads' | 'operational-map' | 'users-register' | 'commissions' | 'appearance' | 'shipment-history' | 'load-history' | 'layover-calculator' | 'freight-quote' | 'ai-assistant' | 'tools-history' | 'branches' | 'system-monitor' | 'freight-offers-history' | 'operational-intelligence';

export enum UserProfile {
  Embarcador = "Embarcador",
  Supervisor = "Supervisor",
  Coordenador = "Coordenador",
  AgenciadorLider = "Gestor GO",
  AgenciadorEmbarque = "Embarcador GO",
  Comercial = "Comercial",
  Diretor = "Diretor",
  Fiscal = "Fiscal",
  Financeiro = "Financeiro",
  Cliente = "Cliente",
  Admin = "Administrador do Sistema",
  Motorista = "Motorista",
}

export interface Branch {
  id: string;
  name: string;
  city: string;
  state: string;
  createdAt: string;
}

export interface UserAccessLog {
  id: string;
  timestamp: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  profile: UserProfile;
  active: boolean;
  phone?: string;
  password?: string;
  clientId?: string;
  leaderId?: string; // Vinculação do Embarcador GO ao seu Gestor GO
  requirePasswordChange?: boolean;
  isFirstSetup?: boolean;
  authId?: string;
  passwordUpdatedAt?: string;
  branchId?: string;
  leaderProfitCommissionRate?: number; // Percentual sobre Lucro Líquido (Equipe/Próprio) - padrão 25%
  leaderRevenueCommissionRate?: number; // Percentual sobre Lucro Líquido (Cargas de Terceiros) - padrão 1.5%
  shipperCommissionType?: 'per_ton' | 'net_profit_pct'; // Modelo de comissionamento do embarcador (padrão: 'per_ton')
  shipperCommissionPerTon?: number; // Valor por tonelada: R$ 1, R$ 2 (padrão) ou R$ 3
  shipperCommissionPercentage?: number; // Percentual sobre lucro líquido (ou sobre comissão do gestor da filial)
  shipperCommissionScope?: 'matriz' | 'branch'; // Vinculado à Matriz ou a uma Filial
  shipperCommissionBranchId?: string; // ID da filial vinculada (ex: Goiás)
  history?: HistoryLog[]; // Histórico de edições do usuário
  accessLogs?: UserAccessLog[]; // Histórico de acessos (data/hora de entrada)
  lastSeenAt?: string; // Último heartbeat / acesso registrado
  customPermissions?: { [key in Page]?: CrudPermissions };
  featurePermissions?: Partial<Record<FeaturePermissionKey, boolean>>;
}

export enum PaymentMethod {
  Boleto = "Boleto",
  Pix = "PIX",
  Prazo = "Prazo",
}

export interface RecipientClient {
  id: string;
  clientId?: string;
  name: string;
  cpfCnpj: string;
  phone?: string;
  createdAt?: string;
}

export interface ShipperReceiver {
  id: string;
  name: string; // Nome do Local (Ex: Fazenda, Porto, Armazém)
  documentType: 'CNPJ' | 'CPF';
  documentNumber: string; // CPF ou CNPJ formatado
  phone?: string; // Número de telefone
  isWhatsapp?: boolean; // Se é WhatsApp ou não
  type?: 'expedidor' | 'recebedor' | 'ambos'; // Tipo do local
  city?: string;
  state?: string;
  address?: string;
  mapLink?: string;
  notes?: string;
  createdAt?: string;
}

export interface Client {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  paymentMethod: PaymentMethod;
  paymentTerm: number; // e.g., 15, 30, 45 days
  requiresExternalOrder: boolean;
  requiresScheduling: boolean;
  recipientClients?: RecipientClient[];
}

export enum OwnerType {
  PessoaFisica = "Pessoa Física",
  PessoaJuridica = "Pessoa Jurídica",
}

export interface Owner {
  id: string;
  name: string;
  cpfCnpj: string;
  phone: string;
  type: OwnerType;
  bankDetails: string;
}

export enum DriverClassification {
  Frota = "Frota",
  Agregado = "Agregado",
  Terceiro = "Terceiro",
  Proprio = "Próprio",
}

export interface Driver {
  id: string;
  name: string;
  cpf: string;
  cnh: string;
  phone: string;
  classification: DriverClassification;
  ownerId?: string;
  active: boolean;
  restrictionReason?: string;
  has_app?: boolean;
  last_lat?: number;
  last_lng?: number;
  last_location_time?: string;
}

export interface DriverLocation {
  driverId: string;
  driverName: string;
  lat: number;
  lng: number;
  speed: number | null;
  heading: number | null;
  timestamp: string;
}

export enum VehicleSetType {
  Truck = "TRUCK (3 EIXOS - 14 TON)",
  Bitruck = "BITRUCK (4 EIXOS - 20 TON)",
  LSSimples = "LS SIMPLES (5 EIXOS - 26,5 TON)",
  LSTrucada = "LS TRUCADA (6 EIXOS - 32 TON)",
  Vanderleia = "VANDERLÉIA (6 EIXOS - 34 TON)",
  Bitrem7e = "BITREM (7 EIXOS - 38 TON)",
  Bitrem8e = "BITREM (8 EIXOS - 44 TON)",
  Cavalo4e = "CAVALO 4E (7 EIXOS - 38 TON)",
  Carreta4e = "CARRETA 4E (7 EIXOS - 40 TON)",
  Rodotrem3x3 = "RODOTREM (3X3) (9 EIXOS - 50 TON)",
  Rodotrem = "RODOTREM (9 EIXOS - 50 TON)",
}

export enum VehicleBodyType {
  Basculante = "Basculante",
  Graneleiro = "Graneleiro",
}

export interface Vehicle {
  id: string;
  plate: string;
  setType: VehicleSetType;
  bodyType: VehicleBodyType;
  classification: DriverClassification;
  driverId?: string;
  ownerId: string;
}

export enum ProductUnit {
  Tonelada = "ton",
  MetroCubico = "m³",
  Sacas = "sc",
}

export interface Product {
  id: string;
  name: string;
  unit: ProductUnit;
}

export enum CargoType {
  Fixa = "Fixa",
  Spot = "Spot",
}

export enum CargoStatus {
  EmAndamento = "Em andamento",
  Suspensa = "Suspensa",
  Fechada = "Fechada",
}

export interface HistoryLog {
    id: string;
    userId: string;
    timestamp: string;
    description: string;
}

export enum FreightPricingType {
  PorTonelada = "Por Tonelada",
  FreteFechado = "Frete Fechado",
  VlrTonIcms = "VLR P/ton + ICMS",
}

export type DriverFreightModality = 'PJ' | 'PF';

export interface FreightLeg {
  companyFreightValuePerTon: number;
  driverFreightValuePerTon: number;
  driverFreightValuePerTonPJ?: number;
  driverFreightValuePerTonPF?: number;
  fixedDriverFreightPJ?: number;
  fixedDriverFreightPF?: number;
  hasIcms: boolean;
  icmsPercentage: number;
  pricingType?: FreightPricingType;
  fixedCompanyFreight?: number;
  fixedDriverFreight?: number;
  icmsCalculationType?: 'percentage' | 'fixed';
  icmsValue?: number;
}

export enum DailyScheduleType {
  Livre = "Demanda Livre",
  Fixo = "Demanda Fixa",
  Verificar = "Demanda a Verificar",
}

export interface DailyScheduleEntry {
  date: string; // YYYY-MM-DD
  type: DailyScheduleType;
  tonnage?: number; // Previsto por dia (obrigatório para todos os tipos)
}

export interface Cargo {
  id: string;
  sequenceId: number;
  clientId: string;
  productId: string;
  origin: string;
  originLocation?: string;
  originMapLink?: string;
  destination: string;
  destinationLocation?: string;
  destinationMapLink?: string;
  totalVolume: number; 
  scheduledVolume: number; 
  loadedVolume: number; 
  companyFreightValuePerTon: number;
  driverFreightValuePerTon: number;
  driverFreightValuePerTonPJ?: number;
  driverFreightValuePerTonPF?: number;
  fixedDriverFreightPJ?: number;
  fixedDriverFreightPF?: number;
  hasIcms: boolean;
  icmsPercentage: number;
  requiresScheduling: boolean;
  type: CargoType;
  status: CargoStatus;
  createdAt: string;
  createdById: string;
  supervisorId?: string;
  history: HistoryLog[];
  loadingDeadline?: string;
  allowedVehicleTypes?: { setType: VehicleSetType; bodyTypes: VehicleBodyType[] }[];
  freightLegs?: FreightLeg[];
  freightPricingType?: FreightPricingType;
  fixedCompanyFreight?: number;
  fixedDriverFreight?: number;
  icmsCalculationType?: 'percentage' | 'fixed';
  icmsValue?: number;
  dailySchedule?: DailyScheduleEntry[];
  observations?: string;
  attachments?: string[];
  salespersonName?: string;
  salespersonCommissionPerTon?: number;
  // Location simulation for map
  originCoords?: { lat: number; lng: number };
  destinationCoords?: { lat: number; lng: number };
  branchId?: string;
  requiresTracker?: boolean;
  recipientClient?: string;
}


export enum OrderStatus {
  Solicitada = "Solicitada",
  Aprovada = "Aprovada",
  Rejeitada = "Rejeitada",
}

export interface LoadingOrder {
  id: string;
  cargoId: string;
  driverId: string;
  vehicleId: string;
  ownerId: string;
  requestDate: Date;
  status: OrderStatus;
}

export enum ShipmentStatus {
  Pendente = "Pendente",
  AguardandoSeguradora = "Ag. Seguradora",
  PreCadastro = "Pré-cadastro",
  AguardandoCarregamento = "Ag. Carregamento",
  AguardandoNota = "Ag. Nota",
  AguardandoAdiantamento = "Ag. Adiantamento",
  AguardandoAgendamento = "Ag. Agendamento",
  AguardandoDescarga = "Ag. Descarga",
  AguardandoPagamentoSaldo = "Ag. Saldo",
  Finalizado = "Finalizado",
  Cancelado = "Cancelado",
}

export const REQUIRED_DOCUMENT_MAP: Partial<Record<ShipmentStatus, string>> = {
    [ShipmentStatus.PreCadastro]: 'Comprovante de Cadastro',
    [ShipmentStatus.AguardandoSeguradora]: 'Comprovação da Liberação da Seguradora',
    [ShipmentStatus.AguardandoCarregamento]: 'Ticket de Carregamento',
    [ShipmentStatus.AguardandoNota]: 'Documentação Fiscal',
    [ShipmentStatus.AguardandoAdiantamento]: 'Comprovante de Adiantamento',
    [ShipmentStatus.AguardandoAgendamento]: 'Comprovante de Agendamento',
    [ShipmentStatus.AguardandoDescarga]: 'Comprovante de Descarga',
    [ShipmentStatus.AguardandoPagamentoSaldo]: 'Comprovante de Pagamento de Saldo',
};

export interface Shipment {
  id: string;
  orderId: string;
  cargoId: string;
  driverName: string;
  driverContact?: string;
  driverCpf?: string;
  embarcadorId: string;
  horsePlate: string;
  trailer1Plate?: string;
  trailer2Plate?: string;
  trailer3Plate?: string;
  shipmentTonnage: number;
  driverFreightValue: number;
  status: ShipmentStatus;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime?: string; // HH:MM
  arrivalTime?: string; // ISO String
  documents?: { [key: string]: string[] };
  history: HistoryLog[];
  createdAt: string;
  createdById: string;
  statusHistory: {
      status: ShipmentStatus;
      timestamp: string;
      userId: string;
  }[];
  anttOwnerIdentifier?: string;
  advancePercentage?: number;
  advanceValue?: number;
  tollValue?: number;
  bankDetails?: string;
  vehicleTag?: string;
  companyFreightRateSnapshot?: number;
  driverFreightRateSnapshot?: number;
  driverFreightModality?: DriverFreightModality;
  freightPricingType?: FreightPricingType;
  fixedCompanyFreight?: number;
  paymentAccountType?: 'fretebras' | 'padrao';
  route?: string;
  cancellationReason?: string;
  driverReferences?: string;
  ownerContact?: string;
  balanceToReceiveValue?: number;
  discountValue?: number;
  netBalanceValue?: number;
  unloadedTonnage?: number;
  vehicleSetType?: VehicleSetType;
  vehicleBodyType?: VehicleBodyType;
  branchId?: string;
}



export type FeaturePermissionKey =
  | 'shipments.approve_pending'
  | 'shipments.advance_status'
  | 'shipments.transition.pendente_to_seguradora'
  | 'shipments.transition.seguradora_to_precadastro'
  | 'shipments.transition.precadastro_to_carregamento'
  | 'shipments.transition.carregamento_to_nota'
  | 'shipments.transition.nota_to_adiantamento'
  | 'shipments.transition.adiantamento_to_agendamento'
  | 'shipments.transition.agendamento_to_descarga'
  | 'shipments.transition.descarga_to_saldo'
  | 'shipments.transition.saldo_to_finalizado'
  | 'shipments.revert_status'
  | 'shipments.edit_price'
  | 'shipments.transfer'
  | 'shipments.swap_cargo'
  | 'shipments.cancel'
  | 'shipments.edit_data'
  | 'loads.close'
  | 'loads.suspend_reactivate'
  | 'reports.supervision'
  | 'reports.shippers'
  | 'reports.clients'
  | 'reports.salespersons'
  | 'reports.branches'
  | 'reports.stays'
  | 'reports.operation_time'
  | 'reports.demand_forecast'
  | 'scope.view_other_sectors'
  | 'tools.cte_correction'
  | 'users.view_access_history'
  | 'users.copy_access'
  | 'branches.manage';

export type ProfilePermissions = {
  [profile in UserProfile]?: {
    [page in Page]?: CrudPermissions;
  };
} & {
  system_settings?: {
    driver_portal_enabled?: boolean;
    pwa_enabled?: boolean;
  };
  __featurePermissions?: {
    [profile in UserProfile]?: Partial<Record<FeaturePermissionKey, boolean>>;
  };
};

export interface CrudPermissions {
  read: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
}

export interface Embarcador {
  id: string;
  name: string;
}

// Ticket System Types
export enum TicketStatus {
  Aberto = "Aberto",
  EmAndamento = "Em Andamento",
  Resolvido = "Resolvido",
  Fechado = "Fechado",
}

export enum TicketPriority {
  Baixa = "Baixa",
  Media = "Média",
  Alta = "Alta",
  Urgente = "Urgente",
}

export interface TicketHistory {
  userId: string;
  timestamp: string;
  comment: string;
  oldStatus?: TicketStatus;
  newStatus?: TicketStatus;
}

export interface Ticket {
  id: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdById: string;
  assignedToId: string;
  createdAt: string;
  history: TicketHistory[];
  cargoId?: string;
  shipmentId?: string;
}

export interface ShipmentLock {
  id: string;
  shipmentId: string;
  userId: string;
  userName: string;
  createdAt: string;
  expiresAt: string;
}

export enum FreightOfferStatus {
  AguardandoPreco = "Aguardando Preço",
  AnaliseCliente = "Em Análise",
  Pendente = "Pendente", // Mantido para retrocompatibilidade
  Aceita = "Aceita",
  Recusada = "Recusada",
  Contraproposta = "Contraproposta",
  ContrapropostaAceita = "Contraproposta Aceita", // Mantido para retrocompatibilidade
  AguardandoFechamento = "Aguardando Fechamento"
}

export interface FreightOffer {
  id: string;
  displayId?: string;
  clientId: string;
  origin: string;
  originLocation?: string;
  destination: string;
  destinationLocation?: string;
  totalTonnage: number;
  dailySchedule?: string;
  freightValuePerTon?: number;
  productId: string;
  driverId?: string;
  cargoId?: string;
  status: FreightOfferStatus;
  counterOfferValue?: number;
  createdAt: string;
  history?: HistoryLog[];
  observations?: string;
  additionalDestinations?: { city: string; location?: string }[];
  attachments?: string[];
  requestedEmbarcadorId?: string;
  requestTimestamp?: string;
  recipientClient?: string;
}

