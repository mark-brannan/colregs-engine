# Own vessel's encounter with one other. Every entry is an id in colregs'
# data/applicability.json, such as rule:15a:keep_out_of_the_way.

# The Vessel.id of the other; in Appraisal.own, own's.
string id

string[] applied
string[] scope

# situation:head-on, situation:crossing, situation:overtaking or
# situation:none; empty where no classifying entry applies.
string situation

# True where the circumstances say so or an entry finds it; by is those entries.
bool risk_of_collision
string[] risk_of_collision_by

Role[] own_roles
Role[] other_roles

Override[] overridden
