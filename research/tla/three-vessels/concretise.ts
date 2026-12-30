// A state of ThreeVessel.tla as three placed vessels, and each pair of them
// as a Situation. The placement is a triangle that puts every pair in the
// sector the spec has it in; from one state to the next it is a new still,
// not the vessels' tracks.

import { placeOthers } from '../../../src/others.js';
import type { Situation, Vessel } from '../../../src/index.js';
import { BEARINGS, type Geometry } from '../../multivessel/scene.js';

export type V = 'a' | 'b' | 'c';
export const VESSELS: readonly V[] = ['a', 'b', 'c'];
export type PairKey = 'ab' | 'ac' | 'bc';
export const PAIRS: readonly PairKey[] = ['ab', 'ac', 'bc'];

export interface Sector {
  k: 'over' | 'head' | 'cross' | 'clear';
  by: V[];
}

/** A state as TLC prints it: the variables of ThreeVessel.tla, and `reads`. */
export interface State {
  geo: Record<PairKey, Sector>;
  hist: Record<PairKey, V[]>;
  due: Record<PairKey, boolean>;
  late: Record<PairKey, boolean>;
  acted: Record<PairKey, V[]>;
  reads: {
    type: Record<PairKey, string>;
    gives_way: Record<V, V[]>;
    waits_for: Record<V, V[]>;
    circle: boolean;
  };
}

/** Where a vessel is and heads, in the engine's terms. */
export type Placed = Required<Pick<NonNullable<Vessel['kin']>, 'kin:position' | 'kin:heading_deg'>>;

export interface Fixture {
  name: string;
  checks: string[];
  states: State[];
  /** One still per state. */
  stills: Record<V, Placed>[];
}

/** The interval of `bearingIntervals` that is abaft the beam. */
const ABAFT = 2;

/** The sector of vessels v and w when w is in interval `ofW` off v's bow and
 * v in `ofV` off w's. Two each abaft the other's beam are opening, and two
 * that see each other on the same side pass without crossing: both Clear. */
function sector(v: V, w: V, ofW: number, ofV: number): Sector {
  const starboard = (i: number) => i < ABAFT;
  if (ofW === ABAFT || ofV === ABAFT)
    return ofW === ofV ? { k: 'clear', by: [] } : { k: 'over', by: [ofV === ABAFT ? v : w] };
  if (ofW % 4 === 0 && ofV % 4 === 0) return { k: 'head', by: [] };
  if (starboard(ofW) === starboard(ofV)) return { k: 'clear', by: [] };
  return { k: 'cross', by: [starboard(ofW) ? v : w] };
}

/** The sector each pair is in when the three stand as `g` has them. */
export function sectorsOf(g: Pick<Geometry, 'signature'>): Record<PairKey, Sector> {
  const at = (i: number, j: number) =>
    g.signature[BEARINGS.findIndex(([x, y]) => x === i && y === j)];
  const of = (i: number, j: number) => sector(VESSELS[i], VESSELS[j], at(i, j), at(j, i));
  return { ab: of(0, 1), ac: of(0, 2), bc: of(1, 2) };
}

/** A still of `s` among `geometries`: the first that has every pair in its
 * sector, a pair the spec calls clear being free. */
export function stillOf(s: State, geometries: readonly Geometry[]): Record<V, Placed> {
  const same = (x: Sector, y: Sector) => x.k === y.k && x.by.join() === y.by.join();
  const g = geometries.find((candidate) => {
    const have = sectorsOf(candidate);
    return PAIRS.every((p) => s.geo[p].k === 'clear' || same(have[p], s.geo[p]));
  });
  if (!g) throw new Error(`no triangle for ${JSON.stringify(s.geo)}`);
  const placed = (i: number): Placed => ({
    'kin:position': g.positions[i],
    'kin:heading_deg': g.headings_deg[i],
  });
  return { a: placed(0), b: placed(1), c: placed(2) };
}

/** The pair `p` of a state as a Situation, self being the first named. The
 * overtaking history is the pair's own, not the vessel's toward both. */
export function situationOf(s: State, still: Record<V, Placed>, p: PairKey): Situation {
  const [self, other] = [...p] as [V, V];
  const clear = s.geo[p].k === 'clear';
  const vessel = (v: V, w: V): Vessel => {
    const [seen] = placeOthers({ fact: {}, kin: still[v] }, [{ fact: {}, kin: still[w] }]);
    return {
      fact: {
        'fact:propulsion': 'propulsion:power',
        'fact:activity': 'activity:none',
        'fact:position': 'position:underway',
        'fact:making_way': true,
      },
      geo: { 'geo:rel_bearing_deg': seen.rel_bearing_deg },
      hist: { 'hist:was_overtaking': s.hist[p].includes(v) },
    };
  };
  return {
    self: vessel(self, other),
    other: vessel(other, self),
    pair: {
      geo: {
        'geo:in_sight': true,
        'geo:risk_of_collision': !clear,
        'geo:tcpa_s': clear ? -60 : 600,
      },
    },
  };
}
