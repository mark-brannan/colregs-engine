"""The circumstances record, checked and taken apart: self, and each other
vessel with what the detections and notes say of the two.

Assertions that contradict each other raise here, before any reading.
"""

from collections.abc import Mapping
from dataclasses import dataclass

from ._data import APPLICABILITY, LIGHTS
from ._facts import (
    ACTS,
    CONDITIONS,
    HISTORY,
    KINEMATICS,
    OWN_GEOMETRY,
    PAIR_GEOMETRY,
    is_number,
    read_facts,
)

NM_IN_M = 1852

_NOTE_MEANS = ("visual", "sound", "radar", "ais", "vhf")
_MEANS = (*_NOTE_MEANS, "assumed")
_NOTE_KEYS = ("means", "of", "inferred", "bearing_rel_deg", "range_nm", "lights", "signal")
_ELEMENTS = tuple(
    dict.fromkeys(
        sound["element"]
        for entry in APPLICABILITY["entries"]
        for signal in entry.get("signal", ())
        for sound in signal["sequence"]
    )
)
# On an other, these two are said by another key of hers.
_SAID_ELSEWHERE = {"geo:in_sight": "detected", "geo:range_m": "range_nm"}
_OTHER_GEOMETRY = {
    key: accepts
    for key, accepts in {**OWN_GEOMETRY, **PAIR_GEOMETRY}.items()
    if key not in _SAID_ELSEWHERE
}


@dataclass(frozen=True)
class Note:
    """One thing a vessel saw, heard or held, and whose it was if she knows.
    `signal` is (element, count) pairs; `bearing` is None for a mere arc."""

    path: str
    means: str
    of: str | None
    inferred: bool
    bearing: float | None
    range_nm: float | None
    lights: tuple[str, ...]
    signal: tuple[tuple[str, float], ...]


@dataclass(frozen=True)
class Other:
    """One other vessel as self's appraisal needs her. `fact` is None where
    nobody asserted one; `state` is her facts of every other class."""

    fact: dict | None
    state: dict
    bearing: float | None
    in_sight: bool | None
    pair: dict
    notes: tuple[Note, ...]

    @property
    def aspect(self):
        """The bearing of self off her bow, where it is known."""
        return self.state.get("geo:rel_bearing_deg")


@dataclass(frozen=True)
class Circumstances:
    """`fact` is None where the record has no self."""

    fact: dict | None
    state: dict
    conditions: dict
    others: tuple[Other, ...]


def read_circumstances(record):
    _check(record, Mapping, "circumstances")
    others = _check(record.get("others", ()), (list, tuple), "circumstances.others")
    conditions = read_facts(record.get("conditions", {}), "circumstances.conditions", CONDITIONS)
    given = {"circumstances.self": record["self"]} if "self" in record else {}
    given |= {f"circumstances.others[{i}]": other for i, other in enumerate(others)}
    ids = _ids(given)
    vessels = {where: _Vessel(vessel, where, ids) for where, vessel in given.items()}
    own = vessels.pop("circumstances.self", None)
    if own is None:
        # Nobody, so that the others are checked with or without a self.
        own = _Vessel({}, "circumstances.self", ids)
    else:
        _check_self(own)
    return Circumstances(
        fact=own.fact,
        state={**own.state, **own.facts("geo", OWN_GEOMETRY)},
        conditions=conditions,
        others=tuple(_read_other(own, her, conditions) for her in vessels.values()),
    )


_KINDS = {Mapping: "a mapping", (list, tuple): "a list", str: "a string", bool: "yes or no"}


def _check(value, kind, where):
    if not isinstance(value, kind):
        raise ValueError(f"{where} must be {_KINDS[kind]}, got {value!r}.")
    return value


def _number(record, key, where):
    if key in record and not is_number(record[key]):
        raise ValueError(f"{where}.{key} must be a number, got {record[key]!r}.")
    return record.get(key)


