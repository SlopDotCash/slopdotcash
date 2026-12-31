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

  it("resolves writes where pushd and popd put them", () => {
    expect(shellWrites("pushd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pushd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pushd gen && echo x > f && popd && echo y > g", "/repo")).toEqual(["/repo/gen/f", "/repo/g"]);
    expect(shellWrites("popd && echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("pushd gen && popd -n && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pushd gen && popd +1 && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pushd gen && popd +1 && popd && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pushd gen && pushd && echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("pushd gen && pushd && pushd && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pushd gen && pushd +1 && echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("pushd a && pushd b && pushd -0 && echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("pushd -n other && echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("pushd -n other && popd && echo x > f", "/repo")).toEqual(["/repo/other/f"]);
    expect(shellWrites("pushd gen && (popd) && popd && echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("(pushd -n other) && popd && echo x > f", "/repo")).toEqual(["/repo/f"]);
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
