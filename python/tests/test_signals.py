"""What the applicability fixtures leave open: how applied entries compose into
displays, and what `evaluate` refuses."""

import importlib
import json
import sys

import pytest

import colregs
from colregs_engine import evaluate

SAIL = {
    "fact:propulsion": "propulsion:sail",
    "fact:activity": "activity:none",
    "fact:position": "position:underway",
}
POWER = {**SAIL, "fact:propulsion": "propulsion:power"}
ANCHORED = {"fact:position": "position:anchored"}


def signals(facts, **opts):
    return evaluate({"self": {"fact": facts}}, **opts).signals


@pytest.mark.parametrize(
    "facts,displays",
    [
        pytest.param(
            {**SAIL, "fact:length_m": 11},
            [["rule:25b"], ["rule:25a"], ["rule:25a", "rule:25c"]],
            id="under sail: 25(b) and 25(c) never together, 25(c) only beside 25(a)",
        ),
        pytest.param(
            {**POWER, "fact:length_m": 6, "fact:max_speed_kn": 6},
            [["rule:23d_ii"], ["rule:23d_i"], ["rule:23a_i", "rule:23a_iii_iv"]],
            id="two concessions on one base: more gates first, the base last",
        ),
        pytest.param(
            {
                "fact:propulsion": "propulsion:oars",
                "fact:activity": "activity:none",
                "fact:length_m": 6,
            },
            [["rule:25d_ii"], ["rule:25b", "rule:25d_ii"], ["rule:25a", "rule:25d_ii"]],
            id="an optional choice may be declined",
        ),
        pytest.param(
            {"fact:position": "position:aground", "fact:length_m": 40},
            [["rule:30b", "rule:30d", "rule:30d_i"], ["rule:30a", "rule:30d", "rule:30d_i"]],
            id="an obligatory choice may not",
        ),
        pytest.param(
            {"fact:position": "position:aground", "fact:length_m": 60},
            [["rule:30a", "rule:30d", "rule:30d_i"]],
            id="an option's own length limit binds a vessel aground",
        ),
        pytest.param(
            {
                **POWER,
                "fact:length_m": 30,
                "fact:activity": "activity:towing",
                "fact:tow_length_m": 150,
            },
            [["rule:23a_iii_iv", "rule:24a_i", "rule:24a_ii_iv", "rule:24d"]],
            id="a tow's mastheads and the lights they pull in",
        ),
    ],
)
def test_displays(facts, displays):
    assert [d["entries"] for d in signals(facts)["displays"]] == displays


def test_a_declined_choice_keeps_the_carriers_own_light():
    oars = {"fact:propulsion": "propulsion:oars", "fact:activity": "activity:none"}
    declined, *taken = signals(oars)["displays"]
    assert [light["source_entry"] for light in declined["lights"]] == ["rule:25d_ii"]
    for display in taken:
        assert {light["via"] for light in display["lights"]} == {"rule:25d_ii"}


def test_an_exempted_light_is_reported_and_not_shown():
    result = signals({**ANCHORED, "fact:length_m": 6, "fact:near_channel": False})
    assert {"id": "rule:30a", "by": "rule:30e"} in result["exempted"]
    assert [d["entries"] for d in result["displays"]] == [[]]


def test_an_overridden_light_is_reported_and_not_shown():
    result = signals({**ANCHORED, "fact:activity": "activity:trawling", "fact:length_m": 40})
    assert {"id": "rule:30a", "by": "rule:26b_i"} in result["overridden"]
    assert [d["entries"] for d in result["displays"]] == [["rule:26b_i"]]


def test_an_optional_light_is_an_addition_until_it_is_required():
    def additions(length_m):
        found = signals({**POWER, "fact:length_m": length_m})["optional_additions"]
        return [a["id"] for a in found]

    assert additions(49) == ["rule:23a_ii"]
    assert additions(50) == []


def test_by_day_in_good_visibility_lights_are_permitted_and_shapes_still_required():
    day = {**ANCHORED, "fact:length_m": 60, "fact:time": "time:day"}
    good = signals({**day, "fact:visibility": "visibility:good"})["modalities"]
    assert (good["rule:30a"], good["rule:30a:ball"]) == ("modality:may", "modality:shall")
    assert signals(day)["modalities"]["rule:30a"] == "modality:shall"


def test_a_jurisdiction_adds_and_suppresses_entries():
    small = {**POWER, "fact:length_m": 11}
    assert "rule:23d_i" in signals(small)["applied"]
    inland = signals(small, jurisdiction="us/inland")["applied"]
    assert "rule:23d" in inland and "rule:23d_i" not in inland


