// The walk over the three-vessel scene space: each scene once up to
// relabelling its vessels, read from every seat, given a verdict, and
// tallied by verdict and by cycle class, keeping one witness per class.
//
// A scene is a geometry, one vessel code per seat (a kind and an overtaking
// history) and a visibility, indexed mixed-radix over those, and walked when
// its index is the least of its six relabellings. A visibility under which
// no precedence entry can give a yielding role is pinned: one scene stands
// for all of it, as Part B pins an axis nothing can read.
//
// A seat's reading of one pair depends on nothing the memo key leaves out
// while every fact the encounter entries read is one the key carries or the
// scene fixes; `checkMemoKey` refuses data where that fails. Each reading is
// taken from `evaluateVessels` in the seat of the first scene that meets it.
import { RESOLVED_DATA } from '../../src/evaluate.js';
import type { ApplicabilityData } from '../../src/types.js';
import { extractSituationAxes } from '../conformance/enumerate-situation.js';
import {
  YIELDING_ROLES,
  arcEntries,
  classify,
  cycleKey,
  leastRotation,
  type Edge,
  type Verdict,
} from './classify.js';
import {
  BEARINGS,
  PERMUTATIONS,
  bearingIntervals,
  geometries,
  readSeat,
  relabelSignature,
  vesselKinds,
  type BearingInterval,
  type Geometry,
  type Kind,
  type Scene,
} from './scene.js';

export interface SceneSpace {
  intervals: BearingInterval[];
  geometries: Geometry[];
  kinds: Kind[];
  /** Visibilities walked, in order; a pinned one is walked as one scene. */
  visibilities: { in_sight: boolean; pinned: boolean }[];
  /** `relabelled[g][p]`: the geometry of `g` with its seats relabelled by
   * `PERMUTATIONS[p]`. */
  relabelled: number[][];
}

/** Whether some precedence entry can give a vessel a yielding role among
 * vessels with this visibility: its own `pair:geo:in_sight`, if it states
 * one, is this, and it reads no `pair:env:` fact, which no scene carries. */
export function yieldingPossible(data: ApplicabilityData, in_sight: boolean): boolean {
  return data.entries.some((e) => {
    if (e.category !== 'category:precedence') return false;
    const when = e.when as Record<string, unknown>;
    if ('pair:geo:in_sight' in when && when['pair:geo:in_sight'] !== in_sight) return false;
    if (Object.keys(when).some((k) => k.startsWith('pair:env:'))) return false;
    const effect = (e.effect ?? {}) as Record<string, unknown>;
    return [effect.self, effect.other].some((r) => YIELDING_ROLES.has(r as string));
  });
}

/** The facts a pair reading may depend on: each vessel's code (fact, hist,
 * wind side), each one's bearing interval of the other, the visibility, and
 * what every scene fixes or never states. */
const MEMO_COVERS: readonly RegExp[] = [
  /^(self|other):(fact|hist|act):/,
  /^(self|other):kin:wind_side$/,
  /^(self|other):geo:(rel_bearing_deg|windward)$/,
  /^pair:geo:(in_sight|risk_of_collision|tcpa_s|bearing_change_deg_min|cpa_m)$/,
  /^pair:env:/,
];

/** Throws when an encounter entry reads a fact the pair memo does not key. */
export function checkMemoKey(data: ApplicabilityData): void {
  for (const { key } of extractSituationAxes(data, { bothFrames: true }).axes) {
    if (!MEMO_COVERS.some((re) => re.test(key))) {
      throw new Error(`an encounter entry reads ${key}, which the pair memo does not key`);
    }
  }
}

export function sceneSpace(data: ApplicabilityData = RESOLVED_DATA): SceneSpace {
  checkMemoKey(data);
  const intervals = bearingIntervals(data);
  const geoms = geometries(intervals);
  const indexOf = new Map(geoms.map((g, i) => [g.signature.join(','), i]));
  const relabelled = geoms.map((g) =>
    PERMUTATIONS.map((p) => {
      const h = indexOf.get(relabelSignature(g.signature, p).join(','));
      if (h === undefined) throw new Error(`no geometry for a relabelling of ${g.signature}`);
      return h;
    }),
  );
  return {
    intervals,
    geometries: geoms,
    kinds: vesselKinds(),
    visibilities: [true, false].map((in_sight) => ({
      in_sight,
      pinned: !yieldingPossible(data, in_sight),
    })),
    relabelled,
  };
}

/** Vessel codes: kind index times two, plus one for a latched overtaking. */
function codeCount(space: SceneSpace): number {
  return space.kinds.length * 2;
}

/** A scene's place: its geometry and the code in each seat. */
export interface SceneKey {
  g: number;
  codes: number[];
  in_sight: boolean;
}

export function sceneOf(space: SceneSpace, key: SceneKey): Scene {
  return {
    geometry: space.geometries[key.g],
    in_sight: key.in_sight,
    vessels: key.codes.map((code) => ({
      kind: space.kinds[Math.floor(code / 2)],
      overtaking: code % 2 === 1,
    })),
  };
}

/** Every scene the walk visits, in index order: the least of each
 * relabelling class under an unpinned visibility, the first under a pinned
 * one. A geometry that is not the least of its own relabellings starts no
 * least index, so its whole block is skipped. */
