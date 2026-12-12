// evaluateVessels on three-vessel cases: self and two others, placed by true
// bearing and range from self, who heads 000. The crossing vessel's pair
// facts are those of the situation fixture "crossing: self power-driven,
// other fine on the starboard bow"; the third vessel is in sight with no
// risk of collision, so she lays no duty and only her place counts.
import { describe, expect, it, vi } from 'vitest';
import { evaluateCircumstances } from '../src/circumstances.js';
import { evaluateVessels } from '../src/vessels.js';
import type { Pair, Vessel } from '../src/types.js';
import { NM_IN_M, at } from './place.js';

vi.mock('../src/circumstances.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/circumstances.js')>();
  return { ...actual, evaluateCircumstances: vi.fn(actual.evaluateCircumstances) };
});

const ORIGIN = { latitude: 50, longitude: -1.4 };

function underPower(length_m: number): Vessel['fact'] {
  return {
    'fact:propulsion': 'propulsion:power',
    'fact:activity': 'activity:none',
    'fact:position': 'position:underway',
    'fact:making_way': true,
    'fact:length_m': length_m,
  } as Vessel['fact'];
}

const notOvertaking = { 'hist:was_overtaking': false, 'hist:latched_at_s': null } as Vessel['hist'];

const self: Vessel = {
  fact: underPower(15),
  kin: { 'kin:position': ORIGIN, 'kin:heading_deg': 0, 'kin:sog_kn': 12 },
  hist: notOvertaking,
};

function vessel(bearing_deg: number, range_m: number, heading_deg: number): Vessel {
  return {
    fact: underPower(40),
    kin: {
      'kin:position': at(ORIGIN, bearing_deg, range_m),
      'kin:heading_deg': heading_deg,
      'kin:sog_kn': 8,
    },
    hist: notOvertaking,
  };
}

const crossing: Pair = {
  geo: {
    'geo:range_m': 3 * NM_IN_M,
    'geo:bearing_change_deg_min': 0,
    'geo:cpa_m': 1,
    'geo:tcpa_s': 1023,
    'geo:in_sight': true,
    'geo:risk_of_collision': true,
  },
};

const noRisk: Pair = { geo: { 'geo:in_sight': true, 'geo:risk_of_collision': false } };

/** Fine on the starboard bow, crossing right to left: self gives way. */
const onStarboardBow = vessel(40, 3 * NM_IN_M, 300);
/** Fine on the port bow, crossing left to right: self stands on. */
const onPortBow = vessel(320, 3 * NM_IN_M, 60);

describe('evaluateVessels', () => {
  it('reports a conflict: the give-way turn to starboard is into a vessel inside the separation', () => {
    const result = evaluateVessels(
      { self, others: [onStarboardBow, vessel(60, 500, 0)], pairs: [crossing, noRisk] },
      { separation_m: 1000 },
    );
    expect(result.pairs[0].situation).toBe('situation:crossing');
    expect(result.pairs[0].roles.self).toContainEqual({
      role: 'role:give-way',
      by: 'rule:15a:keep_out_of_the_way',
    });
    expect(result.pairs[1].roles.self).toEqual([]);
    expect(result.others.starboard).toMatchObject({ count: 2, foreclosed: true });
    expect(result.conflicts).toEqual([
      { duty: 'role:give-way', cite: '15(a)', sector: 'starboard', to: 0, blocked_by: [1] },
    ]);
  });

  it('reports none when the vessel inside the separation is where no duty turns', () => {
    const result = evaluateVessels(
      { self, others: [onStarboardBow, vessel(180, 500, 0)], pairs: [crossing, noRisk] },
      { separation_m: 1000 },
    );
    expect(result.pairs[0].roles.self).toContainEqual({
      role: 'role:give-way',
      by: 'rule:15a:keep_out_of_the_way',
    });
    expect(result.others.astern).toMatchObject({ count: 1, foreclosed: true });
    expect(result.others.starboard).toMatchObject({ count: 1, foreclosed: false });
    expect(result.conflicts).toEqual([]);
  });

  it('reports a stand-on vessel whose course holds her into a vessel close ahead', () => {
    const result = evaluateVessels(
      { self, others: [onPortBow, vessel(0, 400, 0)], pairs: [crossing, noRisk] },
      { separation_m: 1000 },
    );
    expect(result.pairs[0].roles.self.map((r) => r.role)).toContain('role:stand-on');
    expect(result.conflicts).toEqual([
      { duty: 'role:stand-on', cite: '17(a)(i)', sector: 'ahead', to: 0, blocked_by: [1] },
    ]);
  });

  it('hands each pair the rest of the vessels as its others', () => {
    vi.mocked(evaluateCircumstances).mockClear();
    evaluateVessels(
      { self, others: [onStarboardBow, vessel(60, 500, 0)], pairs: [crossing, noRisk] },
      { separation_m: 1000 },
    );
    const seen = vi.mocked(evaluateCircumstances).mock.calls.map(([s]) => s.others);
    expect(seen[0]?.starboard).toMatchObject({ count: 1, foreclosed: true });
    expect(seen[1]?.starboard).toMatchObject({ count: 1, foreclosed: false });
  });

  it("reads each pair with self's own bearing of that vessel", () => {
    const result = evaluateVessels({
      self,
      others: [onStarboardBow, onPortBow],
      pairs: [crossing, crossing],
    });
    expect(result.pairs[0].roles.self.map((r) => r.role)).toContain('role:give-way');
    expect(result.pairs[1].roles.self.map((r) => r.role)).toContain('role:stand-on');
    expect(result.conflicts).toEqual([]);
  });

  it('judges no conflict without a separation', () => {
    const result = evaluateVessels({
      self,
      others: [onStarboardBow, vessel(60, 500, 0)],
      pairs: [crossing, noRisk],
    });
    expect(result.others.starboard).not.toHaveProperty('foreclosed');
    expect(result.conflicts).toEqual([]);
  });

  it('answers with no pairs when there are no other vessels', () => {
    const result = evaluateVessels({ self: { fact: {} } as Vessel, others: [] });
    expect(result.pairs).toEqual([]);
    expect(result.conflicts).toEqual([]);
    expect(result.others.ahead).toEqual({ count: 0 });
  });

  it('throws when pairs and others are not index-aligned', () => {
    expect(() => evaluateVessels({ self, others: [onStarboardBow], pairs: [] })).toThrow(
      /index-aligned/,
    );
  });
});
