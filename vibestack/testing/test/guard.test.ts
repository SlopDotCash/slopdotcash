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

describe("copy and move", () => {
  it("counts a copy or move destination as a write", () => {
    expect(shellWrites("cp src/f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cp -r src gen/", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mv src/f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cp -t gen src/f", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cp --target-directory=gen src/f", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mv -t gen src/f", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cp gen/f src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("cp src/f", "/repo")).toEqual([]);
  });

  it("counts a move source as a delete, but not a copy source", () => {
    expect(shellDeletes("mv test/x.test.ts src/y.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("mv -t src test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("mv a.test.ts b.test.ts src/", "/repo")).toEqual(["/repo/a.test.ts", "/repo/b.test.ts"]);
    expect(shellDeletes("cp test/x.test.ts src/y.ts", "/repo")).toEqual([]);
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
