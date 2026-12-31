"""The demo's traffic, as a tracker would publish it: own vessel gives way to
a ferry crossing ahead while a tanker overtakes her."""

from math import cos, radians, sin

import rclpy
from colregs_msgs.msg import Circumstances, Vessel
from diagnostic_msgs.msg import KeyValue
from rclpy.executors import ExternalShutdownException
from rclpy.node import Node

from .conversions import NM_IN_M, relative

KN_IN_M_S = NM_IN_M / 3600
STEP_S = 10
END_S = 1500

# When own vessel starts to turn, and the heading she turns to.
HELM = ((0, 0), (300, 50), (900, 0))
TURN_DEG_S = 1

# The judgment Rule 7 leaves to the mariner, as this demo makes it.
CLOSE_M = 0.5 * NM_IN_M
SOON_S = 20 * 60


class Mover:
    def __init__(self, id, east_nm, north_nm, heading, speed_kn, **facts):
        self.id = id
        self.east, self.north = east_nm * NM_IN_M, north_nm * NM_IN_M
        self.heading = heading
        self.speed = speed_kn * KN_IN_M_S
        self.facts = {
            "fact:propulsion": "propulsion:power",
            "fact:activity": "activity:none",
            "fact:position": "position:underway",
            "hist:was_overtaking": "false",
            **facts,
        }

    def advance(self):
        course = radians(self.heading)
        self.east += self.speed * sin(course) * STEP_S
        self.north += self.speed * cos(course) * STEP_S

    def message(self):
        vessel = Vessel(id=self.id)
        vessel.pose.position.x, vessel.pose.position.y = self.east, self.north
        yaw = radians(90 - self.heading)
        vessel.pose.orientation.z, vessel.pose.orientation.w = sin(yaw / 2), cos(yaw / 2)
        vessel.twist.linear.x = self.speed
        vessel.facts = [KeyValue(key=key, value=value) for key, value in self.facts.items()]
        return vessel


class Scene:
    def __init__(self):
        self.t = 0
        self.own = Mover("own", 0.0, 0.0, 0, 12, **{"fact:length_m": "40"})
        self.others = [
            Mover("ferry", 2.8, 2.8, 270, 12, **{"fact:length_m": "90"}),
            # Rule 13(d): she stays the overtaking vessel, however the bearing changes.
            Mover(
                "tanker",
                -0.3,
                -1.0,
                0,
                16,
                **{"fact:length_m": "180", "hist:was_overtaking": "true"},
            ),
        ]

    def advance(self):
        self.t += STEP_S
        ordered = [heading for start, heading in HELM if start <= self.t][-1]
        most = TURN_DEG_S * STEP_S
        self.own.heading += max(-most, min(most, ordered - self.own.heading))
        for mover in (self.own, *self.others):
            mover.advance()

    def message(self, frame_id):
        message = Circumstances(own=self.own.message())
        message.header.stamp.sec = self.t
        message.header.frame_id = frame_id
        for other in self.others:
            vessel = other.message()
            risk = "true" if _risk(message.own, vessel) else "false"
            vessel.facts.append(KeyValue(key="geo:risk_of_collision", value=risk))
            vessel.detected = [KeyValue(key=means, value="true") for means in ("visual", "radar")]
            message.others.append(vessel)
        return message


def _risk(own, other):
    _, pair = relative(own, other)
    return 0 < pair["geo:tcpa_s"] < SOON_S and pair["geo:cpa_m"] < CLOSE_M


class DemoTraffic(Node):
    def __init__(self):
        super().__init__("demo_traffic")
        rate = self.declare_parameter("rate", 5.0).value
        self._scene = Scene()
        self._publisher = self.create_publisher(Circumstances, "circumstances", 10)
        self.create_timer(1 / rate, self._tick)

    def _tick(self):
        if not self._publisher.get_subscription_count():
            return
        self._publisher.publish(self._scene.message("map"))
        if self._scene.t >= END_S:
            raise SystemExit
        self._scene.advance()


def main():
    rclpy.init()
    try:
        rclpy.spin(DemoTraffic())
    except (KeyboardInterrupt, ExternalShutdownException):
        pass
