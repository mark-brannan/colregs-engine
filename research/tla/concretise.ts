// A state of TwoVessel.tla as a Situation, and what the spec says of it in
// the engine's terms. self is vessel a, other is vessel b.
//
// The bearings stand for the spec's sectors and the clock for its order of
// states: neither is a track. `expected` reads the spec's state alone, never
// the engine, so a replay compares two independent readings.

import type { CompliancePhaseChange, Situation, Trace, Vessel } from '../../src/index.js';

type V = 'a' | 'b';
type Per<T> = Record<V, T>;

/** A state as TLC prints it: the variables of TwoVessel.tla, and `reads`. */
export interface State {
  geo: { k: 'over' | 'head' | 'cross' | 'clear'; by: V[] };
  fwd: Per<boolean>;
  stb: Per<boolean>;
  vis: 'sight' | 'fog';
  admits: boolean;
  due: boolean;
  hist: Per<boolean>;
  ever: Per<boolean>;
  phase: Per<number>;
  acted: Per<boolean>;
  r19: Per<'todo' | 'nocq' | 'cq' | 'acted'>;
  settling: Per<boolean>;
  age: number;
  reads: { type: string; role: Per<string> };
}

export interface Fixture {
  name: string;
  run: string;
  checks: string[];
  states: State[];
  trace: Trace;
  expect: Expected;
  gap?: string;
  expect_when_modelled?: { phases: CompliancePhaseChange[] };
}

export interface Expected {
  samples: {
    situation: string | null;
    roles: { self: string | null; other: string | null };
  }[];
  phases: CompliancePhaseChange[];
}

const SUBJECTS = [
  ['self', 'a'],
  ['other', 'b'],
] as const;
const STEP_S = 60;
const TURNING_DEG_MIN = 10;

/** Where v sees the other vessel: one bearing inside each sector, the second
 * of a pair being its mirror on the port side. */
function bearing(s: State, v: V): number {
  const pick = (starboard: number) => (s.stb[v] ? starboard : 360 - starboard);
  if (s.geo.k === 'head') return pick(5);
  if (s.geo.k === 'over') return pick(s.geo.by.includes(v) ? 10 : 170);
  if (s.geo.k === 'clear') return pick(170);
  // In sight the spec does not say which end of the beam a crossing vessel is.
  return pick(s.vis === 'sight' || s.fwd[v] ? 45 : 100);
}

function vessel(s: State, v: V): Vessel {
  // The spec does not say which manoeuvre it was, so there is no turn to state.
  if (s.acted[v] || s.r19[v] === 'acted')
    throw new Error(`vessel ${v} has taken avoiding action, which no Situation here states`);
  return {
    fact: {
      'fact:propulsion': 'propulsion:power',
      'fact:activity': 'activity:none',
      'fact:position': 'position:underway',
      'fact:making_way': true,
    },
    kin: { 'kin:rot_deg_min': s.settling[v] ? TURNING_DEG_MIN : 0 },
    geo: { 'geo:rel_bearing_deg': bearing(s, v) },
    hist: { 'hist:was_overtaking': s.hist[v] },
  };
}

export function situationOf(s: State): Situation {
  const clear = s.geo.k === 'clear';
  return {
    self: vessel(s, 'a'),
    other: vessel(s, 'b'),
    pair: {
      geo: {
        'geo:in_sight': s.vis === 'sight',
        'geo:risk_of_collision': !clear,
        'geo:tcpa_s': clear ? -STEP_S : 600,
      },
    },
  };
}

export function traceOf(states: State[]): Trace {
  return { samples: states.map((s, i) => ({ t_s: i * STEP_S, situation: situationOf(s) })) };
}

const STAND_ON = ['17(a)(i)', '17(a)(ii)', '17(b)'];

/** The paragraph v is under as the spec has it, or, for `stated`, as far as
 * a Situation can say it: that a stand-on vessel is turning, not that the
 * other's non-compliance is apparent or that collision is past the give-way
 * vessel's avoiding alone. */
function paragraph(s: State, v: V, stated: boolean): string | undefined {
  if (s.reads.type === 'overtaking' && s.hist[v]) return '13(d)';
  if (s.reads.role[v] === 'give-way') return '16';
  if (s.reads.role[v] !== 'stand-on') return undefined;
  return STAND_ON[stated ? Number(s.settling[v]) : s.phase[v] - 1];
}

function phasesOf(states: State[], stated: boolean): CompliancePhaseChange[] {
  const current: Per<string | undefined> = { a: undefined, b: undefined };
  return states.flatMap((s, i) =>
    SUBJECTS.flatMap(([subject, v]) => {
      const phase = paragraph(s, v, stated);
      const changed = phase !== undefined && phase !== current[v];
      current[v] = phase;
      return changed ? [{ subject, phase, at_s: i * STEP_S }] : [];
    }),
  );
}

export function expected(
  states: State[],
): Pick<Fixture, 'expect' | 'gap' | 'expect_when_modelled'> {
  const named = (prefix: string, value: string) => (value === 'none' ? null : `${prefix}:${value}`);
  const expect: Expected = {
    samples: states.map(({ reads }) => ({
      situation: named('situation', reads.type),
      roles: { self: named('role', reads.role.a), other: named('role', reads.role.b) },
    })),
    phases: phasesOf(states, true),
  };
  const modelled = phasesOf(states, false);
  if (JSON.stringify(modelled) === JSON.stringify(expect.phases)) return { expect };
  return {
    expect,
    gap:
      'A Situation says whether the stand-on vessel is turning. It has no fact for the give-way ' +
      "vessel's non-compliance being apparent, for collision being past her avoiding alone, or for " +
      'a turn begun before the role attached, which the Rule 17 phases of the spec read.',
    expect_when_modelled: { phases: modelled },
  };
}
