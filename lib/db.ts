import { supabase } from '../supabase';
import { cleanOrShortenLocationInput } from '../utils/locationUtils';
import { formatCPF, normalizeVehicleSetType, normalizeAllowedVehicleTypes } from '../utils/formatters';
import { formatId } from '../utils';
import { UserProfile, FreightPricingType } from '../types';
import type {
  Client, Owner, Driver, Vehicle, Product, Cargo, Shipment, User, Ticket, ProfilePermissions, ShipmentLock, Branch, FreightOffer
} from '../types';

// ─────────────────────────────────────────────
// HELPERS: Map DB rows (snake_case) ↔ App types (camelCase)
// ─────────────────────────────────────────────

export const toFreightOffer = (row: any): FreightOffer => {
  const rawHistory = row.history || [];
  const metaLog = rawHistory.find((h: any) => h.id === 'meta_dest_obs');
  let additionalDestinations = undefined;
  let observations = undefined;
  let attachments = undefined;
  let displayId = row.display_id || undefined;

  let recipientClient = row.recipient_client || undefined;

  if (metaLog) {
    try {
      const parsed = JSON.parse(metaLog.description);
      if (parsed.displayId) displayId = parsed.displayId;
      if (parsed.recipientClient) recipientClient = parsed.recipientClient;
      additionalDestinations = parsed.additionalDestinations;
      observations = parsed.observations;
      attachments = parsed.attachments;
      if (parsed.driverId) row.driverId = parsed.driverId;
      if (parsed.cargoId) row.cargoId = parsed.cargoId;
      if (parsed.requestedEmbarcadorId) row.requestedEmbarcadorId = parsed.requestedEmbarcadorId;
      if (parsed.requestTimestamp) row.requestTimestamp = parsed.requestTimestamp;
    } catch (e) {
      console.error('Error parsing freight offer metadata:', e);
    }
  }

  return {
    id: row.id,
    displayId,
    clientId: row.client_id,
    recipientClient,
    origin: row.origin,
    originLocation: row.origin_location,
    destination: row.destination,
    destinationLocation: row.destination_location,
    totalTonnage: Number(row.total_tonnage),
    dailySchedule: row.daily_schedule,
    freightValuePerTon: Number(row.freight_value_per_ton),
    productId: row.product_id,
    status: row.status,
    counterOfferValue: row.counter_offer_value ? Number(row.counter_offer_value) : undefined,
    createdAt: row.created_at,
    history: rawHistory.filter((h: any) => h.id !== 'meta_dest_obs'),
    additionalDestinations,
    observations,
    attachments,
    driverId: row.driverId,
    cargoId: row.cargoId,
    requestedEmbarcadorId: row.requestedEmbarcadorId,
    requestTimestamp: row.requestTimestamp,
  };
};

export const fetchFreightOffers = async (): Promise<FreightOffer[]> => {
  try {
    const data = await fetchAllRows('freight_offers', 'created_at', { ascending: true });
    const rawOffers = data.map(toFreightOffer);

    let maxSeq = 500;
    rawOffers.forEach((offer: FreightOffer) => {
      const idToCheck = offer.displayId || offer.id;
      if (idToCheck && /^OFR-\d+$/i.test(idToCheck)) {
        const match = idToCheck.match(/^OFR-(\d+)$/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxSeq) {
            maxSeq = num;
          }
        }
      }
    });

    let currentSeq = maxSeq + 1;
    const formattedOffers = rawOffers.map((offer: FreightOffer) => {
      if (offer.displayId && /^OFR-\d+$/i.test(offer.displayId)) {
        return offer;
      }
      if (offer.id && /^OFR-\d+$/i.test(offer.id)) {
        return { ...offer, displayId: offer.id };
      }
      const formattedId = `OFR-${currentSeq++}`;
      return { ...offer, displayId: formattedId };
    });

    return formattedOffers.reverse();
  } catch (error: any) {
    if (error.code === '42P01') {
      console.warn('Table freight_offers does not exist yet. Returning empty array.');
      return [];
    }
    console.error('Error fetching freight offers:', error);
    return [];
  }
};

const fromFreightOffer = (o: FreightOffer | Omit<FreightOffer, 'id'>) => {
  const history = [...(o.history || [])].filter(h => h.id !== 'meta_dest_obs');
  const displayId = (o as FreightOffer).displayId;
  
  if ((o.additionalDestinations && o.additionalDestinations.length > 0) || o.observations || (o.attachments && o.attachments.length > 0) || o.driverId || o.cargoId || o.requestedEmbarcadorId || o.requestTimestamp || displayId || o.recipientClient) {
    history.push({
      id: 'meta_dest_obs',
      userId: 'system',
      timestamp: o.createdAt || new Date().toISOString(),
      description: JSON.stringify({
        displayId,
        recipientClient: o.recipientClient,
        additionalDestinations: o.additionalDestinations,
        observations: o.observations,
        attachments: o.attachments,
        driverId: o.driverId,
        cargoId: o.cargoId,
        requestedEmbarcadorId: o.requestedEmbarcadorId,
        requestTimestamp: o.requestTimestamp
      })
    });
  }

  return {
    id: (o as FreightOffer).id,
    client_id: o.clientId,
    origin: o.origin,
    origin_location: cleanOrShortenLocationInput(o.originLocation),
    destination: o.destination,
    destination_location: cleanOrShortenLocationInput(o.destinationLocation),
    total_tonnage: o.totalTonnage,
    daily_schedule: o.dailySchedule,
    freight_value_per_ton: o.freightValuePerTon || 0,
    product_id: o.productId,
    status: o.status,
    counter_offer_value: o.counterOfferValue,
    created_at: o.createdAt,
    history,
  };
};

export const upsertFreightOffer = async (offer: FreightOffer | Omit<FreightOffer, 'id' | 'createdAt'>): Promise<void> => {
  const isUuid = 'id' in offer && typeof offer.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(offer.id);
  const offerUuid = isUuid ? (offer as FreightOffer).id : crypto.randomUUID();

  const row = fromFreightOffer({
    ...offer,
    id: offerUuid,
    createdAt: ('createdAt' in offer && offer.createdAt) ? offer.createdAt : new Date().toISOString()
  });
  
  const { error } = await supabase.from('freight_offers').upsert(row);
  if (error) throw error;
};

export const toClient = (row: any): Client => ({
  id: row.id,
  razaoSocial: row.razao_social,
  nomeFantasia: row.nome_fantasia,
  cnpj: row.cnpj,
  phone: row.phone,
  email: row.email,
  address: row.address,
  city: row.city,
  state: row.state,
  paymentMethod: row.payment_method,
  paymentTerm: row.payment_term,
  requiresExternalOrder: row.requires_external_order,
  requiresScheduling: row.requires_scheduling,
});

const fromClient = (c: Client | Omit<Client, 'id'>) => ({
  id: (c as Client).id,
  razao_social: c.razaoSocial,
  nome_fantasia: c.nomeFantasia,
  cnpj: c.cnpj,
  phone: c.phone,
  email: c.email,
  address: c.address,
  city: c.city,
  state: c.state,
  payment_method: c.paymentMethod,
  payment_term: c.paymentTerm,
  requires_external_order: c.requiresExternalOrder,
  requires_scheduling: c.requiresScheduling,
});

export const toOwner = (row: any): Owner => ({
  id: row.id,
  name: row.name,
  cpfCnpj: row.cpf_cnpj,
  phone: row.phone,
  type: row.type,
  bankDetails: row.bank_details,
});

const fromOwner = (o: Owner | Omit<Owner, 'id'>) => ({
  id: (o as Owner).id,
  name: o.name,
  cpf_cnpj: o.cpfCnpj,
  phone: o.phone,
  type: o.type,
  bank_details: o.bankDetails,
});

