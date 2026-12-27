"""The node: circumstances in; the appraisal and own's signals out."""

import rclpy
from colregs_engine import evaluate
from colregs_msgs.msg import Appraisal, Circumstances, Signals
from rclpy.executors import ExternalShutdownException
from rclpy.node import Node

from .conversions import to_appraisal, to_record, to_signals


class Evaluator(Node):
    def __init__(self):
        super().__init__("colregs_evaluator")
        self._jurisdiction = self.declare_parameter("jurisdiction", "intl").value
        # An unknown jurisdiction stops the node here, not at the first message.
        evaluate({}, jurisdiction=self._jurisdiction)
        self._appraisals = self.create_publisher(Appraisal, "appraisal", 10)
        self._signals = self.create_publisher(Signals, "signals", 10)
        self._said = {}
        self.create_subscription(Circumstances, "circumstances", self._evaluate, 10)

    def _evaluate(self, message):
        try:
            evaluation = evaluate(to_record(message), jurisdiction=self._jurisdiction)
            appraisal = to_appraisal(message, evaluation.appraisal, self._jurisdiction)
            signals = to_signals(message, evaluation.signals, self._jurisdiction)
        except ValueError as refused:
            told = {
                "header": message.header,
                "error": str(refused),
                "jurisdiction": self._jurisdiction,
            }
            appraisal, signals = Appraisal(**told), Signals(**told)
        self._appraisals.publish(appraisal)
        self._signals.publish(signals)
        self._log(appraisal)

    def _log(self, appraisal):
        """What is said of each vessel, when it changes."""
        said = {
            encounter.id or f"others[{i}]": _in_words(encounter)
            for i, encounter in enumerate(appraisal.others)
        }
        t = appraisal.header.stamp.sec
        if appraisal.error:
            said = {"error": appraisal.error}
            if said != self._said:
                self.get_logger().error(f"t={t} refused: {appraisal.error}")
        else:
            for id, words in said.items():
                if self._said.get(id) != words:
                    self.get_logger().info(f"t={t} {id}: {words}")
        self._said = said


def _in_words(encounter):
    roles = [
        f"{who} {role.role.partition(':')[2]} ({role.by})"
        for who, held in (("own", encounter.own_roles), ("other", encounter.other_roles))
        for role in held
    ]
    situation = encounter.situation.partition(":")[2] or "no situation"
    return ", ".join([situation, *roles])


def main():
    rclpy.init()
    try:
        rclpy.spin(Evaluator())
    except (KeyboardInterrupt, ExternalShutdownException):
        pass
