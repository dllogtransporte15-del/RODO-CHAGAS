import { getCoordsSync } from './geocoding';

export function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1); 
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2)
    ; 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); 
  const d = R * c; // Distance in km
  return d;
}

function deg2rad(deg: number) {
  return deg * (Math.PI / 180);
}

export function calculateRoadDistanceKm(
  origin?: string | { lat: number; lng: number } | null,
  destination?: string | { lat: number; lng: number } | null,
  routeFallback?: string | null
): number {
  let origCoords = typeof origin === 'object' ? origin : (origin ? getCoordsSync(origin) : null);
  let destCoords = typeof destination === 'object' ? destination : (destination ? getCoordsSync(destination) : null);

  if ((!origCoords || !destCoords) && routeFallback && routeFallback.includes('x')) {
    const [oPart, dPart] = routeFallback.split(/\s+x\s+/i);
    if (!origCoords && oPart) origCoords = getCoordsSync(oPart.trim());
    if (!destCoords && dPart) destCoords = getCoordsSync(dPart.trim());
  }

  if (!origCoords || !destCoords) return 0;
  const straight = getDistanceKm(origCoords.lat, origCoords.lng, destCoords.lat, destCoords.lng);
  return Math.round(straight * 1.25);
}
