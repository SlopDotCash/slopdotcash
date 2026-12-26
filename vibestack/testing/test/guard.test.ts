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

describe("fix(guard): count the file a barcode or QR-code generator writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("zint -o gen/code.png -d hello", "/repo")).toEqual(["/repo/gen/code.png"]);
    expect(shellWrites("zint --output gen/code.svg -b 58 -d hello", "/repo")).toEqual(["/repo/gen/code.svg"]);
    expect(shellWrites("zint -ogen/code.png -d hello", "/repo")).toEqual(["/repo/gen/code.png"]);
    expect(shellWrites("segno --output=gen/qr.png hello", "/repo")).toEqual(["/repo/gen/qr.png"]);
    expect(shellWrites("segno --output gen/qr.svg hello", "/repo")).toEqual(["/repo/gen/qr.svg"]);
    expect(shellWrites("segno -o gen/qr.png hello", "/repo")).toEqual(["/repo/gen/qr.png"]);
    expect(shellWrites("cd gen && zint -o code.png -d hello", "/repo")).toEqual(["/repo/gen/code.png"]);
    expect(shellWrites("sudo segno --output=gen/qr.png hello", "/repo")).toEqual(["/repo/gen/qr.png"]);
    expect(shellWrites("zint --help", "/repo")).toEqual([]);
    expect(shellWrites("segno --output=- hello", "/repo")).toEqual([]);
    expect(shellWrites("zint -o /dev/null -d hello", "/repo")).toEqual([]);
    expect(shellWrites("segno --output=https://example.com/qr.png hello", "/repo")).toEqual([]);
    expect(shellWrites("zint -o $OUT -d hello", "/repo")).toEqual([]);
    expect(shellWrites("zint -d hello", "/repo")).toEqual([]);
  });
});
