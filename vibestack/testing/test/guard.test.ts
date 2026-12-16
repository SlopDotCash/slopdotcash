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

describe("shellWrites swc", () => {
  it("counts the files an SWC run writes", () => {
    expect(shellWrites("swc src/a.ts -o gen/a.js", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("npx swc src/a.ts --out-file spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("pnpm exec swc src/a.ts -o test/traces/a.js", "/repo")).toEqual(["/repo/test/traces/a.js"]);
    expect(shellWrites("yarn swc a.ts b.ts -o gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("swc -o gen/out.js", "/repo")).toEqual(["/repo/gen/out.js"]);
    expect(shellWrites("swc src/a.ts -ogen/a.js", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc src/a.ts --out-file=gen/a.js", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc src -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("swc src lib -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("swc src/a.ts -d gen", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc src/a.ts src/b.tsx -d test/traces", "/repo")).toEqual(["/repo/test/traces/a.js", "/repo/test/traces/b.js"]);
    expect(shellWrites("swc src/lock.ts -d spec --out-file-extension json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("swc --out-file-extension=.mjs src/a.ts -d gen", "/repo")).toEqual(["/repo/gen/a.mjs"]);
    expect(shellWrites("swc src/a.ts -o gen/a.js -s", "/repo")).toEqual(["/repo/gen/a.js", "/repo/gen/a.js.map"]);
    expect(shellWrites("swc src/a.ts -o gen/a.js --source-maps=true", "/repo")).toEqual(["/repo/gen/a.js", "/repo/gen/a.js.map"]);
    expect(shellWrites("swc src/a.ts -o gen/a.js --source-maps both", "/repo")).toEqual(["/repo/gen/a.js", "/repo/gen/a.js.map"]);
    expect(shellWrites("swc src/a.ts -d gen -s", "/repo")).toEqual(["/repo/gen/a.js", "/repo/gen/a.js.map"]);
    expect(shellWrites("cd gen && swc ../src/a.ts -o a.js", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc src/a.ts -dgen", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc --config-file gen/.swcrc src/a.ts -o gen/a.js", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc src/a.ts --ignore gen/skip.ts -o out/a.js", "/repo")).toEqual(["/repo/out/a.js"]);
    expect(shellWrites("swc -w src -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("swc src/a.ts -o gen/a.js --source-maps inline", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc src/a.ts -o gen/a.js --source-maps=false", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("swc src/a.ts -o gen/a.js -sfalse", "/repo")).toEqual(["/repo/gen/a.js"]);
  });

  it("does not count SWC runs that emit to stdout or exit before writing", () => {
    expect(shellWrites("swc src/a.ts", "/repo")).toEqual([]);
    expect(shellWrites("swc", "/repo")).toEqual([]);
    expect(shellWrites("swc src/a.ts -o gen/a.js --help", "/repo")).toEqual([]);
    expect(shellWrites("swc src -d gen -V", "/repo")).toEqual([]);
    expect(shellWrites("swc src/a.ts --bogus -o gen/a.js", "/repo")).toEqual([]);
    expect(shellWrites("swc src/a.ts -x -o gen/a.js", "/repo")).toEqual([]);
    expect(shellWrites("swc src/a.ts -o", "/repo")).toEqual([]);
    expect(shellWrites("swc --filename gen/input.ts", "/repo")).toEqual([]);
    expect(shellWrites("swc -- src/a.ts", "/repo")).toEqual([]);
    expect(shellWrites("swc -- -o gen/a.js", "/repo")).toEqual([]);
    expect(shellWrites("swc src/a.ts -C", "/repo")).toEqual([]);
    expect(shellWrites("swc -d gen", "/repo")).toEqual([]);
  });
});
