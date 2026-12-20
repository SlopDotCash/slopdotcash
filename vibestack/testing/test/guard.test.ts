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

// Option spellings follow the tools' own documentation: grim taking the
// output file as its operand, -o naming the display to capture and -
// streaming to stdout (https://manpages.debian.org/unstable/grim/grim.1.en.html),
// scrot naming the output by -F or operand with -t also writing a
// thumbnail and -e running a command on the saved image
// (https://man.archlinux.org/man/scrot.1.en), wf-recorder writing
// recording.mp4 by default and -f naming the file while -o names the
// output to record (https://github.com/ammen99/wf-recorder), and satty
// reading -f as its input image while -o names the file it saves, -
// streaming instead (https://man.cgr.dev/help/usr/bin/satty).
describe("shellWrites screenshot tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a screenshot, recording or capture tool writes", () => {
    const cases: [string, string[]][] = [
    ["grim gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim -g 0,0,800x600 gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim -o DP-1 -t jpeg -q 80 gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["grim --geometry 0,0,800x600 --output DP-1 gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim -c -s 2 gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim -", []],
    ["grim", []],
    ["grim --help", []],
    ["grim --geometry --help gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim --constructor gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim $HOME/shot.png", []],
    ["grim https://example.com/shot.png", []],
    ["maim gen/shot.png", ["/repo/gen/shot.png"]],
    ["maim -s gen/shot.png", ["/repo/gen/shot.png"]],
    ["maim --select --hidecursor --format jpg gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["maim -i 12345 -d 2 gen/shot.png", ["/repo/gen/shot.png"]],
    ["maim --window 12345 --geometry 800x600+0+0 gen/shot.png", ["/repo/gen/shot.png"]],
    ["maim -g 800x600+0+0 -q 5 gen/shot.png", ["/repo/gen/shot.png"]],
    ["maim", []],
    ["maim -s", []],
    ["scrot gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -F gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot --file=gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -Fgen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -d 5 -q 80 gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -s gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -s=line,width=3 gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -e 'optipng $f' gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot --exec --help gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -t 20 gen/shot.png", ["/repo/gen/shot.png", "/repo/gen/shot-thumb.png"]],
    ["scrot --thumb 300x200 -F gen/shot.jpg", ["/repo/gen/shot.jpg", "/repo/gen/shot-thumb.jpg"]],
    ["scrot -w 12345 --format png gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot -", []],
    ["scrot -F -", []],
    ["scrot", []],
    ["screencapture gen/shot.png", ["/repo/gen/shot.png"]],
    ["screencapture -x -t jpg gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["screencapture -T 5 -R 0,0,800,600 gen/shot.png", ["/repo/gen/shot.png"]],
    ["screencapture gen/a.png gen/b.png", ["/repo/gen/a.png", "/repo/gen/b.png"]],
    ["screencapture -c", []],
    ["screencapture -c gen/shot.png", []],
    ["screencapture -i -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["import gen/shot.png", ["/repo/gen/shot.png"]],
    ["import -window root gen/shot.png", ["/repo/gen/shot.png"]],
    ["import -crop 800x600+0+0 -quality 80 gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["import -screen -silent gen/shot.png", ["/repo/gen/shot.png"]],
    ["xwd -root -out gen/shot.xwd", ["/repo/gen/shot.xwd"]],
    ["xwd -id 12345 -out=gen/shot.xwd", ["/repo/gen/shot.xwd"]],
    ["xwd -root", []],
    ["xwud -in gen/shot.xwd", []],
    ["slurp", []],
    ["slurp -d -f '%x %y %w %h'", []],
    ["gnome-screenshot -f gen/shot.png", ["/repo/gen/shot.png"]],
    ["gnome-screenshot --file=gen/shot.png -d 2 -w", ["/repo/gen/shot.png"]],
    ["gnome-screenshot -a -f gen/shot.png", ["/repo/gen/shot.png"]],
    ["gnome-screenshot -c", []],
    ["gnome-screenshot -c -f gen/shot.png", []],
    ["gnome-screenshot", []],
    ["mate-screenshot -f gen/shot.png", ["/repo/gen/shot.png"]],
    ["mate-screenshot --window --file gen/shot.png", ["/repo/gen/shot.png"]],
    ["xfce4-screenshooter -f -s gen/shot.png", ["/repo/gen/shot.png"]],
    ["xfce4-screenshooter --fullscreen --save=gen/shot.png -d 2", ["/repo/gen/shot.png"]],
    ["xfce4-screenshooter -r -o gimp -s gen/shot.png", ["/repo/gen/shot.png"]],
    ["xfce4-screenshooter -c", []],
    ["spectacle -b -f -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["spectacle --background --fullscreen --output=gen/shot.png", ["/repo/gen/shot.png"]],
    ["spectacle -r -d 2000 -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["spectacle -c -b -f", []],
    ["ksnip -f -s gen/shot.png", ["/repo/gen/shot.png"]],
    ["ksnip --area --saveto gen/shot.png -d 2", ["/repo/gen/shot.png"]],
    ["ksnip --fullscreen", []],
    ["shutter -f -o gen/shot.png -e exit", ["/repo/gen/shot.png"]],
    ["shutter --full --output=gen/shot.png --delay 2", ["/repo/gen/shot.png"]],
    ["shutter -s -o 'gen/%Y-%m-%d.png'", ["/repo/gen/%Y-%m-%d.png"]],
    ["deepin-screenshot --fullscreen -s gen/shot.png", ["/repo/gen/shot.png"]],
    ["deepin-screenshot --save-path gen/shot.png -d 2", ["/repo/gen/shot.png"]],
    ["gscreenshot -f gen/shot.png", ["/repo/gen/shot.png"]],
    ["gscreenshot --filename=gen/shot.png -d 2 -w", ["/repo/gen/shot.png"]],
    ["gscreenshot -c", []],
    ["screengrab -f -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["screengrab --region --output gen/shot.png", ["/repo/gen/shot.png"]],
    ["wayshot -f gen/shot.png", ["/repo/gen/shot.png"]],
    ["wayshot --file=gen/shot.jpg --encoding jpeg", ["/repo/gen/shot.jpg"]],
    ["wayshot --stdout", []],
    ["wayshot --clipboard", []],
    ["flameshot gui -p gen/shot.png", ["/repo/gen/shot.png"]],
    ["flameshot full --path gen/shot.png", ["/repo/gen/shot.png"]],
    ["flameshot screen -p gen/", ["/repo/gen"]],
    ["flameshot gui --accept-on-select -p gen/shot.png -d 1000", ["/repo/gen/shot.png"]],
    ["flameshot gui -c", []],
    ["flameshot full -r", []],
    ["flameshot launcher", []],
    ["flameshot config", []],
    ["flameshot gui", []],
    ["grimblast save area gen/shot.png", ["/repo/gen/shot.png"]],
    ["grimblast --freeze copysave window gen/shot.png", ["/repo/gen/shot.png"]],
    ["grimblast copy area", []],
    ["grimblast check", []],
    ["grimshot save output gen/shot.png", ["/repo/gen/shot.png"]],
    ["grimshot --notify save screen gen/shot.png", ["/repo/gen/shot.png"]],
    ["grimshot copy area", []],
    ["hyprshot -m window -o gen -f shot.png", ["/repo/gen/shot.png"]],
    ["hyprshot -m region -o gen", ["/repo/gen"]],
    ["hyprshot -m output -f shot.png", ["/repo/shot.png"]],
    ["hyprshot -m region --raw", []],
    ["hyprshot -m region --clipboard-only", []],
    ["hyprscreenshot --action save -o gen -f shot.png", ["/repo/gen/shot.png"]],
    ["hyprscreenshot --action copy,save --output-dir gen --filename shot.png", ["/repo/gen/shot.png"]],
    ["hyprscreenshot --action copy", []],
    ["hyprscreenshot --stdout", []],
    ["satty --filename - --output-filename gen/shot.png", ["/repo/gen/shot.png"]],
    ["satty -f gen/in.png -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["satty -f gen/in.png -o -", []],
    ["satty -f gen/in.png", []],
    ["swappy -f gen/in.png -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["swappy -f - -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["swappy -f gen/in.png", []],
    ["wf-recorder -f gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["wf-recorder --file=gen/rec.mp4 --audio", ["/repo/gen/rec.mp4"]],
    ["wf-recorder -o DP-1 -g 0,0,800x600 -f gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["wf-recorder -c libx264 -r 30 -f gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["wf-recorder", ["/repo/recording.mp4"]],
    ["wf-recorder -L", []],
    ["wf-recorder --muxer v4l2 -f /dev/video2", []],
    ["wl-screenrec -f gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["wl-screenrec --filename gen/rec.mp4 -o DP-1 --audio", ["/repo/gen/rec.mp4"]],
    ["wl-screenrec -o DP-1", []],
    ["gpu-screen-recorder -w screen -f 60 -o gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["gpu-screen-recorder -w DP-1 -c mp4 -q ultra -o gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["byzanz-record -d 10 -x 0 -y 0 -w 800 -h 600 gen/rec.gif", ["/repo/gen/rec.gif"]],
    ["byzanz-record --duration 10 --cursor gen/rec.gif", ["/repo/gen/rec.gif"]],
    ["recordmydesktop gen/rec.ogv", ["/repo/gen/rec.ogv"]],
    ["recordmydesktop --fps 30 --no-sound gen/rec.ogv", ["/repo/gen/rec.ogv"]],
    ["recordmydesktop", ["/repo/out.ogv"]],
    ["obs --startrecording", []],
    ["obs-studio --startrecording --profile Default", []],
    ["simplescreenrecorder --start-recording", []],
    ["vokoscreen", []],
    ["vokoscreenNG", []],
    ["kazam", []],
    ["peek", []],
    ["cheese", []],
    ["kooha", []],
    ["blue-recorder", []],
    ["green-recorder", []],
    ["hyprpicker -a", []],
    ["wl-mirror DP-1", []],
    ["asciinema rec gen/demo.cast", ["/repo/gen/demo.cast"]],
    ["asciinema rec -c 'grim gen/shot.png' -t Demo gen/demo.cast", ["/repo/gen/demo.cast"]],
    ["asciinema rec --overwrite --idle-time-limit 2 gen/demo.cast", ["/repo/gen/demo.cast"]],
    ["asciinema play gen/demo.cast", []],
    ["asciinema cat gen/demo.cast", []],
    ["asciinema upload gen/demo.cast", []],
    ["script gen/session.log", ["/repo/gen/session.log"]],
    ["script -c 'grim gen/shot.png' gen/session.log", ["/repo/gen/session.log"]],
    ["script -q -a gen/session.log", ["/repo/gen/session.log"]],
    ["script", ["/repo/typescript"]],
    ["script -O gen/out.log -I gen/in.log -T gen/timing.log", ["/repo/gen/out.log", "/repo/gen/in.log", "/repo/gen/timing.log"]],
    ["script --log-out=gen/out.log", ["/repo/gen/out.log"]],
    ["script -t gen/typescript", ["/repo/gen/typescript"]],
    ["ttyrec gen/session.tty", ["/repo/gen/session.tty"]],
    ["ttyrec -e 'grim gen/shot.png' gen/session.tty", ["/repo/gen/session.tty"]],
    ["ttyrec", ["/repo/ttyrecord"]],
    ["ttyplay gen/session.tty", []],
    ["termtosvg gen/demo.svg", ["/repo/gen/demo.svg"]],
    ["termtosvg -c 'grim gen/shot.png' -g 80x24 gen/demo.svg", ["/repo/gen/demo.svg"]],
    ["svg-term --in gen/demo.cast --out gen/demo.svg", ["/repo/gen/demo.svg"]],
    ["svg-term --in gen/demo.cast --window", []],
    ["agg gen/demo.cast gen/demo.gif", ["/repo/gen/demo.gif"]],
    ["agg --cols 80 --rows 24 --theme monokai gen/demo.cast gen/demo.gif", ["/repo/gen/demo.gif"]],
    ["vhs gen/demo.tape", []],
    ["vhs record", []],
    ["screencap -p gen/shot.png", ["/repo/gen/shot.png"]],
    ["screencap gen/shot.png", ["/repo/gen/shot.png"]],
    ["screenrecord --time-limit 10 gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["screenrecord --size 1280x720 --bit-rate 8000000 gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["scrcpy --record gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["scrcpy -r gen/rec.mp4 --no-display", ["/repo/gen/rec.mp4"]],
    ["scrcpy --record=gen/rec.mkv -s emulator-5554", ["/repo/gen/rec.mkv"]],
    ["scrcpy", []],
    ["idb screenshot gen/shot.png", ["/repo/gen/shot.png"]],
    ["idb screenshot --udid ABC123 gen/shot.png", ["/repo/gen/shot.png"]],
    ["idb describe --udid ABC123", []],
    ["xcrun simctl io booted screenshot gen/shot.png", ["/repo/gen/shot.png"]],
    ["xcrun simctl io booted recordVideo gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["xcrun simctl list devices", []],
    ["xcrun --find clang", []],
    ["niri msg action screenshot --path gen/shot.png", ["/repo/gen/shot.png"]],
    ["niri msg action screenshot-window --path gen/shot.png", ["/repo/gen/shot.png"]],
    ["niri msg outputs", []],
    ["nircmd savescreenshot gen/shot.png", ["/repo/gen/shot.png"]],
    ["nircmd savescreenshotwin gen/shot.png", ["/repo/gen/shot.png"]],
    ["nircmd mutesysvolume 1", []],
    ["fswebcam gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["fswebcam -d /dev/video0 -r 1280x720 --jpeg 85 gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["fswebcam --save gen/shot.jpg --no-banner", ["/repo/gen/shot.jpg"]],
    ["fswebcam -S 10 -F 5 --title Demo gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["v4l2-ctl -d /dev/video0 --stream-to=gen/rec.raw --stream-count=1", ["/repo/gen/rec.raw"]],
    ["v4l2-ctl --list-devices", []],
    ["streamer -o gen/rec.avi -f jpeg -r 30 -t 10", ["/repo/gen/rec.avi"]],
    ["streamer -c /dev/video0 -s 640x480 -o gen/shot.jpeg", ["/repo/gen/shot.jpeg"]],
    ["gphoto2 --filename gen/shot.jpg --capture-image-and-download", ["/repo/gen/shot.jpg"]],
    ["gphoto2 --capture-image", []],
    ["gphoto2 --list-cameras", []],
    ["guvcview --photo_filename=gen/shot.jpg", ["/repo/gen/shot.jpg"]],
    ["guvcview --video_filename gen/rec.mkv -d /dev/video0", ["/repo/gen/rec.mkv"]],
    ["uv run asciinema rec gen/demo.cast", ["/repo/gen/demo.cast"]],
    ["python3 -m asciinema rec gen/demo.cast", ["/repo/gen/demo.cast"]],
    ["flatpak run org.flameshot.Flameshot gui -p gen/shot.png", ["/repo/gen/shot.png"]],
    ["snap run flameshot full -p gen/shot.png", ["/repo/gen/shot.png"]],
    ["timeout 60 wf-recorder -f gen/rec.mp4", ["/repo/gen/rec.mp4"]],
    ["sudo grim gen/shot.png", ["/repo/gen/shot.png"]],
    ["env WAYLAND_DISPLAY=wayland-1 grim gen/shot.png", ["/repo/gen/shot.png"]],
    ["/usr/bin/grim gen/shot.png", ["/repo/gen/shot.png"]],
    ["xvfb-run -a -e gen/xvfb.err scrot gen/shot.png", ["/repo/gen/xvfb.err", "/repo/gen/shot.png"]],
    ["pnpm exec flameshot gui -p gen/shot.png", ["/repo/gen/shot.png"]],
    ["pnpm run screenshot", []],
    ["grim gen/shot.png > gen/log.txt", ["/repo/gen/log.txt", "/repo/gen/shot.png"]],
    ["cd gen && grim shot.png", ["/repo/gen/shot.png"]],
    ["grim -- gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim gen/-shot.png", ["/repo/gen/-shot.png"]],
    ["echo grim gen/shot.png", []],
    ["grim gen/shot.png # comment", ["/repo/gen/shot.png"]],
    ["echo x > gen/f.txt", ["/repo/gen/f.txt"]],
    ["echo x | tee gen/f.txt", ["/repo/gen/f.txt"]],
    ["sed -i s/a/b/ gen/f.txt", ["/repo/s/a/b", "/repo/gen/f.txt"]],
    ["perl -i -pe s/a/b/ gen/f.txt", ["/repo/s/a/b", "/repo/gen/f.txt"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