def _ids(vessels):
    ids = set()
    for where, vessel in vessels.items():
        if "id" in _check(vessel, Mapping, where):
            id = _check(vessel["id"], str, f"{where}.id")
            if id in ids:
                raise ValueError(f"{where}.id {id!r} is another vessel's too.")
            ids.add(id)
    return ids


class _Vessel:
    """What self and every other vessel share."""

    def __init__(self, record, where, ids):
        self.record = record
        self.where = where
        self.id = record.get("id")
        self._others = {id for id in ids if id != self.id}
        self.fact = read_facts(record["fact"], f"{where}.fact") if "fact" in record else None
        self.state = {
            **self.facts("kin", KINEMATICS),
            **self.facts("act", ACTS),
            **self.facts("hist", HISTORY),
        }
        noted = _check(record.get("observed", ()), (list, tuple), f"{where}.observed")
        self.notes = [self._note(n, f"{where}.observed[{i}]") for i, n in enumerate(noted)]
        self._detected = _check(record.get("detected", {}), Mapping, f"{where}.detected")
        # One set of means, against a map of them keyed by vessel.
        self.inline = bool(self._detected) and all(
            isinstance(v, bool) for v in self._detected.values()
        )
        for of, means in self._sets():
            for name, value in _check(means, Mapping, of).items():
                if name not in _MEANS:
                    raise ValueError(f"unknown means {name!r} in {of}; means: {', '.join(_MEANS)}.")
                _check(value, bool, f"{of}.{name}")

    def _sets(self):
        where = f"{self.where}.detected"
        if self.inline:
            return [(where, self._detected)]
        return [
            (f"{where}[{self._named(id, where)!r}]", means) for id, means in self._detected.items()
        ]

    def _named(self, id, where):
        if id not in self._others:
            raise ValueError(f"{where} names {id!r}, which is no other vessel's id.")
        return id

    def facts(self, key, vocabulary):
        return read_facts(self.record.get(key, {}), f"{self.where}.{key}", vocabulary)

    def _note(self, note, where):
        for key in _check(note, Mapping, where):
            if key not in _NOTE_KEYS:
                raise ValueError(f"unknown {where} key {key!r}; keys: {', '.join(_NOTE_KEYS)}.")
        means = note.get("means")
        if means not in _NOTE_MEANS:
            raise ValueError(f"{where}.means is one of {', '.join(_NOTE_MEANS)}, got {means!r}.")
        if "of" in note:
            self._named(_check(note["of"], str, f"{where}.of"), f"{where}.of")
        inferred = _check(note.get("inferred", False), bool, f"{where}.inferred")
        if inferred and "of" not in note:
            raise ValueError(f"{where}.inferred says whose it is taken for, so it needs an of.")
        if "lights" in note and means != "visual":
            raise ValueError(f"{where}.lights are made out by visual only.")
        if "signal" in note and means != "sound":
            raise ValueError(f"{where}.signal is heard by sound only.")
        bearing = note.get("bearing_rel_deg")
        if isinstance(bearing, Mapping):
            if not all(is_number(bearing.get(end)) for end in ("from_deg", "to_deg")):
                raise ValueError(f"{where}.bearing_rel_deg as an arc needs from_deg and to_deg.")
            bearing = None
        else:
            _number(note, "bearing_rel_deg", where)
        return Note(
            path=where.removeprefix("circumstances."),
            means=means,
            of=note.get("of"),
            inferred=inferred,
            bearing=bearing,
            range_nm=_number(note, "range_nm", where),
            lights=_lights(note.get("lights", ()), f"{where}.lights"),
            signal=_signal(note["signal"], f"{where}.signal") if "signal" in note else (),
        )

    def notes_of(self, vessel):
        return tuple(n for n in self.notes if vessel.id is not None and n.of == vessel.id)

    def detections_of(self, vessel, inline=None):
        """Her detections of `vessel` as written, or `inline` where they are
        written on `vessel`, filled in from the notes that surely name her."""
        keyed = None if self.inline or vessel.id is None else self._detected.get(vessel.id)
        if inline and keyed is not None:
            raise ValueError(
                f"{vessel.where}: self's detections of her are given twice, in "
                f"{self.where}.detected[{vessel.id!r}] and inline; give one."
            )
        detections = dict(inline or keyed or {})
        for note in self.notes_of(vessel):
            if note.inferred:
                continue
            if detections.get(note.means) is False:
                raise ValueError(
                    f"{vessel.where}: {note.means} is no, but {note.path} says {note.means}."
                )
            detections[note.means] = True
        return detections


