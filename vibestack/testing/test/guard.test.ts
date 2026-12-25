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

describe("fix(guard): count the file an NMR spectroscopy tool writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("nmrPipe -in in.fid -out gen/out.fid", "/repo")).toEqual(["/repo/gen/out.fid"]);
    expect(shellWrites("nmrPipe -in in.fid -fn FT -out gen/out.fid", "/repo")).toEqual(["/repo/gen/out.fid"]);
    expect(shellWrites("bruk2pipe -in ser -out gen/test.fid", "/repo")).toEqual(["/repo/gen/test.fid"]);
    expect(shellWrites("varian2pipe -in fid -out gen/test.fid", "/repo")).toEqual(["/repo/gen/test.fid"]);
    expect(shellWrites("xyz2pipe -in in.xyz -out gen/out.fid", "/repo")).toEqual(["/repo/gen/out.fid"]);
    expect(shellWrites("pipe2xyz -in in.fid -out gen/out.xyz", "/repo")).toEqual(["/repo/gen/out.xyz"]);
    expect(shellWrites("cd gen && nmrPipe -in ../in.fid -out out.fid", "/repo")).toEqual(["/repo/gen/out.fid"]);
    expect(shellWrites("sudo bruk2pipe -in ser -out gen/test.fid", "/repo")).toEqual(["/repo/gen/test.fid"]);
    expect(shellWrites("nmrPipe --help", "/repo")).toEqual([]);
    expect(shellWrites("nmrPipe -in in.fid -out -", "/repo")).toEqual([]);
    expect(shellWrites("bruk2pipe -in ser -out /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("varian2pipe -in fid -out https://example.com/test.fid", "/repo")).toEqual([]);
    expect(shellWrites("xyz2pipe -in in.xyz -out $OUT", "/repo")).toEqual([]);
    expect(shellWrites("nmrPipe -in in.fid", "/repo")).toEqual([]);
  });
});
