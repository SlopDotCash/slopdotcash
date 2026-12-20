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

// Option spellings follow the tools' own documentation: openscad -o for the export it writes
// and -O for a setting (https://manpages.debian.org/trixie/openscad/openscad.1.en.html),
// prusa-slicer --export-gcode with --output based on the input file when not specified
// (https://manpages.ubuntu.com/manpages/noble/man1/prusa-slicer.1.html), orca-slicer --slice
// with --outputdir and --export-3mf (https://orca-slicer.com/wiki/command-line/), CuraEngine
// slice -o for the G-code and -l for the model
// (https://manpages.debian.org/testing/cura-engine/CuraEngine.1.en.html), gmsh -1/-2/-3 with
// -o and -format (https://manpages.debian.org/bookworm/gmsh/gmsh.1.en.html), tetgen writing
// its .1.node/.1.ele/.1.face beside the input
// (https://wias-berlin.de/software/tetgen/1.5/doc/manual/manual004.html), meshlabserver -i/-o
// with -w for the output project (https://manpages.ubuntu.com/manpages/jammy/man1/meshlabserver.1.html),
// admesh --write-binary-stl=name (https://manpages.ubuntu.com/manpages/jammy/man1/admesh.1.html),
// assimp export input output with info only printing
// (https://docs.rs/crate/assimp-sys/0.3.1/source/assimp/doc/dox_cmd.h), meshio convert input
// output with info only printing (https://pypi.org/project/meshio/5.3.2/), draco_encoder -i/-o
// (https://manpages.opensuse.org/Tumbleweed/draco/draco_encoder-1.5.9.1.en.html), gltfpack
// -i/-o (https://meshoptimizer.org/gltf/), usdcat -o instead of stdout and usdzip creating
// the package its first operand names (https://openusd.org/23.02/toolset.html), blender -b
// with -o/--render-output and -a/-f to render
// (https://docs.blender.org/UATEST/manual/en/dev/advanced/command_line/arguments.html), and
// povray +I/+O (https://manpages.ubuntu.com/manpages/jammy/man1/povray.1.html).
describe("shellWrites CAD, mesh and 3D-printing tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a CAD, mesh or 3D-printing tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["openscad -o gen/part.stl gen/part.scad", ["/repo/gen/part.stl"]],
    ["openscad -o gen/part.stl -o gen/part.png --export-format png gen/part.scad", ["/repo/gen/part.stl", "/repo/gen/part.png"]],
    ["openscad -O export-pdf/paper-size=a3 -o gen/part.pdf gen/part.scad", ["/repo/gen/part.pdf"]],
    ["openscad gen/part.scad", []],
    ["openscad -o null gen/part.scad", []],
    ["openscad -o - gen/part.scad", []],
    ["openscad -D width=10 -ogen/part.3mf gen/part.scad", ["/repo/gen/part.3mf"]],
    ["prusa-slicer --export-gcode --output gen/part.gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["prusa-slicer --export-gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["prusa-slicer -g -o gen/part.gcode --load gen/profile.ini gen/part.stl", ["/repo/gen/part.gcode"]],
    ["prusa-slicer --export-stl gen/part.3mf", ["/repo/gen/part.stl"]],
    ["prusa-slicer gen/part.stl", []],
    ["prusa-slicer --info gen/part.stl", []],
    ["prusa-slicer --save gen/profile.ini gen/part.stl", ["/repo/gen/profile.ini"]],
    ["slic3r --export-gcode --output=gen/part.gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["superslicer --export-3mf gen/part.stl", ["/repo/gen/part.3mf"]],
    ["orca-slicer gen/part.stl --slice 0 --outputdir gen/out --export-3mf part.gcode.3mf", ["/repo/gen/out/plate_1.gcode", "/repo/gen/out/part.gcode.3mf"]],
    ["orca-slicer gen/part.stl --slice 1 --outputdir gen/out", ["/repo/gen/out/plate_1.gcode"]],
    ["orca-slicer gen/part.stl --export-3mf --outputdir gen/out", ["/repo/gen/out/output.3mf"]],
    ["orca-slicer gen/part.stl --export-settings gen/settings.json", ["/repo/gen/settings.json"]],
    ["orca-slicer gen/part.stl --export-stls gen/stls", ["/repo/gen/stls"]],
    ["orca-slicer gen/part.stl", []],
    ["orca-slicer gen/part.stl --info", []],
    ["bambu-studio gen/part.3mf --load-settings gen/printer.json --slice 0 --export-3mf gen/part.gcode.3mf", ["/repo/plate_1.gcode", "/repo/gen/part.gcode.3mf"]],
    ["CuraEngine slice -j gen/printer.def.json -o gen/part.gcode -l gen/part.stl", ["/repo/gen/part.gcode"]],
    ["CuraEngine slice -s layer_height=0.2 -l gen/part.stl", []],
    ["CuraEngine connect localhost:49674", []],
    ["curaengine slice -ogen/part.gcode -lgen/part.stl", ["/repo/gen/part.gcode"]],
    ["gmsh gen/part.geo -3 -o gen/part.msh", ["/repo/gen/part.msh"]],
    ["gmsh gen/part.geo -2", ["/repo/gen/part.msh"]],
    ["gmsh gen/part.geo -3 -format stl", ["/repo/gen/part.stl"]],
    ["gmsh gen/part.geo", []],
    ["gmsh -format stl gen/part.geo -2 -o gen/part.stl", ["/repo/gen/part.stl"]],
    ["tetgen -p gen/part.poly", ["/repo/gen/part.1.node", "/repo/gen/part.1.ele", "/repo/gen/part.1.face", "/repo/gen/part.1.edge"]],
    ["tetgen gen/part.node", ["/repo/gen/part.1.node", "/repo/gen/part.1.ele", "/repo/gen/part.1.face"]],
    ["tetgen -pq1.2V gen/part.poly", ["/repo/gen/part.1.node", "/repo/gen/part.1.ele", "/repo/gen/part.1.face", "/repo/gen/part.1.edge"]],
    ["tetgen -pNE gen/part.poly", ["/repo/gen/part.1.face", "/repo/gen/part.1.edge"]],
    ["tetgen -h", []],
    ["triangle -p gen/part.poly", ["/repo/gen/part.1.node", "/repo/gen/part.1.ele", "/repo/gen/part.1.poly"]],
    ["meshlabserver -i gen/part.obj -o gen/part.ply -s gen/clean.mlx", ["/repo/gen/part.ply"]],
    ["meshlabserver -l gen/meshlab.log -p gen/proj.mlp -i gen/part.obj -w gen/out.mlp", ["/repo/gen/meshlab.log", "/repo/gen/out.mlp"]],
    ["meshlabserver -i gen/part.obj -o gen/part.ply -l 2 -m vc fq", ["/repo/gen/part.ply"]],
    ["meshlabserver -d gen/filters.txt", ["/repo/gen/filters.txt"]],
    ["meshlabserver -i gen/part.obj -o gen/a.ply -o gen/b.ply", ["/repo/gen/a.ply", "/repo/gen/b.ply"]],
    ["meshlab gen/part.obj", []],
    ["admesh --write-binary-stl=gen/part-fixed.stl gen/part.stl", ["/repo/gen/part-fixed.stl"]],
    ["admesh -b gen/part-fixed.stl --fill-holes gen/part.stl", ["/repo/gen/part-fixed.stl"]],
    ["admesh gen/part.stl", []],
    ["admesh --merge=gen/other.stl --write-ascii-stl=gen/merged.stl gen/part.stl", ["/repo/gen/merged.stl"]],
    ["assimp export gen/part.stl gen/part.obj", ["/repo/gen/part.obj"]],
    ["assimp info gen/part.stl", []],
    ["assimp listexport", []],
    ["assimp dump gen/part.stl gen/part.txt", ["/repo/gen/part.txt"]],
    ["assimp extract gen/part.mdl gen/texture.bmp", ["/repo/gen/texture.bmp"]],
    ["assimp exportinfo stl", []],
    ["meshio convert gen/part.msh gen/part.vtk", ["/repo/gen/part.vtk"]],
    ["meshio convert -i gmsh -o vtk gen/part.dat gen/part.vtk", ["/repo/gen/part.vtk"]],
    ["meshio info gen/part.msh", []],
    ["meshio compress gen/part.vtu", ["/repo/gen/part.vtu"]],
    ["meshio ascii gen/part.msh", ["/repo/gen/part.msh"]],
    ["meshio-convert gen/part.msh gen/part.vtk", ["/repo/gen/part.vtk"]],
    ["meshio-info gen/part.msh", []],
    ["draco_encoder -i gen/part.ply -o gen/part.drc -qp 14", ["/repo/gen/part.drc"]],
    ["draco_decoder -i gen/part.drc -o gen/part.obj", ["/repo/gen/part.obj"]],
    ["draco_transcoder -i gen/part.glb -o gen/part-draco.glb", ["/repo/gen/part-draco.glb"]],
    ["gltfpack -i gen/scene.gltf -o gen/scene.glb -cc", ["/repo/gen/scene.glb"]],
    ["obj2gltf -i gen/part.obj -o gen/part.gltf", ["/repo/gen/part.gltf"]],
    ["gltf-transform optimize gen/scene.glb gen/scene-opt.glb", ["/repo/gen/scene-opt.glb"]],
    ["gltf-transform inspect gen/scene.glb", []],
    ["gltf-transform validate gen/scene.glb", []],
    ["usdcat gen/scene.usdc -o gen/scene.usda", ["/repo/gen/scene.usda"]],
    ["usdcat gen/scene.usdc", []],
    ["usdcat --flatten gen/scene.usd --out gen/flat.usda", ["/repo/gen/flat.usda"]],
    ["usdzip gen/scene.usdz gen/scene.usd gen/texture.png", ["/repo/gen/scene.usdz"]],
    ["usdzip gen/scene.usdz", []],
    ["usdzip -l gen/list.txt gen/scene.usdz", ["/repo/gen/list.txt"]],
    ["usdzip -l - gen/scene.usdz", []],
    ["usdrecord gen/scene.usd gen/frame.png", ["/repo/gen/frame.png"]],
    ["usdstitchclips --out gen/clips.usd gen/clip.001.usd gen/clip.002.usd", ["/repo/gen/clips.usd"]],
    ["usdview gen/scene.usd", []],
    ["usdtree gen/scene.usd", []],
    ["blender -b gen/scene.blend -o gen/frame_ -F PNG -f 1", ["/repo/gen/frame_"]],
    ["blender -b gen/scene.blend -o //render/frame_ -a", ["/repo/gen/render/frame_"]],
    ["blender --background gen/scene.blend --render-output gen/frame_ --render-anim", ["/repo/gen/frame_"]],
    ["blender gen/scene.blend", []],
    ["blender -b gen/scene.blend -P gen/export.py", []],
    ["blender -b gen/scene.blend -o gen/frame_ -F PNG", []],
    ["blender -a gen/frame_0001.png", []],
    ["povray +Igen/scene.pov +Ogen/scene.png +W800 +H600", ["/repo/gen/scene.png"]],
    ["povray gen/scene.pov", ["/repo/scene.png"]],
    ["povray +Igen/scene.pov +FJ", ["/repo/scene.jpg"]],
    ["povray -H", []],
    ["povray Input_File_Name=gen/scene.pov Output_File_Name=gen/scene.png", ["/repo/gen/scene.png"]],
    ["mitsuba -o gen/scene.exr gen/scene.xml", ["/repo/gen/scene.exr"]],
    ["freecad gen/part.FCStd", []],
    ["freecadcmd gen/export.py", []],
    ["prusa-gcodeviewer gen/part.gcode", []],
    ["tetview gen/part.1.ele", []],
    ["conda run -n cad meshio convert gen/part.msh gen/part.vtk", ["/repo/gen/part.vtk"]],
    ["timeout 3600 prusa-slicer --export-gcode gen/part.stl", ["/repo/gen/part.gcode"]],
    ["xvfb-run -a -e gen/xvfb.err openscad -o gen/part.stl gen/part.scad", ["/repo/gen/xvfb.err", "/repo/gen/part.stl"]],
    ["python3 meshio.py convert gen/part.msh gen/part.vtk", ["/repo/gen/part.vtk"]],
    ["/usr/bin/openscad -o gen/part.stl gen/part.scad", ["/repo/gen/part.stl"]],
    ["openscad --help", []],
    ["prusa-slicer --export-gcode --dry-run gen/part.stl", []],
    ["openscad -o $OUT gen/part.scad", []],
    ["openscad -o https://example.com/part.stl gen/part.scad", []],
    ["constructor -o gen/part.stl gen/part.scad", []],
    ["openscad --constructor gen/part.scad", []],
    ["pnpm run slice", []],
    ["cd gen && openscad -o part.stl part.scad", ["/repo/gen/part.stl"]],
    ["blender4 -b gen/scene.blend -o gen/frame_ -f 2", ["/repo/gen/frame_"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
