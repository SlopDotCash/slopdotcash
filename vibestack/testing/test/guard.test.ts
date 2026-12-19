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

describe("shellWrites rsvg-convert", () => {
  it("counts the output file a documented rsvg-convert run writes", () => {
    const writes: [string, string[]][] = [
  ["rsvg-convert -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert --output=gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert --output gen/out.pdf --format=pdf in.svg", ["/repo/gen/out.pdf"]],
  ["rsvg-convert -f pdf1.7 -o gen/out.pdf page1.svg page2.svg page3.svg", ["/repo/gen/out.pdf"]],
  ["rsvg-convert -w 1024 -h 768 -a -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert --width=2in --height=3in --keep-aspect-ratio --dpi-x=300 --dpi-y=300 -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert --format=pdf --page-width=297mm --page-height=210mm --width=10cm --height=10cm --keep-aspect-ratio --top=5cm --left=8cm -o gen/out.pdf in.svg", ["/repo/gen/out.pdf"]],
  ["rsvg-convert --zoom=2.5 -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert -x 2 -y 0.5 -b white -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert --background-color=#ff000080 --stylesheet=extra.css --accept-language=es-MX,fr --export-id=logo -u -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert -o gen/out.png", ["/repo/gen/out.png"]],
  ["rsvg-convert -ogen/out.png in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert -au -f svg -o gen/out.svg in.svg", ["/repo/gen/out.svg"]],
  ["/usr/bin/rsvg-convert -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["npx rsvg-convert -o gen/out.png in.svg", ["/repo/gen/out.png"]],
  ["cd gen && rsvg-convert -o out.png ../in.svg", ["/repo/gen/out.png"]],
  ["rsvg-convert --keep-image-data --no-keep-image-data -o /tmp/out.png in.svg", ["/tmp/out.png"]],
  ["rsvg-convert -o gen/out.png -- -in.svg", ["/repo/gen/out.png"]],
];
    for (const [command, want] of writes) expect(shellWrites(command, "/repo")).toEqual(want);
  });

  it("claims nothing for stdout, help, version, completion or unrecognized forms", () => {
    const negatives: string[] = [
  "rsvg-convert in.svg",
  "rsvg-convert --help",
  "rsvg-convert -v",
  "rsvg-convert --version -o gen/out.png in.svg",
  "rsvg-convert --completion bash",
  "rsvg-convert --completion bash -o gen/out.png in.svg",
  "rsvg-convert -o - in.svg",
  "rsvg-convert -o /dev/null in.svg",
  "rsvg-convert -o /dev/stdout in.svg",
  "rsvg-convert -o gen/out.png -o gen/other.png in.svg",
  "rsvg-convert -o $OUT in.svg",
  "rsvg-convert -o ~/out.png in.svg",
  "rsvg-convert -o 'gen/*.png' in.svg",
  "rsvg-convert -o gen/ in.svg",
  "rsvg-convert -o .. in.svg",
  "rsvg-convert --bogus -o gen/out.png in.svg",
  "rsvg-convert -f bogus -o gen/out.png in.svg",
  "rsvg-convert -f pdf2.0 -o gen/out.pdf in.svg",
  "rsvg-convert -w 0 -o gen/out.png in.svg",
  "rsvg-convert -w -5 -o gen/out.png in.svg",
  "rsvg-convert --width=10em -o gen/out.png in.svg",
  "rsvg-convert --page-width=297mm -o gen/out.pdf in.svg",
  "rsvg-convert --dpi-x=0 -o gen/out.png in.svg",
  "rsvg-convert --zoom=abc -o gen/out.png in.svg",
  "rsvg-convert -b 'not a color!' -o gen/out.png in.svg",
  "rsvg-convert --accept-language='!!' -o gen/out.png in.svg",
  "rsvg-convert -o",
  "rsvg-convert --output",
  "rsvg-convert -w",
  "rsvg-convert --keep-aspect-ratio=yes -o gen/out.png in.svg",
  "rsvg-convert -q -o gen/out.png in.svg",
];
    for (const command of negatives) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