export const toDriver = (row: any): Driver => ({
  id: row.id,
  name: row.name,
  cpf: row.cpf ? formatCPF(row.cpf) : row.cpf,
  cnh: row.cnh,
  phone: row.phone,
  classification: row.classification,
  ownerId: row.owner_id,
  active: row.active ?? true,
  restrictionReason: row.restriction_reason,
  has_app: row.has_app ?? false,
  last_lat: row.last_lat ? Number(row.last_lat) : undefined,
  last_lng: row.last_lng ? Number(row.last_lng) : undefined,
  last_location_time: row.last_location_time || undefined,
});

const fromDriver = (d: Driver | Omit<Driver, 'id'>) => ({
  id: (d as Driver).id,
  name: d.name,
  cpf: d.cpf ? formatCPF(d.cpf) : d.cpf,
  cnh: d.cnh,
  phone: d.phone,
  classification: d.classification,
  owner_id: d.ownerId || null,
  active: d.active !== undefined ? d.active : true,
  restriction_reason: d.restrictionReason,
  has_app: d.has_app ?? false,
});

export const toVehicle = (row: any): Vehicle => ({
  id: row.id,
  plate: row.plate,
  setType: normalizeVehicleSetType(row.set_type) || row.set_type,
  bodyType: row.body_type,
  classification: row.classification,
  driverId: row.driver_id,
  ownerId: row.owner_id,
});

const fromVehicle = (v: Vehicle | Omit<Vehicle, 'id'>) => ({
  id: (v as Vehicle).id,
  plate: v.plate,
  set_type: v.setType,
  body_type: v.bodyType,
  classification: v.classification,
  driver_id: v.driverId || null,
  owner_id: v.ownerId || null,
});

export const toProduct = (row: any): Product => ({
  id: row.id,
  name: row.name,
  unit: row.unit,
});

export const toCargo = (row: any): Cargo => {
  const rawHistory = row.history || [];
  const metaLog = rawHistory.find((h: any) => h.id === 'meta_dest_obs' || h.id === 'meta_cargo_extra');
  let recipientClient = row.recipient_client || row.recipientClient || undefined;
  let metaExtra: any = {};

  if (metaLog) {
    try {
      const parsed = typeof metaLog.description === 'string' ? JSON.parse(metaLog.description) : metaLog.description;
      metaExtra = parsed || {};
      if (parsed.recipientClient) recipientClient = parsed.recipientClient;
    } catch (e) {
      console.error('Error parsing cargo extra metadata:', e);
    }
  }

  const freightLegs = row.freight_legs || [];
  const firstLeg = freightLegs[0] || {};
  const pricingType: FreightPricingType = row.freight_pricing_type || firstLeg.pricingType || FreightPricingType.PorTonelada;
  const fixedCompany = row.fixed_company_freight !== undefined && row.fixed_company_freight !== null 
    ? Number(row.fixed_company_freight) 
    : (firstLeg.fixedCompanyFreight !== undefined ? Number(firstLeg.fixedCompanyFreight) : undefined);
  const fixedDriver = row.fixed_driver_freight !== undefined && row.fixed_driver_freight !== null 
    ? Number(row.fixed_driver_freight) 
    : (firstLeg.fixedDriverFreight !== undefined ? Number(firstLeg.fixedDriverFreight) : undefined);
  const baseDriverRate = Number(row.driver_freight_value_per_ton) || 0;
  const driverPJ = metaExtra.driverFreightValuePerTonPJ !== undefined
    ? Number(metaExtra.driverFreightValuePerTonPJ)
    : (firstLeg.driverFreightValuePerTonPJ !== undefined ? Number(firstLeg.driverFreightValuePerTonPJ) : baseDriverRate);
  const driverPF = metaExtra.driverFreightValuePerTonPF !== undefined
    ? Number(metaExtra.driverFreightValuePerTonPF)
    : (firstLeg.driverFreightValuePerTonPF !== undefined ? Number(firstLeg.driverFreightValuePerTonPF) : baseDriverRate);
  const fixedDriverPJ = metaExtra.fixedDriverFreightPJ !== undefined
    ? Number(metaExtra.fixedDriverFreightPJ)
    : (firstLeg.fixedDriverFreightPJ !== undefined ? Number(firstLeg.fixedDriverFreightPJ) : fixedDriver);
  const fixedDriverPF = metaExtra.fixedDriverFreightPF !== undefined
    ? Number(metaExtra.fixedDriverFreightPF)
    : (firstLeg.fixedDriverFreightPF !== undefined ? Number(firstLeg.fixedDriverFreightPF) : fixedDriver);
  const icmsCalcType = row.icms_calculation_type || firstLeg.icmsCalculationType || 'percentage';
  const icmsVal = row.icms_value !== undefined && row.icms_value !== null 
    ? Number(row.icms_value) 
    : (firstLeg.icmsValue !== undefined ? Number(firstLeg.icmsValue) : undefined);

  return {
    id: row.id,
    sequenceId: row.sequence_id,
    clientId: row.client_id,
    productId: row.product_id,
    origin: row.origin,
    originLocation: row.origin_location,
    originMapLink: row.origin_map_link,
    destination: row.destination,
    destinationLocation: row.destination_location,
    destinationMapLink: row.destination_map_link,
    totalVolume: Number(row.total_volume),
    scheduledVolume: Number(row.scheduled_volume),
    loadedVolume: Number(row.loaded_volume),
    companyFreightValuePerTon: Number(row.company_freight_value_per_ton),
    driverFreightValuePerTon: baseDriverRate,
    driverFreightValuePerTonPJ: driverPJ,
    driverFreightValuePerTonPF: driverPF,
    hasIcms: row.has_icms,
    icmsPercentage: Number(row.icms_percentage),
    requiresScheduling: row.requires_scheduling,
    type: row.type,
    status: row.status,
    createdAt: row.created_at,
    createdById: row.created_by_id,
    supervisorId: row.supervisor_id || metaExtra.supervisorId || undefined,
    history: rawHistory.filter((h: any) => h.id !== 'meta_dest_obs' && h.id !== 'meta_cargo_extra'),
    loadingDeadline: row.loading_deadline,
    allowedVehicleTypes: normalizeAllowedVehicleTypes(row.allowed_vehicle_types),
    freightLegs: row.freight_legs,
    freightPricingType: pricingType,
    fixedCompanyFreight: fixedCompany,
    fixedDriverFreight: fixedDriver,
    fixedDriverFreightPJ: fixedDriverPJ,
    fixedDriverFreightPF: fixedDriverPF,
    icmsCalculationType: icmsCalcType,
    icmsValue: icmsVal,
    dailySchedule: row.daily_schedule,
    observations: row.observations,
    attachments: row.attachments || [],
    originCoords: row.origin_coords,
    destinationCoords: row.destination_coords,
    salespersonName: row.salesperson_name,
    salespersonCommissionPerTon: Number(row.salesperson_commission_per_ton),
    branchId: row.branch_id,
    billingBranchKey: metaExtra.billingBranchKey || undefined,
    autoEmailConfig: metaExtra.autoEmailConfig || undefined,
    recipientClient: recipientClient,
  };
};

