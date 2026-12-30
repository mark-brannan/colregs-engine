// Three vessels in sight of one another, each pair read by Rules 12, 13, 15
// and 18, and the give-way cycles among them. README.md says what is checked.
//
// Angles are Ints in units of 11.25 degrees, 32 to the circle: every bearing
// a rule compares against (0, 11.25, 112.5, 247.5, 348.75) is a whole number
// of units. The rules are written here by hand from the entries of colregs'
// data/applicability.json, not generated from them.
module ThreeVessels

// ---------------------------------------------------------------- bearings

abstract sig Arc {}
one sig FineStarboard, Starboard, Abaft, Port, FinePort extends Arc {}

fun from[a: Arc]: Int {
  a = FineStarboard => 0 else a = Starboard => 1 else a = Abaft => 10
  else a = Port => 22 else 31
}
fun to[a: Arc]: Int {
  a = FineStarboard => 1 else a = Starboard => 10 else a = Abaft => 22
  else a = Port => 31 else 32
}

// ----------------------------------------------------------------- vessels

abstract sig Propulsion {}
one sig Power, Sail, Oars extends Propulsion {}

// Rule 18 classes; a vessel under oars has none.
abstract sig Class {}
one sig PowerDriven, Sailing, Cbd, Wig, Fishing, Ram, Nuc extends Class {}

abstract sig Side {}
one sig WindToPort, WindToStarboard extends Side {}

abstract sig Vessel {
  propulsion: one Propulsion,
  class: lone Class,
  wind: lone Side,
  bearing: Vessel -> lone Arc, // the arc each other vessel bears in, off her bow
  yields: Vessel -> Entry      // whom she keeps out of the way of, by which entry
}
one sig A, B, C extends Vessel {}
sig Overtaking in Vessel {}    // 13(d): her overtaking has latched

fact Vessels {
  all v: Vessel {
    v.class = Sailing implies v.propulsion = Sail
    v.class in PowerDriven + Cbd + Wig implies v.propulsion = Power
    no v.class iff v.propulsion = Oars
    some v.wind iff v.propulsion = Sail
    all w: Vessel | one v.bearing[w] iff v != w
  }
}

// The kinds the walk in research/multivessel takes: a vessel fishing,
// restricted or not under command is under power.
pred walkedKinds { all v: Vessel | v.propulsion = Sail implies v.class = Sailing }

// ---------------------------------------------------------------- triangle

// A vessel in arc s and another in arc t subtend, clockwise from the first,
// any angle in an open window. `turn` is 0 or 32: the window read as it
// stands, or a circle on.
fun least[s, t: Arc, turn: Int]: Int {
  let d = plus[minus[from[t], to[s]], turn] | d > 0 => d else 0
}
fun most[s, t: Arc, turn: Int]: Int {
  let d = plus[minus[to[t], from[s]], turn] | d < 16 => d else 16
}

// Three bearings-off-the-bow pairs are a triangle when interior angles can be
// drawn from the three windows that add to 180 degrees (16 units). Headings
// are free, so nothing else ties one vessel's bearings to another's.
pred round[a1, a2, b1, b2, c1, c2: Arc] {
  some i, j, k: 0 + 32 {
    least[a1, a2, i] < most[a1, a2, i]
    least[b1, b2, j] < most[b1, b2, j]
    least[c1, c2, k] < most[c1, c2, k]
    plus[least[a1, a2, i], plus[least[b1, b2, j], least[c1, c2, k]]] < 16
    plus[most[a1, a2, i], plus[most[b1, b2, j], most[c1, c2, k]]] > 16
  }
}
fact Triangle {
  let ab = A.bearing[B], ac = A.bearing[C], ba = B.bearing[A],
      bc = B.bearing[C], ca = C.bearing[A], cb = C.bearing[B] |
    round[ab, ac, bc, ba, ca, cb] or round[ac, ab, ba, bc, cb, ca]
}

// ------------------------------------------------------------------- rules

abstract sig Entry { overrides: set Entry }
abstract sig Rule18 extends Entry {}
one sig R12a_i, R13a, R15a, R18f_i extends Entry {}
one sig R18a_i, R18a_ii, R18a_iii, R18a_iv,
        R18b_i, R18b_ii, R18b_iii, R18c_i, R18c_ii extends Rule18 {}

fun r18a: set Entry { R18a_i + R18a_ii + R18a_iii + R18a_iv }
fun r18b: set Entry { R18b_i + R18b_ii + R18b_iii }
fun r18c: set Entry { R18c_i + R18c_ii }

fact Overrides {
  R12a_i.overrides = none
  R15a.overrides = none
  R13a.overrides = Rule18 + R18f_i + R12a_i
  R18f_i.overrides = r18a + R15a
  all e: r18a - R18a_iv | e.overrides = R15a
  R18a_iv.overrides = none
  all e: r18b | e.overrides = R12a_i
  all e: r18c | e.overrides = R12a_i + R15a
}

