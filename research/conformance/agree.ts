// Checks that the engines in other languages answer as the TypeScript one
// does: a sample spread over both fact spaces goes through every reading of
// `evaluate(circumstances)` they share, and any difference in the whole
// answer fails. A language joins by adding one entry to ENGINES.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';

import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };

import { evaluate, type Circumstances } from '../../src/index.js';
import type { ApplicabilityData } from '../../src/types.js';
import { circumstancesOf } from './circumstances-of.js';
import { overrideClusters, sampleSituations } from './enumerate-situation.js';
import { extractAxes, sampleRecords } from './enumerate.js';
import { parsePositiveIntFlag } from './flags.js';
import { encounterEntries } from './walk-encounter.js';
import { displayEntries, jurisdictions } from './walk.js';

/** Each engine's command, run from the repository root with the path of the
 * colregs package as its last argument. It reads one `Question` per line and
 * writes one answer per line, in order. */
const ENGINES: Record<string, string[]> = {
  python: ['python', 'research/conformance/answer.py'],
};

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const COLREGS = dirname(createRequire(import.meta.url).resolve('colregs/package.json'));
/** How many differing answers, and differences in each, are printed. */
const SHOWN = 3;
/** Second spellings only the TypeScript answer carries; colregs' schema marks
 * them deprecated and optional. */
const DEPRECATED = ['sourceEntry', 'optionalAdditions'];

interface Question {
  circumstances: Circumstances;
  jurisdiction: string;
}

function* questions(n: number): Generator<Question> {
  const data = applicabilityJson as unknown as ApplicabilityData;
  for (const jurisdiction of jurisdictions) {
    for (const fact of sampleRecords(extractAxes(data).axes, n)) {
      yield { circumstances: { self: { fact } }, jurisdiction };
    }
    for (const situation of sampleSituations(overrideClusters(data), n)) {
      yield { circumstances: circumstancesOf(situation), jurisdiction };
    }
  }
}

/** Every path at which two JSON values part, with both values there. */
function* differences(ours: unknown, theirs: unknown, path = ''): Generator<string> {
  if (isDeepStrictEqual(ours, theirs)) return;
  const nested = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  if (nested(ours) && nested(theirs) && Array.isArray(ours) === Array.isArray(theirs)) {
    for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
      yield* differences(ours[key], theirs[key], `${path}/${key}`);
    }
    return;
  }
  yield `${path}: TypeScript ${JSON.stringify(ours)}, not ${JSON.stringify(theirs)}`;
}

/** Whether `engine` answers every question as this one does. */
async function agrees(engine: string, n: number): Promise<boolean> {
  const [command, ...args] = ENGINES[engine];
  const child = spawn(command, [...args, COLREGS], {
    cwd: ROOT,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const closed = once(child, 'close');
  const unanswered: Question[] = [];
  function* lines() {
    for (const question of questions(n)) {
      unanswered.push(question);
      yield `${JSON.stringify(question)}\n`;
    }
  }
  const allSent = pipeline(Readable.from(lines()), child.stdin).then(
    () => true,
    () => false, // The engine stopped reading; its exit is reported below.
  );

  const start = Date.now();
  const applied = new Set<string>();
  let answered = 0;
  let differing = 0;
  for await (const line of createInterface({ input: child.stdout })) {
    const question = unanswered.shift();
    if (question === undefined) throw new Error(`${engine} answered more than it was asked`);
    answered++;
    const { signals, appraisal } = evaluate(question.circumstances, {
      jurisdiction: question.jurisdiction,
    });
    signals?.applied.forEach((id) => applied.add(id));
    appraisal?.others.forEach((o) => o.evaluation?.applied.forEach((id) => applied.add(id)));

    const ours = JSON.stringify({ signals, appraisal }, (key, value) =>
      DEPRECATED.includes(key) ? undefined : value,
    );
    if (line === ours) continue;
    const found = [...differences(JSON.parse(ours), JSON.parse(line))];
    if (found.length === 0) continue; // The same values, written differently.
    if (++differing > SHOWN) continue;
    console.error(`\n${engine} differs on ${JSON.stringify(question)}`);
    for (const difference of found.slice(0, SHOWN)) console.error(`  ${difference}`);
  }

  const [code, signal] = await closed;
  const finished = (await allSent) && code === 0 && unanswered.length === 0 && answered > 0;
  if (!finished) {
    console.error(
      `\n${engine} stopped (${signal ?? `exit ${code}`}) after ${answered} answers, on`,
    );
    console.error(`  ${JSON.stringify(unanswered[0])}`);
  }
  const idle = [...displayEntries, ...encounterEntries].filter((e) => !applied.has(e.id));
  console.log(
    `${engine}: ${differing} of ${answered} answers differ; ` +
      `entries that never applied: ${idle.map((e) => e.id).join(', ') || 'none'}; ` +
      `${((Date.now() - start) / 1000).toFixed(1)} s`,
  );
  return finished && differing === 0;
}

const { values } = parseArgs({ options: { records: { type: 'string', default: '4000' } } });
const n = parsePositiveIntFlag('records', values.records);
for (const engine of Object.keys(ENGINES)) {
  if (!(await agrees(engine, n))) process.exitCode = 1;
}
