"""colregs-engine for Python: one verb, `evaluate(circumstances)`.

Its readings (`appraisal`, `signals`, `indicated`, `compliance`) are
properties of the returned evaluation, as in the TypeScript unified form.
The TypeScript package's other verbs are not carried here.

A reading not yet written raises NotImplementedError.
"""

from ._evaluation import evaluate

__all__ = ["evaluate"]
