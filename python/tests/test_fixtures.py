"""Replays colregs' JSON fixtures against the verbs. Until a verb is
written every case is an expected failure on NotImplementedError."""

import json

import pytest

import colregs
import colregs_engine


def _cases(name):
    return json.loads((colregs.FIXTURES / name).read_text())["cases"]


def _replay(verb, cases, key):
    return [
        pytest.param(
            verb,
            case[key],
            case["expect"],
            id=case["name"],
            marks=pytest.mark.xfail(raises=NotImplementedError, strict=True),
        )
        for case in cases
    ]


SIGNALS = _cases("applicability-fixtures.json")
SITUATIONS = _cases("situation-fixtures.json")


def test_fixtures_ship():
    assert SIGNALS and SITUATIONS


@pytest.mark.parametrize(
    "verb,given,expect",
    _replay(colregs_engine.evaluate_signals, SIGNALS, "facts"),
)
def test_signals(verb, given, expect):
    verb(given)


@pytest.mark.parametrize(
    "verb,given,expect",
    _replay(colregs_engine.evaluate_circumstances, SITUATIONS, "situation"),
)
def test_situations(verb, given, expect):
    verb(given)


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