const fromCargo = (c: Cargo | Omit<Cargo, 'id'>) => {
  const rawHistory = [...(c.history || [])].filter(h => h.id !== 'meta_cargo_extra');
  const hasExtraMeta =
    !!c.recipientClient ||
    !!c.supervisorId ||
    !!c.billingBranchKey ||
    !!c.autoEmailConfig ||
    c.driverFreightValuePerTonPJ !== undefined ||
    c.driverFreightValuePerTonPF !== undefined ||
    c.fixedDriverFreightPJ !== undefined ||
    c.fixedDriverFreightPF !== undefined;

  if (hasExtraMeta) {
    rawHistory.push({
      id: 'meta_cargo_extra',
      userId: 'system',
      timestamp: c.createdAt || new Date().toISOString(),
      description: JSON.stringify({
        recipientClient: c.recipientClient,
        supervisorId: c.supervisorId,
        billingBranchKey: c.billingBranchKey,
        autoEmailConfig: c.autoEmailConfig,
        driverFreightValuePerTonPJ: c.driverFreightValuePerTonPJ,
        driverFreightValuePerTonPF: c.driverFreightValuePerTonPF,
        fixedDriverFreightPJ: c.fixedDriverFreightPJ,
        fixedDriverFreightPF: c.fixedDriverFreightPF,
      }),
    });
  }

  const pricingType = c.freightPricingType || FreightPricingType.PorTonelada;
  const legs = (c.freightLegs && c.freightLegs.length > 0)
    ? c.freightLegs.map(leg => ({
        ...leg,
        pricingType: leg.pricingType || pricingType,
        fixedCompanyFreight: leg.fixedCompanyFreight ?? c.fixedCompanyFreight,
        fixedDriverFreight: leg.fixedDriverFreight ?? c.fixedDriverFreight,
        fixedDriverFreightPJ: leg.fixedDriverFreightPJ ?? c.fixedDriverFreightPJ,
        fixedDriverFreightPF: leg.fixedDriverFreightPF ?? c.fixedDriverFreightPF,
        icmsCalculationType: leg.icmsCalculationType ?? c.icmsCalculationType,
        icmsValue: leg.icmsValue ?? c.icmsValue,
      }))
    : [{
        companyFreightValuePerTon: c.companyFreightValuePerTon,
        driverFreightValuePerTon: c.driverFreightValuePerTon,
        driverFreightValuePerTonPJ: c.driverFreightValuePerTonPJ,
        driverFreightValuePerTonPF: c.driverFreightValuePerTonPF,
        hasIcms: c.hasIcms,
        icmsPercentage: c.icmsPercentage,
        pricingType: pricingType,
        fixedCompanyFreight: c.fixedCompanyFreight,
        fixedDriverFreight: c.fixedDriverFreight,
        fixedDriverFreightPJ: c.fixedDriverFreightPJ,
        fixedDriverFreightPF: c.fixedDriverFreightPF,
        icmsCalculationType: c.icmsCalculationType,
        icmsValue: c.icmsValue,
      }];

  return {
    id: (c as Cargo).id,
    sequence_id: c.sequenceId,
    client_id: c.clientId,
    product_id: c.productId,
    origin: c.origin,
    origin_location: cleanOrShortenLocationInput(c.originLocation),
    origin_map_link: cleanOrShortenLocationInput(c.originMapLink),
    destination: c.destination,
    destination_location: cleanOrShortenLocationInput(c.destinationLocation),
    destination_map_link: cleanOrShortenLocationInput(c.destinationMapLink),
    total_volume: c.totalVolume,
    scheduled_volume: c.scheduledVolume,
    loaded_volume: c.loadedVolume,
    company_freight_value_per_ton: c.companyFreightValuePerTon,
    driver_freight_value_per_ton: c.driverFreightValuePerTon,
    has_icms: c.hasIcms,
    icms_percentage: c.icmsPercentage,
    requires_scheduling: c.requiresScheduling,
    type: c.type,
    status: c.status,
    created_at: c.createdAt,
    created_by_id: c.createdById,
    supervisor_id: c.supervisorId || null,
    history: rawHistory,
    loading_deadline: c.loadingDeadline,
    allowed_vehicle_types: c.allowedVehicleTypes,
    freight_legs: legs,
    daily_schedule: c.dailySchedule,
    observations: c.observations,
    attachments: c.attachments || [],
    origin_coords: c.originCoords,
    destination_coords: c.destinationCoords,
    salesperson_name: c.salespersonName,
    salesperson_commission_per_ton: c.salespersonCommissionPerTon,
    branch_id: c.branchId || null,
  };
};

export const toShipment = (row: any): Shipment => {
  const rawHistory = row.history || [];
  const metaLog = rawHistory.find((h: any) => h.id === 'meta_shipment_extra');
  let driverFreightModality = row.driver_freight_modality || undefined;
  let freightPricingType = row.freight_pricing_type || undefined;
  let fixedCompanyFreight = row.fixed_company_freight !== undefined && row.fixed_company_freight !== null
    ? Number(row.fixed_company_freight)
    : undefined;
  let paymentAccountType = row.payment_account_type || undefined;
  if (metaLog) {
    try {
      const parsed = typeof metaLog.description === 'string' ? JSON.parse(metaLog.description) : metaLog.description;
      if (parsed?.driverFreightModality) driverFreightModality = parsed.driverFreightModality;
      if (parsed?.freightPricingType) freightPricingType = parsed.freightPricingType;
      if (parsed?.fixedCompanyFreight !== undefined) fixedCompanyFreight = Number(parsed.fixedCompanyFreight);
      if (parsed?.paymentAccountType) paymentAccountType = parsed.paymentAccountType;
    } catch {}
  }
  return {
  id: row.id,
  orderId: row.order_id,
  cargoId: row.cargo_id,
  driverName: row.driver_name,
  driverContact: row.driver_contact,
  driverCpf: row.driver_cpf ? formatCPF(row.driver_cpf) : row.driver_cpf,
  embarcadorId: row.embarcador_id,
  horsePlate: row.horse_plate,
  trailer1Plate: row.trailer1_plate,
  trailer2Plate: row.trailer2_plate,
  trailer3Plate: row.trailer3_plate,
  shipmentTonnage: Number(row.shipment_tonnage),
  driverFreightValue: Number(row.driver_freight_value),
  status: row.status,
  scheduledDate: row.scheduled_date,
  scheduledTime: row.scheduled_time,
  arrivalTime: row.arrival_time,
  documents: row.documents || {},
  cteNumber: row.documents?.cte_number ? String(row.documents.cte_number).trim() : undefined,
  cteEmissionDate: row.documents?.cte_emission_date ? String(row.documents.cte_emission_date).trim() : undefined,
  history: rawHistory.filter((h: any) => h.id !== 'meta_shipment_extra'),
  createdAt: row.created_at,
  createdById: row.created_by_id,
  statusHistory: row.status_history || [],
  anttOwnerIdentifier: row.antt_owner_identifier,
  bankDetails: row.bank_details,
  advancePercentage: row.advance_percentage !== null ? Number(row.advance_percentage) : undefined,
  advanceValue: row.advance_value !== null ? Number(row.advance_value) : undefined,
  tollValue: row.toll_value !== null ? Number(row.toll_value) : undefined,
  vehicleTag: row.vehicle_tag,
  companyFreightRateSnapshot: row.company_freight_rate_snapshot !== null ? Number(row.company_freight_rate_snapshot) : undefined,
  driverFreightRateSnapshot: row.driver_freight_rate_snapshot !== null ? Number(row.driver_freight_rate_snapshot) : undefined,
  driverFreightModality,
  freightPricingType,
  fixedCompanyFreight,
  paymentAccountType,
  route: row.route,
  cancellationReason: row.cancellation_reason,
  driverReferences: Array.isArray(row.driver_references) ? row.driver_references.join('\n') : (row.driver_references || ''),
  ownerContact: row.owner_contact,
  balanceToReceiveValue: row.balance_to_receive_value !== null ? Number(row.balance_to_receive_value) : undefined,
  discountValue: row.discount_value !== null ? Number(row.discount_value) : undefined,
  netBalanceValue: row.net_balance_value !== null ? Number(row.net_balance_value) : undefined,
  unloadedTonnage: row.unloaded_tonnage !== null ? Number(row.unloaded_tonnage) : undefined,
  branchId: row.branch_id,
  vehicleSetType: normalizeVehicleSetType(row.vehicle_set_type),
  vehicleBodyType: row.vehicle_body_type,
};
};

