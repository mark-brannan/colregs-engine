from glob import glob

from setuptools import setup

setup(
    name="colregs_ros",
    version="0.0.0",
    packages=["colregs_ros"],
    data_files=[
        ("share/ament_index/resource_index/packages", ["resource/colregs_ros"]),
        ("share/colregs_ros", ["package.xml"]),
        ("share/colregs_ros/launch", glob("launch/*.launch.py")),
    ],
    install_requires=["setuptools"],
    license="Apache-2.0",
    # colcon runs the tests with pytest where it finds it here.
    extras_require={"test": ["pytest"]},
    entry_points={
        "console_scripts": [
            "evaluator = colregs_ros.evaluator:main",
            "demo_traffic = colregs_ros.demo_traffic:main",
        ]
    },
)
