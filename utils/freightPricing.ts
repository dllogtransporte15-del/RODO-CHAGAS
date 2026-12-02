import { FreightPricingType } from '../types';
import type { Cargo, Shipment } from '../types';

export function isShipmentFixedFreight(shipment: Shipment, cargo?: Cargo | null): boolean {
  const effectiveType = shipment.freightPricingType ?? cargo?.freightPricingType;
  return effectiveType === FreightPricingType.FreteFechado;
}

export function getShipmentCompanyTotal(shipment: Shipment, cargo?: Cargo | null): number {
  if (isShipmentFixedFreight(shipment, cargo)) {
    return Number(
      shipment.fixedCompanyFreight ??
      shipment.companyFreightRateSnapshot ??
      cargo?.fixedCompanyFreight ??
      cargo?.companyFreightValuePerTon ??
      0
    );
  }
  const rate = Number(shipment.companyFreightRateSnapshot ?? cargo?.companyFreightValuePerTon ?? 0);
  return rate * (Number(shipment.shipmentTonnage) || 0);
}
