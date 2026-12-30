--------------------------- MODULE TwoVesselTrace ---------------------------
(***************************************************************************)
(* TwoVessel with its own reading of each state written beside the state,  *)
(* so that a counterexample carries the encounter type and the roles as    *)
(* the spec has them and traces.ts restates neither. reads is a function   *)
(* of the state: it adds no states and no behaviours.                      *)
(***************************************************************************)
EXTENDS TwoVessel

VARIABLE reads

Reads == [type |-> Type, role |-> [v \in V |-> Role(v)]]

TraceSpec == Init /\ reads = Reads /\ [][Next /\ reads' = Reads']_<<vars, reads>>
=============================================================================
