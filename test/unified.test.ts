// evaluate(circumstances): the unified variant's readings, each against the
// operation it delegates to, and the validation that runs before any reading.

import { describe, expect, it } from 'vitest';
import situationFixturesJson from 'colregs/fixtures/situation-fixtures.json';
import applicabilityJson from 'colregs/data/applicability.json';
import {
  DataVersionMismatchError,
  Evaluation,
  evaluate,
  evaluateCircumstances,
  evaluateSignals,
} from '../src/index';
import type { Circumstances, CircumstancesVessel, Observed, Situation } from '../src/index';
import type { ApplicabilityData } from '../src/types';
import { circumstancesOf } from '../research/conformance/circumstances-of';

const fixtures = situationFixturesJson as unknown as {
  cases: { name: string; situation: Situation }[];
};
const fixture = (prefix: string): Situation => {
  const c = fixtures.cases.find((x) => x.name.startsWith(prefix));
  if (!c) throw new Error(`no fixture case starts with ${prefix}`);
  return c.situation;
};

const sloop = {
  'fact:propulsion': 'propulsion:sail',
  'fact:activity': 'activity:none',
  'fact:position': 'position:underway',
  'fact:length_m': 12,
} as const;

const crossing = fixture('crossing: self power-driven');
const wig = fixture('18(f)(i) overrides 18(a)(iv)');

describe('appraisal', () => {
  it('an other with no detected reads what evaluateCircumstances reads with no geo:in_sight', () => {
    const { 'geo:in_sight': _, ...geo } = crossing.pair!.geo!;
    const unsaid: Situation = { ...crossing, pair: { ...crossing.pair, geo } };
    const c = circumstancesOf(unsaid);
    expect(c.others![0].detected).toBeUndefined();
    const { appraisal } = evaluate(c);
    expect(JSON.parse(JSON.stringify(appraisal!.others[0].evaluation))).toEqual(
      JSON.parse(JSON.stringify(evaluateCircumstances(unsaid))),
    );
  });

  it.each<[string, (c: Circumstances) => Circumstances]>([
    ['inline on her', (c) => ({ ...c, others: [{ ...c.others![0], detected: {} }] })],
    [
      "under self's map",
      (c) => ({
        ...c,
        self: { ...c.self, id: 'self', detected: { A: {} } },
        others: [{ ...c.others![0], id: 'A' }],
      }),
    ],
  ])('an empty detected %s reads as unsaid, the same as none', (_name, withEmpty) => {
    const { 'geo:in_sight': _, ...geo } = crossing.pair!.geo!;
    const unsaid: Situation = { ...crossing, pair: { ...crossing.pair, geo } };
    const { appraisal } = evaluate(withEmpty(circumstancesOf(unsaid)));
    expect(JSON.parse(JSON.stringify(appraisal!.others[0].evaluation))).toEqual(
      JSON.parse(JSON.stringify(evaluateCircumstances(unsaid))),
    );
  });

  it('per other, rests on the asserted fact and reads what evaluateCircumstances reads', () => {
    const { appraisal } = evaluate(circumstancesOf(crossing));
    expect(appraisal?.others).toHaveLength(1);
    expect(appraisal?.others[0].restedOn).toBe('asserted');
    expect(appraisal?.others[0].evaluation).toEqual(evaluateCircumstances(crossing));
    expect(appraisal?.self.applied).toEqual(evaluateCircumstances({ self: crossing.self }).applied);
  });

  it('N others: each appraised against self alone, in order', () => {
    const a = circumstancesOf(crossing);
    const b = circumstancesOf(wig);
    const { appraisal } = evaluate({ ...a, others: [...a.others!, ...b.others!] });
    expect(appraisal?.others.map((o) => o.evaluation?.situation)).toEqual([
      'situation:crossing',
      undefined,
    ]);
    expect(appraisal?.others[1].evaluation?.roles.self).toEqual(
      evaluateCircumstances({ ...wig, self: crossing.self }).roles.self,
    );
  });

  it('an other known only by a radar note rests on nothing and points at the indication', () => {
    const { appraisal } = evaluate({
      self: { id: 'self', fact: sloop, observed: [{ means: 'radar', of: 'A' }] },
      others: [{ id: 'A' }],
    });
    expect(appraisal?.others[0]).toEqual({
      restedOn: 'nothing',
      because: 'other vessel not asserted; see indicated[0]',
    });
  });
});

