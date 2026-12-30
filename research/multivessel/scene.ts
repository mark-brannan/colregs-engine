// The three-vessel scene space, and one scene read from every seat. A scene
// is three vessels, each a Rule 18 class with an overtaking history, placed
// so that each vessel's bearing of the other two falls in a chosen interval;
// all three in sight of one another or none, every pair approaching with
// risk of collision stated.
//
// The intervals cut relative bearing at the constants the encounter entries
// compare it against, the cut Part B's enumerator makes on that axis. Not
// every combination of six intervals is a triangle: a search over shapes and
// headings finds a witness for each one that is, and only those are walked.
//
// Read from every seat: `evaluateVessels` with each vessel as self and the
// other two as its others. Self's roles in each pair are the edges out of
// that vessel in classify.ts's give-way graph.
import { RESOLVED_DATA } from '../../src/evaluate.js';
import { bearingAndRange, normalizeDeg, placeOthers, type Position } from '../../src/others.js';
import { evaluateVessels } from '../../src/vessels.js';
import type {
  ApplicabilityData,
  CircumstancesEvaluation,
  FactRecord,
  Pair,
  Vessel,
} from '../../src/types.js';
import { extractSituationAxes, rankWitness } from '../conformance/enumerate-situation.js';
import { RULE18_CLASS_VALUES } from '../conformance/reference-encounter.js';

/** Three vessels: seats 0, 1 and 2. */
export const SEATS = [0, 1, 2] as const;

/** The ordered pairs whose bearings make a scene's geometry, in signature
 * order: `[i, j]` is j's bearing off i's bow. */
export const BEARINGS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, 2],
  [1, 0],
  [1, 2],
  [2, 0],
  [2, 1],
];

// ---------------------------------------------------------------------
// Bearing intervals
// ---------------------------------------------------------------------
/** An open arc of relative bearing, clockwise from `from_deg`. */
export interface BearingInterval {
  from_deg: number;
  to_deg: number;
  label: string;
}

/** The arcs between the constants the encounter entries compare a relative
 * bearing against, in either frame. A bearing on a constant is in none. */
export function bearingIntervals(data: ApplicabilityData = RESOLVED_DATA): BearingInterval[] {
  const axis = extractSituationAxes(data, { bothFrames: true }).axes.find((a) =>
    a.key.endsWith(':geo:rel_bearing_deg'),
  );
  if (axis?.constants === undefined) {
    throw new Error('no encounter entry compares geo:rel_bearing_deg');
  }
  const cuts = [...new Set(axis.constants.map(normalizeDeg))].sort((a, b) => a - b);
  return cuts.map((from_deg, i) => {
    const to_deg = i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + 360;
    return { from_deg, to_deg, label: `${from_deg}-${to_deg}` };
  });
}

/** The interval a bearing falls in and its distance to the nearer edge, or
 * undefined on an edge. */
