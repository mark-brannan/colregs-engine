# Three vessels by sector, in Alloy

A second check on the [catalogue of give-way cycles](../multivessel/): the
same three-vessel scenes, stated as constraints and handed to a solver.

```
npm run alloy                  # everything: 94 to 109 s on one core, measured
npm run alloy -- --only=CYC    # the commands whose name starts so
```

Not in `npm test` and not in CI. Alloy is `$ALLOY_JAR`, else
`research/alloy/.tools/alloy.jar`, version 6.2.0, on Java 17 or later:

```
curl -fL --create-dirs -o research/alloy/.tools/alloy.jar https://repo1.maven.org/maven2/org/alloytools/org.alloytools.alloy.dist/6.2.0/org.alloytools.alloy.dist-6.2.0.jar
sha256sum research/alloy/.tools/alloy.jar   # 6037cbeee0e8423c1c468447ed10f5fcf2f2743a2ffc39cb1c81f2905c0fdb9d
```

## What it finds

The same 51 cycle classes. Each has a scene, and there is no other: the model
is finite, so the solver's "no counterexample" covers every scene in it.

| check               | says                                                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `CYC_nn`            | the catalogued class has a scene                                                                                                             |
| `NoOtherCycle`      | no cycle lies outside the catalogue                                                                                                          |
| `SAIL_nn`           | a class the catalogue lacks, below                                                                                                           |
| `NoOtherSail`       | with vessels of those kinds let in, nothing beyond the two lists                                                                             |
| `OneEntryPerArc`    | each arc of a cycle rests on one entry                                                                                                       |
| `ThroughOvertaking` | every cycle but 15(a) all round runs through 13(a)                                                                                           |
| `SectorsPartition`  | two power-driven vessels, none latched: never both 13(b) and 14(b), boundary bearings included; the data writes 15(a)'s crossing as the rest |
| `LayersSuffice`     | the model's reading of `rel:overrides` is complete                                                                                           |

## Where the two differ

**Triangles.** The walk finds its geometries by grid search, 8,945 of them.
Here two arcs off one bow bound the angle between the vessels in them, and the
six arcs make a triangle when three such angles can add to 180°, which is
exact: 9,953. The other 1,008 are slivers between the grid's steps. They hold
no new cycle class.

**Kinds.** The walk's vessels fishing, restricted in their ability to
manoeuvre or not under command are all under power. Under sail they add ten
classes, `SAIL_nn`: 12(a)(i) and 13(a) with an entry of 18(a), (b) or (c). A
vessel fishing under sail with the wind to port keeps out of the way of
another with it to starboard, who keeps out of the way of one not under
command, who is overtaking the first.

## The model

`ThreeVessels.als` is written by hand from colregs' encounter entries and
shares no code with the engine: a change to those entries changes the
catalogue, and this model disagrees until it is read again. Its assumptions
are [the walk's](../multivessel/README.md#what-this-does-not-model): in sight,
risk of collision, no channel or lane, windward not stated.

`run.ts` adds the catalogue's checks to it and compares the answers.
