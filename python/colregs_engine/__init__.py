"""colregs-engine for Python: the five verbs of colregs' data/operations.json.

Each verb raises NotImplementedError until written.
"""

from typing import Any


def _stub(verb: str):
    def fn(*args: Any, **kwargs: Any):
        raise NotImplementedError(f"{verb} is not written yet")

    fn.__name__ = verb
    fn.__qualname__ = verb
    return fn


evaluate_signals = _stub("evaluate_signals")
evaluate_circumstances = _stub("evaluate_circumstances")
evaluate_compliance = _stub("evaluate_compliance")
evaluate_rule2_departure = _stub("evaluate_rule2_departure")
evaluate = _stub("evaluate")

__all__ = [
    "evaluate_signals",
    "evaluate_circumstances",
    "evaluate_compliance",
    "evaluate_rule2_departure",
    "evaluate",
]
