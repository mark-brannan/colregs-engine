"""colregs-engine for Python: one verb, `evaluate(circumstances)`.

Its readings (`appraisal`, `signals`, `indicated`, `compliance`) are
properties of the returned evaluation, as in the TypeScript unified form.
The TypeScript package's other verbs are not carried here.

Raises NotImplementedError until written.
"""

from typing import Any, Mapping


def evaluate(circumstances: Mapping[str, Any], **opts: Any):
    raise NotImplementedError("evaluate is not written yet")


__all__ = ["evaluate"]
