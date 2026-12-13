// The three-vessel harness's command line: walks the scene space (walk.ts),
// prints the counts by verdict, and writes the cycle catalogue under
// findings/: the register, one CYC-nn.json witness per class, and ids.json.
// `USAGE` below is the CLI's one description, and says what each run costs.
//
// findings/ids.json is machine-written here and committed; a class keeps its
// id for good, so a number is never reused. findings/triage.json is the
// hand-maintained sidecar the register reads status and triage notes from.
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RESOLVED_DATA } from '../../src/evaluate.js';
import { placeOthers } from '../../src/others.js';
import { parsePositiveIntFlag } from '../conformance/flags.js';
import { BEARINGS, sceneVessels, scenePair, type Scene } from './scene.js';
import { VERDICTS } from './classify.js';
import {
  countScenes,
  sceneOf,
  sceneSpace,
  walkScenes,
  type CycleClass,
  type Tally,
} from './walk.js';

const FINDINGS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'findings');
const IDS_PATH = join(FINDINGS_DIR, 'ids.json');
const REGISTER_PATH = join(FINDINGS_DIR, 'README.md');
const TRIAGE_PATH = join(FINDINGS_DIR, 'triage.json');

/** The default stride. The sample's wall time is measured, the full walk's
 * is the sample's rate times its count; README.md states the same. */
const DEFAULT_EVERY = 10;
const SAMPLE_COST = '~15 s on one core';
const FULL_COST = '~8.7M scenes, ~2 min on one core';

const USAGE = `usage: npm run multivessel -- [options]

  (none)        same as --every=${DEFAULT_EVERY}: ${SAMPLE_COST}
  --every=N     every N-th scene of the walk, then the catalogue
  --full        every scene, then the catalogue: ${FULL_COST}
  --dry-run     walk and print; write nothing
  --help        this text

Each run rewrites findings/ from what it walked; the register's first lines
say which walk wrote it.`;

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
const everyArg = args.find((a) => a.startsWith('--every='));
if (args.includes('--full') && everyArg !== undefined) throw new Error('--full: drop --every');
const known = new Set(['--full', '--dry-run']);
for (const a of args) {
  if (!known.has(a) && !a.startsWith('--every='))
    throw new Error(`unknown option ${a}\n\n${USAGE}`);
}
const every = args.includes('--full')
  ? 1
  : everyArg !== undefined
    ? parsePositiveIntFlag('every', everyArg.slice('--every='.length))
    : DEFAULT_EVERY;

const started = Date.now();
const space = sceneSpace();
const total = countScenes(space);
console.log(
  `${space.geometries.length} geometries over ${space.intervals.length} bearing intervals ` +
    `(${space.intervals.map((i) => i.label).join(', ')}), ${space.kinds.length} kinds, ` +
    `${total} scenes; walking ${every === 1 ? 'every scene' : `1 in ${every}`}`,
);
const tally = walkScenes(space, every);
const seconds = Math.round((Date.now() - started) / 1000);

// ---------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------
console.log(`\n${tally.scenes} scenes walked in ${seconds} s (${tally.pinned} pinned)`);
for (const v of VERDICTS) console.log(`  ${v.padEnd(14)}${tally.verdicts[v]}`);
console.log(`\ncycle classes: ${tally.classes.size}`);
console.log('contradictory pairs, by the entries each way (top 10):');
for (const [k, n] of [...tally.contradictions].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
  console.log(`  ${String(n).padStart(8)}  ${k}`);
}

if (args.includes('--dry-run')) process.exit(0);

// ---------------------------------------------------------------------
// The catalogue
// ---------------------------------------------------------------------
interface IdMap {
  next: number;
  ids: Record<string, string>;
}

function readIds(): IdMap {
  if (!existsSync(IDS_PATH)) return { next: 1, ids: {} };
  return JSON.parse(readFileSync(IDS_PATH, 'utf8')) as IdMap;
}

const idNumber = (id: string) => Number(id.slice('CYC-'.length));

/** Ids for this walk's classes: a known class keeps its id, a new one takes
 * the next, in key order. */
function allocate(classes: CycleClass[], prev: IdMap): IdMap {
  const ids = { ...prev.ids };
  let next = prev.next;
  for (const c of [...classes].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))) {
    ids[c.key] ??= `CYC-${String(next++).padStart(2, '0')}`;
  }
  return { next, ids };
}

type Triage = Record<string, { status?: string; note?: string }>;
const triage: Triage = existsSync(TRIAGE_PATH)
  ? (JSON.parse(readFileSync(TRIAGE_PATH, 'utf8')) as Triage)
  : {};

const LABELS = ['A', 'B', 'C'];
const citeOf = new Map(RESOLVED_DATA.entries.map((e) => [e.id, e.cite as string]));

