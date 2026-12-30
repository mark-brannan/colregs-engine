// The two trials in src/doing over the ten records: which signal each reads,
// and where the two part.

import { describe, expect, it } from 'vitest';
import { answered } from '../src/doing/answered';
import type { SoundOrLightSignal } from '../src/doing/sound';
import { told } from '../src/doing/told';
import * as api from '../src/index';
import { RECORDS } from './doing-records';

const records = Object.values(RECORDS);
const ids = (s: SoundOrLightSignal[]) => s.map((x) => x.by);
const toldIds = (i: number) => ids(told(records[i]).signals!.soundAndLight);
const answer = (i: number) => {
  const a = answered(records[i]);
  return {
    stated: ids(a.signals!.soundAndLight),
    manoeuvres: a.appraisal!.others[0].manoeuvres.map((m) => [
      Object.values(m.act)[0],
      m.is,
      m.by.join(' '),
      m.avoid,
      ids(m.signals).join(' '),
    ]),
    unread: a.unread,
  };
};

const starboard = 'rule:34a:starboard rule:34b:starboard';
const port = 'rule:34a:port rule:34b:port';
const astern = 'rule:34a:astern rule:34b:astern';
const giveWay = [
  ['alter_course:starboard', 'authorized', '15(a)', undefined, starboard],
  ['alter_course:port', 'authorized', '15(a)', '15(a)', port],
  [true, 'authorized', '15(a) 8(e)', undefined, astern],
];

it('neither trial is exported', () => {
  expect(Object.keys(api)).not.toContain('told');
  expect(Object.keys(api)).not.toContain('answered');
});

describe('told', () => {
  it.each<[number, string[]]>([
    [0, []],
    [1, ['rule:34a:starboard', 'rule:34b:starboard']],
    [2, ['rule:34a:port', 'rule:34b:port']],
    [3, ['rule:34d', 'rule:34d:flashes']],
    [4, []],
    [5, ['rule:34c_i:starboard']],
    [6, ['rule:34c_ii']],
    [7, ['rule:34a:starboard', 'rule:34b:starboard']],
    [8, ['rule:34b:starboard']],
    [9, ['rule:35a']],
  ])('record %i: the signals the stated act brings', (i, expected) => {
    expect(toldIds(i)).toEqual(expected);
  });

  it('cannot tell only where a manoeuvre is unstated and would bring a signal', () => {
    const cannot = records.map((c) => told(c).signals!.cannotTell?.length ?? 0);
    expect(cannot).toEqual([6, 0, 0, 6, 6, 6, 6, 0, 0, 0]);
  });

  it('hands back the instant the act holds from', () => {
    expect(told(records[2]).signals!.from).toBe('14:02');
  });
});

describe('answered', () => {
  it('gives the same manoeuvres before, during and after the helm goes over', () => {
    expect(answer(0)).toEqual({ stated: [], manoeuvres: giveWay, unread: undefined });
    for (const i of [1, 2]) {
      expect(answer(i)).toEqual({
        stated: [],
        manoeuvres: giveWay,
        unread: ['act:alter_course'],
      });
    }
  });

  it('a doubt, an intention and an agreement are stated, and read as told reads them', () => {
    for (const i of [3, 5, 6]) expect(answer(i).stated).toEqual(toldIds(i));
  });

  it('the stand-on vessel may act once 17(a)(ii) is met, and 17(c) stands against port', () => {
    const { manoeuvres } = answered(records[3]).appraisal!.others[0];
    expect(manoeuvres.map((m) => m.once)).toEqual(['17(a)(ii)', '17(a)(ii)', '17(a)(ii)']);
    expect(manoeuvres.map((m) => m.avoid)).toEqual([undefined, '17(c)', undefined]);
  });

  it('meeting end on, starboard is required and port is not offered', () => {
    expect(answer(4).manoeuvres).toEqual([
      ['alter_course:starboard', 'required', '14(a)', undefined, starboard],
      [true, 'authorized', '8(e)', undefined, astern],
    ]);
  });

  it('a turn the Rules neither authorize nor require brings no signal', () => {
    expect(answer(7)).toEqual({ stated: [], manoeuvres: [], unread: ['act:alter_course'] });
  });

  it('a vessel under sail has no whistle signal and is not offered astern propulsion', () => {
    expect(answer(8).manoeuvres).toEqual([
      ['alter_course:starboard', 'authorized', '12(a)(i)', undefined, 'rule:34b:starboard'],
      ['alter_course:port', 'authorized', '12(a)(i)', undefined, 'rule:34b:port'],
    ]);
  });

  it('out of sight, avoiding action brings no manoeuvring signal', () => {
    expect(answer(9)).toEqual({
      stated: ['rule:35a'],
      manoeuvres: [
        ['alter_course:starboard', 'authorized', '19(d)', undefined, ''],
        ['alter_course:port', 'authorized', '19(d)', '19(d)(i)', ''],
        [true, 'authorized', '19(d) 8(e)', undefined, ''],
      ],
      unread: undefined,
    });
  });
});

it('two vessels in sight are answered by one signal toward both', () => {
  const c = RECORDS['The same, helm over to starboard'];
  const two = { ...c, others: [...c.others!, ...c.others!] };
  const whistle = told(two).signals!.soundAndLight.filter((s) => s.by === 'rule:34a:starboard');
  expect(whistle.map((s) => s.toward)).toEqual([[0, 1]]);
});

it('with no self there is nothing to read', () => {
  const { others } = records[0];
  expect(told({ others })).toEqual({});
  expect(answered({ others })).toEqual({});
});
