// The Part B pass: the three Phase 0 checks over the situation space, one
// rel:overrides cluster at a time (enumerate-situation.ts says what a
// cluster's walk covers). Conformance compares `evaluateCircumstances`
// against reference-encounter.ts; consistency and coverage read the engine's
// answer, as walk.ts does for Part A. A tally is plain JSON and merges by
// union, sum and min over ordinals, as walk.ts's does.

import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };

import { evaluateCircumstances } from '../../src/circumstances.js';
import { predicateMatches } from '../../src/evaluate.js';
import { flattenSituation } from '../../src/situation.js';
import type {
  ApplicabilityData,
  Entry,
  FactRecord,
  Situation,
  VesselRole,
} from '../../src/types.js';

import {
  enumerateSituationsIndexed,
  situationUpperBound,
  type SituationCluster,
} from './enumerate-situation.js';
import { ENCOUNTER_CATEGORIES, referenceEncounter } from './reference-encounter.js';
import type { Shard } from './enumerate.js';
import { findingKey, type FindingGroup } from './walk.js';

const data = applicabilityJson as unknown as ApplicabilityData;
const byId = new Map<string, Entry>(data.entries.map((e) => [e.id, e]));
const cite = (id: string): string => byId.get(id)?.cite ?? id;

/** Every Part B check is named under this prefix, so a run of one phase can
 * tell the other phase's committed findings from its own. */
export const ENCOUNTER_CHECK_PREFIX = 'encounter-';

/** The entries the Part B coverage check answers for. */
export const encounterEntries: Entry[] = data.entries.filter((e) =>
  ENCOUNTER_CATEGORIES.includes(e.category ?? 'category:display'),
);

/** A Part B finding: its witness is a situation, not a fact record. */
export type EncounterFinding = FindingGroup & { sampleSituation?: Situation };

export interface EncounterTally {
  /** Situations walked. */
  n: number;
  /** Clusters whose share in this tally's shards was walked whole; a sample
   * stops short of every cluster larger than it. */
  clustersComplete: string[];
  /** The shards walked; empty for a sample. A merge knows from these, as
   * Part A's does, whether it has the whole space. */
  shards: Shard[];
  wallMs: number;
  /** Situations the harness could not check: the door refused one the
   * enumerator built, or a reader threw. Any of these fails the run. */
  harnessErrors: number;
  appliedMismatches: number;
  modalityMismatches: number;
  roleMismatches: number;
  bothGiveWay: number;
  bothStandOn: number;
  unresolved: number;
  findings: Record<string, EncounterFinding>;
  everApplied: string[];
  modalityByBranchTaken: Record<string, number[]>;
}

export function emptyEncounterTally(): EncounterTally {
  return {
    n: 0,
    clustersComplete: [],
    shards: [],
    wallMs: 0,
    harnessErrors: 0,
    appliedMismatches: 0,
    modalityMismatches: 0,
    roleMismatches: 0,
    bothGiveWay: 0,
    bothStandOn: 0,
    unresolved: 0,
    findings: {},
    everApplied: [],
    modalityByBranchTaken: {},
  };
}

export function recordEncounterFinding(
  t: EncounterTally,
  check: string,
  groupKey: string,
  description: string,
  cites: string[],
  situation: Situation | undefined,
  witnessOrdinal: number,
): void {
  const key = findingKey({ check, groupKey });
  const existing = t.findings[key];
  if (existing) {
    existing.count++;
    if (witnessOrdinal < existing.witnessOrdinal) {
      existing.witnessOrdinal = witnessOrdinal;
      existing.sampleSituation = situation;
    }
    return;
  }
  t.findings[key] = {
    check,
    groupKey,
    count: 1,
    description,
    cites,
    sampleFacts: {} as FactRecord,
    ...(situation ? { sampleSituation: situation } : {}),
    witnessOrdinal,
  };
}

const roleList = (roles: readonly VesselRole[]): string[] =>
  roles.map((r) => `${r.role}@${r.by}`).sort();

function holds(roles: readonly VesselRole[], role: VesselRole['role']): string[] {
  return roles.filter((r) => r.role === role).map((r) => r.by);
}

function positionOf(fact: FactRecord | undefined): string {
  return String(fact?.['fact:position'] ?? '(absent)');
}

export interface EncounterWalkOptions {
  /** Walk only the first `sample` situations of each cluster. */
  sample?: number;
  /** Walk only shard `index` of `of` of each cluster (enumerateSituationsIndexed). */
  shard?: Shard;
}

/**
 * One pass over each cluster's projection. A situation's ordinal is its index
 * in its cluster, offset past every earlier cluster's bound, so a witness is
 * the same situation however the walk was sharded.
 */
