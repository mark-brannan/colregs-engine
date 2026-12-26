// Display composition: the consumer-side semantics documented in
// colregs docs/engine-notes.md, tested against the scenarios the product design
// names as its acceptance bar.

import { describe, expect, it } from 'vitest';
import applicabilityJson from 'colregs/data/applicability.json';
import { appliedSignalsEntries, evaluateSignals } from '../src/evaluate';
import type { ApplicabilityData, DisplayEvaluation, Entry, FactRecord } from '../src/types';

const applicability = applicabilityJson as unknown as ApplicabilityData;

// Local positional-arg wrappers, matching this suite's existing call shape —
// evaluateSignals/appliedSignalsEntries take facts first and data via opts.
function evaluate(data: ApplicabilityData, facts: FactRecord): DisplayEvaluation {
  return evaluateSignals(facts, { data });
}
function appliedEntries(data: ApplicabilityData, facts: FactRecord): string[] {
  return appliedSignalsEntries(facts, { data });
}

const sloop12: FactRecord = {
  'fact:propulsion': 'propulsion:sail',
  'fact:activity': 'activity:none',
  'fact:position': 'position:underway',
  'fact:length_m': 12,
};

function displayEntrySets(facts: FactRecord): string[][] {
  return evaluate(applicability, facts)
    .displays.map((d) => d.entries)
    .sort((a, b) => a.join().localeCompare(b.join()));
}

