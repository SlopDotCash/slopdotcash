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


describe("shellWrites typedoc", () => {
  it("counts the paths TypeDoc writes, named by --out, --html and --json", () => {
    expect(shellWrites("typedoc --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --out test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("typedoc --out=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("typedoc --html gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --html=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("typedoc --json gen/docs.json", "/repo")).toEqual(["/repo/gen/docs.json"]);
    expect(shellWrites("typedoc --json=spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("typedoc --out dist --json gen/api.json", "/repo")).toEqual(["/repo/dist", "/repo/gen/api.json"]);
    expect(shellWrites("typedoc --json gen/api.json --out dist", "/repo")).toEqual(["/repo/gen/api.json", "/repo/dist"]);
    expect(shellWrites("typedoc --out gen --html dist", "/repo")).toEqual(["/repo/gen", "/repo/dist"]);
    expect(shellWrites("typedoc src/index.ts --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --out gen src/index.ts", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec typedoc --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx typedoc --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn typedoc --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx typedoc --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && typedoc --out .", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd test/traces && typedoc --out api", "/repo")).toEqual(["/repo/test/traces/api"]);
    expect(shellWrites("typedoc --out gen --out dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("typedoc --out dist --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --json a.json --json gen/b.json", "/repo")).toEqual(["/repo/gen/b.json"]);
    expect(shellWrites("typedoc -- --out gen", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --out gen -- --help", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --help", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --out gen --help", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --version", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --out gen --version", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --showConfig --out gen", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --emit none --out gen", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --emit=none --json gen/x.json", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --emit docs --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --emit both --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --emit none --emit docs --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --emit docs --emit none --out gen", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --tsconfig gen/tsconfig.json --out dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("typedoc --options gen/typedoc.json --out dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("typedoc --name gen --out dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("typedoc --entryPoints src/index.ts --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --watch --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --out /tmp/out", "/repo")).toEqual(["/tmp/out"]);
    expect(shellWrites("typedoc --out ../gen", "/repo")).toEqual(["/gen"]);
    expect(shellWrites("typedoc --out ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --out=", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --out", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --json=", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --out \"gen dir\"", "/repo")).toEqual(["/repo/gen dir"]);
    expect(shellWrites("typedoc --out dist > gen/log", "/repo")).toEqual(["/repo/gen/log", "/repo/dist"]);
    expect(shellWrites("typedoc", "/repo")).toEqual([]);
    expect(shellWrites("typedoc src/index.ts", "/repo")).toEqual([]);
    expect(shellWrites("typedocx --out gen", "/repo")).toEqual([]);
    expect(shellWrites("echo typedoc --out gen", "/repo")).toEqual([]);
    expect(shellWrites("typedoc --out=-gen", "/repo")).toEqual(["/repo/-gen"]);
    expect(shellWrites("typedoc --pretty --json gen/api.json", "/repo")).toEqual(["/repo/gen/api.json"]);
    expect(shellWrites("typedoc --cleanOutputDir false --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --out gen --html gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typedoc --readme gen/README.md --out dist", "/repo")).toEqual(["/repo/dist"]);
  });
});
