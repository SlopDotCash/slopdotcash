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

describe("comparisons", () => {
  it("does not count a comparison operator as a redirect or a separator", () => {
    expect(shellWrites("[[ a > gen/f ]] && echo ok", "/repo")).toEqual([]);
    expect(shellWrites("[[ a>b ]] && echo ok", "/repo")).toEqual([]);
    expect(shellWrites("[[ $x =~ ^a|b$ ]] && echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("((a > b)) && echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("for ((i=0;i<3;i++)); do echo x > gen/f; done", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("[[ a > b ]] > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo [[ a > gen/f ]]", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("(echo x > gen/f)", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("time -p [[ a > gen/f ]] && echo ok", "/repo")).toEqual([]);
    expect(shellWrites("x=1 [[ a > gen/f ]] && echo ok", "/repo")).toEqual([]);
    expect(shellWrites("x=1 y=2 ((a > b)) && echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("x=1 echo [[ a > gen/f ]]", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("time -p ((a > b)) && echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("time -p [[ a > b ]] > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("! time -p [[ a > gen/f ]] && echo ok", "/repo")).toEqual([]);
    expect(shellWrites("if time -p [[ a > gen/f ]]; then echo ok; fi", "/repo")).toEqual([]);
    expect(shellWrites("time -p echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("[[ a > b ]]>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("[[ a > b ]]2>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("[[ a > b ]]>>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("for i in 1; do [[ a > gen/f ]]; done", "/repo")).toEqual([]);
    expect(shellWrites("for i in 1; do [[ a > b ]] && echo x > gen/f; done", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites('[[ $x == " ]] > gen/f " ]]', "/repo")).toEqual([]);
    expect(shellWrites("[[ $x == ' ]] > gen/f ' ]]", "/repo")).toEqual([]);
    expect(shellWrites('[[ $x == " ]] " ]] > gen/f', "/repo")).toEqual(["/repo/gen/f"]);
  });
});