export function* sceneKeys(space: SceneSpace): Generator<SceneKey & { pinned: boolean }> {
  const n = codeCount(space);
  for (const { in_sight, pinned } of space.visibilities) {
    if (pinned) {
      yield { g: 0, codes: [0, 0, 0], in_sight, pinned };
      continue;
    }
    for (let g = 0; g < space.geometries.length; g++) {
      const rel = space.relabelled[g];
      if (rel.some((h) => h < g)) continue;
      const fixing = PERMUTATIONS.filter((_, p) => p > 0 && rel[p] === g);
      for (let c0 = 0; c0 < n; c0++) {
        for (let c1 = 0; c1 < n; c1++) {
          for (let c2 = 0; c2 < n; c2++) {
            const c = [c0, c1, c2];
            const own = (c0 * n + c1) * n + c2;
            const least = fixing.every((p) => (c[p[0]] * n + c[p[1]]) * n + c[p[2]] >= own);
            if (least) yield { g, codes: c, in_sight, pinned };
          }
        }
      }
    }
  }
}

/** How many scenes `sceneKeys` yields. */
export function countScenes(space: SceneSpace): number {
  const it = sceneKeys(space);
  let n = 0;
  while (!it.next().done) n++;
  return n;
}

// ---------------------------------------------------------------------
// Reading and tallying
// ---------------------------------------------------------------------
/** A seat's yielding roles toward one other vessel. */
type PairYield = { role: string; entry: string }[];

export type PairMemo = Map<string, PairYield>;

function memoKey(space: SceneSpace, key: SceneKey, from: number, to: number): string {
  const sig = space.geometries[key.g].signature;
  const there = sig[BEARINGS.findIndex(([i, j]) => i === from && j === to)];
  const back = sig[BEARINGS.findIndex(([i, j]) => i === to && j === from)];
  return `${key.codes[from]},${key.codes[to]},${there},${back},${key.in_sight}`;
}

/** The scene's give-way edges, every seat's readings taken from the memo or,
 * on a miss, from `evaluateVessels` in that seat. */
export function sceneEdges(space: SceneSpace, key: SceneKey, memo: PairMemo): Edge[] {
  const edges: Edge[] = [];
  for (const seat of [0, 1, 2]) {
    const others = [0, 1, 2].filter((j) => j !== seat);
    const keys = others.map((j) => memoKey(space, key, seat, j));
    if (keys.some((k) => !memo.has(k))) {
      const reading = readSeat(sceneOf(space, key), seat);
      reading.pairs.forEach((e, k) => {
        memo.set(
          keys[k],
          e.roles.self
            .filter((r) => YIELDING_ROLES.has(r.role))
            .map((r) => ({ role: r.role, entry: r.by })),
        );
      });
    }
    others.forEach((to, k) => {
      for (const y of memo.get(keys[k])!) edges.push({ from: seat, to, ...y });
    });
  }
  return edges;
}

export interface Arc {
  from: number;
  to: number;
  entries: string[];
  bearing: string;
}

export interface CycleClass {
  key: string;
  scenes: number;
  witness: SceneKey;
  arcs: Arc[];
}

export interface Tally {
  scenes: number;
  verdicts: Record<Verdict, number>;
  /** Scenes walked as a pinned visibility, each standing for all of it. */
  pinned: number;
  classes: Map<string, CycleClass>;
  /** Contradictory pairs by the entries each way, the lesser side first. */
  contradictions: Map<string, number>;
}

export function emptyTally(): Tally {
  return {
    scenes: 0,
    verdicts: { consistent: 0, cyclic: 0, unresolved: 0, contradictory: 0 },
    pinned: 0,
    classes: new Map(),
    contradictions: new Map(),
  };
}

function latched(key: SceneKey): number {
  return key.codes.filter((c) => c % 2 === 1).length;
}

/** Reads, classifies and tallies one scene. A class keeps the first witness
 * with the fewest latched overtakings, so it reads plainly. */
export function tallyScene(space: SceneSpace, t: Tally, key: SceneKey, memo: PairMemo): void {
  const edges = sceneEdges(space, key, memo);
  const c = classify(edges);
  t.scenes++;
  t.verdicts[c.verdict]++;
  for (const [a, b] of c.contradictory) {
    const sides = [arcEntries(edges, a, b), arcEntries(edges, b, a)].map((e) => e.join('+'));
    const k = sides.sort().join(' <> ');
    t.contradictions.set(k, (t.contradictions.get(k) ?? 0) + 1);
  }
  if (c.verdict !== 'cyclic') return;
  const sig = space.geometries[key.g].signature;
  const found = c.cycle.map((from, k) => {
    const to = c.cycle[(k + 1) % c.cycle.length];
    const bearing = space.intervals[sig[BEARINGS.findIndex(([i, j]) => i === from && j === to)]];
    return { from, to, entries: arcEntries(edges, from, to), bearing: bearing.label };
  });
  // Start the arcs where the key starts, so a witness reads in the key's order.
  const start = leastRotation(found.map((a) => a.entries));
  const arcs = [...found.slice(start), ...found.slice(0, start)];
  const classKey = cycleKey(arcs.map((a) => a.entries));
  const prev = t.classes.get(classKey);
  if (prev === undefined) {
    t.classes.set(classKey, { key: classKey, scenes: 1, witness: key, arcs });
    return;
  }
  prev.scenes++;
  if (latched(key) < latched(prev.witness)) Object.assign(prev, { witness: key, arcs });
}

/** Walks every `every`-th scene of `sceneKeys`, and always the pinned ones;
 * `every` 1 is the whole space. */
export function walkScenes(space: SceneSpace, every = 1): Tally {
  const t = emptyTally();
  const memo: PairMemo = new Map();
  let ordinal = 0;
  for (const key of sceneKeys(space)) {
    if (key.pinned || ordinal % every === 0) {
      tallyScene(space, t, key, memo);
      if (key.pinned) t.pinned++;
    }
    ordinal++;
  }
  return t;
}
