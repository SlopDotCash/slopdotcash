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

describe("copy and move", () => {
  it("counts where cp and mv put their files", () => {
    expect(shellWrites("cp /tmp/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cp a b test/traces/", "/repo")).toEqual(["/repo/test/traces/a", "/repo/test/traces/b"]);
    expect(shellWrites("cp -t gen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(shellWrites("mv src/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cp only", "/repo")).toEqual([]);
    expect(shellWrites("cp -rt test/traces src/x", "/repo")).toEqual(["/repo/test/traces/x"]);
    expect(shellWrites("cp -rtgen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(shellWrites("mv -rt gen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(shellDeletes("mv -rt gen src/x", "/repo")).toEqual(["/repo/src/x"]);
    expect(shellWrites("ln -st gen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(decide({ tool: "Bash", command: "cp -rt test/traces src/x", cwd: "/repo" }).kind).toBe("ask");
    expect(shellWrites("cp --target-dir=test/traces src/x", "/repo")).toEqual(["/repo/test/traces/x"]);
    expect(shellWrites("cp --targ test/traces src/x", "/repo")).toEqual(["/repo/test/traces/x"]);
    expect(shellWrites("mv --target-dir=gen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(shellDeletes("mv --target-dir=gen src/x", "/repo")).toEqual(["/repo/src/x"]);
    expect(shellWrites("ln --target-dir=gen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(decide({ tool: "Bash", command: "cp --target-dir=test/traces src/x", cwd: "/repo" }).kind).toBe("ask");
    expect(shellWrites("cp --t=test/traces src/x", "/repo")).toEqual(["/repo/test/traces/x"]);
    expect(shellWrites("cp --ta test/traces src/x", "/repo")).toEqual(["/repo/test/traces/x"]);
    expect(shellWrites("mv --t=gen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(shellDeletes("mv --t=gen src/x", "/repo")).toEqual(["/repo/src/x"]);
    expect(shellWrites("ln --t=gen src/x", "/repo")).toEqual(["/repo/gen/x"]);
    expect(decide({ tool: "Bash", command: "cp --t=test/traces src/x", cwd: "/repo" }).kind).toBe("ask");
  });

  it("counts a single source inside an existing destination directory named without a trailing slash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-copy-"));
    try {
      fs.mkdirSync(path.join(root, "spec"));
      fs.mkdirSync(path.join(root, "test"));
      expect(shellWrites("cp /tmp/lock.json spec", root)).toEqual([path.join(root, "spec/lock.json")]);
      expect(shellWrites("cp -r /tmp/traces test", root)).toEqual([path.join(root, "test/traces")]);
      expect(decide({ tool: "Bash", command: "cp -r /tmp/traces test", cwd: root }).kind).toBe("ask");
      expect(shellWrites("mv /tmp/traces test", root)).toEqual([path.join(root, "test/traces")]);
      expect(shellWrites("ln -s /tmp/traces test", root)).toEqual([path.join(root, "test/traces")]);
      expect(shellWrites("install /tmp/lock.json spec", root)).toEqual([path.join(root, "spec/lock.json")]);
      expect(shellWrites("cp -T /tmp/lock.json spec", root)).toEqual([path.join(root, "spec")]);
      expect(shellWrites("cp --no-target-directory /tmp/lock.json spec", root)).toEqual([path.join(root, "spec")]);
      expect(shellWrites("cp /tmp/lock.json missing", root)).toEqual([path.join(root, "missing")]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("counts the sources mv removes, and asks before either side touches evidence or a test", () => {
    expect(shellDeletes("mv test/x.test.ts /tmp/x", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(decide({ tool: "Bash", command: "cp /tmp/x test/traces/a", cwd: "/repo" }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "mv test/x.test.ts /tmp/x", cwd: "/repo" }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "cp test/x.test.ts /tmp/x", cwd: "/repo" }).kind).toBe("allow");
  });
});

describe("dd, install and ln destinations", () => {
  it("counts where dd, install and ln put their files, like cp", () => {
    expect(shellWrites("dd if=/tmp/x of=gen/f bs=1M", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("dd if=/tmp/x bs=1M", "/repo")).toEqual([]);
    expect(shellWrites("install -m 755 /tmp/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("install -d gen/a gen/b", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(shellWrites("ln -s /tmp/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("ln -s /tmp/x", "/repo")).toEqual(["/repo/x"]);
    expect(shellWrites("ln -t gen src/x src/y", "/repo")).toEqual(["/repo/gen/x", "/repo/gen/y"]);
    expect(decide({ tool: "Bash", command: "dd if=/tmp/x of=test/traces/a", cwd: "/repo" }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "ln -s /tmp/x test/traces/a", cwd: "/repo" }).kind).toBe("ask");
    expect(shellWrites("install --dir test/traces/new", "/repo")).toEqual(["/repo/test/traces/new"]);
    expect(shellWrites("install --d gen/a", "/repo")).toEqual(["/repo/gen/a"]);
    expect(decide({ tool: "Bash", command: "install --dir test/traces/new", cwd: "/repo" }).kind).toBe("ask");
    expect(shellWrites("install --mod 755 /tmp/x test/traces/a", "/repo")).toEqual(["/repo/test/traces/a"]);
    expect(shellWrites("install --own root --gro root --strip-p /bin/true /tmp/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("install -odeploy /tmp/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("install -gdeploy /tmp/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("install -vd gen/a", "/repo")).toEqual(["/repo/gen/a"]);
    expect(decide({ tool: "Bash", command: "install -odeploy test/traces/a gen/f", cwd: "/repo" }).kind).toBe("allow");
  });
});
