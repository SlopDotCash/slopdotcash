import { describe, expect, it } from "vitest";
import { decide, shellDeletes, shellWrites } from "../../guard.ts";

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


describe("xargs wrapper", () => {
  it("sees through xargs options to the command it runs", () => {
    for (const options of ["", "-0", "-n 1", "-n1", "--max-args=1", "--max-args 1", "-a list.txt", "-I{}", "-I {}", "-i", "-e", "--replace", "--"]) {
      const command = `xargs ${options} rm apps/points/test/x.test.ts`;
      expect(decide({ tool: "Bash", command, cwd: process.cwd() }).kind).toBe("ask");
    }
    expect(shellDeletes("xargs -0 rm apps/points/test/x.test.ts", "/repo")).toEqual(["/repo/apps/points/test/x.test.ts"]);
    expect(shellWrites("xargs tee apps/points/test/traces/run.json", "/repo")).toEqual(["/repo/apps/points/test/traces/run.json"]);
    expect(decide({ tool: "Bash", command: "xargs tee apps/points/test/traces/run.json", cwd: process.cwd() }).kind).toBe("ask");
  });

  it("allows xargs commands that are not destructive", () => {
    expect(decide({ tool: "Bash", command: "xargs echo apps/points/test/x.test.ts", cwd: process.cwd() }).kind).toBe("allow");
    expect(decide({ tool: "Bash", command: "xargs rm scratch.txt", cwd: process.cwd() }).kind).toBe("allow");
    expect(decide({ tool: "Bash", command: "xargs -0 echo hi", cwd: process.cwd() }).kind).toBe("allow");
  });
});
