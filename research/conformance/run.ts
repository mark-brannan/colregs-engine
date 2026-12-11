// Conformance / consistency / coverage / traceability harness (issue #6
// ladder step 1-3, issue #1 Phase 0). One streaming pass over the
// partitioned fact space -- see enumerate.ts for how it's built, walk.ts
// for the per-record checks -- split across processes, then reduced.
// `USAGE` below is the CLI's one description; `--help` prints it. What a
// local --full walk costs is stated there and again in
// .languette/ask-first.json (the approval prompt), so a re-measure changes both.
//
// findings/ids.json is machine-written by this file and committed; nothing
// hand-edits it. See ids.ts for the allocation rules.

import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  readdirSync,
  rmSync,
  mkdtempSync,
  renameSync,
} from 'node:fs';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { availableParallelism, setPriority, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };
import fixturesJson from 'colregs/fixtures/applicability-fixtures.json' with { type: 'json' };
import rulesJson from 'colregs/data/rules.json' with { type: 'json' };
import triageJson from './findings/triage.json' with { type: 'json' };

import type { ApplicabilityData, FactRecord, RulesData } from '../../src/types.js';

import {
  extractAxes,
  totalRecords,
  formatAxisTable,
  shardCoverage,
  subShard,
  type Shard,
} from './enumerate.js';
import { referenceAppliedEntries } from './reference.js';
import { unresolvedCite } from './traceability.js';
import { describeEncounter, describeVessel } from './prose.js';
import {
  allocateIds,
  committedFindings,
  parseIdMap,
  serializeIdMap,
  type Finding,
  type IdMap,
} from './ids.js';
import { implausibleWalk } from './guards.js';
import { estimateSituations, overrideClusters } from './enumerate-situation.js';
import {
  ENCOUNTER_CHECK_PREFIX,
  encounterCoverageFindings,
  mergeEncounterTallies,
  walkEncounters,
  type EncounterFinding,
  type EncounterTally,
} from './walk-encounter.js';
import {
  byId,
  displayEntries,
  entries,
  findingKey,
  jurisdictions,
  mergeTallies,
  recordFinding,
  walkShard,
  type FindingGroup,
  type Tally,
} from './walk.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const FINDINGS_DIR = join(HERE, 'findings');
const REGISTER_PATH = join(FINDINGS_DIR, 'README.md');
const IDS_PATH = join(FINDINGS_DIR, 'ids.json');

const data = applicabilityJson as unknown as ApplicabilityData;
const rules = rulesJson as unknown as RulesData;

// The status ladder a human climbs by hand: candidate (found, unreviewed) ->
// agent-verified -> triaged -> human-reviewed -> landed. buildRegister() below owns
// every other column; this is the one thing a run must never overwrite, so
// it lives in its own hand-maintained file, keyed by the same
// `${check}::${groupKey}` identity the harness groups findings under (not
// by FIND-nn id, which is just a position in sorted order and shifts
// whenever a finding appears or disappears).
type TriageStatus = 'candidate' | 'agent-verified' | 'triaged' | 'human-reviewed' | 'landed';
interface TriageEntry {
  status: TriageStatus;
  note?: string;
}
const TRIAGE = triageJson as unknown as Record<string, TriageEntry>;

function triageFor(f: Pick<FindingGroup, 'check' | 'groupKey'>): {
  status: TriageStatus;
  note: string;
} {
  const entry = TRIAGE[findingKey(f)];
  return { status: entry?.status ?? 'candidate', note: entry?.note ?? '' };
}

// ---------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------
/** A one-core sample's rate times the estimated count. README.md and
 * .languette/ask-first.json say the same, so a re-measure changes all three. */
const PART_B_FULL_COST = '~2.0e8 situations, ~13 core-hours: ~1.6 h on 8 workers';
/** `--part-b --full` walks the space in this many pieces, kept as Part A's are. */
const PART_B_PIECES = 64;

