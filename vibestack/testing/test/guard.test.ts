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

describe("ln in the guard", () => {
  it("counts where a link is created as a write, and a forced destination as a delete", () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "guard-ln-"));
    try {
      for (const dir of [".git", "spec", "gen", "src", "test/traces"]) fs.mkdirSync(path.join(repo, dir), { recursive: true });
      fs.writeFileSync(path.join(repo, "package.json"), "{}");
      const kind = (command: string, cwd = repo) => decide({ tool: "Bash", command, cwd }).kind;
      expect(kind("ln -sf /tmp/x spec/lock.json")).toBe("deny");
      expect(kind("ln -s /tmp/x gen/f.ts")).toBe("deny");
      expect(kind("ln -s /tmp/lock.json spec")).toBe("deny");
      expect(kind("ln -st gen /tmp/f.ts")).toBe("deny");
      expect(kind("ln -s --target-directory=gen /tmp/f.ts")).toBe("deny");
      expect(kind("ln -s /tmp/lock.json", path.join(repo, "spec"))).toBe("deny");
      expect(kind("cd spec && ln -sf /tmp/x lock.json")).toBe("deny");
      expect(kind("ln -sf /tmp/x test/traces/x.json")).toBe("ask");
      expect(kind("ln -sf /tmp/x test/foo.test.ts")).toBe("ask");
      expect(kind("ln -s /tmp/x test/foo.test.ts")).toBe("allow");
      expect(kind("ln -sf /tmp/x src/f.ts")).toBe("allow");
      expect(shellWrites("ln -s gen/f.ts src/link", repo)).toEqual([path.join(repo, "src/link")]);
      expect(shellWrites("ln -s /tmp/a /tmp/b gen", repo)).toEqual([path.join(repo, "gen/a"), path.join(repo, "gen/b")]);
      expect(shellWrites("ln -S .bak -sf -- -weird spec/lock.json", repo)).toEqual([path.join(repo, "spec/lock.json")]);
      expect(shellWrites("ln -T -sf /tmp/x spec", repo)).toEqual([path.join(repo, "spec")]);
      expect(shellDeletes("ln -sf /tmp/x test/foo.test.ts", repo)).toEqual([path.join(repo, "test/foo.test.ts")]);
      expect(shellDeletes("ln -s /tmp/x test/foo.test.ts", repo)).toEqual([]);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
