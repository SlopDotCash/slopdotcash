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

describe("shellWrites astro", () => {
  it("counts the directory an Astro build writes", () => {
    expect(shellWrites("astro build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx astro build --outDir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pnpm exec astro build --outDir .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("yarn astro build --outDir=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx astro build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("astro --outDir gen build", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("astro --root apps/site build --outDir gen", "/repo")).toEqual(["/repo/apps/site/gen"]);
    expect(shellWrites("astro build --root apps/site --outDir ../gen", "/repo")).toEqual(["/repo/apps/gen"]);
    expect(shellWrites("cd spec && astro build --outDir .", "/repo")).toEqual(["/repo/spec"]);
    expect(shellWrites("astro build --outDir out --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("astro build --config gen/astro.config.mjs --outDir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("astro build --site https://example.com/gen --base /gen/ --outDir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("astro build --mode gen --outDir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("astro build --port 4321 --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("astro build --host gen --outDir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("astro build --open /gen --outDir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("astro build --outDir /repo/gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("astro build --devOutput --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("astro build --force --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("astro build --allowed-hosts gen.example.com --outDir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("npx astro@5 build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count Astro commands that do not write an explicit output directory", () => {
    expect(shellWrites("astro build", "/repo")).toEqual([]);
    expect(shellWrites("astro dev --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro preview --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro check --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro sync --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro build --help --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro build --outDir gen --version", "/repo")).toEqual([]);
    expect(shellWrites("astro --version build --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro build -h --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro build --outDir", "/repo")).toEqual([]);
    expect(shellWrites("astro build --config gen/astro.config.mjs", "/repo")).toEqual([]);
    expect(shellWrites("astro build -- --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro build --root gen", "/repo")).toEqual([]);
    expect(shellWrites("astro --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("astro build --site gen", "/repo")).toEqual([]);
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