describe('lawful display composition', () => {
  it('12 m sloop under sail: exactly three lawful displays', () => {
    expect(displayEntrySets(sloop12)).toEqual([
      ['rule:25a'],
      ['rule:25a', 'rule:25c'],
      ['rule:25b'],
    ]);
  });

  it('tricolor and red-over-green never co-occur (rel:excludes)', () => {
    for (const d of evaluate(applicability, sloop12).displays) {
      expect(d.entries.includes('rule:25b') && d.entries.includes('rule:25c')).toBe(false);
    }
  });

  it('second masthead is an optional addition below 50 m, required at 50 m', () => {
    const below = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:underway',
      'fact:length_m': 49,
    });
    expect(below.optional_additions.map((a) => a.id)).toContain('rule:23a_ii');
    expect(below.modalities['rule:23a_ii']).toBe('modality:may');

    const above = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:underway',
      'fact:length_m': 55,
    });
    expect(above.modalities['rule:23a_ii']).toBe('modality:shall');
    for (const d of above.displays) {
      expect(d.entries).toContain('rule:23a_ii');
    }
  });

  it('drifting trawler keeps identity lights, drops sidelights/sternlight', () => {
    const base: FactRecord = {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:trawling',
      'fact:position': 'position:underway',
      'fact:length_m': 30,
    };
    const making = evaluate(applicability, { ...base, 'fact:making_way': true });
    const drifting = evaluate(applicability, {
      ...base,
      'fact:making_way': false,
    });

    const lightsOf = (e: ReturnType<typeof evaluate>) =>
      e.displays[0].lights.map((l) => l.spec.light);

    expect(making.displays).toHaveLength(1);
    expect(lightsOf(making)).toContain('light:sidelights');
    expect(lightsOf(making)).toContain('light:sternlight');
    expect(lightsOf(drifting)).not.toContain('light:sidelights');
    expect(lightsOf(drifting)).not.toContain('light:sternlight');
    // identity lights (green over white all-rounds) persist
    expect(lightsOf(drifting)).toContain('light:all_round');
  });

  it('small power boat: all-round white alternative replaces masthead scheme', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:underway',
      'fact:length_m': 11,
    });
    const sets = e.displays.map((d) => d.entries.join(','));
    expect(sets).toContain('rule:23a_i,rule:23a_iii_iv');
    expect(sets).toContain('rule:23d_i');
    expect(e.displays).toHaveLength(2);
  });

  it('vessel under oars: torch, or sailing lights, or tricolor', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:oars',
      'fact:activity': 'activity:none',
      'fact:position': 'position:underway',
      'fact:length_m': 10,
    });
    expect(e.displays).toHaveLength(3);
    const torchOnly = e.displays.find((d) => d.chosen.length === 0)!;
    expect(torchOnly.lights.map((l) => l.spec.light)).toEqual(['light:torch']);
    const viaA = e.displays.find((d) => d.chosen.includes('rule:25a'))!;
    expect(viaA.lights.map((l) => l.spec.light)).not.toContain('light:torch');
  });

  it('aground 15 m: anchor lights via 30(a) or 30(b), plus two reds', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:aground',
      'fact:length_m': 15,
    });
    expect(e.displays).toHaveLength(2);
    for (const d of e.displays) {
      expect(d.entries).toContain('rule:30d_i');
      expect(d.entries.includes('rule:30a') !== d.entries.includes('rule:30b')).toBe(true);
    }
  });

  it('aground 60 m: 30(b) single anchor light unavailable at that length', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:aground',
      'fact:length_m': 60,
    });
    expect(e.displays).toHaveLength(1);
    expect(e.displays[0].entries).toContain('rule:30a');
  });

  // colregs-engine#32: a fishing vessel aground gets Rule 30's aground
  // lights and no Rule 26 lights at all -- 26(a) never reaches her (Rule
  // 3(i): aground is neither underway nor at anchor, and colregs@0.2.2
  // gated every ungated Rule 26 lights entry to `not: position:aground`).
  // This is the open doctrinal question in #32 (should a fishing vessel
  // aground show fishing-vessel identification too?), pinned here as what
  // the engine actually does today, not a ruling on what it should do.
  it('aground and fishing 30 m: Rule 30 aground lights only, no Rule 26 lights (#32, unruled)', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:fishing',
      'fact:position': 'position:aground',
      'fact:length_m': 30,
    });
    expect(e.displays).toHaveLength(2);
    expect(e.overridden).toEqual([]);
    for (const d of e.displays) {
      expect(d.entries).toContain('rule:30d_i');
      expect(d.entries.some((id) => id.startsWith('26'))).toBe(false);
      expect(d.entries.includes('rule:30a') !== d.entries.includes('rule:30b')).toBe(true);
    }
  });

  it('trawler at anchor: Rule 30 anchor lights displaced by 26(a) (rel:overrides)', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:trawling',
      'fact:position': 'position:anchored',
      'fact:length_m': 30,
    });
    // colregs@0.2.2: 26c-id now carries rel:overrides (not rel:excludes)
    // against 30a/30b -- both obligations, so the referencing norm's
    // obligation displaces the referenced one rather than the two
    // conflicting. That's `overridden`.
    expect(e.overridden.map((x) => x.id).sort()).toEqual(['rule:30a', 'rule:30b']);
    for (const d of e.displays) {
      expect(d.entries).not.toContain('rule:30a');
      expect(d.entries).not.toContain('rule:30b');
    }
  });

  it('anchored 6 m clear of a channel: exempted, nothing required', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:anchored',
      'fact:length_m': 6,
      'fact:near_channel': false,
    });
    expect(e.exempted.map((x) => x.id).sort()).toEqual(['rule:30a', 'rule:30b']);
    expect(e.displays).toHaveLength(1);
    expect(e.displays[0].lights).toHaveLength(0);
  });

  it('moored, no activity: Rule 3(i) prescribes no lights, so zero applied is correct', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:moored',
      'fact:length_m': 30,
    });
    expect(e.applied).toEqual([]);
    expect(e.displays.map((d) => d.entries)).toEqual([[]]);
  });

  it('moored but fishing: 26(c) has no position gate, so it still applies', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:fishing',
      'fact:position': 'position:moored',
      'fact:length_m': 30,
    });
    expect(e.applied).toContain('rule:26c_i');
  });

  it('mine clearance at anchor: Rule 30 lights, no imported running lights', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:mine',
      'fact:position': 'position:anchored',
      'fact:length_m': 60,
    });
    for (const d of e.displays) {
      expect(d.entries).not.toContain('rule:23a_i');
      expect(d.entries).not.toContain('rule:23a_iii_iv');
      expect(d.entries).toContain('rule:27f');
      expect(d.entries).toContain('rule:30a');
    }
  });

  it('pilot vessel underway: white-over-red with sidelights/sternlight, no masthead', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:pilot',
      'fact:position': 'position:underway',
      'fact:length_m': 20,
    });
    expect(e.displays).toHaveLength(1);
    const ids = e.displays[0].entries;
    expect(ids).toContain('rule:29a');
    expect(ids).toContain('rule:23a_iii_iv');
    expect(ids).not.toContain('rule:23a_i');
  });

  it('constrained by draught: Rule 23 lights required, three reds optional', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:cbd',
      'fact:position': 'position:underway',
      'fact:length_m': 200,
    });
    expect(e.displays.some((d) => d.entries.includes('rule:23a_i'))).toBe(true);
    expect(e.optional_additions.map((a) => a.id)).toContain('rule:28');
    // at 200 m the second masthead import resolves to shall
    for (const d of e.displays) expect(d.entries).toContain('rule:23a_ii');
  });

  it('towing, tow 300 m: three mastheads in lieu, towing light over stern', () => {
    const e = evaluate(applicability, {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:towing',
      'fact:position': 'position:underway',
      'fact:length_m': 40,
      'fact:tow_length_m': 300,
    });
    expect(e.displays).toHaveLength(1);
    const lights = e.displays[0].lights;
    const masthead = lights.find((l) => l.spec.light === 'light:masthead')!;
    expect(masthead.spec.count).toBe(3);
    expect(lights.some((l) => l.spec.light === 'light:towing')).toBe(true);
  });

  it('every evaluation terminates with at least one display', () => {
    // sweep the axis product at representative lengths
    // `as const`: FactRecord's value types are unions of colregs' own
    // values now, so a widened string[] no longer satisfies them.
    const propulsions = ['propulsion:power', 'propulsion:sail', 'propulsion:oars'] as const;
    const activities = [
      'activity:none',
      'activity:fishing',
      'activity:trawling',
      'activity:towing',
      'activity:pushing',
      'activity:being_towed',
      'activity:nuc',
      'activity:ram',
      'activity:ram_underwater',
      'activity:cbd',
      'activity:mine',
      'activity:pilot',
      'activity:diving',
    ] as const;
    const positions = [
      'position:underway',
      'position:anchored',
      'position:aground',
      'position:moored',
    ] as const;
    for (const p of propulsions)
      for (const a of activities)
        for (const pos of positions)
          for (const len of [5, 15, 60])
            for (const mw of [true, false]) {
              const e = evaluate(applicability, {
                'fact:propulsion': p,
                'fact:activity': a,
                'fact:position': pos,
                'fact:making_way': mw,
                'fact:length_m': len,
                'fact:tow_length_m': 150,
                'fact:composite_unit': false,
              });
              expect(e.displays.length).toBeGreaterThan(0);
            }
  });
});

