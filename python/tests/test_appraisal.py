"""What the situation fixtures leave open: how detections, bearings and notes
make up an encounter, what an appraisal rests on, and what `evaluate` refuses."""

import pytest

from colregs_engine import evaluate

UNDERWAY = {"fact:activity": "activity:none", "fact:position": "position:underway"}
POWER = {**UNDERWAY, "fact:propulsion": "propulsion:power"}
SAIL = {**UNDERWAY, "fact:propulsion": "propulsion:sail"}
NOT_OVERTAKING = {"hist:was_overtaking": False}
CLOSING = {"geo:risk_of_collision": True, "geo:tcpa_s": 600}
PORT, MASTHEAD = "light:sidelight_port", "light:masthead"

SELF = {"id": "self", "fact": POWER, "hist": NOT_OVERTAKING}
# She crosses from self's starboard side, showing him her port side.
HER = {
    "id": "A",
    "fact": POWER,
    "hist": NOT_OVERTAKING,
    "bearing_deg": 40,
    "geo": {**CLOSING, "geo:rel_bearing_deg": 280},
    "detected": {"visual": True},
}


def without(record, *keys):
    return {k: v for k, v in record.items() if k not in keys}


def appraise(her, own=SELF, **rest):
    """The appraisal of one other vessel."""
    [other] = evaluate({"self": own, "others": [her], **rest}).appraisal["others"]
    return other


def noted(*notes, her=without(HER, "fact", "detected"), **rest):
    """The appraisal of a vessel known by self's notes of her alone."""
    return appraise(her, {**SELF, "observed": [{"of": "A", **n} for n in notes]}, **rest)


def situation(other):
    return other["evaluation"].get("situation")


def test_a_crossing_gives_each_vessel_her_role():
    other = appraise(HER)
    assert other["restedOn"] == "asserted"
    assert situation(other) == "situation:crossing"
    by = "rule:15a:keep_out_of_the_way"
    assert other["evaluation"]["roles"] == {
        "self": [{"role": "role:give-way", "by": by}],
        "other": [{"role": "role:stand-on", "by": by}],
    }


def test_an_entry_read_from_one_seat_overrides_one_read_from_the_other():
    """9(b) binds self under sail; 18(a)(iv) would bind the ship she meets."""
    ship = {**HER, "fact": {**POWER, "fact:confined_to_channel": True}}
    channel = {"env:narrow_channel": True}
    met = appraise(ship, {**SELF, "fact": SAIL}, conditions=channel)["evaluation"]
    assert {"id": "rule:18a_iv", "by": "rule:9b"} in met["overridden"]
    assert met["roles"] == {
        "self": [{"role": "role:shall-not-impede", "by": "rule:9b"}],
        "other": [],
    }


def test_the_others_are_appraised_each_against_self_and_in_order():
    sailing = {**HER, "id": "B", "fact": SAIL}
    appraisal = evaluate({"self": SELF, "others": [HER, sailing]}).appraisal
    assert appraisal["others"] == [appraise(HER), appraise(sailing)]
    assert appraisal["self"]["applied"] == ["rule:4"]


def test_no_self_has_no_appraisal():
    assert evaluate({"others": [HER]}).appraisal is None


def test_a_reading_is_computed_once():
    evaluation = evaluate({"self": SELF, "others": [HER]})
    assert evaluation.appraisal is evaluation.appraisal


def test_a_record_changed_after_evaluate_does_not_change_the_readings():
    her = {**HER, "fact": dict(POWER)}
    evaluation = evaluate({"self": SELF, "others": [her]})
    her["fact"]["fact:propulsion"] = "propulsion:sail"
    assert evaluation.appraisal["others"] == [appraise(HER)]


@pytest.mark.parametrize(
    "detected,scope",
    [
        ({"visual": True}, ["rule:4", "rule:11"]),
        ({"radar": True}, ["rule:4", "rule:19a"]),
        ({"visual": False, "radar": True}, ["rule:4", "rule:19a"]),
        ({"self": {"visual": True}}, ["rule:4", "rule:11"]),
        ({}, ["rule:4"]),
        (None, ["rule:4"]),
    ],
    ids=["seen", "radar only", "not seen", "she sees self", "empty", "unsaid"],
)
def test_in_sight_is_by_eye_from_either_vessel_and_may_be_unsaid(detected, scope):
    own = {**SELF, "fact": {**POWER, "fact:visibility": "visibility:restricted"}}
    her = without(HER, "detected") if detected is None else {**HER, "detected": detected}
    assert appraise(her, own)["evaluation"]["scope"] == scope