def _lights(lights, where):
    if any(not isinstance(x, str) or x not in LIGHTS for x in _check(lights, (list, tuple), where)):
        raise ValueError(f"{where} is a list of lights.json ids: {', '.join(LIGHTS)}.")
    return tuple(lights)


def _signal(signal, where):
    if not _check(signal, (list, tuple), where):
        raise ValueError(f"{where} must not be empty.")
    for sound in signal:
        element = _check(sound, Mapping, where).get("element")
        if element not in _ELEMENTS:
            raise ValueError(f"{where} elements are {', '.join(_ELEMENTS)}, got {element!r}.")
        _number(sound, "count", where)
    return tuple((sound["element"], sound.get("count", 1)) for sound in signal)


def _check_self(own):
    if own.fact is None:
        raise ValueError(f"{own.where}.fact is required.")
    for key in ("bearing_deg", "range_nm"):
        if key in own.record:
            raise ValueError(f"{own.where}.{key} is said from self, so only an other carries it.")
    if own.inline:
        raise ValueError(f"{own.where}.detected is a map keyed by each other vessel's id.")


def _read_other(own, her, conditions):
    notes, her_notes = own.notes_of(her), her.notes_of(own)
    if her.fact is None and not notes:
        raise ValueError(f"{her.where} needs a fact, a note of her in self's observed, or both.")
    geometry = _check(her.record.get("geo", {}), Mapping, f"{her.where}.geo")
    for key, elsewhere in _SAID_ELSEWHERE.items():
        if key in geometry:
            raise ValueError(f"{her.where}.geo must not carry {key!r}; say it with {elsewhere}.")
    geometry = her.facts("geo", _OTHER_GEOMETRY)

    bearing = _first(_number(her.record, "bearing_deg", her.where), *_sure(notes, "bearing"))
    aspect = _first(geometry.get("geo:rel_bearing_deg"), *_sure(her_notes, "bearing"))
    headings = own.state.get("kin:heading_deg"), her.state.get("kin:heading_deg")
    bearing, aspect = (
        _wrapped(_first(bearing, _from_other_end(aspect, *reversed(headings)))),
        _wrapped(_first(aspect, _from_other_end(bearing, *headings))),
    )
    range_nm = _first(
        _number(her.record, "range_nm", her.where),
        *_sure(notes, "range_nm"),
        *_sure(her_notes, "range_nm"),
    )
    detections = (
        own.detections_of(her, her.record["detected"] if her.inline else None),
        her.detections_of(own),
    )
    # Rule 3(k): in sight when one can be observed visually from the other.
    in_sight = any(d.get("visual") for d in detections) if any(detections) else None

    state = {**her.state, **{k: v for k, v in geometry.items() if k in OWN_GEOMETRY}}
    pair = {**{k: v for k, v in geometry.items() if k in PAIR_GEOMETRY}, **conditions}
    if aspect is not None:
        state["geo:rel_bearing_deg"] = aspect
    if range_nm is not None:
        pair["geo:range_m"] = range_nm * NM_IN_M
    return Other(her.fact, state, bearing, in_sight, pair, notes)


def _sure(notes, field):
    return [getattr(n, field) for n in notes if not n.inferred]


def _first(*values):
    return next((v for v in values if v is not None), None)


def _from_other_end(bearing, heading, other_heading):
    """The bearing a line of sight has at its other end, from one end's."""
    if None in (bearing, heading, other_heading):
        return None
    return heading + bearing + 180 - other_heading


def _wrapped(bearing):
    # Twice: a hair below 0 wraps to 360.0 the first time.
    return None if bearing is None else bearing % 360 % 360
