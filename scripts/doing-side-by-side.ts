// Prints the ten records of test/doing-records.ts through both trials in
// src/doing as a markdown table, then what each costs beside plain evaluate.
// Run: npx tsx scripts/doing-side-by-side.ts

import { answered, type Manoeuvre } from '../src/doing/answered.js';
import type { SoundOrLightSignal } from '../src/doing/sound.js';
import { told } from '../src/doing/told.js';
import { evaluate } from '../src/index.js';
import { RECORDS } from '../test/doing-records.js';

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five'];
const say = (s: SoundOrLightSignal): string => {
  const sequence = s.signal[0].sequence.map((e) => {
    const n = e.count ?? 1;
    const what = e.element.startsWith('flash:')
      ? 'flash'
      : e.element.replace('sound:', '').replaceAll('_', ' ');
    const plural = n === 1 ? '' : what.endsWith('sh') ? 'es' : 's';
    return `${e.at_least ? 'at least ' : ''}${COUNT[n]} ${what}${plural}`;
  });
  return `${sequence.join(', ')} (${s.cite}${s.modality === 'modality:may' ? ', may' : ''})`;
};
const list = (s: SoundOrLightSignal[]) => s.map(say).join('; ');
const doing = (m: Manoeuvre): string => {
  const alter = m.act['act:alter_course'];
  const what = alter ? `alter to ${alter.replace('alter_course:', '')}` : 'astern propulsion';
  const beside = [
    `${m.is} by ${m.by.join(', ')}`,
    ...(m.once ? [`once ${m.once} is met`] : []),
    ...(m.avoid ? [`${m.avoid} says avoid`] : []),
  ].join('; ');
  return `**${what}** [${beside}]: ${list(m.signals) || 'no signal'}`;
};

console.log('| | Record | Told | Answered |\n|---|---|---|---|');
Object.entries(RECORDS).forEach(([name, c], i) => {
  const t = told(c).signals!;
  const stems = [...new Set((t.cannotTell ?? []).map((id) => id.split(':')[1]))];
  const left = [
    list(t.soundAndLight),
    t.from ? `from ${t.from}` : '',
    stems.length > 0 ? `cannot tell: ${stems.join(', ')}` : '',
  ].filter(Boolean);
  const a = answered(c);
  const right = [
    list(a.signals!.soundAndLight),
    ...a.appraisal!.others.flatMap((o) => o.manoeuvres.map(doing)),
    a.unread ? `not read: ${a.unread.map((k) => `\`${k}\``).join(', ')}` : '',
  ].filter(Boolean);
  const cell = (x: string[]) => x.join('<br>') || 'nothing';
  console.log(`| ${i + 1} | ${name} | ${cell(left)} | ${cell(right)} |`);
});

const records = Object.values(RECORDS);
const ROUNDS = 200;
const cost = (run: (c: (typeof records)[number]) => unknown) => {
  for (const c of records) run(c);
  const start = performance.now();
  for (let k = 0; k < ROUNDS; k++) for (const c of records) run(c);
  const ms = (performance.now() - start) / (ROUNDS * records.length);
  const bytes = records.reduce((n, c) => n + JSON.stringify(run(c)).length, 0) / records.length;
  return `${ms.toFixed(2)} ms | ${(bytes / 1000).toFixed(1)} kB`;
};
console.log('\n| Per record, mean of the ten | Time | Answer as JSON |\n|---|---|---|');
console.log(
  `| evaluate, appraisal and signals | ${cost((c) => {
    const { appraisal, signals } = evaluate(c);
    return { appraisal, signals };
  })} |`,
);
console.log(`| told | ${cost((c) => told(c))} |`);
console.log(`| answered | ${cost((c) => answered(c))} |`);
