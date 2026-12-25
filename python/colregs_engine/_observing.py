"""Self's notes of one other vessel read backwards: the fact records under
which she would lawfully show the lights made out and sound the signals heard.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from functools import cache
from itertools import product

from ._data import LIGHTS, entries_in_force
from ._signals import read_signals

# What she is tried as: a power-driven or a sailing vessel underway, engaged
# in nothing.
_HYPOTHESES = [
    {
        "fact:propulsion": propulsion,
        "fact:activity": "activity:none",
        "fact:position": "position:underway",
        "fact:making_way": making_way,
        "fact:visibility": visibility,
    }
    for propulsion, visibility, making_way in product(
        ("propulsion:power", "propulsion:sail"),
        ("visibility:good", "visibility:restricted"),
        (True, False),
    )
]

# Every bearing to try where self's off her bow is not known, clear of the
# whole and half degrees where arcs meet.
_ALL_ROUND = [step / 2 + 0.25 for step in range(720)]


@dataclass(frozen=True)
class Candidate:
    """What she could be, and whether some reading of the notes that says so
    has her in sight."""

    fact: dict
    in_sight: bool


@cache
def _displays(jurisdiction):
    return [
        (hypothesis, display)
        for hypothesis in _HYPOTHESES
        for display in read_signals(hypothesis, jurisdiction)["displays"]
    ]


def read_notes(other, jurisdiction):
    """(candidates, paths of the inferred notes that decide between them); no
    candidates where the notes say nothing of what she is.

    A note only inferred to be hers is read both ways, as hers and as not."""
    entries = entries_in_force(jurisdiction)

    @cache
    def could_be(lights, signals):
        """The facts of each candidate, keyed by their items."""
        if not lights and not signals:
            return {frozenset(): {}}
        found = {}
        for hypothesis, display in _displays(jurisdiction):
            says_so = _entries_showing(display, lights, signals, other.aspect, entries)
            if says_so is not None:
                keys = {key for id in says_so for key in _keys_read(entries[id]["when"])}
                fact = {key: value for key, value in hypothesis.items() if key in keys}
                found.setdefault(frozenset(fact.items()), fact)
        return found

    legible = [n for n in other.notes if n.lights or n.signal]
    doubtful = [n for n in legible if n.inferred]
    # A sighting with nothing made out reads as nothing, but if it was hers
    # she was in sight.
    glimpsed = any(n.means == "visual" for n in other.notes if n not in legible)

    facts, in_sight, readings = {}, set(), []
    for choice in range(1 << len(doubtful)):
        held = [n for k, n in enumerate(doubtful) if choice >> k & 1]
        hers = [n for n in legible if not n.inferred] + held
        found = could_be(
            frozenset(part for n in hers for light in n.lights for part in _parts(light)),
            frozenset(n.signal for n in hers if n.signal),
        )
        facts = {**facts, **found}
        readings.append((held, found.keys()))
        if other.in_sight or glimpsed or any(n.means == "visual" for n in held):
            in_sight |= found.keys()
    if not any(facts):
        return [], []

    def reached(note, hers):
        return {key for held, keys in readings if (note in held) == hers for key in keys}

    return (
        [Candidate(fact, key in in_sight) for key, fact in facts.items()],
        [f"{n.path}.of" for n in doubtful if reached(n, True) != reached(n, False)],
    )


def _entries_showing(display, lights, signals, aspect, entries):
    """The entries by which `display` shows these lights toward self and sounds
    these signals; None where it does not."""
    says_so = set()
    if lights:
        shown = [
            (part, light["source_entry"], light["modality"] == "modality:shall")
            for light in display["lights"]
            for part in _parts(light["spec"]["light"])
        ]
        if lights - {part for part, _, _ in shown}:
            return None
        bearings = [
            bearing
            for bearing in (_ALL_ROUND if aspect is None else [aspect])
            if all(_shows_toward(light, bearing) for light in lights)
        ]
        if not bearings:
            return None
        # A light she must show there bears on what she is, made out or not.
        says_so |= {
            id
            for part, id, required in shown
            if part in lights or (required and all(_shows_toward(part, b) for b in bearings))
        }
    for signal in signals:
        id = next((id for id in display["entries"] if _sounds(entries[id], signal)), None)
        if id is None:
            return None
        says_so.add(id)
    return says_so


def _parts(light):
    """Sidelights are two lights, each with its own arc."""
    return LIGHTS.get(light, {}).get("components", [light])


def _shows_toward(light, bearing):
    arc = LIGHTS.get(light, {}).get("arc")
    if arc is None:
        return True
    start, end = arc["from_deg"], arc["to_deg"]
    if start <= end:
        return start <= bearing <= end
    return bearing >= start or bearing <= end


def _sounds(entry, heard):
    return any(
        len(signal["sequence"]) == len(heard)
        and all(
            sound["element"] == element
            and (
                count >= sound.get("count", 1)
                if sound.get("at_least")
                else count == sound.get("count", 1)
            )
            for sound, (element, count) in zip(signal["sequence"], heard)
        )
        for signal in entry.get("signal", ())
    )


def _keys_read(when):
    """The fact keys a predicate reads, at any depth."""
    if isinstance(when, Mapping):
        for key, value in when.items():
            if key.startswith("fact:"):
                yield key
            yield from _keys_read(value)
    elif isinstance(when, list):
        for each in when:
            yield from _keys_read(each)
