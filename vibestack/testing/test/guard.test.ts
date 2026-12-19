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

describe("shellWrites qrencode", () => {
  it("counts the output file a documented qrencode run writes", () => {
    const cases: [string, string[]][] = [
      ["qrencode -o gen/qr.png 'Hello, world!'", ["/repo/gen/qr.png"]],
      ["qrencode --output=gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode --output gen/qr.svg --type=SVG HELLO", ["/repo/gen/qr.svg"]],
      ["qrencode -l L -v 1 -o output.png 'Hello, world!'", ["/repo/output.png"]],
      ["qrencode -s 8 -m 2 -d 300 -l H -o gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode --size=8 --margin=0 --dpi=300 --level=Q --symversion=10 -o gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode -t EPS -o gen/qr.eps HELLO", ["/repo/gen/qr.eps"]],
      ["qrencode -t ANSI256UTF8 -o gen/qr.txt HELLO", ["/repo/gen/qr.txt"]],
      ["qrencode -r input.txt -o gen/qr.png", ["/repo/gen/qr.png"]],
      ["qrencode --read-from=input.txt --output=gen/qr.png", ["/repo/gen/qr.png"]],
      ["qrencode -o gen/qr.png", ["/repo/gen/qr.png"]],
      ["qrencode -ogen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode -ci8 -o gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode -kM -v 4 -o gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode --micro --symversion=4 --strict-version -o gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode --type=SVG --rle --svg-path --inline --foreground=112233 --background=ffffff80 -o gen/qr.svg HELLO", ["/repo/gen/qr.svg"]],
      ["qrencode --verbose -o /tmp/qr.png HELLO", ["/tmp/qr.png"]],
      ["/usr/bin/qrencode -o gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["npx qrencode -o gen/qr.png HELLO", ["/repo/gen/qr.png"]],
      ["cd gen && qrencode -o qr.png HELLO", ["/repo/gen/qr.png"]],
      ["qrencode -o gen/qr.png -- -HELLO", ["/repo/gen/qr.png"]],
    ];
    for (const [command, want] of cases) {
      expect(shellWrites(command, "/repo")).toEqual(want);
    }
  });

  it("claims nothing for stdout, help, version, structured or unrecognized forms", () => {
    const cases = [
      "qrencode HELLO",
      "qrencode -h",
      "qrencode --help -o gen/qr.png HELLO",
      "qrencode -V",
      "qrencode --version -o gen/qr.png HELLO",
      "qrencode -S -v 1 -o gen/qr.png HELLO",
      "qrencode --structured --symversion=1 -o gen/qr.png HELLO",
      "qrencode -o - HELLO",
      "qrencode -o /dev/null HELLO",
      "qrencode -o /dev/stdout HELLO",
      "qrencode -o gen/qr.png -o gen/other.png HELLO",
      "qrencode -o $OUT HELLO",
      "qrencode -o ~/qr.png HELLO",
      "qrencode -o 'gen/*.png' HELLO",
      "qrencode -o gen/ HELLO",
      "qrencode -o .. HELLO",
      "qrencode --bogus -o gen/qr.png HELLO",
      "qrencode -q -o gen/qr.png HELLO",
      "qrencode -l X -o gen/qr.png HELLO",
      "qrencode -l LM -o gen/qr.png HELLO",
      "qrencode -t GIF -o gen/qr.gif HELLO",
      "qrencode -t png -o gen/qr.png HELLO",
      "qrencode -s 0 -o gen/qr.png HELLO",
      "qrencode -s -3 -o gen/qr.png HELLO",
      "qrencode --size=2.5 -o gen/qr.png HELLO",
      "qrencode -m -1 -o gen/qr.png HELLO",
      "qrencode -d 0 -o gen/qr.png HELLO",
      "qrencode -v 0 -o gen/qr.png HELLO",
      "qrencode -v 41 -o gen/qr.png HELLO",
      "qrencode -M -v 5 -o gen/qr.png HELLO",
      "qrencode --foreground=12345 -o gen/qr.png HELLO",
      "qrencode --background=gggggg -o gen/qr.png HELLO",
      "qrencode -r input.txt -o gen/qr.png HELLO",
      "qrencode -o gen/qr.png HELLO WORLD",
      "qrencode -o",
      "qrencode --output",
      "qrencode -s",
      "qrencode --kanji=yes -o gen/qr.png HELLO",
      "qrencode -o=gen/qr.png HELLO",
    ];
    for (const command of cases) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
  });
});