// colregs@0.2.2 made 26(a) live via rel:overrides (the 'trawler at anchor'
// case above exercises it against real data); these cases still build
// synthetic tables by cloning applicability.json and rewriting entries so
// the mechanism itself -- multi-target overrides, an inert `may` overrider,
// exemption interaction -- is pinned independent of which real entries
// happen to carry the relation.
describe('rel:overrides', () => {
  function cloneData(): ApplicabilityData {
    return structuredClone(applicability);
  }

  function findEntry(data: ApplicabilityData, id: string): Entry {
    const e = data.entries.find((x) => x.id === id);
    if (!e) throw new Error(`fixture entry ${id} not found`);
    return e;
  }

  function anchoredFishing(length_m: number, extra: Partial<FactRecord> = {}): FactRecord {
    return {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:fishing',
      'fact:position': 'position:anchored',
      'fact:length_m': length_m,
      ...extra,
    };
  }

  it('an obligation overriding two targets displaces both', () => {
    const data = cloneData();
    const e = findEntry(data, 'rule:26c_i');
    e['rel:overrides'] = ['rule:30a', 'rule:30b'];
    const result = evaluateSignals(anchoredFishing(30), { data });
    expect(result.displays).toHaveLength(1);
    expect(result.displays[0].entries).toEqual(['rule:26c_i']);
    expect(result.overridden).toEqual([
      { id: 'rule:30a', by: 'rule:26c_i' },
      { id: 'rule:30b', by: 'rule:26c_i' },
    ]);
    for (const d of result.displays) {
      expect(d.entries).not.toContain('rule:30a');
      expect(d.entries).not.toContain('rule:30b');
    }
  });

  it('a target that is not itself applied is not reported overridden', () => {
    const data = cloneData();
    const e = findEntry(data, 'rule:26c_i');
    e['rel:overrides'] = ['rule:30a', 'rule:30b'];
    // 30(b) requires length < 50 m; at 60 m it never applies, so it can't
    // be displaced.
    const result = evaluateSignals(anchoredFishing(60), { data });
    expect(result.overridden).toEqual([{ id: 'rule:30a', by: 'rule:26c_i' }]);
    expect(result.displays).toHaveLength(1);
  });

  it('a may overrider is inert', () => {
    const data = cloneData();
    const e = findEntry(data, 'rule:26c_i');
    e['rel:overrides'] = ['rule:30a', 'rule:30b'];
    e.modality = 'modality:may';
    const result = evaluateSignals(anchoredFishing(30), { data });
    expect(result.overridden).toEqual([]);
    const allEntries = result.displays.flatMap((d) => d.entries);
    expect(allEntries).toContain('rule:30a');
    expect(allEntries).toContain('rule:30b');
  });

  it('a displaced entry leaves composition and its own overrides do not fire', () => {
    const data = cloneData();
    const e26c = findEntry(data, 'rule:26c_i');
    e26c['rel:overrides'] = ['rule:30a'];
    findEntry(data, 'rule:30a')['rel:overrides'] = ['rule:30c'];
    const result = evaluateSignals(anchoredFishing(30), { data });
    expect(result.overridden).toEqual([{ id: 'rule:30a', by: 'rule:26c_i' }]);
    expect(result.applied).toContain('rule:30c');
  });

  it('an already-exempted target is not double-reported as overridden', () => {
    const data = cloneData();
    const e = findEntry(data, 'rule:26c_i');
    e['rel:overrides'] = ['rule:30a', 'rule:30b'];
    const facts = anchoredFishing(6, { 'fact:near_channel': false });
    const result = evaluateSignals(facts, { data });
    expect(result.exempted.map((x) => x.id).sort()).toEqual(['rule:30a', 'rule:30b']);
    expect(result.overridden).toEqual([]);
  });

  it('an overridden exempt entry does not exempt its own targets', () => {
    const data = cloneData();
    // A synthetic obligation overrides 30(e) itself (the exempt entry that
    // would otherwise exempt 30a/30b at <7m, not-near-channel). Overriding
    // the exemption source must let 30a/30b re-emerge, not leave them
    // exempted-away by a source that never fired.
    const e30e = findEntry(data, 'rule:30e');
    const overrider = findEntry(data, 'rule:26c_i');
    overrider['rel:overrides'] = [e30e.id];
    const facts = anchoredFishing(6, { 'fact:near_channel': false });
    const result = evaluateSignals(facts, { data });
    expect(result.overridden).toEqual([{ id: e30e.id, by: 'rule:26c_i' }]);
    expect(result.exempted).toEqual([]);
    const allEntries = result.displays.flatMap((d) => d.entries);
    expect(allEntries).toContain('rule:30a');
    expect(allEntries).toContain('rule:30b');
  });
});

