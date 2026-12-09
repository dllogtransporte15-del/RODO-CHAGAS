import { FreightPricingType } from '../types';
import type { Cargo, Shipment } from '../types';

export function isShipmentFixedFreight(shipment: Shipment, cargo?: Cargo | null): boolean {
  const effectiveType = shipment.freightPricingType ?? cargo?.freightPricingType;
  return effectiveType === FreightPricingType.FreteFechado;
}

export function getShipmentCompanyTotal(shipment: Shipment, cargo?: Cargo | null): number {
  if (isShipmentFixedFreight(shipment, cargo)) {
    const fixedSnap = Number(shipment.fixedCompanyFreight) || 0;
    if (fixedSnap > 0) return fixedSnap;
    const compSnap = Number(shipment.companyFreightRateSnapshot) || 0;
    if (compSnap > 0) return compSnap;
    const cargoFixed = Number(cargo?.fixedCompanyFreight) || 0;
    if (cargoFixed > 0) return cargoFixed;
    return Number(cargo?.companyFreightValuePerTon) || 0;
  }
  const snapRate = Number(shipment.companyFreightRateSnapshot) || 0;
  const rate = snapRate > 0 ? snapRate : (Number(cargo?.companyFreightValuePerTon) || 0);
  return rate * (Number(shipment.shipmentTonnage) || 0);
}
