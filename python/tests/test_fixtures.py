"""Replays colregs' JSON fixtures against the verbs. Until a verb is
written every case is an expected failure on NotImplementedError."""

import json

import pytest

import colregs
import colregs_engine


def _load(name):
    return json.loads((colregs.FIXTURES / name).read_text())


def _ids(expect):
    return sorted(e if isinstance(e, str) else e["entry"] for e in expect)


def _assert_applied(result, expect):
    """Applied ids match, and each `{entry, modality}` element's modality."""
    assert _ids(result["applied"]) == _ids(expect)
    for e in expect:
        if not isinstance(e, str):
            assert result["modalities"][e["entry"]] == e["modality"]


def _replay(verb, cases, given):
    return [
        pytest.param(
            verb,
            given(case),
            case["expect"],
            case.get("status", "binding") == "binding",
            case.get("roles"),
            id=case["name"],
            marks=pytest.mark.xfail(raises=NotImplementedError, strict=True),
        )
        for case in cases
    ]


SIGNAL_FILE = _load("applicability-fixtures.json")
SIGNALS = SIGNAL_FILE["cases"]
SITUATIONS = _load("situation-fixtures.json")["cases"]


def test_fixtures_ship():
    assert SIGNALS and SITUATIONS


@pytest.mark.parametrize(
    "verb,given,expect,binding,roles",
    _replay(
        colregs_engine.evaluate_signals,
        SIGNALS,
        lambda c: (c["facts"], c.get("jurisdiction", SIGNAL_FILE["jurisdiction"])),
    ),
)
def test_signals(verb, given, expect, binding, roles):
    facts, jurisdiction = given
    result = verb(facts, jurisdiction=jurisdiction)
    _assert_applied(result, expect)


# An illustrative situation case fixes shape only: its expect is not asserted.
# A binding case carrying `roles` also binds the pooled roles (ADR 0016).
@pytest.mark.parametrize(
    "verb,given,expect,binding,roles",
    _replay(
        colregs_engine.evaluate_circumstances, SITUATIONS, lambda c: c["situation"]
    ),
)
def test_situations(verb, given, expect, binding, roles):
    result = verb(given)
    if binding:
        _assert_applied(result, expect)
        if roles is not None:
            assert result["roles"] == roles


@pytest.mark.parametrize(
    "verb",
    [
        colregs_engine.evaluate_compliance,
        colregs_engine.evaluate_rule2_departure,
        colregs_engine.evaluate,
    ],
)
def test_unwritten_verbs_raise(verb):
    with pytest.raises(NotImplementedError):
        verb({})
