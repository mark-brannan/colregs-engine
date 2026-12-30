// One TLC pass over TwoVessel.tla or three-vessels/ThreeVessel.tla, or over a module that
// extends one, for run.ts and traces.ts. Each pass works in its own temporary
// directory, so TLC's state files and trace modules never land in the tree.

import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Readings = Record<string, string>;
export interface Run {
  name: string;
  set: Readings;
  violated: string[];
}
/** What one spec is checked for: an expectations file, and the folder it is in. */
export interface Model {
  dir: string;
  spec: string;
  vessels: string[];
  tlc: string;
  base: Readings;
  invariants: string[];
  properties: string[];
  reach: string[];
  runs: Run[];
}

const HERE = dirname(fileURLToPath(import.meta.url));
export const RUN_TIMEOUT_MS = 203_000; // the slowest measured pass (`trigger-free`, 203 s); see README

const read = (dir: string): Model => ({
  ...(JSON.parse(readFileSync(join(dir, 'expectations.json'), 'utf8')) as Omit<Model, 'dir'>),
  dir,
});
export const twoVessels = read(HERE);
export const threeVessels = read(join(HERE, 'three-vessels'));

const jar = process.env.TLA2TOOLS ?? join(HERE, '.tools', 'tla2tools.jar');

function config(model: Model, readings: Readings, checks: string[], module: string): string {
  const constants = Object.entries(readings).map(([k, v]) => `  ${k} = "${v}"`);
  const invariants = checks.filter((c) => !model.properties.includes(c));
  const properties = checks.filter((c) => model.properties.includes(c));
  return [
    `SPECIFICATION ${module === model.spec ? 'Spec' : 'TraceSpec'}`,
    'CONSTANTS',
    `  V = {${model.vessels.join(', ')}}`,
    ...constants,
    'SYMMETRY Mirror',
    ...(invariants.length ? ['INVARIANTS', ...invariants.map((i) => `  ${i}`)] : []),
    ...(properties.length ? ['PROPERTIES', ...properties.map((p) => `  ${p}`)] : []),
    'CHECK_DEADLOCK FALSE',
    '',
  ].join('\n');
}

export interface Outcome {
  violated: Set<string>;
  complete: boolean;
  distinct: string;
  seconds: number;
  timedOut: boolean;
  log: string;
}

export function check(
  model: Model,
  readings: Readings,
  checks: string[],
  module = model.spec,
): Outcome {
  const dir = mkdtempSync(join(tmpdir(), 'tla-'));
  try {
    for (const m of new Set([model.spec, module]))
      copyFileSync(join(model.dir, `${m}.tla`), join(dir, `${m}.tla`));
    writeFileSync(join(dir, `${module}.cfg`), config(model, readings, checks, module));
    const start = Date.now();
    const tlc = spawnSync(
      'java',
      [
        '-Xmx1g',
        '-XX:+UseParallelGC',
        `-Djava.io.tmpdir=${dir}`, // where TLC unpacks its standard modules
        '-cp',
        jar,
        'tlc2.TLC',
        '-workers',
        '1',
        '-metadir',
        join(dir, 'states'),
        '-config',
        `${module}.cfg`,
        `${module}.tla`,
      ],
      { cwd: dir, encoding: 'utf8', timeout: RUN_TIMEOUT_MS, maxBuffer: 256 * 1024 * 1024 },
    );
    const reason = tlc.error ? `\n${tlc.error.message}\n` : '';
    const log = `${tlc.stdout ?? ''}${tlc.stderr ?? ''}${reason}`;
    const violated = new Set(
      [...log.matchAll(/(?:Invariant|Action property) (\w+) is violated/g)].map((m) => m[1]),
    );
    const distinct = [...log.matchAll(/([\d,]+) distinct states found/g)].pop()?.[1] ?? '?';
    return {
      violated,
      complete: [...log.matchAll(/([\d,]+) states left on queue/g)].pop()?.[1] === '0',
      distinct,
      seconds: Math.round((Date.now() - start) / 1000),
      timedOut: (tlc.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT',
      log,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Exits 2 when TLC is not where the README says to put it. */
export function requireTlc(): void {
  if (!existsSync(jar)) {
    console.error(
      `TLC not found at ${jar}: set TLA2TOOLS, or fetch it as research/tla/README.md says.`,
    );
    process.exit(2);
  }
}
