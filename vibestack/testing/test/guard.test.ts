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

describe("fix(guard): count the file an HDF5 data tool writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("h5repack in.h5 gen/out.h5", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("h5repack -f GZIP=9 in.h5 gen/out.h5", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("h5copy -i in.h5 -o gen/out.h5 -s /data -d /copy", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("h5copy -i in.h5 -ogen/out.h5 -s /data -d /copy", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("h5dump -o gen/dump.txt in.h5", "/repo")).toEqual(["/repo/gen/dump.txt"]);
    expect(shellWrites("h5dump --output=gen/dump.txt in.h5", "/repo")).toEqual(["/repo/gen/dump.txt"]);
    expect(shellWrites("h5import data.txt -c config.txt -o gen/out.h5", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("h5jam -i in.h5 -u userblock.bin -o gen/out.h5", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("cd gen && h5repack ../in.h5 out.h5", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("sudo h5copy -i in.h5 -o gen/out.h5 -s /data -d /copy", "/repo")).toEqual(["/repo/gen/out.h5"]);
    expect(shellWrites("h5repack --help", "/repo")).toEqual([]);
    expect(shellWrites("h5copy -i in.h5 -o - -s /data -d /copy", "/repo")).toEqual([]);
    expect(shellWrites("h5dump -o /dev/null in.h5", "/repo")).toEqual([]);
    expect(shellWrites("h5import data.txt -o https://example.com/out.h5", "/repo")).toEqual([]);
    expect(shellWrites("h5jam -i in.h5 -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("h5dump in.h5", "/repo")).toEqual([]);
  });
});
