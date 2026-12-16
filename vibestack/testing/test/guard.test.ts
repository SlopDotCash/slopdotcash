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

describe("shellWrites jekyll", () => {
  it("counts the directory a Jekyll run writes", () => {
    expect(shellWrites("jekyll build --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build --destination=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("jekyll b -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build -wd gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll serve --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll s -d .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("jekyll serve --skip-initial-build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll serve --port 4000 --host localhost -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build --source apps/site --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build -s apps/site -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build --config gen/_config.yml -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("jekyll build --destination public --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build -d /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && jekyll build -d gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && jekyll build -d ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build --watch --incremental -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build -wI -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll build --baseurl /gen/ -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("jekyll build --layouts gen/_layouts --plugins gen/_plugins -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll serve --livereload --livereload-port 35729 -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll new gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll new gen --blank", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jekyll new --blank test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("jekyll new-theme gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count a Jekyll run that writes nowhere named", () => {
    expect(shellWrites("jekyll", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build", "/repo")).toEqual([]);
    expect(shellWrites("jekyll -d gen", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build --source gen", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build --config gen/_config.yml", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build --baseurl /gen/", "/repo")).toEqual([]);
    expect(shellWrites("jekyll serve --host gen", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build --destination", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build --destination=", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build --help -d gen", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build -h -d gen", "/repo")).toEqual([]);
    expect(shellWrites("jekyll -v", "/repo")).toEqual([]);
    expect(shellWrites("jekyll help build", "/repo")).toEqual([]);
    expect(shellWrites("jekyll doctor -d gen", "/repo")).toEqual([]);
    expect(shellWrites("jekyll clean -d gen", "/repo")).toEqual([]);
    expect(shellWrites("jekyll build -- -d gen", "/repo")).toEqual([]);
  });
});
