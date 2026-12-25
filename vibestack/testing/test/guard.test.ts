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

describe("fix(guard): count the file a tracing or core-dump tool writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("bpftrace -o gen/trace.txt probe.bt", "/repo")).toEqual(["/repo/gen/trace.txt"]);
    expect(shellWrites("bpftrace -ogen/trace.txt probe.bt", "/repo")).toEqual(["/repo/gen/trace.txt"]);
    expect(shellWrites("sysdig -w gen/capture.scap", "/repo")).toEqual(["/repo/gen/capture.scap"]);
    expect(shellWrites("sysdig -wgen/capture.scap proc.name=nginx", "/repo")).toEqual(["/repo/gen/capture.scap"]);
    expect(shellWrites("gcore -o gen/core 1234", "/repo")).toEqual(["/repo/gen/core"]);
    expect(shellWrites("gcore -ogen/core 1234", "/repo")).toEqual(["/repo/gen/core"]);
    expect(shellWrites("cd gen && bpftrace -o trace.txt ../probe.bt", "/repo")).toEqual(["/repo/gen/trace.txt"]);
    expect(shellWrites("sudo sysdig -w gen/capture.scap", "/repo")).toEqual(["/repo/gen/capture.scap"]);
    expect(shellWrites("bpftrace --help", "/repo")).toEqual([]);
    expect(shellWrites("sysdig -w -", "/repo")).toEqual([]);
    expect(shellWrites("gcore -o /dev/null 1234", "/repo")).toEqual([]);
    expect(shellWrites("bpftrace -o https://example.com/trace.txt probe.bt", "/repo")).toEqual([]);
    expect(shellWrites("sysdig -w $OUT", "/repo")).toEqual([]);
    expect(shellWrites("bpftrace probe.bt", "/repo")).toEqual([]);
  });
});