// colregs ADR 0019: what a relation reaches, and what an import reads.
// Synthetic tables again, so the two deleted engine paths stay deleted
// whatever the real data happens to carry.
describe('relation reach and import reads (colregs ADR 0019)', () => {
  function cloneData(): ApplicabilityData {
    return structuredClone(applicability);
  }

  function findEntry(data: ApplicabilityData, id: string): Entry {
    const e = data.entries.find((x) => x.id === id);
    if (!e) throw new Error(`fixture entry ${id} not found`);
    return e;
  }

  function mineClearanceUnderway(length_m: number): FactRecord {
    return {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:mine',
      'fact:position': 'position:underway',
      'fact:length_m': length_m,
    };
  }

  // 27(f) rewritten to plainly include 30(b), whose predicate is an axis
  // (position:anchored) and a scalar gate (length < 50 m). The vessel is
  // underway: the axis is satisfied by the redirect, the scalar binds.
  function with27fIncluding30b(): ApplicabilityData {
    const data = cloneData();
    const e = findEntry(data, 'rule:27f');
    delete e['rel:conditional_includes'];
    e['rel:includes'] = ['rule:30b'];
    return data;
  }

  it('an import whose source carries a scalar gate the vessel fails imports nothing', () => {
    const result = evaluateSignals(mineClearanceUnderway(60), { data: with27fIncluding30b() });
    expect(result.applied).toContain('rule:27f');
    expect(result.modalities).not.toHaveProperty('rule:30b');
    for (const d of result.displays) expect(d.entries).not.toContain('rule:30b');
    expect(result.optional_additions.map((a) => a.id)).not.toContain('rule:30b');
  });

  it("an import never reads its source's axes: the same include imports at 30 m", () => {
    const result = evaluateSignals(mineClearanceUnderway(30), { data: with27fIncluding30b() });
    expect(result.modalities['rule:30b']).toBe('modality:may');
    expect(result.optional_additions.map((a) => a.id)).toContain('rule:30b');
  });

  it('a forceful excluder removes nothing: its target stays a lawful alternative', () => {
    const data = cloneData();
    // 25(a) is `shall`; under the deleted modality-inferred path its
    // rel:excludes would have struck 25(b) from the entries in force.
    findEntry(data, 'rule:25a')['rel:excludes'] = ['rule:25b'];
    findEntry(data, 'rule:25b')['rel:excludes'] = ['rule:25a'];
    const result = evaluateSignals(sloop12, { data });
    const sets = result.displays
      .map((d) => d.entries)
      .sort((a, b) => a.join().localeCompare(b.join()));
    expect(sets).toEqual([['rule:25a'], ['rule:25a', 'rule:25c'], ['rule:25b']]);
  });
});

