// The give-way graph of one three-vessel scene, and its verdict. An edge runs
// from a vessel to one she keeps out of the way of: a role in YIELDING_ROLES
// that her reading of that pair gives her, labelled by the entry that gave
// it. Rule 8(f)(iii) leaves a vessel not to be impeded fully bound by the
// steering rules, so shall-not-impede orders no pair and makes no edge.
//
// Each pair is ordered (an edge one way), contradictory (both ways) or
// unordered (neither). A scene with a contradictory pair is contradictory, a
// pairwise reading; else with an unordered pair, unresolved; else its three
// ordered pairs form a cycle (cyclic) or a total order (consistent).
//
// A cycle's class is the entries on its arcs, rotated to a fixed start, so
// the same cycle met from any seat or labelling is one class.
import type { SeatReading } from './scene.js';

/** The roles that order a pair: the vessel holding one keeps out of the way. */
export const YIELDING_ROLES: ReadonlySet<string> = new Set(['role:give-way', 'role:keep-clear']);

export type Verdict = 'consistent' | 'cyclic' | 'unresolved' | 'contradictory';

export const VERDICTS: readonly Verdict[] = ['consistent', 'cyclic', 'unresolved', 'contradictory'];

export interface Edge {
  from: number;
  to: number;
  role: string;
  entry: string;
}

/** Every yielding role self holds in each of her pairs, from every seat. */
export function edgesOf(readings: readonly SeatReading[]): Edge[] {
  const edges: Edge[] = [];
  for (const { seat, others, pairs } of readings) {
    pairs.forEach((e, k) => {
      for (const r of e.roles.self) {
        if (YIELDING_ROLES.has(r.role)) {
          edges.push({ from: seat, to: others[k], role: r.role, entry: r.by });
        }
      }
    });
  }
  return edges;
}

export interface Classification {
  verdict: Verdict;
  /** The scene's cycle, its vessels in order from the lowest; empty unless
   * the verdict is cyclic. */
  cycle: number[];
  /** The pairs with an edge both ways. */
  contradictory: [number, number][];
  /** The pairs with no edge either way. */
  unordered: [number, number][];
}

const PAIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, 2],
  [1, 2],
];

/** The verdict on a three-vessel give-way graph. */
export function classify(edges: readonly Edge[]): Classification {
  const has = (a: number, b: number) => edges.some((e) => e.from === a && e.to === b);
  const contradictory: [number, number][] = [];
  const unordered: [number, number][] = [];
  for (const [a, b] of PAIRS) {
    if (has(a, b) && has(b, a)) contradictory.push([a, b]);
    if (!has(a, b) && !has(b, a)) unordered.push([a, b]);
  }
  const out = { cycle: [] as number[], contradictory, unordered };
  if (contradictory.length > 0) return { verdict: 'contradictory', ...out };
  if (unordered.length > 0) return { verdict: 'unresolved', ...out };
  if (has(0, 1) && has(1, 2) && has(2, 0)) return { ...out, verdict: 'cyclic', cycle: [0, 1, 2] };
  if (has(0, 2) && has(2, 1) && has(1, 0)) return { ...out, verdict: 'cyclic', cycle: [0, 2, 1] };
  return { verdict: 'consistent', ...out };
}

/** The entries that make `from` yield to `to`, sorted. */
export function arcEntries(edges: readonly Edge[], from: number, to: number): string[] {
  return [
    ...new Set(edges.filter((e) => e.from === from && e.to === to).map((e) => e.entry)),
  ].sort();
}

/** Where a cycle's least rotation starts: the arc its class key begins at. */
export function leastRotation(arcs: readonly (readonly string[])[]): number {
  const labels = arcs.map((entries) => entries.join('+'));
  const rotations = labels.map((_, i) => [...labels.slice(i), ...labels.slice(0, i)].join(' > '));
  return rotations.indexOf([...rotations].sort()[0]);
}

/** A cycle's class key: each arc's entries, from the least rotation. */
export function cycleKey(arcs: readonly (readonly string[])[]): string {
  const start = leastRotation(arcs);
  return [...arcs.slice(start), ...arcs.slice(0, start)].map((e) => e.join('+')).join(' > ');
}
