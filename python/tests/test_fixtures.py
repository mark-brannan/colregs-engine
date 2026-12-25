"""Replays colregs' JSON fixtures through `evaluate`. Until the appraisal is
written its cases are expected failures on NotImplementedError."""

import json

import pytest

import colregs
from colregs_engine import evaluate

NM_IN_M = 1852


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


def _vessel(v):
    return {k: v[k] for k in ("fact", "kin", "act", "hist", "geo") if k in v}


def _circumstances(situation):
    """A two-vessel Situation as Circumstances: the inverse of the
    TypeScript `situationFor`, so the appraisal of the one other rebuilds it."""
    pair = situation.get("pair", {})
    pair_geo = dict(pair.get("geo", {}))
    other = _vessel(situation["other"])
    if "geo:in_sight" in pair_geo:
        other["detected"] = {"visual": pair_geo.pop("geo:in_sight")}
    if "geo:range_m" in pair_geo:
        other["range_nm"] = pair_geo.pop("geo:range_m") / NM_IN_M
    if pair_geo:
        other["geo"] = {**other.get("geo", {}), **pair_geo}
    c = {
        "self": _vessel(situation["self"]),
        "others": [other] + [_vessel(o) for o in situation.get("others", [])],
    }
    if "env" in pair:
        c["conditions"] = pair["env"]
    return c


def _replay(cases, given, marks=()):
    return [
        pytest.param(
            given(case),
            case["expect"],
            case.get("status", "binding") == "binding",
            case.get("roles"),
            id=case["name"],
            marks=marks,
        )
        for case in cases
    ]


SIGNAL_FILE = _load("applicability-fixtures.json")
SIGNALS = SIGNAL_FILE["cases"]
SITUATIONS = _load("situation-fixtures.json")["cases"]


def test_fixtures_ship():
    assert SIGNALS and SITUATIONS


@pytest.mark.parametrize(
    "given,expect,binding,roles",
    _replay(
        SIGNALS,
        lambda c: (c["facts"], c.get("jurisdiction", SIGNAL_FILE["jurisdiction"])),
    ),
)
def test_signals(given, expect, binding, roles):
    facts, jurisdiction = given
    result = evaluate({"self": {"fact": facts}}, jurisdiction=jurisdiction).signals
    _assert_applied(result, expect)


# An illustrative situation case fixes shape only: its expect is not asserted.
# A binding case carrying `roles` also binds the pooled roles (ADR 0016).
@pytest.mark.parametrize(
    "given,expect,binding,roles",
    _replay(
        SITUATIONS,
        lambda c: _circumstances(c["situation"]),
        marks=pytest.mark.xfail(raises=NotImplementedError, strict=True),
    ),
)
def test_appraisal(given, expect, binding, roles):
    result = evaluate(given).appraisal["others"][0]["evaluation"]
    if binding:
        _assert_applied(result, expect)
        if roles is not None:
            assert result["roles"] == roles
