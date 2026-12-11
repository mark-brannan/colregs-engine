// Stable FIND-nn allocation for the conformance register. The identity of a
// finding is `check::groupKey` (walk.ts findingKey); this file turns that into
// the FIND-nn a reader cites. The map lives in findings/ids.json, is written
// only by run.ts, and is never hand-edited. A key keeps its id for good: a
// finding that stops appearing keeps its entry, so its number is not reused.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { FactRecord, Situation } from '../../src/types.js';
import type { FindingGroup } from './walk.js';
import { findingKey } from './walk.js';

export interface IdMap {
  /** The next unallocated number. */
  next: number;
  /** `check::groupKey` -> `FIND-nn`. */
  ids: Record<string, string>;
}

export type Finding = FindingGroup & { id: string };

export function formatId(n: number): string {
  return `FIND-${String(n).padStart(2, '0')}`;
}

function idNumber(id: string): number {
  return Number(id.slice('FIND-'.length));
}

/**
 * Parses findings/ids.json and refuses a map that could hand two findings one
 * id: a value that is not `FIND-<n>`, a number held by two keys, or a `next`
 * at or below a number already allocated.
 */
export function parseIdMap(text: string): IdMap {
  const map = JSON.parse(text) as IdMap;
  if (!Number.isInteger(map.next) || typeof map.ids !== 'object' || map.ids === null) {
    throw new Error('findings/ids.json: want { next: <integer>, ids: { ... } }');
  }
  const seen = new Map<number, string>();
  for (const [key, id] of Object.entries(map.ids)) {
    if (!/^FIND-\d+$/.test(id))
      throw new Error(`findings/ids.json: '${key}' has id '${id}', not FIND-<n>`);
    const n = idNumber(id);
    if (seen.has(n))
      throw new Error(`findings/ids.json: ${id} is held by both '${seen.get(n)}' and '${key}'`);
    if (n >= map.next)
      throw new Error(`findings/ids.json: next is ${map.next} but ${id} is already allocated`);
    seen.set(n, key);
  }
  return map;
}

function bySortedKey(a: FindingGroup, b: FindingGroup): number {
  return a.check !== b.check
    ? a.check.localeCompare(b.check)
    : a.groupKey.localeCompare(b.groupKey);
}

/**
 * Assigns ids to this run's findings against `prev` (null when no map exists
 * yet: numbering then follows sorted order from 1). New keys take `next` in
 * sorted order. Returns the findings sorted by id and the updated map.
 */
export function allocateIds(
  groups: FindingGroup[],
  prev: IdMap | null,
): { findings: Finding[]; map: IdMap } {
  const ids = { ...(prev?.ids ?? {}) };
  let next = prev?.next ?? 1;
  for (const g of [...groups].sort(bySortedKey)) {
    const key = findingKey(g);
    if (ids[key] === undefined) ids[key] = formatId(next++);
  }
  const findings = groups
    .map((g) => ({ ...g, id: ids[findingKey(g)]! }))
    .sort((a, b) => idNumber(a.id) - idNumber(b.id));
  return { findings, map: { next, ids } };
}

/**
 * The committed findings whose check `keep` selects, read back from their
 * `FIND-nn.json` fixtures and the id map: what a run of one phase carries
 * over from the other, which it did not walk. A fixture whose id the map does
 * not hold is refused, since its groupKey cannot be known.
 */
export function committedFindings(
  dir: string,
  keep: (check: string) => boolean,
): (FindingGroup & { sampleSituation?: Situation })[] {
  const idsPath = join(dir, 'ids.json');
  if (!existsSync(idsPath)) return [];
  const keyOf = new Map(
    Object.entries(parseIdMap(readFileSync(idsPath, 'utf8')).ids).map(([key, id]) => [id, key]),
  );
  const out: (FindingGroup & { sampleSituation?: Situation })[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!/^FIND-\d+\.json$/.test(name)) continue;
    const f = JSON.parse(readFileSync(join(dir, name), 'utf8')) as {
      id: string;
      check: string;
      description: string;
      cites: string[];
      records: number;
      facts?: FactRecord;
      situation?: Situation;
    };
    if (!keep(f.check)) continue;
    const key = keyOf.get(f.id);
    if (key === undefined || !key.startsWith(`${f.check}::`)) {
      throw new Error(`findings/${name}: ids.json holds no ${f.check} key for ${f.id}`);
    }
    out.push({
      check: f.check,
      groupKey: key.slice(f.check.length + 2),
      count: f.records,
      description: f.description,
      cites: f.cites,
      sampleFacts: f.facts ?? ({} as FactRecord),
      ...(f.situation ? { sampleSituation: f.situation } : {}),
      witnessOrdinal: -1,
    });
  }
  return out;
}

/** The map as committed: keys in id order, so a diff reads as allocations. */
export function serializeIdMap(map: IdMap): string {
  const ids = Object.fromEntries(
    Object.entries(map.ids).sort(([, a], [, b]) => idNumber(a) - idNumber(b)),
  );
  return JSON.stringify({ next: map.next, ids }, null, 2) + '\n';
}