export function intervalOf(
  intervals: readonly BearingInterval[],
  bearing_deg: number,
): { index: number; margin_deg: number } | undefined {
  const x = normalizeDeg(bearing_deg);
  for (let index = 0; index < intervals.length; index++) {
    const { from_deg, to_deg } = intervals[index];
    const y = x <= from_deg ? x + 360 : x;
    if (y > from_deg && y < to_deg) {
      return { index, margin_deg: Math.min(y - from_deg, to_deg - y) };
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------
// Geometry: one witness per realisable combination of intervals
// ---------------------------------------------------------------------
/** A placement of the three vessels and the interval of each bearing in it. */
export interface Geometry {
  /** Interval index of each bearing in `BEARINGS` order. */
  signature: number[];
  positions: Position[];
  headings_deg: number[];
}

/**
 * Whether six arcs, in `BEARINGS` order, make a triangle, the condition
 * research/alloy/ThreeVessels.als states: headings are free, so they do
 * exactly when three interior angles, one from the open window each vessel's
 * two arcs allow, add to 180 degrees.
 */
export function isTriangle(
  arcs: readonly BearingInterval[],
  [ab, ac, ba, bc, ca, cb]: readonly number[],
): boolean {
  const window = (s: number, t: number): [number, number][] =>
    [0, 360]
      .map((turn): [number, number] => [
        Math.max(0, arcs[t].from_deg - arcs[s].to_deg + turn),
        Math.min(180, arcs[t].to_deg - arcs[s].from_deg + turn),
      ])
      .filter(([lo, hi]) => lo < hi);
  const closes = (...[a, b, c]: [number, number][][]) =>
    a.some((x) =>
      b.some((y) => c.some((z) => x[0] + y[0] + z[0] < 180 && x[1] + y[1] + z[1] > 180)),
    );
  return (
    closes(window(ab, ac), window(bc, ba), window(ca, cb)) ||
    closes(window(ac, ab), window(ba, bc), window(cb, ca))
  );
}

const ORIGIN: Position = { latitude: 50, longitude: -1.4 };
const NM_IN_M = 1852;
const EARTH_RADIUS_M = 6371008.8;

/** A point `range_nm` from the origin on true bearing `bearing_deg`, on a
 * local flat chart: at these ranges the engine's great-circle bearing differs
 * from it by far less than any witness's margin, and `geometries` checks. */
function offset(bearing_deg: number, range_nm: number): Position {
  const rad = Math.PI / 180;
  const north = range_nm * NM_IN_M * Math.cos(bearing_deg * rad);
  const east = range_nm * NM_IN_M * Math.sin(bearing_deg * rad);
  return {
    latitude: ORIGIN.latitude + north / EARTH_RADIUS_M / rad,
    longitude: ORIGIN.longitude + east / (EARTH_RADIUS_M * Math.cos(ORIGIN.latitude * rad)) / rad,
  };
}

function flatBearing(from: [number, number], to: [number, number]): number {
  return normalizeDeg((Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI);
}

/** Search grid: true bearings of vessels 1 and 2 from vessel 0, vessel 2's
 * range, and the headings of 1 and 2. Vessel 0 heads 000: turning the whole
 * scene changes no relative bearing. Offset from the round numbers so that
 * no grid point sits on a constant. */
const BEARING_STEP_DEG = 10;
const HEADING_STEP_DEG = 2.5;
const RANGES_NM = [0.5, 1, 2];
/** The least distance from an edge a witness's bearings keep: far above the
 * flat chart's error, so that the engine's placement reads the same. */
const MIN_MARGIN_DEG = 0.5;

function grid(step: number): number[] {
  return Array.from({ length: 360 / step }, (_, i) => step / 2 + i * step);
}

/**
 * One geometry per combination of intervals the grid realises clear of the
 * edges, the witness with the widest margin, sorted by signature. Each witness is
 * re-measured through `placeOthers`, the engine's own placement, and refused
 * if it reads differently there.
 */
export function geometries(intervals: readonly BearingInterval[]): Geometry[] {
  interface Best {
    signature: number[];
    margin: number;
    b1: number;
    b2: number;
    r2: number;
    h1: number;
    h2: number;
  }
  const best = new Map<string, Best>();
  const headings = grid(HEADING_STEP_DEG);

  /** Per heading of one vessel, the intervals of its bearings of the two
   * others: the best margin for each pair of intervals. */
  function seatOptions(toA: number, toB: number) {
    const out = new Map<string, { a: number; b: number; margin: number; h: number }>();
    for (const h of headings) {
      const a = intervalOf(intervals, toA - h);
      const b = intervalOf(intervals, toB - h);
      if (a === undefined || b === undefined) continue;
      const margin = Math.min(a.margin_deg, b.margin_deg);
      const key = `${a.index},${b.index}`;
      const prev = out.get(key);
      if (prev === undefined || margin > prev.margin)
        out.set(key, { a: a.index, b: b.index, margin, h });
    }
    return [...out.values()];
  }

  for (const b1 of grid(BEARING_STEP_DEG)) {
    for (const b2 of grid(BEARING_STEP_DEG)) {
      if (b1 === b2) continue;
      for (const r2 of RANGES_NM) {
        const p: [number, number][] = [
          [0, 0],
          [Math.sin((b1 * Math.PI) / 180), Math.cos((b1 * Math.PI) / 180)],
          [r2 * Math.sin((b2 * Math.PI) / 180), r2 * Math.cos((b2 * Math.PI) / 180)],
        ];
        const s01 = intervalOf(intervals, flatBearing(p[0], p[1]));
        const s02 = intervalOf(intervals, flatBearing(p[0], p[2]));
        if (s01 === undefined || s02 === undefined) continue;
        const own = Math.min(s01.margin_deg, s02.margin_deg);
        const seat1 = seatOptions(flatBearing(p[1], p[0]), flatBearing(p[1], p[2]));
        const seat2 = seatOptions(flatBearing(p[2], p[0]), flatBearing(p[2], p[1]));
        for (const o1 of seat1) {
          for (const o2 of seat2) {
            const signature = [s01.index, s02.index, o1.a, o1.b, o2.a, o2.b];
            const margin = Math.min(own, o1.margin, o2.margin);
            const key = signature.join(',');
            const prev = best.get(key);
            if (prev === undefined || margin > prev.margin) {
              best.set(key, { signature, margin, b1, b2, r2, h1: o1.h, h2: o2.h });
            }
          }
        }
      }
    }
  }

  // Relabelling a witness's vessels realises the relabelled signature, so the
  // set is closed under relabelling whatever the grid missed.
  const found = new Map<string, Geometry>();
  for (const w of best.values()) {
    if (w.margin < MIN_MARGIN_DEG) continue;
    const g: Geometry = {
      signature: w.signature,
      positions: [ORIGIN, offset(w.b1, 1), offset(w.b2, w.r2)],
      headings_deg: [0, w.h1, w.h2],
    };
    for (const p of PERMUTATIONS) {
      const relabelled = relabelGeometry(g, p);
      const key = relabelled.signature.join(',');
      if (!found.has(key) || p === PERMUTATIONS[0]) found.set(key, relabelled);
    }
  }
  for (const g of found.values()) {
    const measured = measuredSignature(intervals, g);
    if (measured.join(',') !== g.signature.join(',')) {
      throw new Error(
        `geometry witness for ${g.signature.join(',')} measures ${measured.join(',')} through placeOthers`,
      );
    }
  }
  return [...found.values()].sort((a, b) => compareSignatures(a.signature, b.signature));
}

/** The six orders of three seats: seat i of a relabelled scene is seat
 * `p[i]` of the original. The identity first. */
export const PERMUTATIONS: readonly (readonly number[])[] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

/** A signature with its seats relabelled by `p`. */
export function relabelSignature(signature: readonly number[], p: readonly number[]): number[] {
  return BEARINGS.map(
    ([i, j]) => signature[BEARINGS.findIndex(([a, b]) => a === p[i] && b === p[j])],
  );
}

function relabelGeometry(g: Geometry, p: readonly number[]): Geometry {
  return {
    signature: relabelSignature(g.signature, p),
    positions: p.map((i) => g.positions[i]),
    headings_deg: p.map((i) => g.headings_deg[i]),
  };
}

function compareSignatures(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** Each bearing's interval as the engine places the vessels. */
export function measuredSignature(intervals: readonly BearingInterval[], g: Geometry): number[] {
  return BEARINGS.map(([i, j]) => {
    const self = {
      fact: {},
      kin: { 'kin:position': g.positions[i], 'kin:heading_deg': g.headings_deg[i] },
    };
    const other = { fact: {}, kin: { 'kin:position': g.positions[j] } };
    const [placed] = placeOthers(self as Vessel, [other as Vessel]);
    return intervalOf(intervals, placed.rel_bearing_deg)?.index ?? -1;
  });
}

// ---------------------------------------------------------------------
// Vessels
// ---------------------------------------------------------------------
/** One vessel's kind: a Rule 18 class, or none, realised as a fact record;
 * a sailing vessel also by the side her wind is on, which Rule 12 reads. */
export interface Kind {
  name: string;
  fact: FactRecord;
  wind_side?: 'wind_side:port' | 'wind_side:starboard';
}

const UNDERWAY = {
  'fact:position': 'position:underway',
  'fact:making_way': true,
  'fact:length_m': 40,
} as FactRecord;

const PROPULSIONS = ['propulsion:power', 'propulsion:sail', 'propulsion:oars'] as const;

/** Every Rule 18 class the decode table yields, and no class, each realised
 * by the first propulsion that gives a vessel underway that class. The table
 * lists the most particular class first; reversed, the plainest kinds come
 * first, and the walk's first witness of a class is its plainest. */
export function vesselKinds(): Kind[] {
  const kinds: Kind[] = [];
  const ranks: (string | undefined)[] = [...RULE18_CLASS_VALUES].reverse();
  for (const rank of [...ranks, undefined]) {
    const fact = PROPULSIONS.map((p) =>
      rankWitness(rank, { ...UNDERWAY, 'fact:propulsion': p } as FactRecord),
    ).find((f) => f !== undefined);
    if (fact === undefined) throw new Error(`no vessel underway realises ${rank ?? 'no class'}`);
    const name = rank === undefined ? 'no class' : rank.slice('rule18_class:'.length);
    if (fact['fact:propulsion'] === 'propulsion:sail') {
      kinds.push({ name: `${name}, wind to port`, fact, wind_side: 'wind_side:port' });
      kinds.push({ name: `${name}, wind to starboard`, fact, wind_side: 'wind_side:starboard' });
    } else {
      kinds.push({ name, fact });
    }
  }
  return kinds;
}

// ---------------------------------------------------------------------
// One scene
// ---------------------------------------------------------------------
export interface SceneVessel {
  kind: Kind;
  /** `hist:was_overtaking`: the vessel's overtaking has latched. */
  overtaking: boolean;
}

export interface Scene {
  vessels: SceneVessel[];
  geometry: Geometry;
  in_sight: boolean;
}

/** The scene's three vessels as `Vessel` records. */
export function sceneVessels(scene: Scene): Vessel[] {
  return scene.vessels.map((v, i) => ({
    fact: {
      ...v.kind.fact,
      'fact:visibility': scene.in_sight ? 'visibility:good' : 'visibility:restricted',
    } as FactRecord,
    kin: {
      'kin:position': scene.geometry.positions[i],
      'kin:heading_deg': scene.geometry.headings_deg[i],
      ...(v.kind.wind_side !== undefined ? { 'kin:wind_side': v.kind.wind_side } : {}),
    },
    hist: { 'hist:was_overtaking': v.overtaking, 'hist:latched_at_s': v.overtaking ? 0 : null },
  }));
}

/** Approaching, bearing steady, risk of collision stated: the same for every
 * pair, so that only the vessels and their bearings tell pairs apart. */
const APPROACHING = {
  'geo:bearing_change_deg_min': 0,
  'geo:cpa_m': 0,
  'geo:tcpa_s': 600,
  'geo:risk_of_collision': true,
} as const;

/** The pair facts of vessels i and j. */
export function scenePair(scene: Scene, i: number, j: number): Pair {
  const { range_m } = bearingAndRange(scene.geometry.positions[i], scene.geometry.positions[j]);
  return { geo: { ...APPROACHING, 'geo:range_m': range_m, 'geo:in_sight': scene.in_sight } };
}

/** One seat: `evaluateVessels` with `seat` as self; `pairs[k]` is the pair
 * of `seat` and `others[k]`. */
export interface SeatReading {
  seat: number;
  others: number[];
  pairs: CircumstancesEvaluation[];
}

/** The scene read from one seat. */
export function readSeat(scene: Scene, seat: number): SeatReading {
  const vessels = sceneVessels(scene);
  const others = SEATS.filter((j) => j !== seat);
  const result = evaluateVessels({
    self: vessels[seat],
    others: others.map((j) => vessels[j]),
    pairs: others.map((j) => scenePair(scene, seat, j)),
  });
  return { seat, others, pairs: result.pairs };
}

/** The scene read from each seat in turn. */
export function readScene(scene: Scene): SeatReading[] {
  return SEATS.map((seat) => readSeat(scene, seat));
}
