// The model checker's three-vessel counterexamples
// (research/tla/three-vessels/traces.json), each pair replayed through the
// engine, and the give-way circles read by the three-vessel harness.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { classify, type Edge } from '../research/multivessel/classify.js';
import { bearingIntervals, isTriangle } from '../research/multivessel/scene.js';
import {
  PAIRS,
  VESSELS,
  sectorsOf,
  situationOf,
  type Fixture,
  type PairKey,
  type State,
  type V,
} from '../research/tla/three-vessels/concretise.js';
import { parseValue } from '../research/tla/tlc-values.js';
import { evaluateCircumstances } from '../src/index';

const TLA = join(dirname(fileURLToPath(import.meta.url)), '../research/tla/three-vessels');
const read = (name: string) => JSON.parse(readFileSync(join(TLA, name), 'utf8'));
const { fixtures } = read('traces.json') as { fixtures: Fixture[] };
const model = read('expectations.json') as {
  reach: string[];
  runs: { violated: string[] }[];
};

const fixture = (check: string) => fixtures.find((f) => f.checks.includes(check))!;
const last = (check: string) => fixture(check).states.at(-1)!;

/** The spec's role of v toward the other vessel of pair p. */
function role(s: State, p: PairKey, v: V): string[] {
  const w = [...p].find((x) => x !== v) as V;
  if (s.reads.gives_way[v].includes(w)) return ['role:give-way'];
  return s.reads.gives_way[w].includes(v) ? ['role:stand-on'] : [];
}

describe('three-vessel model checker traces', () => {
  it('cover every check expected to fail, and no other', () => {
    const want = [...model.runs.flatMap((r) => r.violated), ...model.reach];
    expect(fixtures.flatMap((f) => f.checks).sort()).toEqual(want.sort());
  });

  describe.each(fixtures)('$name', (f) => {
    it('has each pair read by the engine as by the spec, at every state', () => {
      f.states.forEach((s, i) => {
        for (const p of PAIRS) {
          const r = evaluateCircumstances(situationOf(s, f.stills[i], p));
          const [self, other] = [...p] as [V, V];
          const type = s.reads.type[p];
          expect(
            {
              situation: r.situation ?? null,
              self: r.roles.self.map((x) => x.role),
              other: r.roles.other.map((x) => x.role),
            },
            `state ${i + 1}, ${p}`,
          ).toEqual({
            situation: type === 'none' ? null : `situation:${type}`,
            self: role(s, p, self),
            other: role(s, p, other),
          });
        }
      });
    });

    it('is a circle where the three-vessel harness reads a cycle', () => {
      for (const s of f.states) {
        const edges = VESSELS.flatMap((v, from) =>
          s.reads.gives_way[v].map(
            (w): Edge => ({ from, to: VESSELS.indexOf(w), role: 'role:give-way', entry: 'spec' }),
          ),
        );
        expect(classify(edges).verdict === 'cyclic').toBe(s.reads.circle);
      }
    });
  });

  it('find the endless wait in a circle, before any vessel is seen not to act', () => {
    const s = last('InvWaitEnds');
    expect(s.reads.circle).toBe(true);
    expect(VESSELS.map((v) => s.reads.waits_for[v].length)).toEqual([1, 1, 1]);
    expect(Object.values(s.late)).toEqual([false, false, false]);
  });

  it('find the conflict of duties without a circle', () => {
    const s = last('Satisfiable');
    expect(s.reads.circle).toBe(false);
    expect(Object.values(s.late)).toEqual([false, false, false]);
  });
});

describe('the sectors three vessels can be in at once', () => {
  // Drawable in ThreeVessel.tla names these four and no other.
  it('are all but four of the 125', () => {
    const names = (['ab', 'bc', 'ac'] as const).map((p) => {
      const [v, w] = p;
      return ['head:', `over:${v}`, `over:${w}`, `cross:${v}`, `cross:${w}`];
    });
    const every = names[0].flatMap((x) =>
      names[1].flatMap((y) => names[2].map((z) => [x, y, z].join(' '))),
    );
    const arcs = bearingIntervals();
    const drawn = new Set<string>();
    for (let n = 0; n < arcs.length ** 6; n++) {
      const signature = [0, 1, 2, 3, 4, 5].map((k) => Math.floor(n / arcs.length ** k) % arcs.length);
      if (!isTriangle(arcs, signature)) continue;
      const s = sectorsOf({ signature });
      drawn.add([s.ab, s.bc, s.ac].map(({ k, by }) => `${k}:${by.join('')}`).join(' '));
    }
    expect(every.filter((s) => !drawn.has(s)).sort()).toEqual(
      [
        'head: head: head:',
        'over:a head: over:a',
        'over:b over:b head:',
        'head: over:c over:c',
      ].sort(),
    );
  });
});

describe('TLC values keyed by a set', () => {
  it('names the key by its members', () => {
    expect(parseValue('({a, b} :> 1 @@ {a, c} :> {b})')).toEqual({ ab: 1, ac: ['b'] });
  });
});
