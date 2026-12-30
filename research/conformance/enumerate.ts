// Threshold extractor + partitioned enumerator (ladder step 1, issue #6).
//
// Walks every entry's `when` clause (plus modality_by[].when and any `when`
// nested under rel:conditional_includes), collects the fact axes those
// predicates read, and builds a representative fact record for every point
// in the cartesian product of those axes' representative values. Facts no
// predicate reads are left absent — the evaluator never looks at them, so
// they can't affect conformance.
//
// Which axes exist, and what values each takes, comes from FACT_SPEC in
// src/generated/fact-record.ts: generated from the pinned colregs
// facts.json, and the same table validateFacts() enforces at the engine's
// door. Reading it here rather than facts.json directly means the harness
// enumerates exactly the vocabulary the engine accepts, and a record it
// yields is one evaluate() will not reject.
//
// This is deliberately a second reading of the data from src/evaluate.ts:
// it only needs to know which axes exist and what shape their constraints
// take, not how predicates are matched (that's reference.ts's job).

import { FACT_SPEC, type FactKey, type FactRecord } from '../../src/generated/fact-record.js';
import type { ApplicabilityData, Entry, FactValue, Predicate } from '../../src/types.js';

export type AxisKind = 'enum' | 'boolean' | 'numeric';

export interface EnumAxis {
  kind: 'enum';
  key: FactKey;
  values: readonly string[];
}

export interface BooleanAxis {
  kind: 'boolean';
  key: FactKey;
  values: readonly [true, false];
  /** Set when facts.json declares this a modifier that `refines` another
   * axis (e.g. `fact:making_way` refines `fact:position=position:underway`).
   * The record only carries this key when the refined axis holds that
   * value; elsewhere the fact is absent, not `false` — see
   * `enumerateRecords`. */
  refines?: { key: FactKey; value: string };
}

export interface NumericAxis {
  kind: 'numeric';
  key: FactKey;
  /** The comparison constants read by some predicate over this axis. */
  constants: number[];
  /** 2k+1 representatives: each constant, plus one point in each open interval. */
  values: number[];
}

export type Axis = EnumAxis | BooleanAxis | NumericAxis;

/** The generated spec, widened for lookup by a key read from the data. */
type FactSpec =
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'number' }
  | { kind: 'boolean'; refines?: { key: string; value: string } }
  | { kind: 'string' };

const SPEC: Record<string, FactSpec | undefined> = FACT_SPEC;

/** Every `when` clause an entry can gate on. */
function collectWhens(e: Entry): Predicate[] {
  const whens: Predicate[] = [e.when];
  for (const branch of e.modality_by ?? []) whens.push(branch.when);
  for (const ci of e['rel:conditional_includes'] ?? []) {
    if (ci.when) whens.push(ci.when);
  }
  return whens;
}

/**
 * Recursively walk one constraint value, calling `visitNumeric` for every
 * {gte,gt,lte,lt} object found — including inside `not` and `any_of`
 * wrappers, both live in colregs' schema since 0.2.0 and exercised by real
 * entries in data/applicability.json.
 */
function walkConstraint(c: unknown, visitNumeric: (n: Record<string, number>) => void): void {
  if (c === null || typeof c !== 'object') return; // scalar equality
  if (Array.isArray(c)) return; // membership list of scalars
  const obj = c as Record<string, unknown>;
  if ('gte' in obj || 'gt' in obj || 'lte' in obj || 'lt' in obj) {
    visitNumeric(obj as Record<string, number>);
    return;
  }
  if ('not' in obj) {
    walkConstraint(obj.not, visitNumeric);
    return;
  }
  if ('any_of' in obj && Array.isArray(obj.any_of)) {
    for (const sub of obj.any_of) walkConstraint(sub, visitNumeric);
  }
}

/** Walk a `when`, including its own `any_of` sub-predicates, calling
 * `visit(key, constraint)` for every fact:-keyed constraint found. */
