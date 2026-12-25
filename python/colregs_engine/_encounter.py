"""One encounter: two vessels at one instant -> the scope, classification and
precedence entries that apply -> the situation, the risk and each one's roles.

Composition choices the data leaves open: colregs docs/engine-notes.md.
"""

from ._data import FACTS, VERSION, category, entries_in_force, provenance
from ._predicates import holds
from ._relations import overridden, stated_modality

_CATEGORIES = ("category:scope", "category:classification", "category:precedence")

# The modalities that let an entry's rel:overrides fire. Wider than for
# signals: 9(b) is a `shall-not-impede` and overrides 18(a)(iv).
_OBLIGATIONS = (
    "modality:shall",
    "modality:shall-if-practicable",
    "modality:shall-not",
    "modality:shall-not-impede",
)

# Weakest first: 13(d) holds an overtaking to its end, and 14(c) reads a doubt
# between head-on and crossing as head-on.
_SITUATIONS = (
    "situation:none",
    "situation:crossing",
    "situation:head-on",
    "situation:overtaking",
)


def _rank(situation):
    """A situation this package does not name ranks below those it does."""
    return _SITUATIONS.index(situation) if situation in _SITUATIONS else -1


def _with_rule18_class(facts):
    """A vessel's facts and the Rule 18 class they derive, where they do."""
    # No default: without its decode table no Rule 18 entry could ever apply.
    for row in FACTS["derived"]["fact:rule18_class"]["decode"]:
        if holds(row["when"], facts):
            return {**facts, "fact:rule18_class": row["value"]}
    return facts


def _seen_from(own, other, pair):
    """The encounter as `own` reads it, in colregs' `<subject>:<key>`
    namespace, where a bare key is `own`'s."""
    return {
        **own,
        **{f"self:{key}": value for key, value in own.items()},
        **{f"other:{key}": value for key, value in (other or {}).items()},
        **{f"pair:{key}": value for key, value in pair.items()},
    }


def _read_here(entry):
    """Rule 34's signals are filed under display and addressed to the other
    vessel, so an encounter reads them where it reads no light or shape."""
    return category(entry) in _CATEGORIES or (
        category(entry) == "category:display" and "signal" in entry
    )


def _roles(entries, seats):
    """Each vessel's roles, and the precedence entries overridden on the way.

    An entry is written from one vessel's seat, so both seats are read and
    pooled, one vessel's entry overriding the other's (colregs ADR 0016).
    `seats` is self's and then, with another vessel, hers."""
    # Self's seat is read last, so it is the one kept where an entry applies from both.
    pooled = {
        id: seat
        for seat in reversed(seats)
        for id, e in entries.items()
        if category(e) == "category:precedence" and holds(e["when"], seat)
    }
    applied = {id: entries[id] for id in pooled}
    modalities = {id: stated_modality(entries[id], seat) for id, seat in pooled.items()}
    displaced = overridden(applied, modalities, _OBLIGATIONS)
    roles = {"self": [], "other": []}
    for id, seat in pooled.items():
        if any(x["id"] == id for x in displaced):
            continue
        effect = entries[id].get("effect", {})
        addressed, opposite = ("self", "other") if seat is seats[0] else ("other", "self")
        for vessel, role in ((addressed, effect.get("self")), (opposite, effect.get("other"))):
            if role not in (None, "role:none"):
                roles[vessel].append({"role": role, "by": id})
    return roles, displaced


def read_encounter(own, other, pair, jurisdiction):
    """`own` and `other` are each one vessel's facts of every class, `other`
    None where self is read alone; `pair` is the geometry and conditions the
    two share."""
    own = _with_rule18_class(own)
    seats = [_seen_from(own, other, pair)]
    if other is not None:
        other = _with_rule18_class(other)
        seats = [_seen_from(own, other, pair), _seen_from(other, own, pair)]
    entries = entries_in_force(jurisdiction)
    applied = {id: e for id, e in entries.items() if _read_here(e) and holds(e["when"], seats[0])}
    modalities = {id: stated_modality(e, seats[0]) for id, e in applied.items()}
    displaced = overridden(applied, modalities, _OBLIGATIONS)
    known = {x["id"] for x in displaced}

    def standing(name):
        return {id: e for id, e in applied.items() if category(e) == name and id not in known}

    effects = {id: e.get("effect", {}) for id, e in standing("category:classification").items()}
    situations = [e["situation"] for e in effects.values() if "situation" in e]
    grounds = [id for id, e in effects.items() if e.get("risk_of_collision") is True]
    roles, displaced_in_pool = _roles(entries, seats)
    return {
        "colregs": {"version": VERSION, "source": "resolved"},
        "applied": list(applied),
        "scope": list(standing("category:scope")),
        **({"situation": max(situations, key=_rank)} if situations else {}),
        "risk_of_collision": {
            # Rule 7(a): a caller who states the risk has judged it.
            "asserted": pair.get("geo:risk_of_collision") is True or bool(grounds),
            "by": grounds,
        },
        "roles": roles,
        "overridden": displaced + [x for x in displaced_in_pool if x["id"] not in known],
        "modalities": modalities,
        "categories": {id: category(e) for id, e in applied.items()},
        "provenance": provenance(_CATEGORIES),
    }
