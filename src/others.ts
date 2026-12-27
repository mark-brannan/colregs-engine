// Reduces the other vessels to the facts a grid predicate can read: per
// sector, how many, how near, and whether a helm action that way is
// foreclosed. The departure verb asks whether a compliant manoeuvre exists,
// and that question is quantified over all other vessels, not one pair
// (issue #82). Roles stay pairwise; this never touches them. The one
// operation colregs ADR 0023 names that evaluates nothing: it derives an
// input class. Not in the manifest yet.
//
// Each vessel is placed from `kin:position` and self's `kin:heading_deg`:
// relative bearing off self's bow, range over a spherical Earth. The four
// sectors and their edges are colregs facts.json's `situation.others.sectors`,
// each edge a named constant, read at import and never written here.
import factsData from 'colregs/data/facts.json' with { type: 'json' };
import type {
  OthersFacts,
  OthersOptions,
  OthersSector,
  OthersSectorFacts,
  Vessel,
} from './types.js';

/** A `kin:position`. */
export type Position = NonNullable<NonNullable<Vessel['kin']>['kin:position']>;

interface SectorEdges {
  from: string;
  to: string;
  includes_from: boolean;
  includes_to: boolean;
}

interface FactsShape {
  situation: {
    constants: Record<string, unknown>;
    others: { sectors: Record<OthersSector, SectorEdges> };
  };
}

/** One sector as an arc of relative bearing, clockwise from `from_deg`. */
export interface SectorArc {
  name: OthersSector;
  from_deg: number;
  to_deg: number;
  includes_from: boolean;
  includes_to: boolean;
}

const SECTOR_NAMES: readonly OthersSector[] = ['ahead', 'starboard', 'astern', 'port'];
const SITUATION = (factsData as unknown as FactsShape).situation;

function constantDeg(name: string): number {
  const value = (SITUATION.constants[name] as { value?: unknown } | undefined)?.value;
  if (typeof value !== 'number') {
    throw new Error(`colregs facts.json: situation.constants.${name} is not a numeric constant`);
  }
  return value;
}

/** The four sectors, their edges resolved from the constants they name. */
export const OTHERS_SECTORS: readonly SectorArc[] = SECTOR_NAMES.map((name) => {
  const edges = SITUATION.others.sectors[name];
  return {
    name,
    from_deg: constantDeg(edges.from),
    to_deg: constantDeg(edges.to),
    includes_from: edges.includes_from,
    includes_to: edges.includes_to,
  };
});

/** Mean Earth radius, metres (IUGG). */
const EARTH_RADIUS_M = 6371008.8;
const NM_IN_M = 1852;

/** A bearing in [0, 360). */
export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function onArc(arc: SectorArc, x: number): boolean {
  const afterFrom = arc.includes_from ? x >= arc.from_deg : x > arc.from_deg;
  const beforeTo = arc.includes_to ? x <= arc.to_deg : x < arc.to_deg;
  return arc.from_deg <= arc.to_deg ? afterFrom && beforeTo : afterFrom || beforeTo;
}

/** The sector a relative bearing off self's bow falls in. */
export function sectorOf(relBearingDeg: number): OthersSector {
  const x = normalizeDeg(relBearingDeg);
  const arc = OTHERS_SECTORS.find((a) => onArc(a, x));
  if (arc === undefined) {
    throw new Error(`colregs facts.json: no others sector holds relative bearing ${x}`);
  }
  return arc.name;
}

/** Initial great-circle bearing (true, degrees) and range (metres) from `a`
 * to `b`. */
export function bearingAndRange(
  a: Position,
  b: Position,
): { true_bearing_deg: number; range_m: number } {
  const rad = Math.PI / 180;
  const phi1 = a.latitude * rad;
  const phi2 = b.latitude * rad;
  const dLambda = (b.longitude - a.longitude) * rad;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const h =
    Math.sin((phi2 - phi1) / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return {
    true_bearing_deg: normalizeDeg(Math.atan2(y, x) / rad),
    range_m: 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h))),
  };
}

/** Where one other vessel lies from self. */
export interface Placement {
  sector: OthersSector;
  /** Its bearing off self's bow, degrees. */
  rel_bearing_deg: number;
  range_m: number;
  /** True bearing of self from it, degrees: what its own frame reads. */
  bearing_of_self_deg: number;
}

/** Places every other vessel around self. Throws when a vessel that must be
 * placed lacks the kinematics that place it. */
export function placeOthers(self: Vessel, others: Vessel[]): Placement[] {
  if (others.length === 0) return [];
  const from = self.kin?.['kin:position'];
  const heading = self.kin?.['kin:heading_deg'];
  if (from === undefined || heading === undefined) {
    throw new Error(
      'reduceOthers: self needs kin:position and kin:heading_deg to place the other vessels',
    );
  }
  return others.map((other, i) => {
    const to = other.kin?.['kin:position'];
    if (to === undefined) {
      throw new Error(`reduceOthers: others[${i}] needs kin:position to be placed`);
    }
    const { true_bearing_deg, range_m } = bearingAndRange(from, to);
    const rel = normalizeDeg(true_bearing_deg - heading);
    return {
      sector: sectorOf(rel),
      rel_bearing_deg: rel,
      range_m,
      bearing_of_self_deg: bearingAndRange(to, from).true_bearing_deg,
    };
  });
}

/** `opts.separation_m`, checked: a positive number of metres, or absent. */
export function separationOf(opts: OthersOptions): number | undefined {
  const s = opts.separation_m;
  if (s === undefined) return undefined;
  if (!Number.isFinite(s) || s <= 0) {
    throw new Error(`separation_m must be a positive number of metres, got ${s}`);
  }
  return s;
}

/** Whether a placed vessel forecloses a helm action into its sector: it is
 * inside the separation the caller's departure model keeps. */
export function forecloses(p: Placement, separation_m: number): boolean {
  return p.range_m < separation_m;
}

/**
 * All four sectors, each with `count`; `nearest_nm` where the sector holds
 * a vessel; `foreclosed` when `opts.separation_m` is given, true where a
 * vessel in the sector is inside it.
 */
export function reduceOthers(
  self: Vessel,
  others: Vessel[],
  opts: OthersOptions = {},
): OthersFacts {
  const separation = separationOf(opts);
  return reducePlaced(placeOthers(self, others), separation);
}

/** `reduceOthers` over vessels already placed, with a checked separation. */
export function reducePlaced(placed: Placement[], separation: number | undefined): OthersFacts {
  const facts: OthersFacts = {};
  for (const name of SECTOR_NAMES) {
    const inSector = placed.filter((p) => p.sector === name);
    const sector: OthersSectorFacts = { count: inSector.length };
    if (inSector.length > 0) {
      sector.nearest_nm = Math.min(...inSector.map((p) => p.range_m)) / NM_IN_M;
    }
    if (separation !== undefined) {
      sector.foreclosed = inSector.some((p) => forecloses(p, separation));
    }
    facts[name] = sector;
  }
  return facts;
}