function walkWhen(when: Predicate, visit: (key: string, constraint: unknown) => void): void {
  for (const [key, constraint] of Object.entries(when)) {
    if (key === 'any_of') {
      if (Array.isArray(constraint)) {
        for (const sub of constraint) walkWhen(sub as unknown as Predicate, visit);
      }
      continue;
    }
    visit(key, constraint);
  }
}

/** 2k+1 representatives for k comparison constants: each constant, one
 * point in each open interval between them, and one on each side. Shared
 * with the situation enumerator so both partitions are the one
 * `research/rocq/Partition.v` reasons about. */
export function numericRepresentatives(constants: number[]): number[] {
  const sorted = [...new Set(constants)].sort((a, b) => a - b);
  const reps: number[] = [];
  // below the first constant
  reps.push(sorted[0] - 1);
  for (let i = 0; i < sorted.length; i++) {
    reps.push(sorted[i]);
    if (i + 1 < sorted.length) {
      reps.push((sorted[i] + sorted[i + 1]) / 2);
    }
  }
  // above the last constant
  reps.push(sorted[sorted.length - 1] + 1);
  return reps;
}

export interface ExtractResult {
  axes: Axis[];
  /** Enum values referenced by predicates but not declared in FACT_SPEC — should be empty. */
  undeclaredEnumValues: { axis: string; value: string }[];
}

export function extractAxes(data: ApplicabilityData): ExtractResult {
  const referencedKeys = new Set<string>();
  const enumValuesReferenced = new Map<string, Set<string>>();
  const numericConstants = new Map<string, Set<number>>();

  for (const e of data.entries) {
    for (const when of collectWhens(e)) {
      walkWhen(when, (key, constraint) => {
        if (!key.startsWith('fact:')) return;
        referencedKeys.add(key);
        walkConstraint(constraint, (n) => {
          const set = numericConstants.get(key) ?? new Set<number>();
          for (const v of Object.values(n)) set.add(v);
          numericConstants.set(key, set);
        });
        // record scalar/list enum values for the cross-check
        const collectStrings = (c: unknown) => {
          if (typeof c === 'string') {
            const set = enumValuesReferenced.get(key) ?? new Set<string>();
            set.add(c);
            enumValuesReferenced.set(key, set);
          } else if (Array.isArray(c)) {
            for (const v of c) collectStrings(v);
          } else if (c !== null && typeof c === 'object') {
            const obj = c as Record<string, unknown>;
            if ('not' in obj) collectStrings(obj.not);
            if ('any_of' in obj && Array.isArray(obj.any_of)) {
              for (const v of obj.any_of) collectStrings(v);
            }
          }
        };
        collectStrings(constraint);
      });
    }
  }

  const axes: Axis[] = [];
  const undeclaredEnumValues: { axis: string; value: string }[] = [];

  for (const key of [...referencedKeys].sort()) {
    const spec = SPEC[key];
    if (spec === undefined) {
      throw new Error(
        `fact axis ${key} is referenced by a predicate but not declared in colregs facts.json (FACT_SPEC)`,
      );
    }
    // The lookup above is what establishes this; FACT_SPEC's keys are FactKey.
    const factKey = key as FactKey;
    switch (spec.kind) {
      case 'enum': {
        const referenced = enumValuesReferenced.get(key) ?? new Set();
        for (const v of referenced) {
          if (!spec.values.includes(v)) undeclaredEnumValues.push({ axis: key, value: v });
        }
        axes.push({ kind: 'enum', key: factKey, values: spec.values });
        break;
      }
      case 'boolean': {
        const refines = spec.refines
          ? { key: spec.refines.key as FactKey, value: spec.refines.value }
          : undefined;
        // The comparison at expandModifiers() is string equality against
        // the refining axis's raw value, so a refinement target has to be
        // an enum axis: a boolean or numeric target's FactValue would never
        // equal the string, silently dropping the modifier everywhere.
        if (refines) {
          const targetSpec = SPEC[refines.key];
          if (targetSpec === undefined || targetSpec.kind !== 'enum') {
            throw new Error(
              `fact axis ${factKey} refines ${refines.key}, but that axis is not an enum ` +
                `axis (declared kind: ${targetSpec?.kind ?? 'undeclared'}); only enum ` +
                `refinement targets are supported`,
            );
          }
        }
        axes.push({ kind: 'boolean', key: factKey, values: [true, false], refines });
        break;
      }
      case 'number': {
        const constants = [...(numericConstants.get(key) ?? new Set<number>())];
        axes.push({
          kind: 'numeric',
          key: factKey,
          constants: constants.sort((a, b) => a - b),
          values: numericRepresentatives(constants),
        });
        break;
      }
      case 'string':
        throw new Error(
          `fact axis ${key} is a free-text fact; it has no finite set of representatives to enumerate`,
        );
    }
  }

  return { axes, undeclaredEnumValues };
}