/** The witness relabelled so its cycle runs A > B > C > A. */
function relabelled(c: CycleClass): Scene {
  const scene = sceneOf(space, c.witness);
  const order = c.arcs.map((a) => a.from);
  return {
    in_sight: scene.in_sight,
    vessels: order.map((i) => scene.vessels[i]),
    geometry: {
      signature: [],
      positions: order.map((i) => scene.geometry.positions[i]),
      headings_deg: order.map((i) => scene.geometry.headings_deg[i]),
    },
  };
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const count = (n: number) => n.toLocaleString('en-GB');

function witnessOf(c: CycleClass) {
  const scene = relabelled(c);
  const vessels = sceneVessels(scene);
  const bearings: Record<string, number> = {};
  for (const [i, j] of BEARINGS) {
    const [placed] = placeOthers(vessels[i], [vessels[j]]);
    bearings[`${LABELS[j]} off ${LABELS[i]}`] = round1(placed.rel_bearing_deg);
  }
  const arcs = c.arcs.map((a, k) => ({
    from: LABELS[k],
    to: LABELS[(k + 1) % 3],
    entries: a.entries,
    cites: a.entries.map((e) => citeOf.get(e) ?? e),
    bearing_interval: a.bearing,
  }));
  const said = scene.vessels.map(
    (v, i) =>
      `${LABELS[i]}, ${v.kind.name}${v.overtaking ? ', overtaking latched' : ''}, ` +
      `heading ${round1(scene.geometry.headings_deg[i])}°`,
  );
  const bow = LABELS.map((from) => {
    const seen = LABELS.filter((to) => to !== from).map(
      (to) => `${to} ${bearings[`${to} off ${from}`]}°`,
    );
    return `off ${from}'s bow ${seen.join(', ')}`;
  });
  const yields = arcs.map(
    (a) => `${a.from} keeps out of the way of ${a.to} by ${a.cites.join(' and ')}`,
  );
  const prose = `${said.join('; ')}. Bearings ${bow.join('; ')}. ${yields.join('; ')}.`;
  return {
    arcs,
    kinds: Object.fromEntries(scene.vessels.map((v, i) => [LABELS[i], v.kind.name])),
    vessels: Object.fromEntries(vessels.map((v, i) => [LABELS[i], v])),
    pairs: Object.fromEntries(
      [
        [0, 1],
        [1, 2],
        [2, 0],
      ].map(([i, j]) => [`${LABELS[i]}-${LABELS[j]}`, scenePair(scene, i, j)]),
    ),
    bearings,
    prose,
  };
}

/** The paragraphs a class's arcs cite, in the order its key names them. */
function citesOf(c: CycleClass): string[] {
  const entries = c.key.split(' > ').flatMap((arc) => arc.split('+'));
  return [...new Set(entries.map((e) => citeOf.get(e) ?? e))];
}

/** A table cell: backslashes and pipes escaped, line breaks as `<br>`. */
function escape(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r\n?|\n/g, '<br>');
}

function register(classes: (CycleClass & { id: string })[], t: Tally): string {
  const walk =
    every === 1
      ? `the full walk, all ${count(total)} scenes`
      : `a sample, 1 in ${every} of ${count(total)} scenes (${count(t.scenes)} walked)`;
  const header = `# Three-vessel cycle catalogue

Candidate findings from \`npm run multivessel\` ([the harness](../README.md)),
written by ${walk}: one row per give-way cycle class, the
entries on its three arcs from a fixed start, each with a witness scene in
its \`CYC-nn.json\`. **scenes** counts the walked scenes in the class.

The status ladder, the \`triage.json\` sidecar and the never-reused ids work
as the [conformance register](../../conformance/findings/README.md) says;
here the sidecar is keyed by the cycle as the table writes it.

| id | cycle | scenes | cites | status | triage note |
|---|---|---|---|---|---|
`;
  const rows = classes.map((c) => {
    const t = triage[c.key] ?? {};
    const cites = citesOf(c);
    return `| ${c.id} | ${escape(c.key)} | ${c.scenes} | ${cites.join('; ')} | ${t.status ?? 'candidate'} | ${t.note ? escape(t.note) : '-'} |`;
  });
  return header + rows.join('\n') + '\n';
}

const map = allocate([...tally.classes.values()], readIds());
const classes = [...tally.classes.values()]
  .map((c) => ({ ...c, id: map.ids[c.key] }))
  .sort((a, b) => idNumber(a.id) - idNumber(b.id));

const sortedIds = Object.fromEntries(
  Object.entries(map.ids).sort(([, a], [, b]) => idNumber(a) - idNumber(b)),
);
writeFileSync(IDS_PATH, JSON.stringify({ next: map.next, ids: sortedIds }, null, 2) + '\n');
writeFileSync(REGISTER_PATH, register(classes, tally));
for (const c of classes) {
  const t = triage[c.key] ?? {};
  const fixture = {
    id: c.id,
    cycle: c.key,
    scenes: c.scenes,
    cites: citesOf(c),
    status: t.status ?? 'candidate',
    note: t.note,
    ...witnessOf(c),
  };
  writeFileSync(join(FINDINGS_DIR, `${c.id}.json`), JSON.stringify(fixture, null, 2) + '\n');
}
const wanted = new Set(classes.map((c) => `${c.id}.json`));
for (const name of readdirSync(FINDINGS_DIR)) {
  if (/^CYC-\d+\.json$/.test(name) && !wanted.has(name)) rmSync(join(FINDINGS_DIR, name));
}
console.log(`\nwrote ${classes.length} classes to research/multivessel/findings/`);