export function walkEncounters(
  clusters: readonly SituationCluster[],
  opts: EncounterWalkOptions = {},
): EncounterTally {
  const t = emptyEncounterTally();
  const everApplied = new Set<string>();
  const branchTaken = new Map<string, Set<number>>();
  for (const e of encounterEntries) {
    if (e.modality === 'modality:conditional' && e.modality_by) branchTaken.set(e.id, new Set());
  }
  const t0 = Date.now();

  let offset = 0;
  for (const cluster of clusters) {
    let walked = 0;
    let whole = true;
    for (const { situation, ordinal } of enumerateSituationsIndexed(
      cluster.data,
      cluster.axes,
      opts.shard,
    )) {
      if (opts.sample !== undefined && walked >= opts.sample) {
        whole = false;
        break;
      }
      walked++;
      t.n++;
      checkSituation(t, situation, offset + ordinal, everApplied, branchTaken);
    }
    if (whole) t.clustersComplete.push(cluster.ids[0]);
    offset += situationUpperBound(cluster.axes);
  }
  if (!Number.isSafeInteger(offset)) throw new Error('Part B ordinals overflow a safe integer');

  t.wallMs = Date.now() - t0;
  t.shards = opts.sample === undefined ? [opts.shard ?? { index: 0, of: 1 }] : [];
  t.everApplied = [...everApplied].sort();
  t.modalityByBranchTaken = Object.fromEntries(
    [...branchTaken].map(([id, s]) => [id, [...s].sort((a, b) => a - b)]),
  );
  return t;
}

function checkSituation(
  t: EncounterTally,
  situation: Situation,
  ordinal: number,
  everApplied: Set<string>,
  branchTaken: Map<string, Set<number>>,
): void {
  let engine: ReturnType<typeof evaluateCircumstances>;
  let reference: ReturnType<typeof referenceEncounter>;
  try {
    engine = evaluateCircumstances(situation);
    reference = referenceEncounter(data, situation);
  } catch (e) {
    t.harnessErrors++;
    recordEncounterFinding(
      t,
      'encounter-harness-error',
      e instanceof Error ? e.message.split('\n')[0] : String(e),
      `the harness could not check this situation: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`,
      [],
      situation,
      ordinal,
    );
    return;
  }

  // Conformance: the applied set, then each applied entry's modality.
  const engineSet = new Set(engine.applied);
  const refSet = new Set(reference.applied);
  const missing = reference.applied.filter((id) => !engineSet.has(id)).sort();
  const extra = engine.applied.filter((id) => !refSet.has(id)).sort();
  if (missing.length > 0 || extra.length > 0) {
    t.appliedMismatches++;
    recordEncounterFinding(
      t,
      'encounter-conformance-applied',
      `missing:${missing.join(',')}|extra:${extra.join(',')}`,
      `engine and reference disagree on applied entries: engine is missing ${JSON.stringify(missing)}, has extra ${JSON.stringify(extra)}`,
      [...missing, ...extra].map(cite),
      situation,
      ordinal,
    );
  } else {
    for (const id of engine.applied) {
      const engineM = engine.modalities[id];
      const refM = reference.modalities[id];
      if (engineM === refM) continue;
      t.modalityMismatches++;
      recordEncounterFinding(
        t,
        'encounter-conformance-modality',
        `${id}:${engineM}!=${refM}`,
        `entry ${id} resolves to modality '${engineM}' in the engine but '${refM}' in the reference`,
        [cite(id)],
        situation,
        ordinal,
      );
    }
  }

  // Conformance: the pooled roles, per vessel.
  const diffs: string[] = [];
  for (const vessel of ['self', 'other'] as const) {
    const e = roleList(engine.roles[vessel]);
    const r = roleList(reference.roles[vessel]);
    const lacks = r.filter((x) => !e.includes(x));
    const adds = e.filter((x) => !r.includes(x));
    if (lacks.length > 0 || adds.length > 0) {
      diffs.push(`${vessel}:missing:${lacks.join(',')}|extra:${adds.join(',')}`);
    }
  }
  if (diffs.length > 0) {
    t.roleMismatches++;
    const ids = new Set(
      diffs.flatMap((d) => [...d.matchAll(/@([^,|;]+)/g)].map((m) => m[1])).filter(Boolean),
    );
    recordEncounterFinding(
      t,
      'encounter-conformance-roles',
      diffs.join(';'),
      `engine and reference disagree on the pooled roles: ${diffs.join('; ')}`,
      [...ids].sort().map(cite),
      situation,
      ordinal,
    );
  }

  // Coverage bookkeeping, from the engine's answer.
  for (const id of engine.applied) {
    everApplied.add(id);
    const e = byId.get(id)!;
    const taken = branchTaken.get(id);
    if (!taken || taken.size === e.modality_by!.length) continue;
    // A modality_by branch reads the flat situation the entry matched on;
    // the engine's own matcher is fine for bookkeeping.
    const flat = flattenSituation(situation) as unknown as FactRecord;
    const i = e.modality_by!.findIndex((b) => predicateMatches(b.when, flat));
    if (i >= 0) taken.add(i);
  }

  // Consistency.
  const giveWay = [
    holds(engine.roles.self, 'role:give-way'),
    holds(engine.roles.other, 'role:give-way'),
  ];
  if (giveWay[0].length > 0 && giveWay[1].length > 0) {
    t.bothGiveWay++;
    recordEncounterFinding(
      t,
      'encounter-consistency-both-give-way',
      `self:${giveWay[0].sort().join(',')}|other:${giveWay[1].sort().join(',')}`,
      `both vessels are give-way at once: self by ${giveWay[0].join(', ')}, other by ${giveWay[1].join(', ')}`,
      [...giveWay[0], ...giveWay[1]].map(cite),
      situation,
      ordinal,
    );
  }
  const standOn = [
    holds(engine.roles.self, 'role:stand-on'),
    holds(engine.roles.other, 'role:stand-on'),
  ];
  if (standOn[0].length > 0 && standOn[1].length > 0) {
    t.bothStandOn++;
    recordEncounterFinding(
      t,
      'encounter-consistency-both-stand-on',
      `self:${standOn[0].sort().join(',')}|other:${standOn[1].sort().join(',')}`,
      `both vessels are stand-on at once: self by ${standOn[0].join(', ')}, other by ${standOn[1].join(', ')}`,
      [...standOn[0], ...standOn[1]].map(cite),
      situation,
      ordinal,
    );
  }
  const inSight = situation.pair?.geo?.['geo:in_sight'] === true;
  if (
    inSight &&
    engine.risk_of_collision.asserted &&
    engine.roles.self.length === 0 &&
    engine.roles.other.length === 0
  ) {
    t.unresolved++;
    const positions = `${positionOf(situation.self.fact)},${positionOf(situation.other?.fact)}`;
    const classified = engine.situation ?? '(unclassified)';
    recordEncounterFinding(
      t,
      'encounter-consistency-unresolved',
      `${positions}|${classified}`,
      `in sight with risk of collision asserted, and no precedence entry gives either vessel a role: positions ${positions}, ${classified}`,
      [],
      situation,
      ordinal,
    );
  }
}

