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

describe("command substitutions", () => {
  it("counts writes and deletes a substitution runs, in the directory it runs in", () => {
    expect(shellWrites("echo $(echo x > gen/f)", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo `echo x > gen/f`", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites('echo "$(echo x > gen/f)"', "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("x=$(echo y > gen/f)", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo $(echo $(echo x > gen/f))", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo $(echo x > f)", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("echo $(rm test/a.test.ts)", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(decide({ tool: "Bash", command: "echo $(vibestack accept unproved)", cwd: "/repo" }).kind).toBe("ask");
  });
  it("does not count a substitution the shell does not run", () => {
    expect(shellWrites("echo '$(echo x > gen/f)'", "/repo")).toEqual([]);
    expect(shellWrites('echo "\\$(echo x > gen/f)"', "/repo")).toEqual([]);
    expect(shellWrites("echo $((x > 1))", "/repo")).toEqual([]);
  });
});

