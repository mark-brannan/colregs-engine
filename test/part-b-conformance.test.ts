// Part B of the conformance harness: that the rel:overrides clusters split
// the encounter entries cleanly, that each cluster's walk reads every frame
// its entries are read in, that sharding a walk changes nothing about what it
// finds, and that a run of one phase carries the other's register rows over.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import applicabilityJson from 'colregs/data/applicability.json';

import type { ApplicabilityData, Entry } from '../src/types';
import { validateSituation } from '../src/facts';
import {
  countSituations,
  enumerateSituationsIndexed,
  estimateSituations,
  extractSituationAxes,
  overrideClusters,
  situationUpperBound,
} from '../research/conformance/enumerate-situation';
import {
  encounterEntries,
  mergeEncounterTallies,
  walkEncounters,
} from '../research/conformance/walk-encounter';
import { committedFindings, serializeIdMap } from '../research/conformance/ids';
import { shardCoverage } from '../research/conformance/enumerate';
import { describeEncounter } from '../research/conformance/prose';

const data = applicabilityJson as unknown as ApplicabilityData;
const clusters = overrideClusters(data);
const byId = new Map<string, Entry>(data.entries.map((e) => [e.id, e]));
/** Every cluster but the one too large to walk in a test. */
const small = clusters.filter((c) => situationUpperBound(c.axes) < 1e6);

describe('the rel:overrides clusters', () => {
  it('put every encounter entry in exactly one cluster', () => {
    const ids = clusters.flatMap((c) => c.ids);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of encounterEntries) expect(ids, e.id).toContain(e.id);
  });

  it('let no override cross from one cluster to another', () => {
    const home = new Map(clusters.flatMap((c, i) => c.ids.map((id) => [id, i] as const)));
    for (const [id, i] of home) {
      for (const ref of byId.get(id)!['rel:overrides'] ?? []) {
        if (home.has(ref)) expect(home.get(ref), `${id} -> ${ref}`).toBe(i);
      }
    }
  });

  it('give a precedence cluster the axes its entries read in the swapped frame', () => {
    // 9(b) reads self's length; pooled, it reads the other vessel's too.
    const nine = clusters.find((c) => c.ids.includes('rule:9b'))!;
    const keys = nine.axes.map((a) => a.key);
    expect(keys).toContain('self:fact:length_m');
    expect(keys).toContain('other:fact:length_m');
    expect(extractSituationAxes(data).axes.map((a) => a.key)).not.toContain('other:fact:length_m');
  });

  it('partition a cluster at its own constants, not the whole table', () => {
    const nine = clusters.find((c) => c.ids.includes('rule:9b'))!;
    const length = nine.axes.find((a) => a.key === 'self:fact:length_m')!;
    const whole = extractSituationAxes(data).axes.find((a) => a.key === 'self:fact:length_m')!;
    expect(length.values.length).toBeLessThan(whole.values.length);
  });

  it('count what they walk, every point one the engine door accepts', () => {
    for (const c of small) {
      let n = 0;
      for (const { situation } of enumerateSituationsIndexed(c.data, c.axes)) {
        expect(() => validateSituation(situation)).not.toThrow();
        n++;
      }
      expect(countSituations(c.data, c.axes), c.ids[0]).toBe(n);
    }
  });

  it('estimate a count exactly where every path weighs the same, and closely elsewhere', () => {
    for (const id of ['rule:4', 'rule:11', 'rule:19a', 'rule:34e']) {
      const c = clusters.find((c) => c.ids[0] === id)!;
      expect(estimateSituations(c.data, c.axes, 100), id).toBe(countSituations(c.data, c.axes));
    }
    const c = clusters.find((c) => c.ids[0] === 'rule:13b')!;
    const n = countSituations(c.data, c.axes);
    expect(Math.abs(estimateSituations(c.data, c.axes, 20_000) - n) / n).toBeLessThan(0.15);
  });
});

