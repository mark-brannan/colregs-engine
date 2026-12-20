// Renders a fact record as a short vessel description, and a situation as an
// encounter between two, for the findings register — the fixture files carry
// both the raw input and this prose so a human triaging a finding doesn't
// have to decode axis keys.

import type { FactKey, FactRecord, Situation, Vessel } from '../../src/types.js';

function strip(prefixedValue: unknown): string {
  const s = String(prefixedValue);
  const i = s.indexOf(':');
  return i === -1 ? s : s.slice(i + 1);
}

export function describeVessel(facts: FactRecord): string {
  const parts: string[] = [];

  const length = facts['fact:length_m'];
  const propulsion = facts['fact:propulsion'];
  const position = facts['fact:position'];
  const activity = facts['fact:activity'];

  let head = 'a vessel';
  if (typeof length === 'number') head = `a ${length} m vessel`;
  if (propulsion) {
    const p = strip(propulsion);
    const adj = p === 'power' ? 'power-driven' : p === 'sail' ? 'sailing' : 'oar-propelled';
    head = head.replace('a vessel', `a ${adj} vessel`);
  }
  parts.push(head);

  if (position) {
    const p = strip(position);
    const posPhrase =
      p === 'underway'
        ? facts['fact:making_way'] === false
          ? 'underway but not making way'
          : 'underway'
        : p; // anchored / aground / moored
    parts.push(posPhrase);
  }

  if (activity && activity !== 'activity:none') {
    parts.push(`engaged in ${strip(activity).replace(/_/g, ' ')}`);
  }

  const extras: string[] = [];
  const boolFacts: [FactKey, string][] = [
    ['fact:composite_unit', 'a composite unit'],
    ['fact:non_displacement', 'operating in non-displacement mode'],
    ['fact:wig', 'a wing-in-ground craft'],
    ['fact:wig_near_surface', 'near the surface'],
    ['fact:near_channel', 'near a narrow channel'],
    ['fact:obstruction_exists', 'with an obstruction to the passage of another vessel'],
  ];
  for (const [key, phrase] of boolFacts) {
    if (facts[key] === true) extras.push(phrase);
  }
  for (const [key, unit] of [
    ['fact:max_speed_kn', 'kn max speed'],
    ['fact:tow_length_m', 'm tow'],
    ['fact:gear_extent_m', 'm gear extent'],
  ] as const) {
    const v = facts[key];
    if (typeof v === 'number') extras.push(`${v} ${unit}`);
  }

  let sentence = parts.join(', ');
  if (extras.length > 0) sentence += ` (${extras.join(', ')})`;
  return sentence + '.';
}

/** One situation fact as a phrase; a key this table does not know reads as
 * itself, so a new fact still reaches the register. */
function situationPhrase(key: string, value: unknown): string | undefined {
  switch (key) {
    case 'fact:visibility':
      return `in ${strip(value)} visibility`;
    case 'fact:confined_to_channel':
      return value === true ? 'confined to a narrow channel' : 'not confined to a channel';
    case 'fact:following_traffic_lane':
      return value === true ? 'following a traffic lane' : 'not following a traffic lane';
    case 'fact:nearing_obscured_bend':
      return value === true ? 'nearing an obscured bend' : undefined;
    case 'kin:wind_side':
      return value === 'wind_side:unknown'
        ? 'unsure which side the wind is on'
        : `wind on her ${strip(value)} side`;
    case 'geo:windward':
      return value === true ? 'to windward' : 'to leeward';
    case 'geo:rel_bearing_deg':
      return `the other bearing ${String(value)}° off her bow`;
    case 'hist:was_overtaking':
      return value === true ? 'already overtaking' : 'not overtaking before';
    case 'act:alter_course':
      return `altering course to ${strip(value)}`;
    case 'act:astern_propulsion':
      return value === true ? 'going astern' : undefined;
    case 'act:doubt':
      return value === true ? "in doubt of the other's intentions" : undefined;
    case 'act:overtake_intent':
      return `intending to overtake on the other's ${strip(value)} side`;
    case 'act:overtaking_agreement':
      return value === true ? 'agreeing to be overtaken' : undefined;
    case 'geo:in_sight':
      return value === true ? 'in sight of one another' : 'not in sight of one another';
    case 'geo:risk_of_collision':
      return value === true ? 'risk of collision stated' : 'risk of collision not stated';
    case 'geo:tcpa_s':
      return `${String(value)} s to closest approach`;
    case 'geo:bearing_change_deg_min':
      return `compass bearing changing ${String(value)}°/min`;
    case 'env:narrow_channel':
      return value === true ? 'in a narrow channel' : 'not in a narrow channel';
    case 'env:traffic_lane':
      return value === true ? 'in a traffic lane' : 'not in a traffic lane';
    default:
      return `${key} ${String(value)}`;
  }
}

/** The fact keys `describeVessel` already says. */
const DESCRIBED = new Set<string>([
  'fact:length_m',
  'fact:propulsion',
  'fact:position',
  'fact:making_way',
  'fact:activity',
  'fact:composite_unit',
  'fact:non_displacement',
  'fact:wig',
  'fact:wig_near_surface',
  'fact:near_channel',
  'fact:obstruction_exists',
  'fact:max_speed_kn',
  'fact:tow_length_m',
  'fact:gear_extent_m',
]);

function describeSubject(v: Vessel): string {
  const head = describeVessel(v.fact).slice(0, -1);
  const phrases: string[] = [];
  for (const record of [v.fact, v.kin, v.geo, v.hist, v.act]) {
    for (const [key, value] of Object.entries(record ?? {})) {
      if (DESCRIBED.has(key)) continue;
      const phrase = situationPhrase(key, value);
      if (phrase !== undefined) phrases.push(phrase);
    }
  }
  return phrases.length > 0 ? `${head}; ${phrases.join(', ')}` : head;
}

/** A situation as one paragraph: own vessel, the other, and the pair. */
export function describeEncounter(s: Situation): string {
  const sentences = [`Own vessel: ${describeSubject(s.self)}.`];
  if (s.other) sentences.push(`Other vessel: ${describeSubject(s.other)}.`);
  const pair: string[] = [];
  for (const record of [s.pair?.geo, s.pair?.env]) {
    for (const [key, value] of Object.entries(record ?? {})) {
      const phrase = situationPhrase(key, value);
      if (phrase !== undefined) pair.push(phrase);
    }
  }
  if (pair.length > 0) sentences.push(`Between them: ${pair.join(', ')}.`);
  return sentences.join(' ');
}
