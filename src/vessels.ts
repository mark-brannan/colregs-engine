// The n-vessel combinator deferred by issue #82: every pair through
// evaluateCircumstances unchanged, the rest reduced to OthersFacts, and a
// report of where pairwise duties conflict.
//
// A pair's situation is self and one other vessel as `Vessels` states them,
// with each vessel's bearing of the other placed from their kinematics (a
// shared `self` holds one bearing, and n other vessels need n), and the rest
// reduced to that pair's `Situation.others`. A conflict is
// a duty whose helm action points into a sector another vessel forecloses;
// HELM_DUTIES says which duties point where.
import { evaluateCircumstances } from './circumstances.js';
import {
  forecloses,
  normalizeDeg,
  placeOthers,
  reducePlaced,
  separationOf,
  type Placement,
} from './others.js';
import type {
  CircumstancesEvaluation,
  DutyConflict,
  OthersFacts,
  OthersOptions,
  OthersSector,
  Pair,
  ParagraphCite,
  Situation,
  Vessel,
  VesselRole,
  Vessels,
  VesselsEvaluation,
} from './types.js';

interface HelmDuty {
  duty: string;
  cite: ParagraphCite;
  sector: OthersSector;
  holds: (e: CircumstancesEvaluation) => boolean;
}

function selfHolds(
  e: CircumstancesEvaluation,
  role: VesselRole['role'],
  by: (id: string) => boolean = () => true,
): boolean {
  return e.roles.self.some((r) => r.role === role && by(r.by));
}

/** The duties that point self's helm into one sector: 14(a) and 15(a)'s
 * give-way vessel alter to starboard, and 17(a)(i)'s stand-on vessel keeps
 * her course, into whatever lies ahead. A duty with no one direction (Rule
 * 13's overtaking vessel, Rule 18's give-way vessel) points nowhere. */
const HELM_DUTIES: readonly HelmDuty[] = [
  {
    duty: 'situation:head-on',
    cite: '14(a)',
    sector: 'starboard',
    holds: (e) => e.situation === 'situation:head-on',
  },
  {
    duty: 'role:give-way',
    cite: '15(a)',
    sector: 'starboard',
    holds: (e) => selfHolds(e, 'role:give-way', (by) => by.startsWith('rule:15')),
  },
  {
    duty: 'role:stand-on',
    cite: '17(a)(i)',
    sector: 'ahead',
    holds: (e) => selfHolds(e, 'role:stand-on'),
  },
];

/** Self and one other vessel, each with her bearing of the other where her
 * kinematics place it, and the rest of the vessels as `others`. */
function pairSituation(
  self: Vessel,
  other: Vessel,
  at: Placement,
  others: OthersFacts,
  pair?: Pair,
): Situation {
  const situation: Situation = {
    self: { ...self, geo: { ...self.geo, 'geo:rel_bearing_deg': at.rel_bearing_deg } },
    other,
    others,
  };
  const heading = other.kin?.['kin:heading_deg'];
  if (heading !== undefined) {
    situation.other = {
      ...other,
      geo: { ...other.geo, 'geo:rel_bearing_deg': normalizeDeg(at.bearing_of_self_deg - heading) },
    };
  }
  if (pair !== undefined) situation.pair = pair;
  return situation;
}

/**
 * Every pair of self and one other vessel through `evaluateCircumstances`,
 * each with the rest of the vessels reduced as its `others`; every other
 * vessel reduced as the result's `others`; and a conflict wherever a
 * duty one pair lays on self points her helm into a sector another vessel
 * forecloses. Conflicts are judged only when `opts.separation_m` is given.
 */
export function evaluateVessels(vessels: Vessels, opts: OthersOptions = {}): VesselsEvaluation {
  const { self, others, pairs } = vessels;
  if (pairs !== undefined && pairs.length !== others.length) {
    throw new Error(
      `evaluateVessels: pairs has ${pairs.length} entries for ${others.length} other vessels; they are index-aligned`,
    );
  }
  const separation = separationOf(opts);
  const placed = placeOthers(self, others);
  const evaluations = others.map((other, i) => {
    const rest = reducePlaced(
      placed.filter((_, j) => j !== i),
      separation,
    );
    return evaluateCircumstances(pairSituation(self, other, placed[i], rest, pairs?.[i]), opts);
  });

  const conflicts: DutyConflict[] = [];
  if (separation !== undefined) {
    evaluations.forEach((e, to) => {
      for (const d of HELM_DUTIES) {
        if (!d.holds(e)) continue;
        const blocked_by = placed.flatMap((p, j) =>
          j !== to && p.sector === d.sector && forecloses(p, separation) ? [j] : [],
        );
        if (blocked_by.length > 0) {
          conflicts.push({ duty: d.duty, cite: d.cite, sector: d.sector, to, blocked_by });
        }
      }
    });
  }

  return { pairs: evaluations, others: reducePlaced(placed, separation), conflicts };
}
