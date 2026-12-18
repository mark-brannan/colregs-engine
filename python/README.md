# colregs-engine (Python)

The Python package of [colregs-engine](https://github.com/mark-brannan/colregs-engine),
import name `colregs_engine`. It reads the data in the `colregs` distribution and exports one
verb, `evaluate(circumstances)`, whose readings (`appraisal`, `signals`, `indicated`,
`compliance`) are properties of the evaluation it returns. It raises `NotImplementedError`
until written.

Tests replay colregs' JSON fixtures through `evaluate`: `pip install -e '.[test]' && pytest -q`.
