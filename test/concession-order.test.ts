// Display order compares two displays at a time and leaves unrelated
// concessions in data order. An unrelated concession listed between two that
// replace the same lights, such as 23(d)(i) and 23(d)(ii), hides the more
// specific one behind the looser one. This keeps that gap empty in the data.
// Imported entries are ordered after applied ones wherever the data lists them,
// so this covers only concessions that apply on their own facts.

import applicabilityJson from 'colregs/data/applicability.json' with { type: 'json' };
import { expect, it } from 'vitest';
import type { ApplicabilityData, Entry } from '../src/types';

const data = applicabilityJson as unknown as ApplicabilityData;

const bases = (e: Entry): string[] => e['rel:in_lieu_of'] ?? [];
const related = (a: Entry, b: Entry) => bases(a).some((id) => bases(b).includes(id));

for (const jurisdiction of new Set(data.entries.map((e) => e.jurisdiction))) {
  it(`${jurisdiction}: no unrelated concession sits between two that replace the same lights`, () => {
    const suppressed = new Set(
      (data.suppressions ?? [])
        .filter((s) => s.jurisdiction === jurisdiction)
        .map((s) => s.suppresses),
    );
    const concessions = data.entries.filter(
      (e) =>
        (e.jurisdiction === jurisdiction || (e.jurisdiction === 'intl' && !suppressed.has(e.id))) &&
        e.modality === 'modality:may' &&
        bases(e).length > 0,
    );
    const misplaced = concessions.flatMap((first, i) =>
      concessions.slice(i + 1).flatMap((last, n) =>
        related(first, last)
          ? concessions
              .slice(i + 1, i + 1 + n)
              .filter((e) => !related(e, first) || !related(e, last))
              .map((e) => `${e.id} sits between ${first.id} and ${last.id}`)
          : [],
      ),
    );
    expect(misplaced).toEqual([]);
  });
}