describe('detections', () => {
  const inline = circumstancesOf(crossing);
  const { detected: selfOfHer, ...her } = inline.others![0];
  const keyed: Circumstances = {
    ...inline,
    self: { ...inline.self, id: 'self', detected: { A: selfOfHer as never } },
    others: [{ ...her, id: 'A', detected: { self: { visual: true, radar: true } } }],
  };

  it("self's map keyed by her id reads as the same set inline on her", () => {
    expect(evaluate(keyed).appraisal).toEqual(evaluate(inline).appraisal);
  });

  it("her own detections of self are accepted and leave self's appraisal alone", () => {
    const { appraisal } = evaluate(keyed);
    expect(appraisal?.others[0].evaluation).toEqual(evaluateCircumstances(crossing));
  });

  it.each<[string, CircumstancesVessel['detected'], boolean]>([
    ['visual', { visual: true }, true],
    ['radar alone', { radar: true }, false],
    ['sound alone', { sound: true }, false],
    ['visual said no', { visual: false, radar: true }, false],
  ])('in sight follows visual: %s', (_name, detected, inSight) => {
    const c = circumstancesOf(crossing);
    const { appraisal } = evaluate({ ...c, others: [{ ...c.others![0], detected }] });
    const expected = evaluateCircumstances({
      ...crossing,
      pair: { ...crossing.pair, geo: { ...crossing.pair?.geo, 'geo:in_sight': inSight } },
    });
    expect(appraisal?.others[0].evaluation).toEqual(expected);
  });
});

describe('signals', () => {
  it('reads what evaluateSignals reads for self', () => {
    const { signals } = evaluate({ self: { fact: sloop } });
    expect(signals).toEqual(evaluateSignals(sloop));
  });
});