/**
 * An upper bound on the enumeration, not the exact count: a refining
 * modifier axis (`BooleanAxis.refines`) contributes its full 2 values here,
 * but `enumerateRecords` below only emits both when the refined axis holds
 * the refining value — one record, not two, everywhere else. The true count
 * is `n` in run.ts's pass, which counts what was actually yielded.
 */
export function totalRecords(axes: Axis[]): number {
  return axes.reduce((acc, a) => acc * a.values.length, 1);
}

/** A boolean axis whose refinement is declared: narrows `refines` from
 * optional to present, so callers don't re-check it. */
type ModifierAxis = BooleanAxis & { refines: NonNullable<BooleanAxis['refines']> };

function isModifierAxis(a: Axis): a is ModifierAxis {
  return a.kind === 'boolean' && a.refines !== undefined;
}

/** `axes`, split into the cartesian-product axes and the modifier axes that
 * ride along with them (present only where their refinement holds). A
 * modifier axis is never itself a base axis: iterating it unconditionally
 * is exactly the bug this split avoids. */
function splitAxes(axes: Axis[]): { baseAxes: Axis[]; modifierAxes: ModifierAxis[] } {
  const modifierAxes = axes.filter(isModifierAxis);
  const modifierKeys = new Set<FactKey>(modifierAxes.map((a) => a.key));
  const baseAxes = axes.filter((a) => !modifierKeys.has(a.key));
  return { baseAxes, modifierAxes };
}

/** Expands one base record over the modifier axes: a record gets a
 * modifier's key at all only where the refined axis already holds that
 * modifier's refining value, and then one record per modifier value there
 * (not one per modifier value everywhere, which would duplicate every
 * record the refinement doesn't apply to). */
function* expandModifiers(
  base: Partial<Record<FactKey, FactValue>>,
  modifierAxes: ModifierAxis[],
  i: number,
): Generator<FactRecord> {
  if (i === modifierAxes.length) {
    yield { ...base } as FactRecord;
    return;
  }
  const axis = modifierAxes[i];
  if (base[axis.refines.key] === axis.refines.value) {
    for (const v of axis.values) {
      yield* expandModifiers({ ...base, [axis.key]: v }, modifierAxes, i + 1);
    }
  } else {
    yield* expandModifiers(base, modifierAxes, i + 1);
  }
}

/** One slice of the walk: base indices congruent to `index` modulo `of`.
 * `{ index: 0, of: 1 }` is the whole space. Slicing by residue keeps every
 * shard the same size to within one record and puts every expansion of a
 * base record in the same shard. */
export interface Shard {
  index: number;
  of: number;
}

export const WHOLE_SPACE: Shard = { index: 0, of: 1 };

/** Part `k` of `parts` within `shard`: index i+N*k of N*parts. Composes, so
 * a CI shard split over its cores is still a slice of the one space, and
 * part k of 1024 within the whole space is the same slice wherever it's cut. */
export function subShard(shard: Shard, k: number, parts: number): Shard {
  return { index: shard.index + shard.of * k, of: shard.of * parts };
}

/** Whether `shards` partition the space, every base index in exactly one;
 * checked over residues modulo the lcm of their moduli. */