const fromShipment = (s: Shipment) => {
  const rawHistory = [...(s.history || [])].filter(h => h.id !== 'meta_shipment_extra');
  if (s.driverFreightModality || s.freightPricingType || s.fixedCompanyFreight !== undefined || s.paymentAccountType) {
    rawHistory.push({
      id: 'meta_shipment_extra',
      userId: 'system',
      timestamp: s.createdAt || new Date().toISOString(),
      description: JSON.stringify({
        driverFreightModality: s.driverFreightModality,
        freightPricingType: s.freightPricingType,
        fixedCompanyFreight: s.fixedCompanyFreight,
        paymentAccountType: s.paymentAccountType,
      }),
    });
  }
  return {
  id: s.id,
  order_id: s.orderId,
  cargo_id: s.cargoId,
  driver_name: s.driverName,
  driver_contact: s.driverContact,
  driver_cpf: s.driverCpf ? formatCPF(s.driverCpf) : s.driverCpf,
  embarcador_id: s.embarcadorId,
  horse_plate: s.horsePlate,
  trailer1_plate: s.trailer1Plate,
  trailer2_plate: s.trailer2Plate,
  trailer3_plate: s.trailer3Plate,
  shipment_tonnage: s.shipmentTonnage,
  driver_freight_value: s.driverFreightValue,
  status: s.status,
  scheduled_date: s.scheduledDate,
  scheduled_time: s.scheduledTime,
  arrival_time: s.arrivalTime,
  documents: s.documents || {},
  history: rawHistory,
  created_at: s.createdAt,
  created_by_id: s.createdById,
  status_history: s.statusHistory,
  antt_owner_identifier: s.anttOwnerIdentifier,
  bank_details: s.bankDetails,
  advance_percentage: s.advancePercentage,
  advance_value: s.advanceValue,
  toll_value: s.tollValue,
  vehicle_tag: s.vehicleTag,
  company_freight_rate_snapshot: s.companyFreightRateSnapshot,
  driver_freight_rate_snapshot: s.driverFreightRateSnapshot,
  route: s.route,
  cancellation_reason: s.cancellationReason,
  driver_references: s.driverReferences ? s.driverReferences.split('\n').filter(Boolean) : [],
  owner_contact: s.ownerContact,
  balance_to_receive_value: s.balanceToReceiveValue,
  discount_value: s.discountValue,
  net_balance_value: s.netBalanceValue,
  unloaded_tonnage: s.unloadedTonnage,
  branch_id: s.branchId || null,
  vehicle_set_type: s.vehicleSetType,
  vehicle_body_type: s.vehicleBodyType,
};
};

export const toUser = (row: any): User => {
  let profile = row.profile;
  if (typeof profile === 'string') {
    const p = profile.trim().toLowerCase();
    if (p === 'motorista') profile = UserProfile.Motorista;
    else if (p === 'admin' || p === 'administrador' || p === 'administrador do sistema') profile = UserProfile.Admin;
    else if (p.includes('embarcador go') || p === 'embarcador go' || p.includes('agenciador embarque')) profile = UserProfile.AgenciadorEmbarque;
    else if (p === 'embarcador') profile = UserProfile.Embarcador;
    else if (p === 'cliente') profile = UserProfile.Cliente;
    else if (p === 'supervisor') profile = UserProfile.Supervisor;
    else if (p === 'coordenador') profile = UserProfile.Coordenador;
    else if (p.includes('gestor') || p.includes('lider') || p.includes('líder')) profile = UserProfile.AgenciadorLider;
    else if (p === 'comercial') profile = UserProfile.Comercial;
    else if (p === 'financeiro') profile = UserProfile.Financeiro;
    else if (p === 'fiscal') profile = UserProfile.Fiscal;
    else if (p === 'diretor') profile = UserProfile.Diretor;
  }

  const permissionsObj = typeof row.permissions === 'object' && row.permissions ? row.permissions : {};
  const commSettings = permissionsObj.__commissionSettings || {};

  const profitRate = row.leader_profit_commission_rate !== undefined && row.leader_profit_commission_rate !== null
    ? Number(row.leader_profit_commission_rate)
    : (commSettings.leaderProfitCommissionRate !== undefined ? Number(commSettings.leaderProfitCommissionRate) : (profile === UserProfile.AgenciadorLider ? 25 : undefined));

  const revenueRate = row.leader_revenue_commission_rate !== undefined && row.leader_revenue_commission_rate !== null
    ? Number(row.leader_revenue_commission_rate)
    : (commSettings.leaderRevenueCommissionRate !== undefined ? Number(commSettings.leaderRevenueCommissionRate) : (profile === UserProfile.AgenciadorLider ? 1.5 : undefined));

  const isShipperProfile = profile === UserProfile.Embarcador || profile === UserProfile.AgenciadorEmbarque;
  const shipperCommissionType: 'per_ton' | 'net_profit_pct' =
    commSettings.shipperCommissionType === 'net_profit_pct' ? 'net_profit_pct' : 'per_ton';
  const shipperCommissionPerTon = commSettings.shipperCommissionPerTon !== undefined
    ? Number(commSettings.shipperCommissionPerTon)
    : (isShipperProfile ? 2 : undefined);
  const shipperCommissionPercentage = commSettings.shipperCommissionPercentage !== undefined
    ? Number(commSettings.shipperCommissionPercentage)
    : undefined;
  const shipperCommissionScope: 'matriz' | 'branch' | undefined = commSettings.shipperCommissionScope || undefined;
  const shipperCommissionBranchId: string | undefined = commSettings.shipperCommissionBranchId || undefined;

  return {
    id: row.id,
    name: row.name || '',
    email: (row.email || '').trim().toLowerCase(),
    profile: profile,
    active: row.active ?? true,
    phone: row.phone || '',
    password: row.password || '',
    clientId: row.client_id || undefined,
    leaderId: row.leader_id || undefined,
    leaderProfitCommissionRate: profitRate,
    leaderRevenueCommissionRate: revenueRate,
    shipperCommissionType: isShipperProfile || commSettings.shipperCommissionType ? shipperCommissionType : undefined,
    shipperCommissionPerTon,
    shipperCommissionPercentage,
    shipperCommissionScope,
    shipperCommissionBranchId,
    history: Array.isArray(permissionsObj.__editHistory) ? permissionsObj.__editHistory : [],
    accessLogs: Array.isArray(permissionsObj.__accessLogs) ? permissionsObj.__accessLogs : [],
    lastSeenAt: permissionsObj.__lastSeenAt || undefined,
    requirePasswordChange: row.require_password_change ?? false,
    authId: row.auth_id || undefined,
    passwordUpdatedAt: row.password_updated_at || undefined,
    branchId: row.branch_id || undefined,
    customPermissions: row.permissions || undefined,
    featurePermissions: permissionsObj.__featurePermissions || undefined,
  };
};

