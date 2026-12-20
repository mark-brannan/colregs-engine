// fact:making_way is a modifier that refines fact:position=position:underway
// (colregs facts.json). The enumerator used to treat it as a free boolean
// axis, producing incoherent records like position:moored + making_way:
// true (FIND-03's witness record). These tests pin the fix: a modifier
// fact is present only where its refinement holds, elsewhere absent, and
// no record is ever emitted twice.

import { describe, expect, it } from 'vitest';
import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };
import {
  extractAxes,
  enumerateRecords,
  type Axis,
  type BooleanAxis,
} from '../research/conformance/enumerate';
import type { ApplicabilityData } from '../src/types';

const data = applicabilityJson as unknown as ApplicabilityData;

// A tiny, hand-built axis pair standing in for the real fact:position /
// fact:making_way relationship, so the enumeration logic can be checked
// exhaustively rather than by sampling the full 3.7M-record space.
const positionAxis: Axis = {
  kind: 'enum',
  key: 'fact:position' as never,
  values: ['position:underway', 'position:anchored', 'position:aground', 'position:moored'],
};
const makingWayAxis: BooleanAxis = {
  kind: 'boolean',
  key: 'fact:making_way' as never,
  values: [true, false],
  refines: { key: 'fact:position' as never, value: 'position:underway' },
};

describe('enumerateRecords: modifier refinement, small hand-built axes', () => {
  const records = [...enumerateRecords([positionAxis, makingWayAxis])];

  it('emits one record per non-underway position and two for underway (3*1 + 1*2)', () => {
    expect(records).toHaveLength(5);
  });

  it('never carries fact:making_way unless fact:position is position:underway', () => {
    for (const r of records) {
      if ('fact:making_way' in r) {
        expect(r['fact:position']).toBe('position:underway');
      }
    }
  });

  it('leaves fact:making_way absent (not false) off the refined value', () => {
    const moored = records.find((r) => r['fact:position'] === 'position:moored')!;
    expect('fact:making_way' in moored).toBe(false);
  });

  it('every record is unique', () => {
    const seen = new Set(records.map((r) => JSON.stringify(r)));
    expect(seen.size).toBe(records.length);
  });
});

describe('extractAxes: reads the modifier refinement declared in facts.json', () => {
  it("fact:making_way's axis refines fact:position=position:underway", () => {
    const { axes } = extractAxes(data);
    const axis = axes.find((a) => a.key === 'fact:making_way') as BooleanAxis | undefined;
    expect(axis?.kind).toBe('boolean');
    expect(axis?.refines).toEqual({ key: 'fact:position', value: 'position:underway' });
  });
});

describe('the real fact space: no incoherent or duplicate records', () => {
  const { axes } = extractAxes(data);

  // Coherence is a property of the modifier axes and the axes they refine.
  // Every other axis is free and only multiplies the space, so walking the
  // linked axes alone checks the same claim, and its cost does not grow with
  // the free axes colregs adds.
  const modifiers = axes.filter((a): a is BooleanAxis => a.kind === 'boolean' && !!a.refines);
  const linkedKeys = new Set(modifiers.flatMap((m) => [m.key, m.refines!.key]));
  const records = [...enumerateRecords(axes.filter((a) => linkedKeys.has(a.key)))];

  it('carries each modifier exactly where its refinement holds', () => {
    expect(modifiers.map((m) => m.key)).toContain('fact:making_way');
    for (const { key, refines } of modifiers) {
      expect(records.some((r) => key in r), `${key} is never emitted`).toBe(true);
      const incoherent = records.filter((r) => key in r !== (r[refines!.key] === refines!.value));
      expect(incoherent, key).toEqual([]);
    }
  });

  it('never emits a record twice', () => {
    expect(new Set(records.map((r) => JSON.stringify(r))).size).toBe(records.length);
  });
});
