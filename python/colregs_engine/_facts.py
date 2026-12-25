"""Validation of fact records against the vocabulary in colregs facts.json.

An empty result has to mean "this vessel shows nothing", so a misspelt key or
value raises ValueError instead of matching nothing.
"""

from collections.abc import Mapping
from numbers import Real

from ._data import FACTS


def is_number(value):
    return isinstance(value, Real) and not isinstance(value, bool)


_IS_A = {
    "boolean": lambda value: isinstance(value, bool),
    "number": is_number,
    "string": lambda value: isinstance(value, str),
    "position": lambda value: (
        isinstance(value, Mapping)
        and all(is_number(value.get(key)) for key in ("latitude", "longitude"))
    ),
}

# Not yet latched. facts.json says this in the note on the key, not in a field.
_NULLABLE = {"hist:latched_at_s"}


def _accepted(section):
    """Fact key -> the type it takes, or the tuple of values it accepts."""
    return {
        key: tuple(fact["values"]) if fact["type"] == "enum" else fact["type"]
        for key, fact in section.items()
        if ":" in key
    }


VOCABULARY = {
    **{key: tuple(axis["values"]) for key, axis in FACTS["axes"].items()},
    **{key: modifier["type"] for key, modifier in FACTS["modifiers"].items()},
    **dict.fromkeys(FACTS["numerics"], "number"),
    **dict.fromkeys(FACTS["booleans"], "boolean"),
    **{key: tuple(enum["values"]) for key, enum in FACTS["enums"].items()},
}
_SITUATION = FACTS["situation"]
KINEMATICS = _accepted(_SITUATION["kinematics"])
HISTORY = _accepted(_SITUATION["history"])
ACTS = _accepted(_SITUATION["acts"])
CONDITIONS = _accepted(_SITUATION["environment"])
OWN_GEOMETRY = _accepted(_SITUATION["geometry"]["directional"])
PAIR_GEOMETRY = _accepted(_SITUATION["geometry"]["symmetric"])


def _did_you_mean(name, known):
    """`'sail'` -> `'propulsion:sail'`: the missing namespace is the mistake
    worth naming."""
    match = next((k for k in known if k.partition(":")[2] == name), None)
    return f"; did you mean {match!r}?" if match else "."


def read_facts(facts, where, vocabulary=VOCABULARY):
    """A copy of `facts`, once every key and value is in the vocabulary."""
    if not isinstance(facts, Mapping):
        raise ValueError(f"{where} must be a mapping, got {facts!r}.")
    for key, value in facts.items():
        accepts = vocabulary.get(key)
        if accepts is None:
            raise ValueError(
                f"unknown key {key!r} in {where}{_did_you_mean(key, vocabulary)} "
                f"Its keys: {', '.join(vocabulary)}."
            )
        if value is None and key in _NULLABLE:
            continue
        if isinstance(accepts, tuple):
            if value not in accepts:
                raise ValueError(
                    f"fact key {key!r} does not accept {value!r}{_did_you_mean(value, accepts)} "
                    f"Accepted values: {', '.join(accepts)}."
                )
        elif not _IS_A[accepts](value):
            raise ValueError(f"fact key {key!r} expects a {accepts}, got {value!r}.")
    return dict(facts)
