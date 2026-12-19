import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

describe("patch application", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-patch-"));
  fs.mkdirSync(path.join(root, "spec"), { recursive: true });
  fs.mkdirSync(path.join(root, "test", "traces"), { recursive: true });
  fs.mkdirSync(path.join(root, "patches"), { recursive: true });
  fs.mkdirSync(path.join(root, ".pc"), { recursive: true });
  fs.writeFileSync(path.join(root, ".git"), "");
  fs.writeFileSync(path.join(root, "spec", "lock.json"), "old\n");
  const fix = "--- a/spec/lock.json\n+++ b/spec/lock.json\n@@ -1 +1 @@\n-old\n+new\n";
  fs.writeFileSync(path.join(root, "fix.patch"), fix);
  fs.writeFileSync(path.join(root, "multi.patch"),
    "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,2 @@\n--- not-a-header\n+++ also-not\n context\n"
    + "diff --git a/test/traces/run.json b/test/traces/run.json\n--- a/test/traces/run.json\n+++ b/test/traces/run.json\n@@ -1 +1 @@\n-x\n+y\n");
  fs.writeFileSync(path.join(root, "ok.patch"), "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-x\n+y\n");
  fs.writeFileSync(path.join(root, "stale.patch"), "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-x\n+y\n");
  // A readable first target, then filler past the read limit, then the owned target only beyond it.
  fs.writeFileSync(path.join(root, "big.patch"),
    "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-x\n+y\n" + "z".repeat(8_000_001) + "\n" + fix);
  fs.writeFileSync(path.join(root, "patches", "one.patch"), fix);
  fs.writeFileSync(path.join(root, "patches", "series"), "one.patch -p1\n");
  const writes = (command: string) => shellWrites(command, root).map((file) => path.relative(root, file)).sort();
  const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;

  it("counts the header targets of patch, git apply, git am, hg import and svn patch", () => {
    for (const command of [
      "patch -p1 < fix.patch", "patch -p1 -i fix.patch", "patch --strip=1 --input=fix.patch",
      "patch spec/lock.json < fix.patch", "patch -o spec/lock.json < fix.patch",
      "git apply fix.patch", "git apply --index fix.patch", "git am fix.patch",
      "hg import fix.patch", "svn patch --strip 1 fix.patch", "sudo patch -p1 -i fix.patch",
    ]) {
      expect(writes(command)).toEqual(["spec/lock.json"]);
      expect(kind(command)).toBe("deny");
    }
    expect(writes("git apply multi.patch")).toEqual(["src/a.ts", "test/traces/run.json"]);
    expect(kind("git apply multi.patch")).toBe("ask");
    expect(writes(`patch -p1 <<'EOF'\n${fix}EOF`)).toEqual(["spec/lock.json"]);
    expect(writes("quilt push")).toEqual(["spec/lock.json"]);
  });

  it("does not count a dry run, a report, or an index-only application", () => {
    for (const command of [
      "patch -p1 --dry-run < fix.patch", "git apply --check fix.patch", "git apply --stat fix.patch",
      "git apply --cached fix.patch", "git am --abort", "hg import --bypass fix.patch",
      "svn patch --dry-run fix.patch",
      // However the patch arrives, these write nothing, so an unreadable source is not asked about either.
      "cat fix.patch | patch -p1 --dry-run", "cat fix.patch | git apply --check",
      "cat fix.patch | git apply --stat", "cat fix.patch | git apply --cached",
      "svn patch --dry-run missing.patch", "hg import --bypass missing.patch",
    ]) {
      expect(writes(command)).toEqual([]);
      expect(kind(command)).toBe("allow");
    }
    expect(writes("git apply --stat --apply fix.patch")).toEqual(["spec/lock.json"]);
    expect(writes("git apply --exclude=spec/* fix.patch")).toEqual([]);
    expect(kind("git apply ok.patch")).toBe("allow");
  });

  it("asks instead of allowing when an applying patch's source cannot be read in full", () => {
    for (const command of [
      // A pipe: the patch rewrites spec/lock.json, but no file here names it.
      "cat fix.patch | patch -p1", "cat fix.patch | git apply", "git apply -", "patch -p1",
      "hg import -", "svn patch", "git am",
      // A process substitution, as an operand, an input file and a redirection.
      "git apply <(cat fix.patch)", "patch -p1 -i <(cat fix.patch)", "patch -p1 < <(cat fix.patch)",
      // A patch file an earlier command in the same line makes: absent now, or present but stale.
      "printf x > later.patch && git apply later.patch",
      "printf x > stale.patch && git apply stale.patch",
      "cp fix.patch stale.patch && git apply stale.patch",
      "echo x | tee stale.patch && patch -p1 < stale.patch",
      // A source that is not there, and one whose targets run past the read limit.
      "git apply missing.patch", "patch -p1 < missing.patch",
    ]) {
      expect(kind(command)).toBe("ask");
    }
    expect(writes("cat fix.patch | patch -p1")).toEqual([]);
    // The readable head still counts; the owned target beyond the limit makes the plan unknown, not allowed.
    expect(writes("git apply big.patch")).toEqual(["src/a.ts"]);
    expect(kind("git apply big.patch")).toBe("ask");
    // A named output or target file is written whatever the patch says, so it needs no source.
    expect(kind("cat fix.patch | patch -p1 -o src/a.ts")).toBe("allow");
    expect(kind("cat fix.patch | patch spec/lock.json")).toBe("deny");
  });

  it("reads --include and --exclude bracket expressions as character classes", () => {
    for (const pattern of ["[s]pec/*", "[!x]pec/*", "[^x]pec/*", "[a-z]pec/*", "spec/lock.jso[n]", "spec/[l]ock.json"]) {
      expect(writes(`git apply --include='${pattern}' fix.patch`)).toEqual(["spec/lock.json"]);
      expect(kind(`git apply --include='${pattern}' fix.patch`)).toBe("deny");
      expect(writes(`git apply --exclude='${pattern}' fix.patch`)).toEqual([]);
      expect(kind(`git apply --exclude='${pattern}' fix.patch`)).toBe("allow");
    }
    expect(writes("git apply --include='[x]pec/*' fix.patch")).toEqual([]);
    expect(kind("git apply --include='[x]pec/*' fix.patch")).toBe("allow");
  });
});
