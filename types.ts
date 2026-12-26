// FIX: Moved Page type definition from App.tsx to here so it can be shared across modules.
// FIX: Added 'embarcadores' and 'operational-map' to the page list to resolve type errors.
export type Page = 'dashboard' | 'clients' | 'owners' | 'embarcadores' | 'drivers' | 'vehicles' | 'loads' | 'products' | 'shippers-receivers' | 'shipments' | 'financial' | 'financial-payables' | 'financial-receivables' | 'financial-invoices' | 'financial-ofx' | 'financial-treasury' | 'financial-result-1' | 'financial-result-2' | 'financial-result-3' | 'financial-control-shipments' | 'financial-control-banking' | 'financial-control-fiscal' | 'reports' | 'operational-loads' | 'operational-map' | 'users-register' | 'commissions' | 'appearance' | 'shipment-history' | 'load-history' | 'layover-calculator' | 'freight-quote' | 'ai-assistant' | 'tools-history' | 'branches' | 'system-monitor' | 'freight-offers-history' | 'operational-intelligence' | 'whatsapp' | 'messenger' | 'corporate-email' | 'webmail-window';

export type CorporateEmailStatus = 'Ativo' | 'Inativo' | 'Bloqueado' | 'Em Configuração';

export type CorporateEmailDepartment =
  | 'Operacional'
  | 'Comercial'
  | 'Financeiro'
  | 'Diretoria'
  | 'RH / Administrativo'
  | 'TI / Suporte'
  | 'Geral';

