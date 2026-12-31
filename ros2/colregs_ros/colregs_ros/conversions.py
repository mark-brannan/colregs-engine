"""Circumstances message -> the record colregs_engine evaluates, and the
evaluation's readings -> messages."""

from math import atan2, cos, degrees, hypot, isfinite, sin

from colregs_msgs.msg import Appraisal, Display, Encounter, Override, Role, Signal, Signals

NM_IN_M = 1852
_CLASSES = ("fact", "kin", "act", "hist", "geo")


# The message read


def to_record(message):
    """Raises ValueError on what the message alone shows to be wrong; the
    engine refuses the rest."""
    if message.own.detected:
        raise ValueError("own.detected: how own detects a vessel is said on that vessel.")
    return {
        "self": _vessel(message.own, "own"),
        "others": [
            _other(message.own, other, f"others[{i}]") for i, other in enumerate(message.others)
        ],
        "conditions": _read(message.conditions, "conditions"),
    }


def _vessel(vessel, where):
    record = {"fact": {}}
    if vessel.id:
        record["id"] = vessel.id
    yaw = _yaw(vessel.pose.orientation)
    if yaw is not None:
        record["kin"] = {"kin:heading_deg": (90 - degrees(yaw)) % 360}
    for key, value in _read(vessel.facts, f"{where}.facts").items():
        name = key.partition(":")[0]
        if name not in _CLASSES:
            raise ValueError(
                f"unknown key {key!r} in {where}.facts; its keys start {', '.join(_CLASSES)}."
            )
        record.setdefault(name, {})[key] = value
    return record


def _other(own, other, where):
    record = _vessel(other, where)
    if other.detected:
        record["detected"] = _read(other.detected, f"{where}.detected")
    try:
        placed, geometry = relative(own, other)
    except ArithmeticError:
        raise ValueError(f"{where}: its pose or twist, or own's, is out of range.") from None
    return {**record, **placed, "geo": {**geometry, **record.get("geo", {})}}


def _read(pairs, where):
    values = {}
    for pair in pairs:
        if pair.key in values:
            raise ValueError(f"{where} gives {pair.key!r} twice.")
        values[pair.key] = _value(pair.value)
    return values


def _value(text):
    if text in ("true", "false"):
        return text == "true"
    try:
        number = float(text)
    except ValueError:
        return text
    # Left as text, NaN is refused by the engine; as a number it would match nothing.
    return number if isfinite(number) else text


# Geometry, in an east-north-up frame


def _yaw(q):
    """Counter-clockwise from east, None where the orientation is unknown."""
    size = hypot(q.x, q.y, q.z, q.w)
    if not size or not isfinite(size):
        return None
    x, y, z, w = q.x / size, q.y / size, q.z / size, q.w / size
    return atan2(2 * (w * z + x * y), 1 - 2 * (y**2 + z**2))


def _velocity(vessel):
    yaw, v = _yaw(vessel.pose.orientation), vessel.twist.linear
    if yaw is None or not (isfinite(v.x) and isfinite(v.y)):
        return None
    return v.x * cos(yaw) - v.y * sin(yaw), v.x * sin(yaw) + v.y * cos(yaw)


def relative(own, other):
    """Where the other vessel is from own, and the `geo:` facts of the pair,
    each as far as the poses and twists tell."""
    here, there = own.pose.position, other.pose.position
    east, north = there.x - here.x, there.y - here.y
    if not (isfinite(east) and isfinite(north)):
        return {}, {}
    distance = hypot(east, north)
    placed, geometry = {"range_nm": distance / NM_IN_M}, {}
    own_yaw = _yaw(own.pose.orientation)
    if distance and own_yaw is not None:
        placed["bearing_deg"] = degrees(own_yaw - atan2(north, east)) % 360
    ours, hers = _velocity(own), _velocity(other)
    if ours is None or hers is None:
        return placed, geometry
    v_east, v_north = hers[0] - ours[0], hers[1] - ours[1]
    if distance:
        turning = (v_east * north - v_north * east) / distance**2
        geometry["geo:bearing_change_deg_min"] = degrees(turning) * 60
    # At no relative speed there is no closest point to come.
    if closing := v_east**2 + v_north**2:
        tcpa = -(east * v_east + north * v_north) / closing
        geometry["geo:tcpa_s"] = tcpa
        geometry["geo:cpa_m"] = hypot(east + v_east * tcpa, north + v_north * tcpa)
    return placed, geometry


# The messages published


def to_appraisal(message, appraisal, jurisdiction):
    return Appraisal(
        header=message.header,
        jurisdiction=jurisdiction,
        colregs_version=appraisal["self"]["colregs"]["version"],
        own=_encounter(message.own.id, appraisal["self"]),
        others=[
            _encounter(vessel.id, other["evaluation"])
            for vessel, other in zip(message.others, appraisal["others"], strict=True)
        ],
    )


def _encounter(id, evaluation):
    risk, roles = evaluation["risk_of_collision"], evaluation["roles"]
    return Encounter(
        id=id,
        applied=evaluation["applied"],
        scope=evaluation["scope"],
        situation=evaluation.get("situation", ""),
        risk_of_collision=risk["asserted"],
        risk_of_collision_by=risk["by"],
        own_roles=[Role(**role) for role in roles["self"]],
        other_roles=[Role(**role) for role in roles["other"]],
        overridden=[Override(**each) for each in evaluation["overridden"]],
    )


def to_signals(message, signals, jurisdiction):
    return Signals(
        header=message.header,
        jurisdiction=jurisdiction,
        colregs_version=signals["colregs"]["version"],
        applied=signals["applied"],
        displays=[
            Display(
                entries=display["entries"],
                chosen=display["chosen"],
                lights=[_signal(light, "light") for light in display["lights"]],
                shapes=[_signal(shape, "shape") for shape in display["shapes"]],
            )
            for display in signals["displays"]
        ],
        optional_additions=[addition["id"] for addition in signals["optional_additions"]],
    )


def _signal(signal, kind):
    spec = {key: value for key, value in signal["spec"].items() if key != "modality"}
    return Signal(id=spec.pop(kind), modality=signal["modality"], by=signal["source_entry"], **spec)
