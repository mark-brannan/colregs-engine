"""evaluate(circumstances): validates the record, then answers each reading on
first access."""

from functools import cached_property

from ._circumstances import read_circumstances
from ._data import check_jurisdiction
from ._encounter import read_encounter
from ._observing import read_notes
from ._signals import read_signals


class Evaluation:
    def __init__(self, circumstances, jurisdiction):
        check_jurisdiction(jurisdiction)
        self._jurisdiction = jurisdiction
        self._circumstances = read_circumstances(circumstances)

    @cached_property
    def signals(self):
        """Every lawful display for self, the most specific concession first;
        None when the circumstances have no self."""
        if self._circumstances.fact is None:
            return None
        return read_signals(self._circumstances.fact, self._jurisdiction)

    @cached_property
    def appraisal(self):
        """What binds self regardless of the others, then per other vessel;
        None when the circumstances have no self."""
        c = self._circumstances
        if c.fact is None:
            return None
        return {
            "self": read_encounter({**c.fact, **c.state}, None, c.conditions, self._jurisdiction),
            "others": [self._appraise(i, other) for i, other in enumerate(c.others)],
        }

    def _appraise(self, i, other):
        """An asserted fact is rested on as given. With none, each candidate
        her signals indicate is, and all are returned where they part."""
        if not other.fact:
            candidates, deciding_notes = read_notes(other, self._jurisdiction)
            if candidates:
                return self._appraise_candidates(i, other, candidates, deciding_notes)
        if other.fact is None:
            return {
                "restedOn": "nothing",
                "because": f"other vessel not asserted; see indicated[{i}]",
            }
        return {
            "restedOn": "asserted",
            "evaluation": self._encounter(other, other.fact, other.in_sight),
        }

    def _appraise_candidates(self, i, other, candidates, deciding_notes):
        appraised = [
            {
                "fact": c.fact,
                "evaluation": self._encounter(other, c.fact, c.in_sight or other.in_sight),
            }
            for c in candidates
        ]
        first = appraised[0]["evaluation"]
        if all(a["evaluation"] == first for a in appraised):
            return {"restedOn": "indicated", "evaluation": first}
        values = {}
        for c in candidates:
            for key, value in c.fact.items():
                values.setdefault(key, set()).add(value)
        deciding_facts = [f"others[{i}].fact.{key}" for key, v in values.items() if len(v) > 1]
        return {
            "restedOn": "indicated",
            "candidates": appraised,
            "decides": deciding_notes + deciding_facts,
        }

    def _encounter(self, other, fact, in_sight):
        c = self._circumstances
        own = {**c.fact, **c.state}
        if other.bearing is not None:
            own["geo:rel_bearing_deg"] = other.bearing
        # Unsaid is not no: the pair then carries no `geo:in_sight`.
        pair = other.pair if in_sight is None else {**other.pair, "geo:in_sight": in_sight}
        return read_encounter(own, {**fact, **other.state}, pair, self._jurisdiction)

    @property
    def indicated(self):
        raise NotImplementedError("the indicated reading is not written yet")

    @property
    def compliance(self):
        raise NotImplementedError("the compliance reading is not written yet")


def evaluate(circumstances, *, jurisdiction="intl"):
    """One evaluation of the circumstances; its readings are its properties.

    `circumstances` is one mapping: `self`, `others` and `conditions`. Raises
    ValueError on a jurisdiction, fact key or fact value the data does not
    name, and on assertions that contradict each other.
    """
    return Evaluation(circumstances, jurisdiction)