describe('fact-record validation', () => {
  // The failure this replaces: an un-namespaced key matched nothing, and the
  // caller got an empty display set — the same answer a vessel that lawfully
  // shows nothing gets. The cast is the test: the literal is a compile error
  // now, and `as unknown as FactRecord` is how it reaches the runtime check.
  it('an un-namespaced key throws, naming the key', () => {
    const bad = { propulsion: 'sail' } as unknown as FactRecord;
    expect(() => evaluate(applicability, bad)).toThrow(/unknown fact key 'propulsion'/);
  });

  it('suggests the namespaced key it meant', () => {
    const bad = { propulsion: 'sail' } as unknown as FactRecord;
    expect(() => evaluate(applicability, bad)).toThrow(/did you mean 'fact:propulsion'/);
  });

  it('a value outside an axis throws, naming key and value', () => {
    const bad = {
      'fact:propulsion': 'propulsion:nuclear',
    } as unknown as FactRecord;
    expect(() => evaluate(applicability, bad)).toThrow(
      /'fact:propulsion' does not accept "propulsion:nuclear"/,
    );
  });

  it('an un-namespaced axis value suggests the namespaced one', () => {
    const bad = { 'fact:propulsion': 'sail' } as unknown as FactRecord;
    expect(() => evaluate(applicability, bad)).toThrow(/did you mean 'propulsion:sail'/);
  });

  it('a scalar given the wrong type throws, naming the expected type', () => {
    const bad = { 'fact:length_m': '11.6' } as unknown as FactRecord;
    expect(() => evaluate(applicability, bad)).toThrow(
      /'fact:length_m' expects a number, got string/,
    );
  });

  it('appliedEntries validates on the same terms', () => {
    const bad = { propulsion: 'sail' } as unknown as FactRecord;
    expect(() => appliedEntries(applicability, bad)).toThrow(/unknown fact key 'propulsion'/);
  });

  it('a valid record still evaluates', () => {
    expect(() => evaluate(applicability, sloop12)).not.toThrow();
  });
});

