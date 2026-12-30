// The ten records the two trials in src/doing are both run on. Self is the
// vessel asking; each differs from its neighbour in what she is doing, or in
// what the Rules ask of her.

import type { CircumstancesTold } from '../src/doing/told';
import type { FactRecord } from '../src/index';

const underway = (propulsion: 'power' | 'sail', visibility = 'good'): FactRecord =>
  ({
    'fact:propulsion': `propulsion:${propulsion}`,
    'fact:activity': 'activity:none',
    'fact:position': 'position:underway',
    'fact:making_way': true,
    'fact:length_m': 40,
    'fact:visibility': `visibility:${visibility}`,
  }) as FactRecord;

const no = { 'hist:was_overtaking': false } as const;
const steady = { 'geo:risk_of_collision': true, 'geo:bearing_change_deg_min': 0 } as const;
const visual = { visual: true };

/** Self power-driven, another power-driven vessel on a steady bearing. */
function meeting(bearing: number, hers: number): CircumstancesTold {
  return {
    self: { fact: underway('power'), hist: no },
    others: [
      {
        fact: underway('power'),
        hist: no,
        detected: visual,
        bearing_deg: bearing,
        range_nm: 3,
        geo: { 'geo:rel_bearing_deg': hers, 'geo:tcpa_s': 1000, ...steady },
      },
    ],
  };
}

const act = (c: CircumstancesTold, more: CircumstancesTold['self']): CircumstancesTold => ({
  ...c,
  self: { ...c.self!, ...more },
});

const crossing = meeting(40, 280);
const channel = (bearing: number, hers: number): CircumstancesTold => ({
  ...meeting(bearing, hers),
  conditions: { 'env:narrow_channel': true },
});

const waypoint = meeting(40, 280);
waypoint.others![0].geo = {
  'geo:rel_bearing_deg': 280,
  'geo:tcpa_s': 1000,
  'geo:risk_of_collision': false,
  'geo:bearing_change_deg_min': 3,
};

const sailing: CircumstancesTold = {
  self: {
    fact: underway('sail'),
    kin: { 'kin:wind_side': 'wind_side:port' },
    hist: no,
    act: { 'act:alter_course': 'alter_course:starboard' },
  },
  others: [
    {
      ...crossing.others![0],
      fact: underway('sail'),
      kin: { 'kin:wind_side': 'wind_side:starboard' },
    },
  ],
};

const fog = meeting(20, 340);
fog.self!.fact = underway('power', 'restricted');
fog.others![0].fact = underway('power', 'restricted');
fog.others![0].detected = { radar: true };

export const RECORDS = {
  'Crossing, she is on my starboard bow; hand not yet on the wheel': crossing,
  'The same, helm over to starboard': act(crossing, {
    act: { 'act:alter_course': 'alter_course:starboard' },
  }),
  'The same, I came to port two minutes ago and sounded nothing': act(crossing, {
    act: { 'act:alter_course': 'alter_course:port' },
    act_from: '14:02',
  }),
  'Crossing, she is on my port bow and not giving way; I am in doubt': act(meeting(320, 80), {
    act: { 'act:doubt': true },
  }),
  'Meeting end on, nothing done yet': meeting(0, 0),
  'Narrow channel, I intend to overtake her on her starboard side': act(channel(0, 180), {
    act: { 'act:overtake_intent': 'overtake_intent:starboard' },
  }),
  'Narrow channel, she is overtaking me and I agree': act(channel(180, 0), {
    act: { 'act:overtaking_agreement': true },
  }),
  'Turning to starboard for a waypoint, she is in sight, no risk of collision': act(waypoint, {
    act: { 'act:alter_course': 'alter_course:starboard' },
  }),
  'Both sailing, I am on the port tack and coming to starboard': sailing,
  'Fog, she is on radar alone on my starboard bow; nothing done yet': fog,
} satisfies Record<string, CircumstancesTold>;
