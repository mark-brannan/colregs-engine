// Model-checks TwoVessel.tla with TLC under each reading in
// expectations.json and compares what fails against what is expected.
//
//   npm run tla                      # every run, in sequence
//   npm run tla -- --only=Q55-reset  # one run
//
// A run is base's readings with one changed. Every check outside the run's
// `violated` must hold over the whole state space, up to about 107k distinct
// states and 24 to 203 s on one worker; each check in it must have a
// counterexample, which TLC finds in seconds, and so must each `reach`
// check, under every reading. A TLC pass that outlasts
// 203 s is stopped and reported, not waited on.
//
// TLC is $TLA2TOOLS, else research/tla/.tools/tla2tools.jar; the README
// says how to fetch it. Exits 1 on any disagreement, 3 when the only trouble
// is a pass that timed out (reported as TIME, not FAIL). Not wired into
// `npm test`.

import {
  RUN_TIMEOUT_MS,
  check,
  expectations,
  requireTlc,
  type Outcome,
  type Readings,
} from './tlc.js';

const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);

requireTlc();

let failed = 0;
let timeouts = 0;

// A pass cut off by the cap with no violation found has shown nothing either
// way, so it is counted apart from a disagreement.
function report(ok: boolean, label: string, got: Outcome, expected: string): void {
  const timedOut = !ok && got.timedOut && got.violated.size === 0;
  if (timedOut) timeouts += 1;
  else if (!ok) failed += 1;
  console.log(
    `${ok ? 'ok  ' : timedOut ? 'TIME' : 'FAIL'} ${label.padEnd(40)} ${got.distinct.padStart(7)} states ` +
      `${String(got.seconds).padStart(4)} s  expected ${expected}, ` +
      (timedOut
        ? `timed out after ${RUN_TIMEOUT_MS / 1000} s`
        : `found ${[...got.violated].join(', ') || 'none violated'}`),
  );
  if (!ok && !timedOut) console.log(got.log.split('\n').slice(-15).join('\n'));
}

// Per run: one full pass over every check expected to hold, then one pass
// per expected violation, which TLC ends at its first counterexample.
const all = [...expectations.invariants, ...expectations.properties];
const runs = expectations.runs.filter((r) => !only || r.name === only);
if (runs.length === 0) {
  console.error(`no run named ${only}; runs: ${expectations.runs.map((r) => r.name).join(', ')}`);
  process.exit(2);
}
for (const run of runs) {
  const readings = { ...expectations.base, ...run.set } as Readings;
  const holding = all.filter((c) => !run.violated.includes(c));
  const full = check(readings, holding);
  const fullOk = full.complete && full.violated.size === 0;
  report(fullOk, `${run.name}: ${holding.length} checks`, full, 'all to hold');
  for (const name of [...run.violated, ...expectations.reach]) {
    const got = check(readings, [name]);
    const ok = got.violated.size === 1 && got.violated.has(name);
    report(ok, `${run.name}: ${name}`, got, 'a counterexample');
  }
}
process.exit(failed ? 1 : timeouts ? 3 : 0);
