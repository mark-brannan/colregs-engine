// Writes traces.json: TLC's counterexamples to TwoVessel.tla as
// evaluateCompliance fixtures, which test/tla-traces.test.ts replays.
//
//   npm run tla:traces
//
// One pass per check that expectations.json expects to fail: each run's
// `violated`, and the `reach` checks under base. TLC ends each at its first
// counterexample, in seconds, and on one worker finds the same one every
// time. A run's checks that share a counterexample share a fixture. Needs
// TLC, as run.ts does; exits 1 when a check has no counterexample.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { format, resolveConfig } from 'prettier';

import { expected, traceOf, type Fixture, type State } from './concretise.js';
import { HERE, check, expectations, requireTlc, type Readings } from './tlc.js';
import { parseTrace } from './tlc-values.js';

requireTlc();

const OUT = join(HERE, 'traces.json');

const fixtures: Fixture[] = [];
for (const run of expectations.runs) {
  const readings = { ...expectations.base, ...run.set } as Readings;
  const found = new Map<string, Fixture>();
  for (const name of run.name === 'base' ? expectations.reach : run.violated) {
    const got = check(readings, [name], 'TwoVesselTrace');
    if (!got.violated.has(name)) {
      console.error(`${run.name}: ${name} has no counterexample\n${got.log.slice(-2000)}`);
      process.exit(1);
    }
    const states = parseTrace(got.log) as unknown as State[];
    console.log(`${run.name}: ${name}, ${states.length} states, ${got.seconds} s`);
    const key = JSON.stringify(states);
    const same = found.get(key);
    if (same) same.checks.push(name);
    else
      found.set(key, {
        name: `${run.name}: ${name}`,
        run: run.name,
        checks: [name],
        states,
        trace: traceOf(states),
        ...expected(states),
      });
  }
  fixtures.push(...found.values());
}

const text = JSON.stringify({
  note: 'Written by `npm run tla:traces`; README.md says how a state becomes a Situation. Do not edit by hand.',
  tlc: expectations.tlc,
  fixtures,
});
writeFileSync(OUT, await format(text, { ...(await resolveConfig(OUT)), parser: 'json' }));
console.log(`${fixtures.length} fixtures written to ${OUT}`);