export interface CorporateEmailAccount {
  id: string;
  email: string;
  displayName: string;
  userId?: string;
  userName?: string;
  department: CorporateEmailDepartment;
  password?: string;
  status: CorporateEmailStatus;
  quotaMb: number;
  usedMb: number;
  aliases: string[];
  forwardTo?: string;
  signature?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CorporateEmailServerConfig {
  domain: string;
  webmailUrl: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: 'ssl' | 'tls' | 'none';
  imapHost: string;
  imapPort: number;
  imapSecure: 'ssl' | 'tls' | 'none';
  popHost?: string;
  popPort?: number;
  defaultQuotaMb: number;
  providerPreset: 'cpanel' | 'google_workspace' | 'microsoft_365' | 'zoho' | 'titan' | 'custom';
}

export type CorporateEmailFolder = 'inbox' | 'sent' | 'drafts' | 'starred' | 'trash';

export interface CorporateEmailAttachment {
  id: string;
  filename: string;
  sizeBytes: number;
  contentType: string;
  url?: string;
  base64?: string;
}

export interface CorporateEmailMessage {
  id: string;
  accountId: string;
  accountEmail: string;
  folder: CorporateEmailFolder;
  from: string;
  fromName: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  subject: string;
  bodyHtml?: string;
  bodyText: string;
  preview: string;
  date: string;
  isRead: boolean;
  isStarred?: boolean;
  hasAttachments?: boolean;
  attachments?: CorporateEmailAttachment[];
  priority?: 'normal' | 'high' | 'low';
}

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

export const INTERNAL_PROFILES: UserProfile[] = [
  UserProfile.Admin,
  UserProfile.Diretor,
  UserProfile.Supervisor,
  UserProfile.Coordenador,
  UserProfile.AgenciadorLider,
  UserProfile.AgenciadorEmbarque,
  UserProfile.Comercial,
  UserProfile.Financeiro,
  UserProfile.Fiscal,
  UserProfile.Embarcador,
];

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
  // Campos opcionais de compatibilidade Financeiro / E-mail Corporativo
  username?: string;
  filialId?: string;
  hasCommercialCommission?: boolean;
  commercialFixedSalary?: number;
  commercialMatrizRate?: number;
  commercialFiliaisRate?: number;
  commercialSelectedBranchIds?: string[];
  commercialCalculationMode?: 'bruto' | 'liquido';
  commercialIsAgencyMode?: boolean;
  commercialAgencySharePercent?: number;
  shipperCommissionRatePerTon?: number;
  vehicleCommissionValue?: number;
  agencyCommissionPercentage?: number;
  operatorCommissionPercentage?: number;
  agencyRole?: 'lider' | 'embarque';
  agencyLeaderId?: string;
  jobFunction?: string;
  corporateEmail?: string;
  corporateEmailPassword?: string;
  corporateEmailQuotaMb?: number;
  corporateEmailStatus?: CorporateEmailStatus;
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

export interface ExpedidorRecebedor {
  id: string;
  name: string;
  documentType: 'CNPJ' | 'CPF';
  documentNumber: string;
  phone?: string;
  isWhatsapp?: boolean;
  classification?: 'Ambos' | string;
  city?: string;
  state?: string;
  mapLink?: string;
  notes?: string;
  createdAt?: string;
}

export interface ClientBranchCnpj {
  id: string;
  cnpj: string;
  razaoSocial?: string;
  nomeFantasia?: string;
  city?: string;
  state?: string;
  address?: string;
  phone?: string;
  email?: string;
  paymentMethod?: PaymentMethod;
  paymentTerm?: number;
  requiresExternalOrder?: boolean;
  requiresScheduling?: boolean;
  salespersonName?: string;
  salespersonCommissionPerTon?: number;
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
  secondaryCnpjs?: ClientBranchCnpj[];
  salespersonName?: string;
  salespersonCommissionPerTon?: number;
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
  isWhatsapp?: boolean;
  secondaryPhone?: string;
  secondaryIsWhatsapp?: boolean;
  codigoAtua?: string;
  city?: string;
  state?: string;
  vehiclePlate?: string;
  vehicleSetType?: string;
  vehicleBodyType?: string;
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

export enum FreightCalculationType {
  PerTon = "per_ton",
  Fixed = "fixed",
  PerTonPlusIcms = "per_ton_plus_icms",
}

export type DriverFreightModality = 'PJ' | 'PF';

export interface FreightLeg {
  companyFreightValuePerTon: number;
  companyFreightHasToll?: boolean;
  driverFreightValuePerTon: number;
  driverFreightHasToll?: boolean;
  driverFreightValuePerTonPJ?: number;
  driverFreightValuePerTonPF?: number;
  driverFreightValuePerTonPf?: number;
  driverFreightPfHasToll?: boolean;
  disablePfFreight?: boolean;
  fixedDriverFreightPJ?: number;
  fixedDriverFreightPF?: number;
  hasIcms: boolean;
  icmsPercentage: number;
  pricingType?: FreightPricingType;
  freightCalculationType?: FreightCalculationType;
  fixedCompanyFreight?: number;
  fixedDriverFreight?: number;
  companyFreightTotalFixed?: number;
  driverFreightTotalFixedPj?: number;
  driverFreightTotalFixedPf?: number;
  icmsCalculationType?: 'percentage' | 'fixed';
  icmsValue?: number;
}

export interface CargoAutoEmailRule {
  enabled: boolean;
  recipients: string[];
}

export interface CargoAutoEmailConfig {
  enabled: boolean;
  /** Regra 1: Enviar Ordem de Carregamento ao transferir de "Ag. Seguradora" para "Ag. Carregamento" */
  onLoadingRelease?: CargoAutoEmailRule;
  /** Regra 2: Enviar CT-e, MDF-e e Nota Fiscal ao transferir de "Ag. Nota" para "Ag. Adiantamento" */
  onFiscalRelease?: CargoAutoEmailRule;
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
  billingBranchKey?: 'matriz' | 'sp' | 'go' | 'pr';
  requiresTracker?: boolean;
  recipientClient?: string;
  companyFreightHasToll?: boolean;
  driverFreightHasToll?: boolean;
  driverFreightPfHasToll?: boolean;
  freightCalculationType?: FreightCalculationType;
  companyFreightTotalFixed?: number;
  driverFreightTotalFixedPj?: number;
  driverFreightTotalFixedPf?: number;
  tmsLoteNumber?: string;
  clientCnpj?: string;
  clientBranchId?: string;
  isExport?: boolean;
  orderNumber?: string;
  packaging?: string;
  ulaNumber?: string;
  loadNum?: string;
  financialCostEnabled?: boolean;
  financialCostMonthlyRate?: number;
  financialCostDaysTerm?: number;
  financialCostBaseDays?: number;
  financialCostEffectiveRate?: number;
  financialCostPerTon?: number;
  financialCostTotal?: number;
  autoEmailConfig?: CargoAutoEmailConfig;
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

export enum RiskQueryType {
  Consulta = 'Consulta',
  Siga = 'SIGA',
  ConsultaBiometria = 'Consulta + Biometria',
  CadastroGeralBiometria = 'Cadastro Geral + Biometria',
  CadastroConsultaGeral = 'Cadastro + Consulta Geral',
  Vitimologia = 'Vitimologia',
  LiberacaoSimplificada = 'Liberação Simplificada',
}

export const RISK_QUERY_COST_MAP: Record<string, number> = {
  [RiskQueryType.Consulta]: 6.50,
  [RiskQueryType.Siga]: 6.50,
  'siga': 6.50,
  'consulta': 6.50,
  [RiskQueryType.ConsultaBiometria]: 14.00,
  'CONSULTA + BIOMETRIA': 14.00,
  'consulta + biometria': 14.00,
  [RiskQueryType.CadastroGeralBiometria]: 32.50,
  [RiskQueryType.CadastroConsultaGeral]: 32.50,
  'CADASTRO GERAL + BIOMETRIA': 32.50,
  'CADASTRO GERAL + BIOMETRIA FACIAL': 32.50,
  'CADASTRO + CONSULTA GERAL': 32.50,
  'Cadastro Geral': 32.50,
  'CADASTRO GERAL': 32.50,
  [RiskQueryType.Vitimologia]: 70.00,
  'VITIMOLOGIA': 70.00,
  'vitimologia': 70.00,
  [RiskQueryType.LiberacaoSimplificada]: 0.00,
  'Liberacao Simplificada': 0.00,
  'LIBERAÇÃO SIMPLIFICADA': 0.00,
  'liberação simplificada': 0.00,
  'liberacao simplificada': 0.00,
};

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

export interface OperationalExpenseItem {
  name: string;
  value: number;
  type?: 'positive' | 'negative' | 'neutral';
}

export interface RealProfitData {
  companyFreight: number;
  driverFreight: number;
  freightDifference: number;
  freightDifferenceMarginPercent: number;
  totalExpenses: number;
  netProfit: number;
  profitMarginPercent: number;
  expenseItems: OperationalExpenseItem[];
  complementCharged?: number;
  complementPaid?: number;
  driverSurcharge?: number;
  toll?: number;
  icmsDifference?: number;
  isIcmsExempt?: boolean;
  federalTax?: number;
  isFederalTaxManual?: boolean;
  inssPatronal?: number;
  sestSenat?: number;
  inssRetido?: number;
  ciot?: number;
  insuranceDifference?: number;
  insuranceAcidente?: number;
  insuranceRoubo?: number;
  insuranceRcv?: number;
  invoiceValue?: number;
  commission?: number;
  brokerFee?: number;
  otherCosts?: number;
  dailyRateDifference?: number;
  generatedCredit?: number;
  isGeneratedCreditManual?: boolean;
  processedAt?: string;
  attachmentUrl?: string;
  rawOcrText?: string;
  additionalCost?: number;
  additionalCostCategory?: string;
  additionalCostDescription?: string;
  agencyCommission?: number;
  agencyCommissionEnabled?: boolean;
  shipperCommission?: number;
  shipperCommissionRatePerTon?: number;
  shipperCommissionEnabled?: boolean;
  driverExtraPaymentsTotal?: number;
  financialCost?: number;
  financialCostRate?: number;
  financialCostDaysTerm?: number;
  financialCostMonthlyRate?: number;
}

export interface SubCteRecord {
  cteNumber: string;
  weight?: number;
  weightKg?: number;
  companyFreight?: number;
  driverFreight?: number;
  icms?: number;
  toll?: number;
  emissionDate?: string;
  fileUrl?: string;
  fileName?: string;
  tomadorNome?: string;
  tomadorCnpj?: string;
  remetente?: string;
}

export interface DriverExtraPayment {
  id: string;
  amount: number;
  reason: 'Diária / Estadia' | 'Ajuda de Custo' | 'Adicional de Descarga' | 'Bônus Operacional' | 'Reembolso' | 'Outro' | string;
  description?: string;
  receiptUrl?: string;
  receiptFileName?: string;
  receiptFileType?: string;
  paymentMethod?: string;
  paidAt: string;
  createdAt: string;
  createdByName: string;
  createdByUserId?: string;
  createdByRole?: string;
}

export enum DriverPaymentMethod {
  PixEFrete = "PIX - E-FRETE",
  DepositoConta = "DEPOSITO EM CONTA",
  SmsCartaFrete = "SMS CARTA FRETE",
  PagamentoLivre = "PAGAMENTO LIVRE",
}

export enum AnttModality {
  TAC = 'TAC',
  ETC = 'ETC',
  CTC = 'CTC',
}

export enum EtcTaxRegime {
  MEI = 'MEI',
  SimplesNacional = 'Simples Nacional',
  LucroPresumido = 'Lucro Presumido',
  LucroReal = 'Lucro Real',
}

export interface Shipment {
  id: string;
  orderId: string;
  cargoId: string;
  riskReleaseCode?: string;
  riskQueryType?: string;
  riskQueryCost?: number;
  driverId?: string;
  driverName: string;
  driverContact?: string;
  driverCpf?: string;
  driverCnpj?: string;
  driverCnh?: string;
  ulaNumber?: string;
  loadNum?: string;
  embarcadorId: string;
  horsePlate: string;
  trailer1Plate?: string;
  trailer2Plate?: string;
  trailer3Plate?: string;
  shipmentTonnage: number;
  driverFreightValue: number;
  status: ShipmentStatus;
  statusPendingObservation?: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime?: string; // HH:MM
  arrivalTime?: string; // ISO String
  documents?: { [key: string]: any };
  history: HistoryLog[];
  createdAt: string;
  createdById: string;
  statusHistory: {
      status: ShipmentStatus;
      timestamp: string;
      userId: string;
  }[];
  anttOwnerIdentifier?: string;
  anttModality?: AnttModality | string;
  etcTaxRegime?: EtcTaxRegime | string;
  paymentMethod?: DriverPaymentMethod | string;
  pixKey?: string;
  advancePercentage?: number;
  advanceValue?: number;
  tollValue?: number;
  bankDetails?: string;
  vehicleTag?: string;
  companyFreightRateSnapshot?: number;
  driverFreightRateSnapshot?: number;
  driverFreightModality?: DriverFreightModality;
  driverFreightType?: 'PJ' | 'PF';
  freightPricingType?: FreightPricingType;
  freightCalculationType?: FreightCalculationType;
  fixedCompanyFreight?: number;
  paymentAccountType?: 'fretebras' | 'padrao';
  icmsValue?: number;
  isIcmsExempt?: boolean;
  federalTax?: number;
  isFederalTaxManual?: boolean;
  generatedCredit?: number;
  isGeneratedCreditManual?: boolean;
  isExport?: boolean;
  commercialCommission?: number;
  route?: string;
  cancellationReason?: string;
  driverReferences?: string;
  ownerName?: string;
  ownerContact?: string;
  balanceToReceiveValue?: number;
  discountValue?: number;
  isBreakageWaived?: boolean;
  netBalanceValue?: number;
  loadedTonnage?: number;
  unloadedTonnage?: number;
  vehicleSetType?: VehicleSetType;
  vehicleBodyType?: VehicleBodyType;
  branchId?: string;
  cteNumber?: string;
  cteEmissionDate?: string;
  subCtes?: SubCteRecord[];
  ciotNumber?: string;
  ciot?: string;
  nfeNumber?: string;
  nfeValue?: number;
  mdfeNumber?: string;
  codigoAtua?: string;
  realProfitData?: RealProfitData;
  additionalCost?: {
    value: number;
    category: string;
    description: string;
    createdAt?: string;
    createdBy?: string;
  };
  additionalCostValue?: number;
  additionalCostCategory?: string;
  additionalCostDescription?: string;
  agencyCommissionEnabled?: boolean;
  agencyCommissionPercentage?: number;
  agencyCommissionValue?: number;
  agencyCommissionAgencyName?: string;
  shipperCommissionEnabled?: boolean;
  shipperCommissionRatePerTon?: number;
  shipperCommissionValue?: number;
  driverExtraPayments?: DriverExtraPayment[];
  driverExtraPaymentsTotal?: number;
  financialCostValue?: number;
  financialCostRate?: number;
  financialCostDaysTerm?: number;
  financialCostMonthlyRate?: number;
  isComplementar?: boolean;
  parentShipmentId?: string;
  complementarOriginType?: string;
  complementarCteNumber?: string;
  complementarCompanyFreight?: number;
  complementarDriverFreight?: number;
  complementarNfeNumber?: string;
  complementarNfeValue?: number;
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

// ==========================================
// MÓDULO FINANCEIRO & CONTROLADORIA FISCAL
// ==========================================

export type FinancialTab =
  | 'payables'
  | 'receivables'
  | 'invoices'
  | 'ofx'
  | 'treasury'
  | 'result-1'
  | 'result-2'
  | 'result-3'
  | 'control-shipments'
  | 'control-banking'
  | 'control-fiscal';

export type FiscalAlertLevel = 'expired' | 'critical' | 'warning' | 'ok';

export interface FiscalDocumentAttachment {
  url: string;
  name: string;
  size?: number;
  type?: string;
}

export interface FiscalDocument {
  id: string;
  title: string;
  typeId: string;
  typeName: string;
  documentNumber?: string;
  issuer?: string;
  issueDate?: string;
  expirationDate: string;
  branchId?: string;
  branchName?: string;
  notes?: string;
  attachments?: FiscalDocumentAttachment[];
  status?: 'active' | 'archived';
  createdByUserId?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalDocumentType {
  id: string;
  name: string;
  description?: string;
  category?: 'seguro' | 'certidao' | 'licenca' | 'fiscal' | 'outros';
  color?: string;
  isDefault?: boolean;
  createdAt: string;
}

export type FinancialTransactionType = 'payable' | 'receivable';

export type ReceivableBillingModality =
  | 'BOLETO'
  | 'FATURA'
  | 'BOLETO / FATURA'
  | 'DEPÓSITO / TRANSFERÊNCIA';

export type ReceivableControlStatus = 'A RECEBER' | 'RECEBIDO' | 'VENCIDO';

export enum FinancialTransactionStatus {
  Pendente = 'Pendente',
  Pago = 'Pago',
  Recebido = 'Recebido',
  Atrasado = 'Atrasado',
  Conciliado = 'Conciliado',
  Cancelado = 'Cancelado',
}

export enum FinancialCategoryType {
  ReceitaFrete = 'Receita de Fretes',
  CustoMotorista = 'Custos com Motoristas / Terceiros',
  CustoPedagio = 'Pedágios',
  CustoImposto = 'Impostos e Tributos',
  CustoOperacional = 'Despesas Operacionais',
  CustoPessoal = 'Pessoal e Encargos',
  CustoAdministrativo = 'Despesas Administrativas',
  CustoFinanceiro = 'Despesas Financeiras / Tarifas',
  Retirada = 'RETIRADA',
  ProLabore = 'PRO-LABORE',
  OutrasReceitas = 'Outras Receitas',
}

export interface BankAccount {
  id: string;
  bankName: string;
  bankCode?: string;
  agency: string;
  accountNumber: string;
  accountType: 'corrente' | 'poupanca' | 'aplicacao';
  initialBalance: number;
  currentBalance: number;
  active: boolean;
  pixKey?: string;
  createdAt: string;
}

export type TaxType = 'PIS_COFINS' | 'ICMS' | 'CSLL' | 'IRPJ' | 'FGTS' | 'INSS' | 'OUTROS';

export interface FinancialTransaction {
  id: string;
  type: FinancialTransactionType;
  description: string;
  amount: number;
  dueDate: string;
  paymentDate?: string;
  status: FinancialTransactionStatus;
  category: string;
  costCenter?: string;
  bankAccountId?: string;
  documentNumber?: string;
  supplierOrClientName?: string;
  supplierOrClientCpfCnpj?: string;
  shipmentId?: string;
  cargoId?: string;
  driverId?: string;
  clientId?: string;
  ownerId?: string;
  notes?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  holeriteUrl?: string;
  holeriteFileName?: string;
  isReconciled?: boolean;
  reconciledAt?: string;
  ofxCheckNum?: string;
  ofxTransactionId?: string;
  reconciledByUserId?: string;
  reconciledByUserName?: string;
  unreconciledReason?: string;
  unreconciledAt?: string;
  unreconciledByUserName?: string;
  receiptFileUrl?: string;
  receiptFileName?: string;
  receiptFileType?: string;
  receiptFileSize?: number;
  paymentAuthCode?: string;
  interestAmount?: number;
  discountAmount?: number;
  paidAmount?: number;
  bankAccount?: string;
  taxType?: TaxType;
  taxCode?: string;
  taxPeriod?: string;
  taxPrincipalAmount?: number;
  taxFineAmount?: number;
  taxInterestAmount?: number;
  barcode?: string;
  createdAt: string;
  updatedAt?: string;
  createdById?: string;
}

export interface PayrollSettlementDoc {
  userId: string;
  monthKey: string;
  monthLabel: string;
  regime: 'CLT' | 'PJ' | 'Gestor AG';
  invoiceNumber?: string;
  invoiceIssueDate?: string;
  invoiceFileUrl?: string;
  invoiceFileName?: string;
  receiptFileUrl?: string;
  receiptFileName?: string;
  paymentDate?: string;
  paymentAuthCode?: string;
  isPaid?: boolean;
  isCompleted?: boolean;
  completedAt?: string;
  notes?: string;
  updatedAt?: string;
}

export interface PayrollAdvanceInstallment {
  installmentNumber: number;
  totalInstallments: number;
  monthKey: string;
  amount: number;
  isSettled?: boolean;
}

export interface PayrollAdvanceItem {
  id: string;
  userId: string;
  description?: string;
  amount: number;
  issueDate: string;
  receiptFileUrl?: string;
  receiptFileName?: string;
  installmentsCount: number;
  startMonthKey: string;
  installments: PayrollAdvanceInstallment[];
  createdAt: string;
  updatedAt?: string;
}

export interface PayrollAdvanceRecord {
  userId: string;
  monthKey: string;
  amount: number;
  date: string;
  receiptFileUrl?: string;
  receiptFileName?: string;
  notes?: string;
  updatedAt?: string;
}

export interface OfxTransaction {
  id: string;
  checkNum?: string;
  date: string;
  amount: number;
  description: string;
  type: 'CREDIT' | 'DEBIT' | 'OTHER';
  memo?: string;
  reconciled: boolean;
  matchedTransactionId?: string;
  matchedKind?: 'transaction' | 'invoice';
  reconciledAt?: string;
  reconciledByUserName?: string;
  unreconciledReason?: string;
}

export interface OfxImportLog {
  id: string;
  filename: string;
  importDate: string;
  bankAccountId: string;
  accountNumber?: string;
  startDate?: string;
  endDate?: string;
  totalTransactions: number;
  reconciledCount: number;
  transactions: OfxTransaction[];
}

export type InvoiceCostNature = 'servico' | 'produto' | 'bem' | 'outros';

export type InvoicePaymentStatus = 'Pendente' | 'Pago' | 'Atrasado' | 'Cancelado' | 'Somente Volume';

export type FinancialDocumentType = 'Nota Fiscal' | 'Fatura';

export interface CostType {
  id: string;
  name: string;
  nature: InvoiceCostNature;
  description?: string;
  isDefault?: boolean;
  createdAt: string;
}

export interface CostCenter {
  id: string;
  code?: string;
  name: string;
  description?: string;
  isDefault?: boolean;
  createdAt: string;
}

export interface FinancialInvoice {
  id: string;
  documentType?: FinancialDocumentType;
  invoiceNumber: string;
  series?: string;
  accessKey?: string;
  supplierName: string;
  supplierCnpjCpf?: string;
  totalAmount: number;
  payableAmount?: number;
  issueDate: string;
  dueDate: string;
  paymentDate?: string;
  status: InvoicePaymentStatus;
  paymentMethod?: 'Boleto' | 'Pix' | 'Transferência' | 'Cartão' | 'Dinheiro' | 'Outro';
  paymentDetails?: string;
  costNature: InvoiceCostNature;
  costTypeId: string;
  costTypeName: string;
  costCenterId: string;
  costCenterName: string;
  responsibleUserId: string;
  responsibleUserName: string;
  responsibleUserProfile?: string;
  description: string;
  notes?: string;
  fileUrl?: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  boletoFileUrl?: string;
  boletoFileName?: string;
  boletoFileType?: string;
  boletoFileSize?: number;
  receiptFileUrl?: string;
  receiptFileName?: string;
  receiptFileType?: string;
  receiptFileSize?: number;
  paymentAuthCode?: string;
  interestAmount?: number;
  discountAmount?: number;
  paidAmount?: number;
  bankAccount?: string;
  fineAmount?: number;
  dailyInterestAmount?: number;
  overdueTotalAmount?: number;
  overdueDays?: number;
  overdueCalculationExplanation?: string;
  isReconciled?: boolean;
  reconciledAt?: string;
  ofxCheckNum?: string;
  ofxTransactionId?: string;
  reconciledByUserId?: string;
  reconciledByUserName?: string;
  unreconciledReason?: string;
  unreconciledAt?: string;
  unreconciledByUserName?: string;
  createdAt: string;
  updatedAt?: string;
}