/** Coverage over a whole walk: every encounter entry fires somewhere, and
 * every modality_by branch on one is the first match somewhere. Only sound
 * when every cluster was walked whole. */
export function encounterCoverageFindings(t: EncounterTally): string[] {
  const fired = new Set(t.everApplied);
  const never = encounterEntries.filter((e) => !fired.has(e.id));
  for (const e of never) {
    recordEncounterFinding(
      t,
      'encounter-coverage-entry-never-fires',
      e.id,
      `entry ${e.id} never applies across the projected situation space`,
      [e.cite],
      undefined,
      -1,
    );
  }
  for (const e of encounterEntries) {
    if (e.modality !== 'modality:conditional' || !e.modality_by) continue;
    const taken = new Set(t.modalityByBranchTaken[e.id] ?? []);
    e.modality_by.forEach((branch, i) => {
      if (taken.has(i)) return;
      recordEncounterFinding(
        t,
        'encounter-coverage-modality-branch-dead',
        `${e.id}:${i}`,
        `entry ${e.id}'s modality_by[${i}] (-> ${branch.modality}) is never the first matching branch`,
        [e.cite],
        undefined,
        -1,
      );
    });
  }
  return never.map((e) => e.id);
}

/** The tally one pass over the union of the shards would have produced. */
export function mergeEncounterTallies(tallies: EncounterTally[]): EncounterTally {
  const out = emptyEncounterTally();
  const everApplied = new Set<string>();
  const branchTaken = new Map<string, Set<number>>();
  const complete = new Map<string, number>();
  for (const t of tallies) {
    out.n += t.n;
    out.shards.push(...(t.shards ?? []));
    out.wallMs = Math.max(out.wallMs, t.wallMs);
    out.harnessErrors += t.harnessErrors;
    out.appliedMismatches += t.appliedMismatches;
    out.modalityMismatches += t.modalityMismatches;
    out.roleMismatches += t.roleMismatches;
    out.bothGiveWay += t.bothGiveWay;
    out.bothStandOn += t.bothStandOn;
    out.unresolved += t.unresolved;
    for (const id of t.clustersComplete) complete.set(id, (complete.get(id) ?? 0) + 1);
    for (const f of Object.values(t.findings)) {
      const key = findingKey(f);
      const existing = out.findings[key];
      if (!existing) {
        out.findings[key] = { ...f, cites: [...f.cites] };
        continue;
      }
      existing.count += f.count;
      if (f.witnessOrdinal < existing.witnessOrdinal) {
        existing.witnessOrdinal = f.witnessOrdinal;
        existing.sampleSituation = f.sampleSituation;
      }
    }
    for (const id of t.everApplied) everApplied.add(id);
    for (const [id, branches] of Object.entries(t.modalityByBranchTaken)) {
      const s = branchTaken.get(id) ?? new Set<number>();
      for (const b of branches) s.add(b);
      branchTaken.set(id, s);
    }
  }
  // A cluster is whole only when every shard walked its share of it whole;
  // whether the shards make up the space is `shardCoverage`'s to say.
  out.clustersComplete = [...complete]
    .filter(([, n]) => n === tallies.length)
    .map(([id]) => id)
    .sort();
  out.everApplied = [...everApplied].sort();
  out.modalityByBranchTaken = Object.fromEntries(
    [...branchTaken].map(([id, s]) => [id, [...s].sort((a, b) => a - b)]),
  );
  return out;
}
