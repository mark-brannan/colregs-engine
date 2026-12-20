// Places a test vessel by true bearing and range from a point, on the same
// spherical Earth src/others.ts measures with.

export interface LatLon {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_M = 6371008.8;

export const NM_IN_M = 1852;

/** The point `range_m` from `from` on initial true bearing `bearing_deg`. */
export function at(from: LatLon, bearing_deg: number, range_m: number): LatLon {
  const rad = Math.PI / 180;
  const phi1 = from.latitude * rad;
  const theta = bearing_deg * rad;
  const delta = range_m / EARTH_RADIUS_M;
  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta),
  );
  const dLambda = Math.atan2(
    Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
    Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2),
  );
  return { latitude: phi2 / rad, longitude: from.longitude + dLambda / rad };
}
