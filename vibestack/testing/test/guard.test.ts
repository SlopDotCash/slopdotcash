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

describe("shellWrites eleventy", () => {
  it("counts the directory an Eleventy run writes", () => {
    expect(shellWrites("eleventy --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --output=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("npx @11ty/eleventy --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx @11ty/eleventy@3.1.8 --output .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("pnpm exec eleventy --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn exec eleventy --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn eleventy --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx @11ty/eleventy --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy@3.1.8 --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --input=apps/site --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --output public --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --output /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && eleventy --output gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && eleventy --output ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --serve --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --watch --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --serve --ignore-initial --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --incremental --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --incremental=template.md --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --to=fs --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --to=json --to=fs --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --dryrun=false --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --config=gen/eleventy.config.js --output test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("eleventy --formats=md,html --pathprefix=/gen/ --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --quiet --serve --port=8081 --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("eleventy --help=false --output gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count Eleventy runs that write nothing there", () => {
    expect(shellWrites("eleventy", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --serve", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --input gen", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --input=gen --formats=md,html", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --dryrun --output gen", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --output gen --dryrun", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --to=json --output gen", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --to=ndjson --output gen", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --to=fs --to=json --output gen", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --help --output gen", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --version --output gen", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --output", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --output=", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --config gen/eleventy.config.js", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --pathprefix=/gen/", "/repo")).toEqual([]);
    expect(shellWrites("eleventy -- --output gen", "/repo")).toEqual([]);
  });
});
