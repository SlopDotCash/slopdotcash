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

describe("shellWrites water-simulation", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("epanet network.inp gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("epanet network.inp gen/report.txt gen/output.bin", "/repo")).toEqual(["/repo/gen/report.txt", "/repo/gen/output.bin"]);
    expect(shellWrites("runepanet network.inp gen/report.txt gen/output.bin", "/repo")).toEqual(["/repo/gen/report.txt", "/repo/gen/output.bin"]);
    expect(shellWrites("swmm catchment.inp gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("swmm catchment.inp gen/report.txt gen/output.bin", "/repo")).toEqual(["/repo/gen/report.txt", "/repo/gen/output.bin"]);
    expect(shellWrites("runswmm catchment.inp gen/report.txt gen/output.bin", "/repo")).toEqual(["/repo/gen/report.txt", "/repo/gen/output.bin"]);
    expect(shellWrites("cd gen && epanet ../network.inp report.txt output.bin", "/repo")).toEqual(["/repo/gen/report.txt", "/repo/gen/output.bin"]);
    expect(shellWrites("sudo swmm catchment.inp gen/report.txt gen/output.bin", "/repo")).toEqual(["/repo/gen/report.txt", "/repo/gen/output.bin"]);
    expect(shellWrites("epanet --help", "/repo")).toEqual([]);
    expect(shellWrites("swmm catchment.inp", "/repo")).toEqual([]);
    expect(shellWrites("epanet network.inp -", "/repo")).toEqual([]);
    expect(shellWrites("swmm catchment.inp /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("epanet network.inp https://example.com/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("swmm catchment.inp $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
