# The ROS 2 packages, built and ready to run the demo. From the repository root:
#   docker build -f ros2/Dockerfile -t colregs-ros . && docker run --rm colregs-ros
FROM ros:jazzy
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3-pip \
  && rm -rf /var/lib/apt/lists/*
COPY python /opt/colregs-engine
RUN pip install --break-system-packages --no-cache-dir /opt/colregs-engine
WORKDIR /ws
COPY ros2/colregs_msgs src/colregs_msgs
COPY ros2/colregs_ros src/colregs_ros
RUN . /opt/ros/jazzy/setup.sh && colcon build
RUN sed -i 's|^exec |source /ws/install/setup.bash --\nexec |' /ros_entrypoint.sh
CMD ["ros2", "launch", "colregs_ros", "demo.launch.py"]
