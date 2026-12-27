import factsData from 'colregs/data/facts.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { OTHERS_SECTORS, bearingAndRange, reduceOthers, sectorOf } from '../src/others.js';
import { flattenSituation } from '../src/situation.js';
import type { Situation, Vessel } from '../src/types.js';
import { NM_IN_M, at } from './place.js';

const own = { fact: {} } as Situation['self'];

const constants = (factsData as unknown as {
  situation: { constants: Record<string, { value: number }> };
}).situation.constants;
const HALF = constants.head_on_half_angle_deg.value;
const CONE = constants.head_on_cone_from_deg.value;
const ABAFT = constants.overtaking_sector_from_deg.value;
const ABAFT_PORT = constants.overtaking_sector_to_deg.value;

const ORIGIN = { latitude: 50, longitude: -1.4 };

function heading(deg: number): Vessel {
  return { fact: {}, kin: { 'kin:position': ORIGIN, 'kin:heading_deg': deg } } as Vessel;
}

function placed(bearing_deg: number, range_m: number): Vessel {
  return { fact: {}, kin: { 'kin:position': at(ORIGIN, bearing_deg, range_m) } } as Vessel;
}

describe('Situation.others', () => {
  it('flattens to others:<sector>:<key>', () => {
    const flat = flattenSituation({
      self: own,
      others: { ahead: { foreclosed: true }, starboard: { count: 2, nearest_nm: 1.2 } },
    });
    expect(flat['others:ahead:foreclosed']).toBe(true);
    expect(flat['others:starboard:count']).toBe(2);
    expect(flat['others:starboard:nearest_nm']).toBe(1.2);
  });
});

describe('the others sectors', () => {
  it('take every edge from a colregs facts.json constant', () => {
    expect(OTHERS_SECTORS).toEqual([
      { name: 'ahead', from_deg: CONE, to_deg: HALF, includes_from: true, includes_to: true },
      {
        name: 'starboard',
        from_deg: HALF,
        to_deg: ABAFT,
        includes_from: false,
        includes_to: true,
      },
      {
        name: 'astern',
        from_deg: ABAFT,
        to_deg: ABAFT_PORT,
        includes_from: false,
        includes_to: false,
      },
      { name: 'port', from_deg: ABAFT_PORT, to_deg: CONE, includes_from: true, includes_to: false },
    ]);
  });

  it('give each edge to the sector the data closes it on', () => {
    expect(sectorOf(0)).toBe('ahead');
    expect(sectorOf(360)).toBe('ahead');
    expect(sectorOf(HALF)).toBe('ahead');
    expect(sectorOf(HALF + 0.01)).toBe('starboard');
    expect(sectorOf(ABAFT)).toBe('starboard');
    expect(sectorOf(ABAFT + 0.01)).toBe('astern');
    expect(sectorOf(ABAFT_PORT - 0.01)).toBe('astern');
    expect(sectorOf(ABAFT_PORT)).toBe('port');
    expect(sectorOf(CONE - 0.01)).toBe('port');
    expect(sectorOf(CONE)).toBe('ahead');
    expect(sectorOf(-90)).toBe('port');
  });
});

describe('bearingAndRange', () => {
  it('measures one degree of latitude due north', () => {
    const r = bearingAndRange({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 });
    expect(r.true_bearing_deg).toBeCloseTo(0, 9);
    expect(r.range_m).toBeCloseTo(111195.08, 1);
  });

  it('reads back a point placed by bearing and range', () => {
    const r = bearingAndRange(ORIGIN, at(ORIGIN, 40, 3 * NM_IN_M));
    expect(r.true_bearing_deg).toBeCloseTo(40, 6);
    expect(r.range_m).toBeCloseTo(3 * NM_IN_M, 3);
  });
});

describe('reduceOthers', () => {
  it('writes every sector, with a count of zero, when there are no other vessels', () => {
    expect(reduceOthers(own, [])).toEqual({
      ahead: { count: 0 },
      starboard: { count: 0 },
      astern: { count: 0 },
      port: { count: 0 },
    });
  });

  it('counts each sector, ranges its nearest, and forecloses inside the separation', () => {
    const others = [
      placed(0, NM_IN_M),
      placed(90, NM_IN_M / 2),
      placed(95, 2 * NM_IN_M),
      placed(180, 300),
    ];
    const facts = reduceOthers(heading(0), others, { separation_m: 500 });
    expect(facts.ahead).toMatchObject({ count: 1, foreclosed: false });
    expect(facts.ahead?.nearest_nm).toBeCloseTo(1, 6);
    expect(facts.starboard).toMatchObject({ count: 2, foreclosed: false });
    expect(facts.starboard?.nearest_nm).toBeCloseTo(0.5, 6);
    expect(facts.astern).toMatchObject({ count: 1, foreclosed: true });
    expect(facts.astern?.nearest_nm).toBeCloseTo(300 / NM_IN_M, 6);
    expect(facts.port).toEqual({ count: 0, foreclosed: false });
  });

  it("sectors by bearing off self's bow, not true bearing", () => {
    const facts = reduceOthers(heading(90), [placed(0, 1000)]);
    expect(facts.port?.count).toBe(1);
    expect(facts.ahead?.count).toBe(0);
  });

  it('judges nothing foreclosed without a separation', () => {
    const facts = reduceOthers(heading(0), [placed(0, 10)]);
    expect(facts.ahead).not.toHaveProperty('foreclosed');
  });

  it('throws when a vessel to be placed has no position, or self no heading', () => {
    expect(() => reduceOthers(own, [placed(0, 10)])).toThrow(/self needs kin:position/);
    expect(() => reduceOthers(heading(0), [own])).toThrow(/others\[0\] needs kin:position/);
  });

  it('throws on a separation that is not a positive number of metres', () => {
    expect(() => reduceOthers(own, [], { separation_m: 0 })).toThrow(/separation_m/);
    expect(() => reduceOthers(own, [], { separation_m: Number.NaN })).toThrow(/separation_m/);
  });
});
