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

describe("shellWrites gifski", () => {
  it("counts the output file a gifski run writes", () => {
    const writes: Array<[string, string]> = [
      ["gifski -o anim.gif frame1.png frame2.png", "/repo/anim.gif"],
      ["gifski -o gen/anim.gif frame*.png", "/repo/gen/anim.gif"],
      ["gifski --output=anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --output anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski -oanim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski a.png b.png -o anim.gif", "/repo/anim.gif"],
      ["gifski --fps 10 --width 320 -o anim.gif video.mp4", "/repo/anim.gif"],
      ["gifski --fps=10 -o anim.gif -", "/repo/anim.gif"],
      ["gifski -r 24 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski -r24 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --quality 80 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski -Q80 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski -Q 1 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --quality=100 --motion-quality=60 --lossy-quality 70 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski -W 800 -H 400 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --width=1280 --height=720 -o anim.gif clip.webm", "/repo/anim.gif"],
      ["gifski --fast -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --extra -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --no-sort -o anim.gif b.png a.png", "/repo/anim.gif"],
      ["gifski --nosort -o anim.gif b.png a.png", "/repo/anim.gif"],
      ["gifski -q -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --quiet -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski -qo anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --repeat -1 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --repeat 0 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --repeat=3 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --fast-forward 2 -o anim.gif video.mp4", "/repo/anim.gif"],
      ["gifski --fast-forward=0.5 -o anim.gif video.mov", "/repo/anim.gif"],
      ["gifski --fast-forward 1 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski -o anim.GIF a.PNG b.PNG", "/repo/anim.GIF"],
      ["gifski -o /tmp/anim.gif a.png b.png", "/tmp/anim.gif"],
      ["gifski -o anim.gif old.gif", "/repo/anim.gif"],
      ["gifski -o anim.gif clip.mkv", "/repo/anim.gif"],
      ["gifski -o anim.gif clip.m4v", "/repo/anim.gif"],
      ["gifski -o anim.gif clip.avi", "/repo/anim.gif"],
      ["gifski -o anim.gif -- -frame1.png -frame2.png", "/repo/anim.gif"],
      ["gifski --fps 0.5 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["gifski --fps 100 -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["/usr/bin/gifski -o gen/anim.gif a.png b.png", "/repo/gen/anim.gif"],
      ["npx gifski -o anim.gif a.png b.png", "/repo/anim.gif"],
      ["cd gen && gifski -o anim.gif a.png b.png", "/repo/gen/anim.gif"],
      ["gifski -o anim.gif 'frame 1.png' 'frame 2.png'", "/repo/anim.gif"],
      ["gifski -o anim.gif -- -", "/repo/anim.gif"],
    ];
    for (const [commandLine, target] of writes) expect(shellWrites(commandLine, "/repo")).toEqual([target]);
  });
  it("claims nothing for gifski runs that write no plain GIF file", () => {
    const negatives = [
      "gifski",
      "gifski -o anim.gif",
      "gifski a.png b.png",
      "gifski --help",
      "gifski -h",
      "gifski --version",
      "gifski -V",
      "gifski -o - a.png b.png",
      "gifski -o anim.png a.png b.png",
      "gifski -o anim a.png b.png",
      "gifski -o $OUT.gif a.png b.png",
      "gifski -o ~/anim.gif a.png b.png",
      "gifski -o 'anim*.gif' a.png b.png",
      "gifski -o gen/ a.png b.png",
      "gifski -o /dev/null a.png b.png",
      "gifski -o anim.gif frame.png",
      "gifski -o anim.gif frame.jpg",
      "gifski -o anim.gif a.jpg b.jpg",
      "gifski -o anim.gif a.png b.jpg",
      "gifski -o anim.gif notes.txt",
      "gifski -o anim.gif a.txt b.txt",
      "gifski --fast --extra -o anim.gif a.png b.png",
      "gifski --bogus -o anim.gif a.png b.png",
      "gifski --out anim.gif a.png b.png",
      "gifski -z -o anim.gif a.png b.png",
      "gifski --once -o anim.gif a.png b.png",
      "gifski --fps 0 -o anim.gif a.png b.png",
      "gifski --fps 101 -o anim.gif a.png b.png",
      "gifski --fps abc -o anim.gif a.png b.png",
      "gifski --fps -1 -o anim.gif a.png b.png",
      "gifski --quality 0 -o anim.gif a.png b.png",
      "gifski --quality 101 -o anim.gif a.png b.png",
      "gifski --quality 80.5 -o anim.gif a.png b.png",
      "gifski --motion-quality 0 -o anim.gif a.png b.png",
      "gifski --lossy-quality 101 -o anim.gif a.png b.png",
      "gifski --width 0 -o anim.gif a.png b.png",
      "gifski --width -5 -o anim.gif a.png b.png",
      "gifski --height abc -o anim.gif a.png b.png",
      "gifski --repeat -2 -o anim.gif a.png b.png",
      "gifski --repeat 40000 -o anim.gif a.png b.png",
      "gifski --repeat 1.5 -o anim.gif a.png b.png",
      "gifski --fast-forward 0 -o anim.gif video.mp4",
      "gifski --fast-forward 1001 -o anim.gif video.mp4",
      "gifski --fast-forward 2 -o anim.gif a.png b.png",
      "gifski -o a.gif -o b.gif a.png b.png",
      "gifski --fps 10 --fps 20 -o anim.gif a.png b.png",
      "gifski -Q 80 -Q 90 -o anim.gif a.png b.png",
      "gifski --fast=yes -o anim.gif a.png b.png",
      "gifski --quiet=true -o anim.gif a.png b.png",
      "gifski --output",
      "gifski --fps",
      "gifski -o",
      "gifski -Q",
      "gifski -o anim.gif $FRAME a.png",
      "gifski -o anim.gif ~/a.png ~/b.png",
      "gifski -o anim.gif https://example.com/a.png https://example.com/b.png",
      "gifski -o anim.gif - a.png",
      "gifski --fps= -o anim.gif a.png b.png",
      "gifski -W320x -o anim.gif a.png b.png",
      "gifski -r0 -o anim.gif a.png b.png",
    ];
    for (const commandLine of negatives) expect(shellWrites(commandLine, "/repo")).toEqual([]);
  });
});
