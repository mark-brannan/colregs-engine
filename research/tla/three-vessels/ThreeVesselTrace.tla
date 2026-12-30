-------------------------- MODULE ThreeVesselTrace --------------------------
(***************************************************************************)
(* ThreeVessel with its own reading of each state written beside the state *)
(* as TwoVesselTrace does: each pair's encounter type, whom each vessel    *)
(* gives way to, whom she waits for, and whether the duties run in a       *)
(* circle. reads is a function of the state: it adds no states.            *)
(***************************************************************************)
EXTENDS ThreeVessel

VARIABLE reads

Reads ==
  [type |-> [p \in Pairs |-> Type(p)],
   gives_way |-> [v \in V |-> {w \in Others(v) : GivesWay(v, w)}],
   waits_for |-> [v \in V |-> WaitsFor(v)],
   circle |-> Circle]

TraceSpec == Init /\ reads = Reads /\ [][Next /\ reads' = Reads']_<<vars, reads>>
=============================================================================
