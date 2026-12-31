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

describe("dash-prefixed operands after --", () => {
  it("counts a dash-prefixed operand after -- as the file it names", () => {
    expect(shellDeletes("rm -- -x.test.ts", "/repo")).toEqual(["/repo/-x.test.ts"]);
    expect(shellDeletes("rm -f -- -x.test.ts src/y", "/repo")).toEqual(["/repo/-x.test.ts", "/repo/src/y"]);
    expect(shellDeletes("git rm -- -x.test.ts", "/repo")).toEqual(["/repo/-x.test.ts"]);
    expect(shellDeletes("unlink -- -x", "/repo")).toEqual(["/repo/-x"]);
    expect(shellWrites("echo x | tee -- -f", "/repo")).toEqual(["/repo/-f"]);
    expect(shellDeletes("rm -", "/repo")).toEqual(["/repo/-"]);
    expect(shellDeletes("unlink -", "/repo")).toEqual(["/repo/-"]);
    expect(shellDeletes("git rm -", "/repo")).toEqual(["/repo/-"]);
    expect(shellDeletes("rm -f - src/y", "/repo")).toEqual(["/repo/-", "/repo/src/y"]);
    expect(shellWrites("echo x | tee -", "/repo")).toEqual(["/repo/-"]);
    expect(shellDeletes("rm -f src/x", "/repo")).toEqual(["/repo/src/x"]);
    expect(shellWrites("sed -i 's/a/b/' -- -x.ts", "/repo")).toEqual(["/repo/-x.ts"]);
    expect(shellWrites("perl -i -pe 's/a/b/' -- -x.ts", "/repo")).toEqual(["/repo/-x.ts"]);
    expect(shellWrites("sed -i -e 's/a/b/' src/y.ts", "/repo")).toEqual(["/repo/src/y.ts"]);
  });
});

describe("abbreviated sed script options", () => {
  it("keeps the edited file when --expression or --file is abbreviated with =", () => {
    expect(shellWrites("sed -i --expr='s/a/b/' src/y.ts", "/repo")).toEqual(["/repo/src/y.ts"]);
    expect(shellWrites("sed -i --fil=fix.sed src/y.ts", "/repo")).toEqual(["/repo/src/y.ts"]);
    expect(shellWrites("sed -i --expression='s/a/b/' src/y.ts", "/repo")).toEqual(["/repo/src/y.ts"]);
    expect(shellWrites("sed -i 's/a/b/' src/y.ts", "/repo")).toEqual(["/repo/src/y.ts"]);
  });

  it("does not count a sed -l/--line-length value or its script as written files", () => {
    expect(shellWrites("sed -i -l 70 's|test/traces/a|b|' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i -l70 's/a/b/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i --line-length 70 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i --line-length=70 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i --line 70 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("perl -i -l -pe 's/a/b/' src/f", "/repo")).toEqual(["/repo/src/f"]);
  });
});