describe('day shapes (Rule 20(d))', () => {
  const trawlerBase: FactRecord = {
    'fact:propulsion': 'propulsion:power',
    'fact:activity': 'activity:trawling',
    'fact:position': 'position:underway',
    'fact:length_m': 30,
  };

  it('a trawler by day shows two cones apexes together, with provenance', () => {
    const e = evaluate(applicability, { ...trawlerBase, 'fact:time': 'time:day' });
    expect(e.applied).toContain('rule:26b_i:two_cones');
    const shapes = e.displays.flatMap((d) => d.shapes);
    expect(shapes.map((s) => s.spec.shape)).toEqual(['shape:cone_down', 'shape:cone_up']);
    for (const s of shapes) {
      expect(s.source_entry).toBe('rule:26b_i:two_cones');
      expect(s.modality).toBe('modality:shall');
    }
    expect(Object.keys(shapes[0]).sort()).toEqual(['modality', 'source_entry', 'spec', 'via']);
  });

  it('the same trawler by night carries no shapes, and shapes is still an array', () => {
    const e = evaluate(applicability, { ...trawlerBase, 'fact:time': 'time:night' });
    for (const d of e.displays) expect(d.shapes).toEqual([]);
    for (const a of e.optional_additions) expect(a.shapes).toEqual([]);
  });

  it('every display and optional addition carries shapes beside lights', () => {
    const e = evaluate(applicability, sloop12);
    for (const d of e.displays) expect(Array.isArray(d.shapes)).toBe(true);
    for (const a of e.optional_additions) expect(Array.isArray(a.shapes)).toBe(true);
  });
});

describe('display order (engine-notes item 8)', () => {
  // Same call shape as searoom's evaluateSignalsIn: jurisdiction first.
  function evaluateSignalsIn(jurisdiction: string, facts: FactRecord): DisplayEvaluation {
    return evaluateSignals(facts, { jurisdiction });
  }
  const vessel = (
    propulsion: 'power' | 'sail' | 'oars',
    position: 'underway' | 'anchored' | 'aground' | 'moored',
    length: number,
    extra: FactRecord = {},
  ): FactRecord => ({
    'fact:propulsion': `propulsion:${propulsion}`,
    'fact:activity': 'activity:none',
    'fact:position': `position:${position}`,
    'fact:length_m': length,
    ...extra,
  });
  const orderOf = (facts: FactRecord) =>
    evaluateSignalsIn('intl', facts).displays.map((d) => d.entries);

  const table: [string, FactRecord, string[]][] = [
    ['sail 10 m anchored', vessel('sail', 'anchored', 10), ['rule:30b']],
    ['power 10 m underway', vessel('power', 'underway', 10), ['rule:23d_i']],
    [
      'power 6 m / 7 kn underway',
      vessel('power', 'underway', 6, { 'fact:max_speed_kn': 7 }),
      ['rule:23d_ii'],
    ],
    ['sail 10 m underway', vessel('sail', 'underway', 10), ['rule:25b']],
    ['oars 4 m: torch only', vessel('oars', 'underway', 4), ['rule:25d_ii']],
    ['sail 6 m underway', vessel('sail', 'underway', 6), ['rule:25b']],
    ['sail 10 m aground', vessel('sail', 'aground', 10), ['rule:30b', 'rule:30d']],
    [
      'RAM 30 m anchored',
      vessel('power', 'anchored', 30, { 'fact:activity': 'activity:ram' }),
      ['rule:27b_i', 'rule:27b_iv', 'rule:30b'],
    ],
    [
      'pilot 15 m anchored',
      vessel('power', 'anchored', 15, { 'fact:activity': 'activity:pilot' }),
      ['rule:29a', 'rule:30b'],
    ],
  ];

  for (const [name, facts, first] of table) {
    it(`${name}: display 0 is the concession`, () => {
      expect(orderOf(facts)[0]).toEqual(first);
    });
  }

  it('the base rule is last: 30(a) after 30(b), 23(a) after both 23(d) forms', () => {
    expect(orderOf(vessel('sail', 'anchored', 10))).toEqual([['rule:30b'], ['rule:30a']]);
    expect(orderOf(vessel('power', 'underway', 6, { 'fact:max_speed_kn': 7 }))).toEqual([
      ['rule:23d_ii'],
      ['rule:23d_i'],
      ['rule:23a_i', 'rule:23a_iii_iv'],
    ]);
  });

  it('shall-if-practicable is a floor, not a concession: 25(d)(i) torch stays last', () => {
    expect(orderOf(vessel('sail', 'underway', 6))).toEqual([
      ['rule:25b'],
      ['rule:25a'],
      ['rule:25a', 'rule:25c'],
      ['rule:25d_i'],
    ]);
  });

  it('a may carrier keeps its own lights first, then its options in enumeration order', () => {
    expect(orderOf(vessel('oars', 'underway', 4))).toEqual([
      ['rule:25d_ii'],
      ['rule:25b', 'rule:25d_ii'],
      ['rule:25a', 'rule:25d_ii'],
    ]);
  });

  it('us/inland: 30(b) on a mooring buoy outranks 30(a) the same way', () => {
    const moored = vessel('power', 'moored', 10, { 'fact:on_mooring_buoy': true });
    expect(evaluateSignalsIn('us/inland', moored).displays.map((d) => d.entries)).toEqual([
      ['rule:30b:mooring_buoy'],
      ['rule:30a:mooring_buoy'],
    ]);
  });

  it('no concession in play: enumeration order is kept', () => {
    expect(orderOf(vessel('sail', 'anchored', 60))).toEqual([['rule:30a']]);
    // 25(c) is an addition (`rel:includes`), not a concession: base first.
    expect(orderOf(vessel('sail', 'underway', 30))).toEqual([
      ['rule:25a'],
      ['rule:25a', 'rule:25c'],
    ]);
  });
});

