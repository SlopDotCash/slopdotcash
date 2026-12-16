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

describe("shellWrites sphinx-build", () => {
  it("counts the directories and file a Sphinx run writes", () => {
    expect(shellWrites("sphinx-build docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build docs test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("sphinx-build -b html docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build --builder=html docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build -M html docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build docs gen index.rst", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build docs gen -d .spec-cache", "/repo")).toEqual(["/repo/gen", "/repo/.spec-cache"]);
    expect(shellWrites("sphinx-build -d.spec-cache docs public", "/repo")).toEqual(["/repo/public", "/repo/.spec-cache"]);
    expect(shellWrites("sphinx-build --doctree-dir=.spec-cache docs public", "/repo")).toEqual(["/repo/public", "/repo/.spec-cache"]);
    expect(shellWrites("sphinx-build -ad .spec-cache docs public", "/repo")).toEqual(["/repo/public", "/repo/.spec-cache"]);
    expect(shellWrites("sphinx-build docs public -w gen/warnings.txt", "/repo")).toEqual(["/repo/public", "/repo/gen/warnings.txt"]);
    expect(shellWrites("sphinx-build --warning-file gen/warnings.txt docs public", "/repo")).toEqual(["/repo/public", "/repo/gen/warnings.txt"]);
    expect(shellWrites("sphinx-build -c gen docs public", "/repo")).toEqual(["/repo/public"]);
    expect(shellWrites("sphinx-build --conf-dir gen -D html_theme=gen -t gen docs public", "/repo")).toEqual(["/repo/public"]);
    expect(shellWrites("sphinx-build -j auto -A name=gen docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build docs /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && sphinx-build docs gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && sphinx-build docs ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build -v -W --keep-going docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build -- docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build docs public -d cache -d .spec-cache", "/repo")).toEqual(["/repo/public", "/repo/.spec-cache"]);
  });

  it("does not count a Sphinx run that writes nowhere named", () => {
    expect(shellWrites("sphinx-build", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build docs", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build -d .spec-cache docs", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build --conf-dir gen docs", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build --help docs gen", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build docs gen --help", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build --version", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build -h docs gen", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build -M help docs gen", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build -- docs", "/repo")).toEqual([]);
  });
});