def test_no_self_has_no_signals():
    assert evaluate({}).signals is None


@pytest.mark.parametrize("jurisdiction", ["inland", "us", "", None])
def test_unknown_jurisdiction_raises(jurisdiction):
    with pytest.raises(ValueError, match="jurisdiction"):
        evaluate({}, jurisdiction=jurisdiction)


@pytest.mark.parametrize(
    "circumstances,names",
    [
        ({"self": {"fact": {"propulsion": "propulsion:sail"}}}, "fact:propulsion"),
        ({"self": {"fact": {"fact:propulsion": "sail"}}}, "propulsion:sail"),
        ({"self": {"fact": {"fact:propulsion": None}}}, "fact:propulsion"),
        ({"self": {"fact": {"fact:length_m": "12"}}}, "fact:length_m"),
        ({"self": {"fact": {"fact:length_m": True}}}, "fact:length_m"),
        ({"self": {"fact": {"fact:making_way": 1}}}, "fact:making_way"),
        ({"self": {"fact": None}}, "self.fact"),
        ({"self": {}}, "self.fact"),
        ({"self": None}, "self"),
        ([], "circumstances"),
    ],
)
def test_malformed_circumstances_raise_and_name_the_mistake(circumstances, names):
    with pytest.raises(ValueError, match=names):
        evaluate(circumstances)


def test_a_data_release_may_omit_what_its_schemas_leave_optional(tmp_path, monkeypatch):
    for name, required in (
        ("applicability.json", "entries"),
        ("facts.json", "axes"),
        ("lights.json", "lights"),
    ):
        data = json.loads((colregs.DATA / name).read_text(encoding="utf-8"))
        (tmp_path / name).write_text(json.dumps({required: data[required]}), encoding="utf-8")
    monkeypatch.setattr(colregs, "DATA", tmp_path)
    for module in [m for m in sys.modules if m.partition(".")[0] == "colregs_engine"]:
        monkeypatch.delitem(sys.modules, module)
    minimal = importlib.import_module("colregs_engine")
    result = minimal.evaluate({"self": {"fact": ANCHORED}}).signals
    assert "rule:30a" in result["applied"]
    assert result["provenance"]["known_omissions"] == []


def towed(rigidity):
    return {"fact:activity": "activity:being_towed", "fact:tow_rigidity": f"tow_rigidity:{rigidity}"}


def inland_towed(rigidity):
    found = signals(towed(rigidity), jurisdiction="us/inland")["displays"]
    return [d["entries"] for d in found]


@pytest.mark.parametrize(
    "rigidity,entry",
    [
        ("pushed_ahead", "rule:24f_i:special_flashing"),
        ("alongside", "rule:24f_ii:special_flashing"),
    ],
)
def test_a_chain_of_replaced_entries_shows_the_last(rigidity, entry):
    assert inland_towed(rigidity) == [[entry]]


def relinked(monkeypatch, change):
    """Runs the signals reading over the inland entries as `change` leaves them."""
    engine = importlib.import_module("colregs_engine._signals")
    entries = dict(engine.entries_in_force("us/inland"))
    change(entries)
    monkeypatch.setattr(engine, "entries_in_force", lambda jurisdiction: entries)


def test_a_missing_link_ends_the_chain_and_the_base_stays_on(monkeypatch):
    relinked(monkeypatch, lambda entries: entries.pop("rule:24f_i"))
    assert inland_towed("pushed_ahead") == [["rule:24e", "rule:24f_i:special_flashing"]]


@pytest.mark.parametrize("step", [1, -1], ids=["as filed", "reversed"])
def test_a_chain_of_alternatives_stands_in_for_nothing(monkeypatch, step):
    def make_optional(entries):
        for id in ("rule:24f_i", "rule:24f_i:special_flashing"):
            entries[id] = {**entries[id], "modality": "modality:may"}
        reordered = list(entries.items())[::step]
        entries.clear()
        entries.update(reordered)

    relinked(monkeypatch, make_optional)
    assert sorted(inland_towed("pushed_ahead")) == [
        ["rule:24e"],
        ["rule:24e", "rule:24f_i:special_flashing"],
        ["rule:24f_i"],
    ]


def test_a_cycle_of_replacements_shows_nothing(monkeypatch):
    def close_the_loop(entries):
        entries["rule:24f_i"] = {
            **entries["rule:24f_i"],
            "rel:in_lieu_of": ["rule:24e", "rule:24f_i:special_flashing"],
        }

    relinked(monkeypatch, close_the_loop)
    assert inland_towed("pushed_ahead") == []
