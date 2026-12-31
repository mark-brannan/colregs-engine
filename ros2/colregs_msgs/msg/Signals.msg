# The lights and shapes own vessel must or may show.

# The Circumstances' header, unchanged.
std_msgs/Header header

# Why the circumstances were refused; everything below is then empty.
string error

string jurisdiction
string colregs_version

string[] applied

# Every lawful display, the usual one first.
Display[] displays

# Entries own may add to any of them.
string[] optional_additions
