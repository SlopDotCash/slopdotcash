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

// Option spellings follow the tools' own documentation: Godot --export-release/--export-pack preset and path
// (https://docs.godotengine.org/en/stable/tutorials/export/exporting_projects.html), Unity -buildLinux64Player/
// -buildWindows64Player/-logFile (https://docs.unity3d.com/2021.1/Documentation/Manual/CommandLineArguments.html),
// Ren'Py launcher distribute --destination (https://www.renpy.org/doc/html/cli.html), Tweego -o/--output
// (https://deepwiki.com/tmedwards/tweego/5.1-cli-options-and-flags), Aseprite --sheet/--data/--save-as and
// --preview (https://aseprite.org/docs/cli/), TexturePacker --sheet/--data
// (https://www.codeandweb.com/texturepacker/documentation/commandline/parameters), Tiled --export-map and
// tmxrasterizer input/output (https://man.archlinux.org/man/tiled.1.en.txt) and chdman createcd/extractcd -i/-o/-ob
// (https://man.archlinux.org/man/chdman.1.en.txt).
describe("shellWrites game tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a game tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["godot --headless --export-release Linux gen/game.x86_64", ["/repo/gen/game.x86_64"]],
    ["godot --headless --path proj --export-debug Windows gen/game.exe", ["/repo/proj/gen/game.exe"]],
    ["godot --export-pack Linux gen/game.pck", ["/repo/gen/game.pck"]],
    ["godot --export-patch Linux gen/patch.pck", ["/repo/gen/patch.pck"]],
    ["godot --write-movie gen/movie.avi --path proj", ["/repo/gen/movie.avi"]],
    ["godot --dump-extension-api", ["/repo/extension_api.json"]],
    ["godot --dump-extension-api gen/api.json", ["/repo/gen/api.json"]],
    ["godot --headless --import --path proj", ["/repo/proj/.godot"]],
    ["godot --path proj --check-only", []],
    ["godot proj/project.godot", []],
    ["Unity -batchmode -quit -projectPath proj -buildLinux64Player gen/game -logFile gen/unity.log", ["/repo/gen/game", "/repo/gen/unity.log"]],
    ["Unity -batchmode -buildWindows64Player gen/game.exe -logFile -", ["/repo/gen/game.exe"]],
    ["unity -batchmode -createProject gen/proj", ["/repo/gen/proj"]],
    ["Unity -batchmode -exportPackage Assets/Foo gen/foo.unitypackage -quit", ["/repo/gen/foo.unitypackage"]],
    ["Unity -batchmode -executeMethod Build.Run -projectPath proj", []],
    ["Unity -batchmode -runTests -testResults gen/results.xml -testPlatform EditMode", ["/repo/gen/results.xml"]],
    ["UnrealEditor proj/game.uproject -run=cook -abslog=gen/ue.log", ["/repo/gen/ue.log"]],
    ["RunUAT BuildCookRun -project=proj/game.uproject -platform=Linux -cook -stage -archive -archivedirectory=gen/out", ["/repo/gen/out"]],
    ["UnrealPak gen/out.pak -Create=gen/list.txt", ["/repo/gen/out.pak"]],
    ["UnrealPak gen/in.pak -Extract=gen/extracted", ["/repo/gen/extracted"]],
    ["UnrealPak gen/in.pak -List", []],
    ["BuildPatchTool -mode=GenerateBuild -BuildRoot=build -CloudDir=gen/cloud -AppID=123", ["/repo/gen/cloud"]],
    ["java -jar bob.jar --platform=x86_64-linux --archive --bundle-output=gen/bundle bundle", ["/repo/gen/bundle"]],
    ["mgcb /platform:DesktopGL /outputDir:gen/content /intermediateDir:gen/obj Content.mgcb", ["/repo/gen/content", "/repo/gen/obj"]],
    ["cocos new MyGame -p com.example.game -l cpp -d gen", ["/repo/gen/MyGame"]],
    ["cocos compile -p linux -m release", []],
    ["renpy.sh launcher distribute proj --destination gen/dists", ["/repo/gen/dists"]],
    ["renpy launcher web_build proj --destination=gen/web", ["/repo/gen/web"]],
    ["renpy launcher translate proj french", ["/repo/proj/game/tl/french"]],
    ["renpy proj run", []],
    ["renpy launcher lint proj", []],
    ["tweego -o gen/story.html src", ["/repo/gen/story.html"]],
    ["tweego --output=gen/story.html -f sugarcube-2 src", ["/repo/gen/story.html"]],
    ["tweego src", []],
    ["inklecate -o gen/story.json story.ink", ["/repo/gen/story.json"]],
    ["ysc compile story.yarn -o gen/yarn", ["/repo/gen/yarn"]],
    ["dialogc story.dg -o gen/story.zblorb", ["/repo/gen/story.zblorb"]],
    ["t3make -f Makefile.t3m -o gen/game.t3", ["/repo/gen/game.t3"]],
    ["aseprite -b sprite.aseprite --sheet gen/sheet.png --data gen/sheet.json --format json-array", ["/repo/gen/sheet.png", "/repo/gen/sheet.json"]],
    ["aseprite -b sprite.aseprite --save-as gen/frame.png", ["/repo/gen/frame.png"]],
    ["aseprite -b -p sprite.aseprite --sheet gen/sheet.png", []],
    ["aseprite -b --list-tags sprite.aseprite", []],
    ["TexturePacker --format phaser --data gen/atlas.json --sheet gen/atlas.png sprites", ["/repo/gen/atlas.png", "/repo/gen/atlas.json"]],
    ["texturepacker game.tps --save gen/game.tps", ["/repo/gen/game.tps"]],
    ["PhysicsEditor --format unity --data gen/shapes.plist sprites", ["/repo/gen/shapes.plist"]],
    ["Spine -i hero.spine -o gen/spine -e export.json", ["/repo/gen/spine"]],
    ["tiled --export-map json level.tmx gen/level.json", ["/repo/gen/level.json"]],
    ["tiled --export-map level.tmx gen/level.json", ["/repo/gen/level.json"]],
    ["tiled --export-tileset tsx tiles.tsx gen/tiles.json", ["/repo/gen/tiles.json"]],
    ["tiled --export-formats", []],
    ["tmxrasterizer --hide-layer collision level.tmx gen/level.png", ["/repo/gen/level.png"]],
    ["msdf-atlas-gen -font font.ttf -imageout gen/atlas.png -json gen/atlas.json", ["/repo/gen/atlas.png", "/repo/gen/atlas.json"]],
    ["msdfgen -font font.ttf -o gen/glyph.png -dimensions 64 64", ["/repo/gen/glyph.png"]],
    ["fontbm --font-file font.ttf --output gen/font", ["/repo/gen/font"]],
    ["sbsrender render --input material.sbsar --output-path gen/textures --output-name material", ["/repo/gen/textures"]],
    ["sbsmutator --input material.sbs --output gen/material.sbs", ["/repo/gen/material.sbs"]],
    ["simplygon --input mesh.fbx --output gen/mesh.fbx", ["/repo/gen/mesh.fbx"]],
    ["WwiseConsole generate-soundbank proj.wproj --platform Windows --output-dir gen/banks", ["/repo/gen/banks"]],
    ["chdman createcd -i game.cue -o gen/game.chd", ["/repo/gen/game.chd"]],
    ["chdman extractcd -i game.chd -o gen/game.cue -ob gen/game.bin", ["/repo/gen/game.cue", "/repo/gen/game.bin"]],
    ["chdman verify -i game.chd", []],
    ["chdman info -i game.chd", []],
    ["chdman addmeta -i gen/game.chd -t comment -vt hello", ["/repo/gen/game.chd"]],
    ["dolphin-tool convert -i game.iso -o gen/game.rvz -f rvz", ["/repo/gen/game.rvz"]],
    ["dolphin-tool verify -i game.iso", []],
    ["wit copy game.iso gen/game.wbfs", ["/repo/gen/game.wbfs"]],
    ["wit extract game.wbfs --dest gen/extracted", ["/repo/gen/extracted"]],
    ["wit list game.wbfs", []],
    ["maxcso game.iso -o gen/game.cso", ["/repo/gen/game.cso"]],
    ["maxcso gen/game.iso", ["/repo/gen/game.cso"]],
    ["ciso 9 game.iso gen/game.cso", ["/repo/gen/game.cso"]],
    ["makerom -f cia -o gen/game.cia -elf game.elf -rsf game.rsf", ["/repo/gen/game.cia"]],
    ["ctrtool --contents=gen/contents game.cia", ["/repo/gen/contents"]],
    ["hactool -x --outdir=gen/extracted game.nsp", ["/repo/gen/extracted"]],
    ["nstool -x --outdir gen/extracted game.nsp", ["/repo/gen/extracted"]],
    ["mkpsxiso -o gen/game.bin -c gen/game.cue game.xml", ["/repo/gen/game.bin", "/repo/gen/game.cue"]],
    ["dumpsxiso -x gen/extracted game.bin", ["/repo/gen/extracted"]],
    ["extract-xiso -x game.iso -d gen/extracted", ["/repo/gen/extracted"]],
    ["elf2nro game.elf gen/game.nro", ["/repo/gen/game.nro"]],
    ["nacptool --create Game Author 1.0.0 gen/control.nacp", ["/repo/gen/control.nacp"]],
    ["bannertool makebanner -i banner.png -a audio.wav -o gen/banner.bnr", ["/repo/gen/banner.bnr"]],
    ["ndstool -c gen/game.nds -9 arm9.bin -7 arm7.bin -d data", ["/repo/gen/game.nds"]],
    ["ndstool -x game.nds -9 gen/arm9.bin -d gen/data", ["/repo/gen/arm9.bin", "/repo/gen/data"]],
    ["igir copy --dat game.dat --input roms --output gen/roms", ["/repo/gen/roms"]],
    ["igir test --dat game.dat --input roms", []],
    ["datutil -o gen/game.dat game.dat", ["/repo/gen/game.dat"]],
    ["flips --apply patch.bps rom.sfc gen/patched.sfc", ["/repo/gen/patched.sfc"]],
    ["flips --create rom.sfc hacked.sfc gen/patch.bps", ["/repo/gen/patch.bps"]],
    ["beat -apply patch.bps rom.sfc gen/patched.sfc", ["/repo/gen/patched.sfc"]],
    ["asar patch.asm gen/rom.sfc", ["/repo/gen/rom.sfc"]],
    ["asar --symbols-path=gen/symbols.sym patch.asm gen/rom.sfc", ["/repo/gen/rom.sfc", "/repo/gen/symbols.sym"]],
    ["armips patch.asm -sym gen/symbols.sym", ["/repo/gen/symbols.sym"]],
    ["bass -o gen/rom.sfc patch.asm", ["/repo/gen/rom.sfc"]],
    ["rgbfix -v -p 0xFF gen/game.gb", ["/repo/gen/game.gb"]],
    ["rgbgfx -o gen/tiles.2bpp -t gen/tiles.tilemap tiles.png", ["/repo/gen/tiles.2bpp", "/repo/gen/tiles.tilemap"]],
    ["grit sprite.png -o gen/sprite", ["/repo/gen/sprite"]],
    ["mmutil song.it -o gen/soundbank.bin -h gen/soundbank.h", ["/repo/gen/soundbank.bin", "/repo/gen/soundbank.h"]],
    ["q3map2 -meta gen/level.map", ["/repo/gen/level.bsp"]],
    ["q3map2 -vis gen/level.bsp", ["/repo/gen/level.bsp"]],
    ["q3map2 -convert -format ase gen/level.bsp", ["/repo/gen/level.ase"]],
    ["vbsp -game game gen/level.vmf", ["/repo/gen/level.bsp"]],
    ["vvis -game game gen/level.bsp", ["/repo/gen/level.bsp"]],
    ["vrad -game game gen/level.bsp", ["/repo/gen/level.bsp"]],
    ["vtex -outdir gen/materials texture.tga", ["/repo/gen/materials"]],
    ["vpk gen/addon", ["/repo/gen/addon.vpk"]],
    ["vpk gen/addon.vpk", ["/repo/gen/addon"]],
    ["Archive2 assets -create=gen/assets.ba2", ["/repo/gen/assets.ba2"]],
    ["Archive2 assets.ba2 -extract=gen/assets", ["/repo/gen/assets"]],
    ["nifconvert mesh.nif gen/mesh.nif", ["/repo/gen/mesh.nif"]],
    ["wcc_lite cook -platform=pc -mod=mod -basedir=mod -outdir=gen/cooked", ["/repo/gen/cooked"]],
    ["WolvenKit.CLI archive uncook -p archive.archive -o gen/uncooked", ["/repo/gen/uncooked"]],
    ["chunker -i world -o gen/world -f JAVA_1_20", ["/repo/gen/world"]],
    ["deutex -wadir data -create gen/game.wad", ["/repo/gen/game.wad"]],
    ["retroarch -L core.so game.rom --record gen/movie.mkv --log-file gen/retroarch.log", ["/repo/gen/movie.mkv", "/repo/gen/retroarch.log"]],
    ["retroarch -L core.so game.rom", []],
    ["mame pacman -record gen/pacman.inp -aviwrite gen/pacman.avi", ["/repo/gen/pacman.inp", "/repo/gen/pacman.avi"]],
    ["mame pacman -playback gen/pacman.inp", []],
    ["mednafen -save.path gen/saves game.rom", ["/repo/gen/saves"]],
    ["scummvm --savepath=gen/saves --record-mode=record --record-file=gen/session.bin monkey", ["/repo/gen/saves", "/repo/gen/session.bin"]],
    ["wesnoth --screenshot gen/shot.png scenario.cfg", ["/repo/gen/shot.png"]],
    ["gzdoom -iwad doom2.wad -record gen/demo.lmp -savedir gen/saves", ["/repo/gen/demo.lmp", "/repo/gen/saves"]],
    ["chocolate-doom -iwad doom.wad -playdemo gen/demo.lmp", []],
    ["quakespasm -basedir quake -record gen/demo.dem", ["/repo/gen/demo.dem"]],
    ["factorio --create gen/save.zip --map-gen-settings settings.json", ["/repo/gen/save.zip"]],
    ["factorio --generate-map-preview gen/preview.png", ["/repo/gen/preview.png"]],
    ["factorio --start-server save.zip --server-settings settings.json", []],
    ["TerrariaServer -world gen/world.wld -autocreate 3 -logfile gen/server.log", ["/repo/gen/world.wld", "/repo/gen/server.log"]],
    ["valheim_server -name Server -world World -savedir gen/saves -logFile gen/server.log", ["/repo/gen/saves", "/repo/gen/server.log"]],
    ["RustDedicated -batchmode -logfile gen/server.log", ["/repo/gen/server.log"]],
    ["minetest --server --world gen/world --logfile gen/server.log", ["/repo/gen/world", "/repo/gen/server.log"]],
    ["cataclysm --savedir gen/saves", ["/repo/gen/saves"]],
    ["freeciv-server -s gen/saves -l gen/server.log", ["/repo/gen/saves", "/repo/gen/server.log"]],
    ["cutechess-cli -engine cmd=stockfish -engine cmd=lc0 -each tc=60 -rounds 10 -pgnout gen/games.pgn", ["/repo/gen/games.pgn"]],
    ["fastchess -engine cmd=stockfish -engine cmd=lc0 -pgnout gen/games.pgn -log gen/fastchess.log", ["/repo/gen/games.pgn", "/repo/gen/fastchess.log"]],
    ["pgn-extract -o gen/games.pgn games.pgn", ["/repo/gen/games.pgn"]],
    ["gnugo -l game.sgf -o gen/out.sgf", ["/repo/gen/out.sgf"]],
    ["stockfish", []],
    ["steamcmd +login anonymous +app_update 123 +quit", []],
    ["butler push build user/game:linux", []],
    ["dolphin game.iso", []],
    ["blockbench model.bbmodel", []],
    ["xedit -sse", []],
    ["fmodstudio -build project.fspro", []],
    ["love game.love", []],
    ["xvfb-run -a -e gen/xvfb.log godot --export-release Linux gen/game", ["/repo/gen/xvfb.log", "/repo/gen/game"]],
    ["timeout 600 chdman createcd -i game.cue -o gen/game.chd", ["/repo/gen/game.chd"]],
    ["conda run -n games tweego -o gen/story.html src", ["/repo/gen/story.html"]],
    ["python3 inklecate.py -o gen/story.json story.ink", ["/repo/gen/story.json"]],
    ["pnpm run game", []],
    ["godot --export-release Linux $DEST", []],
    ["tweego -o https://example.com/story.html src", []],
    ["chdman createcd -i game.cue -o -", []],
    ["godot --help", []],
    ["aseprite --version", []],
    ["tweego --dry-run -o gen/story.html src", []],
    ["constructor -o gen/out", []],
    ["toString --output gen/out", []],
    ["__proto__ --output gen/out", []],
    ["hasOwnProperty --output gen/out", []],
    ["tweego --constructor gen/out src", []],
    ["aseprite -b sprite.aseprite --toString gen/out.png", []],
    ["godot --__proto__ gen/out", []],
    ["ls gen", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