@pytest.mark.parametrize(
    "own",
    [
        {**SELF, "detected": {"A": {"visual": True}}},
        {**SELF, "observed": [{"means": "visual", "of": "A"}]},
    ],
    ids=["keyed by her id", "from a note of her"],
)
def test_selfs_detection_of_her_reads_the_same_wherever_it_is_written(own):
    assert appraise(without(HER, "detected"), own) == appraise(HER)


@pytest.mark.parametrize(
    "bearing,aspect",
    [
        ({"bearing_deg": 40}, {}),
        ({}, {"geo:rel_bearing_deg": 280}),
        ({"bearing_deg": -320}, {"geo:rel_bearing_deg": -80}),
    ],
    ids=["hers from self's", "self's from hers", "both below zero"],
)
def test_with_both_headings_one_bearing_gives_the_other(bearing, aspect):
    own = {**SELF, "kin": {"kin:heading_deg": 0}}
    her = {**without(HER, "bearing_deg"), **bearing, "kin": {"kin:heading_deg": 300}}
    assert situation(appraise({**her, "geo": {**CLOSING, **aspect}}, own)) == "situation:crossing"


def test_a_note_places_her_where_the_record_does_not():
    seen = {"of": "A", "means": "visual", "bearing_rel_deg": 40}
    own = {**SELF, "observed": [seen]}
    assert appraise(without(HER, "bearing_deg", "detected"), own) == appraise(HER)
    # An arc is no bearing, and a note only inferred to be of her places nobody.
    for vague in ({"bearing_rel_deg": {"from_deg": 270, "to_deg": 90}}, {"inferred": True}):
        own = {**SELF, "observed": [{**seen, **vague}]}
        assert situation(appraise(without(HER, "bearing_deg"), own)) is None


def test_the_conditions_reach_every_pair():
    own = {**SELF, "fact": {**POWER, "fact:activity": "activity:fishing"}}
    channel = {"env:narrow_channel": True}
    assert "rule:9c" not in appraise(HER, own)["evaluation"]["applied"]
    assert "rule:9c" in appraise(HER, own, conditions=channel)["evaluation"]["applied"]


def test_a_vessel_nobody_says_anything_of_is_rested_on_nothing():
    other = noted({"means": "radar"})
    assert other["restedOn"] == "nothing"
    assert "evaluation" not in other


def test_an_asserted_fact_outranks_what_her_lights_indicate():
    seen = {"of": "A", "means": "visual", "lights": [MASTHEAD, PORT]}
    other = appraise({**HER, "fact": SAIL}, {**SELF, "observed": [seen]})
    assert other == appraise({**HER, "fact": SAIL})


def test_a_masthead_light_says_she_is_power_driven():
    other = noted({"means": "visual", "lights": [MASTHEAD, PORT]})
    assert other["restedOn"] == "indicated"
    assert other["evaluation"] == appraise(HER)["evaluation"]


def test_a_sidelight_alone_leaves_power_or_sail_and_says_what_decides():
    other = noted({"means": "visual", "lights": [PORT]})
    assert other["restedOn"] == "indicated"
    assert other["decides"] == ["others[0].fact.fact:propulsion"]
    assert {c["fact"]["fact:propulsion"]: c["evaluation"] for c in other["candidates"]} == {
        "propulsion:power": appraise(HER)["evaluation"],
        "propulsion:sail": appraise({**HER, "fact": SAIL})["evaluation"],
    }


def test_lights_that_cannot_be_seen_from_there_indicate_nothing():
    astern = {**without(HER, "fact"), "geo": {**CLOSING, "geo:rel_bearing_deg": 180}}
    assert noted({"means": "visual", "lights": [PORT]}, her=astern)["restedOn"] == "nothing"


def test_a_note_only_inferred_to_be_hers_is_read_both_ways():
    other = noted({"means": "visual", "lights": [MASTHEAD, PORT], "inferred": True})
    assert other["decides"] == ["self.observed[0].of"]
    unknown, power = other["candidates"]
    assert unknown["fact"] == {}
    assert "rule:11" not in unknown["evaluation"]["scope"]
    # The light was hers, so she was seen.
    assert power["evaluation"] == appraise(HER)["evaluation"]


