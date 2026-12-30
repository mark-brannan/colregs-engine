// Checks ThreeVessels.als with Alloy, then holds its give-way cycles against
// the catalogue in research/multivessel/findings/, one CYC-nn.json per class.
//
//   npm run alloy                 # everything, one solver process
//   npm run alloy -- --only=CYC   # commands whose name starts with CYC
//
// The model is finite, three vessels with every field an enumeration, so an
// UNSAT answer is exhaustive. This file appends to a copy of the model:
//
//   NoOtherCycle   no cycle outside the catalogue, over the walk's kinds
//   CYC_nn         that class has a scene
//   NoOtherSail    no cycle outside the catalogue and SAIL_nn, over all kinds
//   SAIL_nn        a class needing a vessel fishing, restricted or not under
//                  command to be under sail, a kind the walk does not take
//
// Alloy is $ALLOY_JAR, else research/alloy/.tools/alloy.jar; the README says
// how to fetch it. Exits 1 on any disagreement, 2 when Alloy cannot run, 3
// when it outlasts the cap. Not wired into `npm test`.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FINDINGS = join(HERE, '..', 'multivessel', 'findings');
const RUN_TIMEOUT_MS = 120_000; // measured at 94 to 109 s; see README
const SCOPE = 'for 3 but 8 Int';

/** The cycle classes the catalogue lacks because no vessel in the walk is
 * both under sail and fishing, restricted or not under command. */
const UNDER_SAIL = [
  ...['R18a_i', 'R18a_ii', 'R18a_iii', 'R18b_i', 'R18b_ii', 'R18b_iii', 'R18c_i', 'R18c_ii'].map(
    (last) => ['R12a_i', 'R13a', last],
  ),
  ['R12a_i', 'R18c_i', 'R13a'],
  ['R12a_i', 'R18c_ii', 'R13a'],
].map((arcs, i) => ({ name: `SAIL_${String(i + 1).padStart(2, '0')}`, arcs }));

interface CycleClass {
  name: string;
  arcs: string[];
}
interface CatalogueRow {
  id: string;
  cycle: string;
}

/** `rule:18a_iv` is `R18a_iv` in the model; 15(a) has one ordering entry. */
function atom(entry: string): string {
  return entry === 'rule:15a:keep_out_of_the_way' ? 'R15a' : entry.replace(/^rule:/, 'R');
}

const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length) ?? '';
const jar = process.env.ALLOY_JAR ?? join(HERE, '.tools', 'alloy.jar');
if (!existsSync(jar)) {
  console.error(
    `Alloy not found at ${jar}: set ALLOY_JAR, or fetch it as research/alloy/README.md says.`,
  );
  process.exit(2);
}

const model = readFileSync(join(HERE, 'ThreeVessels.als'), 'utf8');
const catalogue = readdirSync(FINDINGS)
  .filter((f) => /^CYC-\d+\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(FINDINGS, f), 'utf8')) as CatalogueRow)
  .map(({ id, cycle }) => ({ name: id.replace('-', '_'), arcs: cycle.split(' > ').map(atom) }));

/** A predicate true of the cycles in `classes`. The model names a cycle from
 * A's arc and the catalogue from a fixed one, so all three starts count. */
function anyOf(name: string, classes: CycleClass[]): string {
  const starts = classes.flatMap(({ arcs: [p, q, r] }) => [
    [p, q, r],
    [q, r, p],
    [r, p, q],
  ]);
  return `pred ${name} {\n${starts.map((arcs) => `  cycleBy[${arcs.join(', ')}]`).join(' or\n')}\n}`;
}
const appended = [
  anyOf('catalogued', catalogue),
  anyOf('underSail', UNDER_SAIL),
  'assert NoOtherCycle { walkedKinds and cycle implies catalogued }',
  'assert NoOtherSail { cycle implies catalogued or underSail }',
  `check NoOtherCycle ${SCOPE}`,
  `check NoOtherSail ${SCOPE}`,
  ...catalogue.map(
    ({ name, arcs }) => `run ${name} { walkedKinds and cycleBy[${arcs.join(', ')}] } ${SCOPE}`,
  ),
  ...UNDER_SAIL.map(({ name, arcs }) => `run ${name} { cycleBy[${arcs.join(', ')}] } ${SCOPE}`),
].join('\n');
const source = `${model}\n${appended}\n`;

/** A check passes with no counterexample, a run with an instance. */
const commands = [...source.matchAll(/^(check|run) (\w+)/gm)]
  .map(([, kind, name]) => ({ name, expected: kind === 'check' ? 'UNSAT' : 'SAT' }))
  .filter(({ name }) => name.startsWith(only));
if (commands.length === 0) {
  console.error(`no command starts with ${only}`);
  process.exit(2);
}

const dir = mkdtempSync(join(tmpdir(), 'alloy-'));
const start = Date.now();
let log: string;
let timedOut: boolean;
try {
  const file = join(dir, 'ThreeVessels.als');
  writeFileSync(file, source);
  const args = ['-Xmx2g', '-jar', jar, 'exec', '-c', `${only}*`, '-t', 'none'];
  const alloy = spawnSync('java', [...args, '-o', join(dir, 'out'), file], {
    encoding: 'utf8',
    timeout: RUN_TIMEOUT_MS,
  });
  timedOut = (alloy.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  log = `${alloy.stdout ?? ''}${alloy.stderr ?? ''}${alloy.error?.message ?? ''}`;
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const answers = new Map(
  [...log.matchAll(/^\d+\. +(?:check|run) +(\w+) .*\b(UNSAT|SAT)\b/gm)].map((m) => [m[1], m[2]]),
);
let failed = 0;
let unanswered = 0;
for (const { name, expected } of commands) {
  const got = answers.get(name);
  if (got === undefined) unanswered++;
  else if (got !== expected) failed++;
  if (got !== expected)
    console.log(`FAIL ${name}: expected ${expected}, got ${got ?? 'no answer'}`);
}
const seconds = Math.round((Date.now() - start) / 1000);
console.log(
  `${commands.length - failed - unanswered} of ${commands.length} commands as expected, ` +
    `${catalogue.length} catalogued cycle classes, ${seconds} s`,
);
if (timedOut) console.log(`timed out after ${RUN_TIMEOUT_MS / 1000} s: rerun on a quieter machine`);
else if (unanswered > 0) console.log(log.split('\n').slice(-15).join('\n'));
process.exit(failed > 0 ? 1 : timedOut ? 3 : unanswered > 0 ? 2 : 0);