pred ranked[e: Entry, v, w: Vessel] {
  v.propulsion = Power and v.class not in Nuc + Ram + Fishing and
    (e = R18a_i and w.class = Nuc or e = R18a_ii and w.class = Ram or
     e = R18a_iii and w.class = Fishing or e = R18a_iv and w.class = Sailing)
  or v.class = Sailing and
    (e = R18b_i and w.class = Nuc or e = R18b_ii and w.class = Ram or
     e = R18b_iii and w.class = Fishing)
  or v.class = Fishing and
    (e = R18c_i and w.class = Nuc or e = R18c_ii and w.class = Ram)
}

// Entry e has v keep out of the way of w: both underway, in sight of one
// another and closing with risk of collision.
pred applies[e: Entry, v, w: Vessel] {
  e = R13a and (v in Overtaking or w not in Overtaking and w.bearing[v] = Abaft)
  or e = R12a_i and v.propulsion = Sail and w.propulsion = Sail
    and v.wind = WindToPort and w.wind = WindToStarboard and w not in Overtaking
  or e = R15a and v.propulsion = Power and w.propulsion = Power
    and no (v + w) & Overtaking
    and v.bearing[w] in FineStarboard + Starboard
    and w.bearing[v] != Abaft
    and not (v.bearing[w] + w.bearing[v] in FineStarboard + FinePort)
  or e = R18f_i and v.class = Wig
  or ranked[e, v, w] and w not in Overtaking
}

// An entry stands unless one that itself stands overrides it, whichever of
// the two vessels either is read for. The four layers follow `overrides`,
// which has no longer chain; LayersSuffice checks that.
fun inForce[v, w: Vessel]: set Entry { { e: Entry | applies[e, v, w] or applies[e, w, v] } }
fun stands[v, w: Vessel]: set Entry {
  let f = inForce[v, w],
      s1 = f & R13a,
      s2 = s1 + (f & R18f_i) - s1.overrides,
      s3 = s2 + (f & Rule18) - s2.overrides |
    s3 + (f & (R12a_i + R15a)) - s3.overrides
}
fact Yields {
  all v, w: Vessel | v.yields[w] =
    (v = w => none else { e: stands[v, w] | applies[e, v, w] })
}

// ------------------------------------------------------------------ cycles

// A keeps out of the way of B, B of C and C of A, and none the other way. By
// symmetry this is every cycle: the vessels' names carry nothing else.
pred cycle {
  some A.yields[B] and some B.yields[C] and some C.yields[A]
  no B.yields[A] and no C.yields[B] and no A.yields[C]
}
pred cycleBy[p, q, r: Entry] {
  cycle and A.yields[B] = p and B.yields[C] = q and C.yields[A] = r
}

// ------------------------------------------------- checks on the model itself

assert LayersSuffice {
  all v: Vessel, w: Vessel - v | let s = stands[v, w] |
    s = { e: inForce[v, w] | no e & s.overrides }
}
assert OneEntryPerArc {
  walkedKinds and cycle implies
    one A.yields[B] and one B.yields[C] and one C.yields[A]
}
// Every cycle but 15(a) all round runs through 13(a).
assert ThroughOvertaking {
  walkedKinds and cycle implies
    R13a in A.yields[B] + B.yields[C] + C.yields[A] or cycleBy[R15a, R15a, R15a]
}

// Every bearing from 0 to 31.5 in half units, so each bearing the rules
// compare against and one inside every gap between them. For two power-driven
// vessels with no overtaking latched, exactly one of 13(b), 14(b) and
// 15(a)'s crossing holds, with the boundary bearings where each puts them.
// The 15(a) crossing entry is itself written as the remainder of the other
// two, so what can fail here is 13(b) and 14(b) holding of one pair at once.
fun halves: set Int { { i: Int | i >= 0 and i < 64 } }
pred abaft[i: Int] { i > 20 and i < 44 }
pred ahead[i: Int] { i =< 2 or i >= 62 }
pred overtaking[i, j: Int] { abaft[i] or abaft[j] }
pred headOn[i, j: Int] { ahead[i] and ahead[j] }
pred crossing[i, j: Int] {
  not abaft[i] and not abaft[j] and (not ahead[i] or not ahead[j])
}
assert SectorsPartition {
  all i, j: halves {
    overtaking[i, j] or headOn[i, j] or crossing[i, j]
    not (overtaking[i, j] and headOn[i, j])
    not (overtaking[i, j] and crossing[i, j])
    not (headOn[i, j] and crossing[i, j])
  }
}

check LayersSuffice for 3 but 8 Int
check OneEntryPerArc for 3 but 8 Int
check ThroughOvertaking for 3 but 8 Int
check SectorsPartition for 3 but 8 Int