def test_a_glimpse_that_may_be_hers_has_her_in_sight():
    heard = {"means": "sound", "signal": [{"element": "sound:prolonged_blast", "count": 2}]}
    glimpse = {"means": "visual", "inferred": True}
    assert "rule:11" not in noted(heard)["evaluation"]["scope"]
    assert "rule:11" in noted(heard, glimpse)["evaluation"]["scope"]


@pytest.mark.parametrize(
    "blasts,restedOn",
    [(1, "indicated"), (2, "indicated"), (3, "nothing")],
)
def test_a_fog_signal_is_matched_by_its_count(blasts, restedOn):
    signal = [{"element": "sound:prolonged_blast", "count": blasts}]
    assert noted({"means": "sound", "signal": signal})["restedOn"] == restedOn


def test_two_prolonged_blasts_are_a_power_driven_vessel_stopped():
    blasts = [{"element": "sound:prolonged_blast", "count": 2}]
    maybe = {"means": "sound", "signal": blasts, "inferred": True}
    candidates = noted(maybe, her=without(HER, "fact"))["candidates"]
    [fact] = [c["fact"] for c in candidates if c["fact"]]
    assert fact["fact:propulsion"] == "propulsion:power"
    assert fact["fact:making_way"] is False


def seen(**note):
    return {"self": {**SELF, "observed": [{"means": "visual", **note}]}, "others": [HER]}


def heard(**note):
    return {"self": {**SELF, "observed": [{"means": "sound", **note}]}, "others": [HER]}


@pytest.mark.parametrize(
    "circumstances,names",
    [
        ({"self": SELF, "others": HER}, "others"),
        ({"self": SELF, "others": [None]}, r"others\[0\]"),
        ({"self": SELF, "others": [without(HER, "fact")]}, "needs a fact"),
        ({"self": SELF, "others": [{**HER, "id": "self"}]}, "another vessel's"),
        ({"self": {**SELF, "id": 1}}, "id"),
        ({"self": {**SELF, "bearing_deg": 10}}, "said from self"),
        ({"self": SELF, "conditions": {"narrow_channel": True}}, "env:narrow_channel"),
        ({"self": {**SELF, "kin": {"heading_deg": 1}}}, "kin:heading_deg"),
        ({"self": {**SELF, "hist": {"hist:was_overtaking": None}}}, "hist:was_overtaking"),
        ({"self": {**SELF, "kin": {"kin:position": {"latitude": 1}}}}, "kin:position"),
        ({"others": [{**HER, "fact": {"fact:propulsion": "sail"}}]}, "propulsion:sail"),
        ({"others": [{**HER, "geo": {"cpa_m": 3}}]}, "geo:cpa_m"),
        ({"others": [{**HER, "geo": {"geo:in_sight": True}}]}, "detected"),
        ({"others": [{**HER, "geo": {"geo:range_m": 9}}]}, "range_nm"),
        ({"others": [{**HER, "range_nm": "1"}]}, "range_nm"),
        ({"others": [{**HER, "detected": {"sight": True}}]}, "sight"),
        ({"others": [{**HER, "detected": {"visual": "yes"}}]}, "visual"),
        ({"self": {**SELF, "detected": {"visual": True}}}, "map keyed by"),
        ({"self": {**SELF, "detected": {"B": {}}}, "others": [HER]}, "'B'"),
        ({"self": {**SELF, "detected": {"A": {"visual": 1}}}, "others": [HER]}, "visual"),
        ({"self": {**SELF, "detected": {"A": {}}}, "others": [HER]}, "given twice"),
        (seen(of="B"), "'B'"),
        (seen(of="self"), "'self'"),
        (seen(inferred=True), "needs an of"),
        (seen(trend="closing"), "trend"),
        (seen(means="assumed"), "assumed"),
        (seen(bearing_rel_deg={"from_deg": 1}), "to_deg"),
        (seen(lights=["green"]), "light:sidelight_port"),
        (seen(signal=[{"element": "sound:short_blast"}]), "by sound only"),
        (heard(lights=[PORT]), "by visual only"),
        (heard(signal=[]), "signal"),
        (heard(signal=[{"element": "sound:prolonged"}]), "sound:prolonged_blast"),
        (
            {**seen(of="A"), "others": [{**HER, "detected": {"visual": False}}]},
            "visual is no",
        ),
    ],
)
def test_malformed_or_contradictory_circumstances_raise_and_name_the_mistake(circumstances, names):
    with pytest.raises(ValueError, match=names):
        evaluate(circumstances)
