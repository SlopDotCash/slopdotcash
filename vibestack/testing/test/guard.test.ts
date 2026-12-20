import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

// Option spellings follow the tools' own documentation: Gazebo Sim gz sim --record-path for the
// recording directory, a bare --record recording under the home directory
// (https://gazebosim.org/api/sim/7/log.html), classic Gazebo gazebo -r --record_path
// (https://classic.gazebosim.org/tutorials?tut=logging_playback), ros2 bag record -o for the bag
// directory and a timestamped folder in the current directory by default
// (https://github.com/ros2/rosbag2), rosbag record -o prefix / -O name
// (https://deepwiki.com/ros/ros_comm/4.2-rosbag%3A-data-recording-and-playback), mcap convert
// input output and its merge/filter/compress/sort/recover forms (https://mcap.dev/guides/cli),
// xacro -o for the generated URDF and urdf_to_graphiz creating the .gv/.pdf pair in the working
// directory (https://fjp.at/projects/diffbot/ros-packages/robot-description/), and urdf2webots
// --input/--output (https://pypi.org/project/urdf2webots/1.0.8/).
describe("shellWrites robotics simulation and recording tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a robotics simulation or recording tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["gz sim --record-path gen/log gen/world.sdf", ["/repo/gen/log"]],
    ["gz sim -r -v 4 --record-path=gen/log gen/world.sdf", ["/repo/gen/log"]],
    ["gz sim --record gen/world.sdf", []],
    ["gz sim -r gen/world.sdf", []],
    ["gz sim --playback gen/log", []],
    ["gz topic -e -t /scan", []],
    ["gz sdf -p gen/model.sdf", []],
    ["gz fuel download -u https://fuel.gazebosim.org/1.0/model", []],
    ["ign gazebo --record-path gen/log gen/world.sdf", ["/repo/gen/log"]],
    ["gazebo -r --record_path gen/log gen/world.world", ["/repo/gen/log"]],
    ["gazebo -record_path gen/log gen/world.world", ["/repo/gen/log"]],
    ["gzserver --record --record_path=gen/log --record_encoding zlib gen/world.world", ["/repo/gen/log"]],
    ["gazebo gen/world.world", []],
    ["gazebo -p gen/log/state.log", []],
    ["webots --batch --mode=fast --log-performance=gen/perf.log gen/world.wbt", ["/repo/gen/perf.log"]],
    ["webots --batch --stdout --stderr gen/world.wbt", []],
    ["xvfb-run -a -e gen/xvfb.err webots --batch gen/world.wbt", ["/repo/gen/xvfb.err"]],
    ["JSBSim --script=gen/run.xml --outputlogfile=gen/log.csv", ["/repo/gen/log.csv"]],
    ["jsbsim --model=gen/aircraft --logdirectivefile=gen/log.xml", []],
    ["fgfs --aircraft=c172p --generic=file,out,10,gen/log.csv,protocol", ["/repo/gen/log.csv"]],
    ["fgfs --generic=socket,out,10,127.0.0.1,5500,udp,protocol", []],
    ["arducopter --model quad --speedup 10", ["/repo"]],
    ["arduplane --model=plane --defaults gen/plane.parm", ["/repo"]],
    ["arducopter", []],
    ["ardurover gen/notes.txt", []],
    ["mavproxy --master=/dev/ttyACM0 --baudrate 57600", ["/repo"]],
    ["mavproxy", []],
    ["pAntler gen/mission.moos", ["/repo"]],
    ["pLogger gen/mission.moos", ["/repo"]],
    ["pAntler gen/notes.txt", []],
    ["ros2 bag record -o gen/bag /scan /odom", ["/repo/gen/bag"]],
    ["ros2 bag record --output=gen/bag -a", ["/repo/gen/bag"]],
    ["ros2 bag record -ogen/bag --storage mcap /scan", ["/repo/gen/bag"]],
    ["ros2 bag record -a", ["/repo"]],
    ["ros2 bag record /scan", ["/repo"]],
    ["ros2 bag record -e '/camera/.*' -x /diagnostics -o gen/bag", ["/repo/gen/bag"]],
    ["ros2 bag info gen/bag", []],
    ["ros2 bag play gen/bag", []],
    ["ros2 bag convert -i gen/in -o gen/options.yaml", []],
    ["ros2 bag reindex gen/bag", ["/repo/gen/bag"]],
    ["ros2 launch gen/robot.launch.py", []],
    ["ros2 run gen_package gen_node", []],
    ["ros2 topic echo /scan", []],
    ["rosbag record -O gen/run.bag /scan /odom", ["/repo/gen/run.bag"]],
    ["rosbag record -o gen/run /scan", ["/repo/gen/run"]],
    ["rosbag record -a", ["/repo"]],
    ["rosbag record -e '/camera/.*' -O gen/run.bag", ["/repo/gen/run.bag"]],
    ["rosbag filter gen/in.bag gen/out.bag 'topic == \"/scan\"'", ["/repo/gen/out.bag"]],
    ["rosbag fix gen/in.bag gen/out.bag", ["/repo/gen/out.bag"]],
    ["rosbag compress gen/in.bag", ["/repo/gen/in.bag"]],
    ["rosbag decompress gen/in.bag", ["/repo/gen/in.bag"]],
    ["rosbag reindex gen/in.bag", ["/repo/gen/in.bag"]],
    ["rosbag info gen/in.bag", []],
    ["rosbag play gen/in.bag", []],
    ["mcap convert gen/in.bag gen/out.mcap", ["/repo/gen/out.mcap"]],
    ["mcap convert gen/in.db3 gen/out.mcap --compression lz4", ["/repo/gen/out.mcap"]],
    ["mcap merge gen/a.mcap gen/b.mcap -o gen/merged.mcap", ["/repo/gen/merged.mcap"]],
    ["mcap filter gen/in.mcap -o gen/out.mcap --include-topic /scan", ["/repo/gen/out.mcap"]],
    ["mcap compress gen/in.mcap gen/out.mcap", ["/repo/gen/out.mcap"]],
    ["mcap sort gen/in.mcap gen/out.mcap", ["/repo/gen/out.mcap"]],
    ["mcap recover gen/in.mcap gen/out.mcap", ["/repo/gen/out.mcap"]],
    ["mcap get attachment --name calib.bin --output gen/calib.bin gen/in.mcap", ["/repo/gen/calib.bin"]],
    ["mcap info gen/in.mcap", []],
    ["mcap cat gen/in.mcap", []],
    ["pymcap-cli merge gen/a.mcap gen/b.mcap -o gen/merged.mcap", ["/repo/gen/merged.mcap"]],
    ["xacro -o gen/robot.urdf gen/robot.xacro", ["/repo/gen/robot.urdf"]],
    ["xacro gen/robot.xacro prefix:=arm_", []],
    ["xacro gen/robot.xacro -o gen/robot.urdf", ["/repo/gen/robot.urdf"]],
    ["xacro -o build/default.urdf -o build/final.urdf robot.xacro", ["/repo/build/final.urdf"]],
    ["xacro --output=gen/default.urdf -ogen/final.urdf gen/robot.xacro", ["/repo/gen/final.urdf"]],
    ["xacro -o gen/default.urdf --output gen/final.urdf gen/robot.xacro", ["/repo/gen/final.urdf"]],
    ["xacro -o gen/a.urdf -o gen/b.urdf -o gen/c.urdf gen/robot.xacro", ["/repo/gen/c.urdf"]],
    ["xacro -o gen/robot.urdf -o - gen/robot.xacro", []],
    ["urdf_to_graphiz gen/robot.urdf", ["/repo/robot.gv", "/repo/robot.pdf"]],
    ["check_urdf gen/robot.urdf", []],
    ["urdf2webots --input=gen/robot.urdf --output=gen/robot.proto", ["/repo/gen/robot.proto"]],
    ["compile gen/model.xml gen/model.mjb", ["/repo/gen/model.mjb"]],
    ["compile gen/notes.txt gen/out.txt", []],
    ["compile gen/model.xml", []],
    ["simulate gen/model.xml", []],
    ["evo_ape tum gen/ref.txt gen/est.txt --save_results gen/results.zip", ["/repo/gen/results.zip"]],
    ["evo_rpe tum gen/ref.txt gen/est.txt --save_results gen/results.zip --save_plot gen/plot.pdf", ["/repo/gen/results.zip", "/repo/gen/plot.pdf"]],
    ["evo_traj tum gen/est.txt --save_as_tum gen/out.txt", ["/repo/gen/out.txt"]],
    ["evo_ape tum gen/ref.txt gen/est.txt -va", []],
    ["kalibr_calibrate_cameras --bag gen/data.bag --target gen/checkerboard.yaml --models pinhole-radtan", ["/repo"]],
    ["kalibr_calibrate_imu --bag gen/data.bag --cam gen/camchain.yaml --imu gen/imu.yaml", ["/repo"]],
    ["kalibr_bagcreater --folder gen/images --output-bag gen/out.bag", ["/repo/gen/out.bag"]],
    ["kalibr_create_target_pdf --type checkerboard --nx 6 --ny 7 --csx 0.03 --csy 0.03", ["/repo"]],
    ["rs-record -f gen/capture.bag", ["/repo/gen/capture.bag"]],
    ["rs-convert -i gen/capture.bag -p gen/frames", ["/repo/gen/frames"]],
    ["realsense-viewer", []],
    ["rs-enumerate-devices", []],
    ["pcl_convert_pcd_ascii_binary gen/in.pcd gen/out.pcd", ["/repo/gen/out.pcd"]],
    ["pcl_pcd2ply gen/in.pcd gen/out.ply", ["/repo/gen/out.ply"]],
    ["pcl_voxel_grid --leaf 0.01 gen/in.pcd gen/out.pcd", ["/repo/gen/out.pcd"]],
    ["pcl_outlier_removal gen/in.pcd gen/out.pcd", ["/repo/gen/out.pcd"]],
    ["pcl_mesh2pcd gen/mesh.obj gen/cloud.pcd", ["/repo/gen/cloud.pcd"]],
    ["pcl_concatenate_points_pcd gen/a.pcd gen/b.pcd", ["/repo"]],
    ["pcl_viewer gen/cloud.pcd", []],
    ["conda run -n ros ros2 bag record -o gen/bag -a", ["/repo/gen/bag"]],
    ["timeout 3600 gz sim --record-path gen/log gen/world.sdf", ["/repo/gen/log"]],
    ["python3 xacro.py -o gen/robot.urdf gen/robot.xacro", ["/repo/gen/robot.urdf"]],
    ["pnpm run simulate", []],
    ["gz sim --help", []],
    ["ros2 bag record --help", []],
    ["mcap convert --dry-run gen/in.bag gen/out.mcap", []],
    ["ros2 bag record -o $BAG -a", []],
    ["mcap convert gen/in.bag https://example.com/out.mcap", []],
    ["xacro -o - gen/robot.xacro", []],
    ["constructor --record-path gen/log", []],
    ["toString -o gen/bag", []],
    ["__proto__ gen/world.sdf", []],
    ["hasOwnProperty gen/in.bag gen/out.mcap", []],
    ["gz sim --constructor gen/log gen/world.sdf", []],
    ["xacro --toString gen/robot.urdf gen/robot.xacro", []],
    ["rviz2 -d gen/robot.rviz", []],
    ["rqt", []],
    ["foxglove-studio gen/recording.mcap", []],
    ["plotjuggler -l gen/layout.xml", []],
    ["rerun gen/recording.rrd", []],
    ["coppeliaSim gen/scene.ttt", []],
    ["isaac-sim gen/scene.usd", []],
    ["roslaunch gen/robot.launch", []],
    ["rosrun xacro xacro gen/robot.xacro", []],
    ["qgroundcontrol", []],
    ["px4 -s gen/rcS", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
