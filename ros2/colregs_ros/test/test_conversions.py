"""What reaches the engine from a message, and what is published of its answer."""

from math import cos, nan, radians, sin

import pytest
from colregs_engine import evaluate
from colregs_msgs.msg import Circumstances, Vessel
from colregs_ros.conversions import NM_IN_M, to_appraisal, to_record, to_signals
from diagnostic_msgs.msg import KeyValue

POWER = {
    "fact:propulsion": "propulsion:power",
    "fact:activity": "activity:none",
    "fact:position": "position:underway",
    "hist:was_overtaking": "false",
}
SEEN = {"visual": "true"}


def pairs(values):
    return [KeyValue(key=key, value=value) for key, value in values.items()]


def vessel(id, east_nm=0.0, north_nm=0.0, heading=0, speed=5.0, facts=POWER, detected=()):
    v = Vessel(id=id, facts=pairs(facts), detected=pairs(dict(detected)))
    v.pose.position.x, v.pose.position.y = east_nm * NM_IN_M, north_nm * NM_IN_M
    yaw = radians(90 - heading)
    v.pose.orientation.z, v.pose.orientation.w = sin(yaw / 2), cos(yaw / 2)
    v.twist.linear.x = speed
    return v


def scene(*others, own=None, **conditions):
    return Circumstances(
        own=own or vessel("own"), others=list(others), conditions=pairs(conditions)
    )


def her_record(other, own=None):
    [her] = to_record(scene(other, own=own))["others"]
    return her


def appraise(message):
    return to_appraisal(message, evaluate(to_record(message)).appraisal, "intl")


@pytest.mark.parametrize(
    "east,north,heading,bearing",
    [
        (0, 1, 0, 0),
        (1, 0, 0, 90),
        (-1, 0, 0, 270),
        (0, 1, 90, 270),
        (1, 1, 45, 0),
        (0, -1, 350, 190),
    ],
)
def test_bearing_is_clockwise_off_own_bow(east, north, heading, bearing):
    her = her_record(vessel("A", east, north), own=vessel("own", heading=heading))
    assert (her["bearing_deg"] - bearing + 180) % 360 == pytest.approx(180)
    assert her["range_nm"] == pytest.approx((east**2 + north**2) ** 0.5)


def test_heading_is_true_and_clockwise():
    her = her_record(vessel("A", 1, 1, heading=300))
    assert her["kin"]["kin:heading_deg"] == pytest.approx(300)


def test_on_a_collision_course_the_bearing_is_steady_and_the_cpa_nil():
    geo = her_record(vessel("A", 1, 1, heading=270))["geo"]
    assert geo["geo:cpa_m"] == pytest.approx(0, abs=1e-6)
    assert geo["geo:tcpa_s"] == pytest.approx(NM_IN_M / 5)
    assert geo["geo:bearing_change_deg_min"] == pytest.approx(0, abs=1e-9)


def test_a_vessel_crossing_ahead_from_starboard_draws_left():
    geo = her_record(vessel("A", 1, 1, heading=270, speed=10.0))["geo"]
    assert geo["geo:bearing_change_deg_min"] < 0


def test_past_the_closest_point_its_time_is_negative():
    assert her_record(vessel("A", 0, -1, heading=180))["geo"]["geo:tcpa_s"] < 0


def test_a_sideways_twist_moves_her_to_port():
    drifting = vessel("A", 1, 0, speed=0.0)
    drifting.twist.linear.y = 5.0
    geo = her_record(drifting, own=vessel("own", speed=0.0))["geo"]
    assert geo["geo:tcpa_s"] == pytest.approx(NM_IN_M / 5)


def test_vessels_keeping_station_have_no_closest_point():
    assert "geo:tcpa_s" not in her_record(vessel("A", 1, 1))["geo"]


def test_what_is_not_known_is_left_unsaid():
    lost = vessel("A", 1, 1)
    lost.pose.position.x = nan
    assert not her_record(lost).keys() & {"bearing_deg", "range_nm"}

    # A radar contact: placed, her heading and so her movement unknown.
    contact = vessel("A", 1, 1)
    contact.pose.orientation.w = nan
    record = her_record(contact)
    assert record["bearing_deg"] == pytest.approx(45)
    assert "kin" not in record
    assert record["geo"] == {}


def test_an_orientation_need_not_be_a_unit_quaternion():
    own = vessel("own", heading=0)
    own.pose.orientation.z *= 7
    own.pose.orientation.w *= 7
    assert her_record(vessel("A", 1, 0), own=own)["bearing_deg"] == pytest.approx(90)


