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

// Option spellings follow the tools' own documentation: OpenSCAD -o/-d/-O
// (https://manpages.debian.org/testing/openscad/openscad.1.en.html), Blender -b/-o/-F/-f/-a
// (https://man.archlinux.org/man/blender.1.en.txt), PrusaSlicer
// --export-gcode/--output (https://manpages.ubuntu.com/manpages/focal/man1/prusa-slicer.1.html),
// CuraEngine slice -j/-l/-o (https://manpages.debian.org/testing/cura-engine/CuraEngine.1.en.html),
// meshlabserver -i/-o/-w/-d (https://manpages.ubuntu.com/manpages/jammy/man1/meshlabserver.1.html),
// Gmsh -1/-2/-3/-o/-format (https://manpages.debian.org/bookworm/gmsh/gmsh.1.en.html), COLMAP
// --database_path/--output_path/--workspace_path (https://colmap.github.io/cli.html), POV-Ray +I/+O
// (https://manpages.ubuntu.com/manpages/jammy/man1/povray.1.html) and gltfpack -i/-o/-r
// (https://manpages.ubuntu.com/manpages/noble/man1/gltfpack.1.html).
describe("shellWrites CAD, mesh, rendering and 3D-printing tools", () => {
  it("counts the file a CAD, mesh, rendering or 3D-printing tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["openscad -o gen/part.stl gen/part.scad", ["/repo/gen/part.stl"]],
    ["openscad --export-format binstl -D size=10 -o gen/part.stl -o gen/part.png gen/part.scad", ["/repo/gen/part.stl", "/repo/gen/part.png"]],
    ["openscad -o gen/part.stl -d gen/part.deps gen/part.scad", ["/repo/gen/part.stl", "/repo/gen/part.deps"]],
    ["openscad -O export-pdf/paper-size=a3 -o gen/part.pdf gen/part.scad", ["/repo/gen/part.pdf"]],
    ["openscad -o null gen/part.scad", []],
    ["openscad -o - gen/part.scad", []],
    ["openscad gen/part.scad", []],
    ["gmsh -3 -format msh2 -o gen/part.msh gen/part.geo", ["/repo/gen/part.msh"]],
    ["gmsh gen/part.geo -2", ["/repo/gen/part.msh"]],
    ["gmsh -0 -o gen/model.brep gen/part.geo", ["/repo/gen/model.brep"]],
    ["gmsh gen/part.geo", []],
    ["netgen -batchmode -geofile=gen/part.geo -meshfile=gen/part.vol", ["/repo/gen/part.vol"]],
    ["tetgen -pq1.414 gen/part.poly", ["/repo/gen/part.1.node", "/repo/gen/part.1.ele", "/repo/gen/part.1.face"]],
    ["triangle -pq30 gen/plate.poly", ["/repo/gen/plate.1.node", "/repo/gen/plate.1.ele", "/repo/gen/plate.1.poly"]],
    ["triangle -C gen/plate.1.node", []],
    ["solvespace-cli export-mesh -o gen/part.stl gen/part.slvs", ["/repo/gen/part.stl"]],
    ["solvespace-cli export-drawing --output=gen/part.pdf gen/part.slvs", ["/repo/gen/part.pdf"]],
    ["solvespace-cli diff gen/a.slvs gen/b.slvs", []],
    ["IfcConvert gen/building.ifc gen/building.glb", ["/repo/gen/building.glb"]],
    ["IfcConvert --log-file gen/ifc.log gen/building.ifc gen/building.obj", ["/repo/gen/building.obj", "/repo/gen/ifc.log"]],
    ["g-stl -o gen/part.stl gen/part.g part.r", ["/repo/gen/part.stl"]],
    ["g-step -o gen/part.step gen/part.g part.r", ["/repo/gen/part.step"]],
    ["stl-g gen/part.stl gen/part.g", ["/repo/gen/part.g"]],
    ["asc2g gen/part.asc gen/part.g", ["/repo/gen/part.g"]],
    ["freecadcmd gen/export.py", []],
    ["freecad gen/part.FCStd", []],
    ["meshlabserver -i gen/part.obj -o gen/part.ply -m vc fq wt -s gen/clean.mlx", ["/repo/gen/part.ply"]],
    ["meshlabserver -i gen/part.obj -o gen/part.stl -o gen/part.ply", ["/repo/gen/part.stl", "/repo/gen/part.ply"]],
    ["meshlabserver -p gen/proj.mlp -w gen/out.mlp -s gen/clean.mlx", ["/repo/gen/out.mlp"]],
    ["meshlabserver -d gen/filters.txt", ["/repo/gen/filters.txt"]],
    ["meshlab gen/part.obj", []],
    ["assimp export gen/part.fbx gen/part.glb -f glb2", ["/repo/gen/part.glb"]],
    ["assimp info gen/part.fbx", []],
    ["assimp extract gen/part.fbx -o gen/textures", ["/repo/gen/textures"]],
    ["admesh --write-binary-stl=gen/fixed.stl gen/part.stl", ["/repo/gen/fixed.stl"]],
    ["admesh -a gen/fixed.stl gen/part.stl", ["/repo/gen/fixed.stl"]],
    ["admesh gen/part.stl", []],
    ["ctmconv gen/part.obj gen/part.ctm", ["/repo/gen/part.ctm"]],
    ["meshio convert gen/part.msh gen/part.vtk", ["/repo/gen/part.vtk"]],
    ["meshio info gen/part.msh", []],
    ["meshio ascii gen/part.msh", ["/repo/gen/part.msh"]],
    ["CloudCompare -SILENT -O gen/cloud.ply -C_EXPORT_FMT PLY -SAVE_CLOUDS FILE gen/cloud-out.ply", ["/repo/gen/cloud-out.ply"]],
    ["CloudCompare -SILENT -O gen/mesh.obj -SAVE_MESHES FILE gen/mesh-out.obj", ["/repo/gen/mesh-out.obj"]],
    ["pcl_voxel_grid gen/cloud.pcd gen/cloud-down.pcd", ["/repo/gen/cloud-down.pcd"]],
    ["pcl_pcd2ply gen/cloud.pcd gen/cloud.ply", ["/repo/gen/cloud.ply"]],
    ["gltfpack -i gen/scene.gltf -o gen/scene.glb -cc -tc", ["/repo/gen/scene.glb"]],
    ["gltfpack -i gen/scene.glb -o gen/scene-opt.glb -r gen/report.json", ["/repo/gen/scene-opt.glb", "/repo/gen/report.json"]],
    ["gltf-transform optimize gen/scene.glb gen/scene-opt.glb --compress meshopt", ["/repo/gen/scene-opt.glb"]],
    ["gltf-transform inspect gen/scene.glb", []],
    ["gltf-transform validate gen/scene.glb", []],
    ["gltf-pipeline -i gen/scene.gltf -o gen/scene.glb -b", ["/repo/gen/scene.glb"]],
    ["obj2gltf -i gen/part.obj -o gen/part.gltf", ["/repo/gen/part.gltf"]],
    ["obj2gltf -i gen/part.obj", ["/repo/gen/part.gltf"]],
    ["draco_encoder -i gen/part.obj -o gen/part.drc", ["/repo/gen/part.drc"]],
    ["draco_decoder -i gen/part.drc -o gen/part.obj", ["/repo/gen/part.obj"]],
    ["FBX2glTF -i gen/part.fbx -o gen/part", ["/repo/gen/part"]],
    ["COLLADA2GLTF -f gen/part.dae -o gen/part.gltf", ["/repo/gen/part.gltf"]],
    ["usdcat --flatten -o gen/scene-flat.usda gen/scene.usd", ["/repo/gen/scene-flat.usda"]],
    ["usdcat gen/scene.usd", []],
    ["usdstitch gen/a.usd gen/b.usd gen/merged.usd", ["/repo/gen/merged.usd"]],
    ["usdchecker gen/scene.usd", []],
    ["prusa-slicer --export-gcode --output gen/part.gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["prusa-slicer --load gen/printer.ini --export-gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["prusa-slicer --export-stl -o gen/part-out.stl gen/part.3mf", ["/repo/gen/part-out.stl"]],
    ["prusa-slicer --export-3mf gen/part.stl", ["/repo/gen/part.3mf"]],
    ["prusa-slicer --info gen/part.stl", []],
    ["prusa-slicer gen/part.stl", []],
    ["superslicer --slice --output gen/part.gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["slic3r --export-gcode --layer-height 0.2 gen/part.stl", ["/repo/gen/part.gcode"]],
    ["orca-slicer gen/part.stl --slice 0 --outputdir gen/out --export-3mf part.gcode.3mf", ["/repo/gen/out/part.gcode.3mf", "/repo/gen/out/plate_1.gcode"]],
    ["orca-slicer --load-settings gen/process.json --load-filaments gen/filament.json --slice 1 --outputdir gen/out gen/part.3mf", ["/repo/gen/out/plate_1.gcode"]],
    ["orca-slicer --info gen/part.stl", []],
    ["bambu-studio --slice 0 --outputdir gen/out --export-3mf part.gcode.3mf gen/part.3mf", ["/repo/gen/out/part.gcode.3mf", "/repo/gen/out/plate_1.gcode"]],
    ["CuraEngine slice -j gen/printer.def.json -l gen/part.stl -o gen/part.gcode", ["/repo/gen/part.gcode"]],
    ["CuraEngine slice -v -j gen/printer.def.json -s infill_line_distance=0 -e0 -l gen/part.stl -o gen/part.gcode", ["/repo/gen/part.gcode"]],
    ["CuraEngine help", []],
    ["cura gen/part.stl", []],
    ["blender -b gen/scene.blend -o gen/render_#### -F PNG -f 1", ["/repo/gen/render_####"]],
    ["blender --background gen/scene.blend --render-output //renders/frame_#### --render-format OPEN_EXR -s 10 -e 20 -a", ["/repo/gen/renders/frame_####"]],
    ["blender -b gen/scene.blend -o //render_ -F PNG -x 1 -a", ["/repo/gen/render_"]],
    ["blender -b gen/scene.blend -F PNG -f 1", []],
    ["blender -b gen/scene.blend --python gen/export.py", []],
    ["blender gen/scene.blend", []],
    ["blender -a gen/movie.mp4", []],
    ["povray +Igen/scene.pov +Ogen/scene.png +W800 +H600 -D", ["/repo/gen/scene.png"]],
    ["povray gen/scene.pov", ["/repo/gen/scene.png"]],
    ["povray +Igen/scene.pov +O- +FN", []],
    ["povray -H", []],
    ["appleseed.cli -o gen/render.exr gen/scene.appleseed", ["/repo/gen/render.exr"]],
    ["mitsuba -o gen/render.exr -D spp=64 gen/scene.xml", ["/repo/gen/render.exr"]],
    ["pbrt --outfile gen/render.exr gen/scene.pbrt", ["/repo/gen/render.exr"]],
    ["pbrt gen/scene.pbrt", []],
    ["kick -i gen/scene.ass -o gen/render.exr -r 1920 1080", ["/repo/gen/render.exr"]],
    ["mantra -f gen/render.exr gen/scene.ifd", ["/repo/gen/render.exr"]],
    ["vray -sceneFile=gen/scene.vrscene -imgFile=gen/render.exr", ["/repo/gen/render.exr"]],
    ["redshiftCmdLine -file gen/scene.rs -output gen/render.exr", ["/repo/gen/render.exr"]],
    ["cycles --output gen/render.png --samples 128 gen/scene.xml", ["/repo/gen/render.png"]],
    ["sunflow -o gen/render.png gen/scene.sc", ["/repo/gen/render.png"]],
    ["yafaray-xml -f png -o gen/render.png gen/scene.xml", ["/repo/gen/render.png"]],
    ["indigo_console -o gen/render.png gen/scene.igs", ["/repo/gen/render.png"]],
    ["luxrender -o gen/render.png gen/scene.lxs", ["/repo/gen/render.png"]],
    ["godot --headless --path gen/game --export-release Linux gen/game.x86_64", ["/repo/gen/game.x86_64"]],
    ["godot --headless --export-pack gen/game.pck", ["/repo/gen/game.pck"]],
    ["godot --headless --check-only --script gen/main.gd", []],
    ["hython gen/export.py", []],
    ["nuke -x gen/comp.nk", []],
    ["colmap feature_extractor --database_path gen/database.db --image_path gen/images", ["/repo/gen/database.db"]],
    ["colmap exhaustive_matcher --database_path gen/database.db", ["/repo/gen/database.db"]],
    ["colmap mapper --database_path gen/database.db --image_path gen/images --output_path gen/sparse", ["/repo/gen/sparse"]],
    ["colmap automatic_reconstructor --workspace_path gen/workspace --image_path gen/images", ["/repo/gen/workspace"]],
    ["colmap image_undistorter --image_path gen/images --input_path gen/sparse/0 --output_path gen/dense", ["/repo/gen/dense"]],
    ["colmap model_converter --input_path gen/sparse/0 --output_path gen/model.txt --output_type TXT", ["/repo/gen/model.txt"]],
    ["colmap gui --import_path gen/sparse/0", []],
    ["colmap model_analyzer --path gen/sparse/0", []],
    ["glomap mapper --database_path gen/database.db --image_path gen/images --output_path gen/sparse", ["/repo/gen/sparse"]],
    ["InterfaceCOLMAP -i gen/dense -o gen/scene.mvs", ["/repo/gen/scene.mvs"]],
    ["DensifyPointCloud -i gen/scene.mvs -o gen/scene-dense.mvs", ["/repo/gen/scene-dense.mvs"]],
    ["ReconstructMesh -i gen/scene-dense.mvs -o gen/scene-mesh.mvs", ["/repo/gen/scene-mesh.mvs"]],
    ["TextureMesh -i gen/scene-mesh.mvs -o gen/scene-textured.mvs", ["/repo/gen/scene-textured.mvs"]],
    ["meshroom_batch --input gen/images --output gen/meshroom", ["/repo/gen/meshroom"]],
    ["openMVG_main_SfM --input_file gen/sfm.json --matchdir gen/matches --output_dir gen/reconstruction", ["/repo/gen/reconstruction"]],
    ["openMVG_main_ComputeFeatures --input_file gen/sfm.json --outdir gen/features", ["/repo/gen/features"]],
    ["openMVG_main_ConvertSfM_DataFormat --input_file gen/sfm.json --output_file gen/sfm.ply", ["/repo/gen/sfm.ply"]],
    ["aliceVision_cameraInit --input gen/views.json --output gen/cameraInit.json", ["/repo/gen/cameraInit.json"]],
    ["aliceVision_meshing --input gen/sfm.json --depthMapsFolder gen/depth --output gen/mesh.obj", ["/repo/gen/mesh.obj"]],
    ["aliceVision_texturing --input gen/sfm.json --inputMesh gen/mesh.obj --output gen/textures", ["/repo/gen/textures"]],
    ["conda run -n cad openscad -o gen/part.stl gen/part.scad", ["/repo/gen/part.stl"]],
    ["uvx --from meshio meshio convert gen/part.msh gen/part.vtk", ["/repo/gen/part.vtk"]],
    ["xvfb-run -a -e gen/xvfb.log blender -b gen/scene.blend -o gen/frame_#### -f 1", ["/repo/gen/xvfb.log", "/repo/gen/frame_####"]],
    ["timeout 600 prusa-slicer --export-gcode --output gen/part.gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["pnpm exec gltf-transform optimize gen/scene.glb gen/scene-opt.glb", ["/repo/gen/scene-opt.glb"]],
    ["pnpm run render", []],
    ["constructor -o gen/part.stl gen/part.scad", []],
    ["toString --export-gcode gen/part.stl", []],
    ["__proto__ -o gen/part.stl", []],
    ["hasOwnProperty -b gen/scene.blend -o gen/frame_#### -f 1", []],
    ["openscad --constructor gen/x -o gen/part.stl gen/part.scad", ["/repo/gen/part.stl"]],
    ["blender -b gen/scene.blend --constructor gen/x -o gen/frame_#### -f 1", ["/repo/gen/frame_####"]],
    ["prusa-slicer --toString gen/x --export-gcode --output gen/part.gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["openscad --help", []],
    ["blender --version", []],
    ["prusa-slicer --export-gcode --output $DEST gen/part.stl", []],
    ["openscad -o https://example.com/part.stl gen/part.scad", []],
    ["gltfpack -i gen/scene.glb -o -", []],
    ["openscad -o gen/part.stl gen/part.scad --dry-run", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
