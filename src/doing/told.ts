// Trial, told: the caller states what self is doing, and the signals reading
// says which signal that brings. Nothing is inferred from a track. With no
// manoeuvre stated it says what it cannot tell. The rival is answered.ts.

import type { EvaluateOptions } from '../evaluate.js';
import type { RuleId } from '../types.js';
import {
  evaluate,
  type Appraisal,
  type Circumstances,
  type CircumstancesVessel,
} from '../unified.js';
import { MANOEUVRES, ownSignals, signalsWhile, type Signals } from './sound.js';

/** Circumstances in which self may say since when she has been doing it. */
export interface CircumstancesTold extends Circumstances {
  self?: CircumstancesVessel & { act_from?: string };
}

export interface Told {
  appraisal?: Appraisal;
  signals?: Signals & {
    /** `act_from`, handed back: the instant the stated act holds from. */
    from?: string;
    /** The entries an unstated manoeuvre would bring, so not known either way. */
    cannotTell?: RuleId[];
  };
}

export function told(c: CircumstancesTold, opts: EvaluateOptions = {}): Told {
  const { appraisal, signals } = evaluate(c, opts);
  if (c.self === undefined || signals === undefined) return {};
  const act = c.self.act ?? {};
  const reading: NonNullable<Told['signals']> = {
    ...signals,
    soundAndLight: [...ownSignals(signals, opts), ...signalsWhile(act, c, opts)],
  };
  if (c.self.act_from !== undefined) reading.from = c.self.act_from;
  if (act['act:alter_course'] === undefined && act['act:astern_propulsion'] === undefined) {
    const unstated = Object.values(MANOEUVRES).flatMap((m) => signalsWhile(m, c, opts));
    if (unstated.length > 0) reading.cannotTell = unstated.map((s) => s.by);
  }
  return { appraisal, signals: reading };
}
