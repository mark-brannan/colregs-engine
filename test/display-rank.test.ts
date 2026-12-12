// #140: display order is a sort key, so it is a total order whatever the
// data. Two nets: a property test over every display rank colregs' current
// data can produce, and a synthetic three-way chain the old pairwise rule
// sorted by enumeration order.

import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import {
  compareKeys,
  concessionOf,
  evaluateSignals,
  gateKeysOf,
  rankKey,
  type Concession,
  type DisplayRank,
} from '../src/evaluate';
import type { ApplicabilityData, Entry } from '../src/types';

const applicability = applicabilityJson as unknown as ApplicabilityData;

// Every rank a display can carry: any number of `may` one_of carriers kept,
// and any set of concessions no two of which share a base (two that do are
// alternatives, never one display). A superset of what any one evaluation
// yields, so it grows with the data.
function everyRank(data: ApplicabilityData): DisplayRank[] {
  const ids = new Set(data.entries.map((e) => e.id));
  const found: { c: Concession; bases: string[] }[] = [];
  for (const e of data.entries) {
    const c = concessionOf(e.id, e, e.modality, (r) => ids.has(r));
    if (c) found.push({ c, bases: e['rel:in_lieu_of'] ?? [] });
  }
  const mayCarriers = data.entries.filter(
    (e) =>
      e.modality === 'modality:may' &&
      (e['rel:conditional_includes'] ?? []).some((ci) => 'one_of' in ci),
  ).length;
  const sets: (typeof found)[] = [[]];
  for (const f of found) {
    for (const s of [...sets]) {
      if (s.some((g) => g.bases.some((b) => f.bases.includes(b)))) continue;
      sets.push([...s, f]);
    }
  }
  const ranks: DisplayRank[] = [];
  for (let kept = 0; kept <= mayCarriers; kept++) {
    for (const s of sets) ranks.push({ kept, concessions: s.map((f) => f.c) });
  }
  return ranks;
}

describe('display order: a total order over every rank the data yields (#140)', () => {
  const ranks = everyRank(applicability);
  const keys = gateKeysOf(ranks);
  const sortKeys = ranks.map((r) => rankKey(r, keys));
  const cmp = (i: number, j: number) => Math.sign(compareKeys(sortKeys[i], sortKeys[j]));

  it('the data yields concessions and a kept carrier to rank', () => {
    expect(ranks.some((r) => r.concessions.length > 1)).toBe(true);
    expect(ranks.some((r) => r.kept > 0)).toBe(true);
  });

  it('is antisymmetric', () => {
    for (let i = 0; i < ranks.length; i++) {
      for (let j = 0; j < ranks.length; j++) {
        if (cmp(i, j) !== -cmp(j, i)) expect.fail(`ranks ${i}, ${j}`);
      }
    }
  });

  it('is transitive, ties included', () => {
    const n = ranks.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (cmp(i, j) > 0) continue;
        for (let k = 0; k < n; k++) {
          if (cmp(j, k) > 0) continue;
          const want = cmp(i, j) < 0 || cmp(j, k) < 0 ? -1 : 0;
          if (cmp(i, k) !== want) expect.fail(`ranks ${i}, ${j}, ${k}`);
        }
      }
    }
  });
});

describe('display order: a synthetic three-way chain (#140)', () => {
  // Bases P and Q; cA (below 20) and cC (below 12) concede P, cB (below 50)
  // concedes Q. The old rule tied cB with both cA and cC on no shared base
  // while ranking cC over cA, so the order hung on entry order: listing cA,
  // cB, cC put the looser cA first.
  const base = (id: string): Entry => ({
    id,
    jurisdiction: 'intl',
    cite: id,
    when: {},
    lights: [],
    modality: 'modality:shall',
  });
  const concession = (id: string, of: string, lt: number): Entry => ({
    id,
    jurisdiction: 'intl',
    cite: id,
    when: { 'fact:length_m': { lt } },
    lights: [],
    modality: 'modality:may',
    'rel:in_lieu_of': [of],
  });
  const chain = [concession('cA', 'P', 20), concession('cB', 'Q', 50), concession('cC', 'P', 12)];
  const permutations = <T>(xs: T[]): T[][] =>
    xs.length <= 1
      ? [xs]
      : xs.flatMap((x, i) =>
          permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]),
        );

  for (const order of permutations(chain)) {
    it(`entries ${order.map((e) => e.id).join(', ')}: one order, most specific first`, () => {
      const data: ApplicabilityData = {
        known_omissions: [],
        entries: [base('P'), base('Q'), ...order],
      };
      const displays = evaluateSignals({ 'fact:length_m': 5 }, { data }).displays;
      expect(displays.map((d) => d.entries)).toEqual([
        ['cB', 'cC'],
        ['cA', 'cB'],
        ['Q', 'cC'],
        ['Q', 'cA'],
        ['P', 'cB'],
        ['P', 'Q'],
      ]);
    });
  }
});
