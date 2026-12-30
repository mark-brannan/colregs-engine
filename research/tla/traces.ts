// Writes TLC's counterexamples as fixtures: to TwoVessel.tla in traces.json,
// for evaluateCompliance, which test/tla-traces.test.ts replays, and to
// ThreeVessel.tla in three-vessel-traces.json, each state with the vessels
// placed, which test/tla-three-traces.test.ts replays.
//
//   npm run tla:traces
//
// One pass per check the expectations files expect to fail: each run's
// `violated`, and the `reach` checks under base. TLC ends each at its first
// counterexample, in seconds, and on one worker finds the same one every
// time. A run's checks that share a counterexample share a fixture. Needs
// TLC, as run.ts does; exits 1 when a check has no counterexample.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { format, resolveConfig } from 'prettier';

import { expected, traceOf, type Fixture, type State } from './concretise.js';
import { bearingIntervals, geometries } from '../multivessel/scene.js';
import {
  stillOf,
  type Fixture as ThreeFixture,
  type State as ThreeState,
} from './concretise-three.js';
import { HERE, check, requireTlc, threeVessels, twoVessels, type Model } from './tlc.js';
import { parseTrace } from './tlc-values.js';

requireTlc();

interface Found {
  run: string;
  checks: string[];
  states: unknown[];
}

function counterexamples(model: Model): Found[] {
  return model.runs.flatMap((run) => {
    const found = new Map<string, Found>();
    const base = Object.keys(run.set).length === 0;
    for (const name of [...run.violated, ...(base ? model.reach : [])]) {
      const got = check(model, { ...model.base, ...run.set }, [name], `${model.spec}Trace`);
      if (!got.violated.has(name)) {
        console.error(`${run.name}: ${name} has no counterexample\n${got.log.slice(-2000)}`);
        process.exit(1);
      }
      const states = parseTrace(got.log);
      console.log(`${run.name}: ${name}, ${states.length} states, ${got.seconds} s`);
      const key = JSON.stringify(states);
      const same = found.get(key);
      if (same) same.checks.push(name);
      else found.set(key, { run: run.name, checks: [name], states });
    }
    return [...found.values()];
  });
}

async function write(file: string, model: Model, fixtures: unknown[]): Promise<void> {
  const out = join(HERE, file);
  const text = JSON.stringify({
    note: 'Written by `npm run tla:traces`; README.md says how a state becomes a Situation. Do not edit by hand.',
    tlc: model.tlc,
    fixtures,
  });
  writeFileSync(out, await format(text, { ...(await resolveConfig(out)), parser: 'json' }));
  console.log(`${fixtures.length} fixtures written to ${out}`);
}

await write(
  'traces.json',
  twoVessels,
  counterexamples(twoVessels).map(({ run, checks, states }): Fixture => {
    const typed = states as State[];
    const name = `${run}: ${checks[0]}`;
    return { name, run, checks, states: typed, trace: traceOf(typed), ...expected(typed) };
  }),
);

const triangles = geometries(bearingIntervals());
await write(
  'three-vessel-traces.json',
  threeVessels,
  counterexamples(threeVessels).map(({ checks, states }): ThreeFixture => {
    const typed = states as ThreeState[];
    const stills = typed.map((s) => stillOf(s, triangles));
    return { name: checks[0], checks, states: typed, stills };
  }),
);
