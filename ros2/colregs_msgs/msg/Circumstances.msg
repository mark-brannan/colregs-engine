# Own vessel and every other vessel at one instant: one evaluation's input.

# frame_id is a local east-north-up frame (REP 103): x true east, y true north.
std_msgs/Header header

Vessel own
Vessel[] others

# What holds for all of them: env:narrow_channel, env:traffic_lane.
diagnostic_msgs/KeyValue[] conditions