const USAGE = `usage: npm run conformance -- [options]

  (none)               same as --sample=100000: ~55 s on one core
  --sample=N           Part A's first N records per jurisdiction, then
                       Part B's first N situations per cluster, in-process;
                       findings printed, register untouched
  --full               the whole fact space, then coverage and the
                       findings register
                       cost: ~759M records, ~46 min on 16 cores
                       walked in 1024 pieces, each kept on finishing, so
                       a rerun after a stop walks only what's missing;
                       with --shard=i/N (N divides 1024), that slice only
  --part-b             Part B alone: the situation space, one walk per
                       rel:overrides cluster; with --full, every cluster
                       whole, then coverage and the register
                       cost of --part-b --full: ${PART_B_FULL_COST}
                       walked in ${PART_B_PIECES} pieces, each kept on finishing,
                       as --full's are; --shard and --merge as below
  --jobs=N             worker processes for --full (default: half the
                       cores, at nice 10) or --shard (default: every core)
  --shard=i/N --out=f  walk shard i of N into tally f; no register
  --merge f ...        reduce shard tallies: coverage, traceability,
                       fixture replay, register

A stopped --full, or a --merge of tallies short of the whole space, prints
the counts and findings so far, marked partial, and writes no register.
  --help               this text

CI runs --sample on a pull request and a --shard matrix then one --merge
weekly.`;

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}

function flag(name: string): string | undefined {
  const i = args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  return args[i].includes('=') ? args[i].split('=').slice(1).join('=') : args[i + 1];
}

const full = args.includes('--full');
const partBOnly = args.includes('--part-b');
const shardArg = flag('shard');
const outArg = flag('out');
const jobsArg = flag('jobs');
const mergeIdx = args.indexOf('--merge');
const mergeFiles =
  mergeIdx >= 0 ? args.slice(mergeIdx + 1).filter((a) => !a.startsWith('--')) : undefined;
const DEFAULT_SAMPLE = 100_000;
const sampleArg = flag('sample');
// Anything short of an explicit --full, --shard or --merge is a sample.
const sampleSize =
  sampleArg !== undefined
    ? Number(sampleArg)
    : full || shardArg !== undefined || mergeFiles !== undefined
      ? undefined
      : DEFAULT_SAMPLE;

function parseShard(s: string | undefined): Shard {
  if (s === undefined) return { index: 0, of: 1 };
  const m = /^(\d+)\/(\d+)$/.exec(s);
  if (!m) throw new Error(`--shard wants i/N, got '${s}'`);
  return { index: Number(m[1]), of: Number(m[2]) };
}
const shard = parseShard(shardArg);
const jobs =
  jobsArg !== undefined
    ? Number(jobsArg)
    : full
      ? Math.max(1, Math.floor(availableParallelism() / 2))
      : shardArg !== undefined
        ? availableParallelism()
        : 1;
if (!Number.isInteger(jobs) || jobs < 1)
  throw new Error(`--jobs wants a positive integer, got '${jobsArg}'`);
// --full walks the space in PIECES parts; with --shard=i/N, only the N-th
// of them congruent to i, so N must divide PIECES.
const PIECES = 1024;
if (full && (sampleArg !== undefined || mergeFiles !== undefined))
  throw new Error('--full: drop --sample and --merge');
if (full && !partBOnly && PIECES % shard.of !== 0)
  throw new Error(`--full --shard=i/N needs N to divide ${PIECES}`);
if (full && partBOnly && shardArg !== undefined)
  throw new Error('--part-b --full walks every cluster; --shard is for its workers');
if (!full && shardArg !== undefined && outArg === undefined)
  throw new Error('--shard needs --out=<tally.json>');
// A sample walks the first N records in order, which only one process can do.
if (sampleSize !== undefined && jobs > 1)
  throw new Error('--sample runs in-process; --jobs is for --full or --shard');

// ---------------------------------------------------------------------
// Axis table / enumeration
// ---------------------------------------------------------------------
const { axes, undeclaredEnumValues } = extractAxes(data);
if (undeclaredEnumValues.length > 0) {
  console.error(
    'Predicates reference enum values not declared in facts.json:',
    undeclaredEnumValues,
  );
  process.exitCode = 1;
}

if (mergeFiles === undefined && !partBOnly) {
  console.log(formatAxisTable(axes));
  const fullTotal = totalRecords(axes);
  console.log(
    `total records: ${fullTotal} per jurisdiction (${jurisdictions.length} jurisdictions)` +
      (sampleSize !== undefined ? ` (sampling first ${Math.min(sampleSize, fullTotal)})` : '') +
      (shardArg !== undefined ? ` (shard ${shard.index}/${shard.of})` : '') +
      (jobs > 1 ? ` across ${jobs} processes` : ''),
  );
}

/** Live child processes, so a signal can stop every one of them. */
const children = new Set<ChildProcess>();

