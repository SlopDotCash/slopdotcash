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

describe("shell effect verbs", () => {
  // A project on disk, so ownedReason can see gen/ beside its package.json.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
  fs.mkdirSync(path.join(root, ".git"));
  fs.mkdirSync(path.join(root, "gen"));
  fs.mkdirSync(path.join(root, "test", "traces"), { recursive: true });
  fs.writeFileSync(path.join(root, "package.json"), "{}");
  const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;

  it("counts every write verb's target, not only redirects, tee and sed/perl -i", () => {
    for (const command of [
      "cp src/a.ts gen/f.ts",
      "mv src/a.ts gen/f.ts",
      "cp -t gen src/a.ts",
      "install -m 644 src/a.ts gen/f.ts",
      "install -d gen/sub",
      "dd if=src/a.ts of=gen/f.ts",
      "truncate -s 0 gen/f.ts",
      "touch gen/f.ts",
      "ln -sf src/a.ts gen/f.ts",
      "rsync src/a.ts gen/f.ts",
      "scp user@host:/x gen/f.ts",
      "curl -o gen/f.ts https://example.com/y",
      "wget -O gen/f.ts https://example.com/y",
      "tar -xf a.tar -C gen",
      "unzip -o a.zip -d gen",
      "unzip a.zip gen/f.ts",
      "7z x a.zip -ogen",
      "patch gen/f.ts < a.patch",
      "patch -o gen/f.ts src/a.ts < a.patch",
      "sponge gen/f.ts < a.txt",
      "mkdir -p gen/sub",
      "cp src/a.ts test/traces/run.json",
    ]) expect(kind(command), command).not.toBe("allow");
    expect(shellWrites("sed -i 's/a/b/' gen/f.ts", root)).toEqual([path.join(root, "gen/f.ts")]);
    expect(shellWrites("curl -O https://example.com/gen/f.ts", root)).toEqual([path.join(root, "f.ts")]);
  });

  it("counts every delete verb's operands, not only rm, unlink and git rm", () => {
    for (const command of [
      "find test -name '*.test.ts' -delete",
      "find test -exec rm {} +",
      "git clean -fd test",
      "shred test/a.test.ts",
      "truncate -s 0 test/a.test.ts",
      "mv test/a.test.ts /tmp/x",
      "mv -t src test/a.test.ts",
      "rmdir test",
    ]) expect(kind(command), command).toBe("ask");
  });

  it("reads the commands a line runs inside itself and the wrappers in front of them", () => {
    for (const command of [
      "sh -c 'rm test/a.test.ts'",
      "bash -lc \"echo x > gen/f.ts\"",
      "eval 'rm test/a.test.ts'",
      "env -S 'rm test/a.test.ts'",
      "flock -c 'rm test/a.test.ts' /tmp/lock",
      "su -c 'rm test/a.test.ts'",
      "$(rm test/a.test.ts)",
      "echo $(rm test/a.test.ts)",
      "echo x > >(tee gen/f.ts)",
      "cat <<EOF\n$(rm test/a.test.ts)\nEOF",
      "timeout 5 rm test/a.test.ts",
      "timeout --signal=KILL 5 rm test/a.test.ts",
      "setsid rm test/a.test.ts",
      "stdbuf -oL rm test/a.test.ts",
      "busybox rm test/a.test.ts",
      "doas rm test/a.test.ts",
      "taskset -c 0 rm test/a.test.ts",
      "taskset 0x1 rm test/a.test.ts",
      "flock /tmp/lock rm test/a.test.ts",
      "watch -n 2 rm test/a.test.ts",
      "sh -c 'vibestack accept unproved'",
    ]) expect(kind(command), command).not.toBe("allow");
  });

  it("expands a target as the shell expands it", () => {
    for (const command of [
      "echo x > {gen,src}/f.ts",
      "rm {test,src}/a.test.ts",
      "t=test/a.test.ts; rm $t",
      "export t=test/a.test.ts; rm $t",
      "rm $PWD/test/a.test.ts",
      "echo x > ${PWD}/gen/f.ts",
      "cd $PWD/gen && echo x > f.ts",
      "$'\\x72m' test/a.test.ts",
      "sort < in.txt > gen/f.ts",
      "cat <> gen/f.ts",
    ]) expect(kind(command), command).not.toBe("allow");
    expect(shellWrites("echo x > ~/gen/f.ts", root)).toEqual([path.join(os.homedir(), "gen/f.ts")]);
  });

  it("leaves ordinary work alone", () => {
    for (const command of [
      "cp src/a.ts src/b.ts",
      "mv src/a.ts src/b.ts",
      "rm src/b.ts",
      "echo x > src/out.txt",
      "find test -name '*.test.ts'",
      "git clean -n test",
      "git status",
      "tar -cf a.tar gen",
      "tar -tf a.tar",
      "curl -s https://example.com/y",
      "wget -qO- https://example.com/y",
      "rsync -av src/ user@host:/gen/",
      "sh -c 'ls src'",
      "timeout 5 ls",
      "echo '$(rm test/a.test.ts)'",
      "echo x > '$HOME/gen/f.ts'",
      "cat <<'EOF'\n$(rm test/a.test.ts)\nEOF",
      "grep -r 'a{b,c}' src",
      "x={a,b}; echo $x",
      "sed -i -e 's/a/b/' src/a.ts",
      "ln src/a.ts",
    ]) expect(kind(command), command).toBe("allow");
  });
});
