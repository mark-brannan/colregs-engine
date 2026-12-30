// The three-vessel harness (research/multivessel/): the verdict on hand-built
// give-way graphs, then on hand-built scenes read through evaluateVessels
// from every seat, and the walk's pair memo against reading each scene whole.
import { describe, expect, it } from 'vitest';
import { RESOLVED_DATA } from '../src/evaluate.js';
import { classify, cycleKey, edgesOf, type Edge } from '../research/multivessel/classify.js';
import {
  bearingIntervals,
  readScene,
  vesselKinds,
  type Geometry,
  type Kind,
  type Scene,
} from '../research/multivessel/scene.js';
import {
  emptyTally,
  sceneEdges,
  sceneKeys,
  sceneOf,
  sceneSpace,
  tallyScene,
  yieldingPossible,
  type PairMemo,
} from '../research/multivessel/walk.js';
import { NM_IN_M, at } from './place.js';

const edge = (from: number, to: number, entry = 'rule:x'): Edge => ({
  from,
  to,
  role: 'role:give-way',
  entry,
});

describe('classify', () => {
  it('reads a total order as consistent', () => {
    const c = classify([edge(0, 1), edge(1, 2), edge(0, 2)]);
    expect(c.verdict).toBe('consistent');
  });

  it('reads a give-way cycle either way round as cyclic', () => {
    expect(classify([edge(0, 1), edge(1, 2), edge(2, 0)])).toMatchObject({
      verdict: 'cyclic',
      cycle: [0, 1, 2],
    });
    expect(classify([edge(0, 2), edge(2, 1), edge(1, 0)])).toMatchObject({
      verdict: 'cyclic',
      cycle: [0, 2, 1],
    });
  });

  it('reads a pair with no edge as unresolved', () => {
    expect(classify([edge(0, 1), edge(1, 2)])).toMatchObject({
      verdict: 'unresolved',
      unordered: [[0, 2]],
    });
  });

  it('reads a pair with an edge both ways as contradictory, before anything else', () => {
    expect(classify([edge(0, 1), edge(1, 0)])).toMatchObject({
      verdict: 'contradictory',
      contradictory: [[0, 1]],
      unordered: [
        [0, 2],
        [1, 2],
      ],
    });
  });

  it('keys a cycle the same from any start', () => {
    const arcs = [['rule:13a'], ['rule:18a_iv'], ['rule:12a_i']];
    expect(cycleKey(arcs)).toBe('rule:12a_i > rule:13a > rule:18a_iv');
    expect(cycleKey([arcs[1], arcs[2], arcs[0]])).toBe(cycleKey(arcs));
  });
});

// Three vessels a mile from a centre point, 120 degrees apart, each heading
// for it: each has the next clockwise vessel fine on her starboard bow.
const CENTRE = { latitude: 50, longitude: -1.4 };
const converging: Geometry = {
  signature: [],
  positions: [180, 300, 60].map((b) => at(CENTRE, b, NM_IN_M)),
  headings_deg: [0, 120, 240],
};

const kinds = vesselKinds();
const kind = (name: string): Kind => kinds.find((k) => k.name === name)!;

function scene(names: string[], in_sight = true, overtaking: boolean[] = []): Scene {
  return {
    geometry: converging,
    in_sight,
    vessels: names.map((n, i) => ({ kind: kind(n), overtaking: overtaking[i] ?? false })),
  };
}

describe('a scene read from every seat', () => {
  it('finds the three-way crossing cycle among power-driven vessels', () => {
    const edges = edgesOf(readScene(scene(['power', 'power', 'power'])));
    expect(classify(edges)).toMatchObject({ verdict: 'cyclic', cycle: [0, 2, 1] });
    expect(new Set(edges.map((e) => e.entry))).toEqual(new Set(['rule:15a:keep_out_of_the_way']));
  });

  it('orders power, sail and fishing by Rule 18 whatever the bearings', () => {
    const edges = edgesOf(readScene(scene(['power', 'sail, wind to port', 'fishing'])));
    expect(classify(edges).verdict).toBe('consistent');
    expect(edges.map((e) => [e.from, e.to, e.entry])).toEqual(
      expect.arrayContaining([
        [0, 1, 'rule:18a_iv'],
        [0, 2, 'rule:18a_iii'],
        [1, 2, 'rule:18b_iii'],
      ]),
    );
  });

  it('orders nothing out of sight', () => {
    const edges = edgesOf(readScene(scene(['power', 'power', 'power'], false)));
    expect(edges).toEqual([]);
    expect(classify(edges).verdict).toBe('unresolved');
  });

  it('reads two latched overtakings as each keeping out of the way of the other', () => {
    const edges = edgesOf(readScene(scene(['power', 'power', 'power'], true, [true, true])));
    expect(classify(edges)).toMatchObject({ verdict: 'contradictory', contradictory: [[0, 1]] });
  });
});

