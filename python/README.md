# colregs-engine (Python)

The Python package of [colregs-engine](https://github.com/mark-brannan/colregs-engine),
import name `colregs_engine`. It reads the data in the `colregs` distribution and exports the five
verbs of colregs' `data/operations.json`: `evaluate_signals`, `evaluate_circumstances`,
`evaluate_compliance`, `evaluate_rule2_departure` and `evaluate`. Each raises
`NotImplementedError` until written.

Tests replay colregs' JSON fixtures: `pip install -e '.[test]' && pytest -q`.
