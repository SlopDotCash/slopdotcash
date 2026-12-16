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

describe("shellWrites vitepress", () => {
  it("counts the directory a VitePress build writes", () => {
    expect(shellWrites("vitepress build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --outDir=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("vitepress build docs --outDir .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("vitepress build --outDir gen docs", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --mpa --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --base /gen/ --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --base=gen --outDir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("vitepress build --assetsBase gen --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --target esnext --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --assetsInlineLimit 0 --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --assetsInlineLimit=0 --outDir=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --outDir dist --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --outDir /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && vitepress build --outDir gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && vitepress build --outDir ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec vitepress build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx vitepress build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build docs --base gen --assetsBase gen --target gen --outDir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("vitepress build --outDir gen --mpa", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --outDir ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vitepress build --outDir gen/sub", "/repo")).toEqual(["/repo/gen/sub"]);
    expect(shellWrites("yarn vitepress build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count a VitePress run that writes nowhere named", () => {
    expect(shellWrites("vitepress", "/repo")).toEqual([]);
    expect(shellWrites("vitepress dev", "/repo")).toEqual([]);
    expect(shellWrites("vitepress dev docs", "/repo")).toEqual([]);
    expect(shellWrites("vitepress dev --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress preview", "/repo")).toEqual([]);
    expect(shellWrites("vitepress preview docs --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress init", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build docs", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --mpa", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --base gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --base=gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --assetsBase gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --target gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --assetsInlineLimit 4096", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --outDir", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --outDir=", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build -- --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build --outDir --mpa", "/repo")).toEqual([]);
    expect(shellWrites("vitepress gen", "/repo")).toEqual([]);
    expect(shellWrites("vitepress build docs --base / --target modules", "/repo")).toEqual([]);
  });
});
