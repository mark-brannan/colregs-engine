// Trial, answered: the appraisal lists, per other vessel, the manoeuvres the
// Rules authorize or require of self, each with the signal Rule 34 gives it.
// The caller states only an intention to overtake, an agreement or a doubt;
// a stated manoeuvre is named in `unread`. `authorized` is where "authorized
// or required by these Rules" is read. The rival is told.ts.

import type { EvaluateOptions } from '../evaluate.js';
import type { Acts } from '../generated/situation.js';
import type { CircumstancesEvaluation } from '../types.js';
import {
  entryOf,
  evaluate,
  viewOf,
  type Appraisal,
  type AppraisalOfOther,
  type Circumstances,
  type Detected,
} from '../unified.js';
import {
  MANOEUVRES,
  ownSignals,
  signalsWhile,
  type ManoeuvreAct,
  type Signals,
  type SoundOrLightSignal,
} from './sound.js';

type Name = keyof typeof MANOEUVRES;

export interface Manoeuvre {
  act: ManoeuvreAct;
  /** Rule 34(a)'s two words: required only where a paragraph names it. */
  is: 'required' | 'authorized';
  /** The paragraphs that authorize or require it. */
  by: string[];
  /** The paragraph whose condition must first be met. */
  once?: string;
  /** The paragraph that says to avoid it, so far as it can be avoided. */
  avoid?: string;
  signals: SoundOrLightSignal[];
}

export interface Answered {
  appraisal?: Omit<Appraisal, 'others'> & {
    others: (AppraisalOfOther & { manoeuvres: Manoeuvre[] })[];
  };
  signals?: Signals;
  /** Manoeuvres the caller stated, which this reading does not use. */
  unread?: (keyof ManoeuvreAct)[];
}

type Reading = Partial<Record<Name, Omit<Manoeuvre, 'act' | 'signals'>>>;

const KEEPS_CLEAR = ['role:give-way', 'role:shall-not-impede', 'role:keep-clear'];

function radarSays(c: Circumstances, i: number): boolean {
  const other = c.others![i];
  const keyed = c.self?.detected as Record<string, Detected> | undefined;
  return (
    (other.detected as Detected | undefined)?.radar === true ||
    (other.id !== undefined && keyed?.[other.id]?.radar === true) ||
    viewOf(c, i).notes.some((n) => n.entry.means === 'radar')
  );
}

/** Rule 19(d): avoiding action for a vessel detected by radar alone, and the
 * alterations of course (i) and (ii) say to avoid. */
function outOfSight(c: Circumstances, i: number): Reading {
  const { selfBearing: b, herBearing } = viewOf(c, i);
  const forward = b !== undefined && (b < 90 || b > 270);
  const overtaken = herBearing !== undefined && herBearing > 112.5 && herBearing < 247.5;
  const action = { is: 'authorized' as const, by: ['19(d)'] };
  const abaftToStarboard = b !== undefined && b >= 90 && b < 180;
  const abaftToPort = b !== undefined && b > 180 && b <= 270;
  const port = forward && !overtaken ? '19(d)(i)' : abaftToPort ? '19(d)(ii)' : undefined;
  return {
    starboard: abaftToStarboard ? { ...action, avoid: '19(d)(ii)' } : action,
    port: port ? { ...action, avoid: port } : action,
    astern: { ...action, by: ['19(d)', '8(e)'] },
  };
}

function authorized(
  e: CircumstancesEvaluation,
  c: Circumstances,
  i: number,
  opts: EvaluateOptions,
): Reading {
  if (e.scope.includes('rule:19a')) {
    return e.risk_of_collision.asserted && radarSays(c, i) ? outOfSight(c, i) : {};
  }
  const own = e.roles.self;
  const keeping = own.filter((r) => KEEPS_CLEAR.includes(r.role));
  if (keeping.length > 0) {
    const by = [...new Set(keeping.map((r) => entryOf(r.by, opts)?.cite ?? r.by))];
    const crossing = keeping.some((r) => r.by === 'rule:15a:keep_out_of_the_way');
    const action = { is: 'authorized' as const, by };
    return {
      starboard: action,
      port: crossing ? { ...action, avoid: '15(a)' } : action,
      astern: { ...action, by: [...by, '8(e)'] },
    };
  }
  if (e.situation === 'situation:head-on') {
    return {
      starboard: { is: 'required', by: ['14(a)'] },
      astern: { is: 'authorized', by: ['8(e)'] },
    };
  }
  if (own.some((r) => r.role === 'role:stand-on')) {
    const action = { is: 'authorized' as const, by: ['17(a)(ii)'], once: '17(a)(ii)' };
    const crossing = e.situation === 'situation:crossing';
    return {
      starboard: action,
      port: crossing ? { ...action, avoid: '17(c)' } : action,
      astern: { ...action, by: ['17(a)(ii)', '8(e)'] },
    };
  }
  return {};
}

export function answered(c: Circumstances, opts: EvaluateOptions = {}): Answered {
  const { appraisal, signals } = evaluate(c, opts);
  if (c.self === undefined || appraisal === undefined || signals === undefined) return {};
  const {
    'act:alter_course': alter,
    'act:astern_propulsion': astern,
    ...inMind
  }: Acts = c.self.act ?? {};
  // Rule 3(c): a vessel under sail is not using machinery to go astern on.
  const names = (Object.keys(MANOEUVRES) as Name[]).filter(
    (n) => n !== 'astern' || c.self!.fact?.['fact:propulsion'] !== 'propulsion:sail',
  );
  const signalled = new Map(names.map((n) => [n, signalsWhile(MANOEUVRES[n], c, opts)]));
  const result: Answered = {
    appraisal: {
      ...appraisal,
      others: appraisal.others.map((o, i) => {
        const read = o.evaluation ? authorized(o.evaluation, c, i, opts) : {};
        const manoeuvres = names.flatMap((n): Manoeuvre[] => {
          const m = read[n];
          if (m === undefined) return [];
          const own = signalled.get(n)!.filter((s) => s.toward?.includes(i));
          return [{ act: MANOEUVRES[n], ...m, signals: own }];
        });
        return { ...o, manoeuvres };
      }),
    },
    signals: {
      ...signals,
      soundAndLight: [...ownSignals(signals, opts), ...signalsWhile(inMind, c, opts)],
    },
  };
  const unread: (keyof ManoeuvreAct)[] = [];
  if (alter !== undefined) unread.push('act:alter_course');
  if (astern !== undefined) unread.push('act:astern_propulsion');
  if (unread.length > 0) result.unread = unread;
  return result;
}
