// A two-vessel situation recast as circumstances.

import type { Circumstances, CircumstancesVessel, Situation } from '../../src/index.js';

/** The other's bearing moves from self's own frame to her, the pair's range
 * to her too, and in_sight to a detection inline on her. */
export function circumstancesOf(s: Situation): Circumstances {
  const { 'geo:in_sight': inSight, 'geo:range_m': rangeM, ...rest } = s.pair?.geo ?? {};
  const { 'geo:rel_bearing_deg': bearing, ...selfGeo } = s.self.geo ?? {};
  const other: CircumstancesVessel = {
    fact: s.other!.fact,
    geo: { ...s.other!.geo, ...rest },
  };
  // Absent in_sight stays absent: the record did not say how self knows her.
  if (inSight !== undefined) other.detected = inSight ? { visual: true } : { radar: true };
  if (bearing !== undefined) other.bearing_deg = bearing;
  if (rangeM !== undefined) other.range_nm = rangeM / 1852;
  if (s.other!.kin) other.kin = s.other!.kin;
  if (s.other!.hist) other.hist = s.other!.hist;
  if (s.other!.act) other.act = s.other!.act;
  const self = { ...s.self, geo: Object.keys(selfGeo).length ? selfGeo : undefined };
  if (self.geo === undefined) delete self.geo;
  return { self, others: [other], conditions: s.pair?.env };
}
