# colregs-engine for ROS 2

A node that takes own vessel and her traffic and publishes what the COLREGS say of them: the
situation with each vessel, who gives way, by which rule, and the lights own must show.

| Package                       | What it holds                                                             |
| ----------------------------- | ------------------------------------------------------------------------- |
| [colregs_msgs](colregs_msgs/) | the messages                                                              |
| [colregs_ros](colregs_ros/)   | the node, over [`colregs_engine`](../python/), its launch file and a demo |

## The demo

```sh
docker build -f ros2/Dockerfile -t colregs-ros . && docker run --rm colregs-ros
```

Own vessel heads north at 12 knots. A ferry crosses from starboard; a tanker comes up astern.
At 300 s own turns to starboard and passes astern of the ferry. The traffic says there is risk of
collision while the closest approach is under 0.5 nautical miles and within 20 minutes; that is the
demo's judgment, not the engine's. The node logs each change:

```
t=0 ferry: crossing, own give-way (rule:15a:keep_out_of_the_way), other stand-on (rule:15a:keep_out_of_the_way)
t=0 tanker: overtaking, own stand-on (rule:13a), other give-way (rule:13a)
t=320 ferry: no situation
```

From 380 s the tanker's bearing alone no longer makes her an overtaking vessel. Rule 13(d) does,
because the traffic says `hist:was_overtaking` of her, so she still keeps clear.

[demo.mcap](demo.mcap) is that run, recorded: 25 minutes at one message per topic every 10 s, played
in 30 s. Open it in a viewer that reads MCAP, or replay its traffic into your own evaluator:

```sh
ros2 bag play demo.mcap --topics /circumstances
```

## Install

On ROS 2 Jazzy, in a workspace:

```sh
git clone https://github.com/mark-brannan/colregs-engine src/colregs-engine
pip install --break-system-packages ./src/colregs-engine/python
colcon build --packages-select colregs_msgs colregs_ros
source install/setup.bash
ros2 launch colregs_ros evaluator.launch.py jurisdiction:=intl
```

`jurisdiction` is `intl` or `us/inland`. `ros2 launch colregs_ros demo.launch.py` runs the demo.

## Topics

| Topic           | Message                                               |                                                     |
| --------------- | ----------------------------------------------------- | --------------------------------------------------- |
| `circumstances` | [`Circumstances`](colregs_msgs/msg/Circumstances.msg) | in: own, the others and the waters, at one instant  |
| `appraisal`     | [`Appraisal`](colregs_msgs/msg/Appraisal.msg)         | out: the situation, risk and roles with each vessel |
| `signals`       | [`Signals`](colregs_msgs/msg/Signals.msg)             | out: every lawful display of lights and shapes      |

One message in gives one on each topic out, with the same header. The node keeps no state.

**You give** each vessel's pose and twist, as in `nav_msgs/Odometry`, in an east-north-up frame, and
what is known of her as key and value, in the vocabulary of colregs'
[facts.json](https://github.com/mark-brannan/colregs/blob/main/data/facts.json):

```yaml
id: ferry
pose: { position: { x: 5186, y: 5186 }, orientation: { z: 1.0, w: 0.0 } } # heading west
twist: { linear: { x: 6.17 } } # 12 knots ahead
facts:
  - { key: 'fact:propulsion', value: 'propulsion:power' }
  - { key: 'fact:activity', value: 'activity:none' }
  - { key: 'fact:position', value: 'position:underway' }
  - { key: 'hist:was_overtaking', value: 'false' }
  - { key: 'geo:risk_of_collision', value: 'true' }
detected:
  - { key: visual, value: 'true' }
```

**The node works out** headings, bearings, range, closest point of approach and the change of
bearing.

**The judgments stay with you.** The node does not decide that risk of collision exists, that one
vessel can see the other, or that one was overtaking. Say each, either way: Rules 12, 14 and 15
apply only where `geo:risk_of_collision` is true, Rules 11 to 18 only where a vessel is detected by
`visual`, and Rules 12, 14, 15 and most of 18 only where `hist:was_overtaking` is false.

**You get**, for the ferry:

```yaml
id: ferry
applied:
  [
    'rule:4',
    'rule:11',
    'rule:8f_iii',
    'rule:7d_i',
    'rule:15a:crossing',
    'rule:15a:keep_out_of_the_way',
  ]
scope: ['rule:4', 'rule:11']
situation: situation:crossing
risk_of_collision: true
risk_of_collision_by: ['rule:7d_i']
own_roles: [{ role: 'role:give-way', by: 'rule:15a:keep_out_of_the_way' }]
other_roles: [{ role: 'role:stand-on', by: 'rule:15a:keep_out_of_the_way' }]
overridden: []
```

A key or value the engine does not know is refused: `error` says why, and the rest of both
messages is empty.

## Tests

```sh
docker run --rm colregs-ros colcon test --packages-select colregs_ros --event-handlers console_direct+ --return-code-on-test-failure
```
