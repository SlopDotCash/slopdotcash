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

describe("shellWrites vuepress", () => {
  it("counts the directory a VuePress build writes", () => {
    expect(shellWrites("vuepress build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --dest=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("vuepress build docs -d .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("vuepress build -d gen docs", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --dest gen --clean-temp --clean-cache --debug", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build -c gen/config.js -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --config=gen/config.js --dest test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("vuepress build -t gen --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --temp=gen --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --cache gen --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --cache=gen --dest=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("vuepress build --dest dist --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build -d dist -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --dest /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && vuepress build -d gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && vuepress build --dest ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec vuepress build --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx vuepress build --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn vuepress build --dest gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build docs -c gen/config.js -t gen --cache gen -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("vuepress build --dest ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vuepress build --dest gen/sub", "/repo")).toEqual(["/repo/gen/sub"]);
  });

  it("does not count runs that name no build output directory", () => {
    expect(shellWrites("vuepress", "/repo")).toEqual([]);
    expect(shellWrites("vuepress dev", "/repo")).toEqual([]);
    expect(shellWrites("vuepress dev docs", "/repo")).toEqual([]);
    expect(shellWrites("vuepress dev -d gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress dev --dest gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress info", "/repo")).toEqual([]);
    expect(shellWrites("vuepress --help", "/repo")).toEqual([]);
    expect(shellWrites("vuepress --version", "/repo")).toEqual([]);
    expect(shellWrites("vuepress -v", "/repo")).toEqual([]);
    expect(shellWrites("vuepress -h", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build docs", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --clean-temp", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -c gen/config.js", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --config gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -t gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --temp gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --cache gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --cache=gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -d", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --dest", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --dest=", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -- -d gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -- --dest gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress -d gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -d --debug", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --dest --debug", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --help -d gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -d gen --help", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build --version -d gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build -v -d gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress gen", "/repo")).toEqual([]);
    expect(shellWrites("vuepress build docs -c gen/config.js -t gen --cache gen", "/repo")).toEqual([]);
  });
});