describe('the scene space', () => {
  const space = sceneSpace();

  it('cuts relative bearing at the constants the encounter entries read', () => {
    expect(bearingIntervals().map((i) => i.label)).toEqual([
      '0-11.25',
      '11.25-112.5',
      '112.5-247.5',
      '247.5-348.75',
      '348.75-360',
    ]);
  });

  // The condition research/alloy/ThreeVessels.als states: headings are free, so
  // six arcs make a triangle exactly when three interior angles, one from the
  // open window each vessel's two arcs allow, add to 180 degrees.
  it('finds only real triangles, 8,945 of the 9,953 there are', () => {
    const arcs = space.intervals;
    const window = (s: number, t: number): [number, number][] =>
      [0, 360]
        .map((turn): [number, number] => [
          Math.max(0, arcs[t].from_deg - arcs[s].to_deg + turn),
          Math.min(180, arcs[t].to_deg - arcs[s].from_deg + turn),
        ])
        .filter(([lo, hi]) => lo < hi);
    const closes = (...[a, b, c]: [number, number][][]) =>
      a.some((x) =>
        b.some((y) => c.some((z) => x[0] + y[0] + z[0] < 180 && x[1] + y[1] + z[1] > 180)),
      );
    const isTriangle = ([ab, ac, ba, bc, ca, cb]: number[]) =>
      closes(window(ab, ac), window(bc, ba), window(ca, cb)) ||
      closes(window(ac, ab), window(ba, bc), window(cb, ca));

    expect(space.geometries.filter((g) => !isTriangle(g.signature))).toEqual([]);
    const every = Array.from({ length: arcs.length ** 6 }, (_, n) =>
      Array.from({ length: 6 }, (_, k) => Math.floor(n / arcs.length ** k) % arcs.length),
    );
    expect([space.geometries.length, every.filter(isTriangle).length]).toEqual([8945, 9953]);
  });

  it('pins the out-of-sight scenes: no precedence entry yields there', () => {
    expect(yieldingPossible(RESOLVED_DATA, false)).toBe(false);
    expect(yieldingPossible(RESOLVED_DATA, true)).toBe(true);
    expect(space.visibilities).toEqual([
      { in_sight: true, pinned: false },
      { in_sight: false, pinned: true },
    ]);
  });

  // Walks every scene key (~1 s) and reads ~200 scenes, half of them whole
  // as well: scales with the geometry count and the kinds cubed.
  it('gives each scene the verdict and cycle reading it whole gives', () => {
    const STRIDE = 87_011;
    const memo: PairMemo = new Map();
    const tally = emptyTally();
    let n = 0;
    let compared = 0;
    for (const key of sceneKeys(space)) {
      const at = n++ % STRIDE;
      if (at === STRIDE >> 1) tallyScene(space, tally, key, memo);
      if (at !== 0) continue;
      const memoised = classify(sceneEdges(space, key, memo));
      const whole = classify(edgesOf(readScene(sceneOf(space, key))));
      expect(memoised, JSON.stringify(key)).toEqual(whole);
      compared++;
    }
    expect(compared).toBeGreaterThan(90);
    for (const c of tally.classes.values()) {
      expect(c.arcs.map((a) => a.entries.join('+')).join(' > ')).toBe(c.key);
    }
    expect(tally.verdicts.consistent + tally.verdicts.cyclic).toBeGreaterThan(0);
  }, 10_000);
});
