"""The evaluator on the demo's traffic, until the traffic ends."""

from launch import LaunchDescription
from launch.actions import IncludeLaunchDescription, Shutdown
from launch.substitutions import PathJoinSubstitution
from launch_ros.actions import Node
from launch_ros.substitutions import FindPackageShare


def generate_launch_description():
    evaluator = PathJoinSubstitution(
        [FindPackageShare("colregs_ros"), "launch", "evaluator.launch.py"]
    )
    return LaunchDescription(
        [
            IncludeLaunchDescription(evaluator),
            Node(
                package="colregs_ros",
                executable="demo_traffic",
                output="screen",
                on_exit=Shutdown(),
            ),
        ]
    )