describe('a sharded walk', () => {
  it('visits every point once, at the index an unsharded walk gives it', () => {
    for (const c of small) {
      const whole = [...enumerateSituationsIndexed(c.data, c.axes)].map((p) => p.ordinal);
      expect(new Set(whole).size).toBe(whole.length);
      for (const o of whole) expect(o).toBeLessThan(situationUpperBound(c.axes));
      const sharded = [0, 1, 2].flatMap((index) =>
        [...enumerateSituationsIndexed(c.data, c.axes, { index, of: 3 })].map((p) => p.ordinal),
      );
      expect([...sharded].sort((a, b) => a - b)).toEqual([...whole].sort((a, b) => a - b));
    }
  });

  it('finds what one pass finds, with the same witnesses', () => {
    const one = walkEncounters(small);
    const merged = mergeEncounterTallies(
      [0, 1, 2].map((index) => walkEncounters(small, { shard: { index, of: 3 } })),
    );
    expect(one.harnessErrors).toBe(0);
    expect(merged.n).toBe(one.n);
    expect(merged.clustersComplete).toEqual([...one.clustersComplete].sort());
    expect(merged.everApplied).toEqual(one.everApplied);
    expect(merged.findings).toEqual(one.findings);
  });

  it('composes shards of different moduli, as Part A does', () => {
    for (const c of small) {
      const ordinals = (shard?: { index: number; of: number }) =>
        [...enumerateSituationsIndexed(c.data, c.axes, shard)].map((p) => p.ordinal).sort();
      const mixed = [
        ...ordinals({ index: 0, of: 2 }),
        ...ordinals({ index: 1, of: 4 }),
        ...ordinals({ index: 3, of: 4 }),
      ].sort();
      expect(mixed, c.ids[0]).toEqual(ordinals());
    }
  });

  it('knows a merge short of the whole space from one that covers it', () => {
    const tallies = [0, 1, 2].map((index) => walkEncounters(small, { shard: { index, of: 3 } }));
    expect(shardCoverage(mergeEncounterTallies(tallies).shards).complete).toBe(true);
    expect(shardCoverage(mergeEncounterTallies(tallies.slice(0, 2)).shards).complete).toBe(false);
    expect(walkEncounters(small, { sample: 2 }).shards).toEqual([]);
  });

  it('marks a sampled cluster as not walked whole', () => {
    const t = walkEncounters(small, { sample: 2 });
    const larger = small.filter((c) => countSituations(c.data, c.axes) > 2);
    expect(larger.length).toBeGreaterThan(0);
    for (const c of larger) expect(t.clustersComplete).not.toContain(c.ids[0]);
  });
});

describe('the register across phases', () => {
  it('reads back the committed findings of one phase and not the other', () => {
    const dir = mkdtempSync(join(tmpdir(), 'findings-'));
    try {
      const situation = { self: { fact: {} }, other: { fact: {} }, pair: {} };
      writeFileSync(
        join(dir, 'ids.json'),
        serializeIdMap({
          next: 3,
          ids: {
            'coverage-entry-never-fires::rule:1': 'FIND-01',
            'encounter-consistency-unresolved::a|b': 'FIND-02',
          },
        }),
      );
      const fixture = (id: string, check: string, witness: object) =>
        writeFileSync(
          join(dir, `${id}.json`),
          JSON.stringify({ id, check, description: 'd', cites: ['1'], records: 4, ...witness }),
        );
      fixture('FIND-01', 'coverage-entry-never-fires', { facts: {}, prose: 'a vessel.' });
      fixture('FIND-02', 'encounter-consistency-unresolved', { situation, prose: 'p' });

      const b = committedFindings(dir, (c) => c.startsWith('encounter-'));
      expect(b).toHaveLength(1);
      expect(b[0]).toMatchObject({
        check: 'encounter-consistency-unresolved',
        groupKey: 'a|b',
        count: 4,
        sampleSituation: situation,
      });
      const a = committedFindings(dir, (c) => !c.startsWith('encounter-'));
      expect(a.map((f) => f.groupKey)).toEqual(['rule:1']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the encounter prose', () => {
  it('names both vessels and what lies between them', () => {
    const [first] = enumerateSituationsIndexed(clusters[0].data, clusters[0].axes);
    const c = clusters.find((c) => c.ids.includes('rule:15a:crossing'))!;
    const [{ situation }] = enumerateSituationsIndexed(c.data, c.axes);
    const prose = describeEncounter(situation);
    expect(prose).toMatch(/^Own vessel: .*\. Other vessel: .*\. Between them: .*\.$/);
    expect(prose).toContain('in sight of one another');
    expect(describeEncounter(first.situation)).toMatch(/^Own vessel: a vessel\./);
  });
});
