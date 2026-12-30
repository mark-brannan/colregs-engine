# Two and three vessels under the steering rules, in TLA+

✎ **Pencil.** Steps P4.2 and P4.3 of the
[research programme](../../docs/research-programme.md): an abstract
two-vessel spec, Rules 13 to 19, and a [three-vessel one](#three-vessels),
Rules 13 to 17, checked by TLC as an offline oracle. Invariant names follow
colregs [`docs/part-b-invariants.md`](https://github.com/mark-brannan/colregs/blob/main/docs/part-b-invariants.md);
`Inv13d` is `INV-13d`.

```
npm run tla                          # six readings, then three vessels
npm run tla -- --only=Q55-reset      # one reading
npm run tla -- --only=three-vessels
```

A reading is one TLC pass over the whole state space plus a pass per
expected counterexample, on one worker: 15k to 107k distinct states, up to 203 s
a full pass (`run.ts` caps a run at that slowest figure, wall-clock: a timeout
at high load is reported as `TIME`, exit 3, and means rerun, not a spec fault),
the counterexamples in seconds. Not in `npm test` and
not in CI. TLC is `$TLA2TOOLS`, else `research/tla/.tools/tla2tools.jar`:

```
gh release download v1.7.4 --repo tlaplus/tlaplus --pattern tla2tools.jar --dir research/tla/.tools
sha256sum research/tla/.tools/tla2tools.jar   # 936a2620…0e88, as expectations.json
```

## The two-vessel model

State: the deeming sector of the moment (overtaking by either vessel,
head-on, crossing with either on the other's starboard side, past and
clear), which side and end of the beam each sees the other, visibility
(in sight, or fog), the 13(d) overtaking history, the Rule 17 phase per
vessel, and what each duty remembers. Geometry and conditions change
nondeterministically; vessels manoeuvre freely, lawful or not.

Classification and roles are the data's: 13(d) armed at deeming (`Q-51`),
broad (`Q-52`), with the other vessel's sector test suppressed while a
history stands (`Q-47`); roles from the encounter type; no role in fog
(`INV-19a-noroles`); not in sight is Rule 19 (`Q-56` closed). Phases are
monotone (`Q-54`) and phase 2 is an exception (`Q-53`).

Conduct is a `Breach` predicate per invariant over a state and a
manoeuvre. The undetermined terms enter as inputs, not numbers: `due` is
"early" (16) and "ample time" (19(d)); `admits` is "the circumstances of
the case"; when they do not admit, the only manoeuvre that avoids is the
one the caveat forbids. What TLC checks of conduct is that the duties can
be met together: every reachable state leaves each vessel a lawful
manoeuvre.

## Readings

Each open reading is a `CONSTANT`. `base` is the reading under which every
check holds; each other run changes one.

| run               | reading                                                         | fails, with a counterexample                                    |
| ----------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| `base`            | `Q31` excusable, `Q55` persist, `Q57` attachment, `Trigger` lag | nothing                                                         |
| `Q31-binding`     | the caveat never excuses                                        | `Inv15aNotAhead`, `Inv17c`, `Inv19d1`, `Inv19d2`, `Satisfiable` |
| `Q55-reset`       | Section II starts afresh after fog                              | `Inv13d`, `Inv13dDuty`, `Prop17PhasesMonotone`                  |
| `Q57-steady`      | a turn in progress may complete                                 | `Inv17a1`                                                       |
| `trigger-perfect` | apparent at the first non-compliant state                       | `Prop17a2TriggerLag`                                            |
| `trigger-free`    | apparent whenever, a free input                                 | `Inv17a2TriggerReal`, `Prop17a2TriggerLag`                      |

What the counterexamples show:

**`Q-31` binding.** Where the circumstances do not admit, a duty to act
meets a caveat forbidding the only avoiding manoeuvre: the give-way vessel
of a crossing whose only way clear crosses ahead (15(a)); in fog, a turn
to port for a vessel forward of the beam (19(d)(i)) or toward one abaft
it (19(d)(ii)). In phase 2 of a crossing, 17(c) leaves the stand-on
vessel holding on as the only lawful choice, and 17(a)(ii)'s permission
empty. `Inv17b` holds either way: 17(c) does not reach phase 3.

**`Q-55` reset.** Five states: an overtaking drawn onto the bow, fog, sight
regained, and the pair reads head-on. The reclassification 13(d) forbids
happens by way of the fog; the duty moves and the phase falls back.

**`Q-57`** and **`Trigger`** each show their options apart: a phase 1
departure that `steady` permits; phase 2 without non-compliance (`free`),
or at its first state (`perfect`).

## Checks

|                                           | checks                                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Held under every reading                  | `Inv14a`, `Inv16`, `Inv17a2Permission`, `Inv17b`, `Prop17d`, `Inv17Phases`, `Inv19dDetermine`, `Inv19dAction` |
| Cross-rule, single-state                  | `InvPartition`, `InvRolesExclusive`, `Inv17a1Scope`, `Inv19aNoroles`, `TypeOK`                                |
| Reachability, failing under every reading | the six `Never…` checks, each a state some check above reads                                                  |

`Inv17a2Permission` and `Inv19dAction` are stated where no caveat reaches;
where one does, they are `Inv17c` and `Inv19d1`/`Inv19d2`.

## Traces as fixtures

```
npm run tla:traces   # writes both trace files, about 2 min of CPU; needs TLC
```

`traces.json` holds the counterexamples as `evaluateCompliance` fixtures: every
check in the table of readings, and the `Never…` checks under `base`. `npm test`
replays them without TLC: at each state the engine must give the spec's encounter
type and roles, and over the window the phases of 13(d), 16 and 17.

`concretise.ts` makes a state a Situation, `self` being vessel `a`. Each sector
becomes one bearing inside it and each step 60 s: an order of sectors, not a track.

The engine reads 17(a)(ii) from a stand-on vessel turning; in the spec it is the
other's non-compliance being apparent, and phase 3 is 17(b). Where these differ,
`expect` is what the Situations state, `expect_when_modelled` what the spec has,
and `gap` says why. No verdict is compared: colregs has no conduct entries.

## What it does not cover

`INV-19e` (its subject is not a pair). Rule 18's ranks and sailing vessels:
both vessels are power-driven. Risk of collision is not a gate (`Q-50`
wide). Kinematics: which manoeuvre avoids collision is an input, not
reachability over a manoeuvring envelope, and "early", "ample time" and
"so close" are one boolean each, not durations (P4.4).

## Three vessels

`ThreeVessel.tla` puts three power-driven vessels in sight of one another,
each pair under the two-vessel model's reading of Rules 13 to 17, and looks for
a circular wait, the condition that deadlocks a set of processes: each vessel
owes action to one of the others and is held to her course and speed by the
third. The whole state space is 85,387 states, 105 s in one pass.

TLC finds it in four states, with no vessel in breach of any duty. By crossings
(`NeverCircleCrossing`; `InvWaitEnds` stops at the same thing by overtakings):

| state | what changes                    | `a`                    | `b`                    | `c`                    |
| ----- | ------------------------------- | ---------------------- | ---------------------- | ---------------------- |
| 1     | all clear                       |                        |                        |                        |
| 2     | `a` has `b` to starboard, 15(a) | owes `b`, free to act  | held for `a`           |                        |
| 3     | `c` has `a` to starboard        | owes `b`, held for `c` | held for `a`           | owes `a`, free to act  |
| 4     | `b` has `c` to starboard        | owes `b`, held for `c` | owes `c`, held for `a` | owes `a`, held for `b` |

Rule 16 tells each to act and 17(a)(i) tells each to hold. A manoeuvre
that avoids both others is always on offer in the spec, so it is the duties
that conflict, not the sea room.

| check                                                | says                                                                                                                                  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `Satisfiable` fails                                  | with no circle: a vessel giving way to one and standing on to another has no lawful manoeuvre once it is time to act                  |
| `InvPairSatisfiable`, `InvConflict`                  | one encounter alone never does this; that pair of duties is the only conflict                                                         |
| `InvEndlessIsCircle`                                 | short of a circle, the wait ends at a vessel who is free to act or has acted                                                          |
| `InvCircleBinds`                                     | in a circle nobody may act, until one has acted already or been seen not to                                                           |
| `InvCircleOpens`                                     | either opens it: early action before the circle closed, or one vessel's failure, by way of 17(a)(ii)                                  |
| `NeverCircleCrossing` … `NeverCircleOvertaking` fail | the four cycles of power-driven vessels in [the catalogue](../multivessel/findings/README.md) are reached: `CYC-51`, `19`, `08`, `07` |
| `NeverCircleDrawnOut` fails                          | a circle the bearings of the moment do not show, one arc of it carried by 13(d)                                                       |

`npm run tla:traces` writes the counterexamples to `three-vessel-traces.json`,
each state with a triangle that puts the vessels in its sectors: a still, not a
track. `npm test` reads every pair of every state through the engine.

The time to act, and its being apparent that the give-way vessel is not acting,
are one boolean each per pair, in that order. The geometry moves freely, so a
circle may also open by the vessels drawing clear; the spec does not say how
likely that is. Fog, the caveats of `Q-31`, 17(b) and Rule 18's ranks are left
out. That 17(a)(i) still binds a vessel who must also keep out of another's way
is the pairwise reading; what the Rules, 2(b) among them, make of the conflict
is [colregs#135](https://github.com/mark-brannan/colregs/issues/135)'s.
