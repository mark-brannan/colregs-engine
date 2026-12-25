"""Runs colregs' Gherkin files, binding the three steps of
https://github.com/mark-brannan/colregs/blob/main/docs/gherkin-steps.md
to `evaluate` and its readings."""

import json

import pytest
from jsonschema import Draft202012Validator
from pytest_bdd import given, parsers, scenarios, then, when
from referencing import Registry, Resource

import colregs
from colregs_engine import evaluate
from test_fixtures import _assert_applied

SCHEMAS = [json.loads(path.read_text(encoding="utf-8")) for path in colregs.SCHEMA.glob("*.json")]
REGISTRY = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in SCHEMAS)
CIRCUMSTANCES = Draft202012Validator(
    json.loads((colregs.SCHEMA / "circumstances.schema.json").read_text(encoding="utf-8")),
    registry=REGISTRY,
)

scenarios(
    str(colregs.FIXTURES / "applicability.feature"),
    str(colregs.FIXTURES / "situation.feature"),
)


@pytest.fixture(autouse=True)
def _skip_illustrative(request):
    if request.node.get_closest_marker("illustrative"):
        pytest.skip("illustrative: fixes shape only")


@given(
    parsers.parse('the circumstances under "{jurisdiction}":'),
    target_fixture="case",
)
def circumstances(jurisdiction, docstring):
    document = json.loads(docstring)
    CIRCUMSTANCES.validate(document)
    return document, jurisdiction


@when('the verb "evaluate" is evaluated', target_fixture="evaluation")
def evaluated(case):
    document, jurisdiction = case
    return evaluate(document, jurisdiction=jurisdiction)


def _assert_rows(result, datatable):
    header, *rows = datatable
    assert header == ["entry", "modality"]
    _assert_applied(
        result,
        [{"entry": e, "modality": m} if m else e for e, m in rows],
    )


@then("self's signals are exactly:")
def signals(evaluation, datatable):
    _assert_rows(evaluation.signals, datatable)


@then("the appraisal against the other is exactly:")
def appraisal(evaluation, datatable):
    _assert_rows(evaluation.appraisal["others"][0]["evaluation"], datatable)
