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

describe("shellWrites inkscape", () => {
  it("counts the file an inkscape export writes", () => {
    const writes: [string, string[]][] = [
      ["inkscape in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-filename=gen/out.png in.svg", ["/repo/gen/out.png"]],
      ["inkscape in.svg -ogen/out.png", ["/repo/gen/out.png"]],
      ["inkscape in.svg -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape in.svg -o gen/out.ps", ["/repo/gen/out.ps"]],
      ["inkscape in.svg -o gen/out.eps", ["/repo/gen/out.eps"]],
      ["inkscape --export-plain-svg -o gen/out.svg in.svg", ["/repo/gen/out.svg"]],
      ["inkscape in.svg -o gen/out.emf", ["/repo/gen/out.emf"]],
      ["inkscape in.svg -o gen/out.wmf", ["/repo/gen/out.wmf"]],
      ["inkscape -D in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape -C -T in.svg -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape -DT in.svg -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape --export-area-drawing --export-text-to-path in.svg -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape -i rect1 -j in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-id=rect1 --export-id-only in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape -i path231 -t in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape -w 600 -h 400 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-width=600 --export-height=400 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape -w600 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape -d 300 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-dpi=96.5 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape -a 0:0:100:100 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-area=0:0:10.5:20 --export-area-snap in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-type=png -o gen/out.png in.svg", ["/repo/gen/out.png"]],
      ["inkscape --export-type=svg --export-plain-svg -o gen/out.svg in.svg", ["/repo/gen/out.svg"]],
      ["inkscape -b '#ff007f' -y 0.5 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-background=red --export-background-opacity=255 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-png-color-mode=RGBA_8 --export-png-compression=9 --export-png-antialias=3 --export-png-use-dithering=true in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-ps-level=3 in.svg -o gen/out.ps", ["/repo/gen/out.ps"]],
      ["inkscape --export-pdf-version=1.7 in.svg -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape --pdf-poppler --pages=1,3 in.pdf -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape -n 1 in.pdf -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --convert-dpi-method=scale-viewbox --no-convert-text-baseline-spacing in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape --export-margin=2 --export-page=all in.svg -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape --export-page=1,3-5 --export-ignore-filters in.svg -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape --pipe --export-filename=gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["inkscape -p -o gen/out.png", ["/repo/gen/out.png"]],
      ["cd gen && inkscape ../in.svg -o out.png", ["/repo/gen/out.png"]],
      ["/usr/bin/inkscape in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["npx inkscape in.svg -o gen/out.png", ["/repo/gen/out.png"]],
      ["inkscape in.svg -o /tmp/out.png", ["/tmp/out.png"]],
      ["inkscape 'my file.svg' -o 'gen/my out.png'", ["/repo/gen/my out.png"]],
      ["inkscape IN.SVG -o gen/out.PNG", ["/repo/gen/out.PNG"]],
      ["inkscape --export-plain-svg -o in.svg in.svg", ["/repo/in.svg"]],
      ["inkscape in.svgz -o gen/out.png", ["/repo/gen/out.png"]],
    ];
    for (const [command, expected] of writes) expect(shellWrites(command, "/repo")).toEqual(expected);
  });

  it("claims nothing for stdout, print-and-exit, GUI, actions or unvalidated forms", () => {
    const controls = [
      "inkscape in.svg",
      "inkscape in.svg -o -",
      "inkscape --export-type=png --export-filename=- in.svg",
      "inkscape --pipe --export-type=png",
      "inkscape --help -o gen/out.png in.svg",
      "inkscape -V -o gen/out.png in.svg",
      "inkscape --debug-info -o gen/out.png in.svg",
      "inkscape --system-data-directory -o gen/out.png in.svg",
      "inkscape -o gen/out.png",
      "inkscape a.svg b.svg -o gen/out.png",
      "inkscape --export-type=png a.svg b.svg",
      "inkscape in.svg -o $OUT.png",
      "inkscape in.svg -o ~/out.png",
      "inkscape in.svg -o 'gen/*.png'",
      "inkscape in.svg -o gen/",
      "inkscape in.svg -o /dev/null",
      "inkscape in.svg -o gen/out.txt",
      "inkscape in.svg -o gen/out",
      "inkscape in.svg -o gen/out.png.bak",
      "inkscape $IN.svg -o gen/out.png",
      "inkscape ~/in.svg -o gen/out.png",
      "inkscape https://example.com/in.svg -o gen/out.png",
      "inkscape '*.svg' -o gen/out.png",
      "inkscape - -o gen/out.png",
      "inkscape in.txt -o gen/out.png",
      "inkscape --export-type=png -o gen/out.pdf in.svg",
      "inkscape --export-type=png,pdf -o gen/out.png in.svg",
      "inkscape --export-type=jpg -o gen/out.jpg in.svg",
      "inkscape --export-extension=org.inkscape.output -o gen/out.png in.svg",
      "inkscape --export-latex -o gen/out.pdf in.svg",
      "inkscape --export-overwrite in.svg",
      "inkscape --export-overwrite -o gen/out.png in.svg",
      "inkscape --actions=export-do -o gen/out.png in.svg",
      "inkscape --actions-file=acts.txt -o gen/out.png in.svg",
      "inkscape --shell -o gen/out.png in.svg",
      "inkscape --batch-process -o gen/out.png in.svg",
      "inkscape -g -o gen/out.png in.svg",
      "inkscape -q -o gen/out.png in.svg",
      "inkscape --display=:0 -o gen/out.png in.svg",
      "inkscape --select=rect1 -o gen/out.png in.svg",
      "inkscape --vacuum-defs -o gen/out.svg in.svg",
      "inkscape -S in.svg -o gen/out.png",
      "inkscape --query-width --query-id=rect1 in.svg -o gen/out.png",
      "inkscape --frobnicate in.svg -o gen/out.png",
      "inkscape in.svg --export-filename gen/out.png",
      "inkscape --export-width 600 in.svg -o gen/out.png",
      "inkscape -w 0 in.svg -o gen/out.png",
      "inkscape -d abc in.svg -o gen/out.png",
      "inkscape --export-dpi=0 in.svg -o gen/out.png",
      "inkscape --export-area=0:0:100 in.svg -o gen/out.png",
      "inkscape --export-margin=-1 in.svg -o gen/out.pdf",
      "inkscape --export-page=0 in.svg -o gen/out.pdf",
      "inkscape --export-page=foo in.svg -o gen/out.pdf",
      "inkscape --pages=0 in.pdf -o gen/out.png",
      "inkscape --convert-dpi-method=foo in.svg -o gen/out.png",
      "inkscape -y 256 in.svg -o gen/out.png",
      "inkscape --export-png-color-mode=RGB_9 in.svg -o gen/out.png",
      "inkscape --export-png-compression=10 in.svg -o gen/out.png",
      "inkscape --export-png-antialias=4 in.svg -o gen/out.png",
      "inkscape --export-png-use-dithering=yes in.svg -o gen/out.png",
      "inkscape --export-ps-level=4 in.svg -o gen/out.ps",
      "inkscape --export-pdf-version=2 in.svg -o gen/out.pdf",
      "inkscape -b $COLOR in.svg -o gen/out.png",
      "inkscape --export-id=rect1;rect2 -o gen/out.png in.svg",
      "inkscape in.svg -o gen/a.png -o gen/b.png",
      "inkscape in.svg -o",
      "inkscape in.svg --export-filename=",
      "inkscape -- in.svg -o gen/out.png",
      "inkscape -h in.svg -o gen/out.png",
      "inkscape --export-plain-svg -o gen/out.png in.svg",
      "echo inkscape in.svg -o gen/out.png",
    ];
    for (const command of controls) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
