"""The evaluator as a node: what comes out of its topics."""

import time

import pytest
import rclpy
from colregs_msgs.msg import Appraisal, Circumstances, Signals, Vessel
from colregs_ros.demo_traffic import END_S, Scene
from colregs_ros.evaluator import Evaluator
from diagnostic_msgs.msg import KeyValue
from rclpy.executors import SingleThreadedExecutor


@pytest.fixture
def answered():
    """Publishes circumstances and returns the (appraisal, signals) they get."""
    rclpy.init()
    evaluator, client = Evaluator(), rclpy.create_node("client")
    executor = SingleThreadedExecutor()
    executor.add_node(evaluator)
    executor.add_node(client)
    got = {Appraisal: [], Signals: []}
    client.create_subscription(Appraisal, "appraisal", got[Appraisal].append, 10)
    client.create_subscription(Signals, "signals", got[Signals].append, 10)
    publisher = client.create_publisher(Circumstances, "circumstances", 10)

    def until(ready):
        deadline = time.monotonic() + 20
        while not ready():
            assert time.monotonic() < deadline, "no answer in 20 s"
            executor.spin_once(timeout_sec=0.1)

    def answer(message):
        until(
            lambda: (
                publisher.get_subscription_count()
                and client.count_publishers("appraisal")
                and client.count_publishers("signals")
            )
        )
        publisher.publish(message)
        until(lambda: all(got.values()))
        return got[Appraisal].pop(), got[Signals].pop()

    yield answer
    executor.shutdown()
    rclpy.shutdown()


def test_circumstances_are_answered_on_both_topics(answered):
    appraisal, signals = answered(Scene().message("map"))
    assert [e.id for e in appraisal.others] == ["ferry", "tanker"]
    assert appraisal.header == signals.header
    assert appraisal.colregs_version and signals.displays


def test_a_refusal_is_published_and_the_node_goes_on(answered):
    wrong = Vessel(facts=[KeyValue(key="fact:propulsion", value="steam")])
    appraisal, signals = answered(Circumstances(own=wrong))
    assert "steam" in appraisal.error
    assert appraisal == Appraisal(header=appraisal.header, error=appraisal.error)
    assert signals == Signals(header=appraisal.header, error=appraisal.error)
    appraisal, _ = answered(Scene().message("map"))
    assert not appraisal.error


def test_the_demo_gives_way_to_the_ferry_and_stands_on_for_the_tanker(answered):
    scene, ferry, tanker = Scene(), [], []
    while scene.t < END_S:
        appraisal, _ = answered(scene.message("map"))
        for roles, met in zip((ferry, tanker), appraisal.others, strict=True):
            roles.append([r.role for r in met.own_roles])
        scene.advance()
    assert ferry[0] == ["role:give-way"] and ferry[-1] == []
    assert all(roles == ["role:stand-on"] for roles in tanker)
