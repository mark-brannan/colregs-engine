# What the Rules say of each encounter in one Circumstances.

# The Circumstances' header, unchanged.
std_msgs/Header header

# Why the circumstances were refused; everything below is then empty.
string error

string jurisdiction
string colregs_version

# What binds own whatever the others do, then own with each other vessel, in
# the order of Circumstances.others.
Encounter own
Encounter[] others
