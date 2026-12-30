// The model checker's two-vessel counterexamples (research/tla/traces.json),
// replayed through the engine: the encounter type and the roles at every
// state, and the Rule 13(d)/16/17 phases over the window.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { expected, traceOf, type Fixture } from '../research/tla/concretise.js';
import { parseTrace, parseValue } from '../research/tla/tlc-values.js';
import { evaluateCircumstances, evaluateCompliance } from '../src/index';

const TLA = join(dirname(fileURLToPath(import.meta.url)), '../research/tla');
const read = (name: string) => JSON.parse(readFileSync(join(TLA, name), 'utf8'));
const { fixtures } = read('traces.json') as { fixtures: Fixture[] };
const expectations = read('expectations.json') as {
  reach: string[];
  runs: { name: string; violated: string[] }[];
};

describe('model checker traces', () => {
  it('cover every check expected to fail, and no other', () => {
    const want = expectations.runs.flatMap((r) =>
      (r.name === 'base' ? expectations.reach : r.violated).map((c) => `${r.name}: ${c}`),
    );
    const have = fixtures.flatMap((f) => f.checks.map((c) => `${f.run}: ${c}`));
    expect(have.sort()).toEqual(want.sort());
  });

  describe.each(fixtures)('$name', (f) => {
    it('is what its states make', () => {
      expect(f.trace).toEqual(traceOf(f.states));
      const { expect: want, gap, expect_when_modelled } = f;
      expect({ expect: want, gap, expect_when_modelled }).toEqual(expected(f.states));
    });

    it('evaluateCircumstances agrees with the spec at every state', () => {
      const got = f.trace.samples.map(({ situation }) => {
        const r = evaluateCircumstances(situation);
        const role = (roles: { role: string }[]) => roles.map((x) => x.role);
        return {
          situation: r.situation ?? null,
          self: role(r.roles.self),
          other: role(r.roles.other),
        };
      });
      expect(got).toEqual(
        f.expect.samples.map(({ situation, roles }) => ({
          situation,
          self: roles.self ? [roles.self] : [],
          other: roles.other ? [roles.other] : [],
        })),
      );
    });

    it('evaluateCompliance reads the phases', () => {
      const r = evaluateCompliance(f.trace);
      expect(r.phases).toEqual(f.expect.phases);
      expect(r.window.samples).toBe(f.states.length);
    });
  });
});

describe('TLC values', () => {
  it('reads each kind of value', () => {
    expect(parseValue('[k |-> "over", by |-> {a}]')).toEqual({ k: 'over', by: ['a'] });
    expect(parseValue('(a :> TRUE @@ b :> 2)')).toEqual({ a: true, b: 2 });
    expect(parseValue('{}')).toEqual([]);
  });

  it('refuses what it cannot read whole', () => {
    for (const bad of ['{a', 'a b', '<<1, 2>>', '(a :> TRUE'])
      expect(() => parseValue(bad), bad).toThrow();
  });

  it('reads the states out of a log, a value over two lines included', () => {
    const log = [
      'Error: The behavior up to this point is:',
      'State 1: <Initial predicate>',
      '/\\ age = 0',
      '/\\ geo = [k |-> "clear",',
      '  by |-> {}]',
      '',
      'State 2: <Env line 1, col 1 to line 2, col 2 of module TwoVessel>',
      '/\\ age = 1',
      '/\\ geo = [k |-> "head", by |-> {}]',
      '',
      '12 states generated',
    ].join('\n');
    expect(parseTrace(log)).toEqual([
      { age: 0, geo: { k: 'clear', by: [] } },
      { age: 1, geo: { k: 'head', by: [] } },
    ]);
  });
});