export function shardCoverage(shards: Shard[]): { complete: boolean; detail: string } {
  if (shards.length === 0) return { complete: false, detail: 'no shards recorded' };
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const of = shards.reduce((l, s) => (l / gcd(l, s.of)) * s.of, 1);
  if (of > 1 << 20)
    return { complete: false, detail: `shard moduli too fine to check (lcm ${of})` };
  const hits = new Uint32Array(of);
  for (const s of shards) for (let r = s.index; r < of; r += s.of) hits[r]++;
  const missing = hits.filter((h) => h === 0).length;
  const repeated = hits.filter((h) => h > 1).length;
  return {
    complete: missing === 0 && repeated === 0,
    detail:
      `${of - missing}/${of} of the space` +
      (repeated > 0 ? `, ${repeated}/${of} walked more than once` : ''),
  };
}

export interface IndexedRecord {
  facts: FactRecord;
  /** Position of this record in the unsharded stream: base index times
   * the widest modifier expansion, plus the expansion's own position. Two
   * shards never share one, and a lower ordinal is always earlier in the
   * whole-space walk -- what lets a merge of shard tallies pick the same
   * witness record a single pass would have. */
  ordinal: number;
}

/**
 * Streams one record per point in the cartesian product of the base axes,
 * in mixed-radix order, each expanded over the modifier axes it refines
 * (see `expandModifiers`), restricted to one `shard`. Facts for axes not
 * in the list, and a modifier fact wherever its refinement doesn't hold,
 * are simply absent -- never `false`. O(1) memory beyond the current
 * record and one stack frame per modifier axis.
 */
export function* enumerateIndexed(
  axes: Axis[],
  shard: Shard = WHOLE_SPACE,
): Generator<IndexedRecord> {
  if (
    !Number.isInteger(shard.of) ||
    shard.of < 1 ||
    !Number.isInteger(shard.index) ||
    shard.index < 0 ||
    shard.index >= shard.of
  ) {
    throw new Error(`shard index must satisfy 0 <= index < of; got ${shard.index}/${shard.of}`);
  }
  const { baseAxes, modifierAxes } = splitAxes(axes);
  const sizes = baseAxes.map((a) => a.values.length);
  const total = sizes.reduce((acc, s) => acc * s, 1);
  const stride = 2 ** modifierAxes.length;
  for (let idx = shard.index; idx < total; idx += shard.of) {
    let rem = idx;
    // Built homogeneously, then narrowed. FactRecord is a mapped type whose
    // value type depends on the key, so a key chosen at runtime can't index
    // it for assignment; every value here comes from FACT_SPEC, which is
    // what makes the narrowing honest (and evaluate() re-checks it anyway).
    const base: Partial<Record<FactKey, FactValue>> = {};
    for (let i = 0; i < baseAxes.length; i++) {
      const size = sizes[i];
      const digit = rem % size;
      rem = Math.floor(rem / size);
      base[baseAxes[i].key] = baseAxes[i].values[digit] as FactValue;
    }
    let k = 0;
    for (const facts of expandModifiers(base, modifierAxes, 0)) {
      yield { facts, ordinal: idx * stride + k };
      k++;
    }
  }
}

/** `enumerateIndexed` without the ordinals. */
export function* enumerateRecords(axes: Axis[], shard: Shard = WHOLE_SPACE): Generator<FactRecord> {
  for (const { facts } of enumerateIndexed(axes, shard)) yield facts;
}

function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

/**
 * Up to `n` base records at even steps over the whole space, each with its
 * modifier expansions. The step is a prime larger than every axis, so it
 * shares no factor with one, and each axis runs through all of its values.
 */
export function* sampleRecords(axes: Axis[], n: number): Generator<FactRecord> {
  const sizes = splitAxes(axes).baseAxes.map((a) => a.values.length);
  const total = sizes.reduce((acc, s) => acc * s, 1);
  let step = Math.max(Math.ceil(total / n), ...sizes.map((s) => s + 1));
  while (!isPrime(step)) step++;
  yield* enumerateRecords(axes, { index: 0, of: step });
}

export function formatAxisTable(axes: Axis[]): string {
  const lines = ['axis                          kind      representatives'];
  for (const a of axes) {
    lines.push(`${a.key.padEnd(30)}${a.kind.padEnd(10)}${a.values.length}`);
  }
  return lines.join('\n');
}