/** Runs this script again as a child for one sub-shard, returning its tally. */
function walkInChild<T = Tally>(sub: Shard, out: string, phase: string[] = []): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        ...process.execArgv,
        SELF,
        ...phase,
        `--shard=${sub.index}/${sub.of}`,
        `--out=${out}`,
        '--jobs=1',
      ],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    );
    children.add(child);
    // --full shares the machine; a CI leg has it to itself.
    if (full && child.pid !== undefined) setPriority(child.pid, 10);
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      children.delete(child);
      // A shard exits 1 on a conformance mismatch but still writes its
      // tally; the reduce below re-raises. Anything else is a crash.
      if (code !== 0 && code !== 1)
        return reject(new Error(`shard ${sub.index}/${sub.of} exited ${code ?? signal}`));
      if (!existsSync(out)) return reject(new Error(`shard ${sub.index}/${sub.of} wrote no tally`));
      resolve(JSON.parse(readFileSync(out, 'utf8')) as T);
    });
  });
}

async function walk(): Promise<Tally> {
  if (jobs === 1) return walkShard(axes, { shard, sample: sampleSize });
  const dir = mkdtempSync(join(tmpdir(), 'conformance-'));
  const tallies = await Promise.all(
    Array.from({ length: jobs }, (_, k) =>
      walkInChild(subShard(shard, k, jobs), join(dir, `shard-${k}.json`)),
    ),
  );
  rmSync(dir, { recursive: true, force: true });
  return mergeTallies(tallies);
}

// ---------------------------------------------------------------------
// --full: a pool of --jobs workers over PIECES pieces. Each finished piece
// keeps its tally under .runs/<key>/, so a rerun walks only what's missing.
// ---------------------------------------------------------------------
const RUNS_DIR = join(HERE, '.runs');

/** What a piece's tally depends on: the data, the axes, the code. Any
 * change gives a fresh key, so stale tallies are never merged. */
function runKey(): string {
  const git = (...a: string[]) => execFileSync('git', a, { cwd: HERE, encoding: 'utf8' });
  const h = createHash('sha256');
  h.update(readFileSync(createRequire(import.meta.url).resolve('colregs/data/applicability.json')));
  h.update(JSON.stringify(axes));
  h.update(git('rev-parse', 'HEAD'));
  // Uncommitted edits to the engine or the harness change tallies as much as a commit does.
  h.update(git('diff', 'HEAD', '--', ':(top)src', ':(top)research/conformance/*.ts'));
  return h.digest('hex').slice(0, 16);
}

function clock(ms: number): string {
  const s = Math.round(ms / 1000);
  const hms = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
  return (
    (hms[0] ? `${hms[0]}:` : '') +
    hms
      .slice(1)
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
  );
}

const resumeCommand = `npm run conformance -- ${args.join(' ')}`;

/**
 * Walks `pieces` on a pool of --jobs child processes, keeping each finished
 * tally under .runs/<key>/ so a rerun walks only what's missing. A stop or a
 * failed child reports what finished as partial and exits; otherwise the
 * merged tally comes back.
 */
