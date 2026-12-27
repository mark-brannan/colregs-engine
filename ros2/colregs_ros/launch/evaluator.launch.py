from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node


def generate_launch_description():
    return LaunchDescription(
        [
            DeclareLaunchArgument(
                "jurisdiction",
                default_value="intl",
                description="Whose rules: intl or us/inland",
            ),
            Node(
                package="colregs_ros",
                executable="evaluator",
                output="screen",
                parameters=[{"jurisdiction": LaunchConfiguration("jurisdiction")}],
            ),
        ]
    )
