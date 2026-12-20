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

describe("in-place rewriters", () => {
  it("counts the files awk -i inplace and ruby -i rewrite, not their printing forms", () => {
    expect(shellWrites("awk -i inplace '{print}' gen/f.ts src/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/src/f.ts"]);
    expect(shellWrites("gawk --include=inplace -f prog.awk gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("gawk -i inplace -v x=gen/f.ts '{print}' src/f.ts", "/repo")).toEqual(["/repo/src/f.ts"]);
    expect(shellWrites("awk '{print}' gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("awk -i json '{print}' gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("ruby -i -pe 'gsub(/a/,\"b\")' gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("ruby -i.bak fix.rb gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("ruby -i gen/f.ts src/f.ts", "/repo")).toEqual(["/repo/src/f.ts"]);
    expect(shellWrites("ruby -pe 'gsub(/a/,\"b\")' gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("ruby -C gen -i -pe 'x' f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
  });

  it("counts sponge and yq -i writes, not their stdout forms", () => {
    expect(shellWrites("echo x | sponge gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("sponge -a test/traces/run.json < x", "/repo")).toEqual(["/repo/test/traces/run.json"]);
    expect(shellWrites("echo x | sponge", "/repo")).toEqual([]);
    expect(shellWrites("yq -i '.a = 1' gen/f.ts src/f.yaml", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/src/f.yaml"]);
    expect(shellWrites("yq eval --inplace '.a = 1' gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("yq -i 'gen/f.ts' src/f.yaml", "/repo")).toEqual(["/repo/src/f.yaml"]);
    expect(shellWrites("yq '.a = 1' gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("yq --from-file expr.yq -i gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
  });

  it("counts sd and ruplacer writes, not previews and dry runs", () => {
    expect(shellWrites("sd 'foo' 'bar' gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("sd -F 'gen/f.ts' 'bar' src/f.ts", "/repo")).toEqual(["/repo/src/f.ts"]);
    expect(shellWrites("sd --preview 'foo' 'bar' gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("echo foo | sd 'foo' 'bar'", "/repo")).toEqual([]);
    expect(shellWrites("ruplacer --go foo bar gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ruplacer foo bar gen", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && ruplacer --go foo bar", "/repo")).toEqual(["/repo/gen"]);
  });

  it("counts comby -in-place and ast-grep -U writes, not their reporting forms", () => {
    expect(shellWrites("comby 'foo(:[x])' 'bar(:[x])' gen/f.ts -in-place", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("comby 'foo' 'bar' gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("comby 'foo' 'bar' gen/f.ts -diff", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && comby 'foo' 'bar' -in-place", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ast-grep run -p 'foo($A)' -r 'bar($A)' -U gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("ast-grep run -p 'foo' -r 'bar' gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && ast-grep run -p 'foo' -r 'bar' -U", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sg staff -c 'echo hi'", "/repo")).toEqual([]);
  });

  it("counts the ed/ex edit buffer, not a read-only ex", () => {
    expect(shellWrites("ed gen/f.ts < cmds.txt", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("ex -s -c 'wq' test/traces/run.json", "/repo")).toEqual(["/repo/test/traces/run.json"]);
    expect(shellWrites("ex -R gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("ed -p 'gen/f.ts' src/f.ts < cmds.txt", "/repo")).toEqual(["/repo/src/f.ts"]);
  });

  it("resolves rewriter writes after cd, wrappers and package runners", () => {
    expect(shellWrites("cd gen && sd 'a' 'b' f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("sudo ruby -i -pe 'x' gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("npx sd 'a' 'b' gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("pnpm exec yq -i '.a = 1' gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
  });

  it("asks before a rewriter touches recorded evidence", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    expect(kind("yq -i '.a = 1' test/traces/run.json")).toBe("ask");
    expect(kind("sd 'a' 'b' test/traces/run.json")).toBe("ask");
    expect(kind("sd --preview 'a' 'b' test/traces/run.json")).toBe("allow");
  });
});
