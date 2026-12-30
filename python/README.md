# colregs-engine (Python)

The Python package of [colregs-engine](https://github.com/mark-brannan/colregs-engine),
import name `colregs_engine`. It reads the data in the `colregs` distribution and exports one
verb, `evaluate(circumstances)`, whose readings (`appraisal`, `signals`, `indicated`,
`compliance`) are properties of the evaluation it returns. A reading not yet written raises
`NotImplementedError`.

```sh
pip install colregs-engine
```

```python
from colregs_engine import evaluate

anchored = {"fact:position": "position:anchored", "fact:length_m": 40}
signals = evaluate({"self": {"fact": anchored}}).signals
[d["entries"] for d in signals["displays"]]  # [['rule:30b'], ['rule:30a']]
```

[examples/evaluate.ipynb](https://github.com/mark-brannan/colregs-engine/blob/main/python/examples/evaluate.ipynb)
evaluates a vessel and an encounter, step by step.

Tests replay colregs' JSON fixtures and Gherkin files through `evaluate`: `pip install -e '.[test]' && pytest -q`.
