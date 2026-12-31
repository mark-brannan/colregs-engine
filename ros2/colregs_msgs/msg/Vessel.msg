# One vessel at one instant.

# Names her in the appraisal. Unique within one Circumstances.
string id

# As in nav_msgs/Odometry: the pose is in the message's header.frame_id, the
# twist in the vessel's own frame, x forward and y to port. NaN is unknown.
geometry_msgs/Pose pose
geometry_msgs/Twist twist

# What else is known of her, by key in colregs' data/facts.json:
#   fact:propulsion = propulsion:power    hist:was_overtaking = false
#   fact:length_m = 40                    geo:risk_of_collision = true
# A geo: key is of the pair and goes on the other vessel; stated here, it is
# used in place of the one worked out from the poses and twists.
diagnostic_msgs/KeyValue[] facts

# On another vessel, whether own detects her by each means: visual, sound,
# radar, ais, vhf or assumed = true or false. Visual puts the two in sight.
diagnostic_msgs/KeyValue[] detected
