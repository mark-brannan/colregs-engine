# Exhaustive conformance harness

```
npm run conformance                   # a sample: Part A's first 100k records per jurisdiction, then Part B's
npm run conformance -- --full          # the whole fact space, then the register
npm run conformance -- --part-b        # Part B alone, the situation space; --full for the register
npm run conformance -- --help          # every option, and what each --full costs
```

Step 1 of the [verification ladder](https://github.com/mark-brannan/colregs-engine/issues/6), Phase 0 of [the programme](https://github.com/mark-brannan/colregs-engine/issues/1).

The engine is a pure function over a finite fact record, so "does the engine
agree with the data?" is a question you can answer by checking every case
rather than by sampling — this is that check.

## The fact space

`enumerate.ts` reads every `when` an entry can gate on — the entry's own,
each `modality_by[].when`, and any `when` under `rel:conditional_includes` —
and collects the fact keys those predicates read. Facts no predicate reads
are left absent, because the evaluator never looks at them.

Each key's values come from `FACT_SPEC` (`src/generated/fact-record.ts`),
generated from the pinned colregs `facts.json`: the table the engine
validates every record against at its door, so the space is exactly the
vocabulary the engine accepts.

Each axis gets representatives:

| kind    | representatives                                                                                                   |
| ------- | ----------------------------------------------------------------------------------------------------------------- |
| enum    | every value `FACT_SPEC` declares                                                                                  |
| boolean | `true`, `false`                                                                                                   |
| numeric | every constant a predicate compares against, plus one interior point per open interval — `2k+1` for `k` constants |

The product of these representative counts is an upper bound of 47,443,968
records:

| axis                      | kind    | representatives |
| ------------------------- | ------- | --------------- |
| `fact:activity`           | enum    | 13              |
| `fact:composite_unit`     | boolean | 2               |
| `fact:gear_extent_m`      | numeric | 3               |
| `fact:length_m`           | numeric | 11              |
| `fact:making_way`         | boolean | 2               |
| `fact:max_speed_kn`       | numeric | 3               |
| `fact:motorsailing`       | boolean | 2               |
| `fact:near_channel`       | boolean | 2               |
| `fact:non_displacement`   | boolean | 2               |
| `fact:obstruction_exists` | boolean | 2               |
| `fact:on_mooring_buoy`    | boolean | 2               |
| `fact:position`           | enum    | 4               |
| `fact:propulsion`         | enum    | 3               |
| `fact:time`               | enum    | 2               |
| `fact:tow_length_m`       | numeric | 3               |
| `fact:wig`                | boolean | 2               |
| `fact:wig_near_surface`   | boolean | 2               |

`fact:making_way`, `fact:on_mooring_buoy` and `fact:motorsailing` `refine`
`position:underway`, `position:moored` and `propulsion:power`, so a record
carries one only where the refined axis holds that value, never `false`
elsewhere. That brings the actual count to 11,860,992; the bound above is
what `totalRecords()` reports, and "processed N records" is the true count.

Enumeration is a mixed-radix walk over the axis list, so a record is
addressable by its index, the shard key: `--shard=i/N --out=t.json` walks
records congruent to `i` mod `N` into a JSON tally; `--merge *.json` reduces
tallies and does what only the whole space justifies — coverage, the
register. `--full` runs 1024 shards on a local pool, keeping each tally under
`.runs/<key>/`, a hash of data, axes and code, so a rerun walks only what is
missing. Shards compose, and each finding keeps its witness's ordinal, so the
merged register equals a single pass, byte for byte.

Partitioning at the thresholds makes this a proof rather than a large test,
by the partition lemma: a predicate comparing a numeric against a finite
constant set is decided by these representatives. That is ladder step 4,
proved in [`research/rocq/`](../rocq/) (`partition_sound`; `partition_sound_R`
over the reals, `numericRepresentatives` its scheme), so the pass is
exhaustive over the reals for a predicate read as the lemma's `formula`
reads it; that `evaluate.ts` reads a `when` the same way is step 5.

## The reference evaluator

`reference.ts` is a second reading of colregs' "Predicate semantics" section,
written without reference to `src/evaluate.ts` and importing nothing from it.
It implements numeric `gte`/`gt`/`lte`/`lt`, list membership, scalar
equality, `not`, `any_of` at both the constraint and the `when` level, the
rule that an absent fact never satisfies anything (`not` included), the
`activity:ram_underwater` ⊇ `activity:ram` refinement, and `modality_by`
first-match-wins.

Two implementations that agree are worth more than one that passes its own
tests; where they disagree, the harness fails rather than picking a winner.
Both filter out the two-vessel entries, which [Part B](#part-b-the-situation-space) reads.

## The checks

**conformance** — for every record, the engine's applied-entry set equals the
reference's, and every applied entry resolves to the same modality in both.
This is the only check that can fail the build.

**consistency** — (i) two applied entries that both resolve to `shall` where
one `rel:excludes` the other. (ii) records where nothing applies at all,
counted by `fact:position` — a declared expected-empty position
(`position:moored`, Rule 3(i)'s made fast to the shore, which has no lights)
is tallied but raises no finding. (iii) an applied entry whose modality
resolves to `conditional` because no `modality_by` branch matched.

**coverage** — entries that never apply anywhere in the space, `modality_by`
branches that are never the first match, and `one_of` options that are
never selectable. All three are currently empty, which is the result you
want: every entry and every branch is reachable.

**traceability** — every entry's `cite` resolves to a paragraph in colregs
`data/rules.json`, including both ends of a range cite like
`23(a)(iii)-(iv)`.

**fixture replay** — colregs' own `applicability-fixtures.json`, replayed
through the reference evaluator rather than the engine. 53/53.

## What this does not check

The conformance verdict is predicate-level: applied entries and their
modalities. Display composition (`rel:includes`, `rel:in_lieu_of`, `one_of`)
has no reference reading; `npm run agree` checks it against each engine
`agree.ts` lists, on one sample of both spaces, and fails on any difference
in the whole answer (`--records=N` sizes it). A data misfire both read alike,
colregs#14's unconditional `rel:includes` at anchor, is still in no finding.

## Part B: the situation space

The scope, classification, precedence and signal entries read two vessels
and the water between them. `enumerate-situation.ts` partitions that space;
`reference-encounter.ts` reads it independently, from colregs ADR 0016.

The whole partition is too large to walk, so Part B walks a **projection**:
one walk per cluster of entries joined by `rel:overrides`, over only the
axes its entries read — both frames for a pooled precedence entry — at the
constants they name. An override resolves only inside its cluster, so each
cluster's walk is exhaustive for that cluster. It does not cover entries of
two clusters firing together. There are 35 clusters: one of 20 entries
(Rules 9, 10, 12, 13(a), 15(a) and 18) over 25 axes, ~2.0×10⁸ situations by
Knuth's estimator, and 34 small ones, 326 situations by `countSituations`.
One core checks ~4,300 situations a second: `--part-b --full` is ~13 core-hours.

**conformance** — `evaluateCircumstances` against the reference: the applied
set, each applied entry's modality, and the pooled roles per vessel.
**consistency** — both vessels give-way at once; both stand-on; in sight
with risk of collision asserted and no role on either vessel.
**coverage** — every scope, classification and precedence entry fires, and
every `modality_by` branch on one is taken.

Part B's checks are named `encounter-*` and land in the same register, each
fixture carrying its witness situation and a prose reading. A Part B finding
is the phase's output, never a failure: only a situation the harness cannot
check fails the run, where Part A also fails on a mismatch.

## The findings register

[`findings/README.md`](findings/) is generated by the run, one row per
distinct finding, grouped by (check, entry set) so that 114,048 records
showing the same conflict are one row and not 114,048. Each row has a
`FIND-nn.json` beside it carrying a representative record as raw facts and
as a sentence of prose, so triage doesn't start with decoding axis keys.

The register is checked in, and CI fails if a run would rewrite it — the
message tells you to run `npm run conformance -- --full` and commit the result. Data
findings themselves never fail the build; only a conformance mismatch or a
stale register does. Part A and Part B share it: a run of one phase rewrites
its own rows and carries the other's over unchanged.

A finding climbs the ladder the register's header spells out — candidate,
agent-verified, triaged, human-reviewed, landed. Agents do not edit colregs.
A finding is a candidate for a maintainer to judge, not a fix to apply.

Every column of the register but two is derived, and the run overwrites them
on every pass. **status** and a free-text **triage note** are the exception:
they live in [`findings/triage.json`](findings/triage.json), a hand-maintained
sidecar keyed by `check::groupKey` rather than `FIND-nn`: a run owns what it
can regenerate and nothing else. To climb a finding up the ladder, edit
`triage.json` and rerun the phase's `--full` — hand-editing the register or
a `FIND-nn.json` directly is pointless, the next run overwrites it. On a full
run, a stale ruling (its key no longer matches any finding) prints a warning
instead of being silently dropped; a `--sample` run skips that check, since a
partial pass over the fact space won't reproduce most findings.

## Files

- `enumerate.ts` — threshold extractor and partitioned enumerator.
- `reference.ts` — the independent predicate evaluator.
- `walk.ts` — the per-record checks over one shard, and the tally merge.
- `enumerate-situation.ts`, `reference-encounter.ts`, `walk-encounter.ts` —
  the same three for Part B, plus the clusters.
- `run.ts` — the CLI, the shard processes, and the register writer.
- `agree.ts`, `answer.py` — the comparison between languages, and Python's side.
- `traceability.ts` — cite resolution against `rules.json`.
- `prose.ts` — renders a fact record or a situation as prose.
- `findings/` — the generated register, plus the hand-maintained
  `triage.json` sidecar.
