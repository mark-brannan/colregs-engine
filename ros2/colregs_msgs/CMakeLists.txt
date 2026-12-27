cmake_minimum_required(VERSION 3.8)
project(colregs_msgs)

find_package(ament_cmake REQUIRED)
find_package(rosidl_default_generators REQUIRED)
find_package(diagnostic_msgs REQUIRED)
find_package(geometry_msgs REQUIRED)
find_package(std_msgs REQUIRED)

rosidl_generate_interfaces(${PROJECT_NAME}
  msg/Appraisal.msg
  msg/Circumstances.msg
  msg/Display.msg
  msg/Encounter.msg
  msg/Override.msg
  msg/Role.msg
  msg/Signal.msg
  msg/Signals.msg
  msg/Vessel.msg
  DEPENDENCIES diagnostic_msgs geometry_msgs std_msgs
)

ament_export_dependencies(rosidl_default_runtime)
ament_package()
