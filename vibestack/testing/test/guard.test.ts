import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
    expect(shellWrites("cp -r src gen/", "/repo")).toEqual(["/repo/gen", "/repo/gen/src"]);
    expect(shellWrites("mv src/f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cp -t gen src/f", "/repo")).toEqual(["/repo/gen", "/repo/gen/f"]);
    expect(shellWrites("cp --target-directory=gen src/f", "/repo")).toEqual(["/repo/gen", "/repo/gen/f"]);
    expect(shellWrites("mv -t gen src/f", "/repo")).toEqual(["/repo/gen", "/repo/gen/f"]);
    expect(shellWrites("mv a/f b/g pkg", "/repo")).toEqual(["/repo/pkg", "/repo/pkg/f", "/repo/pkg/g"]);
    expect(shellWrites("cp -T src/f gen/", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("git -C sub mv src/f gen/f", "/repo")).toEqual(["/repo/sub/gen/f"]);
    expect(shellWrites("cp gen/f src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("cp src/f", "/repo")).toEqual([]);
  });

  it("counts a move source as a delete, but not a copy source", () => {
    expect(shellDeletes("mv test/x.test.ts src/y.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("mv -t src test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("mv a.test.ts b.test.ts src/", "/repo")).toEqual(["/repo/a.test.ts", "/repo/b.test.ts"]);
    expect(shellDeletes("cp test/x.test.ts src/y.ts", "/repo")).toEqual([]);
    expect(shellDeletes("git -c a=b mv test/x.test.ts src/y.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
  });

  it("refuses placing an owned file, into a directory as well as by name, and asks before moving a test", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
    try {
      for (const dir of [".git", "spec", "pkg", "x"]) fs.mkdirSync(path.join(root, dir));
      fs.writeFileSync(path.join(root, "package.json"), "{}");
      const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
      expect(kind("cp /tmp/lock.json spec/")).toBe("deny");
      expect(kind("cp /tmp/lock.json spec")).toBe("deny");
      expect(kind("mv x/lemmascript.json pkg")).toBe("deny");
      expect(kind("cp -t spec a/lock.json")).toBe("deny");
      expect(kind("git mv src/f gen/f")).toBe("deny");
      expect(kind("git mv test/x.test.ts src/y.ts")).toBe("ask");
      expect(kind("cp /tmp/notes.json spec/")).toBe("allow");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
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