export const fromUser = (u: User | Omit<User, 'id'>) => {
  const customPermissions = (u as any).customPermissions ? { ...(u as any).customPermissions } : {};
  const existingComm = customPermissions.__commissionSettings || {};
  const isShipperProfile = u.profile === UserProfile.Embarcador || u.profile === UserProfile.AgenciadorEmbarque;

  if (
    u.profile === UserProfile.AgenciadorLider ||
    (u as User).leaderProfitCommissionRate !== undefined ||
    isShipperProfile ||
    (u as User).shipperCommissionType !== undefined
  ) {
    customPermissions.__commissionSettings = {
      ...existingComm,
      ...(u.profile === UserProfile.AgenciadorLider || (u as User).leaderProfitCommissionRate !== undefined
        ? {
            leaderProfitCommissionRate: (u as User).leaderProfitCommissionRate !== undefined ? Number((u as User).leaderProfitCommissionRate) : 25,
            leaderRevenueCommissionRate: (u as User).leaderRevenueCommissionRate !== undefined ? Number((u as User).leaderRevenueCommissionRate) : 1.5,
          }
        : {}),
      ...(isShipperProfile || (u as User).shipperCommissionType !== undefined
        ? {
            shipperCommissionType: (u as User).shipperCommissionType || 'per_ton',
            shipperCommissionPerTon: (u as User).shipperCommissionPerTon !== undefined ? Number((u as User).shipperCommissionPerTon) : 2,
            shipperCommissionPercentage: (u as User).shipperCommissionPercentage !== undefined ? Number((u as User).shipperCommissionPercentage) : undefined,
            shipperCommissionScope: (u as User).shipperCommissionScope || undefined,
            shipperCommissionBranchId: (u as User).shipperCommissionBranchId || undefined,
          }
        : {}),
    };
  }

  if (Array.isArray((u as User).history)) {
    customPermissions.__editHistory = (u as User).history;
  }
  if (Array.isArray((u as User).accessLogs)) {
    customPermissions.__accessLogs = (u as User).accessLogs;
  }
  if ((u as User).lastSeenAt) {
    customPermissions.__lastSeenAt = (u as User).lastSeenAt;
  }
  if ((u as User).featurePermissions) {
    customPermissions.__featurePermissions = (u as User).featurePermissions;
  }

  const payload: any = {
    name: u.name?.trim() || '',
    email: (u.email || '').trim().toLowerCase(),
    profile: u.profile,
    active: u.active !== undefined ? u.active : true,
    phone: u.phone?.trim() || null,
    client_id: u.clientId || null,
    leader_id: (u as User).leaderId || null,
    require_password_change: u.requirePasswordChange ?? false,
    auth_id: u.authId || null,
    password_updated_at: u.passwordUpdatedAt || new Date().toISOString(),
    branch_id: u.branchId || null,
    permissions: Object.keys(customPermissions).length > 0 ? customPermissions : null,
  };
  if ('id' in u && u.id) {
    payload.id = u.id;
  }
  if (u.password && u.password.trim()) {
    payload.password = u.password.trim();
  }
  return payload;
};

export const toTicket = (row: any): Ticket => {
  let cleanDesc = row.description || '';
  const cargoMatch = cleanDesc.match(/\[CARGO_ID:\s*(.*?)\]/);
  const shipmentMatch = cleanDesc.match(/\[SHIPMENT_ID:\s*(.*?)\]/);
  
  const cargoId = cargoMatch ? cargoMatch[1] : undefined;
  const shipmentId = shipmentMatch ? shipmentMatch[1] : undefined;

  if (cargoMatch || shipmentMatch) {
    cleanDesc = cleanDesc.replace(/\[CARGO_ID:\s*.*?\]/g, '').replace(/\[SHIPMENT_ID:\s*.*?\]/g, '').trim();
  }

  return {
    id: row.id,
    title: row.title,
    description: cleanDesc,
    status: row.status,
    priority: row.priority,
    createdById: row.created_by_id,
    assignedToId: row.assigned_to_id,
    createdAt: row.created_at,
    history: row.history || [],
    cargoId,
    shipmentId,
  };
};

const fromTicket = (t: Ticket | Omit<Ticket, 'id' | 'history' | 'createdAt' | 'createdById'>) => {
  let finalDesc = t.description;
  const ticketObj = t as Ticket;
  if (ticketObj.cargoId) finalDesc += `\n\n[CARGO_ID: ${ticketObj.cargoId}]`;
  if (ticketObj.shipmentId) finalDesc += `\n\n[SHIPMENT_ID: ${ticketObj.shipmentId}]`;

  return {
    id: ticketObj.id,
    title: t.title,
    description: finalDesc,
    status: t.status,
    priority: t.priority,
    created_by_id: ticketObj.createdById,
    assigned_to_id: t.assignedToId,
    created_at: ticketObj.createdAt,
    history: ticketObj.history || [],
  };
};

export const toBranch = (row: any): Branch => ({
  id: row.id,
  name: row.name,
  city: row.city,
  state: row.state,
  createdAt: row.created_at,
});

const fromBranch = (b: Branch | Omit<Branch, 'id' | 'createdAt'>) => ({
  id: (b as Branch).id,
  name: b.name,
  city: b.city,
  state: b.state,
});

// ─────────────────────────────────────────────
// FETCH HELPERS: Handle Auth Errors
// ─────────────────────────────────────────────

const handleAuthError = (error: any, defaultValue: any) => {
  if (error.code === 'PGRST116' || error.status === 406 || error.status === 401) {
    console.warn('[DB] Auth/RLS error or no data found:', error.message);
    return defaultValue;
  }
  throw error;
};

// ─────────────────────────────────────────────
// FETCH ALL
// ─────────────────────────────────────────────

async function fetchSinglePageWithRetry(
  tableName: string,
  orderColumn: string,
  orderOptions: { ascending?: boolean } | undefined,
  from: number,
  to: number,
  withCount: boolean,
  applyFilter?: (query: any) => any
): Promise<{ data: any[]; count: number | null }> {
  let retries = 0;
  let data: any = null;
  let error: any = null;
  let count: number | null = null;

  while (retries < 3) {
    let query = supabase
      .from(tableName)
      .select('*', withCount ? { count: 'exact' } : undefined);

    if (applyFilter) {
      query = applyFilter(query);
    }

    const res = await query
      .order(orderColumn, orderOptions)
      .range(from, to);

    data = res.data;
    error = res.error;
    count = res.count ?? null;

    if (!error) break;

    retries++;
    if (retries < 3) {
      console.warn(`[fetchAllRows] Erro transitório em ${tableName} (tentativa ${retries}/3). Aguardando reconexão...`, error.message);
      await new Promise(r => setTimeout(r, 1000 * retries));
    }
  }

  if (error) {
    throw error;
  }

  return { data: data || [], count };
}

async function fetchAllRowsFiltered(
  tableName: string,
  orderColumn: string,
  orderOptions?: { ascending?: boolean },
  applyFilter?: (query: any) => any
): Promise<any[]> {
  const pageSize = 1000;
  const firstPage = await fetchSinglePageWithRetry(
    tableName,
    orderColumn,
    orderOptions,
    0,
    pageSize - 1,
    true,
    applyFilter
  );

  if (firstPage.data.length < pageSize) {
    return firstPage.data;
  }

  // Se o servidor retornou o total exato, busca as páginas restantes em paralelo (lotes de 4)
  if (typeof firstPage.count === 'number' && firstPage.count > pageSize) {
    const totalPages = Math.ceil(firstPage.count / pageSize);
    const pageResults: any[][] = new Array(totalPages);
    pageResults[0] = firstPage.data;

    const remainingPages: number[] = [];
    for (let p = 1; p < totalPages; p++) {
      remainingPages.push(p);
    }

    const CONCURRENCY = 4;
    for (let i = 0; i < remainingPages.length; i += CONCURRENCY) {
      const batch = remainingPages.slice(i, i + CONCURRENCY);
      const responses = await Promise.all(
        batch.map(p =>
          fetchSinglePageWithRetry(
            tableName,
            orderColumn,
            orderOptions,
            p * pageSize,
            (p + 1) * pageSize - 1,
            false,
            applyFilter
          )
        )
      );
      batch.forEach((p, idx) => {
        pageResults[p] = responses[idx].data;
      });
    }

    return pageResults.flat();
  }

  // Fallback sequencial caso count não esteja disponível
  let allData: any[] = [...firstPage.data];
  let page = 1;
  while (true) {
    const next = await fetchSinglePageWithRetry(
      tableName,
      orderColumn,
      orderOptions,
      page * pageSize,
      (page + 1) * pageSize - 1,
      false,
      applyFilter
    );
    if (next.data.length === 0) break;
    allData = allData.concat(next.data);
    if (next.data.length < pageSize) break;
    page++;
  }

  return allData;
}

