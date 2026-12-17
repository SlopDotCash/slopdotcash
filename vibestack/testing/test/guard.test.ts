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
describe("shellWrites tsup", () => {
  it("counts the output directory a tsup run bundles into", () => {
    expect(shellWrites("tsup src/index.ts --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --out-dir=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("tsup src/index.ts -d .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("tsup src/index.ts -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --out-dir gen/sub", "/repo")).toEqual(["/repo/gen/sub"]);
    expect(shellWrites("tsup src/index.ts", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("tsup", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("cd gen && tsup src/index.ts", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("cd test/traces && tsup src/index.ts", "/repo")).toEqual(["/repo/test/traces/dist"]);
    expect(shellWrites("pnpm exec tsup src/index.ts --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx tsup src/index.ts --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn tsup src/index.ts --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx tsup src/index.ts --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --out-dir gen --out-dir dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("tsup src/index.ts --out-dir dist --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts -- --out-dir gen", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("tsup src/index.ts -- --help", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("tsup src/index.ts --help", "/repo")).toEqual([]);
    expect(shellWrites("tsup src/index.ts -h", "/repo")).toEqual([]);
    expect(shellWrites("tsup src/index.ts --version", "/repo")).toEqual([]);
    expect(shellWrites("tsup src/index.ts -v", "/repo")).toEqual([]);
    expect(shellWrites("tsup src/index.ts --out-dir gen --help", "/repo")).toEqual([]);
    expect(shellWrites("tsup src/index.ts --format esm --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --external gen", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("tsup src/index.ts --entry.foo src/foo.ts --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --out-dir /tmp/out", "/repo")).toEqual(["/tmp/out"]);
    expect(shellWrites("tsup src/index.ts --out-dir ../gen", "/repo")).toEqual(["/gen"]);
    expect(shellWrites("tsup src/index.ts --out-dir ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --out-dir=", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("tsup src/index.ts -d", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("tsup src/index.ts --out-dir", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites('tsup src/index.ts --out-dir "gen dir"', "/repo")).toEqual(["/repo/gen dir"]);
    expect(shellWrites("tsup src/index.ts --out-dir dist > gen/log", "/repo")).toEqual(["/repo/gen/log", "/repo/dist"]);
    expect(shellWrites("tsupx src/index.ts", "/repo")).toEqual([]);
    expect(shellWrites("echo tsup", "/repo")).toEqual([]);
    expect(shellWrites("tsup src/index.ts --watch --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --clean -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --dts --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --out-dir=-gen", "/repo")).toEqual(["/repo/-gen"]);
    expect(shellWrites("tsup src/index.ts --metafile --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsup src/index.ts --publicDir public --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
  });
});
