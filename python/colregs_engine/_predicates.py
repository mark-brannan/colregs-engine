"""Predicate semantics, as the colregs README states them."""

import operator

from ._data import FACTS

# A value also satisfies a constraint that names its parent. facts.json says
# this in the note on `fact:activity`, not in a field.
REFINES = {"activity:ram_underwater": "activity:ram"}

# What a redirect asserts of the vessel: an entry imported by another is read
# in the situation the importing entry places her in (colregs ADR 0019 point 3).
SITUATION_KEYS = frozenset(FACTS["axes"]) | frozenset(FACTS["modifiers"])

_BOUNDS = {
    "gte": operator.ge,
    "gt": operator.gt,
    "lte": operator.le,
    "lt": operator.le,
}


def bounds(constraint):
    """The numeric bounds a constraint sets, `{}` for any other kind."""
    if not isinstance(constraint, dict):
        return {}
    return {name: constraint[name] for name in _BOUNDS if name in constraint}


def _satisfies(value, constraint):
    if isinstance(constraint, list):
        return any(_satisfies(value, c) for c in constraint)
    if not isinstance(constraint, dict):
        return value == constraint or REFINES.get(value) == constraint
    if "not" in constraint:
        return not _satisfies(value, constraint["not"])
    if "any_of" in constraint:
        return _satisfies(value, constraint["any_of"])
    return value is not None and all(
        _BOUNDS[name](value, bound) for name, bound in constraint.items()
    )


def holds(when, facts, granted=frozenset()):
    """Whether `facts` satisfy every constraint in `when`. An absent fact
    satisfies none, `not` included; a key in `granted` is taken as satisfied."""
    return all(
        any(holds(w, facts, granted) for w in constraint)
        if key == "any_of"
        else key in granted or (key in facts and _satisfies(facts[key], constraint))
        for key, constraint in when.items()
    )


def importable(entry, facts):
    """Whether an entry that another one pulls in is available to her."""
    return holds(entry["when"], facts, SITUATION_KEYS)