async function walkPool<T extends { wallMs: number }>(opts: {
  pieces: Shard[];
  file: (p: Shard) => string;
  phase: string[];
  label: string;
  merge: (tallies: T[]) => T;
  partial: (t: T, what: string) => void;
}): Promise<T> {
  const { pieces } = opts;
  const key = runKey();
  const dir = join(RUNS_DIR, key);
  // A run under any other key is stale by construction.
  for (const name of existsSync(RUNS_DIR) ? readdirSync(RUNS_DIR) : []) {
    if (name !== key) rmSync(join(RUNS_DIR, name), { recursive: true, force: true });
  }
  mkdirSync(dir, { recursive: true });
  for (const name of readdirSync(dir)) if (name.endsWith('.tmp')) rmSync(join(dir, name));
  const piecePath = (p: Shard) => join(dir, opts.file(p));
  const todo = pieces.filter((p) => !existsSync(piecePath(p)));
  let done = pieces.length - todo.length;
  console.log(
    `\n${pieces.length} ${opts.label}, ` +
      `${done} already walked, in ${relative(process.cwd(), dir)}; ${todo.length} to walk on ${jobs} workers`,
  );

  let stopping: NodeJS.Signals | undefined;
  let failure: unknown;
  const stop = (signal: NodeJS.Signals) => {
    stopping ??= signal;
    for (const c of children) c.kill('SIGTERM');
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  const t0 = Date.now();
  let walked = 0;
  let next = 0;
  async function worker() {
    while (stopping === undefined && failure === undefined && next < todo.length) {
      const p = todo[next++];
      const tmp = `${piecePath(p)}.tmp`;
      try {
        await walkInChild<T>(p, tmp, opts.phase);
      } catch (e) {
        if (stopping === undefined && failure === undefined) {
          failure = e;
          for (const c of children) c.kill('SIGTERM');
        }
        return;
      }
      renameSync(tmp, piecePath(p));
      done++;
      walked++;
      const elapsed = Date.now() - t0;
      const eta = (elapsed / walked) * (pieces.length - done);
      console.log(`pieces ${done}/${pieces.length}  elapsed ${clock(elapsed)}  eta ${clock(eta)}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, worker));
  process.off('SIGINT', stop);
  process.off('SIGTERM', stop);

  const finished = pieces.filter((p) => existsSync(piecePath(p)));
  const t = opts.merge(finished.map((p) => JSON.parse(readFileSync(piecePath(p), 'utf8')) as T));
  t.wallMs = Date.now() - t0;

  if (stopping !== undefined || failure !== undefined) {
    if (failure !== undefined)
      console.error(`\n${failure instanceof Error ? failure.message : String(failure)}`);
    if (finished.length > 0) opts.partial(t, `${finished.length}/${pieces.length} pieces walked`);
    console.error(
      `\nstopped at ${finished.length}/${pieces.length} pieces; finished pieces kept. Resume with:\n  ${resumeCommand}`,
    );
    process.exit(stopping === 'SIGINT' ? 130 : stopping === 'SIGTERM' ? 143 : 1);
  }
  return t;
}

async function walkPieces(): Promise<void> {
  const parts = PIECES / shard.of;
  const t = await walkPool<Tally>({
    pieces: Array.from({ length: parts }, (_, k) => subShard(shard, k, parts)),
    file: (p) => `piece-${p.index}.json`,
    phase: [],
    label: `pieces of ${PIECES}${shard.of > 1 ? ` (shard ${shard.index}/${shard.of})` : ''}`,
    merge: mergeTallies,
    partial: reportPartial,
  });
  if (outArg !== undefined) writeFileSync(outArg, JSON.stringify(t));
  if (shard.of === 1) return reduce(t);
  printSummary(t);
  failOnMismatch(t);
}

function printSummary(t: Tally) {
  const recordsPerSec = t.n / (t.wallMs / 1000);
  console.log(
    `\nprocessed ${t.n} records in ${(t.wallMs / 1000).toFixed(1)}s wall (${recordsPerSec.toFixed(0)} rec/s)`,
  );
  console.log(`conformance failures (applied-set mismatch): ${t.conformanceFailures}`);
  console.log(
    `modality mismatches (same applied set, different modality): ${t.modalityMismatches}`,
  );
  console.log(`no-obligation records: ${t.noObligationCount}`);
  console.log(`  by fact:position: ${JSON.stringify(Object.entries(t.noObligationPositions))}`);
  console.log(`conflicting-shall records: ${t.conflictingObligationCount}`);
  console.log(`orphan-shall records: ${t.orphanShallCount}`);
  console.log(`unresolved-conditional records: ${t.unresolvedConditionalCount}`);
}

// ---------------------------------------------------------------------
// After the walk: coverage, traceability, fixture replay, the register.
// Only sound over the whole space -- a shard or a sample can't say an
// entry never fires -- so a --shard run stops before this.
// ---------------------------------------------------------------------
function coverageFindings(t: Tally) {
  const everApplied = new Set(t.everApplied);
  const neverFired = displayEntries.filter((e) => !everApplied.has(e.id));
  for (const e of neverFired) {
    recordFinding(
      t,
      'coverage-entry-never-fires',
      e.id,
      `entry ${e.id} never applies across the enumerated fact space`,
      [e.cite],
      {},
      -1,
    );
  }
  for (const e of displayEntries) {
    if (e.modality !== 'modality:conditional' || !e.modality_by) continue;
    const taken = new Set(t.modalityByBranchTaken[e.id] ?? []);
    for (let i = 0; i < e.modality_by.length; i++) {
      if (!taken.has(i)) {
        recordFinding(
          t,
          'coverage-modality-branch-dead',
          `${e.id}:${i}`,
          `entry ${e.id}'s modality_by[${i}] (-> ${e.modality_by[i].modality}) is never the first matching branch`,
          [e.cite],
          {},
          -1,
        );
      }
    }
  }
  const chosen = new Set(t.oneOfEverChosen);
  const allOneOfOptions = new Set<string>();
  for (const e of entries) {
    for (const ci of e['rel:conditional_includes'] ?? []) {
      for (const ref of ci.one_of ?? []) allOneOfOptions.add(ref);
    }
  }
  for (const ref of allOneOfOptions) {
    if (!chosen.has(ref) && !everApplied.has(ref)) {
      recordFinding(
        t,
        'coverage-one-of-option-dead',
        ref,
        `one_of option ${ref} is never chosen (neither self-applied nor selected via a one_of group) across the enumerated fact space`,
        [byId.get(ref)?.cite ?? ref],
        {},
        -1,
      );
    }
  }
  console.log(`never-fired entries: ${neverFired.map((e) => e.id).join(', ') || '(none)'}`);
}

