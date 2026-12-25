"""evaluate(circumstances): validates the record, then answers each reading on
first access."""

from collections.abc import Mapping
from functools import cached_property

from ._data import check_jurisdiction
from ._facts import validate_facts
from ._signals import read_signals


def _own_facts(circumstances):
    """Self's fact record, or None when the record has no self."""
    if not isinstance(circumstances, Mapping):
        raise ValueError(f"circumstances must be a mapping, got {circumstances!r}.")
    if "self" not in circumstances:
        return None
    vessel = circumstances["self"]
    if not isinstance(vessel, Mapping):
        raise ValueError(f"circumstances.self must be a mapping, got {vessel!r}.")
    if "fact" not in vessel:
        raise ValueError("circumstances.self.fact is required.")
    validate_facts(vessel["fact"], "circumstances.self.fact")
    return dict(vessel["fact"])


class Evaluation:
    def __init__(self, circumstances, jurisdiction):
        check_jurisdiction(jurisdiction)
        self._jurisdiction = jurisdiction
        self._facts = _own_facts(circumstances)

    @cached_property
    def signals(self):
        """Every lawful display for self, the most specific concession first;
        None when the circumstances have no self."""
        if self._facts is None:
            return None
        return read_signals(self._facts, self._jurisdiction)

    @property
    def appraisal(self):
        raise NotImplementedError("the appraisal reading is not written yet")

    @property
    def indicated(self):
        raise NotImplementedError("the indicated reading is not written yet")

    @property
    def compliance(self):
        raise NotImplementedError("the compliance reading is not written yet")


def evaluate(circumstances, *, jurisdiction="intl"):
    """One evaluation of the circumstances; its readings are its properties.

    `circumstances` is colregs' `schema/circumstances.schema.json`. Raises
    ValueError on a jurisdiction, fact key or fact value the data does not name.
    """
    return Evaluation(circumstances, jurisdiction)
