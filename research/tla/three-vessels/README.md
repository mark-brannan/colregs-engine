# Three vessels and the circular duty, in TLA+

```
npm run tla -- --only=three-vessels   # needs TLC, as ../README.md says
```

✎ **Pencil.** Step P4.3 of the
[research programme](../../../docs/research-programme.md). `ThreeVessel.tla`
puts three power-driven vessels in sight of one another, each pair read as
[the two-vessel spec](../README.md) reads Rules 13 to 17, and looks for a
circular wait, the condition that deadlocks a set of processes: each vessel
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

| check                                                | says                                                                                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `Satisfiable` fails                                  | with no circle: once it is time to act, giving way to one and standing on to another cannot both be done                                 |
| `InvPairSatisfiable`, `InvConflict`                  | one encounter alone never does this; that pair of duties is the only conflict                                                            |
| `InvEndlessIsCircle`                                 | short of a circle, the wait ends at a vessel who is free to act or has acted                                                             |
| `InvCircleBinds`                                     | in a circle nobody may act, until one has acted already or been seen not to                                                              |
| `InvCircleOpens`                                     | either opens it: early action before the circle closed, or one vessel's failure, by way of 17(a)(ii)                                     |
| `NeverCircleCrossing` … `NeverCircleOvertaking` fail | the four cycles of power-driven vessels in [the catalogue](../../multivessel/findings/README.md) are reached: `CYC-51`, `19`, `08`, `07` |
| `NeverCircleDrawnOut` fails                          | a circle the bearings of the moment do not show, one arc of it carried by 13(d)                                                          |

`npm run tla:traces` writes the counterexamples to `traces.json`, each state
with a triangle that puts the vessels in its sectors: a still, not a track.
`npm test` reads every pair of every state through the engine.

The time to act, and its being apparent that the give-way vessel is not acting,
are one boolean each per pair, in that order. The geometry moves freely, so a
circle may also open by the vessels drawing clear; the spec does not say how
likely that is. Fog, the caveats of `Q-31`, 17(b) and Rule 18's ranks are left
out. That 17(a)(i) still binds a vessel who must also keep out of another's way
is the pairwise reading; what the Rules, 2(b) among them, make of the conflict
is [colregs#135](https://github.com/mark-brannan/colregs/issues/135)'s.