describe('a chain of replaced entries (us/inland 24(f) over 24(f) over 24(e))', () => {
  const towed = (rigidity: 'pushed_ahead' | 'alongside'): FactRecord => ({
    'fact:activity': 'activity:being_towed',
    'fact:tow_rigidity': `tow_rigidity:${rigidity}`,
  });
  const inland = (facts: FactRecord, data: ApplicabilityData = applicability) =>
    evaluateSignals(facts, { data, jurisdiction: 'us/inland' }).displays.map((d) => d.entries);
  const relink = (id: string, targets: string[]): ApplicabilityData => ({
    ...applicability,
    entries: applicability.entries.map(
      (e): Entry => (e.id === id ? { ...e, 'rel:in_lieu_of': targets } : e),
    ),
  });

  it.each(['pushed_ahead', 'alongside'] as const)('%s: the last replacement is shown', (r) => {
    const id = r === 'pushed_ahead' ? 'rule:24f_i' : 'rule:24f_ii';
    expect(inland(towed(r))).toEqual([[`${id}:special_flashing`]]);
  });

  it('a missing link ends the chain: the base entry is not replaced, and stays on', () => {
    const data = {
      ...applicability,
      entries: applicability.entries.filter((e) => e.id !== 'rule:24f_i'),
    };
    expect(inland(towed('pushed_ahead'), data)).toEqual([
      ['rule:24e', 'rule:24f_i:special_flashing'],
    ]);
  });

  it.each(['as filed', 'reversed'])(
    'a chain of alternatives stands in for nothing, data %s',
    (order) => {
      const links = ['rule:24f_i', 'rule:24f_i:special_flashing'];
      const entries = applicability.entries.map(
        (e): Entry => (links.includes(e.id) ? { ...e, modality: 'modality:may' } : e),
      );
      if (order === 'reversed') entries.reverse();
      const found = inland(towed('pushed_ahead'), { ...applicability, entries });
      expect(found.map((d) => d.join()).sort()).toEqual([
        'rule:24e',
        'rule:24e,rule:24f_i:special_flashing',
        'rule:24f_i',
      ]);
    },
  );

  it('a cycle shows nothing and ends: no display', () => {
    const data = relink('rule:24f_i', ['rule:24e', 'rule:24f_i:special_flashing']);
    expect(inland(towed('pushed_ahead'), data)).toEqual([]);
  });
});
