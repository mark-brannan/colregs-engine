---------------------------- MODULE ThreeVessel ----------------------------
(***************************************************************************)
(* Three power-driven vessels in sight of one another, each pair under    *)
(* Rules 13 to 17 as TwoVessel.tla has it: a nondeterministic sector, the *)
(* 13(d) overtaking history, whether the time for action has come, and    *)
(* whether the stand-on vessel is still held to 17(a)(i). TLC looks for a *)
(* circular wait: three vessels each owing action to one of the others    *)
(* and each held to her course and speed by the third.                    *)
(*                                                                         *)
(* A manoeuvre is what it does for each pair at once: a change of course  *)
(* or speed, and the set of vessels it avoids. One that avoids both       *)
(* others is always on offer, so where no lawful manoeuvre exists it is   *)
(* the duties that conflict, not the sea room.                            *)
(*                                                                         *)
(* The rules are restated here, not taken from TwoVessel.tla: its state   *)
(* is one pair, and here a duty to one vessel meets a duty to another. A  *)
(* change to a reading there is made here too.                            *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, TLC

CONSTANT V

ASSUME Cardinality(V) = 3

\* The vessels are interchangeable, so TLC checks one of each relabelling.
Mirror == Permutations(V)
Pairs == {p \in SUBSET V : Cardinality(p) = 2}
Others(v) == V \ {v}
Rest(p, v) == CHOOSE w \in p : w # v

(* The sectors of a pair, by whose name each is: Over(v), v is deemed to  *)
(* be overtaking the other (13(b)); Cross(v), the other is on v's         *)
(* starboard side (15(a)). A pair past and clear, or passing so that      *)
(* neither 13, 14 nor 15 reads it, is Clear, at whatever bearings.        *)
Over(v) == [k |-> "over", by |-> {v}]
Cross(v) == [k |-> "cross", by |-> {v}]
HeadOn == [k |-> "head", by |-> {}]
Clear == [k |-> "clear", by |-> {}]
SectorsOf(p) == {HeadOn, Clear} \cup {Over(v) : v \in p} \cup {Cross(v) : v \in p}

(* Of the 125 ways three pairs can each be in a sector, four cannot be    *)
(* drawn as a triangle: three head-on pairs, and a vessel overtaking both *)
(* of two that meet head-on. test/tla-three-traces.test.ts derives them.         *)
Drawable(g) ==
  /\ \E p \in Pairs : g[p] # HeadOn
  /\ ~\E v \in V : g[Others(v)] = HeadOn /\ \A w \in Others(v) : g[{v, w}] = Over(v)

VARIABLES
  geo,    \* geo[p]: the sector the pair is in
  hist,   \* 13(d): hist[p], the overtaking vessel of this encounter, if any
  due,    \* the time for action has come in the pair: 14(a), 16
  late,   \* 17(a)(ii): apparent that the give-way vessel is not acting
  acted   \* acted[p]: who has taken the avoiding action she owed

vars == <<geo, hist, due, late, acted>>

---------------------------------------------------------------------------
(* Classification and roles, pair by pair, as in TwoVessel.tla.          *)

EType(g, h) ==
  IF g = Clear THEN "none"
  ELSE IF h # {} THEN "overtaking"
  ELSE IF g = HeadOn THEN "head-on"
  ELSE IF g.k = "cross" THEN "crossing"
  ELSE "none"

\* Who owes the pair avoiding action: the give-way vessel, or both head-on.
Owing(p, g, h) ==
  CASE EType(g, h) = "overtaking" -> h
    [] EType(g, h) = "crossing" -> g.by
    [] EType(g, h) = "head-on" -> p
    [] OTHER -> {}

\* 13(d), armed at 13(b)'s deeming (Q-51); while one vessel's history
\* stands the other's sector test is suppressed (Q-47).
Armed(g, h) == IF h = {} /\ g.k = "over" THEN g.by ELSE h

Type(p) == EType(geo[p], hist[p])
GivesWay(v, w) ==
  Type({v, w}) \in {"overtaking", "crossing"} /\ v \in Owing({v, w}, geo[{v, w}], hist[{v, w}])
StandsOn(v, w) == GivesWay(w, v)

---------------------------------------------------------------------------
(* Conduct. One Breach per rule, over a vessel and a manoeuvre.          *)

Hold == [departs |-> FALSE, avoids |-> {}]
Depart(s) == [departs |-> TRUE, avoids |-> s]
Moves(v) == {Hold} \cup {Depart(s) : s \in SUBSET Others(v)}

\* The vessels v still owes action, and those of them she owes it now.
Owes(v) == {w \in Others(v) :
  LET p == {v, w} IN v \in Owing(p, geo[p], hist[p]) /\ v \notin acted[p]}
OwesNow(v) == {w \in Owes(v) : due[{v, w}]}
\* The vessels v must hold her course and speed for, and those who have released her.
HeldBy(v) == {w \in Others(v) : StandsOn(v, w) /\ ~late[{v, w}]}
ReleasedBy(v) == {w \in Others(v) : StandsOn(v, w) /\ late[{v, w}]}

Breach14a(v, m) == \E w \in OwesNow(v) : Type({v, w}) = "head-on" /\ w \notin m.avoids
Breach16(v, m) == \E w \in OwesNow(v) : GivesWay(v, w) /\ w \notin m.avoids
Breach17a1(v, m) == m.departs /\ HeldBy(v) # {}
\* Q-53, an exception: the only lawful departure avoids collision.
Breach17a2(v, m) == m.departs /\ ~(ReleasedBy(v) \subseteq m.avoids)

Lawful(v, m) == ~(Breach14a(v, m) \/ Breach16(v, m) \/ Breach17a1(v, m) \/ Breach17a2(v, m))

---------------------------------------------------------------------------
(* Steps. One pair changes at a time: two bearings do not cross their     *)
(* limits at the same instant. Vessels manoeuvre freely, but only a       *)
(* lawful manoeuvre changes what is owed, so the others are left out.     *)

Init ==
  /\ geo = [p \in Pairs |-> Clear] /\ hist = [p \in Pairs |-> {}]
  /\ due = [p \in Pairs |-> FALSE] /\ late = [p \in Pairs |-> FALSE]
  /\ acted = [p \in Pairs |-> {}]

NewSector(p) ==
  \E g \in SectorsOf(p) \ {geo[p]} :
    LET h == IF g = Clear THEN {} ELSE Armed(g, hist[p])
        \* A pair that is over, or whose action is now another's to take, starts afresh.
        same == g # Clear /\ Owing(p, g, h) = Owing(p, geo[p], hist[p])
    IN /\ geo' = [geo EXCEPT ![p] = g]
       /\ Drawable(geo')
       /\ hist' = [hist EXCEPT ![p] = h]
       /\ due' = [due EXCEPT ![p] = @ /\ same]
       /\ late' = [late EXCEPT ![p] = @ /\ same]
       /\ acted' = [acted EXCEPT ![p] = IF same THEN @ ELSE {}]

TimeToAct(p) ==
  /\ Type(p) # "none" /\ ~due[p]
  /\ due' = [due EXCEPT ![p] = TRUE]
  /\ UNCHANGED <<geo, hist, late, acted>>

\* A step after the time to act has come, so never at the first late instant.
Apparent(p) ==
  /\ due[p] /\ ~late[p] /\ \E v \in p : GivesWay(v, Rest(p, v)) /\ v \notin acted[p]
  /\ late' = [late EXCEPT ![p] = TRUE]
  /\ UNCHANGED <<geo, hist, due, acted>>

Act(v) ==
  \E m \in Moves(v) :
    /\ m.avoids \cap Owes(v) # {} /\ Lawful(v, m)
    /\ acted' = [p \in Pairs |->
         IF v \in p /\ Rest(p, v) \in m.avoids \cap Owes(v) THEN acted[p] \cup {v} ELSE acted[p]]
    /\ UNCHANGED <<geo, hist, due, late>>

Next == (\E p \in Pairs : NewSector(p) \/ TimeToAct(p) \/ Apparent(p)) \/ \E v \in V : Act(v)
Spec == Init /\ [][Next]_vars

---------------------------------------------------------------------------
(* Waiting. v is free when she can lawfully take all the action she owes. *)
(* One who is not waits for whoever she stands on to: for that vessel to  *)
(* act, and the pair to be past and clear.                                *)

Free(v) == \E m \in Moves(v) : m.departs /\ Lawful(v, m) /\ Owes(v) \subseteq m.avoids
WaitsFor(v) == IF Owes(v) = {} \/ Free(v) THEN {} ELSE HeldBy(v)

\* With three vessels a wait that passes two others and has not ended is back where it began.
WaitEnds(v) == \A w \in WaitsFor(v) : \A u \in WaitsFor(w) : WaitsFor(u) = {}

Circle ==
  \E v \in V : \E w \in Others(v) : \E u \in V \ {v, w} :
    GivesWay(v, w) /\ GivesWay(w, u) /\ GivesWay(u, v)
Untouched == \A p \in Pairs : acted[p] = {} /\ ~late[p]

---------------------------------------------------------------------------
(* Checks that hold.                                                     *)

TypeOK ==
  /\ \A p \in Pairs :
       /\ geo[p] \in SectorsOf(p) /\ hist[p] \in {{}} \cup {{v} : v \in p}
       /\ due[p] \in BOOLEAN /\ late[p] \in BOOLEAN /\ acted[p] \subseteq p
  /\ Drawable(geo)
InvPartition == \A p \in Pairs : geo[p] # Clear => Type(p) # "none"
InvRolesExclusive == \A v \in V : \A w \in Others(v) : ~(GivesWay(v, w) /\ GivesWay(w, v))
Prop13d ==
  [][\A p \in Pairs : geo'[p] # Clear /\ hist[p] # {} => hist'[p] = hist[p]]_vars

\* Each pair alone, as TwoVessel.tla finds: with one encounter the duties can be met.
InvPairSatisfiable ==
  Cardinality({p \in Pairs : geo[p] # Clear}) <= 1
    => \A v \in V : \E m \in Moves(v) : Lawful(v, m)
\* The only conflict is action owed to one vessel against 17(a)(i) toward another.
InvConflict ==
  \A v \in V : (\A m \in Moves(v) : ~Lawful(v, m)) => OwesNow(v) # {} /\ HeldBy(v) # {}
\* A wait without end is a give-way circle ...
InvEndlessIsCircle == (\E v \in V : ~WaitEnds(v)) => Circle
\* ... in which nobody is free, until one has acted or been seen not to.
InvCircleBinds == Circle /\ Untouched => \A v \in V : ~Free(v) /\ ~WaitEnds(v)
\* Either opens it: action taken before the circle closed, or one vessel's failure to act.
InvCircleOpens == Circle /\ ~Untouched => \A v \in V : WaitEnds(v)

(* Checks that fail, with three vessels, on a trace where every vessel    *)
(* has done all the Rules ask of her.                                     *)

Satisfiable == \A v \in V : \E m \in Moves(v) : Lawful(v, m)
InvWaitEnds == \A v \in V : WaitEnds(v)

(* Reachability: each fails, naming a state some check above reads. The   *)
(* first four are the give-way cycles of power-driven vessels in          *)
(* research/multivessel, by how many of the three arcs are overtakings.   *)

Overtakings == Cardinality({p \in Pairs : Type(p) = "overtaking"})
NeverCircleCrossing == ~(Circle /\ Untouched /\ Overtakings = 0)
NeverCircleOneOvertaking == ~(Circle /\ Untouched /\ Overtakings = 1)
NeverCircleTwoOvertaking == ~(Circle /\ Untouched /\ Overtakings = 2)
NeverCircleOvertaking == ~(Circle /\ Untouched /\ Overtakings = 3)
\* A circle the sectors of the moment do not show: 13(d) carries an arc of it.
NeverCircleDrawnOut ==
  ~(Circle /\ Untouched /\ \E p \in Pairs : geo[p].by # hist[p] /\ hist[p] # {})
NeverCircleActed == ~(Circle /\ \E p \in Pairs : acted[p] # {} /\ ~late[p])
NeverCircleLate == ~(Circle /\ \E p \in Pairs : late[p])
=============================================================================
