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

describe("shellWrites file-creating verbs", () => {
  it("counts the file touch, sponge, ln and install create", () => {
    expect(shellWrites("touch gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("touch -d 2026-01-01 gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("touch -t 202601010000 gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sponge gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("ln -sf /tmp/x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("ln -s /tmp/x", "/repo")).toEqual(["/repo/x"]);
    expect(shellWrites("ln -s a b gen/", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(shellWrites("ln -s -t gen a b", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(shellWrites("install -m 644 src gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("install -D src gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("install -t gen a b", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(shellWrites("install -d gen/sub", "/repo")).toEqual(["/repo/gen/sub"]);
    expect(shellWrites("cd gen && touch f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});
