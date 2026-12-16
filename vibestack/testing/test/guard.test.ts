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

describe("shellWrites tsc", () => {
  it("counts the explicit output a tsc writes", () => {
    expect(shellWrites("tsc --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsc --outDir=gen src/a.ts", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsc --outFile spec/lock.json --module amd src/a.ts", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("pnpm exec tsc --outDir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("npx tsc -p tsconfig.json --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd apps/app && tsc --outDir ../../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsc --declaration --declarationDir gen/types src/a.ts", "/repo")).toEqual(["/repo/gen/types"]);
    expect(shellWrites("tsc -d --declarationDir=gen/types src/a.ts", "/repo")).toEqual(["/repo/gen/types"]);
    expect(shellWrites("tsc --incremental --tsBuildInfoFile spec/lock.json src/a.ts", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("tsc --noEmit --incremental --tsBuildInfoFile .spec-cache/build.tsbuildinfo", "/repo")).toEqual(["/repo/.spec-cache/build.tsbuildinfo"]);
    expect(shellWrites("tsc --outDir build --outDir gen src/a.ts", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tsc --noEmit=false --outDir gen src/a.ts", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count a tsc that writes nothing explicit", () => {
    expect(shellWrites("tsc", "/repo")).toEqual([]);
    expect(shellWrites("tsc --noEmit -p tsconfig.json", "/repo")).toEqual([]);
    expect(shellWrites("tsc --noEmit --outDir gen src/a.ts", "/repo")).toEqual([]);
    expect(shellWrites("tsc --declarationDir gen/types src/a.ts", "/repo")).toEqual([]);
    expect(shellWrites("tsc --tsBuildInfoFile spec/lock.json src/a.ts", "/repo")).toEqual([]);
    expect(shellWrites("tsc --target=--outDir src/a.ts", "/repo")).toEqual([]);
    expect(shellWrites("tsc --help --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("tsc --showConfig --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("tsc -- --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("tsc --outDir", "/repo")).toEqual([]);
  });
});