describe('indicated', () => {
  it('with no notes of her, nothing is known of what she is', () => {
    const { indicated } = evaluate({ others: [{ detected: { visual: true }, fact: sloop }] });
    expect(indicated).toEqual([{ inSight: true, couldBe: [] }]);
  });

  const blast: Circumstances = {
    self: { id: 'self', fact: sloop },
    others: [{ id: 'A', detected: { sound: true } }],
  };
  const heard = (data: ApplicabilityData) =>
    evaluate(
      {
        ...blast,
        self: {
          ...blast.self,
          observed: [{ means: 'sound', of: 'A', signal: [{ element: 'sound:prolonged_blast' }] }],
        },
      } as Circumstances,
      { data },
    ).indicated[0].couldBe;

  it('reads visibility both ways: an entry that needs good visibility can be borne out', () => {
    const data = structuredClone(applicabilityJson) as unknown as ApplicabilityData;
    const e = data.entries.find((x) => x.id === 'rule:35a')!;
    (e.when as Record<string, unknown>)['fact:visibility'] = 'visibility:good';
    const couldBe = heard(data);
    expect(couldBe.some((c) => c.by.includes('rule:35a'))).toBe(true);
    expect(couldBe.find((c) => c.by.includes('rule:35a'))?.fact).toMatchObject({
      'fact:visibility': 'visibility:good',
    });
  });

  it('a candidate born of an inferred visual note is appraised with her in sight', () => {
    const c: Circumstances = {
      self: {
        id: 'self',
        fact: { ...sloop, 'fact:visibility': 'visibility:good' },
        observed: [
          { means: 'radar', of: 'A' },
          { means: 'visual', of: 'A', inferred: true, lights: ['light:sidelight_starboard'] },
        ],
      },
      others: [{ id: 'A' }],
    };
    const e = evaluate(c);
    expect(e.indicated[0].inSight).toBe(false);
    const other = e.appraisal!.others[0];
    const lit = (other.candidates ?? [{ fact: {}, evaluation: other.evaluation! }]).filter(
      (x) => Object.keys(x.fact).length > 0,
    );
    expect(lit.length).toBeGreaterThan(0);
    for (const x of lit) expect(x.evaluation.scope).toContain('rule:11');
    const unlit = other.candidates?.find((x) => Object.keys(x.fact).length === 0);
    if (unlit) expect(unlit.evaluation.scope).not.toContain('rule:11');
  });

  it('candidates of an inferred sound note leave in sight unsaid, as the pair does', () => {
    const self = { id: 'self', fact: { ...sloop, 'fact:visibility': 'visibility:restricted' } };
    const blast: Observed = {
      means: 'sound',
      of: 'A',
      inferred: true,
      signal: [{ element: 'sound:prolonged_blast' }],
    };
    const e = evaluate({
      self: { ...self, observed: [blast] },
      others: [{ id: 'A' }],
    } as Circumstances);
    expect(e.indicated[0].couldBe.length).toBeGreaterThan(1);
    const other = e.appraisal!.others[0];
    const read = other.candidates ?? [{ fact: {}, evaluation: other.evaluation! }];
    for (const { fact, evaluation } of read) {
      const asserted = evaluate({ self, others: [{ id: 'A', fact }] } as Circumstances);
      expect(evaluation).toEqual(asserted.appraisal!.others[0].evaluation);
    }
  });

  it('resolves an entry id among those in force: a suppressed intl entry is not read', () => {
    const data = structuredClone(applicabilityJson) as unknown as ApplicabilityData;
    data.suppressions = [
      ...(data.suppressions ?? []),
      { jurisdiction: 'us/inland', suppresses: 'rule:35a', cite: '35', why: 'test' },
    ] as ApplicabilityData['suppressions'];
    const couldBe = evaluate(
      {
        self: {
          id: 'self',
          fact: sloop,
          observed: [{ means: 'sound', of: 'A', signal: [{ element: 'sound:prolonged_blast' }] }],
        },
        others: [{ id: 'A', detected: { sound: true } }],
      } as Circumstances,
      { data, jurisdiction: 'us/inland' },
    ).indicated[0].couldBe;
    expect(couldBe.some((c) => c.by.includes('rule:35a'))).toBe(false);
  });

  it('a signal element outside the data is refused, not read as nothing heard', () => {
    expect(() =>
      evaluate({
        self: {
          id: 'self',
          fact: sloop,
          observed: [{ means: 'sound', of: 'A', signal: [{ element: 'sound:prolonged' }] }],
        },
        others: [{ id: 'A', detected: { sound: true } }],
      } as Circumstances),
    ).toThrow(/signal elements are the data's/);
  });

  it('a contact noted only as inferred is detected by no sure means: unsaid, not refused', () => {
    expect(
      () =>
        evaluate({
          self: {
            id: 'self',
            fact: sloop,
            observed: [{ means: 'sound', of: 'A', inferred: true }],
          },
          others: [{ id: 'A' }],
        } as Circumstances).indicated,
    ).not.toThrow();
  });

  it('a bearing written below 0 reads as the same bearing wrapped', () => {
    const at = (rel: number) =>
      evaluate({
        self: {
          id: 'self',
          fact: sloop,
          observed: [{ means: 'visual', of: 'A', lights: ['light:sidelight_port'] }],
        },
        others: [{ id: 'A', geo: { 'geo:rel_bearing_deg': rel } }],
      } as Circumstances).indicated;
    expect(at(330)[0].couldBe.length).toBeGreaterThan(0);
    expect(at(-30)).toEqual(at(330));
  });
});

describe('compliance', () => {
  it('stub: throws, an instant has none', () => {
    const e = evaluate({ self: { fact: sloop } });
    expect(() => e.compliance).toThrow(/over a track/);
  });
});

describe('the evaluation', () => {
  it('computes a reading once and keeps it', () => {
    const e = evaluate(circumstancesOf(crossing));
    expect(e.appraisal).toBe(e.appraisal);
    expect(e.signals).toBe(e.signals);
    expect(e.indicated).toBe(e.indicated);
  });

  it('without self: appraisal and signals read undefined, indicated reads', () => {
    const e = evaluate({ others: [{ detected: { sound: true }, fact: sloop }] });
    expect(e.appraisal).toBeUndefined();
    expect(e.signals).toBeUndefined();
    expect(e.indicated).toHaveLength(1);
  });

  it('serialises its readings, which a spread of getters would not', () => {
    const e = evaluate({ self: { fact: sloop } });
    expect(e).toBeInstanceOf(Evaluation);
    expect({ ...e }).toEqual({});
    expect(Object.keys(JSON.parse(JSON.stringify(e)))).toEqual([
      'appraisal',
      'signals',
      'indicated',
    ]);
  });

  it('hands opts to the delegates and checks the data stamp up front', () => {
    const data = applicabilityJson as unknown as ApplicabilityData;
    expect(evaluate({ self: { fact: sloop } }, { data }).signals?.colregs.source).toBe('caller');
    expect(() => evaluate({ self: { fact: sloop } }, { data, dataVersion: '0.0.1' })).toThrow(
      DataVersionMismatchError,
    );
  });
});

describe('validation, in evaluate() before any reading', () => {
  const other: CircumstancesVessel = { detected: { visual: true }, fact: sloop };
  const self = { id: 'self', fact: sloop };

  it.each<[string, () => unknown, RegExp]>([
    [
      'an unknown means',
      () => evaluate({ others: [{ ...other, detected: { sight: true } as never }] }),
      /unknown means 'sight'/,
    ],
    [
      'a detection that is not yes or no',
      () =>
        evaluate({
          self: { ...self, detected: { A: { visual: 'yes' } as never } },
          others: [{ id: 'A', fact: sloop }],
        }),
      /is yes or no/,
    ],
    [
      'a map key that names no vessel',
      () =>
        evaluate({
          self: { ...self, detected: { B: { visual: true } } },
          others: [{ id: 'A', fact: sloop }],
        }),
      /names 'B'/,
    ],
    [
      "an other's own map that names no vessel",
      () =>
        evaluate({
          self,
          others: [{ ...other, id: 'A', detected: { Z: { visual: true } } as never }],
        }),
      /names 'Z'/,
    ],
    [
      "self's detections of her given twice",
      () =>
        evaluate({
          self: { ...self, detected: { A: { visual: true } } },
          others: [{ ...other, id: 'A' }],
        }),
      /given twice/,
    ],
    [
      'two vessels with one id',
      () => evaluate({ self, others: [{ ...other, id: 'self' }] }),
      /another vessel's too/,
    ],
    [
      'a bearing on self, which is said from self',
      () => evaluate({ self: { ...self, bearing_deg: 10 } }),
      /said from self/,
    ],
    [
      'an inline set on self',
      () => evaluate({ self: { ...self, detected: { visual: true } } }),
      /map keyed by each other vessel's id/,
    ],
    ['self without a fact', () => evaluate({ self: { id: 'self' } }), /self.fact is required/],
    [
      'neither fact nor a note of her',
      () => evaluate({ others: [{ detected: { visual: true } }] }),
      /needs a fact, a note of her/,
    ],
    [
      'lights on a note heard',
      () =>
        evaluate({
          self: { ...self, observed: [{ means: 'sound', lights: ['light:masthead'] }] },
        }),
      /made out by visual only/,
    ],
    [
      'a signal on a note seen',
      () =>
        evaluate({
          self: {
            ...self,
            observed: [{ means: 'visual', signal: [{ element: 'sound:prolonged_blast' }] }],
          },
        }),
      /heard by sound only/,
    ],
    [
      'a light colregs does not name',
      () =>
        evaluate({
          self: { ...self, observed: [{ means: 'visual', lights: ['green-sidelight'] }] },
        }),
      /lights.json ids/,
    ],
    [
      'a note of a vessel not in the record',
      () => evaluate({ self: { ...self, observed: [{ means: 'radar', of: 'B' }] } }),
      /names 'B'/,
    ],
    [
      'a note inferred to be nobody',
      () => evaluate({ self: { ...self, observed: [{ means: 'sound', inferred: true }] } }),
      /needs an of/,
    ],
    [
      'a note by a means detections do not have',
      () => evaluate({ self: { ...self, observed: [{ means: 'assumed' as never }] } }),
      /means is one of/,
    ],
    [
      'a note that says a means the written detections say no to',
      () =>
        evaluate({
          self: {
            ...self,
            detected: { A: { visual: false } },
            observed: [{ means: 'visual', of: 'A' }],
          },
          others: [{ id: 'A', fact: sloop }],
        }),
      /visual is no, but self\.observed\[0\] says visual/,
    ],
    [
      'a note key observing does not read',
      () =>
        evaluate({
          self: { ...self, observed: [{ means: 'radar', trend: 'closing' } as never] },
        }),
      /unknown circumstances\.self\.observed\[0\] key 'trend'/,
    ],
    [
      'in_sight on geo, which detected already says',
      () => evaluate({ others: [{ ...other, geo: { 'geo:in_sight': true } as never }] }),
      /say it with detected/,
    ],
    [
      "a mistyped fact key on an other, on the operations' terms",
      () =>
        evaluate({
          others: [{ detected: { visual: true }, fact: { propulsion: 'sail' } as never }],
        }),
      /did you mean 'fact:propulsion'/,
    ],
    [
      'a mistyped condition',
      () => evaluate({ self: { fact: sloop }, conditions: { narrow_channel: true } as never }),
      /did you mean 'env:narrow_channel'/,
    ],
    ['others not a list', () => evaluate({ others: other as never }), /must be a list/],
    [
      'geo not an object',
      () => evaluate({ others: [{ ...other, geo: 'x' as never }] }),
      /geo must be an object/,
    ],
    [
      'a mistyped geo key, which is never dropped',
      () => evaluate({ others: [{ ...other, geo: { cpa_m: 3 } as never }] }),
      /did you mean 'geo:cpa_m'/,
    ],
  ])('%s throws', (_name, call, message) => {
    expect(call).toThrow(message);
  });

  it.each<[string, Circumstances]>([
    ['an other with no detected', { self: { fact: sloop }, others: [{ fact: sloop }] }],
    [
      'an other whose only detected is her own, of self',
      {
        self: { id: 'self', fact: sloop },
        others: [{ id: 'A', fact: sloop, detected: { self: { visual: true } } }],
      },
    ],
    [
      'an empty detected on an other, which is an empty map',
      { self: { id: 'self', fact: sloop }, others: [{ id: 'A', fact: sloop, detected: {} }] },
    ],
    [
      'an other whose only detected is her own, of a vessel with no id',
      {
        self: { fact: sloop },
        others: [
          { id: 'A', fact: sloop, detected: { B: { visual: true } } },
          { id: 'B', fact: sloop, detected: { radar: true } },
        ],
      },
    ],
  ])('%s is accepted: self’s detection of her is unsaid', (_name, c) => {
    expect(() => evaluate(c).appraisal).not.toThrow();
  });

  it('a fact and a note of her may coexist', () => {
    expect(() =>
      evaluate({
        self: { ...self, observed: [{ means: 'visual', of: 'A', lights: ['light:masthead'] }] },
        others: [{ id: 'A', fact: sloop }],
      }),
    ).not.toThrow();
  });

  it('an other whose only detection is her own of self is in sight, by Rule 3(k)', () => {
    const { indicated } = evaluate({
      self,
      others: [{ id: 'A', fact: sloop, detected: { self: { visual: true } } }],
    });
    expect(indicated[0].inSight).toBe(true);
  });
});
