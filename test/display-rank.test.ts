// #140: display order is a sort key, so it is a total order whatever the
// data. Nets: a property test over every display rank colregs' current
// data can produce, the direction of specificity between concessions on one
// base, a synthetic three-way chain the old pairwise rule sorted by
// enumeration order, and cross-base pairs, which engine-notes item 8 leaves
// in enumeration order.

import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import {
  compareKeys,
  concessionOf,
  evaluateSignals,
  rankColumnsOf,
  rankKey,
  type Concession,
  type DisplayRank,
} from '../src/evaluate';
import type { ApplicabilityData, Entry } from '../src/types';

const applicability = applicabilityJson as unknown as ApplicabilityData;

// Every rank a display can carry with every base in play: any number of
// `may` one_of carriers kept, and any set of concessions no two of which
// share a base (two that do are alternatives, never one display). Grows
// with the data.
function everyRank(data: ApplicabilityData): DisplayRank[] {
  const ids = new Set(data.entries.map((e) => e.id));
  const found: Concession[] = [];
  for (const e of data.entries) {
    const c = concessionOf(e.id, e, e.modality, (r) => ids.has(r));
    if (c) found.push(c);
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
    for (const s of sets) ranks.push({ kept, concessions: s });
  }
  return ranks;
}

describe('display order: a total order over every rank the data yields (#140)', () => {
  const ranks = everyRank(applicability);
  const cols = rankColumnsOf(ranks);
  const sortKeys = ranks.map((r) => rankKey(r, cols));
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

  // Cubic in the ranks, which double with each base-disjoint concession
  // the data adds: 64 ranks today.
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

describe('display order: of two concessions on one base, the tighter bound ranks first (#140)', () => {
  const rank = (gates: Concession['gates']): DisplayRank => ({
    kept: 0,
    concessions: [{ id: 'c', bases: ['B'], gates }],
  });
  const L = 'fact:length_m';
  // Each row: a tighter gate, then a looser one, on the same fact.
  const tighter: [string, Concession['gates'], Concession['gates']][] = [
    ['lower upper bound', { [L]: { lt: 12 } }, { [L]: { lt: 20 } }],
    ['strict upper bound at equal value', { [L]: { lt: 12 } }, { [L]: { lte: 12 } }],
    ['higher lower bound', { [L]: { gte: 50 } }, { [L]: { gte: 20 } }],
    ['strict lower bound at equal value', { [L]: { gt: 50 } }, { [L]: { gte: 50 } }],
    ['the tighter of lt and lte on one gate', { [L]: { lt: 12, lte: 12 } }, { [L]: { lte: 12 } }],
    ['lte below lt on one gate', { [L]: { lt: 12, lte: 10 } }, { [L]: { lt: 11 } }],
    ['the tighter of gt and gte on one gate', { [L]: { gt: 50, gte: 50 } }, { [L]: { gte: 50 } }],
    ['gte above gt on one gate', { [L]: { gt: 50, gte: 52 } }, { [L]: { gt: 51 } }],
    ['a bound over none', { [L]: { lt: 12 } }, { [L]: { gte: 0 } }],
  ];
  for (const [what, a, b] of tighter) {
    it(what, () => {
      // Listed looser first, so enumeration order alone would fail.
      const ranks = [rank(b), rank(a)];
      const cols = rankColumnsOf(ranks);
      expect(compareKeys(rankKey(ranks[1], cols), rankKey(ranks[0], cols))).toBeLessThan(0);
    });
  }

  it('over the data: of two sharing a base, more gates, or gates no looser on any fact and tighter on one, rank first', () => {
    // On one fact, -1 when a's bounds are at least as tight as b's and
    // tighter in one; 1 the reverse; 0 equal; NaN when neither contains
    // the other.
    const upper = (g: Concession['gates'][string] | undefined): [number, number] =>
      g?.lt !== undefined && (g.lte === undefined || g.lt <= g.lte)
        ? [g.lt, 0]
        : [g?.lte ?? Infinity, 1];
    const lower = (g: Concession['gates'][string] | undefined): [number, number] =>
      g?.gt !== undefined && (g.gte === undefined || g.gt >= g.gte)
        ? [-g.gt, 0]
        : [-(g?.gte ?? -Infinity), 1];
    const side = (x: [number, number], y: [number, number]) =>
      x[0] !== y[0] ? Math.sign(x[0] - y[0]) : Math.sign(x[1] - y[1]);
    const dominance = (a: Concession, b: Concession): number => {
      let sign = 0;
      const facts = new Set([...Object.keys(a.gates), ...Object.keys(b.gates)]);
      for (const f of facts) {
        for (const s of [
          side(upper(a.gates[f]), upper(b.gates[f])),
          side(lower(a.gates[f]), lower(b.gates[f])),
        ]) {
          if (s === 0) continue;
          if (sign !== 0 && s !== sign) return NaN;
          sign = s;
        }
      }
      return sign;
    };
    const ids = new Set(applicability.entries.map((e) => e.id));
    const found = applicability.entries
      .map((e) => concessionOf(e.id, e, e.modality, (r) => ids.has(r)))
      .filter((c): c is Concession => c !== undefined);
    const ranks = found.map((c) => ({ kept: 0, concessions: [c] }));
    const cols = rankColumnsOf(ranks);
    let compared = 0;
    for (const a of found) {
      for (const b of found) {
        if (!a.bases.some((base) => b.bases.includes(base))) continue;
        const more = Object.keys(a.gates).length - Object.keys(b.gates).length;
        if (more < 0 || (more === 0 && dominance(a, b) !== -1)) continue;
        compared++;
        const ka = rankKey({ kept: 0, concessions: [a] }, cols);
        const kb = rankKey({ kept: 0, concessions: [b] }, cols);
        if (compareKeys(ka, kb) >= 0)
          expect.fail(`${a.id} is more specific than ${b.id} but does not rank first`);
      }
    }
    expect(compared).toBeGreaterThan(0);
  });
});

describe('display order: a synthetic three-way chain (#140)', () => {
  // Bases P and Q; cA (below 20) and cC (below 12) concede P, cB (below 50)
  // concedes Q. The old rule tied cB with both cA and cC on no shared base
  // while ranking cC over cA, so the order hung on entry order: listing cA,
  // cB, cC put the looser cA first. cB still ranks against neither (item 8),
  // so where it lands follows enumeration; cC before cA holds in every order.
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
    it(`entries ${order.map((e) => e.id).join(', ')}: cC before cA, base rules last`, () => {
      const data: ApplicabilityData = {
        known_omissions: [],
        entries: [base('P'), base('Q'), ...order],
      };
      const displays = evaluateSignals({ 'fact:length_m': 5 }, { data }).displays;
      const at = (...entries: string[]) =>
        displays.findIndex((d) => JSON.stringify(d.entries) === JSON.stringify(entries));
      expect(displays.slice(0, 2).map((d) => d.entries)).toEqual([
        ['cB', 'cC'],
        ['cA', 'cB'],
      ]);
      expect(at('Q', 'cC')).toBeLessThan(at('Q', 'cA'));
      expect(at('P', 'cB')).toBeGreaterThan(1);
      expect(displays.at(-1)!.entries).toEqual(['P', 'Q']);
    });
  }
});

describe('display order: concessions on different bases keep enumeration order (item 8)', () => {
  const rank = (id: string, base: string, lt: number): DisplayRank => ({
    kept: 0,
    concessions: [{ id, bases: [base], gates: { 'fact:length_m': { lt } } }],
  });

  it('the first enumerated ranks first, tighter or not', () => {
    for (const [first, second] of [
      [rank('cA', 'P', 12), rank('cB', 'Q', 50)],
      [rank('cA', 'P', 50), rank('cB', 'Q', 12)],
      [rank('cB', 'Q', 12), rank('cA', 'P', 50)],
      [rank('cB', 'Q', 50), rank('cA', 'P', 12)],
    ]) {
      const cols = rankColumnsOf([first, second]);
      expect(compareKeys(rankKey(first, cols), rankKey(second, cols))).toBeLessThan(0);
    }
  });

  it('a two-concession display listed first does not reorder later single-concession displays', () => {
    const two: DisplayRank = {
      kept: 0,
      concessions: [
        { id: 'cA', bases: ['P'], gates: { 'fact:length_m': { lt: 20 } } },
        { id: 'cB', bases: ['Q'], gates: { 'fact:length_m': { lt: 20 } } },
      ],
    };
    const onlyB = rank('cB', 'Q', 20);
    const onlyA = rank('cA', 'P', 20);
    const cols = rankColumnsOf([two, onlyB, onlyA]);
    expect(compareKeys(rankKey(onlyB, cols), rankKey(onlyA, cols))).toBeLessThan(0);
  });

  it('two concessions on one base gating different facts tie, listed in either order', () => {
    const a: DisplayRank = {
      kept: 0,
      concessions: [{ id: 'cA', bases: ['P'], gates: { 'fact:length_m': { lt: 20 } } }],
    };
    const b: DisplayRank = {
      kept: 0,
      concessions: [{ id: 'cB', bases: ['P'], gates: { 'fact:speed': { lt: 10 } } }],
    };
    // cZ, on another base and gating cB's fact, enumerated first: it must
    // not number cB's fact set ahead of cA's.
    const z: DisplayRank = {
      kept: 0,
      concessions: [{ id: 'cZ', bases: ['R'], gates: { 'fact:speed': { lt: 10 } } }],
    };
    for (const [first, second] of [
      [a, b],
      [b, a],
    ]) {
      for (const ranks of [
        [first, second],
        [z, first, second],
      ]) {
        const cols = rankColumnsOf(ranks);
        expect(compareKeys(rankKey(first, cols), rankKey(second, cols))).toBeLessThan(0);
      }
    }
  });

  it('a base joined to another by one concession ranks by specificity', () => {
    // cX concedes P and Q, so cA (on P) and cB (on Q) share its group.
    const join: DisplayRank = {
      kept: 0,
      concessions: [{ id: 'cX', bases: ['P', 'Q'], gates: { 'fact:length_m': { lt: 30 } } }],
    };
    const loose = rank('cA', 'P', 50);
    const tight = rank('cB', 'Q', 12);
    const cols = rankColumnsOf([loose, tight, join]);
    expect(cols.groups.get('P')).toBe(cols.groups.get('Q'));
    expect(compareKeys(rankKey(tight, cols), rankKey(loose, cols))).toBeLessThan(0);
  });

  it('through evaluateSignals: swapping the bounds leaves the order alone', () => {
    const entry = (id: string, of: string | undefined, lt?: number): Entry => ({
      id,
      jurisdiction: 'intl',
      cite: id,
      when: lt === undefined ? {} : { 'fact:length_m': { lt } },
      lights: [],
      modality: of === undefined ? 'modality:shall' : 'modality:may',
      ...(of === undefined ? {} : { 'rel:in_lieu_of': [of] }),
    });
    const orderWith = (a: number, b: number) =>
      evaluateSignals(
        { 'fact:length_m': 5 },
        {
          data: {
            known_omissions: [],
            entries: [
              entry('P', undefined),
              entry('Q', undefined),
              entry('cA', 'P', a),
              entry('cB', 'Q', b),
            ],
          },
        },
      ).displays.map((d) => d.entries);
    const tightA = orderWith(12, 50);
    expect(tightA.length).toBe(4);
    expect(orderWith(50, 12)).toEqual(tightA);
  });
});
