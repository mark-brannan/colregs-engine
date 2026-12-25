// The sample the engines are compared on (research/conformance/agree.ts) has
// to be spread over both fact spaces, not taken from one corner of them.

import { describe, expect, it } from 'vitest';
import applicabilityJson from 'colregs/data/applicability.json';

import type { ApplicabilityData, Situation } from '../src/types';
import { extractAxes, sampleRecords } from '../research/conformance/enumerate';
import {
  countSituations,
  overrideClusters,
  sampleSituations,
  situationUpperBound,
} from '../research/conformance/enumerate-situation';

const data = applicabilityJson as unknown as ApplicabilityData;
const N = 500;

describe('the sample of fact records', () => {
  it('holds every value of every axis', () => {
    const { axes } = extractAxes(data);
    const records = [...sampleRecords(axes, N)];
    for (const axis of axes) {
      const seen = new Set(records.map((r) => r[axis.key]));
      for (const value of axis.values) expect(seen, axis.key).toContain(value);
    }
  });
});

describe('the sample of situations', () => {
  const clusters = overrideClusters(data);
  const small = clusters.filter((c) => situationUpperBound(c.axes) <= N);
  const large = clusters.filter((c) => situationUpperBound(c.axes) > 1e6);

  it('holds a small cluster whole', () => {
    expect(small.length).toBeGreaterThan(0);
    for (const c of small) {
      expect([...sampleSituations([c], N)]).toHaveLength(countSituations(c.data, c.axes));
    }
  });

  it('holds every value of every axis of a cluster too large to walk', () => {
    expect(large.length).toBeGreaterThan(0);
    for (const c of large) {
      const situations = [...sampleSituations([c], N)];
      // A derived axis is realised by other facts, so no record carries it.
      for (const axis of c.axes.filter((a) => a.kind !== 'derived')) {
        const seen = new Set(situations.map((s) => valueAt(s, axis.key)));
        for (const value of axis.values) expect(seen, axis.key).toContain(value);
      }
    }
  });
});

/** The value a situation holds at a flat predicate key, `self:fact:position`. */
function valueAt(situation: Situation, flat: string): unknown {
  const [subject, group, name] = flat.split(':');
  const record = situation as unknown as Record<string, Record<string, Record<string, unknown>>>;
  return record[subject]?.[group]?.[`${group}:${name}`];
}
