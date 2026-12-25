"""Validation of a fact record against the vocabulary in colregs facts.json.

An empty result has to mean "this vessel shows nothing", so a misspelt key or
value raises ValueError instead of matching nothing.
"""

from collections.abc import Mapping
from numbers import Real

from ._data import FACTS

_IS_A = {
    "boolean": lambda value: isinstance(value, bool),
    "number": lambda value: isinstance(value, Real) and not isinstance(value, bool),
    "string": lambda value: isinstance(value, str),
}

# Fact key -> the type it takes, or the tuple of values it accepts.
VOCABULARY = {
    **{key: tuple(axis["values"]) for key, axis in FACTS["axes"].items()},
    **{key: modifier["type"] for key, modifier in FACTS["modifiers"].items()},
    **dict.fromkeys(FACTS["numerics"], "number"),
    **dict.fromkeys(FACTS["booleans"], "boolean"),
    **{key: tuple(enum["values"]) for key, enum in FACTS["enums"].items()},
}


def _did_you_mean(name, known):
    """`'sail'` -> `'propulsion:sail'`: the missing namespace is the mistake
    worth naming."""
    match = next((k for k in known if k.partition(":")[2] == name), None)
    return f"; did you mean {match!r}?" if match else "."


def validate_facts(facts, where):
    if not isinstance(facts, Mapping):
        raise ValueError(f"{where} must be a mapping, got {facts!r}.")
    for key, value in facts.items():
        accepts = VOCABULARY.get(key)
        if accepts is None:
            raise ValueError(
                f"unknown fact key {key!r} in {where}{_did_you_mean(key, VOCABULARY)} "
                f"Fact keys: {', '.join(VOCABULARY)}."
            )
        if isinstance(accepts, tuple):
            if value not in accepts:
                raise ValueError(
                    f"fact key {key!r} does not accept {value!r}{_did_you_mean(value, accepts)} "
                    f"Accepted values: {', '.join(accepts)}."
                )
        elif not _IS_A[accepts](value):
            raise ValueError(f"fact key {key!r} expects a {accepts}, got {value!r}.")
