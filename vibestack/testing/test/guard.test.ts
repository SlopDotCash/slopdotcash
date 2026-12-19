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

describe("file-placement verbs", () => {
  it("counts what cp, mv, ln, install, touch, mkdir and rsync put down as writes", () => {
    const writes: [string, string[]][] = [
      ["cp notes.txt spec/lock.json", ["/repo/spec/lock.json", "/repo/spec/lock.json/notes.txt"]],
      ["cp a.txt b.txt test/traces/", ["/repo/test/traces/a.txt", "/repo/test/traces/b.txt"]],
      ["cp -t test/traces a.txt b.txt", ["/repo/test/traces/a.txt", "/repo/test/traces/b.txt"]],
      ["cp --target-directory=test/traces a.txt", ["/repo/test/traces/a.txt"]],
      ["cp --target-directory test/traces a.txt", ["/repo/test/traces/a.txt"]],
      ["cp -S .bak a.txt build/", ["/repo/build/a.txt"]],
      ["cp -- notes.txt spec/lock.json", ["/repo/spec/lock.json", "/repo/spec/lock.json/notes.txt"]],
      ["mv notes.txt spec/lock.json", ["/repo/spec/lock.json", "/repo/spec/lock.json/notes.txt"]],
      ["mv -t .spec-cache a.txt", ["/repo/.spec-cache/a.txt"]],
      ["install -m 644 notes.txt spec/lock.json", ["/repo/spec/lock.json", "/repo/spec/lock.json/notes.txt"]],
      ["install -t test/traces notes.txt", ["/repo/test/traces/notes.txt"]],
      ["install -d .spec-cache/sub", ["/repo/.spec-cache/sub"]],
      ["install --directory build/x build/y", ["/repo/build/x", "/repo/build/y"]],
      ["ln -s /tmp/x spec/lock.json", ["/repo/spec/lock.json", "/repo/spec/lock.json/x"]],
      ["ln -t test/traces notes.txt", ["/repo/test/traces/notes.txt"]],
      ["ln /tmp/x", ["/repo/x"]],
      ["touch spec/lock.json", ["/repo/spec/lock.json"]],
      ["touch -d @0 .spec-cache/x", ["/repo/.spec-cache/x"]],
      ["touch -r ref.txt a.txt b.txt", ["/repo/a.txt", "/repo/b.txt"]],
      ["mkdir -p .spec-cache/sub", ["/repo/.spec-cache/sub"]],
      ["mkdir -m 755 build/x", ["/repo/build/x"]],
      ["rsync -a notes.txt spec/lock.json", ["/repo/spec/lock.json", "/repo/spec/lock.json/notes.txt"]],
      ["rsync -av --exclude '*.log' notes.txt test/traces/", ["/repo/test/traces/notes.txt"]],
      ["rsync -av src/ build/", ["/repo/build"]],
      ["cp lock.json spec", ["/repo/spec", "/repo/spec/lock.json"]],
      ["mv lock.json spec", ["/repo/spec", "/repo/spec/lock.json"]],
      ["install lock.json spec", ["/repo/spec", "/repo/spec/lock.json"]],
      ["ln -s lock.json spec", ["/repo/spec", "/repo/spec/lock.json"]],
      ["rsync -a lock.json spec", ["/repo/spec", "/repo/spec/lock.json"]],
      ["cp run.json test/traces", ["/repo/test/traces", "/repo/test/traces/run.json"]],
    ];
    for (const [command, expected] of writes) expect(shellWrites(command, "/repo")).toEqual(expected);
  });

  it("does not count sources, remote destinations or a lone operand as writes", () => {
    for (const command of [
      "cp spec/lock.json notes.txt",
      "ln -s spec/lock.json link.json",
      "rsync -a notes.txt user@host:/srv/x",
      "rsync -e ssh -av notes.txt host:/srv/",
      "cp notes.txt",
      "echo cp notes.txt spec/lock.json",
    ]) {
      expect(shellWrites(command, "/repo")).not.toContain("/repo/spec/lock.json");
    }
    expect(shellWrites("cp spec/lock.json notes.txt", "/repo")).toEqual(["/repo/notes.txt", "/repo/notes.txt/lock.json"]);
    expect(shellWrites("rsync -a notes.txt user@host:/srv/x", "/repo")).toEqual([]);
    expect(shellWrites("cp notes.txt", "/repo")).toEqual([]);
  });

  it("asks or refuses placement onto evidence and tool-owned files, and allows the rest", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: `${import.meta.dirname}/../../..` }).kind;
    expect(kind("cp notes.txt spec/lock.json")).toBe("deny");
    expect(kind("cp lock.json spec")).toBe("deny");
    expect(kind("cp run.json test/traces")).toBe("ask");
    expect(kind("mv a.txt .spec-cache/x")).toBe("deny");
    expect(kind("touch test/traces/run.json")).toBe("ask");
    expect(kind("cp -t test/traces a.txt")).toBe("ask");
    expect(kind("cp notes.txt copy.txt")).toBe("allow");
    expect(kind("mkdir -p build/out")).toBe("allow");
    expect(kind("rsync -a src/ build/")).toBe("allow");
  });
});
