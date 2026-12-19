import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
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

describe("shell word expansion", () => {
  const home = os.homedir();
  // Each row: a command line, and the files it deletes once the shell has expanded its words.
  const deletes: [string, string[]][] = [
    ["rm gen/{a,b}", ["/repo/gen/a", "/repo/gen/b"]],
    ["rm {gen,spec}/f", ["/repo/gen/f", "/repo/spec/f"]],
    ["rm gen/{a,{b,c}}", ["/repo/gen/a", "/repo/gen/b", "/repo/gen/c"]],
    ["rm x{,y}", ["/repo/x", "/repo/xy"]],
    ["rm gen/{1..3}", ["/repo/gen/1", "/repo/gen/2", "/repo/gen/3"]],
    ["rm gen/{01..03}", ["/repo/gen/01", "/repo/gen/02", "/repo/gen/03"]],
    ["rm gen/{a..c}", ["/repo/gen/a", "/repo/gen/b", "/repo/gen/c"]],
    ["rm '{a,b}'", ["/repo/{a,b}"]],
    ['rm "{a,b}"', ["/repo/{a,b}"]],
    ["rm gen/{a}", ["/repo/gen/{a}"]],
    ["t={a,b}; rm $t", ["/repo/{a,b}"]],
    ["export t={a,b}; rm $t", ["/repo/b"]],
    ["rm ~/x", [path.join(home, "x")]],
    ["rm ~", [home]],
    ["rm ~+/gen/f", ["/repo/gen/f"]],
    ["cd gen; rm ~+/f", ["/repo/gen/f"]],
    ["cd gen; rm ~-/f", ["/repo/f"]],
    ["rm x:~/y", ["/repo/x:~/y"]],
    ["t=~/gen/f; rm $t", [path.join(home, "gen/f")]],
    ["rm $HOME/gen/f", [path.join(home, "gen/f")]],
    ["rm ${HOME}/gen/f", [path.join(home, "gen/f")]],
    ["rm $PWD/gen/f", ["/repo/gen/f"]],
    ["cd gen; rm $PWD/f", ["/repo/gen/f"]],
    ["rm $UNSET_BY_ANYONE/gen/f", ["/repo/$UNSET_BY_ANYONE/gen/f"]],
    ["rm '${HOME}/x'", ["/repo/${HOME}/x"]],
    ['rm "${HOME}/x"', [path.join(home, "x")]],
    ["rm $'gen/f'", ["/repo/gen/f"]],
    ["t=gen/f; rm $t", ["/repo/gen/f"]],
    ['t="gen/f gen/g"; rm $t', ["/repo/gen/f", "/repo/gen/g"]],
    ['t="gen/f gen/g"; rm "$t"', ["/repo/gen/f gen/g"]],
    ["t=gen; t+=/f; rm $t", ["/repo/gen/f"]],
    ["export t=gen/f; rm $t", ["/repo/gen/f"]],
    ["declare t=gen/f; rm $t", ["/repo/gen/f"]],
    ["local t=gen/f; rm $t", ["/repo/gen/f"]],
    ["readonly t=gen/f; rm $t", ["/repo/gen/f"]],
    ["t=gen/f; unset t; rm $t", []],
    ["t=gen/f rm $t", ["/repo/$t"]],
    ["t=old; t=new rm $t; rm $t", ["/repo/old", "/repo/old"]],
    ["env t=gen/f rm $t", ["/repo/$t"]],
    ["rm ${u:-gen/f}", ["/repo/gen/f"]],
    ["t=x; rm ${t:-gen/f}", ["/repo/x"]],
    ["rm ${u:=gen/f}; rm $u", ["/repo/gen/f", "/repo/gen/f"]],
    ["t=gen/f; rm ${t:+gen/g}", ["/repo/gen/g"]],
    ["rm ${u:+gen/f}", []],
    ["t=gen/f.txt; rm ${t%.txt}", ["/repo/gen/f"]],
    ["t=gen/sub/f; rm ${t##*/}", ["/repo/f"]],
    ["t=gen/f; rm ${t/gen/spec}", ["/repo/spec/f"]],
    ["t=gen/f; rm ${t^^}", ["/repo/GEN/F"]],
    ["t=GEN/F; rm ${t,,}", ["/repo/gen/f"]],
    ["t=gen/f; rm ${t:4}", ["/repo/f"]],
    ["t=gen/f; u=t; rm ${!u}", ["/repo/gen/f"]],
    ["a=(gen/a gen/b); rm ${a[1]}", ["/repo/gen/b"]],
    ["a=(gen/a gen/b); rm ${a[@]}", ["/repo/gen/a", "/repo/gen/b"]],
    ['a=("gen/a b" gen/c); rm "${a[0]}"', ["/repo/gen/a b"]],
    ["a=(gen/a); a+=(gen/c); rm ${a[1]}", ["/repo/gen/c"]],
    ["for f in gen/a gen/b; do rm $f; done", ["/repo/gen/a", "/repo/gen/b"]],
    ["for d in gen spec; do for f in a b; do rm $d/$f; done; done",
      ["/repo/gen/a", "/repo/gen/b", "/repo/spec/a", "/repo/spec/b"]],
    ["for ((i=1;i<=3;i++)); do rm gen/f$i; done", ["/repo/gen/f1", "/repo/gen/f2", "/repo/gen/f3"]],
    ["rm $(echo gen/f)", ["/repo/gen/f"]],
    ["rm `echo gen/f`", ["/repo/gen/f"]],
    ["t=$(echo gen/f); rm $t", ["/repo/gen/f"]],
    ["rm $(printf %s gen/f)", ["/repo/gen/f"]],
    ["rm $(pwd)/gen/f", ["/repo/gen/f"]],
    ["rm $(basename gen/f)", ["/repo/f"]],
    ["rm gen/f$((1+2))", ["/repo/gen/f3"]],
    ["n=2; rm gen/f$((n+1))", ["/repo/gen/f3"]],
    ["((n=3)); rm gen/f$n", ["/repo/gen/f3"]],
    ["printf -v t %s gen/f; rm $t", ["/repo/gen/f"]],
    ["read t <<< gen/f; rm $t", ["/repo/gen/f"]],
    ["set -- gen/a gen/b; rm $1 $2", ["/repo/gen/a", "/repo/gen/b"]],
    ['set -- gen/a gen/b; rm "$@"', ["/repo/gen/a", "/repo/gen/b"]],
    ["set -- gen/a gen/b; shift; rm $1", ["/repo/gen/b"]],
    ["t=rm; $t gen/f", ["/repo/gen/f"]],
    ['t="gen/a:gen/b"; IFS=:; rm $t', ["/repo/gen/a", "/repo/gen/b"]],
    ["(t=gen/f; rm $t); rm $t", ["/repo/gen/f", "/repo/$t"]],
    ["t=gen/f | cat; rm $t", ["/repo/$t"]],
    ["t=gen/f && rm $t", ["/repo/gen/f"]],
  ];
  it("counts what a delete names after expansion, quoting kept literal", () => {
    for (const [command, expected] of deletes) expect(shellDeletes(command, "/repo")).toEqual(expected);
  });

  it("counts what a write names after expansion, an ambiguous redirection as nothing", () => {
    expect(shellWrites("tee gen/{a,b}.txt", "/repo")).toEqual(["/repo/gen/a.txt", "/repo/gen/b.txt"]);
    expect(shellWrites("echo x > gen/{a,b}", "/repo")).toEqual([]);
    expect(shellWrites("t=gen/f; echo x > $t", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > ~/gen/f", "/repo")).toEqual([path.join(home, "gen/f")]);
    expect(shellWrites("t=gen; cd $t; echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pushd gen; echo x > f; popd; echo x > spec/f", "/repo"))
      .toEqual(["/repo/gen/f", "/repo/spec/f"]);
    expect(shellWrites("for f in gen/{a,b}; do echo x > $f; done", "/repo"))
      .toEqual(["/repo/gen/a", "/repo/gen/b"]);
  });
});

describe("shell word expansion in a project", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-expand-"));
  for (const dir of [".git", "gen", "spec", "src", "test"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  for (const file of ["package.json", "gen/package.json", "gen/a.txt", "gen/b.txt", "gen/c.md", "src/a.ts", "test/x.test.ts", "test/y.test.ts"]) {
    fs.writeFileSync(path.join(root, file), "x");
  }
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
  const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;

  it("expands pathnames against the directory the command runs in", () => {
    expect(shellDeletes("rm gen/*.txt", root)).toEqual([path.join(root, "gen/a.txt"), path.join(root, "gen/b.txt")]);
    expect(shellDeletes("rm gen/*.zzz", root)).toEqual([path.join(root, "gen/*.zzz")]);
    expect(shellDeletes("rm 'gen/*.txt'", root)).toEqual([path.join(root, "gen/*.txt")]);
    expect(shellDeletes("rm gen/[ab].txt", root)).toEqual([path.join(root, "gen/a.txt"), path.join(root, "gen/b.txt")]);
    expect(shellDeletes("rm gen/@(a|b).txt", root)).toEqual([path.join(root, "gen/a.txt"), path.join(root, "gen/b.txt")]);
    expect(shellWrites("echo x > gen/*.md", root)).toEqual([path.join(root, "gen/c.md")]);
    expect(shellWrites("echo x > gen/*.txt", root)).toEqual([]);
  });

  it("decides on the expanded names, ordinary expanded work still allowed", () => {
    expect(kind("tee {gen,spec}/f")).toBe("deny");
    expect(kind("t=gen; echo x > $t/f")).toBe("deny");
    expect(kind("for f in gen/a src/b; do echo x > $f; done")).toBe("deny");
    expect(kind("rm test/*.test.ts")).toBe("ask");
    expect(kind("rm {test,src}/x.test.ts")).toBe("ask");
    expect(kind("echo x > src/{a,b}.ts")).toBe("allow");
    expect(kind("rm src/*.ts")).toBe("allow");
    expect(kind("t=src/f; rm $t")).toBe("allow");
  });

  it("fails closed when expansion is truncated past the cap, protected path last", () => {
    const benign = Array.from({ length: 600 }, (_, i) => `src/a${i}`).join(",");
    expect(kind(`tee {${benign},gen/f}`)).toBe("ask");
    expect(kind("tee {src/a,src/b}")).toBe("allow");
  });

  it("does not throw on an out-of-range ANSI-C code point", () => {
    expect(() => kind("rm $'\\U00110000'")).not.toThrow();
    expect(shellDeletes("rm $'gen\\x2ff'", root)).toEqual([path.join(root, "gen/f")]);
  });
});
