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

describe("shellWrites git-cliff", () => {
  it("counts the changelog and configuration files git-cliff writes", () => {
    expect(shellWrites("git-cliff -o gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git-cliff --output test/traces/CHANGELOG.md", "/repo")).toEqual(["/repo/test/traces/CHANGELOG.md"]);
    expect(shellWrites("git-cliff --output=.spec-cache/CHANGELOG.md", "/repo")).toEqual(["/repo/.spec-cache/CHANGELOG.md"]);
    expect(shellWrites("git-cliff -ogen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git-cliff -o=gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git-cliff -o", "/repo")).toEqual(["/repo/CHANGELOG.md"]);
    expect(shellWrites("git-cliff --output", "/repo")).toEqual(["/repo/CHANGELOG.md"]);
    expect(shellWrites("cd gen && git-cliff -o", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git cliff -o gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git -C gen cliff -o", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git -Cgen cliff -o CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git --no-pager cliff -o gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git-cliff -u --prepend", "/repo")).toEqual(["/repo/CHANGELOG.md"]);
    expect(shellWrites("git-cliff --init", "/repo")).toEqual(["/repo/cliff.toml"]);
    expect(shellWrites("git-cliff --init keepachangelog", "/repo")).toEqual(["/repo/cliff.toml"]);
    expect(shellWrites("git-cliff --init --config gen/cliff.toml", "/repo")).toEqual(["/repo/gen/cliff.toml"]);
    expect(shellWrites("git-cliff -c gen/cliff.toml -i", "/repo")).toEqual(["/repo/gen/cliff.toml"]);
    expect(shellWrites("git-cliff", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --latest", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --context", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --bump major", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --config gen/cliff.toml", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff -h", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --version", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --list-templates", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff -o gen/CHANGELOG.md --help", "/repo")).toEqual([]);
    expect(shellWrites("echo git-cliff -o gen/CHANGELOG.md", "/repo")).toEqual([]);
    expect(shellWrites("git log -o gen/CHANGELOG.md", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --tag gen -o docs/CHANGELOG.md", "/repo")).toEqual(["/repo/docs/CHANGELOG.md"]);
    expect(shellWrites("git-cliff --repository gen -o docs/CHANGELOG.md", "/repo")).toEqual(["/repo/docs/CHANGELOG.md"]);
    expect(shellWrites("pnpm exec git-cliff -o gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git-cliff -o spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("git-cliff --output=", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff --output --latest", "/repo")).toEqual(["/repo/CHANGELOG.md"]);
  });
});

