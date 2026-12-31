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

describe("in-place editors", () => {
  it("counts the files sed -i and perl -i edit, not their script", () => {
    expect(shellWrites("sed -i 's|test/traces/a|b|' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i -e 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i -f fix.sed src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("perl -i -pe 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("perl -i fix.pl src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i 's/x/y/' -- -file", "/repo")).toEqual(["/repo/-file"]);
    expect(shellWrites("sed --in-p 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed --in-place=.bak 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i --expr='s/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i --fi fix.sed src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(decide({ tool: "Bash", command: "sed --in-p 's/x/y/' test/traces/a", cwd: "/repo" }).kind).toBe("ask");
    expect(shellWrites("sed -i -l 70 's|test/traces/a|b|' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i --line-length 70 's|test/traces/a|b|' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -i --line-len=70 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -il70 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(decide({ tool: "Bash", command: "sed -i -l 70 's|test/traces/a|b|' src/f", cwd: "/repo" }).kind).toBe("allow");
    expect(shellWrites("sed --i 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed --in- 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed --i=.bak 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(decide({ tool: "Bash", command: "sed --i 's/x/y/' test/traces/a", cwd: "/repo" }).kind).toBe("ask");
    expect(shellWrites("sed -i --l 70 's|test/traces/a|b|' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed --i --e 's/x/y/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("perl -ie -pe 's/a/b/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("sed -ie -e 's/a/b/' src/f", "/repo")).toEqual(["/repo/src/f"]);
    expect(shellWrites("perl -imake -pe 's/a/b/' src/f", "/repo")).toEqual(["/repo/src/f"]);
  });

  it("does not ask about a script that merely names recorded evidence", () => {
    expect(decide({ tool: "Bash", command: "sed -i 's|test/traces/a|b|' src/f", cwd: "/repo" }).kind).toBe("allow");
    expect(decide({ tool: "Bash", command: "sed -i 's/x/y/' test/traces/a", cwd: "/repo" }).kind).toBe("ask");
  });
});
