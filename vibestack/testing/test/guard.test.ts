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

describe("shellWrites hugo", () => {
  it("counts the directories a Hugo run writes", () => {
    expect(shellWrites("hugo --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build --destination test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("hugo -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build --destination=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx hugo build --destination test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pnpm exec hugo --destination .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("yarn hugo build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx hugo@0.140.0 build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo --destination gen build", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build --destination public --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build --destination /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("hugo build --cacheDir .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("hugo --cacheDir=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build --destination gen --cacheDir .spec-cache", "/repo")).toEqual(["/repo/gen", "/repo/.spec-cache"]);
    expect(shellWrites("hugo build --destination gen --cacheDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo server --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo server --cacheDir .spec-cache --port 1313", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("hugo --source apps/site --destination gen", "/repo")).toEqual(["/repo/apps/site/gen"]);
    expect(shellWrites("hugo build -s apps/site -d ../gen", "/repo")).toEqual(["/repo/apps/gen"]);
    expect(shellWrites("cd sub && hugo build -d gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("hugo build --trace gen/trace.out", "/repo")).toEqual(["/repo/gen/trace.out"]);
    expect(shellWrites("hugo build -D -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo build --config gen/hugo.toml -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("hugo build --renderToMemory=false -d gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count a Hugo run that writes nowhere named", () => {
    expect(shellWrites("hugo", "/repo")).toEqual([]);
    expect(shellWrites("hugo build", "/repo")).toEqual([]);
    expect(shellWrites("hugo server", "/repo")).toEqual([]);
    expect(shellWrites("hugo build --renderToMemory -d gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo server -M -d gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo build --ignoreCache --cacheDir gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo config --destination gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo list published --destination gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo version --destination gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo --help --destination gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo build -h -d gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo build --destination", "/repo")).toEqual([]);
    expect(shellWrites("hugo build --config gen/hugo.toml", "/repo")).toEqual([]);
    expect(shellWrites("hugo build --contentDir gen --baseURL https://example.com/gen/", "/repo")).toEqual([]);
    expect(shellWrites("hugo build --source gen", "/repo")).toEqual([]);
    expect(shellWrites("hugo build -- --destination gen", "/repo")).toEqual([]);
  });
});