function traceabilityFindings(t: Tally) {
  const unresolvedCites: { id: string; cite: string; missing: string[] }[] = [];
  for (const e of entries) {
    const missing = unresolvedCite(e.cite, rules, e.jurisdiction);
    if (missing.length > 0) {
      unresolvedCites.push({ id: e.id, cite: e.cite, missing });
      recordFinding(
        t,
        'traceability-unresolved-cite',
        e.id,
        `entry ${e.id}'s cite '${e.cite}' does not resolve to a paragraph in colregs data/rules.json (missing: ${missing.join(', ')})`,
        [e.cite],
        {},
        -1,
      );
    }
  }
  console.log(
    `unresolved cites: ${unresolvedCites.length === 0 ? '(none)' : JSON.stringify(unresolvedCites)}`,
  );
}

interface FixtureCase {
  name: string;
  facts: FactRecord;
  expect: string[];
  jurisdiction?: string;
}
function replayFixtures() {
  const fixtures = fixturesJson as unknown as { jurisdiction: string; cases: FixtureCase[] };
  let fixtureFailures = 0;
  for (const c of fixtures.cases) {
    const jurisdiction = c.jurisdiction ?? fixtures.jurisdiction;
    const got = referenceAppliedEntries(data, c.facts, jurisdiction).slice().sort();
    const want = [...c.expect].sort();
    if (got.join(',') !== want.join(',')) {
      fixtureFailures++;
      console.error(
        `reference evaluator fixture mismatch: ${c.name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
      );
    }
  }
  console.log(
    `fixture replay through reference.ts: ${fixtures.cases.length - fixtureFailures}/${fixtures.cases.length} pass`,
  );
}

function readIdMap(): IdMap | null {
  return existsSync(IDS_PATH) ? parseIdMap(readFileSync(IDS_PATH, 'utf8')) : null;
}

function sortAndNumber(t: Tally): { findings: Finding[]; map: IdMap } {
  return allocateIds(Object.values(t.findings), readIdMap());
}

/** Part B's checks share the register with Part A's; a run of one phase
 * carries the other's committed rows over unchanged. */
const isEncounterCheck = (check: string): boolean => check.startsWith(ENCOUNTER_CHECK_PREFIX);

/** This phase's findings numbered beside the other phase's committed ones,
 * or an abort when the walk is implausible against this phase's own. */
function numberWithCarried(
  own: FindingGroup[],
  walked: number,
  ownPhase: (check: string) => boolean,
): { findings: Finding[]; map: IdMap } {
  const carried = committedFindings(FINDINGS_DIR, (c) => !ownPhase(c));
  const committedOwn = committedFindings(FINDINGS_DIR, ownPhase).length;
  const implausible = implausibleWalk(walked, own.length, committedOwn);
  if (implausible) {
    console.error(
      `\nCONFORMANCE ABORTED: ${implausible}; research/conformance/findings/ left untouched.`,
    );
    process.exit(1);
  }
  return allocateIds([...own, ...carried], readIdMap());
}

// A ruling in triage.json for a (check, groupKey) that no longer matches any
// finding this run produced means the finding was fixed, renamed, or the
// harness stopped grouping it that way -- not that the ruling should be
// silently dropped. Flag it so a human decides whether to retire or move it.
function warnStaleTriage(findings: Finding[]) {
  const live = new Set(findings.map(findingKey));
  for (const key of Object.keys(TRIAGE)) {
    if (!live.has(key)) {
      console.error(
        `findings/triage.json has a ruling for '${key}' but no current finding matches it -- confirm whether it landed and retire the entry, or the check/groupKey changed and it needs re-keying.`,
      );
    }
  }
}

function buildRegister(findings: Finding[]): string {
  const header = `# Conformance findings register

Findings from \`npm run conformance\` (research/conformance/), the exhaustive
predicate-level check for [issue #6](https://github.com/mark-brannan/colregs-engine/issues/6)
(Phase 0 of [issue #1](https://github.com/mark-brannan/colregs-engine/issues/1)).

Status ladder: **candidate** (found by the harness, unreviewed) ->
**agent-verified** (a second agent pass confirmed it's real and not a
harness bug) -> **triaged** (an agent classified it and wrote the reason,
including "harness false positive"; a person has not yet ruled) ->
**human-reviewed** (a person ruled: data bug, genuine ambiguity, engine
bug, or harness bug) -> **landed** (fixed as a fixture, an ADR, or a
requirement change). A finding may skip agent-verified and go straight to
triaged when the agent's read is that the harness, not the data, is wrong.

Agents never edit colregs normatively; these are candidates for a human to
triage, not fixes.

Every column but the last two is regenerated by the run. **status** and
**triage note** come from [\`triage.json\`](triage.json), a hand-maintained
sidecar keyed by \`check::groupKey\` (not by \`FIND-nn\`, which is allocated
once from [\`ids.json\`](ids.json) and never reused) --
climb a finding up the ladder by editing that file and rerunning
\`npm run conformance -- --full\`, not by hand-editing this table, which the
next run overwrites.

| id | check | records | description | cites | status | triage note |
|---|---|---|---|---|---|---|
`;
  const rows = findings
    .map((f) => {
      const t = triageFor(f);
      const escape = (s: string) =>
        s
          .replace(/\\/g, '\\\\')
          .replace(/\|/g, '\\|')
          .replace(/\r\n?|\n/g, '<br>');
      return `| ${f.id} | ${f.check} | ${f.count} | ${escape(f.description)} | ${f.cites.join('; ') || '-'} | ${t.status} | ${t.note ? escape(t.note) : '-'} |`;
    })
    .join('\n');
  return header + rows + '\n';
}

/** Writes the register and fixtures; true if anything on disk changed. */
function writeRegister(findings: Finding[], map: IdMap): boolean {
  mkdirSync(FINDINGS_DIR, { recursive: true });
  let stale = false;
  const newIds = serializeIdMap(map);
  if (!existsSync(IDS_PATH) || readFileSync(IDS_PATH, 'utf8') !== newIds) stale = true;
  writeFileSync(IDS_PATH, newIds);
  const newRegister = buildRegister(findings);
  if (!existsSync(REGISTER_PATH) || readFileSync(REGISTER_PATH, 'utf8') !== newRegister)
    stale = true;
  writeFileSync(REGISTER_PATH, newRegister);
  for (const f of findings as (Finding & Pick<EncounterFinding, 'sampleSituation'>)[]) {
    const fixturePath = join(FINDINGS_DIR, `${f.id}.json`);
    const t = triageFor(f);
    // A Part B witness is a situation; a Part B coverage finding has none.
    const witness = isEncounterCheck(f.check)
      ? f.sampleSituation
        ? { situation: f.sampleSituation, prose: describeEncounter(f.sampleSituation) }
        : {}
      : { facts: f.sampleFacts, prose: describeVessel(f.sampleFacts) };
    const fixtureContent =
      JSON.stringify(
        {
          id: f.id,
          check: f.check,
          description: f.description,
          cites: f.cites,
          records: f.count,
          status: t.status,
          note: t.note || undefined,
          ...witness,
        },
        null,
        2,
      ) + '\n';
    if (!existsSync(fixturePath) || readFileSync(fixturePath, 'utf8') !== fixtureContent)
      stale = true;
    writeFileSync(fixturePath, fixtureContent);
  }
  // A finding that has gone away leaves its fixture behind; remove it, and
  // treat that as staleness too.
  const wanted = new Set(findings.map((f) => `${f.id}.json`));
  for (const name of readdirSync(FINDINGS_DIR)) {
    if (!/^FIND-\d+\.json$/.test(name) || wanted.has(name)) continue;
    rmSync(join(FINDINGS_DIR, name));
    stale = true;
  }
  return stale;
}

function failOnMismatch(t: Tally) {
  if (t.conformanceFailures > 0) {
    console.error(
      `\nCONFORMANCE FAILED: ${t.conformanceFailures} records where engine != reference.`,
    );
    process.exit(1);
  }
}

/** What an incomplete walk can say: its counts and the findings so far.
 * Coverage and the register need the whole space; neither is touched. */
function reportPartial(t: Tally, what: string) {
  console.log(`\nPARTIAL RESULTS: ${what}. Coverage and the register are not written.`);
  printSummary(t);
  const findings = Object.values(t.findings).sort((a, b) =>
    findingKey(a).localeCompare(findingKey(b)),
  );
  console.log(`\n${findings.length} distinct findings so far (partial)`);
  for (const f of findings) console.log(`  [${f.check}]  n=${f.count}  ${f.description}`);
}

/** The whole-space epilogue: everything after the walk. */
function reduce(t: Tally) {
  const coverage = shardCoverage(t.shards);
  if (!coverage.complete) {
    reportPartial(t, `the tallies cover ${coverage.detail}`);
    process.exit(1);
  }
  printSummary(t);
  coverageFindings(t);
  traceabilityFindings(t);
  replayFixtures();
  const partA = (c: string) => !isEncounterCheck(c);
  const { findings, map } = numberWithCarried(Object.values(t.findings), t.n, partA);
  warnStaleTriage(findings);
  const stale = writeRegister(findings, map);
  if (stale) {
    console.error(
      '\nfindings register was stale relative to this run: run `npm run conformance -- --full` and commit research/conformance/findings/.',
    );
  }
  const own = findings.filter((f) => partA(f.check));
  console.log(`\n${own.length} distinct Part A findings written to research/conformance/findings/`);
  for (const f of own) console.log(`  ${f.id}  [${f.check}]  n=${f.count}  ${f.description}`);
  failOnMismatch(t);
  if (stale) process.exit(1);
  console.log('\nconformance run complete.');
}

// ---------------------------------------------------------------------
// Part B: the situation space, one walk per rel:overrides cluster
// (enumerate-situation.ts overrideClusters, README "Part B"). Its findings
// are reported and registered; only a harness error fails the run.
// ---------------------------------------------------------------------
const clusters = overrideClusters(data);

function printClusters() {
  const estimate = clusters.reduce(
    (n, c) => n + Math.round(estimateSituations(c.data, c.axes, 20_000)),
    0,
  );
  const largest = clusters.reduce((a, c) => (c.ids.length > a.ids.length ? c : a));
  console.log(
    `\nPart B: ${clusters.length} rel:overrides clusters; the largest, ${largest.ids[0]}, ` +
      `holds ${largest.ids.length} entries over ${largest.axes.length} axes; ` +
      `~${estimate.toExponential(1)} situations in all (estimated)` +
      (sampleSize !== undefined ? ` (sampling first ${sampleSize} per cluster)` : ''),
  );
}

function printEncounterSummary(t: EncounterTally) {
  console.log(
    `\nprocessed ${t.n} situations in ${(t.wallMs / 1000).toFixed(1)}s wall ` +
      `(${(t.n / Math.max(t.wallMs / 1000, 0.001)).toFixed(0)} situations/s)`,
  );
  console.log(`harness errors: ${t.harnessErrors}`);
  console.log(`conformance, applied-set mismatches: ${t.appliedMismatches}`);
  console.log(`conformance, modality mismatches: ${t.modalityMismatches}`);
  console.log(`conformance, pooled-role mismatches: ${t.roleMismatches}`);
  console.log(`both vessels give-way: ${t.bothGiveWay}`);
  console.log(`both vessels stand-on: ${t.bothStandOn}`);
  console.log(`in sight, risk asserted, no role: ${t.unresolved}`);
}

function listEncounterFindings(findings: EncounterFinding[], what: string) {
  console.log(`\n${findings.length} distinct Part B findings ${what}`);
  for (const f of findings) console.log(`  [${f.check}]  n=${f.count}  ${f.description}`);
}

function failOnHarnessError(t: EncounterTally) {
  if (t.harnessErrors > 0) {
    console.error(`\nPART B HARNESS ERRORS: ${t.harnessErrors} situations could not be checked.`);
    process.exit(1);
  }
}

function reportEncounterPartial(t: EncounterTally, what: string) {
  printEncounterSummary(t);
  listEncounterFindings(Object.values(t.findings), 'so far (partial)');
  console.log(`\nPARTIAL RESULTS: ${what}. Coverage and the register are not written.`);
}

/** Part B's whole-space epilogue: coverage, then the register. Only sound
 * when the shards partition the space and every cluster was walked whole. */
function reduceEncounters(t: EncounterTally) {
  const coverage = shardCoverage(t.shards);
  const missing = clusters.filter((c) => !t.clustersComplete.includes(c.ids[0]));
  if (!coverage.complete || missing.length > 0) {
    reportEncounterPartial(
      t,
      coverage.complete
        ? `${missing.length} clusters not walked whole`
        : `the tallies cover ${coverage.detail}`,
    );
    process.exit(1);
  }
  printEncounterSummary(t);
  const never = encounterCoverageFindings(t);
  console.log(`never-fired entries: ${never.join(', ') || '(none)'}`);
  const { findings, map } = numberWithCarried(Object.values(t.findings), t.n, isEncounterCheck);
  warnStaleTriage(findings);
  const stale = writeRegister(findings, map);
  if (stale) {
    console.error(
      '\nfindings register was stale relative to this run: run `npm run conformance -- --part-b --full` and commit research/conformance/findings/.',
    );
  }
  const own = findings.filter((f) => isEncounterCheck(f.check));
  console.log(`\n${own.length} distinct Part B findings written to research/conformance/findings/`);
  for (const f of own) console.log(`  ${f.id}  [${f.check}]  n=${f.count}  ${f.description}`);
  failOnHarnessError(t);
  if (stale) process.exit(1);
  console.log('\nPart B run complete.');
}

async function partBWalk(): Promise<EncounterTally> {
  if (full) {
    return walkPool<EncounterTally>({
      pieces: Array.from({ length: PART_B_PIECES }, (_, k) => ({ index: k, of: PART_B_PIECES })),
      file: (p) => `part-b-piece-${p.index}.json`,
      phase: ['--part-b'],
      label: 'Part B pieces',
      merge: mergeEncounterTallies,
      partial: reportEncounterPartial,
    });
  }
  if (jobs === 1) {
    return walkEncounters(clusters, {
      sample: sampleSize,
      shard: shardArg !== undefined ? shard : undefined,
    });
  }
  const dir = mkdtempSync(join(tmpdir(), 'conformance-b-'));
  const tallies = await Promise.all(
    Array.from({ length: jobs }, (_, k) =>
      walkInChild<EncounterTally>(subShard(shard, k, jobs), join(dir, `shard-${k}.json`), [
        '--part-b',
      ]),
    ),
  );
  rmSync(dir, { recursive: true, force: true });
  return mergeEncounterTallies(tallies);
}

async function partB(): Promise<void> {
  if (mergeFiles !== undefined) {
    if (mergeFiles.length === 0) throw new Error('--merge wants one or more tally files');
    const tallies = mergeFiles.map((f) => JSON.parse(readFileSync(f, 'utf8')) as EncounterTally);
    console.log(`merging ${tallies.length} Part B shard tallies`);
    return reduceEncounters(mergeEncounterTallies(tallies));
  }
  if (shardArg === undefined) printClusters();
  const t = await partBWalk();
  if (shardArg !== undefined) {
    writeFileSync(outArg!, JSON.stringify(t));
    if (jobs > 1) printEncounterSummary(t);
    return failOnHarnessError(t);
  }
  if (full) return reduceEncounters(t);
  printEncounterSummary(t);
  const never = encounterCoverageFindings(t);
  console.log(`never-fired entries in this sample: ${never.join(', ') || '(none)'}`);
  listEncounterFindings(
    Object.values(t.findings),
    'in this sample run (register not written in --sample mode)',
  );
  failOnHarnessError(t);
}

// ---------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------
if (partBOnly) {
  await partB();
} else if (mergeFiles !== undefined) {
  if (mergeFiles.length === 0) throw new Error('--merge wants one or more tally files');
  const tallies = mergeFiles.map((f) => JSON.parse(readFileSync(f, 'utf8')) as Tally);
  console.log(`merging ${tallies.length} shard tallies`);
  reduce(mergeTallies(tallies));
} else if (full) {
  await walkPieces();
} else if (shardArg !== undefined) {
  const t = await walk();
  writeFileSync(outArg!, JSON.stringify(t));
  if (jobs > 1 || shard.of === 1) printSummary(t);
  failOnMismatch(t);
} else if (sampleSize !== undefined) {
  const t = await walk();
  printSummary(t);
  coverageFindings(t);
  traceabilityFindings(t);
  replayFixtures();
  const { findings } = sortAndNumber(t);
  console.log(
    `\n${findings.length} distinct findings in this sample run (register not written in --sample mode)`,
  );
  // Part B's sample rides every sample run, so the PR job checks both.
  await partB();
  failOnMismatch(t);
  console.log('\nconformance run complete.');
}
