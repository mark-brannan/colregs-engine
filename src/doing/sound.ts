// Part D for self: the sound and light signals the data's entries prescribe,
// read out of evaluateSignals for one vessel (Rules 34(e) and 35) and out of
// evaluate's appraisal for two (Rule 34(a) to (d)). Shared by the two trials
// beside it, told.ts and answered.ts; neither is exported from the package.

import type { EvaluateOptions } from '../evaluate.js';
import type { Acts } from '../generated/situation.js';
import type { DisplayEvaluation, Entry, Modality, RuleId } from '../types.js';
import { entryOf, evaluate, type Circumstances } from '../unified.js';

export interface SoundOrLightSignal {
  by: RuleId;
  cite: string;
  modality: Modality;
  signal: NonNullable<Entry['signal']>;
  /** Indices into `others` of the vessels in sight it answers to; absent for
   * a signal owed whether or not another vessel is there. */
  toward?: number[];
}

/** Parts C and D in one reading. */
export type Signals = DisplayEvaluation & { soundAndLight: SoundOrLightSignal[] };

function signalOf(
  id: RuleId,
  modality: Modality,
  opts: EvaluateOptions,
): SoundOrLightSignal | undefined {
  const entry = entryOf(id, opts);
  if (!entry?.signal?.length) return undefined;
  return { by: id, cite: entry.cite, modality, signal: entry.signal };
}

/** The signals among a display evaluation's entries, each once. */
export function ownSignals(d: DisplayEvaluation, opts: EvaluateOptions): SoundOrLightSignal[] {
  const ids = [...new Set(d.displays.flatMap((x) => x.entries))];
  return ids.flatMap((id) => signalOf(id, d.modalities[id], opts) ?? []);
}

/** The signals due toward the others were self doing `act`, whatever the
 * circumstances say she is doing. */
export function signalsWhile(
  act: Acts,
  c: Circumstances,
  opts: EvaluateOptions,
): SoundOrLightSignal[] {
  const { appraisal } = evaluate({ ...c, self: { ...c.self, act } }, opts);
  const found = new Map<RuleId, SoundOrLightSignal & { toward: number[] }>();
  (appraisal?.others ?? []).forEach((o, i) => {
    const evaluations = o.evaluation
      ? [o.evaluation]
      : (o.candidates ?? []).map((x) => x.evaluation);
    for (const e of evaluations) {
      const displaced = new Set(e.overridden.map((x) => x.id));
      for (const id of e.applied) {
        // The appraisal reads the one-vessel signals too; ownSignals has those.
        const two = entryOf(id, opts)?.subjects === 2 && !displaced.has(id);
        const s = two ? signalOf(id, e.modalities[id], opts) : undefined;
        if (s === undefined) continue;
        const had = found.get(id) ?? { ...s, toward: [] };
        if (!had.toward.includes(i)) had.toward.push(i);
        found.set(id, had);
      }
    }
  });
  return [...found.values()];
}

export type ManoeuvreAct = Pick<Acts, 'act:alter_course' | 'act:astern_propulsion'>;

/** The three manoeuvres Rule 34(a) gives a whistle signal. */
export const MANOEUVRES = {
  starboard: { 'act:alter_course': 'alter_course:starboard' },
  port: { 'act:alter_course': 'alter_course:port' },
  astern: { 'act:astern_propulsion': true },
} as const satisfies Record<string, ManoeuvreAct>;