def test_a_stated_geometry_is_used_in_place_of_the_computed():
    facts = {**POWER, "geo:tcpa_s": "42"}
    assert her_record(vessel("A", 1, 1, 270, facts=facts))["geo"]["geo:tcpa_s"] == 42


def test_a_crossing_is_published_with_each_vessels_role():
    facts = {**POWER, "geo:risk_of_collision": "true"}
    message = scene(vessel("A", 1, 1, 270, facts=facts, detected=SEEN))
    message.header.stamp.sec = 7
    appraisal = appraise(message)
    [met] = appraisal.others
    assert appraisal.header == message.header
    assert (appraisal.own.id, met.id) == ("own", "A")
    assert met.situation == "situation:crossing"
    assert met.risk_of_collision
    assert [(r.role, r.by) for r in met.own_roles] == [
        ("role:give-way", "rule:15a:keep_out_of_the_way")
    ]
    assert [r.role for r in met.other_roles] == ["role:stand-on"]


def test_conditions_reach_the_engine_and_overrides_are_published():
    sail = {**POWER, "fact:propulsion": "propulsion:sail"}
    ship = {**POWER, "fact:confined_to_channel": "true"}
    message = scene(
        vessel("A", 1, 1, 270, facts=ship, detected=SEEN),
        own=vessel("own", facts=sail),
        **{"env:narrow_channel": "true"},
    )
    [met] = appraise(message).others
    assert ("rule:18a_iv", "rule:9b") in [(o.id, o.by) for o in met.overridden]


def test_not_in_sight_is_distinct_from_unsaid():
    unseen = vessel("A", 1, 1, detected={"visual": "false", "radar": "true"})
    unsaid = vessel("B", 1, 1)
    first, second = appraise(scene(unseen, unsaid)).others
    assert "rule:19a" in first.scope
    assert "rule:19a" not in second.scope


@pytest.mark.parametrize("jurisdiction", ["intl", "us/inland"])
@pytest.mark.parametrize(
    "facts",
    [
        {},
        {"fact:propulsion": "propulsion:sail", "fact:length_m": "11"},
        {"fact:activity": "activity:towing", "fact:tow_length_m": "250"},
        {"fact:activity": "activity:trawling", "fact:length_m": "60"},
        {"fact:activity": "activity:diving", "fact:length_m": "9"},
        {"fact:position": "position:aground", "fact:length_m": "120"},
        {"fact:propulsion": "propulsion:oars"},
    ],
)
def test_every_field_of_every_display_is_published(facts, jurisdiction):
    message = scene(own=vessel("own", facts={**POWER, **facts}))
    signals = evaluate(to_record(message), jurisdiction=jurisdiction).signals
    published = to_signals(message, signals, jurisdiction)
    assert signals["displays"]
    assert published.applied == signals["applied"]
    for display, told in zip(signals["displays"], published.displays, strict=True):
        assert told.entries == display["entries"]
        assert told.chosen == display["chosen"]
        for kind in ("lights", "shapes"):
            for signal, sent in zip(display[kind], getattr(told, kind), strict=True):
                spec = {
                    **signal["spec"],
                    "modality": signal["modality"],
                    "by": signal["source_entry"],
                }
                spec["id"] = spec.pop(kind[:-1])
                assert {key: getattr(sent, key) for key in spec} == spec


@pytest.mark.parametrize(
    "message,names",
    [
        (scene(own=vessel("own", detected=SEEN)), "own.detected"),
        (scene(vessel("A", facts={"length_m": "3"})), "length_m"),
        (scene(vessel("A", facts={"fact:propulsion": "sail"})), "propulsion:sail"),
        (scene(vessel("A", facts={"geo:tcpa_s": "nan"})), "geo:tcpa_s"),
        (scene(vessel("A"), vessel("A")), "another vessel's"),
        (scene(narrow_channel="true"), "env:narrow_channel"),
        (scene(vessel("A", 1e-170)), "out of range"),
        (scene(vessel("A", 1e200)), "out of range"),
        (scene(vessel("A", 1, 1, speed=1e200)), "out of range"),
        (
            Circumstances(own=Vessel(facts=2 * pairs({"fact:length_m": "3"}))),
            "twice",
        ),
    ],
)
def test_a_mistake_is_refused_and_named(message, names):
    with pytest.raises(ValueError, match=names):
        evaluate(to_record(message))