async function fetchAllRows(
  tableName: string,
  orderColumn: string,
  orderOptions?: { ascending?: boolean }
): Promise<any[]> {
  return fetchAllRowsFiltered(tableName, orderColumn, orderOptions);
}

export async function fetchClients(): Promise<Client[]> {
  try {
    const data = await fetchAllRows('clients', 'nome_fantasia');
    return data.map(toClient);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchOwners(): Promise<Owner[]> {
  try {
    const data = await fetchAllRows('owners', 'name');
    return data.map(toOwner);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchDrivers(): Promise<Driver[]> {
  try {
    const data = await fetchAllRows('drivers', 'name');
    return data.map(toDriver);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchVehicles(): Promise<Vehicle[]> {
  try {
    const data = await fetchAllRows('vehicles', 'plate');
    return data.map(toVehicle);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchProducts(): Promise<Product[]> {
  try {
    const data = await fetchAllRows('products', 'name');
    return data.map(toProduct);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchCargos(): Promise<Cargo[]> {
  try {
    const data = await fetchAllRows('cargos', 'created_at', { ascending: false });
    return data.map(toCargo);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchActiveCargos(): Promise<Cargo[]> {
  try {
    const data = await fetchAllRowsFiltered('cargos', 'created_at', { ascending: false }, q => q.neq('status', 'Fechada'));
    return data.map(toCargo);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchClosedCargos(): Promise<Cargo[]> {
  try {
    const data = await fetchAllRowsFiltered('cargos', 'created_at', { ascending: false }, q => q.eq('status', 'Fechada'));
    return data.map(toCargo);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchPaginatedCargos(page: number, limit: number, filters?: { status?: string }): Promise<{ data: Cargo[], count: number }> {
  let query = supabase.from('cargos').select('*', { count: 'exact' });
  
  if (filters?.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  } else if (filters?.status === 'all') {
    // Optionally exclude 'Fechada' by default if that's the logic
  }
  
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, to);
  if (error) {
    console.error('Error fetching paginated cargos:', error);
    return { data: [], count: 0 };
  }
  return { data: (data || []).map(toCargo), count: count || 0 };
}

export async function fetchShipments(): Promise<Shipment[]> {
  try {
    const data = await fetchAllRows('shipments', 'created_at', { ascending: false });
    return data.map(toShipment);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchActiveAndRecentShipments(cutoffIso: string): Promise<Shipment[]> {
  try {
    const [activeRows, recentClosedRows] = await Promise.all([
      fetchAllRowsFiltered('shipments', 'created_at', { ascending: false }, q =>
        q.neq('status', 'Finalizado').neq('status', 'Cancelado')
      ),
      fetchAllRowsFiltered('shipments', 'created_at', { ascending: false }, q =>
        q.in('status', ['Finalizado', 'Cancelado']).gte('created_at', cutoffIso)
      ),
    ]);

    const seen = new Set<string>();
    const combined: Shipment[] = [];
    for (const row of [...activeRows, ...recentClosedRows]) {
      if (!row?.id || seen.has(row.id)) continue;
      seen.add(row.id);
      combined.push(toShipment(row));
    }

    combined.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return combined;
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchOlderHistoricalShipments(cutoffIso: string): Promise<Shipment[]> {
  try {
    const data = await fetchAllRowsFiltered('shipments', 'created_at', { ascending: false }, q =>
      q.in('status', ['Finalizado', 'Cancelado']).lt('created_at', cutoffIso)
    );
    return data.map(toShipment);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchPaginatedShipments(page: number, limit: number, filters?: { status?: string }): Promise<{ data: Shipment[], count: number }> {
  let query = supabase.from('shipments').select('*', { count: 'exact' });
  
  if (filters?.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  } else if (filters?.status === 'all') {
    query = query.neq('status', 'Cancelado').neq('status', 'Finalizado');
  }
  
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, to);
  if (error) {
    console.error('Error fetching paginated shipments:', error);
    return { data: [], count: 0 };
  }
  return { data: (data || []).map(toShipment), count: count || 0 };
}

export async function fetchUsers(): Promise<User[]> {
  try {
    const data = await fetchAllRows('app_users', 'name');
    return data.map(toUser);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchTickets(): Promise<Ticket[]> {
  try {
    const data = await fetchAllRows('tickets', 'created_at', { ascending: false });
    return data.map(toTicket);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchBranches(): Promise<Branch[]> {
  try {
    const data = await fetchAllRows('branches', 'name');
    return data.map(toBranch);
  } catch (error) {
    return handleAuthError(error, []);
  }
}

export async function fetchShipmentLocks(): Promise<ShipmentLock[]> {
  const { data, error } = await supabase.from('shipment_locks').select('*');
  if (error) return handleAuthError(error, []);
  return (data || []).map(row => ({
    id: row.id,
    shipmentId: row.shipment_id,
    userId: row.user_id,
    userName: row.user_name,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));
}

export async function fetchProfilePermissions(): Promise<ProfilePermissions | null> {
  const { data, error } = await supabase.from('profile_permissions').select('permissions').eq('id', 1).single();
  if (error) return null;
  return data?.permissions || null;
}

export async function fetchAppSettings(): Promise<{ company_logo: string | null; theme_image: string | null } | null> {
  const { data, error } = await supabase.from('app_settings').select('company_logo, theme_image').eq('id', 1).single();
  if (error) return null;
  return data || null;
}

// ─────────────────────────────────────────────
// UPSERT (insert or update)
// ─────────────────────────────────────────────

export async function upsertClient(client: Client): Promise<void> {
  const { error } = await supabase.from('clients').upsert(fromClient(client));
  if (error) throw error;
}

export async function upsertOwner(owner: Owner): Promise<void> {
  const { error } = await supabase.from('owners').upsert(fromOwner(owner));
  if (error) throw error;
}

export async function upsertDriver(driver: Driver): Promise<void> {
  const { error } = await supabase.from('drivers').upsert(fromDriver(driver));
  if (error) throw error;
}

export async function upsertVehicle(vehicle: Vehicle): Promise<void> {
  const { error } = await supabase.from('vehicles').upsert(fromVehicle(vehicle));
  if (error) throw error;
}

export async function getNextCargoIdentifiers(): Promise<{ nextId: string; nextSeq: number; nextNum: number }> {
  const [seqRes, idRes] = await Promise.all([
    supabase.from('cargos').select('sequence_id').order('sequence_id', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('cargos').select('id')
  ]);

  const maxSeq = seqRes.data?.sequence_id ? Number(seqRes.data.sequence_id) : 0;
  const nextSeq = Math.max(maxSeq + 1, 101);

  let maxNum = 0;
  if (idRes.data) {
    for (const row of idRes.data) {
      if (row.id) {
        const m = row.id.match(/^CRG-(\d+)$/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    }
  }
  const nextNum = Math.max(maxNum + 1, 100);
  const nextId = `CRG-${String(nextNum).padStart(3, '0')}`;

  return { nextId, nextSeq, nextNum };
}

const isMissingSupervisorCol = (e: any) =>
  e && (e.code === 'PGRST204' || e.code === '42703') && String(e.message || '').includes('supervisor_id');

export async function upsertCargo(cargo: Cargo): Promise<void> {
  if (!cargo.id || cargo.id.startsWith('TEMP-')) {
    const created = await insertCargo(cargo);
    cargo.id = created.id;
    cargo.sequenceId = created.sequenceId;
    return;
  }
  const payload = fromCargo(cargo);
  console.log('[upsertCargo] Saving cargo:', cargo.id, payload);
  let { error } = await supabase.from('cargos').update(payload).eq('id', cargo.id);
  if (error && isMissingSupervisorCol(error)) {
    console.warn('[upsertCargo] Coluna supervisor_id não existe em cargos. Salvando sem ela. Execute a migração SQL.');
    const { supervisor_id, ...payloadWithoutSup } = payload;
    const retry = await supabase.from('cargos').update(payloadWithoutSup).eq('id', cargo.id);
    error = retry.error;
  }
  if (error) {
    console.error('[upsertCargo] Error:', error);
    throw error;
  }
  console.log('[upsertCargo] Success for cargo:', cargo.id);
}

export async function upsertShipment(shipment: Shipment): Promise<void> {
  const payload = fromShipment(shipment);
  let error;
  if (shipment.id) {
    const result = await supabase.from('shipments').update(payload).eq('id', shipment.id);
    error = result.error;
  } else {
    const result = await supabase.from('shipments').insert(payload);
    error = result.error;
  }
  if (error) {
    console.error('[upsertShipment] Error:', error);
    throw error;
  }
}

export async function upsertUser(user: User): Promise<User> {
  const payload = fromUser(user);
  let { data, error } = await supabase
    .from('app_users')
    .upsert(payload)
    .select();

  // Fallback: se a coluna leader_id ainda não existir no banco, salva sem ela
  const isMissingLeaderCol = (e: any) =>
    e && (e.code === 'PGRST204' || e.code === '42703') && String(e.message || '').includes('leader_id');
  if (error && isMissingLeaderCol(error)) {
    console.warn('[upsertUser] Coluna leader_id não existe em app_users. Salvando sem vínculo de líder. Execute a migração SQL.');
    const { leader_id, ...payloadWithoutLeader } = payload;
    ({ data, error } = await supabase
      .from('app_users')
      .upsert(payloadWithoutLeader)
      .select());
    if (!error && data && data[0]) {
      return { ...toUser(data[0]), leaderId: user.leaderId };
    }
  }

  if (error) {
    console.error('[upsertUser] Erro ao salvar usuário no Supabase:', error);
    throw error;
  }
  return data && data[0] ? toUser(data[0]) : user;
}

export async function recordUserAccess(userId: string, isLogin = false): Promise<void> {
  if (!userId) return;
  try {
    const { data, error } = await supabase
      .from('app_users')
      .select('permissions')
      .eq('id', userId)
      .maybeSingle();
    if (error || !data) return;

    const permissionsObj = typeof data.permissions === 'object' && data.permissions ? { ...data.permissions } : {};
    const now = new Date().toISOString();
    permissionsObj.__lastSeenAt = now;

    const existingLogs = Array.isArray(permissionsObj.__accessLogs) ? permissionsObj.__accessLogs : [];
    const lastLogTs = existingLogs[0]?.timestamp ? new Date(existingLogs[0].timestamp).getTime() : 0;
    const isNewSession = !lastLogTs || (Date.now() - lastLogTs > 15 * 60 * 1000);

    if (isLogin || isNewSession) {
      permissionsObj.__accessLogs = [
        { id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: now },
        ...existingLogs,
      ].slice(0, 50);
    }

    await supabase
      .from('app_users')
      .update({ permissions: permissionsObj })
      .eq('id', userId);
  } catch (err) {
    console.warn('[recordUserAccess] Falha ao registrar acesso:', err);
  }
}

export async function upsertBranch(branch: Branch): Promise<void> {
  const { error } = await supabase.from('branches').upsert(fromBranch(branch));
  if (error) throw error;
}

export async function upsertTicket(ticket: Ticket): Promise<void> {
  const payload = fromTicket(ticket);
  const { error } = await supabase.from('tickets').upsert(payload);
  if (error) {
    console.error('[upsertTicket] Error details:', error);
    throw error;
  }
}

export async function deleteTicket(id: string): Promise<void> {
  const { error } = await supabase.from('tickets').delete().eq('id', id);
  if (error) {
    console.error('[deleteTicket] Error details:', error);
    throw error;
  }
}

export async function insertCargo(cargo: Cargo | Omit<Cargo, 'id'>): Promise<Cargo> {
  const rawPayload = fromCargo(cargo);
  console.log('[insertCargo] Inserting new cargo:', (cargo as Cargo).id || 'NEW');

  let { nextId, nextSeq, nextNum } = await getNextCargoIdentifiers();
  
  const rawId = (cargo as Cargo).id;
  let finalId = rawId && !rawId.startsWith('TEMP-') ? rawId : nextId;
  let finalSeq = cargo.sequenceId || nextSeq;

  let attempts = 0;
  let lastError: any = null;

  while (attempts < 5) {
    const insertPayload = {
      ...rawPayload,
      id: finalId,
      sequence_id: finalSeq,
    };

    let { data, error } = await supabase.from('cargos').insert(insertPayload).select().single();
    if (error && isMissingSupervisorCol(error)) {
      console.warn('[insertCargo] Coluna supervisor_id não existe em cargos. Inserindo sem ela. Execute a migração SQL.');
      const { supervisor_id, ...payloadWithoutSup } = insertPayload;
      const retry = await supabase.from('cargos').insert(payloadWithoutSup).select().single();
      data = retry.data;
      error = retry.error;
    }
    if (!error && data) {
      console.log('[insertCargo] Success for cargo:', data.id);
      return toCargo(data);
    }

    lastError = error;
    if (error && (error.code === '23505' || error.message?.includes('unique constraint') || error.message?.includes('duplicate key'))) {
      console.warn(`[insertCargo] Conflict on ID ${finalId} or seq ${finalSeq}. Retrying with next increment...`);
      nextNum++;
      nextSeq++;
      finalId = `CRG-${String(nextNum).padStart(3, '0')}`;
      finalSeq = nextSeq;
      attempts++;
    } else {
      console.error('[insertCargo] Error:', error);
      throw error;
    }
  }

  console.error('[insertCargo] Error after retries:', lastError);
  throw lastError;
}

export async function getNextShipmentIdentifiers(prefix: string = 'SHP'): Promise<{ nextId: string; nextNum: number }> {
  const cleanPrefix = (prefix || 'SHP').trim().toUpperCase().substring(0, 3) || 'SHP';

  const { data } = await supabase
    .from('shipments')
    .select('id')
    .order('created_at', { ascending: false })
    .limit(100);

  let maxNum = 0;
  if (data) {
    for (const row of data) {
      if (row.id) {
        const m = row.id.match(/-(\d+)$/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (!isNaN(num) && num > maxNum) maxNum = num;
        }
      }
    }
  }

  let nextNum = Math.max(maxNum + 1, 100);

  // Guarantee no collision for this prefix
  while (true) {
    const candidateId = formatId(nextNum, cleanPrefix);
    const { data: existing, error: checkErr } = await supabase
      .from('shipments')
      .select('id')
      .eq('id', candidateId)
      .maybeSingle();

    if (!existing || checkErr) {
      return { nextId: candidateId, nextNum };
    }
    nextNum++;
  }
}

export async function insertShipment(shipment: Shipment): Promise<Shipment> {
  const prefix = shipment.id ? shipment.id.split('-')[0] : 'SHP';
  let currentId = shipment.id;
  let currentOrderId = shipment.orderId || `ord_${currentId}`;

  if (!currentId || currentId.startsWith('TEMP-')) {
    const fresh = await getNextShipmentIdentifiers(prefix);
    currentId = fresh.nextId;
    currentOrderId = `ord_${currentId}`;
  }

  let attempts = 0;
  let lastError: any = null;

  while (attempts < 10) {
    const payload = fromShipment({
      ...shipment,
      id: currentId,
      orderId: currentOrderId,
    });

    const { data, error } = await supabase.from('shipments').insert(payload).select().single();

    if (!error && data) {
      console.log('[insertShipment] Success for shipment:', data.id);
      return toShipment(data);
    }

    lastError = error;
    if (error && (error.code === '23505' || error.message?.includes('unique constraint') || error.message?.includes('duplicate key') || error.message?.includes('shipments_pkey'))) {
      console.warn(`[insertShipment] Conflict on ID ${currentId}. Retrying with next increment...`);
      attempts++;
      const fresh = await getNextShipmentIdentifiers(prefix);
      currentId = fresh.nextId;
      currentOrderId = `ord_${currentId}`;
    } else {
      console.error('[insertShipment] Error:', error);
      throw error;
    }
  }

  console.error('[insertShipment] Error after retries:', lastError);
  throw lastError;
}

export async function saveProfilePermissions(permissions: ProfilePermissions): Promise<void> {
  const { error } = await supabase.from('profile_permissions').upsert({ id: 1, permissions });
  if (error) throw error;
}

export async function saveAppSettings(settings: { company_logo?: string | null; theme_image?: string | null }): Promise<void> {
  const { error } = await supabase.from('app_settings').update(settings).eq('id', 1);
  if (error) throw error;
}

// ─────────────────────────────────────────────
// BULK UPSERT (used during shipment creation)
// ─────────────────────────────────────────────

export async function upsertManyDrivers(drivers: Driver[]): Promise<void> {
  if (drivers.length === 0) return;
  const { error } = await supabase.from('drivers').upsert(drivers.map(fromDriver));
  if (error) throw error;
}

export async function upsertManyVehicles(vehicles: Vehicle[]): Promise<void> {
  if (vehicles.length === 0) return;
  const { error } = await supabase.from('vehicles').upsert(vehicles.map(fromVehicle));
  if (error) throw error;
}

export async function upsertManyShipments(shipments: Shipment[]): Promise<void> {
  if (shipments.length === 0) return;
  const { error } = await supabase.from('shipments').upsert(shipments.map(fromShipment));
  if (error) throw error;
}

export async function upsertManyCargos(cargos: Cargo[]): Promise<void> {
  if (cargos.length === 0) return;
  const BATCH_SIZE = 50;
  for (let i = 0; i < cargos.length; i += BATCH_SIZE) {
    const batch = cargos.slice(i, i + BATCH_SIZE).map(fromCargo);
    let { error } = await supabase.from('cargos').upsert(batch);
    if (error && isMissingSupervisorCol(error)) {
      const batchWithoutSup = batch.map(({ supervisor_id, ...rest }) => rest);
      const retry = await supabase.from('cargos').upsert(batchWithoutSup);
      error = retry.error;
    }
    if (error) throw error;
  }
}

// ─────────────────────────────────────────────
// STORAGE (Attachments)
// ─────────────────────────────────────────────

export async function uploadShipmentAttachment(shipmentId: string, docType: string, file: File): Promise<string> {
  // To avoid naming collisions and special character issues, we create a safe filename
  const safeDocType = docType.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeFileName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_');
  const filePath = `${shipmentId}/${safeDocType}_${Date.now()}_${safeFileName}`;
  
  const { data, error } = await supabase.storage
    .from('shipment_attachments')
    .upload(filePath, file, { upsert: true });

  if (error) {
    console.error(`[uploadShipmentAttachment] Error uploading ${docType} for shipment ${shipmentId}:`, error);
    throw error;
  }
  
  return data.path;
}

export function getShipmentAttachmentUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http')) {
    let url = path.replace(/[?&]download(=[^&]*)?/g, '');
    url = url.replace(/\?$/, '').replace(/&$/, '');
    return url;
  }
  const cleanPath = path.startsWith('shipment_attachments/') 
    ? path.replace('shipment_attachments/', '') 
    : path;
  const { data } = supabase.storage
    .from('shipment_attachments')
    .getPublicUrl(cleanPath.split('?')[0]);
    
  return data.publicUrl;
}

export async function deleteShipmentAttachmentFromStorage(url: string): Promise<void> {
  // Extract path from public URL
  // Example URL: https://[project].supabase.co/storage/v1/object/public/shipment_attachments/SHP-123/Arquivos_Iniciais_123456_file.pdf
  const parts = url.split('/shipment_attachments/');
  if (parts.length < 2) {
    console.error('[deleteShipmentAttachmentFromStorage] Could not parse path from URL:', url);
    return;
  }
  
  const path = decodeURIComponent(parts[1]);
  
  const { error } = await supabase.storage
    .from('shipment_attachments')
    .remove([path]);

  if (error) {
    console.error(`[deleteShipmentAttachmentFromStorage] Error deleting path ${path}:`, error);
    throw error;
  }
}

// ─────────────────────────────────────────────
// DELETE
// ─────────────────────────────────────────────

export async function deleteCargo(id: string): Promise<void> {
  const { error } = await supabase.from('cargos').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteClient(id: string): Promise<void> {
  const { error } = await supabase.from('clients').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteOwner(id: string): Promise<void> {
  const { error } = await supabase.from('owners').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteDriver(id: string): Promise<void> {
  const { error } = await supabase.from('drivers').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteVehicle(id: string): Promise<void> {
  const { error } = await supabase.from('vehicles').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteShipment(id: string): Promise<void> {
  const { error } = await supabase.from('shipments').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteUser(id: string): Promise<void> {
  const { error } = await supabase.from('app_users').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteBranch(id: string): Promise<void> {
  const { error } = await supabase.from('branches').delete().eq('id', id);
  if (error) throw error;
}

export async function upsertProduct(product: Product): Promise<void> {
  const { error } = await supabase.from('products').upsert({ id: product.id, name: product.name, unit: product.unit });
  if (error) throw error;
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteFreightOffer(id: string): Promise<void> {
  const { error } = await supabase.from('freight_offers').delete().eq('id', id);
  if (error) throw error;
}

// ─────────────────────────────────────────────
// LOCKING
// ─────────────────────────────────────────────

export async function tryAcquireShipmentLock(shipmentId: string, userId: string, userName: string): Promise<{ success: boolean; lockedBy?: string }> {
  const { data, error } = await supabase.rpc('acquire_shipment_lock', {
    p_shipment_id: shipmentId,
    p_user_id: userId,
    p_user_name: userName
  });

  if (error) {
    console.error('Error in acquire_shipment_lock:', error);
    throw error;
  }

  return {
    success: data.success,
    lockedBy: data.locked_by
  };
}

export async function releaseShipmentLock(shipmentId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('shipment_locks')
    .delete()
    .eq('shipment_id', shipmentId)
    .eq('user_id', userId);

  if (error) {
    console.error('Error in releaseShipmentLock:', error);
    throw error;
  }
}

