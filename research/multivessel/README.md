# Three-vessel scenes

```
npm run multivessel                  # a sample, 1 scene in 10: ~15 s on one core
npm run multivessel -- --full        # every scene, ~8.7M: ~2 min on one core
npm run multivessel -- --help        # every option
```

Phase 2 of [the programme](https://github.com/mark-brannan/colregs-engine/issues/1),
[issue #106](https://github.com/mark-brannan/colregs-engine/issues/106).

The steering rules are written pairwise. Three vessels make three pairs, and
nothing in the Rules composes their readings: A can keep out of the way of B,
B of C, and C of A. This harness walks three-vessel scenes, reads every pair
as the engine reads it, and catalogues the cycles as candidate findings. It
is pairwise on purpose; the incompleteness is the finding.

## The scene space

| axis                                             | representatives                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| relative bearing, each vessel's of the other two | 5 arcs: 0-11.25, 11.25-112.5, 112.5-247.5, 247.5-348.75, 348.75-360                                    |
| kind, per vessel                                 | 9: power, sail with the wind to port, sail with it to starboard, cbd, wig, fishing, ram, nuc, no class |
| overtaking history, per vessel                   | latched or not                                                                                         |
| visibility                                       | all three in sight of one another, or none                                                             |

The arcs cut relative bearing at the constants the encounter entries compare
`geo:rel_bearing_deg` against, the cut Part B's enumerator makes on that axis.
The kinds are every class colregs' `fact:rule18_class` decode yields, and
none, each realised by Part B's rank witness on a 40 m vessel underway.

Not every six arcs make a triangle. A search over shapes and headings finds a
witness for each combination that does, re-measured through `placeOthers`:
8,945 geometries. Every pair approaches with risk of collision stated, its
bearing steady. Relabelling a scene's vessels gives the same scene, so each
is walked once: 8,699,340 in sight. Out of sight no precedence entry can give
a yielding role, so one scene stands for all of them, as Part B pins an axis
nothing reads: 8,699,341 scenes.

## Reading a scene

Each vessel takes every seat: `evaluateVessels` with her as self and the
other two as its others. Her roles in each pair are the edges out of her: an
edge runs to a vessel she keeps out of the way of, by `role:give-way` or
`role:keep-clear`. Rule 8(f)(iii) leaves a vessel not to be impeded bound by
the steering rules, so `role:shall-not-impede` orders no pair.

| verdict       | the give-way graph                                                     |
| ------------- | ---------------------------------------------------------------------- |
| contradictory | some pair has an edge both ways: a pairwise reading, Part B's to judge |
| unresolved    | otherwise, some pair has no edge either way                            |
| cyclic        | otherwise, the three edges run round: A to B, B to C, C to A           |
| consistent    | otherwise, the three edges make a total order                          |

A pair's reading in a seat turns only on the two vessels, their bearings of
each other and the visibility, while the encounter entries read nothing else
that varies. The walk keeps each reading once, taken from `evaluateVessels`
in the first scene that meets it, and refuses data where an entry reads more.
`test/multivessel.test.ts` checks memoised scenes against scenes read whole.

## Counts

The default sample, 1 scene in 10, ~13 s on one core:

| scenes walked | consistent | cyclic | unresolved | contradictory | cycle classes |
| ------------- | ---------- | ------ | ---------- | ------------- | ------------- |
| 869,935       | 438,710    | 15,901 | 126,674    | 288,650       | 51            |

Of 292,830 contradictory pairs, 274,022 are 13(a) both ways: two latched
overtakings, or each vessel abaft the other's beam with the pair approaching.
11,051 are 15(a) both ways, each vessel with the other on her starboard side,
and 7,757 are 18(f)(i) both ways, two WIG craft.

Every cycle class runs through 13(a) but one: three power-driven vessels each
with the next on her starboard bow, 15(a) all round.

## The catalogue

[`findings/README.md`](findings/README.md) has one row per cycle class, the
entries on its three arcs. Each class has a witness in `CYC-nn.json`: the
vessels, the pair facts, the six bearings, and a sentence of prose citing the
paragraphs. A run rewrites `findings/` from what it walked and says which
walk wrote it. Status and triage notes live in `findings/triage.json`, the
ids in `findings/ids.json`, as for [the conformance register](../conformance/findings/README.md).

## What this does not model

Kinematics and timing: a scene is bearings, not courses and speeds, so a
pair each abaft the other's beam still approaches. History and windward are
per vessel, as `Vessels` carries them: a latched overtaking holds against
both others, and `geo:windward`, a fact of a pair, is never stated, so Rule
12(a)(ii) and (iii) never fire. No scene is in a narrow channel or a traffic
lane. Resolving a cycle, and the model above the pair, are for a person and
an ADR ([colregs#135](https://github.com/mark-brannan/colregs/issues/135)).

## Files

- `scene.ts` — the bearing arcs, geometry witnesses, kinds, and one scene
  read from a seat.
- `classify.ts` — the give-way graph, its verdict, and cycle class keys.
- `walk.ts` — the scene space, relabelling, the pair memo, and the tally.
- `run.ts` — the command line and the catalogue writer.
- `findings/` — the generated catalogue, and the hand-maintained
  `triage.json`.
